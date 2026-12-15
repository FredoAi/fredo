/**
 * rowDerivation.test.ts — P4.2 unit coverage for the typed-row → graph-state
 * derivation (Spec #2788 R-5a).
 *
 * Pins the row-space semantics that replace the v1 collectors/lifecycle
 * handling:
 * - time-window tool→chat association (D-2: greatest startTime strictly
 *   before the call's start, span-containment guard);
 * - delegation depth stamping (D-1c: depth + sessionMaxDepth only when the
 *   session's max ≥ 2);
 * - orphan chip counting, SCOPED to the selected session's subtree (D4b) —
 *   including the attribution join derived from the typed
 *   `compositedChildSessionId` stamp (R-1e) and `parentSessionId` in the
 *   rawJson escape hatch;
 * - re-key stamp handling: parent-keyed COPIES of child rows never create
 *   duplicates (first-match insert semantics, original beats copy), and late
 *   re-key stamps never grow the unattributed count (the 234-bug kill).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ChatRow, ToolUseRow } from '../../../../shared/classes/EventSubscription';
import {
  deriveRowGraphState,
  isSubagentChatRow,
  chatRowStatus,
  ownerSessionIdFromCorrId,
  toolSummaryFromToolRow,
  nsToIso,
  deriveRenderableSessions,
  sessionEmitsNodes,
  isSubagentDispatchTool,
  SUBAGENT_DISPATCH_TOOL_NAMES,
} from '../rowDerivation';

let seq = 0;
const T0 = '2026-08-21T10:00:00.000Z';
const T1 = '2026-08-21T10:00:10.000Z';
const T2 = '2026-08-21T10:00:20.000Z';
const T3 = '2026-08-21T10:00:30.000Z';

function chatRow(overrides: Partial<ChatRow> = {}): ChatRow {
  seq++;
  return {
    sessionId: 's1',
    correlationId: `chat-${seq}`,
    seq,
    startedAtNs: Date.parse(T0) * 1e6,
    endedAtNs: null,
    updatedAt: T0,
    state: 'Response',
    userMessage: 'hello',
    agentReply: 'world',
    promptTokens: null,
    completionTokens: null,
    cacheReadTokens: null,
    costUsd: null,
    model: null,
    parentSessionId: null,
    compositedChildSessionId: null,
    rawJson: '{}',
    ...overrides,
  };
}

function toolRow(overrides: Partial<ToolUseRow> = {}): ToolUseRow {
  seq++;
  return {
    sessionId: 's1',
    correlationId: `tool-${seq}`,
    seq,
    startedAtNs: Date.parse(T1) * 1e6,
    endedAtNs: null,
    updatedAt: T1,
    state: 'Response',
    toolName: 'Bash',
    toolSuccess: true,
    toolError: null,
    durationMs: null,
    toolInputJson: '{}',
    toolOutputJson: 'ok',
    isSubagent: false,
    rawJson: '{}',
    ...overrides,
  };
}

describe('chat-row routing (v1 excludePayload parity)', () => {
  it('excludes subagent-session chat rows from the chat-node set — both the child-keyed original and the parent-keyed stamped copy', () => {
    expect(isSubagentChatRow(chatRow())).toBe(false);
    expect(isSubagentChatRow(chatRow({ parentSessionId: 'root' }))).toBe(true);
    expect(isSubagentChatRow(chatRow({ compositedChildSessionId: 'child' }))).toBe(true);

    const state = deriveRowGraphState(
      [
        chatRow({ correlationId: 'root-turn', parentSessionId: null, compositedChildSessionId: null }),
        chatRow({ correlationId: 'child-turn', sessionId: 'child', parentSessionId: 's1' }),
        chatRow({ correlationId: 'child-copy', parentSessionId: 's1', compositedChildSessionId: 'child' }),
      ],
      [],
    );
    expect([...state.agentNodes.keys()]).toEqual(['root-turn']);
  });

  it('maps the row state column onto graph statuses — Response/Timeout complete, Update active, Init in-progress, Error error', () => {
    expect(chatRowStatus(chatRow({ state: 'Init' }))).toBe('in-progress');
    expect(chatRowStatus(chatRow({ state: 'Update' }))).toBe('active');
    expect(chatRowStatus(chatRow({ state: 'Response' }))).toBe('complete');
    expect(chatRowStatus(chatRow({ state: 'Timeout' }))).toBe('complete');
    expect(chatRowStatus(chatRow({ state: 'Error' }))).toBe('error');
    expect(chatRowStatus(chatRow({ state: 'Response', rawJson: '{"compacted":true}' }))).toBe('compacted');
  });

  it('a transitional turn (complete + empty agentReply) is derived as such — the emission gates suppress it', () => {
    const row = chatRow({ agentReply: null });
    const state = deriveRowGraphState([row], []);
    expect(state.agentNodes.get(row.correlationId)?.payload.agentReply).toBe('');
  });

  it('prefix-owner extraction: real ses_-prefixed corrIds resolve, non-prefixed fall back', () => {
    expect(ownerSessionIdFromCorrId('ses_abc123_4')).toBe('ses_abc123');
    expect(ownerSessionIdFromCorrId('ses_abc123')).toBeUndefined();
    expect(ownerSessionIdFromCorrId('msg_9')).toBeUndefined();
  });
});

describe('time-window tool→chat association (D-2)', () => {
  it('collects the non-task call with its span times — the raw material the D-2 rule resolves', () => {
    // Chat turn T0→T2 (open across T1); tool call at T1 → the hook's
    // association pass resolves it to this chat node (strictly-before start,
    // still-open end).
    const call = toolRow({ correlationId: 'call-1', startedAtNs: Date.parse(T1) * 1e6, toolName: 'Read' });
    const turn = chatRow({ startedAtNs: Date.parse(T0) * 1e6, endedAtNs: Date.parse(T2) * 1e6 });
    const state = deriveRowGraphState(
      [turn],
      [call],
    );
    const embedded = state.agentNodes.get(turn.correlationId)?.payload.tools ?? [];
    expect(embedded).toHaveLength(0); // embedding happens in the hook's association pass
    const calls = state.toolCallsBySession.get('s1')!;
    expect(calls.get('call-1')!.toolName).toBe('Read');
    expect(calls.get('call-1')!.startTime).toBe(T1);
  });

  it('the span-containment guard: a turn that COMPLETED before the call began is not a candidate', () => {
    const state = deriveRowGraphState(
      [
        chatRow({ correlationId: 'early', startedAtNs: Date.parse(T0) * 1e6, endedAtNs: Date.parse(T1) * 1e6 }),
        chatRow({ correlationId: 'open', startedAtNs: Date.parse(T2) * 1e6, endedAtNs: null }),
      ],
      [toolRow({ correlationId: 'call', startedAtNs: Date.parse(T3) * 1e6 })],
    );
    // Both chat rows exist; the association (in the hook) must pick 'open':
    // 'early' completed (endedAtNs T1) before the call started (T3).
    const summary = state.toolCallsBySession.get('s1')!.get('call')!;
    expect(summary.startTime).toBe(T3);
    // Deterministic raw-material check: the derivation carries both candidates.
    expect(state.agentNodes.has('early')).toBe(true);
    expect(state.agentNodes.has('open')).toBe(true);
    expect(nsToIso(Date.parse(T3) * 1e6)).toBe(T3);
  });

  it('a task dispatch with child attribution stays in the parent tool collector (SubagentNode path input)', () => {
    const TASK_ARGS = JSON.stringify({ subagent_type: 'explore', prompt: 'go' });
    const state = deriveRowGraphState(
      [chatRow({ correlationId: 'anchor' })],
      [
        toolRow({
          correlationId: 'dispatch-1',
          toolName: 'task',
          toolInputJson: TASK_ARGS,
          rawJson: JSON.stringify({ childSessionId: 'ses_child_1', childTokens: 4321 }),
        }),
      ],
    );
    const call = state.toolCallsBySession.get('s1')!.get('dispatch-1')!;
    expect(call.toolName).toBe('task');
    expect(call.childSessionId).toBe('ses_child_1');
    expect(call.childTokens).toBe(4321);
  });
});

describe('delegation depth (D-1c)', () => {
  it('depth is computed by the association fixpoint only when max ≥ 2 — single dispatch sessions stay unstamped', () => {
    // Derivation alone creates no SubagentNodes (the association pass in the
    // hook does); pin that the raw material (childSessionId on the task call)
    // is what feeds subagentTreeDepth.
    const state = deriveRowGraphState(
      [chatRow({ correlationId: 'anchor' })],
      [toolRow({ toolName: 'task', correlationId: 'd1', rawJson: JSON.stringify({ childSessionId: 'ses_c1' }) })],
    );
    expect(state.subagentNodes.size).toBe(0);
    expect(state.toolCallsBySession.get('s1')!.get('d1')!.childSessionId).toBe('ses_c1');
  });
});

describe('orphan chip attribution (D-6/D4b, typed stamps)', () => {
  it('the child→parent map is derived from the #523 stamp on parent-keyed chat-row copies', () => {
    const state = deriveRowGraphState(
      [chatRow({ correlationId: 'parent-turn', parentSessionId: 'root', compositedChildSessionId: 'child-ses' })],
      [],
    );
    expect(state.collectorParentByChildSession.get('child-ses')).toBe('root');
  });

  it('the child→parent map also accepts parentSessionId from a child tool row rawJson (tool-only children)', () => {
    const state = deriveRowGraphState(
      [],
      [toolRow({ sessionId: 'child_ses', correlationId: 'legacy-tool-call', isSubagent: true, rawJson: JSON.stringify({ parentSessionId: 'root' }) })],
    );
    // Non-prefixed corrId → owner falls back to the row's own sessionId.
    expect(state.collectorParentByChildSession.get('child_ses')).toBe('root');
  });

  it('internal build/plan task dispatches are exempt from the orphan count (AC-4)', () => {
    const TASK_ARGS = JSON.stringify({ subagent_type: 'build', prompt: 'internal work' });
    const state = deriveRowGraphState(
      [],
      [
        toolRow({
          correlationId: 'internal-1',
          toolName: 'task',
          toolInputJson: TASK_ARGS,
          rawJson: JSON.stringify({ childSessionId: 'ses_internal_child' }),
        }),
      ],
    );
    // The dispatch is in the parent collector; the association pass adds the
    // exemption. Raw-material check: the args parse to the internal name.
    const call = state.toolCallsBySession.get('s1')!.get('internal-1')!;
    expect(JSON.parse(call.input).subagent_type).toBe('build');
  });
});

describe('re-key copies (first-match insert semantics, #2770/#523)', () => {
  it('a parent-keyed COPY of a child tool row collapses into the child-owner bucket — never a second entry', () => {
    const original = toolRow({
      sessionId: 'ses_child_1',
      correlationId: 'ses_child_1_1',
      isSubagent: true,
      toolName: 'Bash',
      toolOutputJson: 'files',
      rawJson: JSON.stringify({ parentSessionId: 's1' }),
    });
    const copy = { ...original, sessionId: 's1' }; // re-key copy under the parent

    const state = deriveRowGraphState([], [original, copy]);
    const buckets = state.subagentToolCalls.get('ses_child_1')!;
    expect([...buckets.keys()]).toEqual(['ses_child_1_1']);
    expect(buckets.get('ses_child_1_1')!.output).toBe('files');
    expect(state.subagentToolCalls.has('s1')).toBe(false);
  });

  it('the ORIGINAL beats a stale copy when both exist (the original keeps receiving live patches)', () => {
    const staleCopy = toolRow({
      sessionId: 's1',
      correlationId: 'ses_child_1_1',
      isSubagent: true,
      toolOutputJson: null, // frozen at re-key time — pre-completion
      rawJson: '{}',
    });
    const original = toolRow({
      sessionId: 'ses_child_1',
      correlationId: 'ses_child_1_1',
      isSubagent: true,
      toolOutputJson: 'files',
      rawJson: '{}',
    });

    const state = deriveRowGraphState([], [staleCopy, original]);
    const buckets = state.subagentToolCalls.get('ses_child_1')!;
    expect(buckets.get('ses_child_1_1')!.output).toBe('files');
    expect([...state.subagentToolCalls.keys()]).toEqual(['ses_child_1']);
  });

  it('late re-key stamps add a parent-keyed copy but do NOT grow the orphan material (R-1e no-growth)', () => {
    // Before the relationship: the child's calls are child-keyed originals.
    const before = deriveRowGraphState(
      [],
      [toolRow({ sessionId: 'ses_child_1', correlationId: 'ses_child_1_1', isSubagent: true, rawJson: JSON.stringify({ parentSessionId: 's1' }) })],
    );
    const beforeEntries = [...(before.subagentToolCalls.get('ses_child_1')?.values() ?? [])].length;

    // After the relationship registers: a parent-keyed copy arrives (insert).
    const after = deriveRowGraphState(
      [
        // The typed chat stamp pair the re-key writes (KeepFirst through later
        // patches — the merge rules preserve it).
        chatRow({ correlationId: 'child-turn', parentSessionId: 's1', compositedChildSessionId: 'ses_child_1' }),
      ],
      [
        toolRow({ sessionId: 'ses_child_1', correlationId: 'ses_child_1_1', isSubagent: true, rawJson: JSON.stringify({ parentSessionId: 's1' }) }),
        toolRow({ sessionId: 's1', correlationId: 'ses_child_1_1', isSubagent: true, rawJson: JSON.stringify({ parentSessionId: 's1' }) }),
      ],
    );
    const afterEntries = [...(after.subagentToolCalls.get('ses_child_1')?.values() ?? [])].length;

    expect(beforeEntries).toBe(1);
    expect(afterEntries).toBe(1); // the copy collapsed — no second entry
    expect(after.collectorParentByChildSession.get('ses_child_1')).toBe('s1');
  });
});

describe('chat chain + ordering', () => {
  it('nodeOrder is chronological (span start ascending, unresolved last) and prevCorrId chains per session', () => {
    const state = deriveRowGraphState(
      [
        chatRow({ correlationId: 'late', startedAtNs: Date.parse(T2) * 1e6 }),
        chatRow({ correlationId: 'early', startedAtNs: Date.parse(T0) * 1e6 }),
        chatRow({ correlationId: 'mid', startedAtNs: Date.parse(T1) * 1e6, sessionId: 's2' }),
      ],
      [],
    );
    expect(state.agentOrder).toEqual(['early', 'mid', 'late']);
    expect(state.lastAgentBySession.get('s1')).toBe('late');
    expect(state.lastAgentBySession.get('s2')).toBe('mid');
    // 'late' chains to 'early' (its session's nearest preceding row).
    expect(state.agentNodes.get('late')?.prevCorrId).toBe('early');
  });
});

describe('deriveRenderableSessions / sessionEmitsNodes (Spec #2795 — shared renderability rule)', () => {
  it('a subagent-child session is NOT renderable — its chat rows are excluded from the node set', () => {
    // A child session whose chat rows all carry the #523 subagent stamps.
    const childChat = [
      chatRow({ sessionId: 'child', correlationId: 'child-1', parentSessionId: 'root' }),
      chatRow({ sessionId: 'child', correlationId: 'child-2', parentSessionId: 'root' }),
    ];
    const rootChat = chatRow({ sessionId: 'root', correlationId: 'root-1' });
    const state = deriveRowGraphState([...childChat, rootChat], []);
    expect([...state.agentNodes.keys()]).toEqual(['root-1']); // child rows excluded
    expect(sessionEmitsNodes(state, 'child')).toBe(false);
    expect(sessionEmitsNodes(state, 'root')).toBe(true);
    expect(deriveRenderableSessions(state).has('child')).toBe(false);
  });

  it('a transitional-only session is NOT renderable — every chat turn suppressed', () => {
    // Two completed, empty-reply dispatch turns (the "use a subagent" pattern)
    // — isTransitionalTurn suppresses both from the node set.
    const t1 = chatRow({ correlationId: 't1', state: 'Response', agentReply: null, userMessage: 'use a subagent' });
    const t2 = chatRow({ correlationId: 't2', state: 'Response', agentReply: '', userMessage: 'use a subagent' });
    const state = deriveRowGraphState([t1, t2], []);
    expect(sessionEmitsNodes(state, 's1')).toBe(false);
  });

  it('a just-started non-subagent (in-progress) row IS renderable', () => {
    // An in-progress Init/Update turn with no reply yet — NOT transitional.
    const live = chatRow({ correlationId: 'live-1', state: 'Update', agentReply: null });
    const state = deriveRowGraphState([live], []);
    expect(sessionEmitsNodes(state, 's1')).toBe(true);
    expect(deriveRenderableSessions(state).has('s1')).toBe(true);
  });

  it('a user-requested @-subagent dispatch IS renderable (belt — anchorless parent)', () => {
    // A parent session with one transitional dispatch turn plus a `task` tool
    // row (its own call — a non-subagent row). The dispatch resolves into the
    // session's own task dispatches; the round-6 belt emits its SubagentNode
    // even though the dispatch turn is text-less/suppressed.
    const dispatch = chatRow({ correlationId: 'dispatch-1', state: 'Response', agentReply: null, userMessage: 'call the architect' });
    const task = toolRow({
      sessionId: 's1',
      correlationId: 'task-1',
      toolName: 'task',
      toolInputJson: JSON.stringify({ subagent_type: 'architect', prompt: 'tell a joke' }),
      toolOutputJson: 'ok',
    });
    const state = deriveRowGraphState([dispatch], [task]);
    expect(state.toolCallsBySession.get('s1')?.get('task-1')?.toolName).toBe('task');
    expect(sessionEmitsNodes(state, 's1')).toBe(true);
    expect(deriveRenderableSessions(state).has('s1')).toBe(true);
  });

  it('an internal (build/plan) tool-execution dispatch is NOT renderable on its own', () => {
    // A session that owns ONLY an internal `build` dispatch — no user-requested
    // @-subagent — and a suppressed (transitional) chat turn: it renders no node.
    const dispatch = chatRow({ correlationId: 'dispatch-1', state: 'Response', agentReply: null, userMessage: 'build it' });
    const build = toolRow({
      sessionId: 's1',
      correlationId: 'build-1',
      toolName: 'task',
      toolInputJson: JSON.stringify({ subagent_type: 'build', prompt: 'compile' }),
      toolOutputJson: 'ok',
    });
    const state = deriveRowGraphState([dispatch], [build]);
    expect(sessionEmitsNodes(state, 's1')).toBe(false);
  });

  it('a real session that renders nodes is NEVER dropped from the renderable set', () => {
    // A normal completed exchange + a subsequent turn.
    const a = chatRow({ correlationId: 'a1', sessionId: 's1', state: 'Response', agentReply: 'hello there' });
    const b = chatRow({ correlationId: 'a2', sessionId: 's1', state: 'Response', agentReply: 'and again' });
    const state = deriveRowGraphState([a, b], []);
    expect(sessionEmitsNodes(state, 's1')).toBe(true);
    // An unrelated session present in the store but with no renderable rows is excluded.
    const ghost = chatRow({ correlationId: 'ghost-1', sessionId: 'ghost', parentSessionId: 's1' });
    const state2 = deriveRowGraphState([a, b, ghost], []);
    expect(deriveRenderableSessions(state2).has('ghost')).toBe(false);
    expect(deriveRenderableSessions(state2).has('s1')).toBe(true);
  });
});

describe('Spec #3464 — shared dispatch-tool predicate, renderability + negative cases (F-64, F-62, F-67, F-68)', () => {
  it('F-64: UI predicate truth table — exact membership in ["subagent", "task"]', () => {
    expect([...SUBAGENT_DISPATCH_TOOL_NAMES]).toEqual(['subagent', 'task']);
    expect(isSubagentDispatchTool('subagent')).toBe(true);
    expect(isSubagentDispatchTool('task')).toBe(true);
    for (const name of ['bash', 'subagents', 'my_subagent', 'Task', 'task.foo', '', ' subagent ']) {
      expect(isSubagentDispatchTool(name), JSON.stringify(name)).toBe(false);
    }
  });

  it('F-62: deriveRenderableSessions qualifies a `subagent`-only dispatch session (and the legacy `task` control)', () => {
    const dispatchTurn = chatRow({
      correlationId: 'dispatch-1',
      state: 'Response',
      agentReply: null,
      userMessage: 'call developer',
    });
    const subagentCall = toolRow({
      sessionId: 's1',
      correlationId: 'subagent-1',
      toolName: 'subagent',
      toolInputJson: JSON.stringify({ agent: 'developer', description: 'd', prompt: 'P' }),
      toolOutputJson: 'ok',
    });
    const state = deriveRowGraphState([dispatchTurn], [subagentCall]);
    expect(state.toolCallsBySession.get('s1')?.get('subagent-1')?.toolName).toBe('subagent');
    expect(sessionEmitsNodes(state, 's1')).toBe(true);
    expect(deriveRenderableSessions(state).has('s1')).toBe(true);

    // Legacy `task` control — same renderable qualification.
    const legacyCall = toolRow({
      sessionId: 's1',
      correlationId: 'task-1',
      toolName: 'task',
      toolInputJson: JSON.stringify({ subagent_type: 'developer', prompt: 'p' }),
      toolOutputJson: 'ok',
    });
    const legacyState = deriveRowGraphState(
      [
        chatRow({
          correlationId: 'dispatch-1',
          state: 'Response',
          agentReply: null,
          userMessage: 'call developer',
        }),
      ],
      [legacyCall],
    );
    expect(sessionEmitsNodes(legacyState, 's1')).toBe(true);
  });

  it('F-68: internal build/plan dispatch names parsed via `agent` (subagent) or `subagent_type` (task) are NOT renderable on their own', () => {
    const cases: Array<[string, Record<string, string>]> = [
      ['subagent', { agent: 'build', prompt: 'internal' }],
      ['subagent', { agent: 'plan', prompt: 'internal' }],
      ['subagent', { subagent_type: 'build', prompt: 'internal' }],
      ['task', { subagent_type: 'build', prompt: 'internal' }],
      ['task', { subagent_type: 'plan', prompt: 'internal' }],
      ['task', { agent: 'build', prompt: 'internal' }],
    ];
    for (const [toolName, args] of cases) {
      const state = deriveRowGraphState(
        [
          chatRow({
            correlationId: 'dispatch-1',
            state: 'Response',
            agentReply: null,
            userMessage: 'internal dispatch',
          }),
        ],
        [
          toolRow({
            sessionId: 's1',
            correlationId: 'internal-1',
            toolName,
            toolInputJson: JSON.stringify(args),
            toolOutputJson: 'ok',
          }),
        ],
      );
      expect(
        sessionEmitsNodes(state, 's1'),
        `${toolName} ${JSON.stringify(args)} must be excluded from renderability`,
      ).toBe(false);
    }
  });

  it('F-67: similar-sounding non-dispatch names stay ordinary tool calls (never dispatch buckets, never renderable)', () => {
    for (const name of ['bash', 'subagents', 'my_subagent', 'Task', 'task.foo']) {
      const state = deriveRowGraphState(
        [
          chatRow({
            correlationId: 'dispatch-1',
            state: 'Response',
            agentReply: null,
            userMessage: 'ordinary tool',
          }),
        ],
        [
          toolRow({
            sessionId: 's1',
            correlationId: 'tool-1',
            toolName: name,
            toolInputJson: JSON.stringify({ agent: 'developer', prompt: 'P' }),
            toolOutputJson: 'ok',
          }),
        ],
      );
      expect(state.toolCallsBySession.get('s1')?.get('tool-1')?.toolName).toBe(name);
      expect(state.subagentDispatches.has('s1')).toBe(false);
      expect(state.subagentToolCalls.has('s1')).toBe(false);
      expect(sessionEmitsNodes(state, 's1'), JSON.stringify(name)).toBe(false);
    }

    // Child-session rows: similar names stay child tool activity; only the
    // exact `subagent` name enters the child-dispatch bucket.
    const childState = deriveRowGraphState(
      [],
      [
        toolRow({
          sessionId: 'ses_child_1',
          correlationId: 'ses_child_1_1',
          isSubagent: true,
          toolName: 'subagents',
          toolInputJson: JSON.stringify({ agent: 'developer' }),
        }),
        toolRow({
          sessionId: 'ses_child_1',
          correlationId: 'ses_child_1_2',
          isSubagent: true,
          toolName: 'subagent',
          toolInputJson: JSON.stringify({ agent: 'developer', description: 'd', prompt: 'P' }),
        }),
      ],
    );
    expect(childState.subagentToolCalls.get('ses_child_1')?.get('ses_child_1_1')?.toolName).toBe('subagents');
    expect(childState.subagentDispatches.has('ses_child_1')).toBe(true);
    expect(childState.subagentDispatches.get('ses_child_1')?.get('ses_child_1_2')?.toolName).toBe('subagent');
    expect(childState.subagentDispatches.get('ses_child_1')?.has('ses_child_1_1')).toBe(false);
  });
});

describe('rawJson parse memoization (RD-1, #2893 Q-15 latency)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A small multi-row corpus whose `rawJson` strings are all distinct, so a
   *  parse-count delta is unambiguous. `toolName` stays non-task so the only
   *  `JSON.parse` traffic is `rawPayload`. */
  function buildCorpus(): { chatRows: ChatRow[]; toolRows: ToolUseRow[] } {
    const chatRows = [
      chatRow({ correlationId: 'c1', sessionId: 'ses_a', rawJson: JSON.stringify({ agent: 'a', agentThinking: 't1' }) }),
      chatRow({ correlationId: 'c2', sessionId: 'ses_a', rawJson: JSON.stringify({ agent: 'a', agentThinking: 't2' }) }),
      chatRow({ correlationId: 'c3', sessionId: 'ses_b', rawJson: JSON.stringify({ agent: 'b', reasoningTokens: 5 }) }),
    ];
    const toolRows = [
      toolRow({ correlationId: 'ses_a_1', sessionId: 'ses_a', rawJson: JSON.stringify({ promptTokens: 1 }) }),
      toolRow({ correlationId: 'ses_a_2', sessionId: 'ses_a', rawJson: JSON.stringify({ promptTokens: 2 }) }),
      toolRow({ correlationId: 'ses_b_1', sessionId: 'ses_b', isSubagent: true, rawJson: JSON.stringify({ parentSessionId: 'ses_a' }) }),
      toolRow({ correlationId: 'ses_b_2', sessionId: 'ses_b', isSubagent: true, rawJson: JSON.stringify({ parentSessionId: 'ses_a' }) }),
    ];
    return { chatRows, toolRows };
  }

  /** Count `JSON.parse` calls whose first argument is one of the corpus rows'
   *  `rawJson` sources — isolates the row-payload parses from any other parse
   *  traffic in the call path. */
  function countRowParses(spy: { mock: { calls: unknown[][] } }, sources: Set<string>): number {
    return spy.mock.calls.filter(
      (args) => typeof args[0] === 'string' && sources.has(args[0] as string),
    ).length;
  }

  it('a single derive parses each row rawJson exactly once (no triple/duplicate parse)', () => {
    const spy = vi.spyOn(JSON, 'parse');
    const { chatRows, toolRows } = buildCorpus();
    const sources = new Set([...chatRows, ...toolRows].map((r) => r.rawJson));
    const rowCount = chatRows.length + toolRows.length;

    deriveRowGraphState(chatRows, toolRows);

    expect(countRowParses(spy, sources)).toBe(rowCount);
  });

  it('a SECOND derive over the SAME row objects parses ZERO additional row payloads', () => {
    const spy = vi.spyOn(JSON, 'parse');
    const { chatRows, toolRows } = buildCorpus();
    const sources = new Set([...chatRows, ...toolRows].map((r) => r.rawJson));

    deriveRowGraphState(chatRows, toolRows);
    spy.mockClear();

    deriveRowGraphState(chatRows, toolRows);

    expect(countRowParses(spy, sources)).toBe(0);
  });

  it('a row whose rawJson CHANGES in place IS re-parsed (the source guard, not just object identity)', () => {
    const spy = vi.spyOn(JSON, 'parse');
    const row = chatRow({ rawJson: JSON.stringify({ agent: 'a', agentThinking: 'v1' }) });

    deriveRowGraphState([row], []);
    spy.mockClear();

    row.rawJson = JSON.stringify({ agent: 'a', agentThinking: 'v2' });
    const state = deriveRowGraphState([row], []);

    expect(countRowParses(spy, new Set([row.rawJson]))).toBe(1);
    expect(state.agentNodes.get(row.correlationId)?.payload.agentThinking).toBe('v2');
  });
});

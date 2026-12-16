/**
 * handlers/session.test.ts — ST-2 session lifecycle emission contract (Spec #3197).
 *
 * Pins, per event, what the Rust ingest classifier depends on:
 *   · `session.created` → `session.created` log body + `fredo.session.count`
 *     metric (+ a `fredo.session` span with the child→parent link for a child);
 *   · `session.inbox.enqueued` → `user_prompt` log body + the turn-root
 *     `fredo.session` span with the R-1.1 attribute set;
 *   · `session.execution.succeeded|failed|interrupted` → the closed session span
 *     (status + `status_message`), the session metrics, and the
 *     `session.idle` / `session.error` log bodies;
 *   · the `sweepSession` invariant: an interruption closes every open tool/LLM
 *     span of the session (R-4.2) and a span is `.end()`ed BEFORE its map entry
 *     is dropped.
 *
 * Every payload literal is typed against `V2EventOf<…>` (derived from the pinned
 * package typings), so a shape drift is a compile error here, not a silent miss.
 */

import { describe, expect, test } from "bun:test";
import { ROOT_CONTEXT, SpanStatusCode } from "@opentelemetry/api";
import type { Attributes, SpanOptions, Tracer } from "@opentelemetry/api";
import type { LogRecord } from "@opentelemetry/api-logs";
import {
  handleSessionCreated,
  handleSessionInboxEnqueued,
  handleSessionIdle,
  handleExecutionFailed,
  handleExecutionInterrupted,
  handleExecutionSucceeded,
  resolveParentSessionId,
  routingParentSessionId,
} from "./session";
import { handleStepStarted, handleStepEnded } from "./message";
import { handleToolCalled, handleToolInputStarted, handleToolSuccess } from "./tool";
import { handleV2Event } from "../index";
import {
  ATTR_SESSION_ID,
  ATTR_AGENT_TYPE,
  ATTR_IS_SUBAGENT,
  ATTR_PARENT_SESSION_ID,
  ATTR_CHILD_SESSION_ID,
  ATTR_CHILD_AGENT,
  ATTR_CHILD_TOTAL_TOKENS,
  ATTR_CHILD_TOTAL_COST,
  ATTR_CHILD_TOTAL_MESSAGES,
  ATTR_CHILD_INPUT_TOKENS,
  ATTR_CHILD_CACHE_READ_TOKENS,
  ATTR_CHILD_REASONING_TOKENS,
  ATTR_CHILD_OUTPUT_TOKENS,
  ATTR_DISPATCH_TOOL_CALL_ID,
  ATTR_DISPATCH_PARENT_SESSION_ID,
  ATTR_TOTAL_TOKENS,
  ATTR_TOTAL_COST,
  ATTR_TOTAL_MESSAGES,
  ATTR_PROMPT_LENGTH,
  ATTR_MODEL,
  LOG_SESSION_CREATED,
  LOG_SESSION_IDLE,
  LOG_SESSION_ERROR,
  LOG_USER_PROMPT,
} from "../telemetry-constants";
import {
  ATTR_OP_NAME,
  EXCEPTION_MESSAGE,
  GEN_AI_CONVERSATION_ID,
  GEN_AI_EVENT_EXCEPTION,
  GEN_AI_INPUT_MESSAGES,
  OP_NAME_SESSION,
  LINK_ATTR_PARENT_SESSION_ID,
  LINK_ATTR_RELATIONSHIP_TYPE,
  RELATIONSHIP_TYPE_PARENT_CHILD,
} from "../genai-conventions";
import type { HandlerContext, Instruments, V2EventOf } from "../types";
import {
  PROJECT_DIRECTORY_ATTR,
  PROJECT_ID_ATTR,
  captureProjectIdentity,
} from "../project-identity";

// ── Recording harness: every emission seam is captured, not mocked away ──────

/**
 * The project identity `setup(context)` captures (Spec #3142 ST-6), built
 * through the REAL capture off a `Location.Info`-shaped value (every brand is a
 * plain string at runtime — ST-0 §1), so the double IS the setup-time value
 * rather than a hand-made literal.
 */
const PROJECT_IDENTITY = captureProjectIdentity({
  directory: "/repo/cwd",
  workspaceID: "ws_3142",
  project: { id: "prj_3142", directory: "/repo", canonical: "/repo" },
} as unknown as Parameters<typeof captureProjectIdentity>[0]);

/** The attribute map as it crosses the OTLP wire. */
function serialized(attributes: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(attributes)) as Record<string, unknown>;
}

type RecordedSpan = {
  name: string;
  options: SpanOptions | undefined;
  attributes: Record<string, unknown>;
  status?: { code: number; message?: string };
  events: { name: string; attributes: Record<string, unknown> }[];
  ended: boolean;
};

type MetricRecord = { name: string; value: number; attributes: Attributes };

function harness(): {
  ctx: HandlerContext;
  spans: RecordedSpan[];
  logs: LogRecord[];
  metrics: MetricRecord[];
  flushes: () => number;
} {
  const spans: RecordedSpan[] = [];
  const logs: LogRecord[] = [];
  const metrics: MetricRecord[] = [];
  const state = { flushes: 0 };

  const counter = (name: string) => ({
    add: (value: number, attributes?: Attributes) =>
      metrics.push({ name, value, attributes: attributes ?? {} }),
  });
  const histogram = (name: string) => ({
    record: (value: number, attributes?: Attributes) =>
      metrics.push({ name, value, attributes: attributes ?? {} }),
  });

  const tracer = {
    startSpan: (name: string, options?: SpanOptions) => {
      const rec: RecordedSpan = {
        name,
        options,
        attributes: { ...((options?.attributes ?? {}) as Record<string, unknown>) },
        events: [],
        ended: false,
      };
      spans.push(rec);
      return {
        setAttributes: (attrs: Attributes) => Object.assign(rec.attributes, attrs),
        setAttribute: (key: string, value: unknown) => {
          rec.attributes[key] = value;
        },
        addEvent: (eventName: string, attributes?: Attributes) =>
          rec.events.push({
            name: eventName,
            attributes: { ...((attributes ?? {}) as Record<string, unknown>) },
          }),
        setStatus: (status: { code: number; message?: string }) => {
          rec.status = status;
        },
        end: () => {
          rec.ended = true;
        },
        spanContext: () => ({
          traceId: "a".repeat(32),
          spanId: "b".repeat(16),
          traceFlags: 1,
        }),
      };
    },
  } as unknown as Tracer;

  const instruments = {
    sessionCounter: counter("fredo.session.count"),
    tokenCounter: counter("fredo.token.usage"),
    costCounter: counter("fredo.cost.usage"),
    toolDurationHistogram: histogram("fredo.tool.duration"),
    genAiOperationDuration: histogram("gen_ai.client.operation.duration"),
    genAiTokenUsage: histogram("gen_ai.client.token.usage"),
    genAiExecuteToolDuration: histogram("gen_ai.execute_tool.duration"),
    genAiInvokeAgentDuration: histogram("gen_ai.invoke_agent.duration"),
    genAiTimeToFirstChunk: histogram("gen_ai.client.operation.time_to_first_chunk"),
    genAiTimePerOutputChunk: histogram("gen_ai.client.operation.time_per_output_chunk"),
    genAiInferenceCalls: histogram("gen_ai.invoke_agent.inference_calls"),
    genAiToolCalls: histogram("gen_ai.invoke_agent.tool_calls"),
  } as unknown as Instruments;

  const ctx = {
    log: () => {},
    emitLog: (record: LogRecord) => {
      logs.push(record);
    },
    instruments,
    pendingToolSpans: new Map(),
    pendingToolInputs: new Map(),
    pendingPermissions: new Map(),
    sessionTotals: new Map(),
    sessionTurns: new Map(),
    tracer,
    tracePrefix: "fredo.",
    rootContext: () => ROOT_CONTEXT,
    runSpans: new Map(),
    runSpanContexts: new Map(),
    activeRuns: new Map(),
    assistantRuns: new Map(),
    pendingRuns: new Map(),
    runInputs: new Map(),
    sessionSpans: new Map(),
    sessionSpanContexts: new Map(),
    messageSpans: new Map(),
    messageOutputs: new Map(),
    messageThinking: new Map(),
    pendingSubagentInstructions: new Map(),
    messageMeta: new Map(),
    pendingChildCompletions: new Map(),
    dispatchByChildSession: new Map(),
    registeredSessions: new Set(),
    // Spec #3142 ST-6: the setup-captured project identity every session
    // emission carries (the "present" world).
    projectIdentity: PROJECT_IDENTITY,
    suppressParentRouting: false,
    onExporterFlush: () => {
      state.flushes += 1;
    },
  } as unknown as HandlerContext;

  return {
    ctx,
    spans,
    logs,
    metrics,
    flushes: () => state.flushes,
  };
}

// ── Typed event literals ────────────────────────────────────────────────────

const durable = { aggregateID: "agg", seq: 1, version: 1 } as const;
/** `session.tool.success` carries the v2 durable envelope shape (as in tool.test.ts). */
const durableV2 = { aggregateID: "agg", seq: 2, version: 2 } as const;
const SESSION = "ses_parent";
const CHILD = "ses_child";

function sessionCreated(
  sessionID: string,
  created: number,
  extra: { parentID?: string; agent?: string } = {},
): V2EventOf<"session.created"> {
  return {
    id: `evt-created-${sessionID}`,
    created,
    type: "session.created",
    durable,
    data: {
      sessionID,
      projectID: "prj",
      location: { directory: "/repo" },
      slug: sessionID,
      version: "2.4.1",
      model: { id: "claude-sonnet", providerID: "anthropic" },
      ...(extra.agent ? { agent: extra.agent } : {}),
      ...(extra.parentID ? { parentID: extra.parentID } : {}),
    },
  };
}

function inboxEnqueued(sessionID: string, created: number, text: string): V2EventOf<"session.inbox.enqueued"> {
  return {
    id: `evt-inbox-${sessionID}`,
    created,
    type: "session.inbox.enqueued",
    durable,
    data: {
      sessionID,
      inboxID: "msg_user",
      item: { type: "user", payload: { text }, delivery: "queue" },
    },
  };
}

function executionSucceeded(sessionID: string, created: number): V2EventOf<"session.execution.succeeded"> {
  return {
    id: `evt-ok-${sessionID}`,
    created,
    type: "session.execution.succeeded",
    durable,
    data: { sessionID },
  };
}

function executionFailed(sessionID: string, created: number): V2EventOf<"session.execution.failed"> {
  return {
    id: `evt-fail-${sessionID}`,
    created,
    type: "session.execution.failed",
    durable,
    data: { sessionID, error: { type: "APIError", message: "boom" } },
  };
}

function executionInterrupted(
  sessionID: string,
  created: number,
): V2EventOf<"session.execution.interrupted"> {
  return {
    id: `evt-int-${sessionID}`,
    created,
    type: "session.execution.interrupted",
    durable,
    data: { sessionID, reason: "user" },
  };
}

function idle(sessionID: string, created: number): V2EventOf<"session.idle"> {
  return { id: `evt-idle-${sessionID}`, created, type: "session.idle", data: { sessionID } };
}

/** A minimal completed step, used to attribute usage to the session totals. */
function stepStarted(
  sessionID: string,
  created: number,
  agent = "build",
): V2EventOf<"session.step.started"> {
  return {
    id: `evt-step-${sessionID}`,
    created,
    type: "session.step.started",
    durable,
    data: {
      sessionID,
      assistantMessageID: "msg_a",
      agent,
      model: { id: "claude-sonnet", providerID: "anthropic" },
      started: created,
    },
  };
}

/** The step's terminal, carrying usage — the source of the session totals. */
function stepEnded(sessionID: string, created: number): V2EventOf<"session.step.ended"> {
  return {
    id: `evt-step-ended-${sessionID}`,
    created,
    type: "session.step.ended",
    durable,
    data: {
      sessionID,
      assistantMessageID: "msg_a",
      finish: "stop",
      cost: 0.01,
      tokens: { input: 10, output: 5, reasoning: 0, cache: { read: 0, write: 0 } },
    },
  };
}

function toolCalled(sessionID: string, created: number): V2EventOf<"session.tool.called"> {
  return {
    id: `evt-tool-${sessionID}`,
    created,
    type: "session.tool.called",
    durable,
    data: {
      sessionID,
      assistantMessageID: "msg_a",
      id: "call-1",
      input: { path: "a.ts" },
      executed: true,
    },
  };
}

/** The log body of a record (`event.name` mirror + body are both pinned). */
function bodies(logs: LogRecord[]): string[] {
  return logs.map((record) => String(record.body));
}

function logFor(logs: LogRecord[], body: string): LogRecord | undefined {
  return logs.find((record) => record.body === body);
}

// ── session.created ─────────────────────────────────────────────────────────

describe("session.created", () => {
  test("primary: logs session.created, counts the session, opens no span", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);

    expect(bodies(h.logs)).toEqual([LOG_SESSION_CREATED]);
    const record = logFor(h.logs, LOG_SESSION_CREATED)!;
    expect(record.attributes?.["event.name"]).toBe(LOG_SESSION_CREATED);
    expect(record.attributes?.[ATTR_SESSION_ID]).toBe(SESSION);
    expect(record.attributes?.[ATTR_IS_SUBAGENT]).toBe(false);
    expect(record.attributes?.["agent"]).toBe("build");
    expect(record.attributes?.["agent.type"]).toBe("primary");

    expect(h.metrics.map((m) => m.name)).toEqual(["fredo.session.count"]);
    expect(h.metrics[0]!.attributes[ATTR_SESSION_ID]).toBe(SESSION);
    expect(h.metrics[0]!.attributes[ATTR_IS_SUBAGENT]).toBe(false);

    expect(h.spans).toHaveLength(0);
    const totals = h.ctx.sessionTotals.get(SESSION)!;
    expect(totals.agentType).toBe("primary");
    expect(totals.parentId).toBeUndefined();
  });

  test("child: opens fredo.session with the R-1.4 attribute set and a child→parent link", () => {
    const h = harness();
    // The parent must have a live span for the LINK to resolve.
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "parent prompt"), h.ctx);
    expect(h.spans).toHaveLength(1);

    handleSessionCreated(sessionCreated(CHILD, 110, { parentID: SESSION }), h.ctx);

    const childSpan = h.spans[1]!;
    expect(childSpan.name).toBe("fredo.session");
    expect(childSpan.attributes[ATTR_OP_NAME]).toBe(OP_NAME_SESSION);
    expect(childSpan.attributes[GEN_AI_CONVERSATION_ID]).toBe(CHILD);
    expect(childSpan.attributes[ATTR_SESSION_ID]).toBe(CHILD);
    expect(childSpan.attributes[ATTR_PARENT_SESSION_ID]).toBe(SESSION);
    expect(childSpan.attributes[ATTR_AGENT_TYPE]).toBe("subagent");
    expect(childSpan.attributes[ATTR_IS_SUBAGENT]).toBe(true);

    const links = childSpan.options?.links ?? [];
    expect(links).toHaveLength(1);
    expect(links[0]!.attributes?.[LINK_ATTR_PARENT_SESSION_ID]).toBe(SESSION);
    expect(links[0]!.attributes?.[LINK_ATTR_RELATIONSHIP_TYPE]).toBe(
      RELATIONSHIP_TYPE_PARENT_CHILD,
    );
  });

  test("child: FREDO_SUPPRESS_PARENT_ROUTING drops the parent attribute (legacy-shaped)", () => {
    const h = harness();
    h.ctx.suppressParentRouting = true;
    handleSessionCreated(sessionCreated(CHILD, 110, { parentID: SESSION }), h.ctx);
    const childSpan = h.spans[0]!;
    expect(childSpan.attributes[ATTR_PARENT_SESSION_ID]).toBeUndefined();
    // The role still says subagent — suppression only removes the self-carried
    // routing attribute; the event's own parentID is still recorded in totals.
    expect(childSpan.attributes[ATTR_IS_SUBAGENT]).toBe(true);
    expect(h.ctx.sessionTotals.get(CHILD)!.parentId).toBe(SESSION);
  });
});

// ── session.inbox.enqueued ──────────────────────────────────────────────────

describe("session.inbox.enqueued", () => {
  test("primary: user_prompt log + the R-1.1 turn-root span", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "hello marker"), h.ctx);

    const promptLog = logFor(h.logs, LOG_USER_PROMPT)!;
    expect(promptLog.attributes?.["event.name"]).toBe(LOG_USER_PROMPT);
    expect(promptLog.attributes?.[ATTR_SESSION_ID]).toBe(SESSION);
    expect(promptLog.attributes?.[ATTR_PROMPT_LENGTH]).toBe("hello marker".length);
    expect(promptLog.attributes?.[ATTR_MODEL]).toBe("anthropic/claude-sonnet");

    expect(h.spans).toHaveLength(1);
    const span = h.spans[0]!;
    expect(span.name).toBe("fredo.session");
    expect(span.attributes[ATTR_OP_NAME]).toBe(OP_NAME_SESSION);
    expect(span.attributes[GEN_AI_CONVERSATION_ID]).toBe(SESSION);
    expect(span.attributes[ATTR_SESSION_ID]).toBe(SESSION);
    expect(span.attributes["agent"]).toBe("build");
    expect(span.attributes[ATTR_AGENT_TYPE]).toBe("primary");
    expect(span.attributes[ATTR_IS_SUBAGENT]).toBe(false);
    expect(span.attributes["prompt"]).toBe("hello marker");
    expect(span.attributes[ATTR_MODEL]).toBe("anthropic/claude-sonnet");
    // Content keys are JSON STRINGS, never object arrays.
    const inputMessages = span.attributes[GEN_AI_INPUT_MESSAGES];
    expect(typeof inputMessages).toBe("string");
    expect((JSON.parse(inputMessages as string) as { parts: { content: string }[] }[])[0]!.parts[0]!
      .content).toBe("hello marker");
  });

  test("a non-user inbox item emits nothing (never fabricate a prompt)", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    const before = h.logs.length;
    handleSessionInboxEnqueued(
      {
        id: "evt-compaction",
        created: 101,
        type: "session.inbox.enqueued",
        durable,
        data: {
          sessionID: SESSION,
          inboxID: "msg_c",
          item: { type: "compaction", payload: {}, delivery: "queue" },
        },
      },
      h.ctx,
    );
    expect(h.logs).toHaveLength(before);
    expect(h.spans).toHaveLength(0);
  });

  test("a second turn refreshes the SAME session span (one span per session)", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "first"), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 102, "second"), h.ctx);
    expect(h.spans).toHaveLength(1);
    expect(h.spans[0]!.attributes["prompt"]).toBe("second");
  });
});

// ── session.execution.* ─────────────────────────────────────────────────────

describe("session.execution.succeeded", () => {
  test("closes the span OK with totals, records the session metrics once, logs session.idle", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "hi"), h.ctx);
    handleExecutionSucceeded(executionSucceeded(SESSION, 200), h.ctx);

    const span = h.spans[0]!;
    expect(span.ended).toBe(true);
    expect(span.status?.code).toBe(SpanStatusCode.OK);
    expect(span.attributes[ATTR_TOTAL_TOKENS]).toBe(0);
    expect(span.attributes[ATTR_TOTAL_COST]).toBe(0);
    expect(span.attributes[ATTR_TOTAL_MESSAGES]).toBe(0);

    const idleLog = logFor(h.logs, LOG_SESSION_IDLE)!;
    expect(idleLog.attributes?.["event.name"]).toBe(LOG_SESSION_IDLE);
    expect(idleLog.attributes?.[ATTR_SESSION_ID]).toBe(SESSION);

    expect(h.metrics.some((m) => m.name === "gen_ai.invoke_agent.duration")).toBe(true);
    expect(h.metrics.some((m) => m.name === "gen_ai.client.operation.duration")).toBe(true);
    // No zero placeholder rows: a session with no calls emits no count metrics.
    expect(h.metrics.some((m) => m.name === "gen_ai.invoke_agent.inference_calls")).toBe(false);
    expect(h.metrics.some((m) => m.name === "gen_ai.invoke_agent.tool_calls")).toBe(false);

    expect(h.ctx.sessionTotals.size).toBe(0);
    expect(h.ctx.sessionSpans.size).toBe(0);
  });

  test("a second close of the same session records nothing twice", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    handleExecutionSucceeded(executionSucceeded(SESSION, 200), h.ctx);
    const afterFirst = h.metrics.length;
    const logsAfterFirst = h.logs.length;
    handleExecutionSucceeded(executionSucceeded(SESSION, 201), h.ctx);
    handleSessionIdle(idle(SESSION, 202), h.ctx);
    expect(h.metrics).toHaveLength(afterFirst);
    expect(h.logs).toHaveLength(logsAfterFirst);
  });
});

describe("session.execution.failed", () => {
  test("closes the span ERROR with error/exception event and logs session.error", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "hi"), h.ctx);
    handleExecutionFailed(executionFailed(SESSION, 200), h.ctx);

    const span = h.spans[0]!;
    expect(span.ended).toBe(true);
    expect(span.status?.code).toBe(SpanStatusCode.ERROR);
    expect(span.status?.message).toContain("APIError");
    expect(span.attributes["error"]).toContain("APIError: boom");

    const exceptionEvent = span.events.find((e) => e.name === GEN_AI_EVENT_EXCEPTION);
    expect(exceptionEvent).toBeDefined();
    expect(exceptionEvent!.attributes["exception.type"]).toBe("APIError");
    expect(exceptionEvent!.attributes[EXCEPTION_MESSAGE]).toContain("boom");

    const errorLog = logFor(h.logs, LOG_SESSION_ERROR)!;
    expect(errorLog.attributes?.["event.name"]).toBe(LOG_SESSION_ERROR);
    expect(errorLog.attributes?.["error"]).toContain("boom");
    // The failed operation's duration carries error.type.
    const duration = h.metrics.find((m) => m.name === "gen_ai.invoke_agent.duration")!;
    expect(duration.attributes["error.type"]).toBe("APIError");
  });
});

describe("session.execution.interrupted (R-4.2)", () => {
  test("closes the session ERROR, sweeps every open tool/LLM span, logs the interruption", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "run it"), h.ctx);
    handleStepStarted(stepStarted(SESSION, 110), h.ctx);
    handleToolInputStarted(
      {
        id: "evt-tool-input",
        created: 115,
        type: "session.tool.input.started",
        durable,
        data: { sessionID: SESSION, assistantMessageID: "msg_a", id: "call-1", name: "read" },
      },
      h.ctx,
    );
    handleToolCalled(toolCalled(SESSION, 120), h.ctx);
    expect(h.ctx.messageSpans.size).toBe(1);
    expect(h.ctx.pendingToolSpans.size).toBe(1);

    handleExecutionInterrupted(executionInterrupted(SESSION, 200), h.ctx);

    const sessionSpan = h.spans.find((s) => s.name === "fredo.session")!;
    expect(sessionSpan.status?.code).toBe(SpanStatusCode.ERROR);
    expect(sessionSpan.status?.message).toContain("interrupted");
    expect(sessionSpan.status?.message).toContain("user");
    expect(sessionSpan.ended).toBe(true);

    const llmSpan = h.spans.find((s) => s.name === "fredo.llm")!;
    expect(llmSpan.ended).toBe(true);
    expect(llmSpan.status?.code).toBe(SpanStatusCode.ERROR);
    const toolSpan = h.spans.find((s) => s.name === "fredo.tool.read")!;
    expect(toolSpan.ended).toBe(true);
    expect(toolSpan.status?.code).toBe(SpanStatusCode.ERROR);

    // No orphan: every opened span is ended and no in-flight entry survives.
    expect(h.spans.every((s) => s.ended)).toBe(true);
    expect(h.ctx.messageSpans.size).toBe(0);
    expect(h.ctx.pendingToolSpans.size).toBe(0);
    expect(h.ctx.sessionSpans.size).toBe(0);

    const errorLog = logFor(h.logs, LOG_SESSION_ERROR)!;
    expect(errorLog.attributes?.["error"]).toContain("interrupted: user");
  });
});

// ── session.idle ────────────────────────────────────────────────────────────

describe("session.idle", () => {
  test("flushes the exporters and closes anything still open", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "hi"), h.ctx);
    handleSessionIdle(idle(SESSION, 200), h.ctx);

    expect(h.flushes()).toBe(1);
    expect(h.spans[0]!.ended).toBe(true);
    expect(h.spans[0]!.status?.code).toBe(SpanStatusCode.OK);
    // The idle path does not emit a second `session.idle` body for a session it
    // merely swept (execution.succeeded owns that log).
    expect(bodies(h.logs)).not.toContain(LOG_SESSION_IDLE);
  });

  test("a throwing flush seam never surfaces (NFR-1)", () => {
    const h = harness();
    h.ctx.onExporterFlush = () => {
      throw new Error("flush exploded");
    };
    expect(() => handleSessionIdle(idle(SESSION, 200), h.ctx)).not.toThrow();
  });
});

// ── F-2: the batch tail flushes on the events this host DELIVERS ────────────
//
// `session.idle` appears in no real capture (round-1 evidence: three captures,
// zero occurrences), so binding the flush to it lost the tail. These pins make
// the flush a property of the TERMINAL CLOSE, whichever terminal produced it.

describe("F-2: every terminal close flushes the exporters", () => {
  test("session.execution.succeeded flushes", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "hi"), h.ctx);
    expect(h.flushes()).toBe(0);
    handleExecutionSucceeded(executionSucceeded(SESSION, 200), h.ctx);
    expect(h.flushes()).toBe(1);
  });

  test("session.execution.failed flushes", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    handleExecutionFailed(executionFailed(SESSION, 200), h.ctx);
    expect(h.flushes()).toBe(1);
  });

  test("session.execution.interrupted flushes", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    handleExecutionInterrupted(executionInterrupted(SESSION, 200), h.ctx);
    expect(h.flushes()).toBe(1);
  });
});

// ── F-3: the run-mode shape (no `session.created` ever delivered) ────────────
//
// Discrimination step: these pin that BOTH preserved bodies and the close-time
// totals are produced from the events this host actually emits. If a live round
// still shows them absent, the cause is wire loss, not a handler gap.

describe("F-3: a session whose session.created never arrives", () => {
  test("registers exactly once, however many session events follow", () => {
    const h = harness();
    handleV2Event(stepStarted(SESSION, 110), h.ctx);
    handleV2Event(stepStarted(SESSION, 120), h.ctx);
    handleV2Event(inboxEnqueued(SESSION, 130, "later prompt"), h.ctx);

    expect(h.logs.filter((record) => record.body === LOG_SESSION_CREATED)).toHaveLength(1);
    expect(h.metrics.filter((m) => m.name === "fredo.session.count")).toHaveLength(1);
    expect(h.ctx.sessionTotals.get(SESSION)!.agent).toBe("build");
  });

  test("a session that already closed is not registered a second time", () => {
    const h = harness();
    handleV2Event(inboxEnqueued(SESSION, 101, "first"), h.ctx);
    handleV2Event(executionSucceeded(SESSION, 200), h.ctx);
    // A later turn of the SAME session (the interactive shape): the close
    // deleted the totals, so the registration guard is what keeps this to one
    // `session.created` body and one `fredo.session.count`.
    handleV2Event(inboxEnqueued(SESSION, 300, "second"), h.ctx);

    expect(h.logs.filter((record) => record.body === LOG_SESSION_CREATED)).toHaveLength(1);
    expect(h.metrics.filter((m) => m.name === "fredo.session.count")).toHaveLength(1);
    expect(h.flushes()).toBe(1);
  });

  test("inbox-first: the turn root carries the real model and the close totals", () => {
    const h = harness();
    // The live run-mode order: the prompt arrives BEFORE the first step.
    handleV2Event(inboxEnqueued(SESSION, 101, "hi"), h.ctx);
    handleV2Event(stepStarted(SESSION, 110), h.ctx);
    handleV2Event(stepEnded(SESSION, 160), h.ctx);
    handleV2Event(executionSucceeded(SESSION, 200), h.ctx);

    const span = h.spans.find((s) => s.name === "fredo.session")!;
    expect(span.ended).toBe(true);
    expect(span.status?.code).toBe(SpanStatusCode.OK);
    // `model` is unknown at creation (no `session.created`), repaired by the step.
    expect(span.attributes[ATTR_MODEL]).toBe("anthropic/claude-sonnet");
    expect(span.attributes[ATTR_TOTAL_TOKENS]).toBe(15);
    expect(span.attributes[ATTR_TOTAL_COST]).toBe(0.01);
    expect(span.attributes[ATTR_TOTAL_MESSAGES]).toBe(1);
    // Both preserved bodies the round-1 store was missing, from the events that
    // DO arrive — and exactly one of each.
    expect(bodies(h.logs).filter((body) => body === LOG_SESSION_CREATED)).toHaveLength(1);
    expect(bodies(h.logs).filter((body) => body === LOG_SESSION_IDLE)).toHaveLength(1);
    expect(bodies(h.logs)).not.toContain(LOG_SESSION_ERROR);
    // The tail is flushed at the terminal close, not by a `session.idle` event.
    expect(h.flushes()).toBe(1);
  });
});

// ── Project identity (Spec #3142 ST-6 / AC-5) ───────────────────────────────
//
// The pair is captured ONCE at `setup(context)` and reused on BOTH emission
// surfaces. These pins take the OBSERVED attribute maps of the recorded span and
// log record (the producing side of the wire), round-tripped through JSON so a
// non-string value could not pass as "carried".

describe("project identity on the emitting surfaces", () => {
  test("BOTH session-span sites carry the setup-captured pair (turn root + session.created)", () => {
    const h = harness();
    // Site 1: the turn root opened on the first prompt.
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "parent prompt"), h.ctx);
    // Site 2: the child span opened at session.created.
    handleSessionCreated(sessionCreated(CHILD, 110, { parentID: SESSION }), h.ctx);

    expect(h.spans).toHaveLength(2);
    for (const span of h.spans) {
      expect(span.name).toBe("fredo.session");
      const attrs = serialized(span.attributes);
      expect(attrs[PROJECT_ID_ATTR]).toBe("prj_3142");
      expect(attrs[PROJECT_DIRECTORY_ATTR]).toBe("/repo");
      expect(typeof attrs[PROJECT_ID_ATTR]).toBe("string");
      expect(typeof attrs[PROJECT_DIRECTORY_ATTR]).toBe("string");
    }
  });

  test("a per-turn refresh keeps the pair on the SAME span", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "first"), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 102, "second"), h.ctx);

    expect(h.spans).toHaveLength(1);
    expect(h.spans[0]!.attributes[PROJECT_ID_ATTR]).toBe("prj_3142");
    expect(h.spans[0]!.attributes[PROJECT_DIRECTORY_ATTR]).toBe("/repo");
  });

  test("the session.idle log record carries the SAME captured pair", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "hi"), h.ctx);
    handleExecutionSucceeded(executionSucceeded(SESSION, 200), h.ctx);

    const idleLog = logFor(h.logs, LOG_SESSION_IDLE)!;
    const attrs = serialized(idleLog.attributes as Record<string, unknown>);
    expect(attrs[PROJECT_ID_ATTR]).toBe("prj_3142");
    expect(attrs[PROJECT_DIRECTORY_ATTR]).toBe("/repo");
  });

  test("the idle PAYLOAD carries no project id — the record's pair is the captured one", () => {
    // ST-0 §3: `SessionIdle.data = { sessionID }`, and the envelope's
    // `LocationRef` has no `project` member. So if the pair appears on the idle
    // record it can only have come from setup — never from this event.
    const h = harness();
    const idleEvent = idle(SESSION, 200);
    expect(Object.keys(idleEvent.data)).toEqual(["sessionID"]);

    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "hi"), h.ctx);
    // `session.execution.succeeded` is the terminal that emits the idle body.
    handleExecutionSucceeded(executionSucceeded(SESSION, 201), h.ctx);

    const idleLog = logFor(h.logs, LOG_SESSION_IDLE)!;
    expect(idleLog.attributes?.[PROJECT_ID_ATTR]).toBe("prj_3142");
    expect(idleLog.attributes?.[PROJECT_DIRECTORY_ATTR]).toBe("/repo");
  });

  test("an identity-less context carries NO project keys — never an empty placeholder", () => {
    const absent = harness();
    absent.ctx.projectIdentity = undefined;
    handleSessionCreated(sessionCreated(SESSION, 100), absent.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "hi"), absent.ctx);
    handleExecutionSucceeded(executionSucceeded(SESSION, 200), absent.ctx);

    const present = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), present.ctx);
    handleSessionInboxEnqueued(inboxEnqueued(SESSION, 101, "hi"), present.ctx);
    handleExecutionSucceeded(executionSucceeded(SESSION, 200), present.ctx);

    // Non-vacuity: the SAME reading finds both keys when the identity is set.
    for (const surface of [absent, present]) {
      const spanKeys = Object.keys(surface.spans[0]!.attributes);
      const idleKeys = Object.keys(logFor(surface.logs, LOG_SESSION_IDLE)!.attributes ?? {});
      if (surface === absent) {
        expect(spanKeys).not.toContain(PROJECT_ID_ATTR);
        expect(spanKeys).not.toContain(PROJECT_DIRECTORY_ATTR);
        expect(idleKeys).not.toContain(PROJECT_ID_ATTR);
        expect(idleKeys).not.toContain(PROJECT_DIRECTORY_ATTR);
      } else {
        expect(spanKeys).toContain(PROJECT_ID_ATTR);
        expect(spanKeys).toContain(PROJECT_DIRECTORY_ATTR);
        expect(idleKeys).toContain(PROJECT_ID_ATTR);
        expect(idleKeys).toContain(PROJECT_DIRECTORY_ATTR);
      }
    }
  });
});

// ── Parent resolution ───────────────────────────────────────────────────────
describe("resolveParentSessionId", () => {
  test("returns the direct V2 parentID (no scan needed)", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(CHILD, 110, { parentID: SESSION }), h.ctx);
    expect(resolveParentSessionId(CHILD, h.ctx)).toBe(SESSION);
  });

  test("falls back to the pending task scan with the temporal-origin guard", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    // A task dispatch that started BEFORE the child was created: valid parent.
    h.ctx.pendingToolSpans.set(`${SESSION}:call-task`, {
      tool: "task",
      sessionID: SESSION,
      toolCallId: "call-task",
      startMs: 105,
    });
    handleSessionCreated(sessionCreated(CHILD, 110), h.ctx);

    expect(resolveParentSessionId(CHILD, h.ctx)).toBe(SESSION);
    // The role is promoted so the classifier sees a subagent (R-1.4).
    expect(h.ctx.sessionTotals.get(CHILD)!.agentType).toBe("subagent");
  });

  test("a dispatch that started AFTER the child's creation is not its parent", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    handleSessionCreated(sessionCreated(CHILD, 110), h.ctx);
    h.ctx.pendingToolSpans.set(`${SESSION}:call-task`, {
      tool: "task",
      sessionID: SESSION,
      toolCallId: "call-task",
      startMs: 120,
    });
    expect(resolveParentSessionId(CHILD, h.ctx)).toBeUndefined();
  });

  test("never guesses for a session with no known creation time", () => {
    const h = harness();
    expect(resolveParentSessionId("ses_unknown", h.ctx)).toBeUndefined();
  });

  test("FREDO_SUPPRESS_PARENT_ROUTING disables the pending-task scan fallback", () => {
    const h = harness();
    h.ctx.suppressParentRouting = true;
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    h.ctx.pendingToolSpans.set(`${SESSION}:call-task`, {
      tool: "task",
      sessionID: SESSION,
      toolCallId: "call-task",
      startMs: 105,
    });
    // No `parentID` on the payload: the only parent source would be the scan,
    // which the seam suppresses at the origin (legacy-shaped child spans).
    handleSessionCreated(sessionCreated(CHILD, 110), h.ctx);
    expect(h.ctx.sessionTotals.get(CHILD)!.parentId).toBeUndefined();
    expect(routingParentSessionId(CHILD, h.ctx)).toBeUndefined();
  });

  // Spec #3464 (QA F-60 / F-64): the pending-dispatch scan accepts the live
  // `subagent` tool name exactly like legacy `task`.
  test("falls back to the pending `subagent` dispatch scan with the temporal-origin guard", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    h.ctx.pendingToolSpans.set(`${SESSION}:call-subagent`, {
      tool: "subagent",
      sessionID: SESSION,
      toolCallId: "call-subagent",
      startMs: 105,
    });
    handleSessionCreated(sessionCreated(CHILD, 110), h.ctx);

    expect(resolveParentSessionId(CHILD, h.ctx)).toBe(SESSION);
    expect(h.ctx.sessionTotals.get(CHILD)!.agentType).toBe("subagent");
  });

  test("a similar-sounding pending tool (`subagents`) is NOT a parent candidate", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100), h.ctx);
    h.ctx.pendingToolSpans.set(`${SESSION}:call-subagents`, {
      tool: "subagents",
      sessionID: SESSION,
      toolCallId: "call-subagents",
      startMs: 105,
    });
    handleSessionCreated(sessionCreated(CHILD, 110), h.ctx);

    expect(resolveParentSessionId(CHILD, h.ctx)).toBeUndefined();
  });
});

// ── Spec #3464: attach-at-close on a pending `subagent` dispatch span ────────

describe("attach-at-close (Spec #3464 — subagent dispatch span)", () => {
  test("the child's completion attaches child-completion attributes to the parent's still-pending `subagent` tool span", () => {
    const h = harness();
    // Parent session + a pending `subagent` tool call opened before the child.
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);
    handleToolInputStarted(
      {
        id: "evt-tool-input-subagent",
        created: 105,
        type: "session.tool.input.started",
        durable,
        data: {
          sessionID: SESSION,
          assistantMessageID: "msg_a",
          id: "call-1",
          name: "subagent",
        },
      },
      h.ctx,
    );
    handleToolCalled(toolCalled(SESSION, 106), h.ctx);

    // Child session created with NO parentID — it resolves the parent from
    // the pending `subagent` dispatch span, then closes while that span is
    // still pending.
    handleSessionCreated(sessionCreated(CHILD, 110), h.ctx);
    expect(h.ctx.sessionTotals.get(CHILD)!.parentId).toBe(SESSION);

    const toolSpan = h.spans.find((s) => s.name === "fredo.tool.subagent")!;
    expect(toolSpan).toBeDefined();
    expect(toolSpan.attributes[ATTR_CHILD_SESSION_ID]).toBeUndefined();

    handleExecutionSucceeded(executionSucceeded(CHILD, 200), h.ctx);

    // Attach-at-close wrote the child-completion attributes onto the parent's
    // pending dispatch-tool span BEFORE it ended.
    expect(toolSpan.attributes[ATTR_CHILD_SESSION_ID]).toBe(CHILD);
    expect(typeof toolSpan.attributes[ATTR_CHILD_TOTAL_TOKENS]).toBe("number");
  });

  test("legacy `task` control: attach-at-close still works byte-identically", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);
    handleToolInputStarted(
      {
        id: "evt-tool-input-task",
        created: 105,
        type: "session.tool.input.started",
        durable,
        data: {
          sessionID: SESSION,
          assistantMessageID: "msg_a",
          id: "call-1",
          name: "task",
        },
      },
      h.ctx,
    );
    handleToolCalled(toolCalled(SESSION, 106), h.ctx);
    handleSessionCreated(sessionCreated(CHILD, 110), h.ctx);
    const toolSpan = h.spans.find((s) => s.name === "fredo.tool.task")!;
    expect(toolSpan).toBeDefined();

    handleExecutionSucceeded(executionSucceeded(CHILD, 200), h.ctx);

    expect(toolSpan.attributes[ATTR_CHILD_SESSION_ID]).toBe(CHILD);
  });
});

// ── Spec #3464 Fix 1: async `subagent` dispatch order ─────────────────────
//
// Live order: the dispatch tool span ENDS at tool success (child still
// running), then the child closes seconds later. The child's own closing
// `fredo.session` span is the carrier for the completion attrs + dispatch link;
// the dispatch span keeps the dispatch-time `child_session_id` and NO completion
// attrs. Each dispatch is keyed by its own child — never a stale parent-keyed
// snapshot. Pinned as the contract the Rust classifier patches from.

function subagentInputStarted(
  sessionID: string,
  created: number,
  callId: string,
): V2EventOf<"session.tool.input.started"> {
  return {
    id: `evt-input-started-${sessionID}-${callId}`,
    created,
    type: "session.tool.input.started",
    durable,
    data: { sessionID, assistantMessageID: "msg_a", id: callId, name: "subagent" },
  };
}

function toolCalledWith(
  sessionID: string,
  created: number,
  callId: string,
): V2EventOf<"session.tool.called"> {
  return {
    id: `evt-tool-called-${sessionID}-${callId}`,
    created,
    type: "session.tool.called",
    durable,
    data: {
      sessionID,
      assistantMessageID: "msg_a",
      id: callId,
      input: { agent: "developer", prompt: "do the work" },
      executed: true,
    },
  };
}

function toolSuccessWithChild(
  sessionID: string,
  created: number,
  callId: string,
  childSessionID: string,
): V2EventOf<"session.tool.success"> {
  return {
    id: `evt-tool-success-${sessionID}-${callId}`,
    created,
    type: "session.tool.success",
    durable: durableV2,
    data: {
      sessionID,
      assistantMessageID: "msg_a",
      id: callId,
      content: [
        {
          type: "text",
          text: `The subagent is working in the background (sessionID: ${childSessionID})`,
        },
      ],
      executed: true,
    },
  };
}

/** A step-ended literal with caller-chosen usage (to distinguish children). */
function stepEndedWithUsage(
  sessionID: string,
  created: number,
  usage: { input: number; output: number; cost: number },
): V2EventOf<"session.step.ended"> {
  return {
    id: `evt-step-ended-${sessionID}`,
    created,
    type: "session.step.ended",
    durable,
    data: {
      sessionID,
      assistantMessageID: "msg_a",
      finish: "stop",
      cost: usage.cost,
      tokens: {
        input: usage.input,
        output: usage.output,
        reasoning: 0,
        cache: { read: 0, write: 0 },
      },
    },
  };
}

describe("async `subagent` dispatch order (Spec #3464 Fix 1)", () => {
  test("tool success then child close: dispatch span has child_session_id only; the child's closing session span carries the completion + dispatch link", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);

    // Dispatch tool: opened 105, succeeded 120, ends BEFORE the child closes.
    handleToolInputStarted(subagentInputStarted(SESSION, 105, "call-1"), h.ctx);
    handleToolCalled(toolCalledWith(SESSION, 106, "call-1"), h.ctx);
    // The child session is created with the parent link (live shape).
    handleSessionCreated(
      sessionCreated(CHILD, 110, { parentID: SESSION, agent: "developer" }),
      h.ctx,
    );
    handleToolSuccess(toolSuccessWithChild(SESSION, 120, "call-1", CHILD), h.ctx);

    const dispatchSpan = h.spans.find((s) => s.name === "fredo.tool.subagent")!;
    expect(dispatchSpan).toBeDefined();
    expect(dispatchSpan.ended).toBe(true);
    // Dispatch-time identity only — the child has not run or closed yet.
    expect(dispatchSpan.attributes[ATTR_CHILD_SESSION_ID]).toBe(CHILD);
    expect(dispatchSpan.attributes[ATTR_CHILD_AGENT]).toBeUndefined();
    expect(dispatchSpan.attributes[ATTR_CHILD_TOTAL_TOKENS]).toBeUndefined();
    expect(dispatchSpan.attributes[ATTR_CHILD_TOTAL_COST]).toBeUndefined();
    expect(dispatchSpan.attributes[ATTR_CHILD_TOTAL_MESSAGES]).toBeUndefined();
    expect(dispatchSpan.attributes[ATTR_CHILD_INPUT_TOKENS]).toBeUndefined();
    expect(dispatchSpan.attributes[ATTR_CHILD_OUTPUT_TOKENS]).toBeUndefined();
    // The dispatch link recorded at success: parent + exact tool call id.
    expect(h.ctx.dispatchByChildSession.get(CHILD)).toEqual({
      parentSessionId: SESSION,
      toolCallId: "call-1",
      tool: "subagent",
    });

    // The child runs (usage 10 in / 5 out, cost 0.01, 1 message), then closes.
    handleStepStarted(stepStarted(CHILD, 130, "developer"), h.ctx);
    handleStepEnded(stepEnded(CHILD, 160), h.ctx);
    handleExecutionSucceeded(executionSucceeded(CHILD, 200), h.ctx);

    const childSpan = h.spans.find(
      (s) => s.name === "fredo.session" && s.attributes[ATTR_SESSION_ID] === CHILD,
    )!;
    expect(childSpan).toBeDefined();
    expect(childSpan.ended).toBe(true);
    // The closing child session span carries the full child-completion set …
    expect(childSpan.attributes[ATTR_CHILD_SESSION_ID]).toBe(CHILD);
    expect(childSpan.attributes[ATTR_CHILD_AGENT]).toBe("developer");
    expect(childSpan.attributes[ATTR_CHILD_TOTAL_TOKENS]).toBe(15);
    expect(childSpan.attributes[ATTR_CHILD_TOTAL_COST]).toBe(0.01);
    expect(childSpan.attributes[ATTR_CHILD_TOTAL_MESSAGES]).toBe(1);
    expect(childSpan.attributes[ATTR_CHILD_INPUT_TOKENS]).toBe(10);
    expect(childSpan.attributes[ATTR_CHILD_OUTPUT_TOKENS]).toBe(5);
    expect(childSpan.attributes[ATTR_CHILD_CACHE_READ_TOKENS]).toBe(0);
    expect(childSpan.attributes[ATTR_CHILD_REASONING_TOKENS]).toBe(0);
    // … plus the dispatch link so the classifier can patch the ended dispatch row.
    expect(childSpan.attributes[ATTR_DISPATCH_TOOL_CALL_ID]).toBe("call-1");
    expect(childSpan.attributes[ATTR_DISPATCH_PARENT_SESSION_ID]).toBe(SESSION);

    // The ended dispatch span was NOT retro-stamped with completion attrs.
    expect(dispatchSpan.attributes[ATTR_CHILD_AGENT]).toBeUndefined();
    expect(dispatchSpan.attributes[ATTR_CHILD_TOTAL_TOKENS]).toBeUndefined();
    // The child-keyed snapshot was consumed by the closing span.
    expect(h.ctx.pendingChildCompletions.size).toBe(0);
  });

  test("two dispatches: dispatch 2 has no child_1 completion attrs; each child's closing span carries its own totals and link", () => {
    const h = harness();
    handleSessionCreated(sessionCreated(SESSION, 100, { agent: "build" }), h.ctx);

    const CHILD_1 = "ses_child_async_1";
    const CHILD_2 = "ses_child_async_2";

    // ── Dispatch 1 → child 1 (developer, 10+5 tokens, $0.01) ─────────────
    handleToolInputStarted(subagentInputStarted(SESSION, 105, "call-1"), h.ctx);
    handleToolCalled(toolCalledWith(SESSION, 106, "call-1"), h.ctx);
    handleSessionCreated(
      sessionCreated(CHILD_1, 110, { parentID: SESSION, agent: "developer" }),
      h.ctx,
    );
    handleToolSuccess(toolSuccessWithChild(SESSION, 120, "call-1", CHILD_1), h.ctx);
    handleStepStarted(stepStarted(CHILD_1, 130, "developer"), h.ctx);
    handleStepEnded(stepEndedWithUsage(CHILD_1, 160, { input: 10, output: 5, cost: 0.01 }), h.ctx);
    handleExecutionSucceeded(executionSucceeded(CHILD_1, 200), h.ctx);

    // ── Dispatch 2 in the SAME parent → child 2 (explorer, 100+20, $0.02) ─
    handleToolInputStarted(subagentInputStarted(SESSION, 300, "call-2"), h.ctx);
    handleToolCalled(toolCalledWith(SESSION, 301, "call-2"), h.ctx);
    handleSessionCreated(
      sessionCreated(CHILD_2, 305, { parentID: SESSION, agent: "explorer" }),
      h.ctx,
    );
    handleToolSuccess(toolSuccessWithChild(SESSION, 320, "call-2", CHILD_2), h.ctx);

    const dispatchSpans = h.spans.filter((s) => s.name === "fredo.tool.subagent");
    expect(dispatchSpans).toHaveLength(2);
    const dispatch1 = dispatchSpans[0]!;
    const dispatch2 = dispatchSpans[1]!;
    expect(dispatch1.attributes[ATTR_CHILD_SESSION_ID]).toBe(CHILD_1);
    expect(dispatch2.attributes[ATTR_CHILD_SESSION_ID]).toBe(CHILD_2);
    // The crux: child 1's completion fields never leak onto dispatch 2.
    expect(dispatch2.attributes[ATTR_CHILD_AGENT]).toBeUndefined();
    expect(dispatch2.attributes[ATTR_CHILD_TOTAL_TOKENS]).toBeUndefined();
    expect(dispatch2.attributes[ATTR_CHILD_TOTAL_COST]).toBeUndefined();
    expect(dispatch2.attributes[ATTR_CHILD_TOTAL_MESSAGES]).toBeUndefined();
    expect(h.ctx.pendingChildCompletions.size).toBe(0);

    // Child 2 runs and closes.
    handleStepStarted(stepStarted(CHILD_2, 330, "explorer"), h.ctx);
    handleStepEnded(stepEndedWithUsage(CHILD_2, 360, { input: 100, output: 20, cost: 0.02 }), h.ctx);
    handleExecutionSucceeded(executionSucceeded(CHILD_2, 400), h.ctx);

    const childSpan = (id: string) =>
      h.spans.find((s) => s.name === "fredo.session" && s.attributes[ATTR_SESSION_ID] === id)!;

    // Child 1's closing span: its own totals + call-1 link.
    expect(childSpan(CHILD_1).attributes[ATTR_CHILD_TOTAL_TOKENS]).toBe(15);
    expect(childSpan(CHILD_1).attributes[ATTR_CHILD_AGENT]).toBe("developer");
    expect(childSpan(CHILD_1).attributes[ATTR_DISPATCH_TOOL_CALL_ID]).toBe("call-1");
    // Child 2's closing span: its own totals + call-2 link.
    expect(childSpan(CHILD_2).attributes[ATTR_CHILD_TOTAL_TOKENS]).toBe(120);
    expect(childSpan(CHILD_2).attributes[ATTR_CHILD_TOTAL_COST]).toBe(0.02);
    expect(childSpan(CHILD_2).attributes[ATTR_CHILD_TOTAL_MESSAGES]).toBe(1);
    expect(childSpan(CHILD_2).attributes[ATTR_CHILD_INPUT_TOKENS]).toBe(100);
    expect(childSpan(CHILD_2).attributes[ATTR_CHILD_OUTPUT_TOKENS]).toBe(20);
    expect(childSpan(CHILD_2).attributes[ATTR_CHILD_AGENT]).toBe("explorer");
    expect(childSpan(CHILD_2).attributes[ATTR_DISPATCH_TOOL_CALL_ID]).toBe("call-2");
    expect(childSpan(CHILD_2).attributes[ATTR_DISPATCH_PARENT_SESSION_ID]).toBe(SESSION);
    // Neither dispatch span was retro-stamped in this async order.
    expect(dispatch1.attributes[ATTR_CHILD_TOTAL_TOKENS]).toBeUndefined();
    expect(dispatch2.attributes[ATTR_CHILD_TOTAL_TOKENS]).toBeUndefined();
    expect(h.ctx.pendingChildCompletions.size).toBe(0);
  });
});

/**
 * types.ts — TypeScript type definitions for the Fredo OpenCode plugin.
 *
 * Mirrors the reference architecture (DEVtheOPS/opencode-plugin-otel) with a
 * stripped config surface: no disabledMetrics, disabledTraces, otlpHeaders,
 * resourceAttributes, spanAttributes, headersHelper, or metricsTemporality.
 */

import type { Context, Counter, Histogram, Span, SpanContext, Tracer } from "@opentelemetry/api";
import type { LogRecord } from "@opentelemetry/api-logs";
import type { Plugin } from "@opencode/plugin";
import type { ModelConfigEntry } from "./model-config";

/**
 * ── V2 authoring contract (Spec #3197 ST-1) ──────────────────────────────────
 *
 * Every payload type below is DERIVED from the installed package's shipped
 * TypeScript definitions — never hand-written. The authoring source is
 * `@opencode/plugin@2.4.1` (the exact pin in `package.json`), whose
 * `dist/promise/index.d.ts` exposes `Plugin.define({ id, setup })`; the context
 * type is `Plugin.Context` and its `event.subscribe` returns an
 * `AsyncIterable` of the V2 event union.
 *
 * The union itself ships in the peer package the plugin module re-exports:
 *   node_modules/@opencode/client/dist/promise/generated/types.d.ts
 *     · `EventSubscribeOutput = V2Event`            (line 5575)
 *     · `V2Event = <the full discriminated union>`  (line 3973)
 *     · per-event payload shapes                     (SessionCreated :3333,
 *       SessionInboxEnqueued :3886, SessionExecution* :1860-1929,
 *       SessionStep* :2035-2143, SessionText/Reasoning/ToolInput delta
 *       :2547-2608, SessionTool* :2225-2288 / :3035-3085, SessionIdle :2893,
 *       PermissionAsked/Replied :2645-2679)
 *
 * Handlers must type their parameter as `V2EventOf<"session.created">` (etc.) so
 * a payload-shape change at a version bump is a COMPILE error, not a silent
 * runtime miss (G-028: no handler is authored against a guessed shape).
 */
export type PluginContext = Parameters<Plugin.Plugin["setup"]>[0];

/** The V2 event union delivered by `ctx.event.subscribe()` (excludes `server.connected`). */
export type V2Event = ReturnType<PluginContext["event"]["subscribe"]> extends AsyncIterable<infer T>
  ? T
  : never;

/** Every V2 event type string the plugin may subscribe to. */
export type V2EventType = V2Event["type"];

/** The payload of one V2 event, narrowed by its `type` discriminant. */
export type V2EventOf<T extends V2EventType> = Extract<V2Event, { type: T }>;

/** Numeric priority map for log levels; higher value = higher severity. */
export const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 } as const;
/** Union of supported log level names. */
export type Level = keyof typeof LEVELS;

/** Maximum number of entries kept in bounded maps (LRU eviction). */
export const MAX_PENDING = 500;

/**
 * Maximum number of child-completion snapshots kept in `pendingChildCompletions`
 * (Spec #2745 R-2). Capped with oldest-first eviction like every other plugin
 * map; a dedicated (larger) bound because one parent session can dispatch many
 * subagents across a long run and the snapshot must survive until the parent's
 * dispatch-tool span (`fredo.tool.subagent` / `fredo.tool.task`) exports.
 */
export const MAX_CHILD_COMPLETIONS = 10_000;

/**
 * Structured diagnostic sink threaded through the handler context. Backed by
 * `log.ts` → `pluginLog` (console.error). Synchronous: there is no V2 async
 * logging API (`client.app.log` was removed with the V1 surface).
 */
export type PluginLogger = (
  level: Level,
  message: string,
  extra?: Record<string, unknown>,
) => void;

/** In-flight tool execution tracked between `session.tool.called` and `.success`/`.failed`. */
export type PendingToolSpan = {
  tool: string;
  sessionID: string;
  /** The tool-call id (`session.tool.called` `data.id`) — dispatch-link key. */
  toolCallId: string;
  startMs: number;
  span?: Span;
};

/**
 * The dispatch link recorded when a dispatch tool success names its child
 * session (Spec #3464 R-2). Keyed by the CHILD session id in
 * `HandlerContext.dispatchByChildSession` so a late child close can find the
 * parent and the exact dispatch tool call it belongs to.
 */
export type ChildDispatchLink = {
  parentSessionId: string;
  toolCallId: string;
  tool: string;
};

/**
 * In-flight tool ARGUMENT accumulation (Spec #3197 ST-4).
 *
 * `session.tool.input.started` is the ONLY event that carries the tool name —
 * `session.tool.called` / `.input.ended` / `.success` / `.failed` carry only
 * `data.id`. The name and the streamed JSON input text are therefore remembered
 * per call id (keyed `${sessionID}:${id}`) between `input.started` and `called`.
 */
export type PendingToolInput = {
  sessionID: string;
  assistantMessageID: string;
  /** Tool name from `session.tool.input.started` (`"unknown"` when it was missed). */
  name: string;
  /** Accumulated `session.tool.input.delta` text; `input.ended` overwrites it. */
  text: string;
  /** `event.created` of `input.started` — the tool span start time. */
  startMs: number;
};

/**
 * The current user turn of a session (Spec #3197 ST-2/ST-3).
 *
 * `session.inbox.enqueued` carries the prompt text and `session.step.started`
 * carries the resolved model — neither event repeats the other's value, so the
 * LLM span's `prompt` / `gen_ai.input.messages` read the last-known turn here.
 */
export type SessionTurn = {
  prompt?: string;
  /** `"<providerID>/<modelID>"`, matching the V1 `model` span/log attribute. */
  model?: string;
};

/** Permission prompt tracked between `permission.asked` and `permission.replied` (V2). */
export type PendingPermission = {
  type: string;
  title: string;
  sessionID: string;
};

/**
 * Per-message timing state for the TTFC / chunk-cadence metrics (EARS-7/8).
 * Seeded when the message span starts (startMessageSpan); consumed by the
 * text-part handler at part arrival. Bounded via setBoundedMap (MAX_PENDING)
 * and deleted when the message completes or its session is swept.
 */
export type MessageMeta = {
  /** Message/LLM span start time (ms epoch) — the operation start for TTFC. */
  startedAtMs: number;
  /** Model ID for the gen_ai.request.model label (omitted when unknown). */
  modelID?: string;
  /** Provider ID for the gen_ai.provider.name label (omitted when unknown). */
  providerID?: string;
  /** Arrival time of the most recent text chunk (ms epoch) for cadence. */
  lastChunkAtMs?: number;
  /** Whether the first chunk has been recorded (TTFC already emitted). */
  firstChunkRecorded?: boolean;
};

/** OTel metric instruments created once at plugin startup. */
export type Instruments = {
  sessionCounter: Counter;
  tokenCounter: Counter;
  costCounter: Counter;
  toolDurationHistogram: Histogram;
  /** gen_ai.client.operation.duration (OTel GenAI spec, unit s). */
  genAiOperationDuration: Histogram;
  /** gen_ai.client.token.usage (OTel GenAI spec, unit {token}). */
  genAiTokenUsage: Histogram;
  /** gen_ai.execute_tool.duration (OTel GenAI spec, unit s). */
  genAiExecuteToolDuration: Histogram;
  /** gen_ai.invoke_agent.duration (OTel GenAI spec, unit s). */
  genAiInvokeAgentDuration: Histogram;
  /** gen_ai.client.operation.time_to_first_chunk (OTel GenAI spec, unit s). */
  genAiTimeToFirstChunk: Histogram;
  /** gen_ai.client.operation.time_per_output_chunk (OTel GenAI spec, unit s). */
  genAiTimePerOutputChunk: Histogram;
  /** gen_ai.invoke_agent.inference_calls (OTel GenAI spec, unit {inference_call}). */
  genAiInferenceCalls: Histogram;
  /** gen_ai.invoke_agent.tool_calls (OTel GenAI spec, unit {tool_call}). */
  genAiToolCalls: Histogram;
};

/** Session role emitted by opencode: either the primary/root agent or a spawned subagent. */
export type SessionAgentType = "primary" | "subagent";

/** Accumulated per-session totals for gauge snapshots on session.idle. */
export type SessionTotals = {
  startMs: number;
  tokens: number;
  cost: number;
  messages: number;
  agent: string;
  agentType: SessionAgentType;
  parentId?: string;
  /** Subagent instruction text propagated from handleSessionCreated for startMessageSpan. */
  instruction?: string;
  /** Inference calls this session issued (failed ones included) — EARS-9. */
  inferenceCalls: number;
  /** Client-side tool calls this session issued (failed ones included) — EARS-9. */
  toolCalls: number;
  /** Per-family accumulated token usage — the SessionTotals breakdown the
   *  SubagentNode shows (spec #2745 follow-up: always surface every token family
   *  the child's chat spans carry). Cache WRITE is carried but never displayed
   *  (the ChatNode cacheWrite contract). */
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  outputTokens: number;
};

/** Pending root-run metadata captured from `chat.message` until the user message ID is known. */
export type PendingRun = {
  agent: string;
  promptText: string;
  model: string;
  startTime: number;
};

/**
 * Child-session completion snapshot (Spec #2745 R-2) recorded at the child's
 * `session.idle`/`session.error`, carried by the completed child's
 * `fredo.session` span with the dispatch link (Spec #3464 R-2) and/or attached
 * to the PARENT's still-pending dispatch-tool span (`fredo.tool.subagent` /
 * `fredo.tool.task`) before it exports. Keyed by the CHILD session id in
 * `HandlerContext.pendingChildCompletions`.
 */
export type PendingChildCompletion = {
  /** The completed child session id (`session.id`). */
  childSessionId: string;
  /** Resolved child agent name (getSessionAgentMeta — totals.agent). */
  agent: string;
  /** Child total tokens (totals.tokens). */
  tokens: number;
  /** Child total cost USD (totals.cost). */
  cost: number;
  /** Child total messages (totals.messages). */
  messages: number;
  /** Child accumulated final output (collectSessionOutput). */
  output: string;
  /** Per-family token breakdown (totals.*Tokens) — the SubagentNode five-way row. */
  inputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
  outputTokens: number;
};

/**
 * The project identity captured ONCE at `setup(context)` (Spec #3142 ST-6).
 *
 * Both values are plain strings at runtime (`Location.Info.project.{id,directory}`
 * are branded `Schema.String`s), captured by
 * `project-identity.ts` → `captureProjectIdentity` and emitted as the flat
 * `project.id` / `project.directory` attributes on the `fredo.session` span and
 * the `session.idle` log record. `directory` is optional because the fallback
 * chain (`project.directory` → `location.directory`) can leave only the id
 * resolvable; the pair is never emitted as a placeholder.
 */
export type ProjectIdentity = {
  /** `String(location.project.id)` — the OpenCode `ProjectID`. */
  id: string;
  /** `String(location.project.directory)`, falling back to `location.directory`. */
  directory?: string;
};

/** Shared context threaded through every event handler. */
export type HandlerContext = {
  log: PluginLogger;
  emitLog: (record: LogRecord) => void;
  instruments: Instruments;
  pendingToolSpans: Map<string, PendingToolSpan>;
  /** In-flight tool argument accumulation, keyed `${sessionID}:${toolCallID}` (ST-4). */
  pendingToolInputs: Map<string, PendingToolInput>;
  pendingPermissions: Map<string, PendingPermission>;
  sessionTotals: Map<string, SessionTotals>;
  /** Current turn (prompt + resolved model) per session (ST-2/ST-3). */
  sessionTurns: Map<string, SessionTurn>;
  tracer: Tracer;
  tracePrefix: string;
  rootContext: () => Context;
  runSpans: Map<string, Span>;
  runSpanContexts: Map<string, SpanContext>;
  activeRuns: Map<string, string>;
  assistantRuns: Map<string, string>;
  pendingRuns: Map<string, PendingRun>;
  runInputs: Map<string, string>;
  /**
   * The session's ONE `fredo.session` span, keyed by `session.id` (Spec #3197
   * ST-2). A child session opens it at `session.created`; a primary session
   * opens it on its first `session.inbox.enqueued` and refreshes it per turn.
   * Exactly one span per session ⇒ every close path (succeeded/failed/
   * interrupted/idle sweep) ends it exactly once and no turn root is orphaned.
   */
  sessionSpans: Map<string, Span>;
  sessionSpanContexts: Map<string, SpanContext>;
  messageSpans: Map<string, Span>;
  messageOutputs: Map<string, string>;
  messageThinking: Map<string, string>;
  pendingSubagentInstructions: Map<string, string>;
  messageMeta: Map<string, MessageMeta>;
  /** Child-completion snapshots keyed by CHILD session id (Spec #2745 R-2, #3464 R-2). */
  pendingChildCompletions: Map<string, PendingChildCompletion>;
  /**
   * Dispatch links keyed by CHILD session id (Spec #3464 R-2): recorded at the
   * dispatch tool's success from the result-parsed child id so a late child
   * close can resolve its parent and stamp the completion on its own session
   * span with the dispatch link.
   */
  dispatchByChildSession: Map<string, ChildDispatchLink>;
  /**
   * Per-agent model-configuration identity, built ONCE at plugin init (Spec
   * #3342 ST-2): `buildModelConfigIndex(loadModelConfigFiles())` — derived from
   * the active configuration's content, keyed by agent name.
   *
   * Read by `startLlmSpan` (handlers/message.ts) to stamp
   * `fredo.model_config.version` / `gen_ai.request.reasoning.level` on the
   * `fredo.llm` span at CREATION. An EMPTY map is the correct value when no
   * configuration resolves: every turn then omits both keys (AC5) — never a
   * placeholder.
   */
  modelConfig: Map<string, ModelConfigEntry>;
  /**
   * The project identity, captured ONCE at `setup(context)` from
   * `context.location` (Spec #3142 ST-6, AC-5) and REUSED by every session
   * emission: both `fredo.session` span sites and the `session.idle` log record.
   *
   * The idle EVENT payload carries no project id (`SessionIdle.data =
   * { sessionID }`), which is precisely why this is captured at setup and held
   * here rather than read per event.
   *
   * Absent (undefined) when no project id resolved — the emitters then carry NO
   * `project.id` / `project.directory` key at all (absence is the value), so an
   * identity-less context emits exactly what it emitted before this change.
   */
  projectIdentity?: ProjectIdentity;
  /**
   * Sessions already REGISTERED (Spec #3197 round 2, F-3) — the exactly-once guard
   * for `ensureSessionRegistered`.
   *
   * Deliberately separate from `sessionTotals`: the close path DELETES a session's
   * totals, so a later event of the same session would otherwise emit a SECOND
   * `session.created` body and count it twice. Bounded like every other map
   * (oldest-first eviction at `MAX_PENDING`) via `setBoundedSet`.
   */
  registeredSessions: Set<string>;
  /**
   * Spec #2768 ST-1 TEST SEAM: when true (FREDO_SUPPRESS_PARENT_ROUTING=1 in
   * the plugin host environment, read ONCE at plugin init), the plugin never
   * stamps the self-carried `session.parent_id` routing attribute nor runs the
   * pending-task parent backfill — child spans arrive genuinely legacy-shaped
   * so the adapter's attr→field mapping no-ops and the legacy inference paths
   * (Hook `properties.info.parentID`, PostToolUse `task`) can be verified in
   * isolation (AC5/R6). Default OFF. Test affordance only — no settings UI.
   */
  suppressParentRouting: boolean;
  /**
   * Exporter flush seam (Spec #3197 round 2, F-2): `otel.ts` →
   * `forceFlushOtel`, wired by `index.ts` to the live providers. Called from
   * `closeSession`, i.e. on EVERY terminal session close
   * (`execution.succeeded` / `.failed` / `.interrupted`, and `session.idle`) —
   * deliberately not bound to the `session.idle` EVENT, which this host never
   * delivers on its `run` path. Absent in unit contexts, so the flush is
   * optional and never a hard dependency of a handler.
   */
  onExporterFlush?: () => Promise<void> | void;
};

/**
 * index.ts — the Fredo OpenCode plugin, OpenCode **V2** entry point (Spec #3197).
 *
 * SURFACE (verified against the pinned package, not guessed):
 *   `node_modules/@opencode/plugin/dist/promise/index.d.ts`
 *     · `export * as Plugin` → `dist/promise/plugin.d.ts`
 *         `interface Plugin { id: string; setup(context: Context): Cleanup | void }`
 *         `define(plugin): Plugin`
 *     · `dist/promise/plugin.d.ts:26-61` → `Context` = `{ app, location, options,
 *       event, session, tool, … }`;  `:62` → `Cleanup = () => Promise<void> | void`
 *     · `dist/promise/event.d.ts:4-6` → `event.subscribe({ types?, signal? })`
 *       returns `AsyncIterable<SelectedEvent<…>>`; `server.connected` is never
 *       delivered.
 *   The event union + every per-event payload shape ships in
 *   `node_modules/@opencode/client/dist/promise/generated/types.d.ts`
 *   (`EventSubscribeOutput = V2Event` :5575, `V2Event` :3973).
 *
 * WHAT THIS FILE DOES
 *   · defines the V2 plugin (`Plugin.define({ id: "fredo", setup })`),
 *   · resolves config with capture DEFAULT-ON and the `FREDO_TELEMETRY` opt-out,
 *   · builds the plugin's OWN OTel providers (no global registration, F-1) and
 *     takes the tracer/meter/logger FROM those instances,
 *   · registers a bounded `beforeExit` flush for the batch tail (F-2),
 *   · registers every session from its FIRST observed event, because this host
 *     never delivers `session.created` on its `run` path (F-3),
 *   · runs ONE detached subscription loop with an `AbortController` cleanup,
 *   · captures the PROJECT IDENTITY once from the setup context (Spec #3142
 *     ST-6) and holds it on the handler context for both emission surfaces,
 *   · claims each session for this instance before dispatching, so a host that
 *     evaluates this module once per connected client still emits ONE copy of
 *     every span/log per logical event (ST-9, `util.ts` → `claimSession`),
 *   · hands every event to the typed handler for its type,
 *   · honours `FREDO_CAPTURE_EVENTS` (one JSON line `{type, event}` per event).
 *
 * There is deliberately NO V1 (hooks-object) export and no `--external` bundle
 * split: the module default-exports the V2 definition and nothing else. Dual
 * export is forbidden by the backlog even though OpenCode ≥1.18.29 supports it.
 *
 * No `client.app.log` call exists anywhere in this plugin — the V2 context has
 * no logging API behind it. Diagnostics go through `log.ts` → `pluginLog`.
 */

import { Plugin } from "@opencode/plugin";
import { appendFileSync } from "node:fs";
import { ROOT_CONTEXT, type Span, type SpanContext } from "@opentelemetry/api";
import pkg from "../package.json" with { type: "json" };
import { loadConfig } from "./config";
import { buildModelConfigIndex, loadModelConfigFiles } from "./model-config";
import { pluginLog } from "./log";
import { applyMemoryBlock, requestMemoryBlock } from "./memory";
import type { MemoryBlockPayload, MemoryBlockRequest, MemorySystemPart } from "./memory";
import { createMemoryRecallToolInfo } from "./memory-recall-tool";
import { claimSession } from "./util";
import { probeEndpoint } from "./probe";
import { PROJECT_ID_ATTR, captureProjectIdentity, projectIdentityAttrs } from "./project-identity";
import { setupOtel, createInstruments, forceFlushOtel, registerExitFlush } from "./otel";
import { remoteParentContext } from "./trace-context";
import {
  ensureSessionRegistered,
  handleSessionCreated,
  handleSessionInboxEnqueued,
  handleExecutionStarted,
  handleExecutionSucceeded,
  handleExecutionFailed,
  handleExecutionInterrupted,
  handleSessionIdle,
  type SessionSeed,
} from "./handlers/session";
import {
  handleStepStarted,
  handleStepEnded,
  handleStepFailed,
  handleTextDelta,
  handleReasoningDelta,
} from "./handlers/message";
import {
  handleToolInputStarted,
  handleToolInputDelta,
  handleToolInputEnded,
  handleToolCalled,
  handleToolProgress,
  handleToolSuccess,
  handleToolFailed,
} from "./handlers/tool";
import { handlePermissionAsked, handlePermissionReplied } from "./handlers/permission";
import type {
  ChildDispatchLink,
  HandlerContext,
  MessageMeta,
  PendingChildCompletion,
  PendingPermission,
  PendingRun,
  PendingToolInput,
  PendingToolSpan,
  PluginContext,
  SessionTotals,
  SessionTurn,
  V2Event,
} from "./types";

const PLUGIN_VERSION: string = (pkg as { version?: string }).version ?? "unknown";

/** The plugin id registered with the V2 host. */
export const PLUGIN_ID = "fredo";

/**
 * THIS module evaluation's plugin-instance identity (Spec #3197 round 3, ST-9).
 *
 * OpenCode V2 evaluates the plugin module once per connected client inside a
 * shared `serve` host, so this value is re-created for every instance — that is
 * precisely why it lives in module scope and the CLAIM MAP does not (it is
 * anchored on `globalThis` via `Symbol.for("fredo.plugin.sessionOwner")`; see
 * `util.ts` → `claimSession`).
 */
const INSTANCE_ID: string = crypto.randomUUID();

/**
 * The key an event's emission claim is taken on.
 *
 * `data.sessionID` is the natural key for every session-scoped event (and covers
 * the whole dispatched surface); the envelope's `durable.aggregateID` is the
 * fallback, and `id` the last resort, for an event whose `data` carries no
 * session. Returns `undefined` only for an event with no usable identity — such
 * an event is never claimed and always dispatched.
 */
function eventClaimKey(event: V2Event): string | undefined {
  if ("data" in event) {
    const sessionID = (event.data as { sessionID?: unknown }).sessionID;
    if (typeof sessionID === "string" && sessionID.length > 0) return sessionID;
  }
  if ("durable" in event) {
    const aggregateID = (event.durable as { aggregateID?: unknown } | undefined)?.aggregateID;
    if (typeof aggregateID === "string" && aggregateID.length > 0) return aggregateID;
  }
  return event.id.length > 0 ? event.id : undefined;
}

/**
 * Spec #2768 ST-1 TEST SEAM — read ONCE at plugin init, default OFF.
 *
 * When FREDO_SUPPRESS_PARENT_ROUTING=1 in the plugin host (opencode) process
 * environment, the plugin never stamps the self-carried `session.parent_id`
 * routing attribute on child-session spans and never runs the parent backfill —
 * child spans arrive genuinely LEGACY-SHAPED so the Rust adapter's
 * `session.parent_id` → `parent_session_id` mapping no-ops naturally. Test
 * affordance only — no settings UI, no docs entry.
 */
const SUPPRESS_PARENT_ROUTING = process.env["FREDO_SUPPRESS_PARENT_ROUTING"] === "1";

/**
 * Spec #3197 ST-1 capture lever: `FREDO_CAPTURE_EVENTS=<path>`.
 *
 * When set, every received V2 event is appended to `<path>` as one JSON line
 * `{ type, event }` — the only in-repo way to obtain REAL V2 payload shapes and
 * the AC4 failure/interruption evidence path. Default OFF; no other behaviour
 * change. The lever is read per event so a test (or the tester) can arm it
 * without reloading the plugin.
 */
function captureEventTo(path: string, event: V2Event): void {
  try {
    appendFileSync(path, `${JSON.stringify({ type: event.type, event })}\n`);
  } catch (err) {
    pluginLog("warn", "FREDO_CAPTURE_EVENTS append failed", {
      path,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * The session bootstrap seed carried by an event (Spec #3197 round 2, F-3).
 *
 * `session.created` is NOT delivered on this host's `run` path (0 occurrences in
 * three real captures), so `sessionTotals` — written only at creation — was never
 * seeded for a run-mode session and every created-time effect (model on the turn
 * root, `total_tokens`/`total_cost_usd`/`total_messages` at close, the duration /
 * inference-call / tool-call metrics, the `session.created` log body) was lost.
 * Every `session.*` event therefore contributes whatever identity it carries, and
 * `ensureSessionRegistered` seeds the totals once from the FIRST one observed:
 *   · `session.created` — agent, model, parentID (the full set);
 *   · `session.step.started` — agent + model (authoritative on this host);
 *   · every other session event — just the id (it still registers the session).
 */
function sessionSeedOf(event: V2Event): SessionSeed | undefined {
  if (!("data" in event)) return undefined;
  const sessionID = (event.data as { sessionID?: unknown }).sessionID;
  if (typeof sessionID !== "string" || sessionID.length === 0) return undefined;

  const seed: SessionSeed = { sessionID, createdAt: event.created };
  if (event.type === "session.created") {
    const data = event.data;
    if (data.agent) seed.agent = data.agent;
    if (data.model) seed.model = `${data.model.providerID}/${data.model.id}`;
    if (data.parentID) seed.parentID = data.parentID;
  } else if (event.type === "session.step.started") {
    const data = event.data;
    if (data.agent) seed.agent = data.agent;
    if (data.model) seed.model = `${data.model.providerID}/${data.model.id}`;
  }
  return seed;
}

/**
 * Routes one V2 event: claim the session (ST-9), capture (when the lever is
 * armed), bootstrap the session, then dispatch to the typed handler for its type.
 * Unhandled types are ignored deliberately — the subscription is unfiltered, so
 * the host may deliver events this plugin has no opinion about.
 *
 * THE CLAIM COMES FIRST (Spec #3197 round 3, ST-9). In a shared host every client
 * loads its own plugin instance and every instance subscribes to the same event
 * stream, so without a claim N instances emit N copies of every span/log derived
 * from one durable event (round 2: 5× — 55 spans / 15 traces for three turns).
 * The first instance to observe a key owns it and emits; every other instance
 * emits NOTHING for that key — not even a capture line or a diagnostic body. The
 * claim is correct under both load topologies: broadcast (the owner wins every
 * event) and partitioned (the claim is uncontended and behaviour is unchanged),
 * and it is a no-op on the single-instance `--standalone` path by construction.
 *
 * `instanceId` is the instance-identity seam: production callers never pass it
 * (it defaults to this module evaluation's `INSTANCE_ID`), while a test can drive
 * two instances through the REAL dispatch path against the one shared
 * `globalThis` registry.
 *
 * The bootstrap runs BEFORE dispatch so a session whose `session.created` never
 * arrives is registered (exactly once) by its first observed event; when the host
 * does deliver `session.created` the bootstrap and the handler share the same
 * `ensureSessionRegistered`, so the effect still happens exactly once and in the
 * same order as before.
 */
export function handleV2Event(
  event: V2Event,
  ctx: HandlerContext,
  instanceId: string = INSTANCE_ID,
): void {
  const claimKey = eventClaimKey(event);
  if (claimKey !== undefined && !claimSession(claimKey, instanceId)) {
    pluginLog("debug", "duplicate plugin instance: session claimed elsewhere, skipping", {
      sessionID: claimKey,
      type: event.type,
    });
    return;
  }

  const capturePath = process.env["FREDO_CAPTURE_EVENTS"];
  if (capturePath) captureEventTo(capturePath, event);

  if (event.type.startsWith("session.")) {
    const seed = sessionSeedOf(event);
    if (seed) ensureSessionRegistered(seed, ctx);
  }

  switch (event.type) {
    case "session.created":
      handleSessionCreated(event, ctx);
      break;
    case "session.inbox.enqueued":
      handleSessionInboxEnqueued(event, ctx);
      break;
    case "session.execution.started":
      handleExecutionStarted(event, ctx);
      break;
    case "session.execution.succeeded":
      handleExecutionSucceeded(event, ctx);
      break;
    case "session.execution.failed":
      handleExecutionFailed(event, ctx);
      break;
    case "session.execution.interrupted":
      handleExecutionInterrupted(event, ctx);
      break;
    case "session.idle":
      handleSessionIdle(event, ctx);
      break;
    case "session.step.started":
      handleStepStarted(event, ctx);
      break;
    case "session.step.ended":
      handleStepEnded(event, ctx);
      break;
    case "session.step.failed":
      handleStepFailed(event, ctx);
      break;
    case "session.text.delta":
      handleTextDelta(event, ctx);
      break;
    case "session.reasoning.delta":
      handleReasoningDelta(event, ctx);
      break;
    case "session.tool.input.started":
      handleToolInputStarted(event, ctx);
      break;
    case "session.tool.input.delta":
      handleToolInputDelta(event, ctx);
      break;
    case "session.tool.input.ended":
      handleToolInputEnded(event, ctx);
      break;
    case "session.tool.called":
      handleToolCalled(event, ctx);
      break;
    case "session.tool.progress":
      handleToolProgress(event, ctx);
      break;
    case "session.tool.success":
      handleToolSuccess(event, ctx);
      break;
    case "session.tool.failed":
      handleToolFailed(event, ctx);
      break;
    case "permission.asked":
      handlePermissionAsked(event, ctx);
      break;
    case "permission.replied":
      handlePermissionReplied(event, ctx);
      break;
    default:
      break;
  }
}

/**
 * The block request the hook performs. Production is ST-1's
 * `requestMemoryBlock` (the ONE pipe client, `memory.ts`); the seam exists so a
 * test can drive the hook boundary without a live app — the request is the only
 * thing this file does not own.
 */
export type MemoryBlockRequester = (request: MemoryBlockRequest) => Promise<MemoryBlockPayload>;

/**
 * The slice of the host's `SessionContext` this hook reads and mutates — the
 * installed SDK's `SessionContext` (`@opencode/plugin@2.4.1`,
 * `dist/promise/session.d.ts:26-43`) is assignable to it.
 *
 * `system` is `Array<SystemPart>` on the wire: each element is a text PART
 * (`{ type: "text", text }`), never a bare string (pre-flight §(a)). `sessionID`
 * is typed REQUIRED by the SDK but is absent at runtime for some requests, so it
 * is treated as optional here and never defaulted.
 */
export type MemoryHookInput = {
  system: MemorySystemPart[];
  sessionID?: string;
};

/**
 * Builds the `"context"` hook callback that appends this project's memory block
 * to the assembled system-prompt array (Spec #3143 slice A, AC-2/AC-3/AC-5).
 *
 * Three properties, and nothing else:
 *
 *   · **Project-scoped, never session-scoped.** The block is asked for by the
 *     project id captured once at setup (D-6), so a request that arrives with no
 *     `sessionID` asks the identical question. `sessionID` is forwarded for the
 *     `fredo::memory::render` diagnostic only.
 *   · **Unresolved identity attempts nothing.** A blank/absent project id sends
 *     NO request and appends nothing — no invented literal, never `'unscoped'`
 *     (that default belongs to Rust, C-3). This is what makes the Rust
 *     `Unestablished` state reachable instead of a cross-project read.
 *   · **Fail open, absolutely.** Any throw from the request or the splice is
 *     caught HERE and the array is left exactly as the host built it: the
 *     assignment happens after the splice returns, so a failure can never leave
 *     a partially-mutated prompt. A memory fault is never a prompt fault.
 *
 * The hook may run more than once per user prompt: `SessionContext` carries no
 * request `kind`, so compaction / title / generate requests invoke it too
 * (pre-flight §(a)). That is harmless — the splice is a pure function of the
 * payload — but nothing may assume one call per prompt.
 */
export function createMemoryContextHook(
  projectId: string | undefined,
  request: MemoryBlockRequester = requestMemoryBlock,
): (input: MemoryHookInput) => Promise<void> {
  return async (input: MemoryHookInput): Promise<void> => {
    try {
      const scopedProjectId = typeof projectId === "string" ? projectId.trim() : "";
      // An unresolved project identity: no request, no literal, nothing appended.
      if (scopedProjectId.length === 0) return;

      const sessionID =
        typeof input.sessionID === "string" && input.sessionID.length > 0 ? input.sessionID : undefined;
      const payload = await request({ projectId: scopedProjectId, sessionId: sessionID });
      input.system = applyMemoryBlock(input.system, payload);
    } catch (err) {
      // FAIL OPEN: `input.system` was not touched (the assignment above runs only
      // after the splice has returned), so the prompt is exactly what the host
      // assembled minus the signpost. Diagnostic only, never emission.
      pluginLog("warn", "memory block hook failed; system prompt left untouched", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };
}

/**
 * Registers the `memory_recall` tool on the host's tool surface (Spec #3448, ST-5).
 *
 * The registration is its own function for ONE reason: the degrade must be
 * provable without standing up the whole telemetry stack. `setup` calls it
 * exactly once (G-525); a host whose `tool` member is ABSENT or throws gets
 * `undefined` back and exactly ONE `warn` — never a failed setup, and never a
 * broken emitter, because the emitters and the signpost are already wired by the
 * time this runs (F-73).
 *
 * The surface is the INSTALLED SDK's, recorded by ST-1's pre-flight:
 * `tool.transform((tool) => tool.add(info))` — `dist/promise/tool.d.ts:63-71`,
 * `:22-34`; no local re-implementation of the SDK's registration semantics.
 */
export async function registerMemoryRecallTool(
  context: Pick<PluginContext, "tool">,
  projectId: string | undefined,
): Promise<{ readonly dispose: () => Promise<void> } | undefined> {
  try {
    return await context.tool.transform((tool) => {
      tool.add(createMemoryRecallToolInfo({ projectId }));
    });
  } catch (err) {
    pluginLog("warn", "memory recall tool registration failed; tool disabled", {
      error: err instanceof Error ? err.message : String(err),
    });
    return undefined;
  }
}

/**
 * The V2 plugin definition. `setup` runs once per plugin host process; the
 * returned cleanup aborts the event loop and shuts the OTel providers down.
 */
export const fredoPluginDefinition = Plugin.define({
  id: PLUGIN_ID,
  async setup(context: PluginContext) {
    const config = loadConfig(context.options);

    // Opt-out path: SILENT (R-5). No spans, no metrics, no log records, no
    // diagnostics — and no OTel provider is registered, so nothing can flush.
    if (!config.enabled) return;

    // Exactly ONE startup diagnostic on the enabled path, at `info`: the default
    // floor is `warn`, so a healthy session prints nothing (NFR-3).
    pluginLog("info", "starting", {
      version: PLUGIN_VERSION,
      endpoint: config.endpoint,
      protocol: config.protocol,
      pluginID: PLUGIN_ID,
      opencode: context.app?.version,
    });

    // Best-effort reachability probe. Kept (probe.ts semantics unchanged) but
    // reported at `debug` so an unreachable receiver never becomes user-visible
    // noise (NFR-1/NFR-3).
    const probe = await probeEndpoint(config.endpoint);
    if (!probe.ok) {
      pluginLog("debug", "OTLP endpoint unreachable at startup", {
        endpoint: config.endpoint,
        error: probe.error,
      });
    }

    const providers = await setupOtel(
      config.endpoint,
      config.protocol,
      config.metricsInterval,
      config.logsInterval,
      PLUGIN_VERSION,
    );
    const { meterProvider, loggerProvider, tracerProvider } = providers;

    // Process-exit safety net for the batch tail (F-2): the CLI returns right
    // after the last session event, so anything the terminal flush did not
    // finish is flushed on `beforeExit`. Bounded, and removed on cleanup.
    const unregisterExitFlush = registerExitFlush(providers);

    // Every handle comes from the plugin's OWN provider instances — never from
    // the api's process-global registries, which this host owns (F-1).
    const instruments = createInstruments(config.metricPrefix, meterProvider);
    const otelLogger = loggerProvider.getLogger("com.fredo.opencode");
    const tracer = tracerProvider.getTracer("com.fredo.opencode");
    const remoteContext = remoteParentContext(config.traceparent, config.tracestate);
    if (config.traceparent && !remoteContext) {
      pluginLog("warn", "invalid traceparent ignored", {
        traceparentLength: config.traceparent.length,
      });
    }
    const rootContext = remoteContext ? () => remoteContext : () => ROOT_CONTEXT;

    // ── In-Memory State Maps (bounded via util.setBoundedMap) ────────────
    const pendingToolSpans = new Map<string, PendingToolSpan>();
    const pendingToolInputs = new Map<string, PendingToolInput>();
    const pendingPermissions = new Map<string, PendingPermission>();
    const sessionTotals = new Map<string, SessionTotals>();
    const sessionTurns = new Map<string, SessionTurn>();
    const runSpans = new Map<string, Span>();
    const runSpanContexts = new Map<string, SpanContext>();
    const activeRuns = new Map<string, string>();
    const assistantRuns = new Map<string, string>();
    const pendingRuns = new Map<string, PendingRun>();
    const runInputs = new Map<string, string>();
    const sessionSpans = new Map<string, Span>();
    const sessionSpanContexts = new Map<string, SpanContext>();
    const messageSpans = new Map<string, Span>();
    const messageOutputs = new Map<string, string>();
    const messageThinking = new Map<string, string>();
    const pendingSubagentInstructions = new Map<string, string>();
    const messageMeta = new Map<string, MessageMeta>();
    const pendingChildCompletions = new Map<string, PendingChildCompletion>();
    const dispatchByChildSession = new Map<string, ChildDispatchLink>();
    const registeredSessions = new Set<string>();

    // ── Model-configuration identity (Spec #3342 ST-2) ───────────────────
    // Built ONCE here, at plugin init, from the ACTIVE configuration's content
    // (the derivation lives in model-config.ts). Read per `fredo.llm` span at
    // creation. An unresolved configuration yields an EMPTY map, so every turn
    // then omits the version/effort keys — absence is the correct value (AC5),
    // never a placeholder. The configuration's contents and its resolved path
    // are never logged or emitted; only the 12-hex digest leaves this process.
    const modelConfig = buildModelConfigIndex(loadModelConfigFiles());

    // ── Project identity (Spec #3142 ST-6, AC-5) ─────────────────────────
    // Captured ONCE, here, off the setup context's `Location.Info` — the only
    // place the project id is reachable (`session.created`, the one event that
    // carries `data.projectID`, is never delivered on this host's run path, and
    // `session.idle` carries `{ sessionID }` only). Both the `fredo.session`
    // span sites and the `session.idle` log record read this captured pair
    // (`handlers/session.ts`), so nothing recomputes it per event. An
    // unresolvable project yields `undefined` and the emitters carry no key.
    const projectIdentity = captureProjectIdentity(context.location);

    // The project id the memory block is scoped by (Spec #3143 slice A, D-6),
    // taken from the SAME captured identity the session emitters use — the
    // plan's `projectIdentityAttrs(...)["project.id"]` chain applied to the one
    // capture above, so the block and the `fredo.session` span can never
    // disagree about which project is in play. An unresolved identity yields
    // `undefined` here, and the hook then sends NO request (never a literal,
    // never `'unscoped'` — Rust owns that default, C-3).
    const memoryProjectId = projectIdentityAttrs(projectIdentity)[PROJECT_ID_ATTR];

    const ctx: HandlerContext = {
      log: pluginLog,
      emitLog: (record) => {
        otelLogger.emit(record);
      },
      instruments,
      pendingToolSpans,
      pendingToolInputs,
      pendingPermissions,
      sessionTotals,
      sessionTurns,
      tracer,
      tracePrefix: "fredo.",
      rootContext,
      runSpans,
      runSpanContexts,
      activeRuns,
      assistantRuns,
      pendingRuns,
      runInputs,
      sessionSpans,
      sessionSpanContexts,
      messageSpans,
      messageOutputs,
      messageThinking,
      pendingSubagentInstructions,
      messageMeta,
      pendingChildCompletions,
      dispatchByChildSession,
      registeredSessions,
      modelConfig,
      projectIdentity,
      suppressParentRouting: SUPPRESS_PARENT_ROUTING,
      // Deterministic exporter flush, bound to EVERY terminal session close
      // (execution.succeeded|failed|interrupted and session.idle) rather than to
      // the `session.idle` EVENT, which this host never delivers (F-2).
      onExporterFlush: () => forceFlushOtel(providers),
    };

    // ── Memory signpost: the context hook (Spec #3143 slice A, ST-4) ──────
    // The plugin's ONLY call site for the block (G-525): registered once here,
    // before the event loop below can serve a model request. ADDITIVE by
    // construction — it neither reads nor writes anything the emitters own, and
    // the payload it appends is composed exclusively in Rust (C-2).
    //
    // A host that cannot register it (or a registration that throws) degrades to
    // "no signpost": the emitters are already wired, so this must never fail
    // setup. The `Registration` handle is disposed with the rest of the plugin.
    let memoryHookRegistration: { readonly dispose: () => Promise<void> } | undefined;
    try {
      memoryHookRegistration = await context.session.hook("context", createMemoryContextHook(memoryProjectId));
    } catch (err) {
      pluginLog("warn", "memory context hook registration failed; block disabled", {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // ── Memory read path: the `memory_recall` tool (Spec #3448, ST-5) ──────
    // Registered beside the signpost hook, through the INSTALLED SDK surface that
    // ST-1's pre-flight recorded — `context.tool.transform(cb)` whose editor
    // takes the tool `Info` (`dist/promise/tool.d.ts:63-71`, `:22-34`). The scope
    // is the SAME project id the block is scoped by, resolved ONCE above, so the
    // block and the tool can never disagree about the project and the model never
    // sees or supplies one (R-1.5).
    //
    // A host that cannot register it (or a registration that throws) degrades to
    // "no recall tool": the emitters and the signpost are already wired, so this
    // must never fail setup. Exactly ONE warn — never a second, never a throw
    // (`registerMemoryRecallTool` owns that degrade, and its pin drives it).
    const memoryRecallToolRegistration = await registerMemoryRecallTool(context, memoryProjectId);

    // ── Detached event loop ──────────────────────────────────────────────
    // The loop must never block setup (prompt admission): it is started and
    // intentionally NOT awaited, and every event/frame error is contained
    // (NFR-1) so a failing handler or a dropped transport cannot break the
    // session.
    //
    // The per-session emission claim (ST-9) is applied by `handleV2Event` itself
    // — the ONE dispatch seam this loop calls — against this module evaluation's
    // `INSTANCE_ID`, so a second plugin instance in the same process skips the
    // session entirely and emits nothing.
    const controller = new AbortController();

    const runEventLoop = async () => {
      try {
        for await (const event of context.event.subscribe({ signal: controller.signal })) {
          try {
            handleV2Event(event, ctx);
          } catch (err) {
            pluginLog("warn", "handler failed", {
              type: event.type,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          pluginLog("warn", "event subscription ended", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    };
    void runEventLoop();

    let cleanedUp = false;
    return async () => {
      if (cleanedUp) return;
      cleanedUp = true;
      unregisterExitFlush();
      controller.abort();
      // Release the memory context hook and the recall tool with the rest of the
      // plugin. A registration that cannot be unregistered must not block the
      // provider shutdown below.
      try {
        await memoryHookRegistration?.dispose();
      } catch {
        // Diagnostic-free by design: cleanup failures are not emission events.
      }
      try {
        await memoryRecallToolRegistration?.dispose();
      } catch {
        // As above — disposal is not an emission event.
      }
      await forceFlushOtel(providers);
      await Promise.allSettled([
        meterProvider.shutdown(),
        loggerProvider.shutdown(),
        tracerProvider.shutdown(),
      ]);
    };
  },
});

export default fredoPluginDefinition;

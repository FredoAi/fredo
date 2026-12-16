/**
 * handlers/session.ts — session lifecycle handlers (Spec #3197 ST-2).
 *
 * Events: `session.created`, `session.inbox.enqueued`, `session.execution.*`,
 * `session.idle`. Everything is a port of the V1 behaviour on `main`
 * (`handlers/session.ts`) onto the V2 event stream — the emitted contract
 * (span names, flat Fredo attributes, `gen_ai.*` registry keys, metric names,
 * log bodies) is reproduced verbatim, because the Rust ingest classifier is
 * attribute-driven and must not change.
 *
 * Payload contract (verified against the installed typings, not guessed):
 *   node_modules/@opencode/client/dist/promise/generated/types.d.ts
 *     · SessionCreated              :3333  (data.sessionID :3347, data.parentID :3351,
 *                                           data.agent :3354, data.model :3355, data.title :3353)
 *     · SessionInboxEnqueued        :3886  (data.sessionID, data.item: SessionInboxItem :3726
 *                                           → type "user" ⇒ payload.text :1575)
 *     · SessionExecutionStarted     :1860  (data.sessionID)
 *     · SessionExecutionSucceeded   :1877  (data.sessionID)
 *     · SessionExecutionFailed      :1894  (data.sessionID, data.error: SessionStructuredError :160)
 *     · SessionExecutionInterrupted :1912  (data.sessionID, data.reason:
 *                                           "user"|"shutdown"|"superseded"|"inactivity")
 *     · SessionIdle                 :2893  (data.sessionID)
 *
 * ONE SPAN PER SESSION. `sessionSpans` is keyed by `session.id` for BOTH roles:
 * a child opens its span at `session.created` (with the child→parent link), a
 * primary session opens it on its first user prompt and refreshes it per turn.
 * That is the difference from V1 (which keyed primary turn roots by user message
 * id and never closed the ones before the last), and it is what makes the
 * `sweepSession` invariant provable: exactly one open session span per session,
 * ended by exactly one close path, so an interruption can never orphan one.
 *
 * PROJECT IDENTITY (Spec #3142 ST-6, AC-5). The flat `project.id` /
 * `project.directory` pair is captured ONCE at `setup(context)` (see
 * `project-identity.ts`; this file never reads the location) and stamped by
 * `projectIdentityAttrs(ctx.projectIdentity)` on the session span's ATTRIBUTE
 * set here and on the `session.idle` LOG record in `closeSession`. The idle
 * event's payload carries no project id, which is why the value is reused, not
 * recomputed.
 *
 * Bounded maps (NFR-5): every map written here goes through `setBoundedMap`
 * (oldest-first eviction at `MAX_PENDING` / `MAX_CHILD_COMPLETIONS`).
 */

import { SeverityNumber } from "@opentelemetry/api-logs";
import { SpanStatusCode } from "@opentelemetry/api";
import type { Span, SpanContext } from "@opentelemetry/api";
import { isSubagentDispatchTool } from "../dispatch-tools";
import {
  ATTR_SESSION_ID,
  ATTR_AGENT_TYPE,
  ATTR_IS_SUBAGENT,
  ATTR_PARENT_SESSION_ID,
  ATTR_DISPATCH_TOOL_CALL_ID,
  ATTR_DISPATCH_PARENT_SESSION_ID,
  ATTR_TOTAL_TOKENS,
  ATTR_TOTAL_COST,
  ATTR_TOTAL_MESSAGES,
  ATTR_MODEL,
  ATTR_PROMPT_LENGTH,
  LOG_SESSION_CREATED,
  LOG_SESSION_IDLE,
  LOG_SESSION_ERROR,
  LOG_USER_PROMPT,
} from "../telemetry-constants";
import {
  agentAttrs,
  childCompletionAttrs,
  getSessionAgentMeta,
  resolveSessionTraceContext,
  setBoundedMap,
  setBoundedSet,
} from "../util";
import {
  ATTR_OP_NAME,
  EXCEPTION_MESSAGE,
  GEN_AI_AGENT_NAME,
  GEN_AI_ERROR_TYPE,
  GEN_AI_EVENT_EXCEPTION,
  OP_NAME_SESSION,
  createParentSpanLink,
  genAiAgentNameAttr,
  genAiConversationAttr,
  genAiExceptionEventAttrs,
  genAiOpNameAttr,
  genAiPromptAttr,
} from "../genai-conventions";
import { MAX_CHILD_COMPLETIONS } from "../types";
import { projectIdentityAttrs } from "../project-identity";
import type {
  HandlerContext,
  PendingChildCompletion,
  SessionTotals,
  V2EventOf,
} from "../types";

/** Message-part map keys are prefixed with the session id (mirrors `message.ts`). */
function messageKeyPrefix(sessionID: string): string {
  return `${sessionID}:`;
}

/**
 * Human-readable text for a V2 `SessionStructuredError` (:160 — `{ type, message }`).
 *
 * V1 received `{ name, data }` and summarised it as `${name}: ${message}`; the
 * V2 shape carries the message directly, so the same `type: message` form is
 * produced without inventing a `data` envelope.
 */
function structuredErrorText(err: { type: string; message: string }): string {
  return err.message ? `${err.type}: ${err.message}` : err.type;
}

/** Concatenated assistant text accumulated for a session (all completed+open steps). */
function collectSessionOutput(sessionID: string, ctx: HandlerContext): string {
  const prefix = messageKeyPrefix(sessionID);
  let output = "";
  for (const [key, text] of ctx.messageOutputs) {
    if (key.startsWith(prefix)) output += text;
  }
  return output;
}

/**
 * Resolves the parent session span's `SpanContext` for the child→parent span
 * link: the live parent session span, its retained context, then the parent's
 * run span (kept for parity with the V1 resolution order).
 */
function resolveParentSpanContext(
  parentSessionId: string,
  ctx: HandlerContext,
): SpanContext | undefined {
  const parentSpan = ctx.sessionSpans.get(parentSessionId);
  if (parentSpan) return parentSpan.spanContext();
  const parentSpanContext = ctx.sessionSpanContexts.get(parentSessionId);
  if (parentSpanContext) return parentSpanContext;
  const parentRunID = ctx.activeRuns.get(parentSessionId);
  if (parentRunID) {
    const runSpan = ctx.runSpans.get(parentRunID);
    if (runSpan) return runSpan.spanContext();
    return ctx.runSpanContexts.get(parentRunID);
  }
  return undefined;
}

/**
 * Seam-guarded parent routing for the self-carried `session.parent_id`
 * attribute (Spec #2768 ST-1, preserved by #3197).
 *
 * When `FREDO_SUPPRESS_PARENT_ROUTING=1` is set in the plugin host environment
 * the plugin NEVER stamps the routing attribute, so child spans arrive genuinely
 * legacy-shaped and the Rust adapter's attr→field mapping no-ops (the legacy
 * inference paths can then be verified in isolation). Test affordance only.
 */
export function routingParentSessionId(
  sessionID: string,
  ctx: HandlerContext,
): string | undefined {
  if (ctx.suppressParentRouting) return undefined;
  return resolveParentSessionId(sessionID, ctx);
}

/** Registers (or refreshes) the session span in the bounded span maps. */
function storeSessionSpan(sessionID: string, span: Span, ctx: HandlerContext): void {
  setBoundedMap(ctx.sessionSpans, sessionID, span);
  setBoundedMap(ctx.sessionSpanContexts, sessionID, span.spanContext());
}

/**
 * The identity a session's first observed event carries (Spec #3197 round 2, F-3).
 *
 * Every field except the id is optional: the bootstrap seeds whatever the payload
 * knows and later events repair the rest (`setSessionAgent` from
 * `session.step.started`, the turn model from `sessionTurns`).
 */
export type SessionSeed = {
  sessionID: string;
  /** `event.created` of the first observed event — the session's start time. */
  createdAt: number;
  agent?: string;
  /** `"<providerID>/<modelID>"` — the V1 `model` attribute form. */
  model?: string;
  parentID?: string;
};

/**
 * THE one created-time registration (Spec #3197 round 2, F-3): seeds the session
 * totals, counts the session, remembers the session's model, and emits the
 * `session.created` log body — exactly once per session.
 *
 * `session.created` is never delivered on this host's `run` path (0 occurrences
 * across three real captures), and `sessionTotals` is what every other created-
 * time effect reads: the close path's `total_tokens` / `total_cost_usd` /
 * `total_messages` and the duration / inference-call / tool-call metrics, plus
 * the turn root's `model`. So this function is called from `handleV2Event` for
 * EVERY `session.*` event as well as from `handleSessionCreated`; the
 * `registeredSessions` set is the exactly-once guard (a close deletes the
 * totals, so the totals alone cannot carry it), which means a host that DOES
 * deliver `session.created` produces the identical single registration.
 */
export function ensureSessionRegistered(
  seed: SessionSeed,
  ctx: HandlerContext,
): SessionTotals | undefined {
  const sessionID = seed.sessionID;
  const existing = ctx.sessionTotals.get(sessionID);
  if (existing) return existing;
  // Already registered once: its totals were deleted by the close path, so a
  // later event of the same session must NOT emit a second `session.created`
  // body nor count the session twice (one session ⇒ one registration).
  if (ctx.registeredSessions.has(sessionID)) return undefined;
  setBoundedSet(ctx.registeredSessions, sessionID);

  let totals: SessionTotals = {
    startMs: seed.createdAt,
    tokens: 0,
    cost: 0,
    messages: 0,
    agent: seed.agent ?? "unknown",
    agentType: seed.parentID ? "subagent" : "primary",
    inferenceCalls: 0,
    toolCalls: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    outputTokens: 0,
    ...(seed.parentID ? { parentId: seed.parentID } : {}),
  };
  setBoundedMap(ctx.sessionTotals, sessionID, totals);

  // `session.created` carries the session's model; remember it so the prompt log
  // and the turn-root span can name it before the first step resolves one.
  if (seed.model) {
    const previousTurn = ctx.sessionTurns.get(sessionID);
    setBoundedMap(ctx.sessionTurns, sessionID, {
      ...(previousTurn?.prompt ? { prompt: previousTurn.prompt } : {}),
      model: seed.model,
    });
  }

  // A session first observed AFTER its creation can still resolve a parent
  // through the retained V1 pending-`task` scan. That scan's temporal-origin
  // guard reads this session's start time, so it needs the totals to exist
  // first; the seam (`FREDO_SUPPRESS_PARENT_ROUTING`) is honoured inside.
  if (!seed.parentID) {
    const resolvedParent = routingParentSessionId(sessionID, ctx);
    if (resolvedParent) totals = ctx.sessionTotals.get(sessionID) ?? totals;
  }

  const isSubagent = totals.agentType === "subagent";
  ctx.instruments.sessionCounter.add(1, {
    [ATTR_SESSION_ID]: sessionID,
    [ATTR_IS_SUBAGENT]: isSubagent,
  });

  ctx.emitLog({
    severityNumber: SeverityNumber.INFO,
    severityText: "INFO",
    timestamp: seed.createdAt,
    observedTimestamp: Date.now(),
    body: LOG_SESSION_CREATED,
    attributes: {
      "event.name": LOG_SESSION_CREATED,
      [ATTR_SESSION_ID]: sessionID,
      [ATTR_IS_SUBAGENT]: isSubagent,
      ...agentAttrs(totals.agent, totals.agentType),
    },
  });
  ctx.log("info", "otel: session.created", { sessionID, createdAt: seed.createdAt, isSubagent });
  return totals;
}

/**
 * `session.created` — registers session identity (delegated to
 * `ensureSessionRegistered`) and, for a CHILD session, opens its `fredo.session`
 * span with the child→parent link. A primary session's span opens at its first
 * prompt.
 */
export function handleSessionCreated(
  event: V2EventOf<"session.created">,
  ctx: HandlerContext,
): void {
  const data = event.data;
  const sessionID = data.sessionID;

  // R-1.4: V2 carries the parent DIRECTLY on the payload (types.d.ts:3351). The
  // V1 pending-`task` scan is only the fallback for a payload that omits it (and
  // is skipped entirely under the FREDO_SUPPRESS_PARENT_ROUTING seam) — both
  // live in `ensureSessionRegistered`, so the bootstrap path gets the same rule.
  const totals = ensureSessionRegistered(
    {
      sessionID,
      createdAt: event.created,
      ...(data.agent ? { agent: data.agent } : {}),
      ...(data.model ? { model: `${data.model.providerID}/${data.model.id}` } : {}),
      ...(data.parentID ? { parentID: data.parentID } : {}),
    },
    ctx,
  );
  if (!totals) return;

  const parentID = totals.parentId;
  if (!parentID) return;
  // One span per session: a session whose span already opened on an earlier
  // event must never get a second one when its creation event arrives late.
  if (ctx.sessionSpans.has(sessionID)) return;

  const agentType = totals.agentType;
  const isSubagent = agentType === "subagent";
  const parentSpanContext = resolveParentSpanContext(parentID, ctx);
  const spanLink = parentSpanContext
    ? createParentSpanLink(parentSpanContext, parentID)
    : undefined;

  const sessionSpan = ctx.tracer.startSpan(
    `${ctx.tracePrefix}session`,
    {
      startTime: totals.startMs,
      attributes: {
        ...genAiOpNameAttr(OP_NAME_SESSION),
        ...genAiConversationAttr(sessionID),
        ...genAiAgentNameAttr(totals.agent),
        // Spec #3142 ST-6: the setup-captured project identity on the session
        // span (flat keys, never `gen_ai.*`). Empty when it did not resolve.
        ...projectIdentityAttrs(ctx.projectIdentity),
        [ATTR_SESSION_ID]: sessionID,
        // Seam-guarded self-carried routing (FREDO_SUPPRESS_PARENT_ROUTING).
        ...(ctx.suppressParentRouting ? {} : { [ATTR_PARENT_SESSION_ID]: parentID }),
        agent: totals.agent,
        [ATTR_AGENT_TYPE]: agentType,
        [ATTR_IS_SUBAGENT]: isSubagent,
      },
      ...(spanLink ? { links: [spanLink] } : {}),
    },
    resolveSessionTraceContext(parentID, ctx),
  );
  storeSessionSpan(sessionID, sessionSpan, ctx);
}

/**
 * `session.inbox.enqueued` — the user prompt (R-1.1).
 *
 * A `user` inbox item is the turn's prompt: it emits the `user_prompt` log record
 * and starts/refreshes the session's `fredo.session` span with the prompt text,
 * `gen_ai.input.messages`, the conversation id, the agent and the model.
 *
 * `synthetic` / `compaction` / `move` items are NOT user prompts — they emit
 * nothing (never fabricate a prompt from a system item).
 */
export function handleSessionInboxEnqueued(
  event: V2EventOf<"session.inbox.enqueued">,
  ctx: HandlerContext,
): void {
  const { sessionID, item } = event.data;
  if (item.type !== "user") return;
  const promptText = item.payload.text ?? "";
  const { agentName, agentType } = getSessionAgentMeta(sessionID, ctx);
  const model = ctx.sessionTurns.get(sessionID)?.model ?? "unknown";

  // Never persist the `unknown` PLACEHOLDER as the turn's model: a session
  // bootstrapped from `session.inbox.enqueued` has no model yet, and writing
  // "unknown" here would mask the real one the first `session.step.started`
  // carries (Spec #3197 round 2, F-3).
  setBoundedMap(ctx.sessionTurns, sessionID, {
    prompt: promptText,
    ...(model !== "unknown" ? { model } : {}),
  });

  const existing = ctx.sessionSpans.get(sessionID);
  const promptAttrs = {
    ...genAiOpNameAttr(OP_NAME_SESSION),
    ...genAiConversationAttr(sessionID),
    ...genAiAgentNameAttr(agentName),
    ...genAiPromptAttr(promptText),
    // Spec #3142 ST-6: the setup-captured project identity rides EVERY session
    // span sighting — the turn root opened here and the per-turn refresh below.
    ...projectIdentityAttrs(ctx.projectIdentity),
    [ATTR_SESSION_ID]: sessionID,
    agent: agentName,
    ...(promptText ? { prompt: promptText } : {}),
    [ATTR_MODEL]: model,
  };

  if (existing) {
    // Refresh the live session span (child sessions open theirs at creation; a
    // primary session refreshes its turn root on every prompt).
    const parentSessionId = routingParentSessionId(sessionID, ctx);
    existing.setAttributes({
      ...promptAttrs,
      [ATTR_AGENT_TYPE]: agentType,
      [ATTR_IS_SUBAGENT]: agentType === "subagent",
      ...(parentSessionId ? { [ATTR_PARENT_SESSION_ID]: parentSessionId } : {}),
    });
  } else {
    // R-1.1 turn root: a primary session's first `fredo.session` span.
    const parentSessionId = routingParentSessionId(sessionID, ctx);
    const spanLink =
      parentSessionId && !ctx.suppressParentRouting
        ? (() => {
            const parentSpanContext = resolveParentSpanContext(parentSessionId, ctx);
            return parentSpanContext
              ? createParentSpanLink(parentSpanContext, parentSessionId)
              : undefined;
          })()
        : undefined;
    const sessionSpan = ctx.tracer.startSpan(
      `${ctx.tracePrefix}session`,
      {
        startTime: event.created,
        attributes: {
          ...promptAttrs,
          [ATTR_AGENT_TYPE]: agentType === "unknown" ? "primary" : agentType,
          [ATTR_IS_SUBAGENT]: agentType === "subagent",
          ...(parentSessionId ? { [ATTR_PARENT_SESSION_ID]: parentSessionId } : {}),
        },
        ...(spanLink ? { links: [spanLink] } : {}),
      },
      resolveSessionTraceContext(sessionID, ctx),
    );
    storeSessionSpan(sessionID, sessionSpan, ctx);
  }

  ctx.emitLog({
    severityNumber: SeverityNumber.INFO,
    severityText: "INFO",
    timestamp: event.created,
    observedTimestamp: Date.now(),
    body: LOG_USER_PROMPT,
    attributes: {
      "event.name": LOG_USER_PROMPT,
      [ATTR_SESSION_ID]: sessionID,
      ...agentAttrs(agentName, agentType),
      [ATTR_PROMPT_LENGTH]: promptText.length,
      [ATTR_MODEL]: model,
    },
  });
  ctx.log("debug", "otel: user_prompt", {
    sessionID,
    promptLength: promptText.length,
    model,
  });
}

/**
 * `session.execution.started` — no emission.
 *
 * V1 had no equivalent event (a run began at `chat.message`); everything the
 * session needs at this point was already recorded at `session.created` /
 * `session.inbox.enqueued`. Kept as a named handler so the dispatch table is
 * complete and a future signal has a home.
 */
export function handleExecutionStarted(
  event: V2EventOf<"session.execution.started">,
  ctx: HandlerContext,
): void {
  ctx.log("debug", "otel: session.execution.started", { sessionID: event.data.sessionID });
}

/** `session.execution.succeeded` — closes the session span OK + totals/metrics + `session.idle` log. */
export function handleExecutionSucceeded(
  event: V2EventOf<"session.execution.succeeded">,
  ctx: HandlerContext,
): void {
  closeSession(event.data.sessionID, ctx, {
    status: "ok",
    timestamp: event.created,
    emitIdleLog: true,
    sweepMessage: "session ended before tool/message completed",
  });
}

/** `session.execution.failed` — closes the session span ERROR with the exception event + `session.error` log. */
export function handleExecutionFailed(
  event: V2EventOf<"session.execution.failed">,
  ctx: HandlerContext,
): void {
  const errorText = structuredErrorText(event.data.error);
  closeSession(event.data.sessionID, ctx, {
    status: "error",
    timestamp: event.created,
    errorText,
    error: event.data.error,
    metricErrorType: event.data.error.type,
    sweepMessage: "session failed before tool/message completed",
  });
}

/**
 * `session.execution.interrupted` — R-4.2.
 *
 * Closes the session span ERROR with a `status_message` naming the interruption
 * and SWEEPS every still-open tool/LLM span of the session to ERROR (the
 * `sweepSession` invariant: an interruption never leaves an open span behind).
 */
export function handleExecutionInterrupted(
  event: V2EventOf<"session.execution.interrupted">,
  ctx: HandlerContext,
): void {
  const interruption = `interrupted: ${event.data.reason}`;
  closeSession(event.data.sessionID, ctx, {
    status: "error",
    timestamp: event.created,
    errorText: interruption,
    sweepMessage: interruption,
  });
}

/**
 * The ONE exporter-flush seam (Spec #3197 round 2, F-2 — NFR-6, one rule).
 *
 * Fire-and-forget by construction: the caller is a session handler on the user's
 * event loop, so a failed or hung export may never delay or fail the session
 * (NFR-1). Rejections are swallowed; the promise is never awaited here.
 */
function flushExporters(ctx: HandlerContext): void {
  try {
    const flushed = ctx.onExporterFlush?.();
    if (flushed && typeof (flushed as Promise<void>).catch === "function") {
      (flushed as Promise<void>).catch(() => {
        // A failing flush must never surface (NFR-1).
      });
    }
  } catch {
    // Never let the flush seam break the event loop (NFR-1).
  }
}

/**
 * `session.idle` — closes anything still open, then flushes.
 *
 * The flush itself is NOT bound to this event: this host never delivers
 * `session.idle` on its `run` path, so every terminal close flushes (see
 * `closeSession`). Keeping the call here too costs nothing — a close with
 * nothing open is a no-op and the flush is idempotent.
 */
export function handleSessionIdle(
  event: V2EventOf<"session.idle">,
  ctx: HandlerContext,
): void {
  // A session that already closed at execution.* has no totals/span left, so
  // this is a no-op for it; a session whose execution event was missed (or a
  // stream that just went idle) is closed here without emitting a second
  // `session.idle` log.
  closeSession(event.data.sessionID, ctx, {
    status: "ok",
    timestamp: event.created,
    emitIdleLog: false,
    sweepMessage: "session idled before tool/message completed",
  });

  ctx.log("debug", "otel: session.idle", { sessionID: event.data.sessionID });
}

/** Close options for `closeSession`. */
type CloseOptions = {
  status: "ok" | "error";
  timestamp: number;
  errorText?: string;
  error?: { type: string; message: string };
  metricErrorType?: string;
  emitIdleLog?: boolean;
  sweepMessage?: string;
};

/**
 * THE single close path for a session (succeeded / failed / interrupted / idle).
 *
 * Order matters and is load-bearing:
 *   1. read the accumulated output + record the child-completion snapshot BEFORE
 *      the maps/totals are cleared (a child's snapshot is keyed by its parent);
 *   2. sweep still-open tool/message spans (never orphan one);
 *   3. record the session metrics exactly once (guarded by the totals delete);
 *   4. stamp the final attribute set, status, exception event, then `.end()`;
 *   5. emit the terminal log record;
 *   6. flush the exporters — the deterministic batch-tail flush (F-2) that runs
 *      on the events this host DOES deliver (`session.execution.succeeded` /
 *      `.failed` / `.interrupted`), never only on the `session.idle` event.
 */
function closeSession(sessionID: string, ctx: HandlerContext, options: CloseOptions): void {
  closeSessionEmission(sessionID, ctx, options);
  flushExporters(ctx);
}

/** The emission half of `closeSession` — every branch before the exporter flush. */
function closeSessionEmission(
  sessionID: string,
  ctx: HandlerContext,
  options: CloseOptions,
): void {
  const totals = ctx.sessionTotals.get(sessionID);
  const liveSessionSpan = ctx.sessionSpans.get(sessionID);
  const sessionOutput = collectSessionOutput(sessionID, ctx);

  // Child completion FIRST (needs totals + accumulated output). It may resolve a
  // parent late and PROMOTE this session to `subagent`, so every value read below
  // comes from the totals AFTER this call.
  const childCompletion = recordChildCompletion(sessionID, ctx);
  const dispatchLink = ctx.dispatchByChildSession.get(sessionID);
  let childCompletionAttachedToPendingSpan = false;
  if (childCompletion) {
    const parentId = resolveParentSessionId(sessionID, ctx);
    if (parentId) {
      childCompletionAttachedToPendingSpan = attachChildCompletionToPendingTaskSpan(
        parentId,
        childCompletion,
        ctx,
        dispatchLink?.toolCallId,
      );
    }
  }

  const latest = ctx.sessionTotals.get(sessionID) ?? totals;
  const agentName = latest?.agent ?? "unknown";
  const agentType = latest?.agentType ?? "unknown";
  // Only a session that knows its parent stamps the self-carried routing
  // attribute — a root session never guesses one (seam-guarded).
  const stampedParentId = latest?.parentId;
  ctx.sessionTotals.delete(sessionID);
  sweepSession(sessionID, ctx, options.sweepMessage);

  // Already closed (e.g. a duplicated durable terminal event, or an idle after
  // `session.execution.succeeded`): nothing live is left, so nothing may be
  // emitted a second time. The sweep above still ran (defensive).
  if (!totals && !liveSessionSpan) {
    ctx.log("debug", "otel: session close with nothing open", { sessionID });
    return;
  }

  if (totals) {
    const duration_ms = Math.max(0, options.timestamp - totals.startMs);
    const agent = totals.agent !== "unknown" ? totals.agent : undefined;
    ctx.instruments.toolDurationHistogram.record(duration_ms, {
      [ATTR_SESSION_ID]: sessionID,
    });
    // gen_ai registry metrics, values in SECONDS (gen-ai-metrics.md).
    ctx.instruments.genAiInvokeAgentDuration.record(duration_ms / 1000, {
      ...(agent ? { [GEN_AI_AGENT_NAME]: agent } : {}),
      ...(options.metricErrorType ? { [GEN_AI_ERROR_TYPE]: options.metricErrorType } : {}),
    });
    ctx.instruments.genAiOperationDuration.record(duration_ms / 1000, {
      [ATTR_OP_NAME]: OP_NAME_SESSION,
      ...(agent ? { [GEN_AI_AGENT_NAME]: agent } : {}),
      ...(options.metricErrorType ? { [GEN_AI_ERROR_TYPE]: options.metricErrorType } : {}),
    });
    // Only positive counts are recorded — never a zero placeholder row.
    if (totals.inferenceCalls > 0) {
      ctx.instruments.genAiInferenceCalls.record(totals.inferenceCalls, {
        ...(agent ? { [GEN_AI_AGENT_NAME]: agent } : {}),
      });
    }
    if (totals.toolCalls > 0) {
      ctx.instruments.genAiToolCalls.record(totals.toolCalls, {
        ...(agent ? { [GEN_AI_AGENT_NAME]: agent } : {}),
      });
    }
  }

  const sessionSpan = liveSessionSpan;
  if (sessionSpan) {
    if (totals) {
      // The turn model is authoritative once a step resolved it: a session whose
      // `session.created` never arrived opened its turn root with `model=unknown`
      // and this is where it becomes the real `<provider>/<model>` (F-3).
      const turnModel = ctx.sessionTurns.get(sessionID)?.model;
      sessionSpan.setAttributes({
        ...genAiAgentNameAttr(totals.agent),
        agent: totals.agent,
        [ATTR_AGENT_TYPE]: totals.agentType,
        ...(turnModel ? { [ATTR_MODEL]: turnModel } : {}),
        [ATTR_TOTAL_TOKENS]: totals.tokens,
        [ATTR_TOTAL_COST]: totals.cost,
        [ATTR_TOTAL_MESSAGES]: totals.messages,
        ...(stampedParentId ? { [ATTR_PARENT_SESSION_ID]: stampedParentId } : {}),
        // Spec #3464 R-2: an async dispatch's tool span has already ended when
        // the child closes, so the completed child's own `fredo.session` span is
        // the carrier — the full child-completion set plus the dispatch link so
        // the classifier can patch the parent's dispatch `tool_use_rows` row.
        ...(childCompletion && dispatchLink && !childCompletionAttachedToPendingSpan
          ? {
              ...childCompletionAttrs(childCompletion),
              [ATTR_DISPATCH_TOOL_CALL_ID]: dispatchLink.toolCallId,
              [ATTR_DISPATCH_PARENT_SESSION_ID]: dispatchLink.parentSessionId,
            }
          : {}),
      });
    }
    if (sessionOutput) {
      sessionSpan.setAttributes({ output: sessionOutput, response_text: sessionOutput });
    }
    if (options.status === "error") {
      const message = options.errorText ?? "session error";
      if (options.error) {
        sessionSpan.addEvent(
          GEN_AI_EVENT_EXCEPTION,
          {
            [ATTR_SESSION_ID]: sessionID,
            ...genAiOpNameAttr(OP_NAME_SESSION),
            ...genAiExceptionEventAttrs({
              type: options.error.type,
              message: options.error.message,
            }),
            [EXCEPTION_MESSAGE]: message,
          },
          options.timestamp,
        );
      }
      sessionSpan.setStatus({ code: SpanStatusCode.ERROR, message });
      sessionSpan.setAttribute("error", message);
    } else {
      sessionSpan.setStatus({ code: SpanStatusCode.OK });
    }
    sessionSpan.end(options.timestamp);
    ctx.sessionSpans.delete(sessionID);
    ctx.sessionSpanContexts.delete(sessionID);
  }

  // The child session span carried the completion + dispatch link: the child's
  // child-keyed snapshot is consumed. When no pending dispatch span matched and
  // no link resolved, the snapshot stays bounded for a late tool success.
  if (
    childCompletion &&
    dispatchLink &&
    !childCompletionAttachedToPendingSpan &&
    totals &&
    sessionSpan
  ) {
    ctx.pendingChildCompletions.delete(sessionID);
  }

  if (options.emitIdleLog) {
    ctx.emitLog({
      severityNumber: SeverityNumber.INFO,
      severityText: "INFO",
      timestamp: options.timestamp,
      observedTimestamp: Date.now(),
      body: LOG_SESSION_IDLE,
      attributes: {
        "event.name": LOG_SESSION_IDLE,
        [ATTR_SESSION_ID]: sessionID,
        // Spec #3142 ST-6: the `session.idle` payload carries NO project id, so
        // the log record reuses the value captured once at setup — never a
        // recomputation from this event.
        ...projectIdentityAttrs(ctx.projectIdentity),
        [ATTR_TOTAL_TOKENS]: totals?.tokens ?? 0,
        [ATTR_TOTAL_COST]: totals?.cost ?? 0,
        [ATTR_TOTAL_MESSAGES]: totals?.messages ?? 0,
        ...agentAttrs(agentName, agentType),
      },
    });
  }

  if (options.status === "error") {
    const errorText = options.errorText ?? "session error";
    ctx.emitLog({
      severityNumber: SeverityNumber.ERROR,
      severityText: "ERROR",
      timestamp: options.timestamp,
      observedTimestamp: Date.now(),
      body: LOG_SESSION_ERROR,
      attributes: {
        "event.name": LOG_SESSION_ERROR,
        [ATTR_SESSION_ID]: sessionID,
        error: errorText,
        ...agentAttrs(agentName, agentType),
      },
    });
    ctx.log("error", "otel: session.error", { sessionID, error: errorText });
    return;
  }

  ctx.log("debug", "otel: session closed", {
    sessionID,
    duration_ms: totals ? Math.max(0, options.timestamp - totals.startMs) : undefined,
    total_tokens: totals?.tokens,
    total_cost_usd: totals?.cost,
    total_messages: totals?.messages,
  });
}

/**
 * Closes every still-open child span of a session with ERROR and clears its
 * in-flight state. Port of the V1 `sweepSession` (handlers/session.ts:280-309).
 *
 * A span is `.end()`ed BEFORE its map entry is deleted — deleting first would
 * orphan the span and the BatchSpanProcessor would never export it.
 */
function sweepSession(sessionID: string, ctx: HandlerContext, message?: string): void {
  const statusMessage = message ?? "session ended before completion";

  for (const [id, perm] of ctx.pendingPermissions) {
    if (perm.sessionID === sessionID) ctx.pendingPermissions.delete(id);
  }
  for (const [key, pending] of ctx.pendingToolSpans) {
    if (pending.sessionID === sessionID) {
      pending.span?.setStatus({ code: SpanStatusCode.ERROR, message: statusMessage });
      pending.span?.end();
      ctx.pendingToolSpans.delete(key);
    }
  }
  for (const key of ctx.pendingToolInputs.keys()) {
    if (key.startsWith(messageKeyPrefix(sessionID))) ctx.pendingToolInputs.delete(key);
  }
  ctx.pendingRuns.delete(sessionID);

  const prefix = messageKeyPrefix(sessionID);
  for (const [key, span] of ctx.messageSpans) {
    if (key.startsWith(prefix)) {
      span.setStatus({ code: SpanStatusCode.ERROR, message: statusMessage });
      span.end();
      ctx.messageSpans.delete(key);
    }
  }
  for (const map of [ctx.messageOutputs, ctx.messageThinking, ctx.messageMeta] as const) {
    for (const key of map.keys()) {
      if (key.startsWith(prefix)) map.delete(key);
    }
  }
}

/**
 * Resolves the PARENT session id for a (possibly subagent) session.
 *
 * V2 carries `data.parentID` on `session.created` (types.d.ts:3351) and that is
 * written into `sessionTotals.parentId` at creation, so the in-process value is
 * the primary source here. The V1 pending-dispatch-tool scan (`subagent` /
 * `task`) is retained as the
 * fallback for a payload that omitted the parent (and for a session whose
 * creation event arrived before this process subscribed) with both V1 guards:
 *   1. no totals ⇒ no known creation time ⇒ never guess;
 *   2. a candidate dispatch is accepted only when it started at or before this
 *      session's creation (`pending.startMs <= totals.startMs`).
 * A resolved parent is persisted back into `sessionTotals` so every later read
 * agrees (all other fields carried through).
 */
export function resolveParentSessionId(
  sessionID: string,
  ctx: HandlerContext,
): string | undefined {
  const totals = ctx.sessionTotals.get(sessionID);
  if (totals?.parentId) return totals.parentId;
  if (!totals) return undefined;
  // Spec #3464 R-2: the dispatch tool's result names the child; the link
  // recorded at that success resolves the parent even though the dispatch span
  // itself has already ended. Consulted before the pending-span scan.
  const linkParentId = ctx.dispatchByChildSession.get(sessionID)?.parentSessionId;
  if (linkParentId) {
    setBoundedMap(ctx.sessionTotals, sessionID, {
      startMs: totals.startMs,
      tokens: totals.tokens,
      cost: totals.cost,
      messages: totals.messages,
      agent: totals.agent,
      agentType: "subagent",
      parentId: linkParentId,
      inferenceCalls: totals.inferenceCalls,
      toolCalls: totals.toolCalls,
      inputTokens: totals.inputTokens,
      cacheReadTokens: totals.cacheReadTokens,
      cacheWriteTokens: totals.cacheWriteTokens,
      reasoningTokens: totals.reasoningTokens,
      outputTokens: totals.outputTokens,
      ...(totals.instruction ? { instruction: totals.instruction } : {}),
    });
    const liveSpan = ctx.sessionSpans.get(sessionID);
    if (liveSpan) {
      liveSpan.setAttributes({
        [ATTR_AGENT_TYPE]: "subagent",
        [ATTR_IS_SUBAGENT]: true,
        ...(ctx.suppressParentRouting ? {} : { [ATTR_PARENT_SESSION_ID]: linkParentId }),
      });
    }
    ctx.log("debug", "otel: child parent resolved from dispatch link", {
      sessionID,
      parentID: linkParentId,
    });
    return linkParentId;
  }
  for (const [, pending] of [...ctx.pendingToolSpans].reverse()) {
    if (
      isSubagentDispatchTool(pending.tool) &&
      pending.sessionID !== sessionID &&
      pending.startMs <= totals.startMs
    ) {
      setBoundedMap(ctx.sessionTotals, sessionID, {
        startMs: totals.startMs,
        tokens: totals.tokens,
        cost: totals.cost,
        messages: totals.messages,
        agent: totals.agent,
        // A session whose parent resolves only here IS a subagent: promote the
        // role so the classifier's subagent detection (is_subagent/agent.type)
        // and the self-carried parent attribute agree (R-1.4).
        agentType: "subagent",
        parentId: pending.sessionID,
        inferenceCalls: totals.inferenceCalls,
        toolCalls: totals.toolCalls,
        inputTokens: totals.inputTokens,
        cacheReadTokens: totals.cacheReadTokens,
        cacheWriteTokens: totals.cacheWriteTokens,
        reasoningTokens: totals.reasoningTokens,
        outputTokens: totals.outputTokens,
        ...(totals.instruction ? { instruction: totals.instruction } : {}),
      });
      const liveSpan = ctx.sessionSpans.get(sessionID);
      if (liveSpan) {
        liveSpan.setAttributes({
          [ATTR_AGENT_TYPE]: "subagent",
          [ATTR_IS_SUBAGENT]: true,
          ...(ctx.suppressParentRouting ? {} : { [ATTR_PARENT_SESSION_ID]: pending.sessionID }),
        });
      }
      ctx.log("debug", "otel: child parent resolved from pending task span", {
        sessionID,
        parentID: pending.sessionID,
      });
      return pending.sessionID;
    }
  }
  return undefined;
}

/**
 * Records a child session's completion snapshot keyed by the CHILD session id
 * (Spec #2745 R-2, re-keyed #3464 R-2) so the completion can be carried by the
 * child's own closing `fredo.session` span (async `subagent`) or attached to
 * the parent's still-pending dispatch-tool span (`fredo.tool.subagent` /
 * `fredo.tool.task`, sync legacy `task` / race). Returns undefined for a primary
 * session or when no parent resolves — the parent's task span then exports
 * unchanged (degrades silently, never crashes).
 */
export function recordChildCompletion(
  sessionID: string,
  ctx: HandlerContext,
): PendingChildCompletion | undefined {
  const totals = ctx.sessionTotals.get(sessionID);
  if (!totals) return undefined;
  const link = ctx.dispatchByChildSession.get(sessionID);
  const parentId = totals.parentId ?? link?.parentSessionId;
  if (!parentId) {
    if ([...ctx.pendingToolSpans.values()].some((p) => isSubagentDispatchTool(p.tool))) {
      ctx.log("debug", "otel: child completion not recorded — no parent resolved", {
        sessionID,
        pendingDispatchSpans: [...ctx.pendingToolSpans.values()].filter((p) =>
          isSubagentDispatchTool(p.tool),
        ).length,
      });
    }
    return undefined;
  }
  // The dispatch link resolved a parent the session's totals lacked: promote the
  // role and stamp the self-carried routing attribute like the pending-scan
  // branch (seam-guarded — only `session.parent_id` routing is suppressed).
  if (!totals.parentId && link) {
    setBoundedMap(ctx.sessionTotals, sessionID, {
      startMs: totals.startMs,
      tokens: totals.tokens,
      cost: totals.cost,
      messages: totals.messages,
      agent: totals.agent,
      agentType: "subagent",
      parentId: link.parentSessionId,
      inferenceCalls: totals.inferenceCalls,
      toolCalls: totals.toolCalls,
      inputTokens: totals.inputTokens,
      cacheReadTokens: totals.cacheReadTokens,
      cacheWriteTokens: totals.cacheWriteTokens,
      reasoningTokens: totals.reasoningTokens,
      outputTokens: totals.outputTokens,
      ...(totals.instruction ? { instruction: totals.instruction } : {}),
    });
    const liveSpan = ctx.sessionSpans.get(sessionID);
    if (liveSpan) {
      liveSpan.setAttributes({
        [ATTR_AGENT_TYPE]: "subagent",
        [ATTR_IS_SUBAGENT]: true,
        ...(ctx.suppressParentRouting ? {} : { [ATTR_PARENT_SESSION_ID]: link.parentSessionId }),
      });
    }
    ctx.log("debug", "otel: child parent resolved from dispatch link", {
      sessionID,
      parentID: link.parentSessionId,
    });
  }
  const { agentName } = getSessionAgentMeta(sessionID, ctx);
  const snapshot: PendingChildCompletion = {
    childSessionId: sessionID,
    agent: agentName,
    tokens: totals.tokens,
    cost: totals.cost,
    messages: totals.messages,
    output: collectSessionOutput(sessionID, ctx),
    inputTokens: totals.inputTokens,
    cacheReadTokens: totals.cacheReadTokens,
    reasoningTokens: totals.reasoningTokens,
    outputTokens: totals.outputTokens,
  };
  setBoundedMap(ctx.pendingChildCompletions, sessionID, snapshot, MAX_CHILD_COMPLETIONS);
  return snapshot;
}

/**
 * Attach-at-close point: when a child completes while its dispatch-tool span
 * (`fredo.tool.subagent` / `fredo.tool.task`) is still pending in the parent,
 * attach the child-completion attributes onto that SPECIFIC span right away
 * (idempotent with the tool handler's own attach). Matching is by the recorded
 * dispatch link's `toolCallId`; without a link (sync legacy `task` / race) only
 * a SINGLE pending dispatch span in the parent is accepted — never all of them.
 * Returns true iff a span was found and stamped.
 */
function attachChildCompletionToPendingTaskSpan(
  parentSessionId: string,
  snapshot: PendingChildCompletion,
  ctx: HandlerContext,
  toolCallId?: string,
): boolean {
  const dispatchSpans = [...ctx.pendingToolSpans.values()].filter(
    (pending) =>
      isSubagentDispatchTool(pending.tool) &&
      pending.sessionID === parentSessionId &&
      pending.span,
  );
  let matched: (typeof dispatchSpans)[number] | undefined;
  if (toolCallId !== undefined) {
    matched = dispatchSpans.find((pending) => pending.toolCallId === toolCallId);
  } else if (dispatchSpans.length === 1) {
    matched = dispatchSpans[0];
  }
  if (!matched?.span) return false;
  matched.span.setAttributes(childCompletionAttrs(snapshot));
  return true;
}

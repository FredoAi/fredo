/**
 * Spec #2892 ST-3 — THE ONE pure dispatch contract for a launcher/companion send.
 *
 * Why this module exists (REQ-5/REQ-6/REQ-7): the launcher bar and the companion
 * entity must agree on what a send MEANS while a reply generation is in flight
 * (queue it, or interrupt), on what the FIFO queue guarantees (ordered,
 * exactly-once), and on the waiting copy/testid the bar renders. Encoding that as
 * a pure module lets the queue + resolver be unit-pinned without a React harness,
 * and gives both sides ONE acceptance vocabulary (`CompanionSendResult`).
 *
 * Pure by construction: no React, no DOM, no Tauri, no timers, no side effects —
 * mirroring the `launcherEnterAction.ts` discipline.
 *
 * `CompanionSendDisposition` is OWNED by `CompanionContext` (ST-1); the import is
 * type-only and erased at runtime, so this module stays free of React imports and
 * remains unit-testable in isolation.
 *
 * #3120 ST-3 — the companion grounding seam also lives here: `CompanionAskOptions`
 * carries the app's current grounding into a turn, and
 * `buildCompanionTurnMessages` is the ONE pure place that decides whether exactly
 * one grounding `system` message is prepended. #3151 ST-2 re-homed the cap + the
 * payload type to `shared/companion/grounding.ts` (the navigation engine is being
 * deleted): `COMPANION_CAPABILITY_LIMITS` is a frozen value import from that
 * engine-free module and `CompanionGrounding`/`LlmMessage` are type-only imports,
 * so the module stays pure.
 */
import type { CompanionSendDisposition } from '../../contexts/CompanionContext';
import { COMPANION_CAPABILITY_LIMITS } from '../../companion/grounding';
import type { CompanionGrounding } from '../../companion/grounding';
// Spec #3244 ST-4 — the injected pair's structured leg and its byte bound. The
// value imports are from the PURE projector/snapshot modules (no registry, no
// IPC), so this file stays free of runtime side effects; `AppDescription` is a
// TYPE-only import and is erased at runtime.
import {
  SCREEN_OUTLINE_MAX_BYTES,
  fitOutlineToBytes,
  serializeOutline,
  utf8ByteLength,
} from '../../app-intelligibility/screenOutline';
import type { ScreenOutline } from '../../app-intelligibility/screenOutline';
// Spec #3290 ST-1 — the structured leg (discriminated union) and the pair that
// carries it beside the unchanged screenshot member.
import {
  SCREEN_SNAPSHOT_MAX_BYTES,
  fitStructuredLegToBytes,
  serializeStructuredLeg,
} from '../../app-intelligibility/screenSnapshot';
import type {
  ScreenSnapshotPair,
  StructuredLeg,
} from '../../app-intelligibility/screenSnapshot';
import type { ScreenRegion } from '../../app-intelligibility/regionSelection';
import type { AppDescription } from '../../app-intelligibility/description';
import type { LlmMessage } from '../../../app/adapters/HostAdapter';
// Spec #3466 ST-1 — the bound app's declared action catalogue as ONE additional
// system message. The builder is PURE (no React/DOM/IPC), so this module stays
// pure; `OrderCatalogue` is a TYPE-only import and the order registry is NEVER
// read from here — the catalogue object arrives as an ask option.
import { buildOrderCatalogueContext } from '../../order/orderCatalogue';
import type { OrderCatalogue } from '../../order/orderCatalogue';
// Spec #3508 ST-2 — the app-mode turn data arrives as an ask option and renders
// as ONE additional `system` message AFTER the persona. The import is TYPE-only
// (`AppModeTurnData`) and NOTHING is imported from `appMode.ts` as a value: this
// module stays pure and NEVER reads the app-mode registry — the resolved turn
// data arrives as an option, exactly like the catalogue object above.
import type { AppModeTurnData } from '../../app-agent/appMode';

/** What actually happened to a send. `rejected` is the ONLY non-accepting outcome. */
export type CompanionSendOutcome = 'dispatched' | 'queued' | 'rejected';

export interface CompanionSendResult {
  outcome: CompanionSendOutcome;
  /** 1-based FIFO position at enqueue time; present iff `outcome === 'queued'`. */
  queuePosition?: number;
  /** `crypto.randomUUID()` exactly-once witness; present iff `outcome === 'queued'`. */
  queueId?: string;
}

/**
 * #3120 ST-3 — the optional grounding payload of a companion ask. The composer
 * hands the target app's current grounding so a plain query is grounded without
 * a transcript or any new prompt architecture. It is TURN-SCOPED: never persisted,
 * never stored as history, and only carried across a FIFO wait.
 *
 * Spec #3244 ST-4 — two ADDITIVE turn inputs join it:
 *   - `screen` — the per-turn injected pair (the screenshot leg rides as the
 *     turn's single image attachment; the outline leg becomes ONE additional
 *     `system` message bounded by `SCREEN_OUTLINE_MAX_BYTES`); and
 *   - `description` — the target app's resolved `AppDescription` (R-2b: the turn
 *     carries the description AND the pair). It is folded into the SAME one
 *     screen-context message, so supplying a pair adds EXACTLY ONE system message.
 *
 * With NEITHER supplied (and no `context`), the built message list is the
 * byte-identical legacy `[persona, user]` pair.
 */
export interface CompanionAskOptions {
  readonly context?: CompanionGrounding;
  readonly screen?: ScreenSnapshotPair;
  readonly description?: AppDescription;
  /**
   * Spec #3293 ST-3 round 3 (P-5) — the hosting identity the turn is BOUND to,
   * when it grounds on a whole binding. ABSENT for an unbound / mention / geometry
   * turn, so its injection facts land `boundHostingId: ''` unchanged. Carried
   * across a FIFO wait like `screen`/`description` so a queued bound turn still
   * names its hosting when it drains.
   */
  readonly bindingHostingId?: string;
  /**
   * Spec #3466 ST-1 — the bound app's declared action catalogue, when the turn
   * is bound to one. ABSENT KEY when not supplied (G-413), so a turn without a
   * catalogue builds the byte-identical legacy message list.
   */
  readonly catalogue?: OrderCatalogue;
  /**
   * Spec #3508 ST-2 — the bound application's resolved app-mode data (its
   * control prompt and fresh bounded context), when the turn is addressed
   * through a whole binding. ABSENT KEY when not supplied (G-413), so a turn
   * without app mode builds the byte-identical legacy message list.
   */
  readonly appMode?: AppModeTurnData;
}

export interface QueuedCompanionSend {
  readonly id: string;
  readonly text: string;
  /**
   * #3120 ST-3 — the queued turn's grounding. ABSENT KEY when the send carried no
   * context (never an explicit `undefined`), so the drained turn builds the
   * byte-identical legacy message pair.
   */
  readonly context?: CompanionGrounding;
  /**
   * Spec #3246 (R-1.6) — the queued turn's injected pair, so a REGION turn queued
   * behind an in-flight generation is still region-scoped when it drains. ABSENT
   * KEY when the send carried no pair (G-413): the drained turn then builds the
   * byte-identical legacy message pair.
   */
  readonly screen?: ScreenSnapshotPair;
  /**
   * Spec #3246 (R-1.6) — the queued turn's resolved description (the screen
   * message's header). ABSENT KEY when the send carried none.
   */
  readonly description?: AppDescription;
  /**
   * Spec #3293 ST-3 round 3 (P-5) — the queued turn's bound hosting identity.
   * ABSENT KEY when the send carried none (an unbound/mention/geometry turn).
   */
  readonly bindingHostingId?: string;
  /**
   * Spec #3466 ST-1 — the queued turn's bound-app catalogue, so a bound send
   * queued behind an in-flight generation still carries its declared actions
   * when it drains. ABSENT KEY when the send carried none (G-413).
   */
  readonly catalogue?: OrderCatalogue;
  /**
   * Spec #3508 ST-2 — the queued turn's app-mode data, so a bound send queued
   * behind an in-flight generation still carries its control prompt and context
   * when it drains. ABSENT KEY when the send carried none (G-413).
   */
  readonly appMode?: AppModeTurnData;
}

export interface CompanionSendQueue {
  /** Append to the tail; ALWAYS accepts (never returns `rejected`). */
  enqueue(text: string, options?: CompanionAskOptions): CompanionSendResult;
  /** Synchronous remove-and-return of the oldest item; `undefined` when empty. */
  dequeue(): QueuedCompanionSend | undefined;
  size(): number;
  /** Unmount path only; returns the dropped items in FIFO order (caller decides). */
  drainAll(): QueuedCompanionSend[];
}

/** The exact waiting copy, count 1 (UI/UX §5 / QA-bound; em dash + ellipsis). */
export const QUEUED_WAITING_COPY = 'Queued — waiting for Fredo…';

/** The bound testid for the bar's waiting indicator (REQ-12). */
export const QUEUED_WAITING_TESTID = 'launcher-command-queued';

/**
 * The FIFO queue behind `CompanionSendQueue`. `enqueue` mints a fresh
 * `crypto.randomUUID()` id (the exactly-once witness) and reports the 1-based
 * position; `dequeue` removes synchronously so the caller dispatches the exact
 * item it removed and never the same item twice.
 */
export function createCompanionSendQueue(): CompanionSendQueue {
  const items: QueuedCompanionSend[] = [];

  return {
    enqueue(text: string, options?: CompanionAskOptions): CompanionSendResult {
      const id = crypto.randomUUID();
      const context = options?.context;
      const screen = options?.screen;
      const description = options?.description;
      const bindingHostingId = options?.bindingHostingId;
      const catalogue = options?.catalogue;
      const appMode = options?.appMode;
      // #3120 ST-3 — carry the grounding context across the wait. Spec #3246
      // (R-1.6) — carry the PAIR and its description too: a region turn queued
      // behind an in-flight generation must still be region-scoped when it drains
      // (the subject lives on the pair, so dropping it would silently downgrade
      // the drained turn to whole-app). Every optional key is OMITTED (never an
      // explicit `undefined`) when the send did not carry it, so a legacy send
      // drains to the byte-identical legacy message pair.
      items.push({
        id,
        text,
        ...(context !== undefined ? { context } : {}),
        ...(screen !== undefined ? { screen } : {}),
        ...(description !== undefined ? { description } : {}),
        // Spec #3293 ST-3 round 3 (P-5) — a queued BOUND turn keeps the hosting
        // it was bound to, so its drained injection facts still name it.
        ...(bindingHostingId !== undefined ? { bindingHostingId } : {}),
        // Spec #3466 ST-1 — a queued BOUND turn keeps its catalogue so the
        // drained turn emits the same catalogue message as an unqueued turn.
        ...(catalogue !== undefined ? { catalogue } : {}),
        // Spec #3508 ST-2 — a queued BOUND turn keeps its app-mode data so the
        // drained turn emits the same app-mode message as an unqueued turn.
        ...(appMode !== undefined ? { appMode } : {}),
      });
      return { outcome: 'queued', queuePosition: items.length, queueId: id };
    },
    dequeue(): QueuedCompanionSend | undefined {
      return items.shift();
    },
    size(): number {
      return items.length;
    },
    drainAll(): QueuedCompanionSend[] {
      return items.splice(0, items.length);
    },
  };
}

/**
 * The pure decision (REQ-5/REQ-6): what does a send mean right now?
 *
 *   not generating            → `dispatch` (start immediately; the mode is irrelevant)
 *   generating + `queue`      → `queue`     (accept; dispatch when the reply settles)
 *   generating + `interrupt`  → `interrupt` (supersede the in-flight reply)
 */
export function resolveSendOutcome(
  mode: CompanionSendDisposition,
  isGenerating: boolean,
): 'dispatch' | 'queue' | 'interrupt' {
  if (!isGenerating) return 'dispatch';
  return mode === 'interrupt' ? 'interrupt' : 'queue';
}

/**
 * #3120 ST-3 — the ONE grounding decision (R-2.2): the `system` message content
 * for an ask, or `null` when there is nothing to inject.
 *
 *   no `context` supplied            → `null` (legacy message array, untouched)
 *   `JSON.stringify(context)` fits    → the exact JSON string
 *   larger than `maxContextBytes`     → `null` (never send an over-cap or a
 *                                       truncated — therefore unparseable — payload)
 *
 * The app's grounding projection is expected to stay small; this is the seam's
 * defensive guarantee that the message actually handed to the model is bounded too.
 */
export function companionGroundingContent(options?: CompanionAskOptions): string | null {
  const context = options?.context;
  if (context === undefined) return null;
  const json = JSON.stringify(context);
  if (utf8ByteLength(json) > COMPANION_CAPABILITY_LIMITS.maxContextBytes) return null;
  return json;
}

/**
 * Spec #3244 ST-4 — the human-readable header for the screen-context message:
 * the app's identity and declared description (R-2b), when known. Always ends
 * with a newline when non-empty, so the lines below it are separate.
 */
function screenContextHeader(description: AppDescription | undefined): string {
  if (description === undefined) return '';
  return `APP: ${description.name} (${description.appId})\nDESCRIPTION: ${description.description}\n`;
}

/** The label that separates the message's region line / header from the outline. */
const SCREEN_CONTEXT_OUTLINE_LABEL = 'OUTLINE: ';

/** The label that separates the message's region line / header from the snapshot. */
const SCREEN_CONTEXT_SNAPSHOT_LABEL = 'SNAPSHOT: ';

/**
 * The leg's label in the screen-context message — one derivation, so the fitter's
 * budget subtraction and the composed string can never disagree.
 */
function screenContextLegLabel(leg: StructuredLeg): string {
  return leg.leg === 'snapshot' ? SCREEN_CONTEXT_SNAPSHOT_LABEL : SCREEN_CONTEXT_OUTLINE_LABEL;
}

/**
 * Spec #3246 (R-1.1) — the ONE line that names the region a turn is scoped to:
 * its rectangle in CSS px, viewport-relative (the space the user drew in), and
 * the sentence that says what it MEANS. Rendered only for a region-scoped turn,
 * so a whole-app turn's message stays byte-identical (R-1.2).
 *
 * The values are rounded for the model's benefit (the same integers the badges
 * paint); the PHYSICAL receipt rect is converted from the UNROUNDED selection at
 * the capture seam (UI/UX §11: CSS px and physical px are never equated).
 */
export function screenRegionContextLine(region: ScreenRegion): string {
  const x = Math.round(region.x);
  const y = Math.round(region.y);
  const width = Math.round(region.width);
  const height = Math.round(region.height);
  return `REGION: ${x},${y},${width},${height} (CSS px, viewport-relative; the subject of this order)\n`;
}

/**
 * Spec #3244 ST-4 — fit the outline so the WHOLE screen-context message (header
 * + the optional region line + outline JSON) stays within
 * `SCREEN_OUTLINE_MAX_BYTES`. Exported so the caller measures the SAME outline it
 * hands the turn: the injection facts (the live receipt) must describe the bytes
 * that actually crossed.
 *
 * Spec #3246 — the REGION line is charged against the budget BEFORE the outline
 * is fitted (R-1.1 budget ordering): a truncated screen keeps the line that names
 * its subject. The region line is ABSENT for a whole-app turn, which is what keeps
 * a region-free turn's fit deterministic.
 *
 * Spec #3290 — this is the OUTLINE arm's fitter. The paired
 * {@link fitScreenContextStructuredLeg} is the ONE entry the composition uses; it
 * delegates here for the projection arm so a region turn's fit is unchanged.
 */
export function fitScreenContextOutline(
  outline: ScreenOutline,
  description?: AppDescription,
  region?: ScreenRegion,
): ScreenOutline {
  const header = screenContextHeader(description);
  const regionLine = region === undefined ? '' : screenRegionContextLine(region);
  const budget =
    SCREEN_OUTLINE_MAX_BYTES - utf8ByteLength(header) - utf8ByteLength(regionLine);
  return fitOutlineToBytes(outline, Math.max(0, budget));
}

/**
 * Spec #3290 ST-1 — fit EITHER structured leg to what remains of the turn's
 * message budget after the header, the region line and the leg's own label, and
 * return the same arm.
 *
 * The subtraction order is the shipped one (header → region line → label), so the
 * region line is still charged BEFORE the leg and a region turn's projection is
 * fitted byte-identically to the pre-#3290 tree (R-1.1 preservation). The two arms
 * read their OWN budget constant — `SCREEN_SNAPSHOT_MAX_BYTES` for the snapshot,
 * `SCREEN_OUTLINE_MAX_BYTES` for the projection — so a future divergence of the
 * two bounds is one edit in one place and never a silent re-budget of the other
 * leg.
 */
export function fitScreenContextStructuredLeg(
  leg: StructuredLeg,
  description?: AppDescription,
  region?: ScreenRegion,
): StructuredLeg {
  const header = screenContextHeader(description);
  const regionLine = region === undefined ? '' : screenRegionContextLine(region);
  const budgetConstant =
    leg.leg === 'snapshot' ? SCREEN_SNAPSHOT_MAX_BYTES : SCREEN_OUTLINE_MAX_BYTES;
  const budget =
    budgetConstant -
    utf8ByteLength(header) -
    utf8ByteLength(regionLine) -
    utf8ByteLength(screenContextLegLabel(leg));
  return fitStructuredLegToBytes(leg, Math.max(0, budget));
}

/**
 * Spec #3244 ST-4 — the ONE screen-context decision: the content for the single
 * additional `system` message carrying the target app's description and its
 * bounded structured leg, or `null` when no pair was supplied.
 *
 * `null` (no `screen`) is the legacy case: the message list is untouched. The
 * message is bounded by the leg's own budget constant OVERALL — the leg is trimmed
 * (and its `truncated` set) until it fits, never sent over-cap.
 *
 * Spec #3246 — a region-scoped pair adds exactly ONE `REGION:` line between the
 * header and the leg, and the fitter charges it first.
 *
 * Spec #3290 — the label names the leg (`SNAPSHOT:` / `OUTLINE:`), so the model can
 * tell which reading it holds; the label's bytes are deducted by the fitter as
 * well.
 */
export function companionScreenContextContent(options?: CompanionAskOptions): string | null {
  const screen = options?.screen;
  if (screen === undefined) return null;
  const header = screenContextHeader(options?.description);
  const region = screen.region;
  const regionLine = region === undefined ? '' : screenRegionContextLine(region);
  const fitted = fitScreenContextStructuredLeg(screen.structured, options?.description, region);
  return `${header}${regionLine}${screenContextLegLabel(fitted)}${serializeStructuredLeg(fitted)}`;
}

/**
 * Spec #3466 ST-1 — the ONE catalogue decision: the content for the single
 * additional `system` message carrying the bound app's declared action
 * catalogue, or `null` when no catalogue was supplied.
 *
 * `null` (no `catalogue`) is the legacy case: the message list is untouched.
 * The catalogue object arrives as an option — this module never reads the order
 * registry as a value.
 */
export function companionCatalogueContent(options?: CompanionAskOptions): string | null {
  const catalogue = options?.catalogue;
  if (catalogue === undefined) return null;
  return buildOrderCatalogueContext(catalogue);
}

/**
 * Spec #3508 ST-2 — the rendered app-mode message's header token; the header
 * line is `APP MODE (<appName> / <appId>):`.
 */
export const APP_MODE_HEADER = 'APP MODE';

/** Spec #3508 ST-2 — the line label introducing the app's control prompt. */
export const APP_MODE_PROMPT_LABEL = 'PROMPT:';

/** Spec #3508 ST-2 — the line label introducing the app's serialized live context. */
export const APP_MODE_CONTEXT_LABEL = 'CONTEXT:';

/** Spec #3508 ST-2 — the explicit over-cap marker, rendered INSTEAD of any context text. */
export const APP_MODE_CONTEXT_OMITTED_MARKER = 'CONTEXT OMITTED: over cap';

/**
 * The rendered app-mode message's bound, in UTF-8 bytes. Mirrors
 * `APP_MODE_MAX_BYTES` in `shared/app-agent/appMode.ts` — repeated here as a
 * literal because this module imports NOTHING from that module as a value (it
 * stays pure and never reads the app-mode registry). The ST-2 pin asserts the
 * two constants agree and that the rendered message measures at or under it.
 */
const APP_MODE_MESSAGE_MAX_BYTES = 16384;

/** The app-mode header line: `APP MODE (<appName> / <appId>):`. */
function appModeHeaderLine(appMode: AppModeTurnData): string {
  return `${APP_MODE_HEADER} (${appMode.appName} / ${appMode.appId}):`;
}

/**
 * Spec #3508 ST-2 — the ONE app-mode decision: the content for the single
 * additional `system` message carrying the bound app's control prompt and its
 * fresh bounded context, or `null` when no app-mode data was supplied.
 *
 * `null` (no `appMode`) is the legacy case: the message list is untouched.
 * Deterministic, `\n`-joined, bounded by `APP_MODE_MAX_BYTES` UTF-8 bytes:
 *
 *   APP MODE (<appName> / <appId>):
 *   PROMPT:
 *   <prompt>
 *   CONTEXT:
 *   <context>                     (when `context !== null`)
 *
 * When `context` is null and `contextOmitted` is false, the `CONTEXT:` block is
 * omitted entirely (prompt-only). When `contextOmitted` is true, the last line
 * is exactly `CONTEXT OMITTED: over cap` — never truncated context text. A
 * message whose context would push it over the bound degrades to that same
 * marker form.
 *
 * The prompt and context are DATA: this template adds no `RULE:` line, no
 * declared action id and no risk token of its own — the catalogue message
 * remains the sole declared-action list and its `RULE:` line the sole action
 * rule.
 */
export function companionAppModeContent(options?: CompanionAskOptions): string | null {
  const appMode = options?.appMode;
  if (appMode === undefined) return null;
  const head = [appModeHeaderLine(appMode), APP_MODE_PROMPT_LABEL, appMode.prompt];
  if (appMode.context !== null) {
    const withContext = [...head, APP_MODE_CONTEXT_LABEL, appMode.context].join('\n');
    if (utf8ByteLength(withContext) <= APP_MODE_MESSAGE_MAX_BYTES) return withContext;
    return [...head, APP_MODE_CONTEXT_OMITTED_MARKER].join('\n');
  }
  if (appMode.contextOmitted) {
    return [...head, APP_MODE_CONTEXT_OMITTED_MARKER].join('\n');
  }
  return head.join('\n');
}

/**
 * #3120 ST-3 — build the ONE fresh turn a companion ask sends. When a bounded
 * `context` is present, exactly ONE grounding `system` message carrying
 * `JSON.stringify(context)` is PREPENDED before the existing `FREDO_CHAT_PERSONA`
 * system message and the user turn. Nothing else is added: no transcript, no
 * history, no assistant turns. Without a context the result is byte-identical to
 * the shipped `[persona, user]` pair.
 *
 * Spec #3244 ST-4 — when a `screen` pair is supplied, exactly ONE ADDITIONAL
 * `system` message (the app description + the bounded screen outline) is inserted
 * after the grounding message and before the persona. The SCREENSHOT leg is NOT a
 * message: it rides as the turn's single image attachment
 * (`LlmChatWithStatusOptions.imageBase64`). With no `screen` supplied, nothing is
 * added — a supplied pair adds exactly ONE message.
 *
 * Spec #3466 ST-1 — when a `catalogue` is supplied, exactly ONE ADDITIONAL
 * `system` message (the bound app's declared action catalogue) sits after the
 * screen-context message and before the persona.
 *
 * Spec #3508 ST-2 — when `appMode` data is supplied, exactly ONE ADDITIONAL
 * `system` message (the bound app's control prompt and fresh bounded context)
 * sits AFTER the persona and BEFORE the user message. The full order is
 * `[grounding?, screen-context?, catalogue?, persona, app-mode?, user]`; an
 * absent `appMode` adds nothing, keeping the legacy list byte-identical.
 *
 * `text` is `''` for an audio turn — the captured clip (attached by the backend
 * renderer) remains the turn's input; the seam never fabricates a transcript.
 */
export function buildCompanionTurnMessages(
  text: string,
  persona: string,
  options?: CompanionAskOptions,
): LlmMessage[] {
  const messages: LlmMessage[] = [];
  const grounding = companionGroundingContent(options);
  if (grounding !== null) messages.push({ role: 'system', content: grounding });
  const screen = companionScreenContextContent(options);
  if (screen !== null) messages.push({ role: 'system', content: screen });
  // Spec #3466 ST-1 — the catalogue system message sits AFTER the screen
  // context and BEFORE the persona: [grounding?, screen?, catalogue?, persona, user].
  // Absent catalogue adds nothing, keeping the legacy list byte-identical.
  const catalogue = companionCatalogueContent(options);
  if (catalogue !== null) messages.push({ role: 'system', content: catalogue });
  messages.push({ role: 'system', content: persona });
  // Spec #3508 ST-2 — the app-mode system message sits AFTER the persona and
  // BEFORE the user turn: [grounding?, screen?, catalogue?, persona, app-mode?, user].
  // Absent app mode adds nothing, keeping the legacy list byte-identical; the
  // global persona message stays byte-identical and in place (app mode is added
  // alongside it, never replacing it).
  const appMode = companionAppModeContent(options);
  if (appMode !== null) messages.push({ role: 'system', content: appMode });
  messages.push({ role: 'user', content: text });
  return messages;
}

/**
 * The bar's waiting copy (REQ-5, UI/UX §5): count 1 → the base sentence;
 * count ≥ 2 → the counted form. `count <= 0` is defensive only — the bar never
 * renders the indicator below 1 — and falls back to the base sentence.
 */
export function queuedWaitingCopy(count: number): string {
  if (count >= 2) return `${count} queued — waiting for Fredo…`;
  return QUEUED_WAITING_COPY;
}

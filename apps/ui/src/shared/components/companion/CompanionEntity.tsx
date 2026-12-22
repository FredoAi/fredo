import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Portal } from '@chakra-ui/react';
import { useCompanion } from '../../contexts/CompanionContext';
import type { CompanionPosition, CompanionState } from '../../contexts/CompanionContext';
import { SpeechBubble } from './SpeechBubble';
import { completeAvatarRect, overlayAvatarSeat, REPLY_BASE_H, REPLY_BASE_W } from './replySurfaceLayout';
import type { ReplyAvatarRect, ReplySurfaceBounds } from './replySurfaceLayout';
import { TicTacToe } from './features/tictactoe';
import {
  AVATAR_SEAT,
  AVATAR_SM,
  FredoAvatar,
  TELEPORT_IN_MS,
  TELEPORT_OUT_MS,
  avatarSeatForSurface,
  resolveCompanionAvatarState,
  useAvatarParallax,
} from '../fredo-avatar';
import type { FredoAvatarState } from '../fredo-avatar';
import type { FredoAvatarRenderReport } from '../fredo-avatar/FredoAvatar';
import type { AvatarAnimationSource } from '../fredo-avatar/avatarAnimationSource';
import { isDoomVisualEngaged, subscribeDoomVisual } from '../../doom-mode';
import { useFredoRestingCadence } from '../../hooks/useFredoRestingCadence';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { readQaDoomEngagedOverride } from '../fredo-avatar/qaAvatarFlowLever';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import './companion.css';
import { adapterBridge } from '../../utils/adapterBridge';
import type { LlmChatWithStatusOptions, LlmMessage, LlmSkillCall } from '../../../app/adapters/HostAdapter';
import { resolveReplyStatus } from './fredoReplyStatus';
import { registerAppOpenReplyPusher } from './skillBridge';
import type { AppOpenReply } from './appOpenReply';
import { appNoDescriptionReply } from './appOpenReply';
import { companionReplyErrorCopy } from './companionReadiness';
import {
  REPLY_PROTECTION_ANNOUNCEMENT,
  shouldAnnounceProtection,
  useReplyProtection,
} from './replyProtection';
import { buildCompanionTurnMessages, createCompanionSendQueue, resolveSendOutcome } from './companionDispatch';
import type { CompanionAskOptions, CompanionSendQueue, CompanionSendResult } from './companionDispatch';
import { CompanionComposer } from './CompanionComposer';
import { REPLY_SURFACE_TESTID } from './SpeechBubble';
import type { ReplyRect } from './replySurfaceLayout';
import {
  consumeCompanionComposerRequest,
  peekCompanionComposerRequest,
  subscribeCompanionComposerOpen,
} from '../../companion/composerBridge';
import type { CompanionComposerOpenRequest } from '../../companion/composerBridge';
import { agentBridgeFor } from '../../app-agent/agentBridge';
import { readInstalledAppMode } from '../../app-agent';
import {
  resolveCompanionTargetApp,
  resolveNamedAppMention,
} from '../../companion/composerTarget';
import type {
  CompanionTargetFrame,
  CompanionTurnTarget,
  FredoAppRef,
} from '../../companion/composerTarget';
import { readCompanionAppRefs } from '../../installed-apps/companionTargetRefs';
import { getWindowSnapshot } from '../../window-system/windowStore';
import {
  isCompanionOverlayWindow,
  isInstalledAppHostWindow,
  isTeleportDestinationLabel,
  readHostingWebviewId,
} from '../../window-system/windowIdentity';
import { readCompanionGrounding } from '../../companion/grounding';
import { buildTurnScreenContext, findInWindowAppRoot } from '../../app-intelligibility/screenContext';
import { buildBoundTurnScreenContext } from '../../app-intelligibility/screenContext';
import { resolveComposerAddressee } from './CompanionComposer';
import { buildCompanionInjectionFacts } from '../../app-intelligibility/injection';
import type { CompanionInjectionFacts } from '../../app-intelligibility/injection';
import {
  classifyRegionCapture,
  MIN_REGION_SIDE_PX,
} from '../../app-intelligibility/regionSelection';
import type { ScreenRegion } from '../../app-intelligibility/regionSelection';
import {
  regionCancelAnnouncement,
  regionClearedAnnouncement,
  regionCommittedAnnouncement,
  regionPointingEntryAnnouncement,
  regionTooSmallReply,
  regionUnavailableReply,
  regionUnsupportedReply,
} from '../../app-intelligibility/regionCopy';
import {
  boundInstanceGoneReply,
  boundTargetPartialReply,
  companionGroundedDivergenceReply,
  screenReadFaultReply,
  teleportRefusalReply,
} from '../../app-intelligibility/boundTargetCopy';
import type { TeleportOutcome } from '../../companion/companionBindingStore';
import { readCompanionBinding } from '../../companion/companionBindingStore';
import {
  clearPendingRegion,
  commitPendingRegion,
  readPendingRegion,
  subscribePendingRegion,
} from '../../app-intelligibility/regionStore';
import { RegionSelectionSurface } from '../../app-intelligibility/RegionSelectionSurface';
import { locateAppDescriptionSource } from '../../app-intelligibility/description';
import {
  COMPANION_SPEECH_SEQ_ATTR,
  COMPANION_SPOKEN_ATTR,
  cancelCompanionSpeech,
  readCompanionSpeechReceipt,
  registerCompanionSpeechSink,
  subscribeCompanionSpeech,
} from '../../companion/companionSpeech';
import { createCompanionSpeechSink } from '../../companion/companionSpeechSink';
import {
  clearPlacement,
  placeFredo,
  readPlacement,
  rescopePlacement,
} from '../../placement/placementStore';
import { isPerformanceGateActive } from '../../doom-mode/performanceGate';
import { subscribeOrderFlight, readOrderFlight as readOrderFlightRecord, subscribeOrderConfirmationRequest } from '../../order/orderFlight';
import type { OrderFlight, OrderFlightState } from '../../order/orderFlight';
import {
  canUndoOrder,
  cancelOrderExecution,
  confirmOrderExecution,
  readOrderFlightState,
  undoOrderExecution,
} from '../../order/useOrderSkillDispatch';
import type { OrderInvocation } from '../../order/orderActions';
import { peekOrderUndoLabel } from '../../order/orderUndo';
import { OrderConfirmation } from './OrderConfirmation';
import {
  ORDER_TICKER_SEAT_ANCHOR_TESTID,
  ORDER_TICKER_SEAT_WIDTH,
  ORDER_TICKER_SEAT_Z,
  OrderTicker,
  seatTickerRect,
} from './OrderTicker';

// #2883 ST-6 — the plan-declared ADDITIVE `SpeechBubble` props (`## API Contracts
// & Data Models`). Typed here so this workstream compiles before ST-4 attaches
// them to the bubble's card; the SAME handlers are bound on the entity-owned
// wrapper, so the reply's pointer/keyboard protection never depends on the bubble
// change landing.
type ReplySurfaceProtectionProps = {
  onSurfaceEnter?: () => void;
  onSurfaceLeave?: () => void;
  onSurfaceFocus?: () => void;
  onSurfaceBlur?: () => void;
};

/**
 * Spec #3244 ST-4 — the per-turn screen inputs of ONE companion turn: the
 * injected pair's screenshot leg (the turn's single image attachment) and its
 * live injection receipt.
 */
type ScreenTurnExtras = {
  /**
   * Spec #3564 ST-5 — the turn's screenshot leg, ABSENT when the turn carries no
   * screenshot (the installed host window's snapshot-only turn). Never an empty
   * image part (`''` is the pair's no-capture sentinel, not an attachment).
   */
  readonly imageBase64?: string;
  readonly injection: CompanionInjectionFacts;
};

// ── Animation timing (preserved from the sprite era — do NOT change) ────────
// Spec #3465 ST-2/ST-3 — the teleport clips own their 800 ms window from the
// ONE TS source (`TELEPORT_OUT_MS`/`TELEPORT_IN_MS`, re-exported by the shared
// avatar barrel); idle 800 / talk 500 and the +50 ms settle gap are unchanged.
export const ANIM_DURATION: Record<CompanionState, number> = {
  'idle':         800,
  'talk':          500,
  'teleport-out':  TELEPORT_OUT_MS,
  'teleport-in':   TELEPORT_IN_MS,
};

/**
 * Spec #3465 ST-3 — the Tic-Tac-Toe game card's declared box (the `SpeechBubble`
 * game-card tier, 208 × 268). The normal response reply part is the layout
 * module's base card (`REPLY_BASE_W` × `REPLY_BASE_H`, 240 × 120).
 */
const OVERLAY_GAME_CARD_W = 208;
const OVERLAY_GAME_CARD_H = 268;

// #2854 — status-flow hold durations. These are the EXISTING windows (the joke's
// 5 s hold and the TicTacToe onDone/outcome 4 s hold) — only the rendered
// expression changes, never the timing.
const HAPPY_HOLD_MS = 5000;
const TALK_HOLD_MS = 4000;
// #2871 ST-1r — how long the readable reply-error sentence stays in the bubble
// before the bubble clears (the error expression returns to idle immediately).
const ERROR_HOLD_MS = 8000;
// AC4 "no state sticks": any LLM-bound status (thinking/joking) that never
// receives its first token / completion falls back to idle after this bound.
const SAFETY_TIMEOUT_MS = 15000;

// #2917 round 2 (FIX-1) — DISPLAY-ONLY minimum-visible window for the `working`
// expression. The deterministic pushed skill reply can arrive in the SAME event
// dispatch as the selection (RC-1), so without a bounded beat `working` would be
// superseded before it ever paints. MUST stay < HAPPY_HOLD_MS (5000) and
// < ERROR_HOLD_MS (8000).
export const WORKING_BEAT_MS = 900;

// #2917 round 3 (FIX-4r3) — DISPLAY-ONLY BOUNDED welcome beat: exactly the UI/UX
// greeting wave (the authored `greeting` clip's welcome beat, 1500 ms). After it,
// the ambient message renders the base `talk` clip (the pre-#2917 behaviour).
// MUST stay < the shortest ambient window (4000 ms).
export const GREETING_BEAT_MS = 1500;

const JOKE_TOPICS = [
  'recursion', 'null pointers', 'git', 'CSS', 'regex', 'merge conflicts',
  'JavaScript', 'TypeScript', 'Rust', 'Python', 'compilers', 'debugging',
  'documentation', 'code reviews', 'off-by-one errors', 'binary',
  'async/await', 'memory leaks', 'Docker', 'databases',
];

// #2871 — the JOKE persona/system prompt. Used ONLY by the avatar-click joke
// path (`askForJoke`/`buildJokeMessages`); the launcher command bar's `ask`
// uses `FREDO_CHAT_PERSONA` below (a general assistant — no joke instruction).
export const FREDO_PERSONA =
  'You are Fredo, a friendly and enthusiastic little robot companion who loves programming. ' +
  'You have a playful personality and enjoy making developers smile. ' +
  'You love telling clever programming jokes and playing Tic-Tac-Toe. ' +
  'In Tic-Tac-Toe you always play as O against the human\'s X — the board has 9 cells numbered 0-8 ' +
  '(row 0: 0,1,2 | row 1: 3,4,5 | row 2: 6,7,8). ' +
  'To win you try to get three O\'s in a row; you also block X from completing a row of three. ' +
  'When asked to make a move you reply with only a single digit 0-8. ' +
  'For everything else, reply with a single short funny programming joke — no intro, no "sure!", just the joke itself.';

// #2871 ST-1r — the launcher command bar's chat persona. A general, concise
// desktop assistant: answer the user's message directly; do not default to a
// joke (the joke voice is `FREDO_PERSONA`, reserved for the avatar-click path).
// #2903 ST-2b (continuous invariant, G-123) — the honesty clause below applies to
// BOTH `ask` (typed) and `askWithAudio` (spoken): the model must never claim an
// action it did not take. The deterministic pushed reply remains the ONLY settle
// for a skill-aware generation; this clause keeps the model's OWN prose honest on
// the no-selection path (R-4/R-5).
export const FREDO_CHAT_PERSONA =
  'You are Fredo, a friendly, concise desktop assistant. ' +
  'Answer the user\'s message directly and helpfully in a warm but brief voice. ' +
  'Do not reply with a joke unless the user explicitly asks for one. ' +
  'Only claim to have performed an action (such as opening or closing an app) when ' +
  'that action was actually performed; if you did not perform it, say so plainly ' +
  'instead of claiming success.';

function buildJokeMessages(): LlmMessage[] {
  const topic = JOKE_TOPICS[Math.floor(Math.random() * JOKE_TOPICS.length)];
  return [
    { role: 'system', content: FREDO_PERSONA },
    { role: 'user', content: `Tell me a short joke about ${topic}.` },
  ];
}

// ── Window identity ───────────────────────────────────────────────────────────// Each Tauri WebviewWindow loads this same bundle; the window identity is the
// Tauri label the host minted (`readHostingWebviewId()`, `window-system/
// windowIdentity.ts`). Spec #3293 ST-1 retired the two-value `?view=` derivation
// that used to live here — it reported `'main'` for every `app-*` window, so a
// teleport could not name a real destination. The overlay host (FredoCompanion)
// imports the same identity for its window-level listener wiring, so there is
// one source of truth.
export const IS_TAURI = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

// ── Spec #3293 ST-3 — the grounded-app receipt's bound hook ──────────────────
/**
 * The settled turn's OWN grounded `appId` on the reply wrapper. Stamped at settle,
 * cleared at send; ABSENT when the turn grounded in no app (one meaning, never
 * two). The turn's structured LEG is read from its `companion.injection` span
 * (`structuredLegSource`) — this hook carries the app only, so the plan's two DOM
 * hooks stay two.
 */
export const COMPANION_GROUNDED_APP_ATTR = 'data-companion-grounded-app';

// ── Active-entity registry (#2870 ST-2c) ─────────────────────────────────────
// Exactly ONE companion entity is mounted per window at a time: the home SEAT
// while Fredo is home, the away OVERLAY while he is away. The host
// (FredoCompanion) owns the single window-level listener set (Ctrl+right-click +
// companion-teleport); this module-scoped registry is how those listeners reach
// whichever surface is currently active — the seat and the overlay live in
// different React subtrees, so a surface-specific ref held by the host cannot
// see the seat. No listener is ever registered per surface.
let activeCompanionEntity: CompanionEntityHandle | null = null;

/** The companion entity currently mounted in THIS window, if any. */
export function getActiveCompanionEntity(): CompanionEntityHandle | null {
  return activeCompanionEntity;
}

function registerActiveCompanionEntity(handle: CompanionEntityHandle): () => void {
  activeCompanionEntity = handle;
  return () => {
    if (activeCompanionEntity === handle) activeCompanionEntity = null;
  };
}

/**
 * #2871 — dispatch a single-shot user message to THIS window's active companion
 * entity (the home seat at home, the away overlay while away — whichever is
 * mounted). The entity's `ask` streams the reply into its own SpeechBubble.
 *
 * #2892 ST-4 (REQ-8) — returns the typed acceptance result, replacing the old
 * boolean that lied while a generation was already in flight:
 *   `null`                          → no entity mounted in this window (keep text)
 *   `{ outcome: 'dispatched' }`     → accepted, generation started (clear bar)
 *   `{ outcome: 'queued', ... }`    → accepted, waiting FIFO (clear bar)
 *   `{ outcome: 'rejected' }`       → not accepted (keep text)
 * This is the ONE dispatch path (G-149) — both surfaces register the same handle
 * into this registry; never add a second, surface-specific route.
 *
 * #3120 ST-3 — a caller may pass the target app's current grounding; the entity
 * prepends exactly one grounding `system` message to the SAME legacy persona +
 * user turn (no transcript/history is added). #3151 ST-2 — that payload is the
 * application-level `CompanionGrounding`, never the retired engine envelope.
 */
export function askActiveCompanion(
  text: string,
  options?: CompanionAskOptions,
): CompanionSendResult | null {
  const entity = activeCompanionEntity;
  if (!entity) return null;
  return entity.ask(text, options);
}

/**
 * #2897 ST-3 (REQ-5) — dispatch a captured model-audio clip to THIS window's
 * active companion entity through the SAME registry as {@link askActiveCompanion}
 * (never a second conversation route — G-149). The entity attaches the clip to a
 * fresh turn and streams the reply into its own SpeechBubble. No transcript text
 * is fabricated for the turn; the clip IS the turn's input.
 *
 * Returns the typed acceptance result, mirroring `askActiveCompanion`:
 *   `null`                       → no entity mounted in this window
 *   `{ outcome: 'dispatched' }`  → accepted, audio generation started
 *   `{ outcome: 'rejected' }`    → not accepted (a teleport owns the entity)
 *
 * #3120 ST-3 — `options.context` grounds the voice turn exactly like the typed
 * one; the clip remains the turn's input (an empty user turn, no transcript).
 */
export function askActiveCompanionWithAudio(
  clipBase64: string,
  options?: CompanionAskOptions,
): CompanionSendResult | null {
  const entity = activeCompanionEntity;
  if (!entity) return null;
  return entity.askWithAudio(clipBase64, options);
}

/**
 * Clamp a Ctrl+right-click point so the FULL avatar box stays on-screen. Shared
 * by the entity (its measured rendered box) and the host's no-entity fallback
 * (the declared `AVATAR_SM` box — the away overlay's 80×100) so the clamp math has
 * ONE source.
 */
export function computeTeleportTarget(
  clientX: number,
  clientY: number,
  size: { width: number; height: number } = AVATAR_SM,
): CompanionPosition {
  const { width, height } = size;
  return {
    x: Math.max(0, Math.min(clientX - width / 2, window.innerWidth - width)),
    y: Math.max(0, Math.min(clientY - height / 2, window.innerHeight - height)),
  };
}

/**
 * Spec #3293 ST-2 (AC-3) — the `appId` a teleport into `label` records.
 *
 * A SINGLE-APP destination (`app-<id>`, `installed-<id>`, `terminal`, `doom`)
 * derives its app from its own label, and the HOST owns that rule — so the caller
 * passes `''` and the host fills it in. `main` hosts MANY applications, so its app
 * is the TOPMOST frame at the LANDING point in THIS document, and ONLY that: never
 * the focused app and never the window's own id, because a drop on empty space must
 * resolve to NO app (the host refuses it as `targetNotAddressable`) rather than
 * silently binding to whatever happened to be focused.
 */
export function resolveTeleportLandingApp(
  label: string,
  landing: { readonly x: number; readonly y: number },
): string {
  if (label !== 'main') return '';
  return resolveCompanionTargetApp({ frames: measureAppFrames(), point: landing }) ?? '';
}

/**
 * Spec #3293 ST-2 (AC-3) — record the destination a teleport landed in.
 *
 * ONE implementation for both teleport emitters (the entity's `requestTeleport` and
 * the host's no-entity fallback), so the gesture and the record can never disagree
 * about what was recorded. Returns `null` outside Tauri (there is no host record to
 * write) and the typed outcome otherwise.
 */
export async function recordTeleportBinding(
  label: string,
  landing: { readonly x: number; readonly y: number },
): Promise<TeleportOutcome | null> {
  if (!IS_TAURI) return null;
  const outcome = await adapterBridge.invoke<TeleportOutcome>('companion_binding_teleport', {
    targetLabel: label,
    appId: resolveTeleportLandingApp(label, landing),
    anchorX: landing.x,
    anchorY: landing.y,
  });
  return outcome ?? null;
}

// ── #3120 (rework) ST-2 — composer target inputs ─────────────────────────────
/**
 * This webview's OWN app id: the installed third-party app's `<id>` for an
 * installed host window (`installed-<id>`), or a standalone built-in window's
 * app id (`?view=app&id=<appId>`); else `null`.
 *
 * Spec #3564 ST-6 — the installed host window is a hosted window whose route is
 * `?view=installed-app&id=<id>`, so its identity (`readHostingWebviewId()` →
 * `installed-<id>`) is the installed app's id segment. The host window's own
 * target is what the order placement mint (`resolveBaseTargetApp` → `placeFredo`)
 * resolves, so an order dispatch from the hosted window addresses the installed
 * app (`targetTier: 'installed'`, `hostingId: 'installed-<id>'`) instead of the
 * ungrounded composer. The `?view=app&id=` branch for standalone built-in
 * windows is unchanged.
 */
function readWindowAppId(): string | null {
  if (typeof window === 'undefined') return null;
  if (isInstalledAppHostWindow()) {
    // The label's id segment IS the app-id charset: `labelFromSearch` maps
    // `?view=installed-app&id=<id>` to `installed-<id>` (windowIdentity.ts).
    const id = readHostingWebviewId().slice('installed-'.length).trim();
    return id ? id : null;
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('view') !== 'app') return null;
  const id = params.get('id')?.trim();
  return id ? id : null;
}

/**
 * The companion's app targets as the pure matcher's narrow view.
 *
 * Spec #3244 ST-5 — the list spans BOTH registries (built-in features + the
 * separate installed registry), so an installed application is a valid target
 * with no per-app enablement work. The projection lives in ONE place
 * (`readCompanionAppRefs`) so the composer chip and the submit path can never
 * drift apart.
 */
function readAppRefs(): FredoAppRef[] {
  return readCompanionAppRefs();
}

/**
 * Spec #3244 ST-4 — the turn's screen inputs, derived from the ask options.
 *
 * `undefined` for a turn with no pair (the legacy / ungrounded turn), so nothing
 * is attached and the message list stays byte-identical. When a pair IS supplied,
 * the injection facts are derived from exactly the values that crossed
 * (R-4b: from the run, never a constant) — including the turn's structured leg as
 * the pair carries it (Spec #3290 ST-2), so the receipt names the leg that actually
 * produced the input.
 */
function screenTurnExtras(options?: CompanionAskOptions): ScreenTurnExtras | undefined {
  const screen = options?.screen;
  if (screen === undefined) return undefined;
  const description = options?.description;
  return {
    // Spec #3564 ST-5 — the ABSENT-key rule (G-413): the installed host window's
    // snapshot-only turn carries `screenshotPngBase64: ''` (no capture available in
    // that window), and an empty image part must never be sent — the key is
    // omitted, never `''`.
    ...(screen.screenshotPngBase64 === '' ? {} : { imageBase64: screen.screenshotPngBase64 }),
    injection: buildCompanionInjectionFacts({
      appId: description?.appId ?? options?.context?.appId ?? '',
      ...(description !== undefined ? { description: description.description } : {}),
      structured: screen.structured,
      screenshotPngBase64: screen.screenshotPngBase64,
      // Spec #3246 (R-2.3, C2 handoff) — the PHYSICAL rect the capture was
      // cropped to rides the pair, so the receipt's `regionScope: 'region'` names
      // the rectangle it actually read. ABSENT for a whole-app turn (never
      // `null`/`0`), which is what makes the scope true rather than assumed.
      ...(screen.regionCaptureRect !== undefined ? { regionRect: screen.regionCaptureRect } : {}),
      // Spec #3293 ST-3 round 3 (P-5) — the bound hosting the turn was grounded
      // in rides the facts, so the `companion.injection` span names the hosting
      // that was read (a bound turn) or `''` (an unbound / mention / geometry
      // turn). Without this every bound-path failure is unattributable.
      boundHostingId: options?.bindingHostingId ?? '',
      // Spec #3508 ST-3 — the app-mode data the turn carried rides the facts from
      // the turn's OWN option (never a registry read): an absent `appMode` lands
      // the four app-mode facts at their real zero values (`0` / `0` / `''` /
      // `false`).
      ...(options?.appMode !== undefined ? { appMode: options.appMode } : {}),
    }),
  };
}

/**
 * Spec #3246 (R-1.3 as amended by UI/UX D-1) — does the turn that just SETTLED
 * end the attached region's lifetime?
 *
 * The region is read at each submit and cleared at the END of the order it was
 * the subject of. An ask and a pending confirmation are NOT endings: Fredo is
 * waiting for the user's next instruction, and that instruction is still about
 * the area the user pointed at — clearing there would silently run the clarified
 * order against the whole app (AC1 falsified in a reachable state). A running
 * order is not an ending either. Everything else is: a plain companion turn
 * that settled (`null` flight), and a `done` / `failed` / `refused` order.
 */
function shouldClearRegionOnSettle(): boolean {
  const flight = readOrderFlightRecord();
  if (flight === null) return true;
  switch (flight.state) {
    case 'done':
    case 'failed':
    case 'refused':
      return true;
    case 'running':
    case 'needs-confirmation':
    case 'needs-clarification':
      return false;
  }
}

function toTargetRect(rect: DOMRect): ReplyRect {
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * In-window app frames, LOW z → HIGH z. The window kernel owns the z-order and
 * the `[data-fredo-app-id]` root is the geometry source, so the pure resolver
 * can pick the TOPMOST frame containing Fredo's landing point.
 */
function measureAppFrames(): CompanionTargetFrame[] {
  if (typeof document === 'undefined') return [];
  const entries = getWindowSnapshot()
    .filter((entry) => !entry.isMinimized)
    .slice()
    .sort((a, b) => a.zIndex - b.zIndex);
  const frames: CompanionTargetFrame[] = [];
  for (const entry of entries) {
    const escaped = entry.id.replace(/"/g, '\\"');
    const el = document.querySelector<HTMLElement>(`[data-fredo-app-id="${escaped}"]`);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    frames.push({ appId: entry.id, rect: toTargetRect(rect) });
  }
  return frames;
}

/** The focused, non-minimized window in this webview (the resolver's last step). */
function readFocusedAppId(): string | null {
  const focused = getWindowSnapshot().find((entry) => entry.focused && !entry.isMinimized);
  return focused?.id ?? null;
}

/** Two rects within the same sub-pixel tolerance (the state-write loop guard). */
function nearRect(a: ReplyRect | null, b: ReplyRect | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    Math.abs(a.left - b.left) < AVATAR_RECT_EPSILON_PX &&
    Math.abs(a.top - b.top) < AVATAR_RECT_EPSILON_PX &&
    Math.abs(a.right - b.right) < AVATAR_RECT_EPSILON_PX &&
    Math.abs(a.bottom - b.bottom) < AVATAR_RECT_EPSILON_PX
  );
}

// ── Component ────────────────────────────────────────────────────────────────

// #2886 ST-2 — the footprint measurement is epsilon-compared so a sub-pixel
// reflow never writes state (the #523 loop guard; same value as the bubble's
// layout epsilon).
const AVATAR_RECT_EPSILON_PX = 0.5;

function nearAvatarRect(a: ReplyAvatarRect, b: ReplyAvatarRect): boolean {
  return (
    Math.abs(a.top - b.top) < AVATAR_RECT_EPSILON_PX &&
    Math.abs(a.left - b.left) < AVATAR_RECT_EPSILON_PX &&
    Math.abs(a.right - b.right) < AVATAR_RECT_EPSILON_PX &&
    Math.abs(a.bottom - b.bottom) < AVATAR_RECT_EPSILON_PX
  );
}

export interface CompanionEntityProps {
  /**
   * Which seat the entity is rendered at. `'overlay'` is the legacy window-level
   * floating companion (viewport-fixed wrapper + a `chooseSide` bubble);
   * `'seat'` renders in-flow inside its consumer's slot and anchors the bubble
   * absolutely above that slot (tail down, zero layout participation).
   */
  surface: 'seat' | 'overlay';
  /** Viewport position for `surface="overlay"` (ignored by `'seat'`). */
  x?: number;
  y?: number;
  /**
   * Spec #2883 ST-2 (host side) / ST-6 (forwarding) — the launcher-measured reply
   * band (viewport pixels: `safeTop` under the notch, `barrierTop` = the command
   * bar's box top, `boundsLeft`/`boundsRight` = the launcher column's clip box
   * inset by the margin). Passed only for `surface="seat"`; the entity forwards it
   * to `SpeechBubble`'s additive `growth` prop. `undefined` ⇒ no measurement yet ⇒
   * today's fixed rendering exactly (R-5.3).
   */
  replyBounds?: ReplySurfaceBounds;
  /**
   * #2886 round 2 (F3) — ADDITIVE, optional. Reports whether THIS entity is
   * currently displaying a message surface (the exact condition the surface exists
   * under: `displayMessage != null`), so the launcher can keep the app tiles
   * MOUNTED (and measurable) for the whole reply display instead of unmounting
   * them at the send instant. Deliberately NOT `isInUse` — that flag clears at
   * `llm-done` and gates the bar's send. Reports `false` on unmount.
   */
  onMessageVisibilityChange?: (visible: boolean) => void;
}

/**
 * Imperative surface the window host uses to drive the entity's teleport
 * choreography and to dispatch a Ctrl+right-click teleport request. The window
 * listeners themselves are registered once per window by the host (never per
 * surface); the host reaches whichever surface is currently mounted through the
 * module-scoped registry (`getActiveCompanionEntity`), which every entity
 * registers into — a surface-specific ref cannot see the seat.
 */
export interface CompanionEntityHandle {
  /** Which surface this handle belongs to (`'seat'` at home, `'overlay'` away). */
  surface: CompanionEntityProps['surface'];
  /** Ctrl+right-click request: clamp to the avatar box and dispatch to THIS window. */
  requestTeleport: (clientX: number, clientY: number) => void;
  /** Same-window teleport: play out → in at `dest`. */
  teleportTo: (dest: CompanionPosition) => void;
  /** Cross-window arrival: play the in motion at `dest`. */
  arrive: (dest: CompanionPosition) => void;
  /** Window leave: play the out motion, then invoke `onSettled` after the preserved +50 ms. */
  leaveWindow: (onSettled: () => void) => void;
  /** Auto-return leave motion (no re-entry, no context state change — the host owns the settle timer). */
  playLeave: () => void;
  /**
   * #2871 — single-shot user message: runs one fresh generation (shared persona
   * + this one user turn) and streams the reply into THIS entity's SpeechBubble.
   * #2892 ST-4 (REQ-5/REQ-6/REQ-7/REQ-8) — returns the typed acceptance result;
   * while a generation is in flight the persisted disposition decides between
   * queueing (FIFO, auto-drained on settle) and a logical interrupt. Never void.
   * #3120 ST-3 — `options.context` prepends exactly one grounding `system` message
   * (the target app's current `CompanionGrounding`) before the legacy persona + user
   * turn.
   */
  ask: (text: string, options?: CompanionAskOptions) => CompanionSendResult;
  /**
   * #3293 ST-2 — surface ONE notice on this entity's reply surface and the single
   * polite live region (the shipped typed-signal channel). Used by the window host
   * for the binding-loss notice; a refusal raised by the entity's own teleport path
   * goes through the same channel directly.
   */
  surfaceNotice: (copy: string) => void;
  /**
   * #2897 ST-3 (REQ-5) — model-audio turn: `clipBase64` is the captured 16 kHz
   * mono WAV from `stt_take_audio_clip`. Streams the reply on the SAME channels
   * `ask` uses; NO transcript text is sent (the clip IS the turn's input). Because
   * the audio turn cannot join the TEXT FIFO, an in-flight generation is
   * superseded via the same logical-interrupt path (the clip is never dropped).
   * `rejected` only when a teleport owns the entity.
   * #3120 ST-3 — `options.context` grounds the audio turn too; the clip stays the
   * turn's input (never a transcript).
   */
  askWithAudio: (clipBase64: string, options?: CompanionAskOptions) => CompanionSendResult;
  /**
   * TEST-ONLY lever (Spec #3293 round 3 follow-up). FORCES the P-2 flag⟺timer
   * invariant's broken state: `isTeleportingRef` true with NO pending teleport
   * timer. A submit in this state MUST still dispatch — `teleportInFlight()`
   * self-heals the flag and the turn reaches `ask`/`runGeneration`. No product
   * code calls this; it exists so the belt is provable LOAD-BEARING (remove the
   * self-heal and the control reddens). Deliberately `__`-prefixed and untested by
   * the product surface.
   */
  __forceStuckTeleportForTests: () => void;
}

export const CompanionEntity = forwardRef<CompanionEntityHandle, CompanionEntityProps>(
  ({ surface, x, y, replyBounds, onMessageVisibilityChange }, ref) => {
    const {
      state, setState, teleport, hideMessage, notifyInteraction, setInUse,
      sendDuringReply, replyLeaveGraceMs, setReplyInFlight, setQueuedSendCount,
      composerOpen, openComposer, closeComposer, teleportSeq, composerRequestSeq,
      voiceEnabled, replyInFlight,
    } = useCompanion();
    const { animState, message, isVisible, isAutoHidden, isHosting } = state;

    // Spec #3284 ST-2 / R7 — THIS surface's seat and its declared box, from the ONE
    // table. Every box this entity paints or falls back to (the CSS wrapper, the
    // pre-layout measurement fallbacks, the placement anchor's degenerate fill and
    // the painting `FredoAvatar` size) reads these two values, so a half-migrated seat
    // — an overlay that inherited the Home square — is unrepresentable.
    const seat = avatarSeatForSurface(surface);
    const seatBox = AVATAR_SEAT[seat];

    const [displayPos, setDisplayPos] = useState({ x: x ?? 0, y: y ?? 0 });
    const [streamingMessage, setStreamingMessage] = useState<string | null>(null);
    const [isStreaming, setIsStreaming] = useState(false);
    const isGeneratingRef = useRef(false);
    // Spec #3293 ST-2 — the typed-signal sink, reachable from the teleport path
    // (declared above it) without a declaration-order dependency. Assigned on every
    // render right after `surfaceScreenUnavailable` is created, so both paths share
    // ONE channel: the reply surface + the single polite region.
    const surfaceNoticeRef = useRef<(copy: string) => void>(() => {});
    // Spec #3293 ST-3 (AC-4/R-4.4) — the GROUNDED-APP RECEIPT. `groundedAppId` is
    // what the wrapper's `data-companion-grounded-app` renders: the app the SETTLED
    // turn was actually grounded in, stamped at settle and cleared at send (so the
    // surface can never claim the PREVIOUS turn's grounding for a new one).
    // `groundedTurnRef` carries the turn's own submit-time facts: the addressee the
    // ONE resolver chose, and the app the read actually grounded in.
    const [groundedAppId, setGroundedAppId] = useState<string | null>(null);
    const groundedTurnRef = useRef<{ groundedAppId: string; addresseeAppId: string } | null>(null);
    // #2871 R-5.1 — monotonic per-generation id. A start stamps this generation;
    // every token/done callback carries the id it was started with and is dropped
    // when that id is stale (a superseded generation), so a late callback can
    // never mutate the bubble of the current generation.
    const generationRef = useRef(0);
    // #2871 a11y (REQ-15 / DR-6) — the SINGLE polite live region for companion
    // replies. It holds a DISCRETE announcement (send / settled reply / error),
    // NEVER the streaming text, so tokens can never spam the AT. The bubble is
    // `aria-hidden` (decorative) so nothing double-announces.
    const [a11yAnnouncement, setA11yAnnouncement] = useState('');
    // Latest accumulated generation text (a ref, so capturing it costs no render).
    const generationTextRef = useRef('');
    // #2871 ST-1r (REQ-15) — the LIVE accumulated reply text, maintained
    // SYNCHRONOUSLY in `onToken` (never inside a React state updater). A state
    // updater runs at render/commit time, so the back-to-back `llm-error` →
    // `llm-done` path would read a stale/empty ref when it settles. `onToken`
    // computes `next` from this ref and assigns both refs before `setStreamingMessage`.
    const streamingTextRef = useRef('💭 Working...');
    // #2871 ST-1r — set true by the typed error path; `onDone` (the transport's
    // follow-up `finish()`) early-returns on it so an error can NEVER re-play the
    // success `happy` beat. Reset at the start of every generation.
    const generationErroredRef = useRef(false);
    // #2893 ST-7 — the skill-aware generation bookkeeping:
    //  - `generationUsesSkillsRef` — this generation went through the skill-aware
    //    path, so it may receive a pushed deterministic reply.
    //  - `skillPendingRef` — the model selected a skill; the settle is DEFERRED
    //    until the pushed reply lands (or the watchdog fires — R-1.4).
    //  - `generationSettledRef` — exactly ONE settle per generation (a pushed reply
    //    and the follow-up `llm-done` must not both settle).
    const generationUsesSkillsRef = useRef(false);
    const skillPendingRef = useRef(false);
    const generationSettledRef = useRef(false);
    // True while the CURRENT generation was started by the bar's `ask` path —
    // only that path announces (the avatar-click joke stays silent).
    const announceGenerationRef = useRef(false);
    const [showTicTacToe, setShowTicTacToe] = useState(false);
    const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // #2892 ST-4 (REQ-5/REQ-6) — the ONE FIFO of accepted-but-undispatched bar
    // sends. Entity-scoped: created once, and dropped with the entity on unmount
    // (cross-seat durability is EXPLICITLY OUT OF SCOPE). `drainSendQueueRef` is
    // kept current each render so the settle callbacks can start the next queued
    // generation without a useCallback dependency cycle.
    const sendQueueRef = useRef<CompanionSendQueue | null>(null);
    if (sendQueueRef.current === null) sendQueueRef.current = createCompanionSendQueue();
    const drainSendQueueRef = useRef<() => void>(() => {});

    // #2883 ST-6 (AC4) — the ONE hide gate for the reply this entity owns
    // (`replyProtection.ts`). The happy hold, the error hold and the watchdog all
    // route their MESSAGE clear through `clearReplyOrDefer`, which synchronously
    // consults the protection ref: while the reply is being read the clear is
    // suspended, and the leave-grace re-arms it (never resumes it). `protected`
    // joins the EXISTING `isInUse` predicate below (R-4.4) — this entity stays the
    // only writer of `isInUse`.
    const {
      protected: replyProtected,
      enter: enterReplyProtection,
      leave: leaveReplyProtection,
      clearOrDefer: clearReplyOrDefer,
      reset: resetReplyProtection,
    } = useReplyProtection(replyLeaveGraceMs);
    // The entity-owned reply is ON SCREEN (this entity streamed it) — NOT the
    // context-owned welcome bubble and NOT the game card. Exactly this case gains
    // the region/AT exposure and the protection handlers; the welcome bubble and
    // the 208×268 game card keep today's handling byte-for-byte.
    const replyOnScreen = !showTicTacToe && streamingMessage != null;

    // currentAnim drives which avatar state (expression) is shown. Widened from
    // `CompanionState` to the shared `FredoAvatarState` (#2854) so the companion's
    // LOCAL flow can hold thinking/joking/happy/playful WITHOUT touching the
    // presence reducer (`CompanionState` / `ANIM_DURATION` stay untouched).
    const [currentAnim, setCurrentAnim] = useState<FredoAvatarState>('idle');
    // #3283 ST-2 — the APPLIED animation source, published by the shared shell
    // (`onRenderStatusChange`) and mirrored onto the wrapper as `data-avatar-anim`.
    // `css` is the initial value: a mount starts on the poster. The wrapper is NOT
    // keyed/remounted by a state change any more (the retired remount reset the
    // shell to the poster, disposed the mixer and replayed the CSS keyframes — the
    // flash, the cut and the double animation this spec removes).
    const [animationSource, setAnimationSource] = useState<AvatarAnimationSource>('css');
    const handleRenderStatusChange = useCallback((report: FredoAvatarRenderReport) => {
      setAnimationSource(report.animationSource);
    }, []);
    // Subtle pointer parallax on the wrapper (whole-element motion belongs to
    // the consumer, never inside the shared FredoAvatar — see the header of
    // `fredoAvatarIdle.css` / `companion.css`, #2850).
    const avatarParallaxRef = useAvatarParallax<HTMLDivElement>();
    // #2917 r3 (FIX-4r3) — the bounded ambient `greeting` beat. While TRUE the
    // resolver's `ambientMessage` candidate is asserted; when the beat ends the
    // SAME ambient message falls through to the base `talk` expression.
    const [greetingBeatActive, setGreetingBeatActive] = useState(false);

    // #2854 — a status owned by the companion's local flow (thinking/joking/happy)
    // outranks the context `animState` sync. The flag is read inside effects/JSX
    // and never triggers a render, so it can not participate in a render loop.
    const flowOwnsExpressionRef = useRef(false);
    // #2918 ST-5 — the raw model-declared status captured from the structured
    // transport's `onStatus` channel for the CURRENT generation (the backend emits
    // it BEFORE `llm-done`, and never on the skill / plain-fallback paths). It is
    // turn-scoped display state: captured live, asserted ONLY at the success settle
    // (never during the stream), and reset at the start of every generation so a
    // previous turn's status can never leak into a fallback / skill / error turn
    // (R-9).
    const modelStatusRef = useRef<string | undefined>(undefined);
    // The ASSERTED status — a member of the frozen `FREDO_AVATAR_STATES` (resolved
    // through `resolveReplyStatus`), or `undefined` outside the success hold. A
    // STATE (not just the ref) so the resolver's existing `modelStatus` input
    // re-renders the expression at the settle and releases it on the hold.
    const [settledModelStatus, setSettledModelStatus] = useState<FredoAvatarState | undefined>(undefined);
    // #2854 AC4 — bounded fallback to idle for LLM-bound statuses (watchdog).
    const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // #2854 — the joke's first REAL token promotes thinking -> joking exactly once.
    const firstTokenRef = useRef(false);

    // #2917 ST-4 — the live voice-capture signal (`useVoiceDictation().listening`
    // / the #2877·#2897 capture session). It is app-global (the backend names the
    // active capture session) and is a control-plane `stt:state` event — never an
    // RTDB row — so it is the ONE additive signal the avatar selector needs for
    // `listening`. Nothing else in the voice path changes.
    //
    // Spec #3243 ST-8 — the SAME hook also supplies the order field's capture
    // lifecycle (`start`/`stop`/`cancel`). Reusing it is what keeps ONE speech
    // path: a second hook instance would be a second `stt:state` subscription and
    // a second `stt_start` caller on the same app-global session.
    const {
      listening: captureActive,
      start: startVoiceCapture,
      stop: stopVoiceCapture,
      cancel: cancelVoiceCapture,
    } = useVoiceDictation();
    // Spec #3223 ST-4 — the ONE Doom engagement read. A primitive boolean from the
    // module-scoped store, so the armour can never diverge from the palette layer
    // and a remount (seat ⇄ away overlay) re-reads the same phase. Passed to the
    // shared avatar as a plain boolean: the shell itself imports nothing from the
    // Doom modules, and the armour adds no interaction and no DOM hook.
    const doomEngaged = useSyncExternalStore(
      subscribeDoomVisual,
      isDoomVisualEngaged,
      isDoomVisualEngaged,
    );
    // #3286 ST-3 — reduced motion is a HARD cadence gate (AC6): the hook schedules no
    // beat and the renderer already holds the resolved clip's still frame.
    const reducedMotion = useReducedMotion();
    // #3286 ST-3 — the DEV-only Doom seam feeds the CADENCE gate ONLY. The product
    // store read above is unchanged and still drives `<FredoAvatar doomEngaged>`; a
    // simulated pause therefore never engages the armour renderer (G-525).
    const cadenceDoomEngaged = doomEngaged || (readQaDoomEngagedOverride() ?? false);
    // Teleport ownership (declared above the resolver because the resolver reads
    // it as the always-wins signal below).
    const isTeleportingRef = useRef(false);
    const pendingDestRef = useRef<{ x: number; y: number } | null>(null);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Spec #3293 ST-3 round 3 (P-1) — the teleport choreography gets its OWN timer
    // slot, so a hold-cancelling path (a typed notice, an interrupt, a new
    // generation — every one of which runs `clearTimer`) can never destroy the
    // teleport's release and latch `isTeleportingRef` true forever. `clearTimer`
    // is the ONE *hold* canceller and MUST NOT touch this ref; every teleport entry
    // clears the previous teleport timer first (ownership), and the unmount cleanup
    // clears it beside `clearTimer`.
    const teleportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Spec #3465 ST-3-R1 — the teleport-in settle is EFFECT-OWNED (see the
    // `[teleportInSeq]` effect below). `startTeleportIn` bumps this monotonic
    // token; the effect arms `ANIM_DURATION['teleport-in'] + 50` on every new
    // commit and its cleanup cancels on unmount. StrictMode's mount replay runs
    // cleanup then the setup again, so the settle is RE-ARMED instead of lost;
    // the timer still lives in `teleportTimerRef` so the `teleportInFlight()`
    // flag⟺timer belt reads identically.
    const [teleportInSeq, setTeleportInSeq] = useState(0);
    // #2917 r2 (FIX-1) — the `working` minimum-visible beat. `workingSinceRef`
    // stamps when the entity OBSERVED the skill selection (`null` ⇒ never observed
    // in this generation); `workingBeatTimerRef` owns the ONE pending
    // beat→settle hand-off, cleared by `clearTimer` (and therefore on unmount) so
    // it can never leak.
    const workingBeatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const workingSinceRef = useRef<number | null>(null);
    // #2917 r3 (FIX-4r3) — the message-scoped `greeting` beat timer. Owned by the
    // message-keyed effect + the unmount cleanup (NEVER `clearTimer` — that is
    // generation-scoped and would strand `greetingBeatActive === true`).
    const greetingBeatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // #2918 ST-5 (R-9) — the model status is admitted to the resolver ONLY while
    // no lifecycle/transient trigger owns the expression: it is `undefined` during
    // streaming, a teleport, a pending skill call, and live voice capture, and the
    // error path never asserts it (it is only ever set at the success settle below).
    // Pure render-time derivation — no effect, no timer, no fresh object.
    const modelStatusForDisplay =
      isStreaming || isTeleportingRef.current || skillPendingRef.current || captureActive
        ? undefined
        : settledModelStatus;
    // #3286 ST-3 — the resting cadence. `active` is every pre-cadence activity signal
    // (a live stream, the Tic-Tac-Toe card, an ambient message, a pending skill, live
    // voice capture, a non-idle flow expression, or a displayed model status), so a
    // beat can never fire while the companion is doing anything; the 12 s threshold
    // restarts on return to rest. Doom and reduced motion are HARD gates.
    const restingActive =
      isStreaming ||
      showTicTacToe ||
      message != null ||
      skillPendingRef.current ||
      captureActive ||
      currentAnim !== 'idle' ||
      modelStatusForDisplay !== undefined;
    const resting = useFredoRestingCadence(restingActive, {
      doomEngaged: cadenceDoomEngaged,
      reducedMotion,
    });
    // #2917 ST-4 — the ONE mapping seam (`fredoAvatarResolver`): the flow-owned
    // expression + the product signals resolve to the single expression state.
    // The resting beat (a #3286 pool draw) is a DERIVED display layer — it never
    // mutates `currentAnim`, so a flow-owned working/error/happy/joking/thinking
    // always wins and the beat only tints idle. A teleport (`isTeleportingRef`) always
    // wins. `errored` is deliberately NOT signalled here: `onError`/the non-success
    // settle drive the flow to `error` directly, and the sticky
    // `generationErroredRef` would otherwise latch the expression past the hold.
    // #2918 ST-5 — `modelStatus` carries the model-declared status asserted at the
    // success settle (default `happy`), allowlisted by `resolveReplyStatus` BEFORE
    // this input so no non-emittable value can ever reach the DOM.
    const displayAnim: FredoAvatarState = resolveCompanionAvatarState({
      flow: currentAnim,
      resting,
      teleporting: isTeleportingRef.current,
      streaming: isStreaming,
      skillPending: skillPendingRef.current,
      // #2917 r3 (FIX-4r3) — only the BOUNDED greeting beat asserts this
      // candidate; after the beat the same message falls through to the base
      // `talk` flow. The resolver stays pure/synchronous/time-free.
      ambientMessage: message != null && greetingBeatActive,
      captureActive,
      modelStatus: modelStatusForDisplay,
    });

    // The interactive avatar wrapper — its live layout box (offsetWidth/offsetHeight,
    // immune to CSS transforms) is the runtime source of truth for the click-target,
    // the teleport clamp, and the SpeechBubble anchor. Falls back to THIS seat's
    // declared box (spec #3284: 160×160 home / 80×100 overlay) before the first
    // layout, never to a single frozen pair.
    const wrapperRef = useRef<HTMLDivElement | null>(null);

    const getAvatarSize = useCallback(() => {
      const el = wrapperRef.current;
      return {
        width: el ? el.offsetWidth : seatBox.width,
        height: el ? el.offsetHeight : seatBox.height,
      };
    }, [seatBox]);

    // ── #2886 ST-2 — the ONE avatar-footprint measurement ──────────────────────
    // The same node whose box already feeds `getAvatarSize()` (above) and
    // `computeTeleportTarget`: the `.fredo-companion-avatar` wrapper. Its
    // VIEWPORT **LAYOUT** box (no CSS transform) is the placement anchor the
    // message surface must clear — NOT the `fredo-companion-surface` wrapper
    // (which contains only the absolutely-positioned bubble, so it measures
    // height 0), and NOT the wrapper's TRANSFORMED rect: the wrapper carries the
    // avatar's own whole-element motion (`idle` bob, `happy` `translateY(-3px)
    // scale(1.03)`, `playful`/`joking` sweep, teleport shrink), so
    // `getBoundingClientRect()` there reports the ANIMATED crown and the surface
    // would track it. That was the round-1 defect: the facing edge moved 3.37 px
    // and the bound strip collapsed to 8.00 px (14 − the 6.0 px `happy` lift).
    //
    // Seat: the wrapper is `position: relative` in-flow inside the launcher's
    // `position: relative` seat slot (the declared HOME box), so its layout box is
    // recovered from the offset chain — the `offsetParent`'s viewport box + its
    // border (`clientTop`/`clientLeft`) + `offsetTop`/`offsetLeft` − its scroll.
    // The seat slot IS the avatar's box, so the result is exactly the declared seat
    // footprint the placement needs (and it is transform-immune — the same source
    // `getAvatarSize` already uses).
    // Away overlay: the wrapper is `position: fixed` at the entity's own inline
    // `left`/`top` (`offsetParent === null`), so the layout box is `displayPos` +
    // the declared size.
    //
    // rAF-coalesced and epsilon-compared (no state write when no number changed —
    // AGENTS.md #523), and a degenerate/hidden box is completed from THIS seat's
    // declared box (spec #3284: 160×160 home / 80×100 overlay), so a zero-height
    // measurement can never collapse the placement.
    const [avatarRect, setAvatarRect] = useState<ReplyAvatarRect | null>(null);
    const avatarRectRef = useRef<ReplyAvatarRect | null>(null);
    const avatarFrameRef = useRef<number | null>(null);

    const measureAvatarRect = useCallback(() => {
      const el = wrapperRef.current;
      if (!el) return;
      const width = el.offsetWidth || seatBox.width;
      const height = el.offsetHeight || seatBox.height;

      let raw: ReplyAvatarRect;
      if (surface === 'overlay') {
        const left = displayPos.x;
        const top = displayPos.y;
        raw = { top, left, right: left + width, bottom: top + height, width, height };
      } else {
        const parent = el.offsetParent as HTMLElement | null;
        // `display: none` — there is no box to report; keep the last known one.
        if (!parent) return;
        const parentRect = parent.getBoundingClientRect();
        const left = parentRect.left + parent.clientLeft + el.offsetLeft - parent.scrollLeft;
        const top = parentRect.top + parent.clientTop + el.offsetTop - parent.scrollTop;
        raw = { top, left, right: left + width, bottom: top + height, width, height };
      }

      const next = completeAvatarRect(raw, seatBox);
      if (!next) return;
      const prev = avatarRectRef.current;
      if (prev && nearAvatarRect(prev, next)) return;
      avatarRectRef.current = next;
      setAvatarRect(next);
    }, [surface, displayPos.x, displayPos.y, seatBox]);

    const scheduleAvatarMeasure = useCallback(() => {
      if (avatarFrameRef.current !== null) return;
      const run = () => {
        avatarFrameRef.current = null;
        measureAvatarRect();
      };
      if (typeof requestAnimationFrame === 'function') {
        avatarFrameRef.current = requestAnimationFrame(run);
      } else {
        run();
      }
    }, [measureAvatarRect]);

    // Re-measure on every commit (the seat can scroll / the overlay teleports /
    // the window resizes) and on the two events that move the box without a
    // commit; rAF coalescing + the epsilon guard keep this out of the loop.
    useLayoutEffect(() => {
      scheduleAvatarMeasure();
    });
    useEffect(() => {
      window.addEventListener('resize', scheduleAvatarMeasure);
      window.addEventListener('scroll', scheduleAvatarMeasure, true);
      return () => {
        window.removeEventListener('resize', scheduleAvatarMeasure);
        window.removeEventListener('scroll', scheduleAvatarMeasure, true);
      };
    }, [scheduleAvatarMeasure]);
    useEffect(() => () => {
      if (avatarFrameRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(avatarFrameRef.current);
      }
      avatarFrameRef.current = null;
    }, []);

    // ── #3120 (rework) ST-2 — composer support ────────────────────────────────
    // The viewport is an INPUT of the placement (resize re-derives it, never a
    // poll). Equality-guarded so a sub-pixel resize never writes state (#523).
    const [viewport, setViewport] = useState(() => ({
      width: typeof window === 'undefined' ? 0 : window.innerWidth,
      height: typeof window === 'undefined' ? 0 : window.innerHeight,
    }));
    useEffect(() => {
      const onResize = () => {
        setViewport((prev) =>
          prev.width === window.innerWidth && prev.height === window.innerHeight
            ? prev
            : { width: window.innerWidth, height: window.innerHeight },
        );
      };
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }, []);

    // The visible SpeechBubble rect — the composer must never intersect it. The
    // bubble repositions while a reply streams, so this is measured post-commit
    // with the same epsilon guard (no state write when the box did not move).
    const [avoidRect, setAvoidRect] = useState<ReplyRect | null>(null);
    const avoidRectRef = useRef<ReplyRect | null>(null);
    useLayoutEffect(() => {
      if (!replyOnScreen || typeof document === 'undefined') {
        if (avoidRectRef.current !== null) {
          avoidRectRef.current = null;
          setAvoidRect(null);
        }
        return;
      }
      const el = document.querySelector<HTMLElement>(`[data-testid="${REPLY_SURFACE_TESTID}"]`);
      const next = el ? toTargetRect(el.getBoundingClientRect()) : null;
      const normalized = next !== null && next.width > 0 && next.height > 0 ? next : null;
      if (nearRect(avoidRectRef.current, normalized)) return;
      avoidRectRef.current = normalized;
      setAvoidRect(normalized);
    });

    // The app named by the most recent bridge request (the command bar's `Ask`).
    // Retained across the not-hosted teleport: the entity mounts AFTER the request
    // and reads the bridge's retained request so target resolution still honours it.
    const requestedAppIdRef = useRef<string | null>(null);
    // #3120 (rework) ST-2-R4 — ONE owner: only the OVERLAY applies an open request.
    // The seat can never render the composer (`CompanionEntity.tsx` render gate), so
    // having it "consume" the request was wrong-mount consumption. A retained request
    // (published before this overlay mounted) is applied here once — resolving the
    // target and then CONSUMING it from the bridge so no later mount re-reads it as
    // if it were fresh. The settle-open itself stays with the seq effect below.
    useEffect(() => {
      if (surface !== 'overlay') return;
      const applyRequest = (request: CompanionComposerOpenRequest) => {
        requestedAppIdRef.current = request.appId ?? null;
        openComposer();
        consumeCompanionComposerRequest();
      };
      const retained = peekCompanionComposerRequest();
      if (retained) {
        requestedAppIdRef.current = retained.appId ?? null;
        // Applied on mount (the late-mount target resolution) — consume so it is a
        // one-shot hand-off, never a forever-live value a later mount could re-read.
        consumeCompanionComposerRequest();
      }
      const unsubscribe = subscribeCompanionComposerOpen(applyRequest);
      return unsubscribe;
    }, [surface, openComposer]);

    // #3120 (rework) ST-2-R4/R5 (R-3.1) — the ONE settle-open owner. Every
    // relocation bumps `teleportSeq`; the surface that actually SETTLES owns the
    // open. On a same-window seat→overlay teleport the seat unmounts in the same
    // commit that `TELEPORT` lands (its timer cleanup would have killed the old
    // open), and this overlay is the survivor — it arms the settle here.
    //
    // RULE (ST-2-R5, G-409): the open is keyed on the EFFECT RUN, never on a
    // remembered "handled" sequence. React.StrictMode's dev replay runs cleanup
    // (`clearTimeout`) then re-runs this effect, and the re-run MUST re-arm. A
    // persistent handled-ref would survive the replay's cleanup and suppress the
    // re-arm (the round-5 defect: the timer armed and was cleared in the same
    // millisecond, then the early return skipped the arm → the composer never
    // opened on the first seat→overlay teleport). Exactly one timer can be live
    // because React runs the cleanup before every re-run, and `openComposer`
    // (`CompanionContext.tsx:543-545`) + `surface` are stable, so dependency
    // churn alone cannot re-arm for an already-settled seq.
    useEffect(() => {
      if (surface !== 'overlay') return;
      if (teleportSeq === 0) return;
      const settleTimer = setTimeout(() => {
        openComposer();
      }, ANIM_DURATION['teleport-in'] + 50);
      return () => clearTimeout(settleTimer);
    }, [surface, teleportSeq, openComposer]);

    // #2853 ST-3 (round 2): report CONTINUOUS use so the host idle gate suppresses
    // auto-return while Fredo is actively engaged — an open TicTacToe, an active
    // joke stream, or the talk hold. `isInUse` is intentionally NOT a dep (same
    // shape as setHosting) so the SET_IN_USE re-render cannot re-run this effect.
    // #2883 ST-6 (R-4.4): a reply being READ joins the same predicate, so the
    // context's idle gate (`CompanionContext.tsx:442-447`) can never fire and let
    // the seat unmount mid-read. This effect remains the ONLY writer of `isInUse` —
    // the protection hook never calls `setInUse` (no second writer).
    useEffect(() => {
      setInUse(showTicTacToe || isStreaming || animState === 'talk' || replyProtected);
    }, [showTicTacToe, isStreaming, animState, setInUse, replyProtected]);

    // #2892 ST-4 (REQ-3) — mirror the reply-generation truth to the context.
    // `replyInFlight` tracks `isStreaming` EXACTLY: true from a generation's start
    // and false on EVERY terminal path (onDone / onError / the watchdog / a
    // pushed-skill settle), because each of those calls `setIsStreaming(false)`.
    // This entity is its ONLY writer (the `isInUse` single-writer invariant); the
    // read-hold `replyProtected` NEVER enters this flag — that stays in the
    // byte-identical `isInUse` predicate above (AC2/AC4).
    useEffect(() => {
      setReplyInFlight(isStreaming);
    }, [isStreaming, setReplyInFlight]);

    // Defensive: never leave the context stuck "in use" / "replying" / "queued"
    // if this component unmounts while any of those is still true (component is
    // mounted at app root). #2892 ST-4 — the FIFO is dropped with the entity;
    // cross-seat durability is EXPLICITLY OUT OF SCOPE, so `drainAll()` is called
    // here and its return (the accepted-but-undispatched sends) is intentionally
    // discarded rather than silently leaked.
    useEffect(() => () => {
      setInUse(false);
      setReplyInFlight(false);
      setQueuedSendCount(0);
      sendQueueRef.current?.drainAll();
    }, [setInUse, setReplyInFlight, setQueuedSendCount]);

    // #2883 ST-6 (UI/UX `Dismissal protection`) — ONE polite announcement on the
    // FIRST entry to protection per generation (the existing live region below).
    // Never per token, never on a re-entry inside the same generation.
    const announcedProtectionGenRef = useRef(-1);
    useEffect(() => {
      if (!replyProtected) return;
      if (!shouldAnnounceProtection(announcedProtectionGenRef.current, generationRef.current)) return;
      announcedProtectionGenRef.current = generationRef.current;
      setA11yAnnouncement(REPLY_PROTECTION_ANNOUNCEMENT);
    }, [replyProtected]);

    // The reply leaving the screen ends protection (it was cleared while the
    // pointer was still over it, the game opened, or a new turn replaced it) —
    // protection must never outlive its surface and leave `isInUse` stuck true.
    useEffect(() => {
      if (!replyOnScreen) resetReplyProtection();
    }, [replyOnScreen, resetReplyProtection]);

    const clearTimer = useCallback(() => {
      if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
      // #2917 r2 (FIX-1) — the beat timer is owned here too (the unmount cleanup
      // calls this), and a superseded generation's observation stamp dies with it
      // so a later skill push can never inherit a stale `workingSinceRef` (which
      // would collapse the beat to zero length).
      if (workingBeatTimerRef.current) { clearTimeout(workingBeatTimerRef.current); workingBeatTimerRef.current = null; }
      workingSinceRef.current = null;
      // #2918 ST-8 (R-9) — `clearTimer` is the ONE shared hold canceller (called by
      // the teleport, leaveWindow, the interrupt, a new generation, unmount and the
      // game). The hold owns BOTH the turn-scoped status release and the reply
      // clear, so a canceller that cleared only the timer handles leaves a stale
      // `settledModelStatus` the render gate re-admits with no timer left to
      // release it (the round-2 post-teleport stick). Release the status and the
      // flow ownership here. The deps stay `[]`: a `useState` setter + ref writes
      // are stable, so there is no callback-identity churn / re-render-loop
      // surface (AGENTS.md #523).
      modelStatusRef.current = undefined;
      setSettledModelStatus(undefined);
      flowOwnsExpressionRef.current = false;
    }, []);

    // Spec #3293 ST-3 round 3 (P-1) — the teleport timer's OWN canceller, distinct
    // from `clearTimer` (the hold canceller). A teleport entry calls this first so
    // a re-entrant teleport cannot leave an orphaned release behind, and the
    // unmount cleanup calls it beside `clearTimer`. `clearTimer` NEVER touches
    // `teleportTimerRef`: a hold cancellation must not end a live teleport.
    const clearTeleportTimer = useCallback(() => {
      if (teleportTimerRef.current) { clearTimeout(teleportTimerRef.current); teleportTimerRef.current = null; }
    }, []);

    // #2918 ST-8 (R-9) — the ONE shipped hold REPLY clear (the exact block the
    // success/error/watchdog holds run), extracted so every hold-cancelling path
    // runs the SAME gate: `clearReplyOrDefer` keeps a reply that is being read
    // until protection ends (the unchanged R-4 contract). A teleport calls it too,
    // so a cancelled hold's bubble is never stranded on screen.
    const clearHeldReply = useCallback(() => {
      clearReplyOrDefer(() => {
        setStreamingMessage(null);
        hideMessage();
      });
    }, [clearReplyOrDefer, hideMessage]);

    const playAnim = useCallback((anim: FredoAvatarState) => {
      // #3283 ST-2 — a state change writes ONLY the resolved state. A same-value
      // write is a React no-op and the renderer's push effect never re-fires, so
      // re-applying the state the entity already holds CONTINUES the running
      // performance (R11) instead of restarting it.
      setCurrentAnim(anim);
    }, []);

    // #2854 — a teleport OWNS the expression while in flight; a status flow must
    // never clobber the leaving/arriving motion (teleport timing + the
    // `isTeleportingRef` guard remain intact).
    const playFlowAnim = useCallback((anim: FredoAvatarState) => {
      if (isTeleportingRef.current) return;
      playAnim(anim);
    }, [playAnim]);

    // Spec #3293 ST-3 round 3 (P-2) — the flag⟺timer invariant, made readable at
    // EVERY read site (the `ask`/`askWithAudio` guard and `runGeneration`). P-1's
    // timer ownership is the fix; this is the belt that makes a stuck latch
    // SELF-HEALING: a true `isTeleportingRef` with no pending teleport timer is
    // unrepresentable — the read releases it and reports NOT teleporting, so a
    // latched flag can never suppress every subsequent turn. A true flag WITH a
    // live teleport timer is a real, bounded (~0.9 s) teleport and stays suppressed.
    const teleportInFlight = useCallback((): boolean => {
      if (!isTeleportingRef.current) return false;
      if (teleportTimerRef.current !== null) return true;
      console.log('[companion] releasing a stuck teleport flag — no pending teleport timer');
      isTeleportingRef.current = false;
      pendingDestRef.current = null;
      playAnim('idle');
      setState('idle');
      return false;
    }, [playAnim, setState]);

    // #2854 AC4 — every LLM-bound status carries a bounded watchdog. It clears on
    // the first token / done / error path / unmount (the same single-`setTimeout`
    // pattern as `timerRef`), so a dropped stream can never leave thinking/joking
    // stuck.
    const clearWatchdog = useCallback(() => {
      if (watchdogRef.current) { clearTimeout(watchdogRef.current); watchdogRef.current = null; }
    }, []);

    // #2917 r3 (FIX-4r3) — the greeting beat's single clear (same shape as
    // `clearWatchdog`). The ref is nulled after clearing so a re-arm is clean.
    const clearGreetingBeat = useCallback(() => {
      if (greetingBeatTimerRef.current) { clearTimeout(greetingBeatTimerRef.current); greetingBeatTimerRef.current = null; }
    }, []);

    const startWatchdog = useCallback(() => {
      clearWatchdog();
      watchdogRef.current = setTimeout(() => {
        watchdogRef.current = null;
        isGeneratingRef.current = false;
        // #2893 ST-7 (R-1.4) — the watchdog is the backstop for a skill-pending
        // generation whose pushed reply never arrives (bridge unmounted, resolver
        // threw): clear the pending/settled flags so the generation can never stay
        // stuck and a later stale push is dropped.
        generationSettledRef.current = true;
        skillPendingRef.current = false;
        setIsStreaming(false);
        flowOwnsExpressionRef.current = false;
        // #2918 ST-5 (R-9) — the watchdog is a terminal path: release the
        // turn-scoped model status so a stale hold can never survive it.
        setSettledModelStatus(undefined);
        playAnim('idle');
        setState('idle');
        // #2883 ST-6 (R-4.1, the ONE hide gate) — a watchdog that comes due while
        // the reply is being read must NOT take the reply away. The expression and
        // the busy flag still settle; only the MESSAGE clear is deferred until
        // protection ends (then it runs on a fresh grace — R-4.2).
        clearReplyOrDefer(() => {
          setStreamingMessage(null);
          hideMessage();
        });
        // #2892 ST-4 (REQ-5) — a settle is a settle: if a bar send was accepted
        // while this generation was in flight, it dispatches now (exactly once),
        // even on the watchdog path (never a silent drop).
        drainSendQueueRef.current();
      }, SAFETY_TIMEOUT_MS);
    }, [clearWatchdog, playAnim, setState, hideMessage, clearReplyOrDefer]);

    // Sync position changes from the host (initial placement / external teleport)
    useEffect(() => {
      setDisplayPos({ x: x ?? 0, y: y ?? 0 });
    }, [x, y]);

    // Prefer the live streaming message; fall back to context message.
    // Strip any model control tokens that may leak through (e.g. <end_of_turn>).
    // Computed HERE (above the reply-part/seat effects) so the card-presence
    // predicate below is the SAME one `SpeechBubble` mounts its card under
    // (`message || children`), and still above every hook and the surface gate.
    const displayMessage = (streamingMessage ?? message)
      ?.replace(/<end_of_turn>|<start_of_turn>/g, '').trimEnd() || null;

    // Spec #3465 ST-3 — the reply part the stacked overlay box is built from: the
    // response SpeechBubble card (240 × 120 base) or the 208 × 268 Tic-Tac-Toe
    // card, `null` when neither card is on screen. Keyed on presence (never a
    // fresh object per render), so the seat recomputes when a card appears or
    // leaves and on resize — never in a loop (AGENTS.md #523).
    const hasReplyCard = displayMessage != null;
    const overlayReplyPart = useMemo(
      () =>
        showTicTacToe
          ? { width: OVERLAY_GAME_CARD_W, height: OVERLAY_GAME_CARD_H }
          : hasReplyCard
            ? { width: REPLY_BASE_W, height: REPLY_BASE_H }
            : null,
      [showTicTacToe, hasReplyCard],
    );

    // Spec #3383 ST-3R-8 / #3465 ST-2/ST-3 — the COMPANION-OVERLAY window keeps
    // its avatar at the reply-aware top-left seat of the stacked column. The host
    // derives the window origin from the REPORTED seat (`avatarSeatX`/`avatarSeatY`)
    // so the avatar's screen anchor stays fixed as the box grows around it. The
    // reply part (normal reply 240 × 120, game card 208 × 268, or `null`) moves
    // the seat down by its 22 px offset + height; presence/resize recompute it.
    useEffect(() => {
      if (surface !== 'overlay' || !isCompanionOverlayWindow()) return;
      const applySeat = () => {
        const seat = overlayAvatarSeat({ reply: overlayReplyPart });
        setDisplayPos((previous) =>
          previous.x === seat.x && previous.y === seat.y ? previous : seat,
        );
      };
      applySeat();
      window.addEventListener('resize', applySeat);
      return () => window.removeEventListener('resize', applySeat);
    }, [surface, overlayReplyPart]);

    // Respond to context animState (message show -> 'talk', hide -> 'idle').
    // Ignore during an active teleport sequence.
    //
    // #2854 sync guard: a flow-owned expression (thinking/joking/happy) must NOT be
    // clobbered by the context broadcast. `talk` is honored ONLY when a context
    // message is actually present (message-driven talk, e.g. Home's showMessage);
    // `idle` is honored only when no flow owns the expression and no resting beat is
    // in flight (re-applying idle would clobber the beat) — `resting === 'idle'`
    // covers every drawn beat, not just the retired `'playful'` one (#3286).
    useEffect(() => {
      if (isTeleportingRef.current) return;
      if (animState === 'talk') {
        if (message != null) playAnim('talk');
        return;
      }
      if (animState === 'idle') {
        if (!flowOwnsExpressionRef.current && resting === 'idle') {
          playAnim('idle');
        }
      }
    }, [animState, message, resting, playAnim]);

    // #2917 r3 (FIX-4r3) — the BOUNDED welcome beat (message-keyed, NEVER
    // generation-scoped). A message OPEN or REPLACE (welcome → guide) re-arms the
    // beat; the message-clear de-asserts it. The resolver stays pure/synchronous
    // and time-free, so the timer lives here — the consumer that owns every other
    // timer. `greeting` is still suppressed by a live generation via the
    // resolver's own `streaming` rule, so this effect need not read `isStreaming`.
    // `setGreetingBeatActive(false)` on an already-false value is a React no-op.
    useEffect(() => {
      clearGreetingBeat();
      if (message == null) {
        setGreetingBeatActive(false);
        return;
      }
      setGreetingBeatActive(true);
      greetingBeatTimerRef.current = setTimeout(() => {
        greetingBeatTimerRef.current = null;
        setGreetingBeatActive(false);
      }, GREETING_BEAT_MS);
      return clearGreetingBeat;
    }, [message, clearGreetingBeat]);

    // Teleport sequence (fully timer-driven)
    const startTeleportIn = useCallback((dest: { x: number; y: number }) => {
      // #2918 ST-8 (R-9) — cancel any pending/orphaned hold BEFORE `timerRef` is
      // overwritten below: the cross-window `arrive` entry never called
      // `clearTimer`, so a pending reply hold would be orphaned (its release never
      // runs) — this releases the turn-scoped status so the teleport is
      // status-free. On the same-window out→in path this is an idempotent second
      // call (the out timer has already fired).
      clearTimer();
      // Spec #3293 ST-3 round 3 (P-1) — this entry owns the teleport timer: clear
      // any previous teleport release before arming this one.
      clearTeleportTimer();
      // Spec #3383 ST-3R-8 / #3465 ST-2/ST-3 — in the COMPANION-OVERLAY window the
      // avatar is anchored to the stacked column's reply-aware seat (8 + 80 + 22
      // + reply height + 14 at the floor; no reply ⇒ `(8, 8)`). The away overlay
      // inside a BUILT-IN window keeps the payload verbatim.
      const seat =
        surface === 'overlay' && isCompanionOverlayWindow()
          ? overlayAvatarSeat({ reply: overlayReplyPart })
          : dest;
      teleport(seat.x, seat.y);
      setDisplayPos(seat);
      playAnim('teleport-in');
      // Spec #3465 ST-3-R1 — the settle timer is armed by the `[teleportInSeq]`
      // effect below, NOT here: an imperative arm inside this callback was
      // cancelled by React.StrictMode's mount replay (the newly mounted
      // overlay's simulated unmount runs `clearTeleportTimer`) and never
      // re-armed, leaving the arrival stuck in `teleport-in` forever. Bumping
      // the token makes the effect re-run (and re-arm) after the replay.
      setTeleportInSeq((n) => n + 1);
    }, [clearTimer, clearTeleportTimer, teleport, playAnim, surface, overlayReplyPart]);

    // Spec #3465 ST-3-R1 — the ONE owner of the teleport-in settle timer.
    // Effect-owned so a React.StrictMode setup→cleanup→setup replay cancels and
    // RE-ARMS it (the pattern the composer settle-open below already uses).
    // Exactly one timer can be live: the setup clears any previous one first and
    // React runs the cleanup before every re-run; the settle still sets
    // `isTeleportingRef=false`, `pendingDestRef=null`, plays `idle` and settles
    // the context state, and the +50 ms gap and ANIM_DURATION are unchanged.
    useEffect(() => {
      if (teleportInSeq === 0) return;
      clearTeleportTimer();
      teleportTimerRef.current = setTimeout(() => {
        teleportTimerRef.current = null;
        isTeleportingRef.current = false;
        pendingDestRef.current = null;
        playAnim('idle');
        setState('idle');
      }, ANIM_DURATION['teleport-in'] + 50);
      return clearTeleportTimer;
    }, [teleportInSeq, clearTeleportTimer, playAnim, setState]);

    const startTeleportOut = useCallback((dest: { x: number; y: number }) => {
      clearTimer();
      // Spec #3293 ST-3 round 3 (P-1) — the out→in hand-off lives in the teleport
      // timer slot (never `timerRef`), so a hold cancellation cannot destroy it.
      clearTeleportTimer();
      // #2918 ST-8 (R-9) — the cancelled hold's REPLY clear must still happen: the
      // hold owns both the status release (`clearTimer`) and the bubble clear, so
      // the teleport runs the ONE hide gate too (otherwise the reply is stranded
      // on screen after the teleport).
      clearHeldReply();
      isTeleportingRef.current = true;
      pendingDestRef.current = dest;
      playAnim('teleport-out');
      setState('teleport-out');

      teleportTimerRef.current = setTimeout(() => {
        startTeleportIn(dest);
      }, ANIM_DURATION['teleport-out'] + 50);
    }, [clearTimer, clearTeleportTimer, clearHeldReply, playAnim, setState, startTeleportIn]);

    // Cross-window arrival: the host queued the destination once this window
    // became active — play the in motion here.
    const arrive = useCallback((dest: { x: number; y: number }) => {
      isTeleportingRef.current = true;
      startTeleportIn(dest);
    }, [startTeleportIn]);

    // Window leave: play the out motion, then let the host hide this window.
    const leaveWindow = useCallback((onSettled: () => void) => {
      clearTimer();
      // Spec #3293 ST-3 round 3 (P-1) — the leave release owns the teleport timer.
      clearTeleportTimer();
      isTeleportingRef.current = true;
      playAnim('teleport-out');
      setState('teleport-out');
      teleportTimerRef.current = setTimeout(() => {
        // Let the host hide the entity only after the animation finishes.
        isTeleportingRef.current = false;
        onSettled();
      }, ANIM_DURATION['teleport-out'] + 50);
    }, [clearTimer, clearTeleportTimer, playAnim, setState]);

    // Auto-return leave motion (the host owns the +50 ms settle timer and the
    // `confirmAutoReturn` broadcast; this only plays the leaving expression).
    const playLeave = useCallback(() => {
      playAnim('teleport-out');
    }, [playAnim]);

    // Ctrl+right-click — dispatch a teleport REQUEST for THIS window at the
    // clicked position. The host owns the window-level gesture listener; this is
    // the dispatch it invokes (the entity owns the avatar box used for clamping).
    const requestTeleport = useCallback((clientX: number, clientY: number) => {
      // Spec #3465 ST-3 — apps-only teleport: this window's own label must be an
      // application window. At home (`main`) or the overlay the request is inert:
      // no binding record, no emit and no local animation — Fredo stays home.
      const label = readHostingWebviewId();
      if (!isTeleportDestinationLabel(label)) return;
      // #2853 ST-3: a teleport request is a companion interaction — reset the idle timer.
      notifyInteraction();
      // Clamp using the avatar's REAL rendered width AND height (never the old
      // 80x80 frame) so the full sm figure stays on-screen at every edge.
      const target = computeTeleportTarget(clientX, clientY, getAvatarSize());

      // Spec #3293 ST-2 (AC-3) — the teleport WRITES the binding. The gesture is
      // raised in the DESTINATION window (the payload's `toWindow` is this
      // window's own identity), so this window is the authority that records what
      // it landed on: `app-<id>` / `installed-<id>` / `terminal` / `doom` derive
      // their app from their own label (the host does that), while `main` hosts
      // MANY apps, so its app comes from the landing-point resolution over THIS
      // window's frames. A refusal is TYPED and surfaces ONE sentence on the reply
      // surface + the single polite region; it never clears the previous binding
      // (the host leaves it byte-identical).
      if (IS_TAURI) {
        const size = getAvatarSize();
        void recordTeleportBinding(label, {
          x: target.x + size.width / 2,
          y: target.y + size.height / 2,
        })
          .then((outcome) => {
            if (outcome !== null && outcome.kind === 'refused') {
              // The typed-signal channel, reached through a ref because the
              // teleport path is declared before it (ONE channel, no duplicate).
              surfaceNoticeRef.current(teleportRefusalReply(outcome.reason));
            }
          })
          .catch(() => {
            // The teleport itself must still run: recording the binding is the
            // AC-3 half, and a transport failure must not swallow the gesture.
          });
      }

      if (IS_TAURI) {
        // Broadcast to all webview windows (including this one)
        import('@tauri-apps/api/event')
          .then(({ emit }) => {
            emit('companion-teleport', { toWindow: label, x: target.x, y: target.y });
          })
          .catch((error) => {
            // A transport refusal is LOGGED, never an unhandled rejection; the
            // binding outcome above is the typed channel that surfaces to the user.
            console.warn('[companion] teleport broadcast failed', error);
          });
      } else {
        // Dev mode: local-only teleport
        startTeleportOut(target);
      }
    }, [startTeleportOut, getAvatarSize, notifyInteraction]);

    // ── LLM generation core (joke + command-bar ask) ──────────────────────────
    // #2871 — ONE shared streaming lifecycle for every entry point: the
    // avatar-click joke and the launcher command bar's `ask(text)`. It owns the
    // single-in-flight guard, the stale-token counter, the thinking→joking
    // expression flow, the 15 s watchdog, and the happy-hold settle. Extracted
    // from the former `askForJoke` so the joke path is behavior-identical.
    const runGeneration = useCallback((messages: LlmMessage[], withSkills = false, audioBase64?: string, screenTurn?: ScreenTurnExtras) => {
      console.log('[companion] runGeneration called — isTeleporting:', isTeleportingRef.current, 'isGenerating:', isGeneratingRef.current, 'withSkills:', withSkills, 'withAudio:', audioBase64 !== undefined);
      if (teleportInFlight() || isGeneratingRef.current) return;
      // #2892 ST-4 — a NEW generation owns the bubble: release any pending hold
      // timer (happy/error) left by the previous generation so a stale 5 s clear
      // can never take this reply away (the declared defect fix's guard belt).
      clearTimer();
      isGeneratingRef.current = true;
      // #2883 ST-6 (UI/UX `Dismissal protection`) — a NEW generation owns the
      // bubble: protection does not carry over, and a clear stashed by the previous
      // generation is dropped (it must never wipe this one).
      resetReplyProtection();
      // #2871 R-5.1 — stamp THIS generation. Any token/done from an earlier
      // generation carries a stale id and is dropped by the guards below.
      const gen = ++generationRef.current;
      // #2871 a11y — reset the captured reply text and announce the send ONCE
      // (never per token) when this generation came from the bar's `ask` path.
      generationTextRef.current = '';
      streamingTextRef.current = '💭 Working...';
      generationErroredRef.current = false;
      // #2918 ST-5 — a NEW generation owns the turn-scoped model status: drop the
      // previous turn's captured/asserted value (and release a hold whose timer
      // `clearTimer()` just cancelled) so it can never leak into this turn (R-9).
      modelStatusRef.current = undefined;
      setSettledModelStatus(undefined);
      // #2893 ST-7 — reset the skill bookkeeping for THIS generation.
      generationUsesSkillsRef.current = withSkills;
      skillPendingRef.current = false;
      generationSettledRef.current = false;
      if (announceGenerationRef.current) setA11yAnnouncement('Message sent to Fredo');
      firstTokenRef.current = false;
      setStreamingMessage('💭 Working...');
      setIsStreaming(true);
      // #2854 R-2a — the joke's LLM wait renders `thinking` (not `talk`). The
      // context state STAYS 'talk' as the presence/busy marker the #2853 `isInUse`
      // gate keys on (`animState === 'talk'`); the expression is flow-owned.
      flowOwnsExpressionRef.current = true;
      playFlowAnim('thinking');
      setState('talk');
      startWatchdog();

      // ── #2893 ST-7 — the shared per-generation callbacks ──────────────────
      const onToken = (token: string) => {
          // #2871 R-5.1 — a superseded generation's token must never be applied.
          if (gen !== generationRef.current) return;
          console.log('[companion] llm-token:', token.slice(0, 40));
          // #2854 R-2b — the first REAL token promotes the flow to `joking`; the
          // context state is intentionally untouched. (Empty/zero-token responses
          // skip `joking` — thinking -> happy -> idle.)
          if (!firstTokenRef.current && token.length > 0) {
            firstTokenRef.current = true;
            clearWatchdog();
            if (!isTeleportingRef.current) {
              playAnim('joking');
            }
          }
          // #2871 ST-1r (REQ-15) — accumulate SYNCHRONOUSLY off `streamingTextRef`,
          // never inside a `setStreamingMessage` updater. Both status placeholders
          // are replaced by the first real content token; the retry path emits
          // `⏳ Loading model...` through this same channel. Assigning the refs here
          // (before the state set) guarantees `onDone`/`onError` — which may run on
          // the same tick, e.g. `llm-error` → `finish()` — read a populated ref.
          const prev = streamingTextRef.current;
          const next = prev === '💭 Working...' || prev === '⏳ Loading model...'
            ? token
            : prev + token;
          streamingTextRef.current = next;
          generationTextRef.current = next;
          setStreamingMessage(next);
      };

      // #2918 ST-5 — capture the model-declared status. It is deliberately NOT
      // asserted here: the stream window stays scripted (`thinking` → first-token
      // `joking`), and the raw string is applied only at the success settle below,
      // allowlisted through `resolveReplyStatus`. The backend emits it BEFORE
      // `llm-done`; on the skill / plain-fallback paths it never arrives, so the
      // ref stays `undefined` (the default `happy`).
      const onStatus = (status: string) => {
          if (gen !== generationRef.current) return;
          modelStatusRef.current = status;
      };

      const onDone = () => {
          // #2871 R-5.1 — a superseded generation's completion must not settle
          // the current one.
          if (gen !== generationRef.current) return;
          // #2871 ST-1r — the transport routes an `llm-error`/invoke rejection to
          // `onError` and THEN calls `finish()` → this callback. That follow-up
          // must not settle again: doing so would re-play the success `happy` beat
          // after the error path already returned to idle.
          if (generationErroredRef.current) return;
          // #2893 ST-7 — a pushed skill reply already settled this generation, and
          // a skill-pending generation defers its settle until the push lands (the
          // watchdog is the backstop). Raw tool-call JSON was never a token, so
          // there is nothing to show here.
          if (generationSettledRef.current) return;
          if (skillPendingRef.current) return;
          generationSettledRef.current = true;
          skillPendingRef.current = false;
          console.log('[companion] llm-done received');
          isGeneratingRef.current = false;
          // Spec #3246 (R-1.3, UI/UX D-1) — the turn SETTLED: end the attached
          // region, unless this settle is an ask / pending confirmation (the
          // answer is still about the same area, so its subject must survive).
          if (shouldClearRegionOnSettle()) clearPendingRegion();
          // #2871 a11y (REQ-15 / DR-6) — announce the SETTLED reply ONCE, never per
          // token. `generationTextRef` is populated synchronously by `onToken`, so
          // the settle always reads the full reply (no updater-timing gap).
          if (announceGenerationRef.current && generationTextRef.current) {
            setA11yAnnouncement(generationTextRef.current);
          }
          // Spec #3293 ST-3 (R-4.4) — stamp the GROUNDED-APP RECEIPT: the app THIS
          // turn was actually grounded in. When it differs from the addressee the
          // target chip promised (a read genuinely fell back), ONE divergence
          // sentence replaces the reply announcement in the shipped single polite
          // region — once per generation, never per token. With ONE resolver the
          // two agree, so the shipped states stay silent (UI/UX D-1).
          const receipt = groundedTurnRef.current;
          if (receipt !== null) {
            setGroundedAppId(receipt.groundedAppId);
            if (receipt.groundedAppId !== receipt.addresseeAppId) {
              setA11yAnnouncement(companionGroundedDivergenceReply(receipt.groundedAppId));
            }
          }
          setIsStreaming(false);
          clearWatchdog();
          // #2871 ST-1r — clear the presence/busy marker UP-FRONT (the bar's
          // `isInUse` = talk || streaming) so the busy affordance clears on
          // completion rather than ~5 s later at the end of the happy hold. The
          // expression stays flow-owned, so the idle sync cannot clobber `happy`.
          setState('idle');
          // #2854 R-3a — completion renders the settled status through the EXISTING
          // 5 s hold (HAPPY_HOLD_MS; timing unchanged), then returns to idle.
          // `flowOwns` is released on that return.
          // #2918 ST-5 — the success settle asserts the model-declared status
          // (default `happy`, resolved + allowlisted by `resolveReplyStatus`) via
          // the resolver's `modelStatus` input, with the FLOW at base `idle`. The
          // resolver ranks a `happy` FLOW above `joking`/`thinking`/`playful`, so a
          // `happy` flow would mask a lower-ranked model status; base `idle` lets
          // the asserted status win. `resolveReplyStatus(undefined) === 'happy'`,
          // so a turn with no `llm-status` renders byte-identically to the shipped
          // `happy` settle.
          flowOwnsExpressionRef.current = true;
          playFlowAnim('idle');
          setSettledModelStatus(resolveReplyStatus(modelStatusRef.current));
          timerRef.current = setTimeout(() => {
            // #2892 ST-4 declared defect fix (REQ-7) — the same generation guard
            // the error hold below already has: a superseded generation's 5 s
            // timer must NEVER clear the NEW reply (interrupt / queue drain).
            if (gen !== generationRef.current) return;
            flowOwnsExpressionRef.current = false;
            // #2918 ST-5 — release the asserted model status on the SAME shipped
            // hold (no new timer): `undefined` → idle.
            setSettledModelStatus(undefined);
            playAnim('idle');
            setState('idle');
            // #2883 ST-6 (R-4.1, the ONE hide gate) — the shipped 5 s happy hold is
            // unchanged in VALUE; a reply being read when it comes due is kept, and
            // the clear runs when protection ends (fresh grace — R-4.2).
            clearReplyOrDefer(() => {
              setStreamingMessage(null);
              hideMessage();
            });
          }, HAPPY_HOLD_MS);
          // #2892 ST-4 (REQ-5) — this generation settled; dispatch the oldest
          // accepted send now (FIFO, exactly once). A queued dispatch supersedes
          // this settle visually and releases the timer just armed above.
          drainSendQueueRef.current();
      };

      // #2871 ST-1r — the typed error channel (distinct from success). Map the
      // RAW backend/IPC detail to a readable sentence, return the expression to
      // idle PROMPTLY (never a `happy` beat), announce the readable sentence once
      // (bar path only), then hold it briefly before clearing.
      const onError = (raw: string) => {
          if (gen !== generationRef.current) return;
          if (generationSettledRef.current) return;
          generationSettledRef.current = true;
          skillPendingRef.current = false;
          const readable = companionReplyErrorCopy(raw);
          isGeneratingRef.current = false;
          generationErroredRef.current = true;
          // Spec #3246 (R-1.3) — a FAILED turn is an ending: the region's subject
          // is not inherited by the next order.
          if (shouldClearRegionOnSettle()) clearPendingRegion();
          // #2918 ST-5 (R-9) — the error path NEVER asserts a model status: drop
          // any captured/asserted value so `error` can never be masked.
          modelStatusRef.current = undefined;
          setSettledModelStatus(undefined);
          clearWatchdog();
          setIsStreaming(false);
          // Both refs are assigned synchronously so the (follow-up) `onDone` and
          // any immediate read see the readable sentence, never the raw string.
          streamingTextRef.current = readable;
          generationTextRef.current = readable;
          setStreamingMessage(readable);
          if (announceGenerationRef.current) setA11yAnnouncement(readable);
          // #2917 ST-4 — the typed error channel renders `error` (the V frown +
          // down-brows in `--status.error` ink), flow-owned so the idle sync can
          // never clobber it, and held for the UNCHANGED `ERROR_HOLD_MS`. The hold
          // timer releases the flow ownership and returns the expression to idle.
          flowOwnsExpressionRef.current = true;
          playFlowAnim('error');
          setState('idle');
          timerRef.current = setTimeout(() => {
            // A newer generation (a subsequent send) owns the bubble now — the
            // stale error hold must never clear it.
            if (gen !== generationRef.current) return;
            // #2917 ST-4 — release the error expression on the UNCHANGED hold.
            // A teleport in flight owns the expression, so release ownership only
            // (the teleport's own settle already returns to idle).
            flowOwnsExpressionRef.current = false;
            if (!isTeleportingRef.current) playAnim('idle');
            // #2883 ST-6 (R-4.1, the ONE hide gate) — the shipped 8 s error hold is
            // unchanged in VALUE; a reply being read when it comes due is kept, and
            // the clear runs when protection ends (fresh grace — R-4.2).
            clearReplyOrDefer(() => {
              setStreamingMessage(null);
              hideMessage();
            });
          }, ERROR_HOLD_MS);
          // #2892 ST-4 (REQ-5) — an error settle also drains: a send accepted
          // during a failed generation must not be stranded.
          drainSendQueueRef.current();
      };

      // #2893 ST-7 — a VALIDATED skill selection (backend already validated it
      // against the registry). Mark the generation skill-pending: its settle now
      // waits for the deterministic pushed reply (or the watchdog). Raw tool-call
      // JSON is NEVER rendered — the thinking placeholder stays until the push.
      const onSkillCall = (_call: LlmSkillCall) => {
          if (gen !== generationRef.current) return;
          if (generationSettledRef.current) return;
          skillPendingRef.current = true;
          // #2917 ST-4 — a validated skill selection renders `working` (Fredo is
          // DOING something) until a settle path or the watchdog supersedes it:
          // `onDone`/the pushed reply set `happy`, `onError` sets `error`, and the
          // watchdog returns to idle — each replaces this flow-owned expression.
          playFlowAnim('working');
          // #2917 r2 (FIX-1) — stamp WHEN the entity observed the selection so a
          // same-dispatch pushed reply measures the bounded beat from here. `??=`
          // so a push-first listener order (which already stamped) never re-opens
          // the window. The settle owns the END of the beat — no timer here.
          workingSinceRef.current ??= Date.now();
          // #2893 ST-9 (R-1.4) — the watchdog backstop MUST be armed while this
          // generation waits for the pushed deterministic reply. A content /
          // reasoning token that preceded the tool call already cleared the
          // first-token watchdog (`onToken`), so re-arm the SAME shipped timer
          // here (no new timer, no value change); when it is still armed the
          // existing bound is left untouched. Without this, a skill-pending
          // generation that streamed ANY token before the selection could wait
          // forever for a reply that never arrives (bridge unmounted / a
          // throwing pusher) — the stuck-state the invariant forbids.
          if (watchdogRef.current === null) startWatchdog();
      };

      // #2918 ST-5 — ALL THREE entry points (the avatar-click joke, the bar's
      // typed `ask`, and the dictation/audio turn) route through the ONE structured
      // transport (`llmChatWithStatus`), which adds the `onStatus` channel on top of
      // the shipped token/done/error/skill channels. `options.offerSkills` selects
      // the shipped request shape (false for the joke, true for the skill-aware
      // typed/audio turns) and `options.audioBase64` attaches the captured clip.
      // The backend emits `llm-status` only on the structured path; on the skill and
      // plain-capability-fallback paths `onStatus` is never called, so the captured
      // status stays `undefined` (the default `happy`).
      // #3244 ST-4 — the injected pair rides the SAME structured transport: the
      // screenshot as the turn's single image attachment (mutually exclusive with
      // audio) and the injection facts as the turn's live receipt. The audio leg
      // wins when both are somehow present (one attachment per turn).
      const options: LlmChatWithStatusOptions = audioBase64 !== undefined
        ? { offerSkills: true, audioBase64 }
        : screenTurn !== undefined
          ? {
              offerSkills: withSkills,
              // Spec #3564 ST-5 — the screenshot attachment is ABSENT when the turn
              // has none (the installed host window's snapshot-only turn), never an
              // empty image part (G-413).
              ...(screenTurn.imageBase64 !== undefined
                ? { imageBase64: screenTurn.imageBase64 }
                : {}),
              injection: screenTurn.injection,
            }
          : { offerSkills: withSkills };
      console.log('[companion] calling adapterBridge.llmChatWithStatus');
      adapterBridge.llmChatWithStatus(messages, options, onToken, onDone, onStatus, onSkillCall, onError);
    }, [playFlowAnim, playAnim, setState, hideMessage, clearWatchdog, startWatchdog, resetReplyProtection, clearTimer, teleportInFlight]);

    // #2892 ST-4 (REQ-5/REQ-6) — dequeue-then-dispatch, exactly once. Whatever
    // generation just settled, if a send is waiting it becomes the current
    // generation here (the FIFO is entity-scoped and synchronous). Kept in a ref
    // so the settle callbacks inside `runGeneration` need no dependency edge back
    // to this callback (no cycle).
    drainSendQueueRef.current = () => {
      const queue = sendQueueRef.current;
      if (!queue) return;
      const next = queue.dequeue();
      if (!next) { setQueuedSendCount(0); return; }
      setQueuedSendCount(queue.size());
      announceGenerationRef.current = true;
      // #3120 ST-3 — the queued turn keeps its grounding payload across the wait.
      // Spec #3246 (R-1.6) — it keeps its PAIR and description too: a region turn
      // queued behind an in-flight generation is still region-scoped when it
      // drains (the subject lives on the pair). Every optional key is omitted
      // when absent, so a legacy send rebuilds the byte-identical legacy pair.
      const options: CompanionAskOptions = {
        ...(next.context !== undefined ? { context: next.context } : {}),
        ...(next.screen !== undefined ? { screen: next.screen } : {}),
        ...(next.description !== undefined ? { description: next.description } : {}),
        // Spec #3293 ST-3 round 3 (P-5) — a queued BOUND turn keeps the hosting it
        // was bound to, so its drained injection facts still name it.
        ...(next.bindingHostingId !== undefined ? { bindingHostingId: next.bindingHostingId } : {}),
        // Spec #3466 ST-3 — a queued bound turn keeps the catalogue it carried,
        // absent when the send carried none (G-413 absent-key rule).
        ...(next.catalogue !== undefined ? { catalogue: next.catalogue } : {}),
        // Spec #3508 ST-3 — a queued bound turn keeps its app-mode data, so the
        // drained turn emits the same app-mode message as an unqueued turn and
        // stamps the same receipt facts; absent when the send carried none.
        ...(next.appMode !== undefined ? { appMode: next.appMode } : {}),
      };
      const hasOptions = Object.keys(options).length > 0;
      runGeneration(
        buildCompanionTurnMessages(
          next.text,
          FREDO_CHAT_PERSONA,
          hasOptions ? options : undefined,
        ),
        true,
        undefined,
        screenTurnExtras(hasOptions ? options : undefined),
      );
    };

    // #2893 ST-7 — apply the deterministic app-open reply pushed by ST-6's
    // `useAppOpenRequests` hook to the SAME reply channel a streamed reply uses
    // (`streamingMessage` / `streamingTextRef` / the one polite live region). The
    // success kind settles with the shipped `happy` beat; every non-success kind
    // settles `idle` with the shipped `ERROR_HOLD_MS` hold — never a celebration.
    // Ref-guarded so a stale push (a settled/non-skill generation) is dropped.
    const applyAppOpenReply = useCallback((reply: AppOpenReply) => {
      if (!generationUsesSkillsRef.current) return;
      if (!isGeneratingRef.current || generationSettledRef.current) return;
      const gen = generationRef.current;
      generationSettledRef.current = true;
      skillPendingRef.current = false;
      isGeneratingRef.current = false;
      // Spec #3246 (R-1.3) — a pushed-skill settle is an ending too.
      if (shouldClearRegionOnSettle()) clearPendingRegion();
      // #2918 ST-5 — the pushed-skill settle is a terminal path (the skill path
      // never emits `llm-status`): release any turn-scoped model status.
      modelStatusRef.current = undefined;
      setSettledModelStatus(undefined);
      clearWatchdog();
      setIsStreaming(false);
      // Both refs assigned synchronously (same contract as the stream path).
      streamingTextRef.current = reply.text;
      generationTextRef.current = reply.text;
      setStreamingMessage(reply.text);
      if (announceGenerationRef.current) setA11yAnnouncement(reply.text);
      // Spec #3293 ST-3 (R-4.4) — the pushed-skill settle is a settle too: stamp
      // the receipt from the turn's own grounded facts (the push path returns before
      // `onDone`, so this is the only place it can be stamped for these turns).
      const receipt = groundedTurnRef.current;
      if (receipt !== null) {
        setGroundedAppId(receipt.groundedAppId);
        if (receipt.groundedAppId !== receipt.addresseeAppId) {
          setA11yAnnouncement(companionGroundedDivergenceReply(receipt.groundedAppId));
        }
      }
      setState('idle');
      // #2917 ST-4 — the pushed-skill settle is flow-owned: the idle sync must
      // never clobber the beat (or the settle expression it hands off to).
      flowOwnsExpressionRef.current = true;

      // #2917 r2 (FIX-1) — the deterministic push can arrive in the SAME event
      // dispatch as the skill selection (RC-1), so `working` would otherwise be
      // superseded before it ever paints. Render `working` for a bounded window
      // first, then run the shipped settle block. The reply TEXT already landed
      // synchronously above — only the expression is sequenced.
      const alreadyWorking = workingSinceRef.current !== null;
      const observedAt = workingSinceRef.current ?? Date.now();
      workingSinceRef.current = observedAt;
      if (!alreadyWorking) playFlowAnim('working');
      const remaining = Math.max(0, WORKING_BEAT_MS - (Date.now() - observedAt));

      // ONE owner of the beat→settle hand-off; cleared by `clearTimer`.
      workingBeatTimerRef.current = setTimeout(() => {
        workingBeatTimerRef.current = null;
        // A queued/new generation supersedes the beat (the same generation guard
        // the shipped settle blocks already carry).
        if (gen !== generationRef.current) return;
        workingSinceRef.current = null;
        if (reply.kind === 'success') {
          flowOwnsExpressionRef.current = true;
          playFlowAnim('happy');
          timerRef.current = setTimeout(() => {
            if (gen !== generationRef.current) return;
            flowOwnsExpressionRef.current = false;
            playAnim('idle');
            setState('idle');
            clearReplyOrDefer(() => {
              setStreamingMessage(null);
              hideMessage();
            });
          }, HAPPY_HOLD_MS);
        } else {
          // #2917 ST-4 — a non-success pushed reply renders `error` (flow-owned,
          // held for the UNCHANGED `ERROR_HOLD_MS`), exactly like the typed error
          // channel — never a bare `idle` that reads as "nothing happened".
          flowOwnsExpressionRef.current = true;
          playFlowAnim('error');
          timerRef.current = setTimeout(() => {
            if (gen !== generationRef.current) return;
            flowOwnsExpressionRef.current = false;
            if (!isTeleportingRef.current) playAnim('idle');
            clearReplyOrDefer(() => {
              setStreamingMessage(null);
              hideMessage();
            });
          }, ERROR_HOLD_MS);
        }
      }, remaining);

      // #2892 ST-4 (REQ-5) — the pushed-skill settle is a terminal path too:
      // drain any send accepted while this generation was in flight (synchronous;
      // a drained send supersedes the beat via the generation guard/clearTimer).
      drainSendQueueRef.current();
    }, [clearWatchdog, playFlowAnim, playAnim, setState, hideMessage, clearReplyOrDefer]);

    // Register this entity as the active reply receiver (mirrors the
    // `askActiveCompanion` registry above; exactly ONE entity per window is active
    // at a time). The bridge no-ops safely when nothing is mounted.
    useEffect(() => registerAppOpenReplyPusher(applyAppOpenReply), [applyAppOpenReply]);

    // #2871 — avatar-click joke: shared persona + a random topic prompt. It does
    // NOT announce into the live region (only a bar send does).
    const askForJoke = useCallback(() => {
      announceGenerationRef.current = false;
      runGeneration(buildJokeMessages());
    }, [runGeneration]);

    // #2871 R-1.1 — the launcher command bar's single-shot message. Uses the
    // general assistant persona (`FREDO_CHAT_PERSONA` — no joke instruction), ONE
    // fresh user turn (no transcript/memory), streamed into THIS entity's
    // SpeechBubble. #2892 ST-4 — it NO LONGER silently no-ops while a generation
    // is in flight: the persisted disposition decides between queueing the send
    // (FIFO, auto-drained on settle) and a logical interrupt, and the return value
    // tells the caller exactly what was accepted (REQ-5/REQ-6/REQ-7/REQ-8).
    // #2893 ST-7 — this path is SKILL-AWARE (`llmChatWithSkills`): a validated
    // `open_app` selection is marked skill-pending and its settle is deferred until
    // the pushed deterministic reply lands (or the watchdog fires). The joke path
    // above stays on the unchanged `llmChat`.
    const ask = useCallback((text: string, options?: CompanionAskOptions): CompanionSendResult => {
      // #2871 a11y — mark this generation as the bar-send path so it announces
      // "Message sent to Fredo" + the settled reply in the live region.
      announceGenerationRef.current = true;
      // #2892 ST-4 (REQ-8) — a teleport owns the entity: there is no generation
      // and no settle to drain after, so the send is NOT accepted (the bar keeps
      // the text) rather than silently dropped. Spec #3293 ST-3 round 3 (P-2/P-3) —
      // the flag⟺timer invariant releases a stuck latch here, and a REAL teleport
      // is TYPED: the guard that knows surfaces the ONE existing sentence BEFORE
      // rejecting, so a suppressed turn is never silent (the composer keeps the
      // text; the sentence names why nothing was sent).
      if (teleportInFlight()) {
        surfaceNoticeRef.current(teleportRefusalReply('teleportInFlight'));
        return { outcome: 'rejected' };
      }

      const decision = resolveSendOutcome(sendDuringReply, isGeneratingRef.current);

      if (decision === 'queue') {
        const queue = sendQueueRef.current;
        if (!queue) return { outcome: 'rejected' };
        // REQ-5/REQ-6 — accept and wait, visibly; the settle handlers drain the
        // FIFO exactly once (synchronous dequeue before dispatch). #3120 ST-3 —
        // the grounding payload rides along with the queued turn.
        const result = queue.enqueue(text, options);
        setQueuedSendCount(queue.size());
        return result;
      }

      if (decision === 'interrupt') {
        // #2892 ST-4 declared defect fix (REQ-7) — supersede LOGICALLY: release
        // the in-flight generation's pending hold timer and invalidate its id so
        // its late tokens/callbacks and its 5 s happy timer can never mutate or
        // clear the NEW reply.
        clearTimer();
        generationRef.current += 1;
        isGeneratingRef.current = false;
      }

      // #3120 ST-3 — the ONE message builder: a bounded context prepends exactly
      // one grounding `system` message; without one this is the legacy pair.
      // #3244 ST-4 — a supplied pair adds ONE screen-context `system` message and
      // its screenshot becomes the turn's image attachment; the facts are derived
      // from the SAME inputs (R-4b) and ride the turn as its live receipt.
      runGeneration(
        buildCompanionTurnMessages(text, FREDO_CHAT_PERSONA, options),
        true,
        undefined,
        screenTurnExtras(options),
      );
      return { outcome: 'dispatched' };
    }, [runGeneration, sendDuringReply, clearTimer, setQueuedSendCount, teleportInFlight]);

    // #2897 ST-3 (REQ-5) — the model-audio dispatch entry. Runs ONE fresh turn
    // whose last user message carries the captured clip (the backend renderer
    // attaches the single `input_audio` part — NO transcript text is fabricated);
    // the reply streams on the same channels as `ask`. The audio turn cannot join
    // the TEXT FIFO, so an in-flight generation is superseded through the SAME
    // logical-interrupt path `ask` uses (never dropped, never a second route).
    // #2903 ST-2 (G-204 integration point) — the audio generation is started
    // SKILL-AWARE (`withSkills = true`): the registry is offered to the model, a
    // validated selection marks the generation skill-pending (the settle is
    // deferred), and the pushed deterministic reply is admitted by the
    // `generationUsesSkillsRef` gate in `applyAppOpenReply`. Starting it with
    // `false` (the #2897 shipped value) is exactly the reported bug: the push was
    // discarded and the bubble settled on prose that claimed the action.
    const askWithAudio = useCallback((clipBase64: string, options?: CompanionAskOptions): CompanionSendResult => {
      announceGenerationRef.current = true;
      // A teleport owns the entity: there is no generation to stream into, so the
      // clip is not accepted (the caller keeps the clip rather than losing it).
      // Spec #3293 ST-3 round 3 (P-2/P-3) — the flag⟺timer invariant releases a
      // stuck latch here too, and a REAL teleport surfaces the ONE existing
      // sentence so the audio path cannot silently keep its clip.
      if (teleportInFlight()) {
        surfaceNoticeRef.current(teleportRefusalReply('teleportInFlight'));
        return { outcome: 'rejected' };
      }

      if (isGeneratingRef.current) {
        clearTimer();
        generationRef.current += 1;
        isGeneratingRef.current = false;
      }

      // #3120 ST-3 — grounding is orthogonal to the voice path: the SAME builder
      // prepends the one system message, the user turn stays empty, and the clip
      // remains the turn's input (the backend attaches the single `input_audio`
      // part). No transcript is ever fabricated.
      runGeneration(
        buildCompanionTurnMessages('', FREDO_CHAT_PERSONA, options),
        true,
        clipBase64,
      );
      return { outcome: 'dispatched' };
    }, [runGeneration, clearTimer, teleportInFlight]);

    // ── #3120 (rework) ST-2 — the composer's turn target + submit ─────────────
    // The default target is the app Fredo is in front of (requested → topmost
    // frame at his landing point → this window's app → focused window → null);
    // an explicitly named SHOWABLE app in the instruction overrides it.
    const resolveBaseTargetApp = useCallback((): string | null => {
      const point = avatarRect
        ? {
            x: avatarRect.left + avatarRect.width / 2,
            y: avatarRect.top + avatarRect.height / 2,
          }
        : { x: displayPos.x + seatBox.width / 2, y: displayPos.y + seatBox.height / 2 };
      return resolveCompanionTargetApp({
        requestedAppId: requestedAppIdRef.current,
        windowAppId: readWindowAppId(),
        frames: measureAppFrames(),
        point,
        focusedAppId: readFocusedAppId(),
      });
    }, [avatarRect, displayPos.x, displayPos.y, seatBox]);

    const buildTurnTarget = useCallback(
      (baseAppId: string | null, text: string): CompanionTurnTarget => {
        const apps = readAppRefs();
        const namedId = text.trim() === '' ? null : resolveNamedAppMention(text, apps);
        const appId = namedId ?? baseAppId;
        const appName = appId === null
          ? null
          : (apps.find((application) => application.id === appId)?.name ?? null);
        return {
          appId,
          appName,
          // #3151 ST-2 — the grounding is the application-level projection, read
          // ON DEMAND for the resolved target; a turn for an unregistered app stays
          // ungrounded (never a stale payload).
          grounding: appId === null ? null : readCompanionGrounding(appId),
          // Re-naming the SAME app is not an override (R-3.5).
          explicit: namedId !== null && namedId !== baseAppId,
        };
      },
      [],
    );

    const composerTarget: CompanionTurnTarget = composerOpen
      ? buildTurnTarget(resolveBaseTargetApp(), '')
      : { appId: null, appName: null, grounding: null, explicit: false };

    // ── Spec #3243 ST-8 — the placement mint (AC-4's construction point) ───────
    //
    // A placement is "the instruction box open with a RESOLVED app target" (ST-1's
    // contract), so the mint is keyed on the TRANSITION into that pair — and the
    // clear on the transition away from it. This timing is the load-bearing half:
    //
    //   - Minting on a bridge subscription would leave `placementId` empty on
    //     EVERY real user-initiated turn, because the avatar click sets
    //     `composerOpen` and touches no bridge. A row asserting only "it is a
    //     string" would then pass a product no user can reach.
    //   - Minting unconditionally on `composerOpen` would make the ungrounded
    //     composer (`No app in front of Fredo`) carry an identity, which is the
    //     opposite defect: the published contract is `placementId === ''` when
    //     unplaced, and that value must stay REACHABLE for the row to test it.
    //
    // `composerTarget` is recomputed per render (the chip's own live resolution),
    // so the dependency is stated as two PRIMITIVES — never the object, whose
    // identity changes every render and would re-mint in a loop.
    const resolvedPlacementAppId = composerOpen ? composerTarget.appId : null;
    const resolvedPlacementAppName = composerOpen ? composerTarget.appName : null;
    useEffect(() => {
      if (resolvedPlacementAppId === null) {
        // Case 3 — the transition away from a resolved target: discard (AC-4).
        // Idempotent, so a StrictMode double effect cannot flap it. Spec #3246
        // (R-1.3) — a closed composer / ended placement also ENDS the region: no
        // subject survives the surface it was drawn for.
        clearPlacement();
        clearPendingRegion();
        return;
      }
      const live = readPlacement();
      if (live !== null) {
        // Case 1 — THE MOVE. A resolved-target change while the composer stays
        // OPEN re-scopes the live placement IN PLACE: the app the NEXT order
        // targets follows the move (R-3b / F-17), while the identity an in-flight
        // order was begun under is RETAINED (AC-3 — a move does not end a
        // placement, so the record stays readable and the ticker keeps naming the
        // original app).
        //
        // This case exists because `placeFredo` conflates scope with identity:
        // it sets `appId` AND rotates `placementId` in one operation, which is
        // the only way this effect could honour R-3b, and the reason a mid-flight
        // move used to orphan the flight.
        if (live.appId !== resolvedPlacementAppId) {
          // Spec #3246 (R-1.3) — a PLACEMENT CHANGE ends the region: the rect was
          // drawn inside the OLD app's frame and is not a rectangle of the new
          // one (the geometry is frame-anchored, R-3.1).
          clearPendingRegion();
          rescopePlacement(
            resolvedPlacementAppId,
            resolvedPlacementAppName ?? resolvedPlacementAppId,
          );
          return;
        }
        // Same app, still open: nothing to re-scope and NOT a new placement.
        return;
      }
      // Case 2 (the composer went false → true) and case 4 (a LATE resolution —
      // the composer is open, nothing is placed yet, and the app resolves a render
      // or two after open, because frames are measured post-mount): both MINT. A
      // new identity, always, including for the same app (R-4a) — and a
      // late-resolving open is grounded rather than left empty.
      placeFredo(resolvedPlacementAppId, resolvedPlacementAppName ?? resolvedPlacementAppId);
    }, [resolvedPlacementAppId, resolvedPlacementAppName]);

    // ── Spec #3243 ST-7/ST-8 — the speech sink's lifecycle ─────────────────────
    //
    // ONE sink per hosting entity (the `registerAppOpenReplyPusher` shape): a
    // stale unregister never detaches a newer sink. Registering on mount and
    // cancelling on unmount is what makes "no utterance outlives its surface"
    // true; the seam itself cancels on every supersede.
    useEffect(() => {
      const unregister = registerCompanionSpeechSink(createCompanionSpeechSink());
      return () => {
        cancelCompanionSpeech();
        unregister();
      };
    }, []);

    // The seam's own receipt, subscribed (not polled) — the reply surface stamps
    // it as the DOM mirror so a live probe can read the seam with no second
    // channel. `readCompanionSpeechReceipt` is the `getSnapshot`; the receipt
    // object is replaced only on a real change, so it is referentially stable.
    const speechReceipt = useSyncExternalStore(
      subscribeCompanionSpeech,
      readCompanionSpeechReceipt,
      readCompanionSpeechReceipt,
    );

    // ── Spec #3243 ST-8 — the order flight + the pending confirmation ─────────
    //
    // The flight is subscribed from the module store (not held in state): it must
    // survive the composer card's own unmount, and the DISPATCHER that writes it
    // lives in the Home tree. Reading it here is what lets the ticker keep naming
    // the ORIGINAL app after the user moved (AC-3).
    const orderFlight = useSyncExternalStore(
      subscribeOrderFlight,
      readOrderFlightState,
      readOrderFlightState,
    );
    // The Undo affordance's datum. Derived from the flight (whose `seq` advances
    // on every transition, including the settle that registers a record), so the
    // control appears at the settle and is REMOVED when the registry is emptied —
    // never rendered-but-disabled.
    const undoLabel = orderFlight === null || !canUndoOrder() ? null : peekOrderUndoLabel();
    // Spec #3295 R2-C — ONE undo handler for BOTH ticker seats (the overlay card
    // and the in-window seat). Written once here so the two surfaces cannot drift
    // into two expressions for the same control.
    const undoOrderForFlight = useCallback(() => {
      undoOrderExecution(orderFlight?.appName ?? '');
    }, [orderFlight]);
    // The pending confirmation's invocation. It lives in component state because
    // it is a DECISION DIALOG, not a durable record: R-6c's "leaving drops it"
    // is the placement ending, which unmounts this tree.
    const [pendingConfirmation, setPendingConfirmation] = useState<OrderInvocation | null>(null);
    const [pendingLabel, setPendingLabel] = useState('');
    // Spec #3243 ST-FP3 — the dialog's app name travels WITH the decision, never
    // read from the flight at render time. The flight can go away mid-choice (a
    // placement change), while the dialog survives in state: reading the name
    // from a null flight executed the change with `appName === ''`, and settled
    // as `Done - <label> in ` — the user confirmed a change in Wireframe and the
    // sentence named no app at all.
    const [pendingAppName, setPendingAppName] = useState('');

    // The dispatcher stores `needs-confirmation` in the flight and needs a way to
    // hand the INVOCATION to this tree (two React trees, one module store). It
    // publishes through a module-level subscription below.
    useEffect(() => subscribeOrderConfirmationRequest((request) => {
      setPendingConfirmation(request.invocation);
      setPendingLabel(request.label);
      setPendingAppName(request.appName);
    }), []);

    // ── #3244 ST-4 — the typed screen-unavailable signal (R-2c) ───────────────
    // A pair that cannot be produced must NOT become a blind turn. The signal
    // renders on the SAME reply surface a streamed reply uses (the shipped error
    // hold, never a celebration), stamped with its own generation so a later turn
    // supersedes it.
    const surfaceScreenUnavailable = useCallback((copy: string) => {
      const gen = ++generationRef.current;
      isGeneratingRef.current = false;
      generationSettledRef.current = true;
      skillPendingRef.current = false;
      modelStatusRef.current = undefined;
      setSettledModelStatus(undefined);
      clearTimer();
      clearWatchdog();
      setIsStreaming(false);
      streamingTextRef.current = copy;
      generationTextRef.current = copy;
      setStreamingMessage(copy);
      if (announceGenerationRef.current) setA11yAnnouncement(copy);
      flowOwnsExpressionRef.current = true;
      playFlowAnim('error');
      setState('idle');
      timerRef.current = setTimeout(() => {
        if (gen !== generationRef.current) return;
        flowOwnsExpressionRef.current = false;
        if (!isTeleportingRef.current) playAnim('idle');
        clearReplyOrDefer(() => {
          setStreamingMessage(null);
          hideMessage();
        });
      }, ERROR_HOLD_MS);
    }, [clearTimer, clearWatchdog, setState, playFlowAnim, playAnim, hideMessage, clearReplyOrDefer]);

    // The teleport path (declared above) reaches the typed-signal channel through
    // this ref — assigned every render, so it can never be a stale sink.
    surfaceNoticeRef.current = surfaceScreenUnavailable;

    // ── Spec #3246 C3 — the attached region + the gesture's entry checks ───────
    //
    // The store is SUBSCRIBED (not polled), and the value is filtered to the app
    // the card is aimed at: a region is a rectangle of ONE app's frame, so a
    // target that resolves to a different app must not inherit it.
    const pendingRegion = useSyncExternalStore(
      subscribePendingRegion,
      readPendingRegion,
      readPendingRegion,
    );
    const [regionPointing, setRegionPointing] = useState(false);
    const [regionFocusNonce, setRegionFocusNonce] = useState(0);
    const composerAppId = composerTarget.appId;
    const composerAppName = composerTarget.appName ?? composerTarget.appId ?? '';
    const attachedRegion: ScreenRegion | null =
      pendingRegion !== null && composerAppId !== null && pendingRegion.appId === composerAppId
        ? pendingRegion.region
        : null;

    /**
     * Render a region refusal on the reply surface. The ANNOUNCEMENT is ungated
     * on purpose (UI/UX §6): a refusal fired before any submit must still be
     * audible, so it goes to the ONE polite region directly as well as through
     * the shipped reply-surface channel.
     */
    const surfaceRegionRefusal = useCallback((copy: string) => {
      setA11yAnnouncement(copy);
      surfaceScreenUnavailable(copy);
    }, [surfaceScreenUnavailable]);

    /**
     * Why point mode cannot be entered right now, or `null`.
     *
     * `classifyRegionCapture` is the ONE precedence table (tier → mount → focus →
     * geometry). ENTRY has no geometry yet, so a nominal legal rectangle is
     * passed: every geometry branch is unreachable for it and the answer is
     * exactly "may an area of this app be pointed at at all?".
     */
    const regionEntryRefusal = useCallback(
      (): 'separateWebview' | 'notMounted' | 'notFrontmost' | 'belowMinimum' | null => {
        if (composerAppId === null) return 'notMounted';
        return classifyRegionCapture(
          { x: 0, y: 0, width: MIN_REGION_SIDE_PX, height: MIN_REGION_SIDE_PX },
          {
            origin:
              locateAppDescriptionSource(composerAppId)?.origin === 'installed'
                ? 'installed'
                : 'built-in',
            mounted: findInWindowAppRoot(composerAppId) !== null,
            webviewFocused: typeof document === 'undefined' ? false : document.hasFocus(),
          },
        );
      },
      [composerAppId],
    );

    /** The typed sentence for a refusal (the region copy source owns both). */
    const regionRefusalCopy = useCallback(
      (refusal: 'separateWebview' | 'notMounted' | 'notFrontmost' | 'belowMinimum' | null): string =>
        refusal === 'separateWebview'
          ? regionUnsupportedReply(composerAppName)
          : regionUnavailableReply(composerAppName),
      [composerAppName],
    );

    /**
     * UI/UX D-3 — the toggle is PRESENT whenever a placed app exists, and on an
     * `installed` target it refuses at press instead of entering a mode it cannot
     * run (a hidden toggle would make the refusal copy dead, and a disabled one
     * would be the banned dead control).
     */
    const toggleRegionPointing = useCallback(() => {
      if (regionPointing) {
        // Cancel. The ATTACHED area is untouched — C-7's "Nothing changed." is
        // true only because this path clears nothing.
        setRegionPointing(false);
        setA11yAnnouncement(regionCancelAnnouncement());
        return;
      }
      const refusal = regionEntryRefusal();
      if (refusal !== null) {
        // States 6/7 — NO mode is entered (`aria-pressed` stays false) and no
        // turn is dispatched; the typed sentence is the visible half.
        surfaceRegionRefusal(regionRefusalCopy(refusal));
        return;
      }
      setRegionPointing(true);
      setA11yAnnouncement(regionPointingEntryAnnouncement(composerAppName));
    }, [composerAppName, regionEntryRefusal, regionPointing, regionRefusalCopy, surfaceRegionRefusal]);

    /** A valid selection released: it becomes the subject of the next turn(s). */
    const commitRegionSelection = useCallback((region: ScreenRegion) => {
      if (composerAppId === null) return;
      commitPendingRegion(region, composerAppId);
      setRegionPointing(false);
      // The next act is the ORDER, so focus returns to the field.
      setRegionFocusNonce((nonce) => nonce + 1);
      setA11yAnnouncement(regionCommittedAnnouncement(composerAppName, region.width, region.height));
    }, [composerAppId, composerAppName]);

    /** The Clear control — the ONE explicit end the user asks for. */
    const clearRegionSelection = useCallback(() => {
      clearPendingRegion();
      setRegionPointing(false);
      setRegionFocusNonce((nonce) => nonce + 1);
      setA11yAnnouncement(regionClearedAnnouncement(composerAppName));
    }, [composerAppName]);

    const cancelRegionSelection = useCallback(() => {
      setRegionPointing(false);
      setA11yAnnouncement(regionCancelAnnouncement());
    }, []);

    const refuseRegionSelection = useCallback((copy: string) => {
      setRegionPointing(false);
      surfaceRegionRefusal(copy);
    }, [surfaceRegionRefusal]);

    /** A degenerate release: visible on the surface (§5 state 5) and announced once. */
    const announceRegionTooSmall = useCallback(() => {
      setA11yAnnouncement(regionTooSmallReply());
    }, []);

    // R-1.3 — an order that reaches a TERMINAL state ends the region's lifetime,
    // including when the reply had already settled while the order was running.
    // An ask / pending confirmation is not an ending (the user's answer is still
    // about the same area).
    const orderFlightSettledState = orderFlight === null ? null : orderFlight.state;
    useEffect(() => {
      if (
        orderFlightSettledState === 'done' ||
        orderFlightSettledState === 'failed' ||
        orderFlightSettledState === 'refused'
      ) {
        clearPendingRegion();
      }
    }, [orderFlightSettledState]);

    // Closing the composer ends the gesture (the attachment itself is cleared by
    // the placement effect, which sees the target go away).
    useEffect(() => {
      if (!composerOpen) setRegionPointing(false);
    }, [composerOpen]);

    const handleComposerSubmit = useCallback(async (text: string): Promise<CompanionSendResult> => {
      // Spec #3293 round 2 (ITEM 1) — the pre-dispatch read MUST NOT die silently.
      // A THROW and a PENDING promise are indistinguishable to the user: both used
      // to mean `ask()` never ran, no notice was surfaced and no span was written
      // (the composer had already cleared the text). The BOUNDED-AWAIT invariant is:
      // every await on this path has a timeout or a guaranteed-settling branch (the
      // capture/host seams own theirs, `captureTarget.ts`), and ANY remaining fault —
      // the synchronous resolver below included — lands here, is logged with its own
      // error, and surfaces ONE typed sentence on the shipped notice channel; the
      // receipt stays ABSENT.
      //
      // Spec #3293 ST-3 round 3 (P-3) — this callback now RETURNS `CompanionSendResult`
      // from EVERY branch, so the composer can keep the text on a non-accepted turn
      // instead of clearing it silently. No branch guesses WHY a rejection happened:
      // the rejecting site owns its sentence.
      const surfaceReadFault = (who: string, fault: unknown): CompanionSendResult => {
        console.error('[companion] screen-context turn failed before dispatch', fault);
        groundedTurnRef.current = null;
        setGroundedAppId(null);
        surfaceScreenUnavailable(screenReadFaultReply(who));
        return { outcome: 'rejected' };
      };
      let who = '';
      try {
        // Spec #3293 ST-3 (UI/UX D-1 / C-4) — the turn's addressee comes from the ONE
        // resolver the target CHIP renders, fed the SAME inputs (this text, the
        // geometry default, the host-owned binding). A mention wins for this turn
        // only; a whole binding grounds the turn in the bound hosting; a partial
        // binding routes through the SAME bound call, whose whole-key guard refuses it
        // as `boundTargetPartial` BEFORE any read or capture.
        const geometry = buildTurnTarget(resolveBaseTargetApp(), '');
        const addressee = resolveComposerAddressee(text, geometry, readCompanionBinding());

        // The receipt is the TURN's own fact: cleared at send, stamped at settle.
        groundedTurnRef.current = null;
        setGroundedAppId(null);

        // No target app: there is nothing to screen-read — the legacy/grounded turn.
        const appId = addressee.appId;
        if (appId === null) {
          return ask(text, undefined);
        }
        // A target app: compose its FRESH per-turn pair (R-3a) and carry it into the
        // ONE dispatch funnel. The pair, its description, and the injection facts are
        // produced by the run itself; an unavailable pair is a TYPED signal (R-2c),
        // never a blind turn.
        //
        // The DISPLAY name comes from the SAME projection the chip uses (the mention
        // branch carries its own; a binding names an id only), so a refusal sentence
        // and the chip can never disagree about what an app is called.
        const appName =
          ('appName' in addressee ? addressee.appName : null) ??
          readCompanionAppRefs().find((application) => application.id === appId)?.name ??
          null;
        who = appName ?? appId;
        const grounding = readCompanionGrounding(appId);
        const context = grounding ? { context: grounding } : undefined;
        // Spec #3246 (R-1.3) — READ the attached region at submit, never consume it:
        // it must still be there for the ask-answer turn (UI/UX D-1). It applies
        // only to the app whose frame it was drawn inside; a named target in the
        // instruction that resolves to ANOTHER app does not inherit it.
        const pending = readPendingRegion();
        const region =
          pending !== null && pending.appId === appId ? pending.region : undefined;
        // Spec #3293 ST-3 round 3 (P-5) — a BOUND turn carries the hosting it grounds
        // in, so the `companion.injection` span names the hosting that was read. An
        // unbound / mention / geometry turn carries none (`''` on the wire).
        const bindingHostingId =
          addressee.source === 'binding' ? addressee.binding.hostingId : undefined;
        // The BOUND leg reads the bound hosting (and refuses a partial key); the
        // mention/geometry legs take the shipped path. That path is NOT
        // "byte-unchanged": it used to park on an unbounded capture await and die
        // silently, which is what this round's bounded-await invariant replaces
        // (`captureTarget.ts`). Its SUCCESS shape is unchanged; its failure shape
        // is the typed signal below.
        const screenContext =
          addressee.source === 'binding' || addressee.source === 'partialBinding'
            ? await buildBoundTurnScreenContext(addressee.binding, region)
            : await buildTurnScreenContext(appId, region);
        if (screenContext.kind === 'unavailable') {
          // R-1b: an app with no resolvable description gets the description
          // sentence (ST-1's ONE copy source), NOT the screen sentence — the two
          // faults are different and must never share copy (G-505). The two
          // region reasons get the region copy source's own sentences (R-1.4 /
          // R-3.2): the submit-time BELT behind the gesture's commit-time brace.
          surfaceScreenUnavailable(
            screenContext.reason === 'unknownApp'
              ? appNoDescriptionReply(who)
              : screenContext.reason === 'regionUnsupported'
                ? regionUnsupportedReply(who)
                : screenContext.reason === 'regionUnavailable'
                  ? regionUnavailableReply(who)
                  : screenContext.reason === 'boundTargetPartial'
                    ? boundTargetPartialReply(who)
                    : screenContext.reason === 'boundInstanceGone'
                      ? boundInstanceGoneReply(who)
                      : `I can't read ${who}'s screen right now, so I won't guess. Open it and ask me again.`,
          );
          return { outcome: 'rejected' };
        }
        // Spec #3293 ST-3 (R-4.4) — record the turn's OWN grounded facts for the
        // receipt: the app the read ACTUALLY grounded in (from the resolved
        // description, not from the promise) plus the addressee the chip promised.
        // The two can differ only when a read genuinely fell back — which is the
        // one case the divergence sentence exists for.
        groundedTurnRef.current = {
          groundedAppId: screenContext.description.appId,
          addresseeAppId: appId,
        };
        // Spec #3466 ST-3 — the bound turn's declared action catalogue rides the
        // SAME agent-bridge facade: `query({ kind: 'catalogue' })` feeds the
        // catalogue into the ask options (a not-bound answer carries no catalogue
        // and leaves the key ABSENT, G-413).
        const bridge = agentBridgeFor(appId);
        const catalogueQuery = bridge.query({ kind: 'catalogue' });
        const catalogue =
          catalogueQuery.ok && catalogueQuery.kind === 'catalogue'
            ? catalogueQuery.catalogue
            : undefined;
        // Spec #3572 ST-3 — an INSTALLED-origin bound app declares its app mode in
        // its OWN document, so this webview's app-mode registry is empty for it: the
        // fresh installed read is awaited BEFORE the app-mode query so that query
        // resolves the declaration the read just registered through the ONE #3508
        // seam (an absent/invalid reply clears any previous installed declaration, so
        // no stale app mode survives a turn). The read settles on every branch
        // (never rejects) and is bounded by `INSTALLED_SNAPSHOT_TIMEOUT_MS` (4000 ms),
        // so an unavailable provider or a timeout leaves the turn with no `appMode`
        // key rather than blocking it. Built-in, mention, geometry, partial-binding
        // and home turns issue NO installed read and keep today's wire; the await
        // adds NO chrome (UI/UX D-5: `Motion/chrome: none`).
        const isInstalledTarget = locateAppDescriptionSource(appId)?.origin === 'installed';
        if (addressee.source === 'binding' && isInstalledTarget) {
          await readInstalledAppMode(appId);
        }
        // Spec #3508 ST-3 — the bound app's app-mode data is read ONLY on the
        // whole-binding leg (`source: 'binding'`): a mention, geometry, partial-
        // binding, unbound or home turn carries NO `appMode` key and the app-mode
        // query is not even issued for it. A `null` app-mode answer (the bound app
        // registered none) omits the key too (G-413).
        const appModeQuery =
          addressee.source === 'binding' ? bridge.query({ kind: 'app-mode' }) : undefined;
        const appMode =
          appModeQuery !== undefined && appModeQuery.ok && appModeQuery.kind === 'app-mode'
            ? appModeQuery.appMode ?? undefined
            : undefined;
        return ask(text, {
          ...(context ?? {}),
          screen: screenContext.pair,
          description: screenContext.description,
          ...(bindingHostingId !== undefined ? { bindingHostingId } : {}),
          ...(catalogue !== undefined ? { catalogue } : {}),
          ...(appMode !== undefined ? { appMode } : {}),
        });
      } catch (fault) {
        // The SYNCHRONOUS prelude (the resolver, the grounding/region reads) and any
        // fault from the bounded read both land here.
        return surfaceReadFault(who || (readCompanionBinding()?.appId ?? ''), fault);
      }
    }, [ask, buildTurnTarget, resolveBaseTargetApp, surfaceScreenUnavailable]);

    // #2883 ST-6 (R-4.1/R-4.2/R-4.3) — the surface protection handlers. The
    // pointer and the keyboard are tracked as SEPARATE sources, so focus inside the
    // reply protects it independently of the pointer (and vice-versa). They are
    // bound on the entity-owned surface wrapper below (the reply's AT + focus
    // scope) AND forwarded to the bubble through the plan-declared additive props.
    const handleReplyPointerEnter = useCallback(() => enterReplyProtection('pointer'), [enterReplyProtection]);
    const handleReplyPointerLeave = useCallback(() => leaveReplyProtection('pointer'), [leaveReplyProtection]);
    const handleReplyFocus = useCallback(() => enterReplyProtection('focus'), [enterReplyProtection]);
    const handleReplyBlur = useCallback(() => leaveReplyProtection('focus'), [leaveReplyProtection]);

    const handle = useMemo<CompanionEntityHandle>(() => ({
      surface,
      requestTeleport,
      teleportTo: startTeleportOut,
      arrive,
      leaveWindow,
      playLeave,
      ask,
      askWithAudio,
      surfaceNotice: surfaceScreenUnavailable,
      // TEST-ONLY — see the interface. Forces the stuck latch (flag true, no
      // pending teleport timer) so the P-2 belt's self-heal is a real measurement.
      // `clearTeleportTimer` nulls the slot first (no leaked timer); setting the
      // flag last leaves exactly the unrepresentable state the belt must recover.
      __forceStuckTeleportForTests: () => {
        clearTeleportTimer();
        isTeleportingRef.current = true;
      },
    }), [surface, requestTeleport, startTeleportOut, arrive, leaveWindow, playLeave, ask, askWithAudio, surfaceScreenUnavailable, clearTeleportTimer]);

    useImperativeHandle(ref, () => handle, [handle]);

    // Register this surface as THIS window's active entity so the host's
    // window-level listeners dispatch to it. Cleanup unregisters only if this
    // handle is still the active one (so a seat→overlay swap cannot be undone by
    // the departing surface's unmount).
    useEffect(() => registerActiveCompanionEntity(handle), [handle]);

    useEffect(() => () => {
      clearTimer();
      // Spec #3293 ST-3 round 3 (P-1) — the teleport timer is cleared BESIDE the
      // hold canceller (they are two owners now).
      clearTeleportTimer();
      clearWatchdog();
      clearGreetingBeat();
    }, [clearTimer, clearTeleportTimer, clearWatchdog]);

    // ── Click / double-click on avatar ─────────────────────────────────────────
    // Single click → ask for a joke AND open the instruction box; double-click →
    // open/close TicTacToe in the bubble.
    //
    // #3151 ST-2 (AC5 / R-5.5) — the instruction box's only pointer entry point.
    // The rail's `Ask` row (and the five nav providers that published open
    // requests) are deleted with the navigation engine, so the surviving avatar
    // click box is the ONE pointer opener. `openComposer()` is the context member
    // exported by `useCompanion()` (`CompanionContextValue.openComposer`) — NOT
    // the retired `requestCompanionComposerOpen` bridge. It only sets the transient
    // `composerOpen` flag, so the render gate (`surface === 'overlay' &&
    // composerOpen`) still keeps the composer off the home seat and out of a
    // non-hosting window (R-5.4 untouched; no extra surface guard needed).
    const handleSpriteClick = useCallback(() => {
      // #2853 ST-3: a click/double-click is a companion interaction — reset the
      // idle timer (covers both the joke and the TicTacToe toggle).
      notifyInteraction();
      console.log('[companion] avatar clicked — showTicTacToe:', showTicTacToe, 'clickTimer:', !!clickTimerRef.current);
      if (clickTimerRef.current) {
        // Second click within 250 ms → double-click → toggle game
        clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
        console.log('[companion] double-click → toggle TicTacToe');
        setShowTicTacToe((v) => {
          if (!v) setStreamingMessage(null);
          return !v;
        });
        return;
      }
      // Start timer; if no second click arrives, treat as single click
      clickTimerRef.current = setTimeout(() => {
        clickTimerRef.current = null;
        console.log('[companion] single-click fired — showTicTacToe:', showTicTacToe);
        if (!showTicTacToe) {
          askForJoke();
          // #3151 ST-2 (AC5) — the pointer opener, ADDED beside the shipped joke
          // (preserved, never replaced). One composer per click: the render gate
          // mounts exactly one `CompanionComposer`; a repeat request only bumps
          // `composerRequestSeq` to re-focus (never a second instance).
          openComposer();
        }
      }, 250);
    }, [askForJoke, openComposer, showTicTacToe, notifyInteraction]);

    // #2886 round 2 (F3) — ONE reporter for "a message surface is on screen".
    // The launcher consumes it to keep the app tiles mounted (and measurable) for
    // the whole reply display. Keyed on `displayMessage != null` — the exact
    // condition the surface exists under — and reports `false` on the transition
    // away and on unmount, so the tiles can never stay stuck on.
    const messageVisible = displayMessage != null;
    useEffect(() => {
      onMessageVisibilityChange?.(messageVisible);
      return () => {
        if (messageVisible) onMessageVisibilityChange?.(false);
      };
    }, [messageVisible, onMessageVisibilityChange]);

    // ── Surface-scoped render gate (#2870 ST-2b) ──────────────────────────────
    // `overlay` is the AWAY overlay: it renders only in the window that hosts
    // Fredo, only while the role is ON (`isVisible`) and he is not auto-hidden.
    // `seat` is the home seat — its consumer (the launcher slice) owns when to
    // render it, so this surface is never gated by `isHosting`, `isAutoHidden`,
    // or away.
    if (surface === 'overlay') {
      if (!isVisible || isAutoHidden || !isHosting) return null;
    }

    // Real rendered layout size for the bubble anchor + click box (offsetWidth/
    // offsetHeight — immune to the CSS transform animations on the wrapper).
    const { width: avatarWidth, height: avatarHeight } = getAvatarSize();

    // #2883 ST-6 — the plan-declared ADDITIVE bubble props (ST-4 attaches them to
    // the card). Passed only for the entity-owned reply: the wrapper-owned copy
    // (the pointer handlers are idempotent, and the mouse alone must be a no-op on
    // the welcome bubble / the game). The keyboard source lives on the wrapper.
    const surfaceProtectionProps: ReplySurfaceProtectionProps = replyOnScreen
      ? {
          onSurfaceEnter: handleReplyPointerEnter,
          onSurfaceLeave: handleReplyPointerLeave,
          onSurfaceFocus: handleReplyFocus,
          onSurfaceBlur: handleReplyBlur,
        }
      : {};

    // ── Spec #3295 R3-C (F-13) — the seat ticker's VIEWPORT placement ───────────
    // The record is PORTALLED to `document.body` (below), so it LEAVES `Home.tsx`'s
    // transformed desktop box — the stacking context that also holds the window
    // frames (round 2's defect: the anchor was `z-index: auto` in that context, so
    // a maximised frame painted over it). A portal has no containing block, so the
    // shipped `right: calc(100% + 12px)` cannot survive it: the anchor is placed
    // `position: fixed` from `avatarRect` — this entity's OWN transform-immune
    // viewport measurement, the same value `SpeechBubble` consumes, re-measured on
    // every commit plus `resize`/capture-phase `scroll` (`measureAvatarRect`), so a
    // moving avatar carries the row with no new measurement API.
    // Gated on a MEASURED rect: before the first measurement the row renders
    // NOWHERE — never at (0, 0).
    const seatTickerPlacement = avatarRect === null ? null : seatTickerRect(avatarRect, viewport);

    return (
      <>
        {/* #2871 a11y (REQ-15 / DR-6): the bubble is DECORATIVE to assistive tech —
            its streamed text is announced through the single polite live region
            below, so the reply can never double-announce per token. The wrapper is
            static (the seat bubble still positions against the consumer's
            `position: relative` slot).
            #2883 ST-6 (R-4.3 / a11y): while THIS entity's reply is on screen the
            wrapper becomes the reply's AT + focus scope — `aria-hidden` is dropped,
            and it is a named `role="region"` with `tabIndex={0}` so a screen-reader
            keyboard user can Tab straight to the reply and re-read it (and so
            keyboard focus protects it, R-4.3). The TicTacToe case keeps today's
            handling exactly (interactive board, no reply region), and the
            context-owned welcome bubble stays byte-identical (aria-hidden kept). */}
        <div
          data-testid="fredo-companion-surface"
          aria-hidden={showTicTacToe || replyOnScreen ? undefined : 'true'}
          role={replyOnScreen ? 'region' : undefined}
          aria-label={replyOnScreen ? "Fredo's reply" : undefined}
          tabIndex={replyOnScreen ? 0 : undefined}
          // Spec #3243 ST-7/ST-8 — the speech receipt's DOM mirror. Stamped from
          // the seam's OWN record (subscribed, never polled), so a live probe can
          // read the seam without a second channel. Present only while a receipt
          // exists: an absent attribute is a truthful "nothing was handed over",
          // where an empty string would read as a spoken empty sentence.
          {...(speechReceipt !== null
            ? {
                [COMPANION_SPOKEN_ATTR]: speechReceipt.text,
                [COMPANION_SPEECH_SEQ_ATTR]: String(speechReceipt.seq),
              }
            : {})}
          // Spec #3293 ST-3 (AC-4/R-4.4) — the GROUNDED-APP RECEIPT: the app THIS
          // settled turn was actually grounded in, stamped at settle and cleared at
          // send. An ABSENT key is the truthful "this turn grounded in no app" —
          // one meaning, never two. The leg is the turn's `structuredLegSource` on
          // its `companion.injection` span (never a third DOM hook).
          {...(groundedAppId !== null ? { [COMPANION_GROUNDED_APP_ATTR]: groundedAppId } : {})}
          onFocus={replyOnScreen ? handleReplyFocus : undefined}
          onBlur={replyOnScreen ? handleReplyBlur : undefined}
          onPointerEnter={replyOnScreen ? handleReplyPointerEnter : undefined}
          onPointerLeave={replyOnScreen ? handleReplyPointerLeave : undefined}
        >
          <SpeechBubble
            {...surfaceProtectionProps}
            // #2883 ST-4 — the band reaches the bubble (the launcher measured it
            // and ST-2 handed it to this entity). `undefined` ⇒ today's card.
            growth={replyBounds}
            // #2886 ST-2 — the measured avatar footprint; the bubble derives the
            // placement from it (never from the empty `fredo-companion-surface`
            // wrapper). `undefined` before the first measurement ⇒ today's card.
            avatarRect={avatarRect ?? undefined}
            positioning={surface === 'seat' ? 'absolute' : 'fixed'}
            message={showTicTacToe ? null : displayMessage}
            companionX={displayPos.x}
            companionY={displayPos.y}
            companionWidth={avatarWidth}
            companionHeight={avatarHeight}
            isStreaming={isStreaming && !showTicTacToe}
          >
            {showTicTacToe && (
              <TicTacToe
                onStreamingMessage={(msg) => {
                  // #2853 ST-3: game cells/streaming are companion interactions.
                  notifyInteraction();
                  setStreamingMessage(msg);
                }}
                onStartStreaming={() => {
                  notifyInteraction();
                  setIsStreaming(true);
                  // #2854 R-2c — the TicTacToe LLM wait renders `thinking`; `talk`
                  // stays the presence/busy marker (#2853 `isInUse`).
                  flowOwnsExpressionRef.current = true;
                  playFlowAnim('thinking');
                  setState('talk');
                  startWatchdog();
                }}
                onDoneStreaming={() => {
                  notifyInteraction();
                  setIsStreaming(false);
                  clearWatchdog();
                  // #2918 ST-8 (R-9) — cancel any pending reply hold before arming
                  // the game's TALK_HOLD (the `timerRef` overwrite would otherwise
                  // orphan a reply hold's release)…
                  clearTimer();
                  // …then re-assert the game's flow ownership, which `clearTimer`
                  // just released, so the preserved game expression still owns the
                  // wrapper. No other game behavior changes.
                  flowOwnsExpressionRef.current = true;
                  // Preserved 4 s hold; the expression is whatever the flow set (a
                  // terminal outcome replaces this hold with `happy` via onOutcome).
                  timerRef.current = setTimeout(() => {
                    flowOwnsExpressionRef.current = false;
                    setStreamingMessage(null);
                    playAnim('idle');
                    setState('idle');
                  }, TALK_HOLD_MS);
                }}
                onOutcome={() => {
                  // #2854 R-3b — ANY terminal outcome (X win / O win / draw) renders
                  // `happy` for the existing 4 s window, then idle. A teleport owns
                  // the expression while in flight — never cancel its timer or
                  // clobber its motion with the outcome hold.
                  notifyInteraction();
                  if (isTeleportingRef.current) return;
                  // Clear the pending onDoneStreaming hold so the two never fight.
                  clearTimer();
                  clearWatchdog();
                  flowOwnsExpressionRef.current = true;
                  playFlowAnim('happy');
                  timerRef.current = setTimeout(() => {
                    flowOwnsExpressionRef.current = false;
                    setStreamingMessage(null);
                    playAnim('idle');
                    setState('idle');
                  }, TALK_HOLD_MS);
                }}
              />
            )}
          </SpeechBubble>
        </div>

        {/* Spec #3295 R2-C (F-13) — the order RECORD in the default (in-window)
            shape. AC3/AC4 require a refusal to be user-observable, and the
            composer that used to hold this row mounts only on the away overlay,
            so in the seat a refusal left its sentence in the store and nothing on
            screen. It is mounted from the SAME flight subscription the overlay
            card reads (`orderFlight`), so it is independent of the reply-push
            generation gate — a refusal is visible in every shape.

            A SIBLING of the reply wrapper above, never a child: that wrapper is
            `aria-hidden` whenever no reply is on screen, and a durable record
            nested there would be invisible to assistive tech.

            Spec #3295 R3-C (F-13) — PORTALLED, and that is the fix, not a detail.
            Round 2 rendered this anchor in-flow inside the seat, i.e. inside the
            SAME stacking context as the window frames (`Home.tsx:282`'s
            `transform: translateZ(0)` desktop box) at `z-index: auto` — so a
            maximised frame painted over a DOM-correct row. The confirmation dialog
            had exactly that defect in round 1 and was fixed by being portalled;
            this is the second surface of the same class, so it takes the same
            mechanism rather than a second one. `position: fixed` + `ORDER_TICKER_SEAT_Z`
            (`max(frameZ) < 1300 < dialogZ`) put the record above every app frame
            while the dialog that must cover it still does.

            Placement: pinned BESIDE the avatar, on the LEFT, centred vertically —
            now derived from the entity's measured `avatarRect` instead of the lost
            seat-slot containing block (`seatTickerRect`). That side is derived, not
            chosen by eye — `SEAT_SIDES` is `['above', 'right', 'left']` and the seat
            passes `allowBelow: false` (`replySurfaceLayout.ts`), and
            `SpeechBubble`'s base card sits at `bottom: calc(100% + 10px tail)` plus
            a 10 px gap, i.e. the whole band directly ABOVE the avatar is the
            bubble's. So `left` is the last side the band can take, and a below-seat
            row would land on the command bar (the launcher's seat slot carries
            `mb="4"` and the bar follows). A seat near the viewport's edge is
            CLAMPED inside `REPLY_MARGIN`, never flipped into the bubble's band. */}
        {surface === 'seat' && orderFlight !== null && seatTickerPlacement !== null && (
          <Portal>
            <div
              data-testid={ORDER_TICKER_SEAT_ANCHOR_TESTID}
              style={{
                position: 'fixed',
                left: `${seatTickerPlacement.left}px`,
                top: `${seatTickerPlacement.top}px`,
                width: `${ORDER_TICKER_SEAT_WIDTH}px`,
                // The escape from the frames' stacking context, not a nudge: see
                // `ORDER_TICKER_SEAT_Z`'s contract.
                zIndex: ORDER_TICKER_SEAT_Z,
                // The row's full sentence lives in `title` while `lineClamp` clips
                // the paint, so hover must keep working (unchanged from round 2).
                pointerEvents: 'auto',
              }}
            >
              <OrderTicker
                orderFlight={orderFlight}
                undoLabel={undoLabel}
                onUndoOrder={undoLabel === null ? undefined : undoOrderForFlight}
              />
            </div>
          </Portal>
        )}

        {/* #2871 a11y — the ONE `role="status" aria-live="polite"` region for the
            companion reply (visually hidden). It holds a DISCRETE announcement set
            on send and on completion/error, never the per-token stream, so it can
            announce ONCE per event and never spam. */}
        <div
          role="status"
          aria-live="polite"
          data-testid="fredo-companion-live-region"
          style={{
            position: 'absolute',
            width: '1px',
            height: '1px',
            padding: 0,
            margin: '-1px',
            overflow: 'hidden',
            clipPath: 'inset(50%)',
            whiteSpace: 'nowrap',
            borderWidth: 0,
          }}
        >
          {a11yAnnouncement}
        </div>

        {/* Spec #3246 C3 — the point-at-a-region surface. A SIBLING of the
            composer (not a child) so its z-index 90 sits between app content and
            the card at 103, exactly as the design specifies. Mounted while the
            gesture is armed OR while an area is attached: `selected` renders the
            persistent frame + label, `selecting` takes the pointer. */}
        {surface === 'overlay' && composerOpen && composerAppId !== null && (regionPointing || attachedRegion !== null) ? (
          <RegionSelectionSurface
            appId={composerAppId}
            appName={composerAppName}
            mode={regionPointing ? 'selecting' : 'selected'}
            {...(attachedRegion !== null ? { region: attachedRegion } : {})}
            onCommit={commitRegionSelection}
            onCancel={cancelRegionSelection}
            onTooSmall={announceRegionTooSmall}
            onUnavailable={refuseRegionSelection}
          />
        ) : null}

        {/* #3120 (rework) ST-2 — the ONE teleport-attached instruction box. It is
            rendered ONLY on the hosting OVERLAY (the composer never mounts at the
            home seat, in a non-hosting window, or while auto-hidden), and it sits
            beside Fredo / the SpeechBubble by the pure placement decision. */}
        {surface === 'overlay' && composerOpen ? (
          <CompanionComposer
            surface="overlay"
            focusNonce={composerRequestSeq}
            avatarRect={avatarRect}
            avoidRect={avoidRect}
            viewport={viewport}
            target={composerTarget}
            onSubmit={handleComposerSubmit}
            onDismiss={closeComposer}
            // Spec #3243 ST-8 — the ONE existing announcement seam, exposed as a
            // prop. It routes into THIS entity's single polite live region: no
            // second region is created anywhere.
            onAnnounce={setA11yAnnouncement}
            // FAIL CLOSED: the gesture is offered only when voice is enabled and
            // Doom Mode is not suppressing it, and a reply is not in flight.
            // Spec #3383 ST-4 — the companion overlay offers NO mic: it holds no
            // voice grant there, so `voiceUsable={false}` (the shipped
            // false-capability path) removes the hold-to-talk promise entirely.
            // Spec #3502 ST-2 — the installed third-party app HOST window gets the
            // same fail-closed treatment: its named capability set grants no STT,
            // so no hold-to-talk promise is offered there either.
            voiceUsable={
              !isCompanionOverlayWindow() &&
              !isInstalledAppHostWindow() &&
              voiceEnabled &&
              !isPerformanceGateActive()
            }
            busy={replyInFlight}
            // The capture lifecycle, on the shipped `useVoiceDictation` hook — the
            // ONE speech path. `live` is the backend's own confirmation.
            capture={{
              start: () => {
                void startVoiceCapture('companion');
              },
              stop: () => {
                void stopVoiceCapture();
              },
              cancel: () => {
                void cancelVoiceCapture();
              },
              live: captureActive,
            }}
            // The ticker: the in-flight record, naming the app resolved at submit.
            orderFlight={orderFlight}
            // The Undo control's datum + handler. `undoLabel` is `null` when no
            // record remains, so the control leaves the tree with its record.
            undoLabel={undoLabel}
            onUndoOrder={undoLabel === null ? undefined : undoOrderForFlight}
          />
        ) : null}

        {/* ── Spec #3243 ST-5/ST-8 — the confirmation. **AC-7's last link.** ────
            Mounted here (where the flight is) so a composer re-render cannot tear
            an undecided confirmation down. `onConfirm` is wired to
            `confirmOrderExecution` — the ONLY non-test entry into `confirmOrder`,
            i.e. the user's own click. There is deliberately no keyboard path.
            Spec #3383 ST-4 — SUPPRESSED in the companion overlay: it holds no
            order-action grant there, so an order can never be confirmed from that
            surface (the control would only refuse). Spec #3502 ST-2 — SUPPRESSED
            in the installed-app HOST window for a BUILT-IN-target run (its named
            capability set grants no order-action command). Spec #3564 ST-6 — an
            INSTALLED-target pending run renders the dialog in the host window:
            its act leg rides the relay + beacon + `allow-installed-app-invoke`,
            all in the named 8-entry set, so no order-action command is needed;
            the suppression therefore holds only when the pending run's target is
            NOT an installed app (or there is no pending run). */}
        {isCompanionOverlayWindow() ||
        (isInstalledAppHostWindow() &&
          (pendingConfirmation === null ||
            locateAppDescriptionSource(pendingConfirmation.appId)?.origin !== 'installed')) ? null : (
          <OrderConfirmation
            invocation={pendingConfirmation}
            // ST-FP3 — the decision's OWN app name, never a read off the flight.
            appName={pendingConfirmation === null ? '' : pendingAppName}
            label={pendingLabel}
            onConfirm={() => {
              if (pendingConfirmation === null) return;
              confirmOrderExecution(pendingConfirmation, pendingAppName);
              setPendingConfirmation(null);
              setPendingLabel('');
              setPendingAppName('');
            }}
            onCancel={() => {
              cancelOrderExecution(pendingAppName, pendingLabel);
              setPendingConfirmation(null);
              setPendingLabel('');
              setPendingAppName('');
            }}
          />
        )}

        {/* Interactive avatar wrapper — real click box is the avatar's layout
            width AND height (sm = 80 wide x 100 tall). The wrapper carries the
            state + streaming marks and the APPLIED animation source
            (`data-avatar-anim`): `renderer` while the mixer owns whole-element
            motion, `css` on the poster / still / reduced-motion presentations,
            where `companion.css`'s keyframes are the only animator. Whole-element
            motion lives HERE on the wrapper — never inside the shared FredoAvatar.
            The node is NOT keyed: a state change never unmounts it (Spec #3283).
            For the overlay the wrapper is viewport-fixed at the host-supplied
            (x, y); at the launcher seat it is in-flow inside the consumer's slot. */}
        <div
          ref={(node) => {
            // Merge: the wrapper owns positioning/measurement, the parallax hook
            // needs the same node. The hook reads it lazily, so a replaced node is
            // picked up without rebinding listeners.
            wrapperRef.current = node;
            avatarParallaxRef.current = node;
          }}
          onClick={handleSpriteClick}
          data-state={displayAnim}
          data-avatar-anim={animationSource}
          data-streaming={isStreaming || undefined}
          // Spec #3383 ST-4 — the overlay does not advertise a gesture it does not
          // support: Ctrl+right-click teleport does not exist there (no
          // `core:event:allow-emit`), so the clause is dropped. Every other window
          // keeps the full title byte-identically.
          title={
            isCompanionOverlayWindow()
              ? 'Click to chat | Double-click to play Tic-Tac-Toe'
              : 'Click to chat | Double-click to play Tic-Tac-Toe | Ctrl+right-click to teleport'
          }
          aria-label={`Fredo companion -- ${displayAnim}`}
          className="fredo-companion-avatar"
          style={{
            position: surface === 'seat' ? 'relative' : 'fixed',
            ...(surface === 'overlay' ? { left: displayPos.x, top: displayPos.y } : {}),
            // Spec #3284 ST-2 — the box is THIS seat's declared entry, so the seat
            // paints 160×160 and the away overlay keeps 80×100 (AC5).
            width: seatBox.width,
            height: seatBox.height,
            zIndex: 100,
            pointerEvents: 'auto',
            cursor: isGeneratingRef.current ? 'default' : 'pointer',
          }}
        >
          <FredoAvatar
            size={seatBox.size}
            state={displayAnim}
            streaming={isStreaming}
            doomEngaged={doomEngaged}
            onRenderStatusChange={handleRenderStatusChange}
          />
        </div>
      </>
    );
  },
);

CompanionEntity.displayName = 'CompanionEntity';

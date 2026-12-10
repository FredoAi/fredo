/**
 * Spec #3120 (rework) ST-2 — the teleport-attached instruction composer.
 *
 * The ONE conversation surface: a compact card that opens adjacent to Fredo on
 * the teleport-in settle, auto-focuses its input, grounds the turn on the app it
 * is aimed at, and submits through the existing companion `ask` (the same
 * skill-aware dispatch funnel — never a second route). It is deliberately NOT a
 * chat panel: no transcript, no history, no persistence, and it adds NO
 * `aria-live` region and NO document-level key listener.
 *
 * Placement is the pure `computeComposerPlacement` decision (ranked
 * `above > right > left`, never `below`), so the card can never cover Fredo or
 * the visible SpeechBubble. The two bound QA hooks on the root
 * (`data-composer-placement`, `data-composer-clearance`) expose the measured
 * decision (F-166).
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Box, Icon, Text, chakra } from '@chakra-ui/react';
import { LuArrowUp, LuScan, LuX } from 'react-icons/lu';

import { readCompanionAppRefs } from '../../installed-apps/companionTargetRefs';
import { resolveNamedAppMention } from '../../companion/composerTarget';
import type { CompanionTurnTarget } from '../../companion/composerTarget';
import { isWholeBinding } from '../../app-intelligibility/companionBinding';
import type { CompanionBinding } from '../../app-intelligibility/companionBinding';
import { appLabel } from '../../app-intelligibility/boundTargetCopy';
import {
  readCompanionBinding,
  subscribeCompanionBinding,
} from '../../companion/companionBindingStore';
import {
  REGION_CLEAR_LABEL,
  REGION_TOGGLE_COPY,
  regionSizeLabel,
} from '../../app-intelligibility/regionCopy';
import type { ScreenRegion } from '../../app-intelligibility/regionSelection';
import type { ReplyAvatarRect, ReplyRect } from './replySurfaceLayout';
import {
  COMPOSER_H,
  COMPOSER_MAX_H,
  COMPOSER_W,
  ORDER_TICKER_ROW_H,
  REPLY_MARGIN,
  computeComposerPlacement,
  deriveAwayRegion,
} from './replySurfaceLayout';
import { AVATAR_SM } from '../fredo-avatar';
import {
  ORDER_HOLD_PENDING_CUE_MS,
  ORDER_HOLD_THRESHOLD_MS,
  isOrderFieldCancelled,
  orderSpaceWriteForVerdict,
  resolveOrderHoldKeyDown,
  resolveOrderHoldKeyUp,
} from '../../order/orderGesture';
import {
  STARTING_VOICE_INPUT_COPY,
  DICTATION_CANCELLED_ANNOUNCEMENT,
  MODEL_AUDIO_LISTENING_ANNOUNCEMENT,
} from '../../../applications/home/components/launcher/LauncherCommandBar';
import type { OrderFlight } from '../../order/orderFlight';
import type { OrderInvocation } from '../../order/orderActions';
// Spec #3293 ST-3 round 3 (P-3) — the composer keeps the text on a non-accepted turn.
import type { CompanionSendResult } from './companionDispatch';

// ── Bound DOM / copy (Architect's names block — consumed verbatim) ───────────

export const COMPANION_COMPOSER_TESTID = 'fredo-companion-composer';
export const COMPANION_COMPOSER_INPUT_TESTID = 'fredo-companion-composer-input';
export const COMPANION_COMPOSER_SUBMIT_TESTID = 'fredo-companion-composer-submit';
export const COMPANION_COMPOSER_TARGET_TESTID = 'fredo-companion-composer-target';
export const COMPANION_COMPOSER_DISMISS_TESTID = 'fredo-companion-composer-dismiss';

export const COMPANION_COMPOSER_ARIA_LABEL = 'Tell Fredo what to change';
export const COMPANION_COMPOSER_INPUT_LABEL = 'Instruction for Fredo';
export const COMPANION_COMPOSER_PLACEHOLDER = 'Tell Fredo what to change…';
export const COMPANION_COMPOSER_SUBMIT_LABEL = 'Send instruction';
export const COMPANION_COMPOSER_DISMISS_LABEL = 'Close instruction box';
export const COMPANION_COMPOSER_TARGET_PREFIX = 'for ';
export const COMPANION_COMPOSER_NO_TARGET_COPY = 'No app in front of Fredo';

// ── Spec #3293 ST-3 — the bound-scope badge's bound hooks ────────────────────
//
// The badge is the SECOND app claim on the context row (the target chip is the
// first): the chip names THIS turn's addressee, the badge names the STICKY binding
// the last successful teleport wrote. The discriminator is the PREFIX WORD, never
// the app name, so `for X` and `bound to X` can never be mistaken for one claim.
export const COMPANION_COMPOSER_BOUND_PREFIX = 'bound to ';
/** The badge's testid (the file's established testid convention — not a claim hook). */
export const COMPANION_COMPOSER_BOUND_TESTID = 'fredo-companion-composer-bound';
/**
 * The badge's DOM hook: the bound `hostingId`, present ONLY while a WHOLE binding
 * exists (`isWholeBinding`). An ABSENT key is the truthful "no whole binding" —
 * exactly the shipped `COMPANION_SPOKEN_ATTR` conditional-attribute pattern.
 */
export const COMPANION_BOUND_HOSTING_ATTR = 'data-companion-bound-hosting';

// ── Spec #3246 C3 — the region affordance's bound hooks ──────────────────────

/** The `Point at an area` toggle (the composer's region control). */
export const COMPANION_COMPOSER_REGION_TESTID = 'fredo-companion-composer-region';
/** The toggle's accessible name (the bound constant, not a private string). */
export const COMPANION_COMPOSER_REGION_LABEL = REGION_TOGGLE_COPY;
/** The attached area's badge (`240 × 180`, CSS px). */
export const COMPANION_COMPOSER_REGION_BADGE_TESTID = 'fredo-companion-composer-region-badge';
/** The icon-only Clear control (`Clear the selected area`, G-423). */
export const COMPANION_COMPOSER_REGION_CLEAR_TESTID = 'fredo-companion-composer-region-clear';
/**
 * The turn's screen-read scope on the composer root — ALWAYS present, so a
 * refused press leaves a readable `'app'` (the "no silent no-op" proof, §11).
 */
export const REGION_SCOPE_ATTR = 'data-region-scope';
/** The attached area's rect (`x,y,w,h` CSS px) — ABSENT when scope is `'app'`. */
export const REGION_RECT_ATTR = 'data-region-rect';

/**
 * The DOM hook's rect value: `x,y,w,h` in CSS px, ROUNDED for paint. The stored
 * region keeps its sub-pixel precision (the physical conversion starts from it);
 * no assertion may read equality between this and the receipt's physical rect
 * (UI/UX §11 — they are different units at dpr ≠ 1).
 */
export function regionRectHookValue(region: ScreenRegion): string {
  return [region.x, region.y, region.width, region.height]
    .map((value) => Math.round(value))
    .join(',');
}

// ── Spec #3243 ST-8 — the hold-Space gesture's own copy ──────────────────────
//
// The order field needs its OWN promise string, not the launcher bar's
// (`HOLD_AVAILABLE_PLACEHOLDER = 'search, or hold Space to dictate'`): the field
// is a bounded single row, so a 40-character promise would be ellipsised in the
// placeholder — the affordance would be invisible at the exact moment it is
// offered.
/** The gesture's promise. Short enough to paint inside the order field. */
export const COMPANION_COMPOSER_HOLD_PROMISE = 'Hold Space to speak';
/** The live-capture placeholder. `Listening…` is never used pre-capture. */
export const COMPANION_COMPOSER_LISTENING_PLACEHOLDER = 'Listening… release Space to finish';
/** The close control's name while a capture is live — it states BOTH effects. */
export const COMPANION_COMPOSER_CANCEL_DICTATION_LABEL = 'Cancel dictation and close';
/**
 * The visually-hidden description's `id`. The field's `aria-describedby` points
 * at it ONLY while the promise holds (mirroring the shipped
 * `fredo-command-hint-sr` shape: a description read once on focus, never a
 * second live region, and never present when the capability is absent).
 */
export const COMPANION_COMPOSER_HINT_SR_TESTID = 'fredo-companion-composer-hint-sr';
export const COMPANION_COMPOSER_HINT_SR_ID = 'fredo-companion-composer-hint';
/**
 * The field's capture state — the ONE structural reading of the gesture.
 *
 * `idle` is also the resting state, so the attribute is ALWAYS present (`idle`
 * is a claim too: "nothing is capturing"). A placeholder alone could not
 * distinguish `armed` from rest at all, which is what would weaken "no silent
 * capture" to "no silent LIVE capture".
 */
export const COMPANION_COMPOSER_CAPTURE_ATTR = 'data-order-capture';
export type CompanionOrderCaptureState = 'idle' | 'armed' | 'starting' | 'listening';

// ── Spec #3243 ST-8 — the order ticker + undo controls ──────────────────────
/**
 * The ticker ROW root. It is STATIC text in the accessibility tree, never a live
 * region: its appearance is not an announcement. Making it live "so the states
 * are easy to observe" would violate AC-3 on its own — the ONE polite region
 * stays `CompanionEntity`'s, and this row is the durable *record* of an order
 * (recognition over recall), not a notification.
 */
export const ORDER_TICKER_TESTID = 'fredo-order-ticker';
/**
 * The `data-order-state` attribute: the published states, read without parsing
 * prose — `running`, `needs-confirmation`, `done`, `failed`, `refused`, and
 * `needs-clarification` (Spec #3245 ST-2: the ask — Fredo asked which action was
 * meant and is waiting for the answer; the row text is the QUESTION itself, never
 * the `Working in <App>…` fallback, which would claim work while Fredo waits).
 */
export const ORDER_TICKER_STATE_ATTR = 'data-order-state';
/**
 * The app the ORDER runs in — the app resolved at SUBMIT, NOT the app the user
 * is in now. After a move the target chip names the new app while this keeps
 * naming the original one: two claims, one subject each (G-475b).
 */
export const ORDER_TICKER_TARGET_APP_ATTR = 'data-order-target-app';
/** The Undo control. REMOVED from the tree when its record is gone — never disabled. */
export const ORDER_UNDO_TESTID = 'fredo-order-undo';
/** `Undo <label>` — the control's own name, bound to the record's label. */
export function orderUndoLabel(actionLabel: string): string {
  return `Undo ${actionLabel}`;
}

/** Inner padding on the composer card (the textarea takes the rest). */
const COMPOSER_PAD = 4;
/**
 * The card's own inter-row gap (`gap="1"` = 4 px), charged once per present
 * extra row alongside `ORDER_TICKER_ROW_H`. A row painted but not charged here
 * is exactly the geometry that lets the card cover Fredo (Q23 / G-253).
 */
const COMPOSER_ROW_GAP = 4;

/**
 * Spec #3246 C3 — the card's height, DERIVED from the rows it actually paints
 * (G-253: never a nominal sum).
 *
 * The field's own text height plus one `ORDER_TICKER_ROW_H` row and one
 * `COMPOSER_ROW_GAP` per PRESENT extra row (the subject row and the order
 * ticker). A row painted but not charged here is the exact geometry that lays the
 * card out shorter than its content — the card then overlaps Fredo, which is what
 * Q23 exists to reject. Exported so the derivation is pinned directly rather than
 * through a computed-style read (jsdom has no layout).
 */
export function composerBoxHeight(input: {
  readonly textHeight: number;
  readonly hasSubjectRow: boolean;
  readonly hasTicker: boolean;
}): number {
  const extraRows = (input.hasSubjectRow ? 1 : 0) + (input.hasTicker ? 1 : 0);
  return (
    input.textHeight +
    COMPOSER_PAD * 2 +
    extraRows * ORDER_TICKER_ROW_H +
    extraRows * COMPOSER_ROW_GAP
  );
}

export interface CompanionComposerProps {
  readonly surface: 'seat' | 'overlay';
  /**
   * #3120 (rework) ST-2-R4 — the provider's `composerRequestSeq`. It advances on
   * EVERY open request, so the focus layout effect below re-runs per request (a
   * repeated `Ask` re-focuses the input instead of silently no-oping).
   */
  readonly focusNonce: number;
  readonly avatarRect: ReplyAvatarRect | null;
  /** The visible SpeechBubble rect (viewport px), or `null`. */
  readonly avoidRect: ReplyRect | null;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly target: CompanionTurnTarget;
  /**
   * Spec #3293 ST-3 round 3 (P-3) — the submit handler may RETURN a
   * `CompanionSendResult` (sync or async). A `rejected` result means the turn was
   * NOT accepted (a teleport owns the entity, the target app is unreadable, a null
   * queue…), so the composer keeps the text; `undefined`/`dispatched`/`queued`
   * behave exactly as before.
   */
  readonly onSubmit: (
    text: string,
  ) => void | CompanionSendResult | Promise<CompanionSendResult | void>;
  readonly onDismiss: () => void;
  /**
   * Spec #3243 ST-8 — the ONE existing announcement seam, exposed as a prop.
   *
   * This is NOT a second live region: it routes into
   * `CompanionEntity`'s single `role="status" aria-live="polite"` node, which
   * stays the only one in the tree. A gesture cue that needs announcing (the live
   * edge, a cancel) therefore has a channel that already exists — and the
   * composer becomes assertable without a DOM live region, because a test can
   * pass a stub and read the call.
   */
  readonly onAnnounce?: (text: string) => void;
  /**
   * Spec #3243 ST-8 — is voice capture genuinely usable right now?
   * `voiceEnabled && !isPerformanceGateActive()` and a capture can start. FAIL
   * CLOSED: when this is false the gesture does not arm AND the promise
   * (placeholder + `aria-describedby` description) is absent — a permanent
   * promise would claim a capability the field does not have.
   */
  readonly voiceUsable?: boolean;
  /**
   * Spec #3243 ST-8 — a companion reply generation is in flight. A hold must not
   * promise a capture while a reply owns the turn (the shipped precedence's
   * `busy` term).
   */
  readonly busy?: boolean;
  /**
   * Spec #3243 ST-8 — the capture lifecycle, owned by the caller.
   *
   * The composer renders the gesture's STATE; it does not own the microphone.
   * `start` is called once the hold crosses `ORDER_HOLD_THRESHOLD_MS`, `stop` on a
   * release that finalized, and `cancel` on every one of AC-2's three cancels.
   * Leaving this undefined keeps the field's pre-#3243 behaviour byte-identical
   * (no gesture, no capture attribute beyond `idle`).
   */
  readonly capture?: CompanionCaptureControls;
  /**
   * Spec #3243 ST-8 — the in-flight order record to render, or `null`.
   *
   * The composer renders it; it does not own it. The record lives in the
   * module-scoped `orderFlight` store because the DISPATCHER lives in the Home
   * tree while the composer lives here — two React trees, so a ref or local
   * state could not carry an order across that boundary (AC-3).
   */
  readonly orderFlight?: OrderFlight | null;
  /**
   * Spec #3243 ST-8 — activate the Undo control. Returns `true` when an undo
   * landed, so the surface need not poll the registry to decide what to say.
   */
  readonly onUndoOrder?: () => void;
  /** The newest undo record's label, for the control's accessible name. */
  readonly undoLabel?: string | null;
  /**
   * Spec #3246 C3 — the attached region for the CURRENT target, or `null`.
   *
   * Read from the module store by the entity (the ONE lifetime owner) and passed
   * down, so this component renders the subject without owning it. The badge, the
   * Clear control and the `data-region-*` hooks all derive from this one value.
   */
  readonly region?: ScreenRegion | null;
  /** Point mode is armed — the toggle reads `aria-pressed`. */
  readonly pointing?: boolean;
  /** Enter/leave point mode. The entity owns the entry checks and the copy. */
  readonly onTogglePointing?: () => void;
  /** Clear the attached area (the entity clears the store and announces C-5). */
  readonly onClearRegion?: () => void;
  /**
   * Spec #3383 ST-4 — is the region / screen-scope control offered in THIS window?
   *
   * Defaults to `true` (today's behaviour byte-identically). The companion
   * OVERLAY passes `false`: it holds no `capture_screen_region` grant, so the
   * toggle (and the attached-area badge/clear pair) is ABSENT rather than a
   * control that can only refuse. It is an ADDITIVE prop — no other caller
   * changes.
   */
  readonly regionControlAvailable?: boolean;
  /**
   * Bumped when the region surface commits: focus returns to the instruction
   * field (the next act is the order). A counter, not a boolean, so a second
   * commit re-focuses.
   */
  readonly inputFocusNonce?: number;
}

/** The order ticker's own copy for the `running` state (see `orderReply.ts` for the rest). */
export const ORDER_TICKER_WORKING_COPY = 'Working in {app}…';

/** Format the running ticker text with the ORIGINAL app's name. */
export function orderTickerWorkingText(appName: string): string {
  return ORDER_TICKER_WORKING_COPY.replace('{app}', appName);
}

/** The capture lifecycle the caller supplies (see `capture` above). */
export interface CompanionCaptureControls {
  /** Begin a capture for this order field. */
  start: () => void;
  /** The release finalized a live capture (the clip is committed). */
  stop: () => void;
  /** Discard — AC-2's three cancels. Must never dispatch and never write a space. */
  cancel: () => void;
  /** Has the backend confirmed the capture is live? (`stt:state.listening`) */
  readonly live: boolean;
}

/**
 * A synthetic footprint used only until the entity's first avatar measurement
 * lands (one commit). It sits near the bottom-right so the first paint is
 * on-screen and clear of the (equally unmeasured) avatar.
 */
function fallbackAvatar(viewport: { readonly width: number; readonly height: number }): ReplyAvatarRect {
  const width = AVATAR_SM.width;
  const height = AVATAR_SM.height;
  const left = Math.max(REPLY_MARGIN, viewport.width - width - REPLY_MARGIN * 2);
  const top = Math.max(REPLY_MARGIN, viewport.height - height - REPLY_MARGIN * 2);
  return { left, top, right: left + width, bottom: top + height, width, height };
}

/**
 * Spec #3293 ST-3 (UI/UX D-1 / C-4) — ONE precedence, TWO consumers.
 *
 * The composer's target CHIP and `handleComposerSubmit` MUST resolve the same
 * addressee from the same inputs. The chip is the promise, the turn is the fact, and
 * both sit on one 24 px row: two precedence functions would put contradictory
 * promises on that row (the chip naming the geometry app while the turn grounds in
 * the bound app).
 *
 * Precedence — and why each step is where it is:
 *
 *   1. `mention`  — an explicitly named application wins for THIS TURN ONLY. The
 *      binding is NOT mutated (R-4.3): the next turn is the binding's again.
 *   2. `binding`  — a WHOLE binding (`isWholeBinding`: non-empty `appId` AND
 *      non-empty `hostingId`) grounds the turn in the bound hosting (R-4.1/R-4.2),
 *      outranking the geometry default.
 *   3. `partialBinding` — a binding with an app but no window. It routes BOTH
 *      consumers through the SAME branch, and the bound read refuses it as
 *      `boundTargetPartial` BEFORE any read or capture (ONE guard, inside
 *      `buildBoundTurnScreenContext`) — so the chip can never promise an app the
 *      refusal does not name (R-4.6).
 *   4. `geometry` — no binding at all: the byte-unchanged shipped default
 *      (mention-or-`target.appId`, where `target` is the geometry resolution).
 */
export type ComposerAddressee =
  | { readonly source: 'mention'; readonly appId: string; readonly appName: string | null }
  | { readonly source: 'binding'; readonly appId: string; readonly binding: CompanionBinding }
  | { readonly source: 'partialBinding'; readonly appId: string; readonly binding: CompanionBinding }
  | { readonly source: 'geometry'; readonly appId: string | null; readonly appName: string | null };

export function resolveComposerAddressee(
  text: string,
  geometryTarget: CompanionTurnTarget,
  binding: CompanionBinding | null,
): ComposerAddressee {
  const apps = readCompanionAppRefs();
  const namedId = text.trim() === '' ? null : resolveNamedAppMention(text, apps);
  if (namedId !== null) {
    return {
      source: 'mention',
      appId: namedId,
      appName: apps.find((application) => application.id === namedId)?.name ?? null,
    };
  }
  // Widen to the guard's parameter type: the predicate's TRUE branch narrows to
  // `CompanionBinding`, so testing an already-`CompanionBinding` value would make
  // the FALSE branch `never` and hide the partial-key fields.
  const candidate: Partial<CompanionBinding> | null = binding;
  if (candidate !== null && isWholeBinding(candidate)) {
    return { source: 'binding', appId: candidate.appId, binding: candidate };
  }
  if (
    candidate !== null &&
    typeof candidate.appId === 'string' &&
    candidate.appId.trim() !== ''
  ) {
    return {
      source: 'partialBinding',
      appId: candidate.appId,
      binding: { appId: candidate.appId, hostingId: '' },
    };
  }
  return { source: 'geometry', appId: geometryTarget.appId, appName: geometryTarget.appName };
}

/**
 * The target chip's rendering of the resolved addressee.
 *
 * A concrete app id (mention / binding / partial binding) resolves its display name
 * through the SAME registry projection the badge uses, with the ONE `that app` belt
 * (`boundTargetCopy.ts` — never a raw id, never a second fallback). The geometry
 * branch keeps the shipped `for X` / `No app in front of Fredo` rendering
 * byte-identical.
 */
function addresseeChip(
  addressee: ComposerAddressee,
  apps: readonly { readonly id: string; readonly name: string }[],
): { appId: string | null; appName: string | null; copy: string } {
  if (addressee.source === 'geometry') {
    const { appId, appName } = addressee;
    if (appId === null || appName === null || appName.trim() === '') {
      return { appId, appName, copy: COMPANION_COMPOSER_NO_TARGET_COPY };
    }
    return { appId, appName, copy: `${COMPANION_COMPOSER_TARGET_PREFIX}${appName}` };
  }
  const appName =
    (addressee.source === 'mention' ? addressee.appName : null) ??
    apps.find((application) => application.id === addressee.appId)?.name ??
    appLabel(addressee.appId);
  return { appId: addressee.appId, appName, copy: `${COMPANION_COMPOSER_TARGET_PREFIX}${appName}` };
}

/**
 * Return focus to the landing application when the element focused before the
 * composer opened is gone. NEVER `body`: the target app frame, then any app
 * root, then the document root (a focusable, non-body fallback).
 */
function focusLandingApp(appId: string | null): void {
  if (typeof document === 'undefined') return;
  const escaped = appId === null ? null : appId.replace(/"/g, '\\"');
  const target = escaped === null
    ? null
    : document.querySelector<HTMLElement>(`[data-fredo-app-id="${escaped}"]`);
  const root = target ?? document.querySelector<HTMLElement>('[data-fredo-app-id]');
  const element: HTMLElement = root ?? document.documentElement;
  if (!element.hasAttribute('tabindex')) element.setAttribute('tabindex', '-1');
  element.focus();
}

export function CompanionComposer(props: CompanionComposerProps): React.ReactElement {
  const {
    surface, focusNonce, avatarRect, avoidRect, viewport, target, onSubmit, onDismiss,
    onAnnounce, voiceUsable = false, busy = false, capture,
    orderFlight, onUndoOrder, undoLabel,
    region = null, pointing = false, onTogglePointing, onClearRegion, inputFocusNonce = 0,
    regionControlAvailable = true,
  } = props;

  const [value, setValue] = useState('');
  // The textarea's content height (excludes the card padding). Resting
  // `COMPOSER_H - 2*COMPOSER_PAD` (56 px) before any input; capped so the field
  // is at most `COMPOSER_MAX_H - 2*COMPOSER_PAD` (152 px) and then scrolls
  // (UIUX-D3 / spec #3285 AC-1).
  const [textHeight, setTextHeight] = useState(COMPOSER_H - COMPOSER_PAD * 2);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const preOpenFocusRef = useRef<HTMLElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // The promise holds only when nothing is in flight, voice is usable AND a
  // capture lifecycle is actually wired. Without `capture` the field cannot
  // capture, so promising it would be exactly the false-capability claim the
  // conditional description exists to prevent.
  const promiseAvailable = voiceUsable && !busy && capture !== undefined;

  // The chip's resolved target (read by `dismiss` for focus restoration, and by
  // the render below). Declared here so every handler can reference it.
  //
  // Spec #3293 ST-3 (UI/UX D-1) — the chip consumes the ONE resolver the submit
  // path consumes, fed the SAME inputs: the field's text, the geometry default the
  // entity resolved, and the host-owned binding (SUBSCRIBED, never sampled — a
  // sampled read would keep claiming a binding a loss event already cleared).
  const binding = useSyncExternalStore(
    subscribeCompanionBinding,
    readCompanionBinding,
    readCompanionBinding,
  );
  const resolvedTarget = addresseeChip(
    resolveComposerAddressee(value, target, binding),
    readCompanionAppRefs(),
  );

  // ── Spec #3246 C3 — the region row's focus hand-off ─────────────────────────
  //
  // After a region commits the next act is the ORDER, so focus returns to the
  // field; a cancel returns it to the toggle. `inputFocusNonce` is the entity's
  // commit signal (a counter, so every commit re-focuses).
  const regionToggleRef = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (inputFocusNonce <= 0) return;
    inputRef.current?.focus();
  }, [inputFocusNonce]);

  /** Dismiss the box, returning focus to where the user was (never `body`). */
  const dismiss = (): void => {
    const previous = preOpenFocusRef.current;
    if (
      previous !== null &&
      previous !== inputRef.current &&
      previous.isConnected &&
      typeof previous.focus === 'function'
    ) {
      previous.focus();
    } else {
      // The landing app frame / an app root / the document root — NEVER `body`.
      focusLandingApp(resolvedTarget.appId);
    }
    onDismiss();
  };

  const submit = (): void => {
    const text = value.trim();
    if (text === '') {
      // Empty submit is a synchronous no-op — focus stays in the instruction box.
      inputRef.current?.focus();
      return;
    }
    // Spec #3293 ST-3 round 3 (P-3) — keep the optimistic clear (F-15's "input
    // cleared 150 ms after send" stays green: the capture takes ~417 ms), but a
    // turn that was NOT accepted keeps its text. The handler may return a result
    // synchronously or as a promise; a `rejected` outcome restores the text — but
    // ONLY when the field is still empty, so text the user typed meanwhile is never
    // clobbered. `undefined`/`dispatched`/`queued` behave exactly as before.
    const result = onSubmit(text);
    setValue('');
    inputRef.current?.focus();
    void Promise.resolve(result).then((resolved) => {
      if (resolved != null && resolved.outcome === 'rejected') {
        setValue((current) => (current === '' ? text : current));
        inputRef.current?.focus();
      }
    });
  };

  // ── Spec #3243 ST-8 — the hold-Space gesture's wiring (AC-2) ────────────────
  //
  // EVERY decision is ST-2's pure module (`orderGesture`, which delegates the
  // precedence to the shipped `launcherSpaceHold`). This block owns only the
  // LIFECYCLE: two bounded timers, the three cancels, and the DOM state.
  //
  // NOT a platform chord: the keydown is the textarea's own React `onKeyDown`
  // (every event it sees was routed by the browser to this focused field) and the
  // keyup is bound on the same element. No `document`/`window` listener is added,
  // so `platformChords.ts` is untouched and the three chords stay three — and a
  // focused textarea classifies `text-entry`, so `primary+space` could not reach
  // the launcher from here anyway.
  const [captureState, setCaptureState] = useState<CompanionOrderCaptureState>('idle');
  // Refs mirror the state for the handlers: a keydown/keyup pair can arrive in
  // one dispatch, and a handler reading a stale render's state would mis-resolve.
  const holdArmedRef = useRef(false);
  const thresholdCrossedRef = useRef(false);
  const captureLiveRef = useRef(false);
  const disarmedRef = useRef(false);
  /** A release landed before the capture went live — cancel on the rise edge. */
  const cancelOnLiveRef = useRef(false);
  /** The gesture was armed or crossed the threshold this session (for the edge). */
  const gestureActiveRef = useRef(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearGestureTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (pendingCueTimerRef.current !== null) {
      clearTimeout(pendingCueTimerRef.current);
      pendingCueTimerRef.current = null;
    }
  }, []);

  /** End the gesture WITHOUT touching the session — the caller owns stop/cancel. */
  const resetGesture = useCallback(() => {
    clearGestureTimers();
    holdArmedRef.current = false;
    thresholdCrossedRef.current = false;
    disarmedRef.current = false;
    gestureActiveRef.current = false;
    setCaptureState('idle');
  }, [clearGestureTimers]);

  /** AC-2's three cancels, plus the unmount path — one exit, one contract. */
  const cancelGesture = useCallback((reason: 'escape' | 'close-control' | 'blur' | 'unmount') => {
    const armed = holdArmedRef.current;
    const crossed = thresholdCrossedRef.current;
    const live = captureLiveRef.current;
    // Nothing to cancel: stay silent. An Escape in a field with no gesture is the
    // ordinary dismiss, and a blur before any arm is just focus moving.
    if (!armed && !crossed && !live) return;

    // A genuinely LIVE capture is the only thing worth announcing: it captured
    // something the user expects to be finished. A pre-capture disarm claims
    // nothing, so announcing would be inventing a retraction.
    if (live) onAnnounce?.(DICTATION_CANCELLED_ANNOUNCEMENT);
    // Anything past the threshold but not yet live must be cancelled ON ITS RISE
    // EDGE, or the microphone stays hot after we have given up on the gesture.
    cancelOnLiveRef.current = crossed && !live;

    // A cancel writes NOTHING (R-2c) — a different verdict from an unfulfilled
    // hold, which writes exactly one space.
    disarmedRef.current = true;
    capture?.cancel();
    if (reason !== 'unmount') resetGesture();
  }, [capture, onAnnounce, resetGesture]);

  /** AC-2 cancel #2 — the close control cancels FIRST, then the dismiss runs. */
  const handleDismiss = useCallback(() => {
    cancelGesture('close-control');
    dismiss();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `dismiss` is a plain
    // per-render closure over props/refs; re-creating this callback per render is
    // correct and cheap, and adding it to deps would fight the shipped focus flow.
  }, [cancelGesture]);

  /** AC-2 cancel #3 — field blur OUTSIDE the composer root. */
  const handleBlur = useCallback((event: React.FocusEvent<HTMLTextAreaElement>) => {
    const next = event.relatedTarget as Node | null;
    const root = rootRef.current;
    // Focus moving to a control INSIDE the composer is NOT a cancel: the close
    // control blurs the textarea, and cancelling here too would cancel twice for
    // one click (two `Dictation cancelled` announcements).
    if (root !== null && next !== null && root.contains(next)) return;
    cancelGesture('blur');
  }, [cancelGesture]);

  // Unmount is a cancel too (no overlapping capture outlives its own field).
  useEffect(() => () => {
    const active = holdArmedRef.current || thresholdCrossedRef.current || captureLiveRef.current;
    if (active) {
      // The unmount path cannot setState; it only releases the microphone.
      capture?.cancel();
    }
    clearGestureTimers();
    // `capture`/`clearGestureTimers` only: a changing callback identity must not
    // re-run a cleanup that releases a live session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── The live edge: backend confirmation of a capture ────────────────────────
  // `capture.live` is the `stt:state.listening` fact. The rise edge is where the
  // ONE announcement fires (exactly once per capture, never pre-capture), and
  // where a release that beat the start cancels the late session so the
  // microphone can never stay hot.
  const captureLiveProp = capture?.live === true;
  useEffect(() => {
    const was = captureLiveRef.current;
    captureLiveRef.current = captureLiveProp;
    if (!captureLiveProp || was) return;

    // Capture is live: the pending cue has done its job.
    clearGestureTimers();
    if (gestureActiveRef.current) {
      setCaptureState('listening');
      // The ONE announcement, on the rise edge. Not before: a pre-capture claim
      // would say "listening" while nothing is.
      onAnnounce?.(MODEL_AUDIO_LISTENING_ANNOUNCEMENT);
    }
    if (cancelOnLiveRef.current) {
      cancelOnLiveRef.current = false;
      // The stale-hold guard: this session arrived after we gave up on it.
      capture?.cancel();
      resetGesture();
    }
  }, [captureLiveProp, capture, onAnnounce, resetGesture, clearGestureTimers]);

  /** The hold crossed the threshold: start the capture and the pending cue. */
  const beginCapture = useCallback(() => {
    thresholdCrossedRef.current = true;
    setCaptureState('starting');
    // The bounded `starting voice input…` cue — the same shipped window, so the
    // loop never looks dead while the engine loads.
    pendingCueTimerRef.current = setTimeout(() => {
      pendingCueTimerRef.current = null;
    }, ORDER_HOLD_PENDING_CUE_MS);
    capture?.start();
  }, [capture]);

  /** Arm the gesture: the keydown has been consumed, the threshold timer starts. */
  const armHold = useCallback(() => {
    holdArmedRef.current = true;
    thresholdCrossedRef.current = false;
    disarmedRef.current = false;
    cancelOnLiveRef.current = false;
    gestureActiveRef.current = true;
    setCaptureState('armed');
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      if (disarmedRef.current) return;
      beginCapture();
    }, ORDER_HOLD_THRESHOLD_MS);
  }, [beginCapture]);

  /**
   * Write text at the CARET, not the end.
   *
   * The shipped launcher bar appends (`query + text`) because a one-line bar puts
   * the caret where the user is. This field is a MULTI-LINE textarea: a tap with
   * the caret mid-text must insert at `selectionStart` and advance the caret — a
   * `value + ' '` would move the user's character to the end of their sentence,
   * which is a lost keystroke dressed as a kept one.
   */
  const writeAtCaret = useCallback((text: string) => {
    if (text === '') return;
    const el = inputRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? start;
    const next = `${value.slice(0, start)}${text}${value.slice(end)}`;
    setValue(next);
    const caret = start + text.length;
    // Restore the caret after React commits the new value.
    queueMicrotask(() => {
      const node = inputRef.current;
      if (node === null) return;
      node.setSelectionRange(caret, caret);
    });
  }, [value]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    // An IME composition never arms a capture (the shipped short-circuit).
    if (event.nativeEvent.isComposing) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      // AC-2 cancel #1, then the shipped dismiss (the box closes).
      cancelGesture('escape');
      dismiss();
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit();
      return;
    }

    if (event.key !== ' ') return;

    // The gesture branch. A non-empty field / unusable voice / in-flight reply
    // resolves to `ordinary-space` and this handler does NOT consume the key, so
    // the native character lands exactly as it always did.
    const verdict = resolveOrderHoldKeyDown({
      holdArmed: holdArmedRef.current,
      isOrderFieldTarget: true,
      fieldIsEmpty: value === '',
      voiceUsable: promiseAvailable,
      busy,
      modified: event.ctrlKey || event.metaKey || event.altKey || event.shiftKey,
      repeat: event.repeat,
    });

    if (verdict === 'hold-arm') {
      // Consume the keydown: the release writes the space if the hold never
      // produced words, so nothing is lost.
      event.preventDefault();
      armHold();
      return;
    }
    if (verdict === 'hold-suppress') {
      // Swallow EVERY keydown while armed, including OS auto-repeats, so a
      // repeat can never restart the capture or insert a run of spaces.
      event.preventDefault();
    }
    // `ordinary-space` falls through untouched.
  };

  const handleKeyUp = (event: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== ' ') return;
    if (!holdArmedRef.current && !thresholdCrossedRef.current && !captureLiveRef.current) return;

    const verdict = resolveOrderHoldKeyUp({
      holdArmed: holdArmedRef.current,
      captureLive: captureLiveRef.current,
      thresholdCrossed: thresholdCrossedRef.current,
    });

    event.preventDefault();
    const wasCrossed = thresholdCrossedRef.current;
    clearGestureTimers();
    holdArmedRef.current = false;
    thresholdCrossedRef.current = false;
    gestureActiveRef.current = false;
    setCaptureState('idle');

    if (verdict === 'finalize') {
      // The release IS the finalize control for a live capture — no space.
      capture?.stop();
      return;
    }
    if (verdict === 'cancel-pending') {
      // Crossed the threshold but never went live: cancel the late session so the
      // microphone is never left hot, and type the one space the user meant.
      cancelOnLiveRef.current = wasCrossed && !captureLiveRef.current;
      capture?.cancel();
    }
    // The three no-words verdicts each write exactly ONE ordinary space at the
    // caret (`spaceWriteForVerdict` is the ONE source of "how much").
    writeAtCaret(orderSpaceWriteForVerdict(verdict));
  };

  // Capture the pre-open focus and open ⇒ focus in a LAYOUT effect (no click, no
  // rAF chain, no effect loop). The capture happens BEFORE the input is focused,
  // so Esc can return focus to the element the user was on.
  //
  // #3120 (rework) ST-2-R4 — keyed on `focusNonce` (the provider's
  // `composerRequestSeq`), NOT mount-only: EVERY open request re-focuses the
  // input, including a repeat `Ask` while the box is already open. An already
  // focused input is never captured as its own "pre-open" element.
  useLayoutEffect(() => {
    const active = typeof document === 'undefined' ? null : document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== inputRef.current &&
      active !== document.body &&
      active !== document.documentElement
    ) {
      preOpenFocusRef.current = active;
    }
    inputRef.current?.focus();
  }, [focusNonce]);

  // Auto-grow: measure the wrapped content height and apply the capped size.
  //
  // Spec #3383 ST-3R-11 (F-3) — the measure must read the field at the composer's
  // REQUESTED width, not the placement-clamped one. At the overlay's 96 × 116
  // floor the card is width-clamped to ~80 px, which starves the field to a
  // near-zero content box; its `overflow-wrap: break-word` then stacks the
  // placeholder one character per line and `scrollHeight` latches to the cap —
  // and that latched height is what `data-composer-box` then reports
  // (`400x188` → box 318 → the host's 314 ceiling). Release the applied WIDTH for
  // THIS read (the same release-and-restore shape the height release uses, and the
  // launcher's documented cure for exactly this latch), so the measurement is the
  // field's intrinsic height at its requested width. One synchronous layout read,
  // no paint; both saved values are restored verbatim. The mapping and the
  // change-guarded state write are byte-unchanged (AGENTS.md #523 loop guard).
  const measureField = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const card = rootRef.current;
    const appliedWidth = card?.style.width ?? '';
    if (card) card.style.width = `${COMPOSER_W}px`;
    const appliedHeight = el.style.height;
    el.style.height = 'auto';
    const natural = el.scrollHeight;
    el.style.height = appliedHeight;
    if (card) card.style.width = appliedWidth;
    const next = Math.max(
      COMPOSER_H - COMPOSER_PAD * 2,
      Math.min(COMPOSER_MAX_H - COMPOSER_PAD * 2, natural),
    );
    setTextHeight((current) => (current === next ? current : next));
  }, []);

  // The controlled value drives the measure (typing, dictation, a host-side set).
  useLayoutEffect(() => {
    measureField();
  }, [value, measureField]);

  // The WRAP WIDTH drives it too (Spec #3383 ST-3R-11): when the window grows the
  // host has resized the overlay to the composer's requested box, so a height
  // latched at the starved floor width must be re-derived. The launcher's shipped
  // pattern (LauncherCommandBar.tsx — `window.resize` → re-measure); the state
  // guard above keeps a no-op resize from writing.
  useEffect(() => {
    window.addEventListener('resize', measureField);
    return () => window.removeEventListener('resize', measureField);
  }, [measureField]);

  const targetCopy = resolvedTarget.copy;

  // The ticker consumes one bounded row; the card's measured height includes it,
  // so the placement arithmetic can never put the card on top of Fredo (G-253:
  // derive from the rendered stack, never a nominal sum).
  const hasTicker = orderFlight !== undefined && orderFlight !== null;

  // Spec #3285 — the CONTEXT row (target chip + region control) is the card's
  // first band and is ALWAYS present: it always names the subject (the resolved
  // app, or the honest `No app in front of Fredo`). It is therefore charged into
  // the card height unconditionally (`hasSubjectRow: true`), so a row painted but
  // not charged can never lay the card out shorter than its content and cover
  // Fredo (Q23 / G-253, spec #3246 C3).
  //
  // The REGION control inside it stays conditional on a resolved target (there is
  // nothing to scope without one): `hasTarget` gates it, and it is ABSENT (never a
  // disabled dead control) with no target.
  const hasTarget = resolvedTarget.appId !== null;

  // Spec #3293 ST-3 / UI/UX D-3 — the bound-scope badge. Its PRESENCE and its DOM
  // hook share ONE predicate (`isWholeBinding`): "the attribute is absent" has
  // exactly one meaning — no whole binding (unbound, partial, or pre-hydration).
  // The text is the app's display name through the SAME projection the chip uses,
  // with the ONE `that app` belt; the raw `hostingId` is NEVER rendered (a window
  // label is not user-facing vocabulary) — it travels only in the DOM hook.
  const wholeBinding = binding !== null && isWholeBinding(binding) ? binding : null;
  const boundCopy =
    wholeBinding === null
      ? null
      : `${COMPANION_COMPOSER_BOUND_PREFIX}${
          readCompanionAppRefs().find((application) => application.id === wholeBinding.appId)?.name ??
          appLabel(wholeBinding.appId)
        }`;
  const boxHeight = composerBoxHeight({ textHeight, hasSubjectRow: true, hasTicker });
  const avatar = avatarRect ?? fallbackAvatar(viewport);
  const placement = computeComposerPlacement({
    avatar,
    region: deriveAwayRegion(null, viewport),
    viewport,
    size: { width: COMPOSER_W, height: boxHeight },
    avoid: avoidRect,
  });

  // ── The gesture's rendered state (Spec #3243 ST-8) ──────────────────────────
  // `listening` is reachable ONLY once the capture is genuinely live, so a
  // pre-capture state can never claim it (the honesty rule the launcher bar
  // already enforces with its own cue).
  const listening = captureState === 'listening';
  const starting = captureState === 'starting';
  // The promise is offered ONLY while it holds: voice usable, nothing in flight,
  // and the field empty. A permanent promise would claim a capability the field
  // does not have — a false-capability claim is a defect, not polish.
  const showHoldPromise = promiseAvailable && value === '' && !listening && !starting;
  const hintDescribedBy = showHoldPromise ? COMPANION_COMPOSER_HINT_SR_ID : undefined;

  return (
    <Box
      ref={rootRef}
      role="group"
      aria-label={COMPANION_COMPOSER_ARIA_LABEL}
      data-testid={COMPANION_COMPOSER_TESTID}
      // Spec #3383 ST-3R-7 — the card's REQUESTED size (never the clamped
      // `placement.width/height`): the overlay window's client area is derived
      // from the parts' intrinsic sizes, and a part's rendered rect at a small
      // window is the window again (the placement clamps it).
      data-composer-box={`${COMPOSER_W}x${boxHeight}`}
      data-composer-placement={placement.placement}
      data-composer-clearance={Math.round(placement.clearance)}
      data-composer-surface={surface}
      data-order-capture={captureState}
      // Spec #3246 C3 — the region's attachment, ALWAYS present: `'app'` in every
      // non-selected state is the "no silent no-op" proof (§11). The rect key is
      // ABSENT for a whole-app turn (G-413), never `null`/`0`.
      {...{ [REGION_SCOPE_ATTR]: region !== null ? 'region' : 'app' }}
      {...(region !== null ? { [REGION_RECT_ATTR]: regionRectHookValue(region) } : {})}
      position="fixed"
      left={`${placement.left}px`}
      top={`${placement.top}px`}
      width={`${placement.width}px`}
      height={`${placement.height}px`}
      zIndex={surface === 'overlay' ? 103 : 120}
      display="flex"
      flexDirection="column"
      alignItems="stretch"
      gap="1"
      padding={`${COMPOSER_PAD}px`}
      bg="bg.surface"
      border="1px solid"
      // The live-capture mark is a TOKEN, never an alpha-append onto a var()
      // (`var(--accent-primary)22` is invalid CSS — #2770 round 5).
      borderColor={listening ? 'accent.strong' : 'accent.border'}
      borderRadius="md"
      boxShadow="dialog"
    >
      {/* ── The CONTEXT row (spec #3285) — what the turn acts on ─────────────
          ALWAYS present: the target chip names the resolved app (or the honest
          `No app in front of Fredo`), and the region control shares the band. The
          row is charged into the card height unconditionally (see `boxHeight`),
          so a painted-but-uncharged row can never cover Fredo (G-253). DOM order
          is context → input → order, so focus order is region-toggle → textarea →
          Send → Close → Undo. */}
      <Box display="flex" alignItems="center" gap="1" height={`${ORDER_TICKER_ROW_H}px`} minWidth={0}>
        <Text
          data-testid={COMPANION_COMPOSER_TARGET_TESTID}
          flex="1"
          minWidth={0}
          alignSelf="center"
          px="2"
          py="2px"
          bg="bg.subtle"
          borderRadius="sm"
          color="fg.muted"
          fontSize="11px"
          lineHeight="16px"
          lineClamp={1}
          title={targetCopy}
        >
          {targetCopy}
        </Text>

        {/* Spec #3293 ST-3 — the BOUND-SCOPE badge. A non-flexible sibling INSIDE
            the shipped 24 px context row (no new row, no new `composerBoxHeight`
            term): it names the STICKY binding, never this turn's addressee, so the
            two claims are adjacent and distinguishable by their prefix word. The
            target chip keeps `flex="1"` and ellipsises first; `maxWidth` is what
            stops two non-flexible chips starving it to zero. Tokens are the shipped
            region badge's own pair (`accent.tint` / `accent.border` / `fg.default`) —
            no new token, no `tint()` alpha-append, and no motion of any kind. */}
        {wholeBinding !== null && boundCopy !== null ? (
          <Text
            data-testid={COMPANION_COMPOSER_BOUND_TESTID}
            {...{ [COMPANION_BOUND_HOSTING_ATTR]: wholeBinding.hostingId }}
            flexShrink={0}
            minWidth={0}
            maxWidth="45%"
            alignSelf="center"
            px="2"
            py="2px"
            height="24px"
            bg="accent.tint"
            border="1px solid"
            borderColor="accent.border"
            borderRadius="sm"
            color="fg.default"
            fontSize="11px"
            lineHeight="24px"
            lineClamp={1}
            title={boundCopy}
          >
            {boundCopy}
          </Text>
        ) : null}

        {hasTarget && regionControlAvailable && (region === null ? (
          <chakra.button
            ref={regionToggleRef}
            type="button"
            data-testid={COMPANION_COMPOSER_REGION_TESTID}
            aria-label={COMPANION_COMPOSER_REGION_LABEL}
            aria-pressed={pointing}
            onClick={() => onTogglePointing?.()}
            flexShrink={0}
            display="flex"
            alignItems="center"
            gap="1"
            px="1"
            height="24px"
            borderRadius="sm"
            border="none"
            bg="transparent"
            color="fg.muted"
            fontSize="11px"
            lineHeight="24px"
            cursor="pointer"
            _hover={{ bg: 'bg.hover', color: 'fg.default' }}
            _focusVisible={{ outline: '2px solid', outlineColor: 'accent.focusRing', outlineOffset: '2px' }}
          >
            <Icon as={LuScan} boxSize="13px" aria-hidden="true" />
            <Text as="span" lineClamp={1}>{COMPANION_COMPOSER_REGION_LABEL}</Text>
          </chakra.button>
        ) : (
          <>
            <Box
              data-testid={COMPANION_COMPOSER_REGION_BADGE_TESTID}
              flexShrink={0}
              display="flex"
              alignItems="center"
              px="2"
              height="24px"
              bg="accent.tint"
              border="1px solid"
              borderColor="accent.border"
              borderRadius="sm"
              color="fg.default"
              fontSize="11px"
              lineHeight="24px"
              // The APP is in the accessible name because the chip naming it is
              // a different node (the split-attention guard, UI/UX §2).
              aria-label={`Area in ${resolvedTarget.appName ?? resolvedTarget.appId}, ${Math.round(region.width)} by ${Math.round(region.height)} pixels`}
            >
              {regionSizeLabel(region.width, region.height)}
            </Box>
            <chakra.button
              type="button"
              data-testid={COMPANION_COMPOSER_REGION_CLEAR_TESTID}
              aria-label={REGION_CLEAR_LABEL}
              onClick={() => onClearRegion?.()}
              flexShrink={0}
              display="flex"
              alignItems="center"
              justifyContent="center"
              width="24px"
              height="24px"
              borderRadius="sm"
              border="none"
              bg="transparent"
              color="fg.muted"
              cursor="pointer"
              _hover={{ bg: 'bg.hover', color: 'fg.default' }}
              _focusVisible={{ outline: '2px solid', outlineColor: 'accent.focusRing', outlineOffset: '2px' }}
            >
              <Icon as={LuX} boxSize="12px" aria-hidden="true" />
            </chakra.button>
          </>
        ))}
      </Box>

      {/* ── The INPUT row (spec #3285) — what I say ──────────────────────────
          The textarea owns the row; Send (28×28) and Close (28×28) sit beside it.
          The target chip is NOT a child of this row (it lives in the context row
          above), so the input no longer competes with the chip for width. */}
      <Box display="flex" alignItems="flex-end" gap="1">
      <chakra.textarea
        ref={inputRef}
        data-testid={COMPANION_COMPOSER_INPUT_TESTID}
        aria-label={COMPANION_COMPOSER_INPUT_LABEL}
        // The conditional description: present ONLY while the gesture can arm.
        aria-describedby={hintDescribedBy}
        placeholder={
          listening
            ? COMPANION_COMPOSER_LISTENING_PLACEHOLDER
            : starting
              ? STARTING_VOICE_INPUT_COPY
              : showHoldPromise
                ? COMPANION_COMPOSER_HOLD_PROMISE
                : COMPANION_COMPOSER_PLACEHOLDER
        }
        value={value}
        rows={1}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onBlur={handleBlur}
        flex="1"
        minWidth={0}
        height={`${textHeight}px`}
        resize="none"
        background="transparent"
        border="none"
        outline="none"
        overflowY={textHeight >= COMPOSER_MAX_H - COMPOSER_PAD * 2 ? 'auto' : 'hidden'}
        color="fg.default"
        fontSize="13px"
        lineHeight="18px"
        fontFamily="inherit"
        padding="6px 4px"
        _placeholder={{ color: 'fg.subtle' }}
        _focusVisible={{ outline: '2px solid', outlineColor: 'accent.focusRing', outlineOffset: '2px' }}
      />

      {/* The visually-hidden mirror the field's `aria-describedby` points at —
          rendered ONLY while the promise holds (the shipped
          `fredo-command-hint-sr` shape). A description, not a live region: it is
          read once when the field takes focus and never re-announced. */}
      {showHoldPromise && (
        <Box
          id={COMPANION_COMPOSER_HINT_SR_ID}
          data-testid={COMPANION_COMPOSER_HINT_SR_TESTID}
          position="absolute"
          width="1px"
          height="1px"
          padding="0"
          margin="-1px"
          overflow="hidden"
          clipPath="inset(50%)"
          whiteSpace="nowrap"
          borderWidth="0"
        >
          {COMPANION_COMPOSER_HOLD_PROMISE}
        </Box>
      )}

      <chakra.button
        type="button"
        data-testid={COMPANION_COMPOSER_SUBMIT_TESTID}
        aria-label={COMPANION_COMPOSER_SUBMIT_LABEL}
        onClick={submit}
        // Send is NOT the way to end a capture: the field is empty and the
        // release is the finalize gesture, so a live capture disables it rather
        // than offering a second, wrong exit.
        disabled={listening}
        flexShrink={0}
        alignSelf="center"
        display="flex"
        alignItems="center"
        justifyContent="center"
        width="28px"
        height="28px"
        borderRadius="sm"
        color="var(--accent-contrast)"
        bg="accent.default"
        cursor="pointer"
        opacity={listening ? 0.5 : undefined}
        _hover={{ bg: 'accent.strong' }}
        _focusVisible={{ outline: '2px solid', outlineColor: 'accent.focusRing', outlineOffset: '2px' }}
      >
        <Icon as={LuArrowUp} boxSize="16px" aria-hidden="true" />
      </chakra.button>

      <chakra.button
        type="button"
        data-testid={COMPANION_COMPOSER_DISMISS_TESTID}
        // While a capture is live the control's name states BOTH of its effects.
        aria-label={listening ? COMPANION_COMPOSER_CANCEL_DICTATION_LABEL : COMPANION_COMPOSER_DISMISS_LABEL}
        onClick={handleDismiss}
        // Prevent the blur this click would cause: the gesture is cancelled ONCE
        // (by the click), never twice (by the click and then the blur).
        onMouseDown={(event) => event.preventDefault()}
        flexShrink={0}
        alignSelf="center"
        display="flex"
        alignItems="center"
        justifyContent="center"
        width="28px"
        height="28px"
        borderRadius="sm"
        color="fg.muted"
        bg="transparent"
        cursor="pointer"
        _hover={{ bg: 'bg.hover', color: 'fg.default' }}
        _focusVisible={{ outline: '2px solid', outlineColor: 'accent.focusRing', outlineOffset: '2px' }}
      >
        <Icon as={LuX} boxSize="16px" aria-hidden="true" />
      </chakra.button>
      </Box>

      {/* ── Spec #3243 ST-8 — the order ticker (STATIC, never a live region) ──
          The durable record of the order, and the answer for a user who looks
          back after moving to another app. Its appearance is deliberately NOT an
          announcement: AC-3 requires the MOVE to be silent, and a live region
          here would announce on every state change (the exact defect the plan
          warns about). The text node carries the FULL sentence — CSS lineClamp
          clips paint, never the accessible name. */}
      {orderFlight !== undefined && orderFlight !== null && (
        <Box
          data-testid={ORDER_TICKER_TESTID}
          {...{ [ORDER_TICKER_STATE_ATTR]: orderFlight.state }}
          {...{ [ORDER_TICKER_TARGET_APP_ATTR]: orderFlight.appId }}
          display="flex"
          alignItems="center"
          gap="1"
          height={`${ORDER_TICKER_ROW_H}px`}
          minWidth={0}
        >
          <Text
            flex="1"
            minWidth={0}
            color="fg.muted"
            fontSize="11px"
            lineHeight={`${ORDER_TICKER_ROW_H}px`}
            lineClamp={1}
            // The sighted hover fallback; the accessible text is the full node.
            title={orderFlight.text !== '' ? orderFlight.text : orderTickerWorkingText(orderFlight.appName)}
          >
            {orderFlight.text !== '' ? orderFlight.text : orderTickerWorkingText(orderFlight.appName)}
          </Text>
          {/* The Undo control is REMOVED from the tree once its record is gone —
              never left rendered-but-disabled, which would be a dead control. */}
          {orderFlight.state === 'done' && undoLabel !== undefined && undoLabel !== null && onUndoOrder !== undefined && (
            <chakra.button
              type="button"
              data-testid={ORDER_UNDO_TESTID}
              aria-label={orderUndoLabel(undoLabel)}
              onClick={onUndoOrder}
              flexShrink={0}
              px="2"
              height="24px"
              borderRadius="sm"
              fontSize="11px"
              color="fg.muted"
              bg="transparent"
              cursor="pointer"
              _hover={{ bg: 'bg.hover', color: 'fg.default' }}
              _focusVisible={{ outline: '2px solid', outlineColor: 'accent.focusRing', outlineOffset: '2px' }}
            >
              Undo
            </chakra.button>
          )}
        </Box>
      )}
    </Box>
  );
}

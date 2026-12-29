import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { usePersistedSetting } from '../hooks/usePersistedSetting';
import { isCompanionOverlayWindow, readHostingWebviewId } from '../window-system/windowIdentity';
import type { SettingsWriteResult } from '../../applications/settings';
import { SETTINGS_WRITE_FAIL_GLOBAL } from '../../applications/settings/useSettingsWrite';

// ── G-275 forced-failure lever (Spec #3556 R-3.3) ────────────────────────────
// The SAME `window` global `useSettingsWrite` reads per run (the
// `zoneLayoutStore.ts:168-173` precedent). A non-empty string short-circuits the
// six persisted setters BEFORE the hook setter runs, settling
// `{ ok: false, error: <the string verbatim> }` with NO write and NO optimistic
// state move — so a failed write is inducible live and reports the probe string
// verbatim. Absent / empty / non-string is inert.
function readForcedSettingsWriteFailure(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = (window as unknown as Record<string, unknown>)[SETTINGS_WRITE_FAIL_GLOBAL];
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

/** The lever's short-circuit result, or `null` when the write may proceed. */
function forcedWriteFailure(): SettingsWriteResult | null {
  const forced = readForcedSettingsWriteFailure();
  return forced === null ? null : { ok: false, error: forced };
}

// ── Types ────────────────────────────────────────────────────────────────────

export type CompanionState = 'idle' | 'talk' | 'teleport-out' | 'teleport-in';

export interface CompanionPosition {
  x: number;
  y: number;
}

// ── First-run visibility default (#3287) ─────────────────────────────────────
// A fresh profile sees the companion (the retired default was the literal `false`
// at the provider call). A stored value is honoured EXACTLY — the default applies
// ONLY when the key is absent. `setVisible` remains the ONLY writer of the key;
// the wire literal is byte-unchanged.

export const COMPANION_VISIBLE_SETTING_KEY = 'Fredo_companion_visible';
export const DEFAULT_COMPANION_VISIBLE = true;

// ── First-run welcome "already seen" flag (#3287) ────────────────────────────
// Persisted so the greeting fires exactly ONCE per profile — never inferred from
// the OFF→ON transition. Written only by the welcome effect and the user-toggle
// path; the persisted-load sync effect never greets.

export const COMPANION_WELCOME_SEEN_SETTING_KEY = 'Fredo_companion_welcome_seen';
export const DEFAULT_COMPANION_WELCOME_SEEN = false;

// ── Idle auto-return timeout (persisted setting, integer seconds) ─────────────
// #2853 ST-1: key sibling of `Fredo_companion_visible`; default 60 s, range
// [5, 3600]. `setVisible` remains the ONLY writer of the visibility key — the
// timeout is a separate persisted preference.

export const IDLE_TIMEOUT_SETTING_KEY = 'Fredo_companion_idle_timeout';
export const DEFAULT_IDLE_TIMEOUT_S = 60;
export const MIN_IDLE_TIMEOUT_S = 5;
export const MAX_IDLE_TIMEOUT_S = 3600;

// ── Voice input (persisted setting, opt-in) ──────────────────────────────────
// #2876 ST-5: `Fredo_companion_voice_enabled`, boolean, DEFAULT false
// (privacy-first opt-in). It is a sibling preference under Companion settings —
// `setVisible` remains the ONLY writer of the visibility key, and this flag
// NEVER gates companion chat.

export const VOICE_ENABLED_SETTING_KEY = 'Fredo_companion_voice_enabled';
export const DEFAULT_VOICE_ENABLED = false;

// ── Voice input preferences (#2877 ST-2) ─────────────────────────────────────
// `voiceDeviceId` is persisted through the SAME `usePersistedSetting` path as the
// enable switch: a cpal device id (the device NAME string, `""` = system default)
// resolved by the backend on the next session (R-3.2). It never gates companion
// chat. Spec #2914 ST-8 removed the speech-handling key and the autosend
// preference: there is exactly ONE voice mode (model audio, R-1/R-4) and the
// surviving path produces no transcript to autosend.

export const VOICE_DEVICE_ID_SETTING_KEY = 'Fredo_companion_voice_device_id';
export const DEFAULT_VOICE_DEVICE_ID = '';

// ── Send-during-reply disposition (#2892 ST-1, persisted setting) ────────────
// `Fredo_companion_send_during_reply`, `'queue' | 'interrupt'`, DEFAULT 'queue'.
// This module is the ONE owner of the key/constants; the entity + launcher
// consume the value (their slices). Any stored value that is not the literal
// `'interrupt'` heals to the default on load (closed two-member set).

export type CompanionSendDisposition = 'queue' | 'interrupt';

export const COMPANION_SEND_DURING_REPLY_KEY = 'Fredo_companion_send_during_reply';
export const DEFAULT_COMPANION_SEND_DURING_REPLY: CompanionSendDisposition = 'queue';

// ── Reply hold-open grace (#2892 ST-1, persisted setting, integer ms) ────────
// `Fredo_companion_reply_leave_grace_ms`, default 2000 ms, clamped to
// [0, 60000]. Consumed by `useReplyProtection` (ST-2); the settings UI (ST-6)
// displays seconds and persists integer ms through `clampReplyLeaveGraceMs`.

export const REPLY_LEAVE_GRACE_SETTING_KEY = 'Fredo_companion_reply_leave_grace_ms';
export const DEFAULT_REPLY_LEAVE_GRACE_MS = 2000;
export const MIN_REPLY_LEAVE_GRACE_MS = 0;
export const MAX_REPLY_LEAVE_GRACE_MS = 60000;
export const REPLY_LEAVE_GRACE_STEP_MS = 250;

/**
 * Resolve a (possibly corrupt) configured reply hold-open grace to a usable
 * integer ms value. Non-finite → default (2000); otherwise round then clamp to
 * [MIN_REPLY_LEAVE_GRACE_MS, MAX_REPLY_LEAVE_GRACE_MS]. A cleared / non-numeric
 * stored value heals to the default on load; an out-of-range value clamps.
 */
export const clampReplyLeaveGraceMs = (ms: number): number => {
  if (!Number.isFinite(ms)) return DEFAULT_REPLY_LEAVE_GRACE_MS;
  return Math.min(Math.max(Math.round(ms), MIN_REPLY_LEAVE_GRACE_MS), MAX_REPLY_LEAVE_GRACE_MS);
};

/**
 * Parse a stored send-during-reply disposition. Anything that is not the exact
 * `'interrupt'` literal (unknown/stale/cleared) heals to the default `'queue'`.
 */
const parseSendDuringReply = (raw: string): CompanionSendDisposition =>
  raw === 'interrupt' ? 'interrupt' : DEFAULT_COMPANION_SEND_DURING_REPLY;

/**
 * Resolve a (possibly corrupt) configured idle timeout to a usable value.
 * `!Number.isFinite(s) || s <= 0` → default; otherwise round then clamp to
 * [MIN_IDLE_TIMEOUT_S, MAX_IDLE_TIMEOUT_S]. A cleared / non-numeric / negative
 * value heals to the default on load instead of wedging the timer.
 */
export const clampIdleTimeout = (s: number): number => {
  if (!Number.isFinite(s) || s <= 0) return DEFAULT_IDLE_TIMEOUT_S;
  return Math.min(Math.max(Math.round(s), MIN_IDLE_TIMEOUT_S), MAX_IDLE_TIMEOUT_S);
};

// ── Welcome on the first-ever visible session (#3287; formerly #2870 ST-1 / R-2) ─
// Exact copy (deterministic — no random variant) shown through `showMessage`
// with an explicit 4000 ms duration. Since #3287 the trigger is the FIRST-EVER
// VISIBLE session — a fresh-profile default or a manual OFF→ON while
// `Fredo_companion_welcome_seen` is absent — NOT every OFF→ON turn-on. The seen
// fact is persisted (`COMPANION_WELCOME_SEEN_SETTING_KEY`) so the greeting fires
// exactly once. On-screen only; no audio / TTS anywhere.

export const WELCOME_TEXT = 'At your service. How can I help?';

// ── Cross-window presence coordination (#2853 ST-2) ──────────────────────────
// Each Tauri WebviewWindow loads this same bundle; the presence broadcast's
// `from` is the window's hosting identity — the Tauri label the host minted
// (`readHostingWebviewId()`). Spec #3293 ST-1 retired the second two-value
// `?view=` derivation that used to live here (it reported `'main'` for every
// `app-*` window, so a presence `from` could not name the window it came from).
// The component is not imported here to avoid a context ↔ component cycle, so the
// identity is read from the window-system module the component reads too.
const IS_TAURI = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** Global broadcast payload — every window's CompanionProvider listens. */
interface CompanionPresencePayload {
  from: string;
  // #2870 ST-1: `teleport` added — emitted by the destination window when a
  // teleport lands, so every other window learns Fredo left the home seat.
  reason: 'idle-settle' | 'show' | 'hide' | 'teleport';
  autoHidden?: boolean;
  visible?: boolean;
  // #2870 ST-1: canonical home/away location — transient, never persisted.
  away?: boolean;
}

interface CompanionContextState {
  animState: CompanionState;
  message: string | null;
  messageDuration: number;
  isVisible: boolean;
  // #2870 ST-1: ONE canonical location for the single Fredo. `false` = he is at
  // the launcher's home seat; `true` = he has left it (teleported within a
  // window, or hosted/teleported in another window). Transient — NEVER
  // persisted; synced cross-window through `companion-presence {away}`.
  isAway: boolean;
  position: CompanionPosition;
  // Transient presence flags — NEVER persisted; `isAutoHidden` is cross-window
  // synced, `isAutoReturning`/`isHosting`/`isInUse` are host-window-local.
  isAutoHidden: boolean;
  isAutoReturning: boolean;
  isHosting: boolean;
  // #2853 ST-3 (round 2): continuous-interaction suppression — true while Fredo
  // is actively in use (open TicTacToe / active joke stream / talk hold). Host-
  // local and transient: never persisted, never broadcast.
  isInUse: boolean;
  // #3120 (rework) ST-2 — the teleport-attached instruction box is open in THIS
  // window's hosting surface. Transient: NEVER persisted, never broadcast.
  composerOpen: boolean;
  // #3120 (rework) ST-2-R4 — monotonic arrival/request identities. `teleportSeq`
  // advances on EVERY relocation so the surface that actually SETTLES (the
  // surviving overlay) can own the settle-open; `composerRequestSeq` advances on
  // EVERY open request (including a repeat while already open) so focus follows
  // each request rather than only the first mount. Transient, never persisted.
  teleportSeq: number;
  composerRequestSeq: number;
}

type CompanionAction =
  | { type: 'SET_STATE'; payload: CompanionState }
  | { type: 'SHOW_MESSAGE'; payload: { text: string; duration: number } }
  | { type: 'HIDE_MESSAGE' }
  | { type: 'SET_VISIBLE'; payload: boolean }
  | { type: 'TELEPORT'; payload: CompanionPosition }
  // #2870 ST-1: the leaving window marks Fredo away LOCALLY on a cross-window
  // leave, so it never transiently renders a second Fredo at the seat before the
  // destination's `companion-presence {away:true}` broadcast lands.
  | { type: 'MARK_AWAY' }
  | { type: 'AUTO_RETURN_REQUESTED' }
  | { type: 'AUTO_RETURN_SETTLED' }
  | { type: 'CANCEL_AUTO_RETURN' }
  | { type: 'SET_HOSTING'; payload: boolean }
  | { type: 'SET_IN_USE'; payload: boolean }
  // #3120 (rework) ST-2 — the ONE open/close pair for the instruction composer.
  | { type: 'OPEN_COMPOSER' }
  | { type: 'CLOSE_COMPOSER' }
  | { type: 'SYNC_PRESENCE'; payload: { visible?: boolean; autoHidden?: boolean; away?: boolean } };

interface CompanionContextValue {
  state: CompanionContextState;
  setState: (s: CompanionState) => void;
  showMessage: (text: string, duration?: number) => void;
  hideMessage: () => void;
  /**
   * Spec #3556 R-3.1 — the six persisted setters return the REAL write result
   * (`usePersistedSetting` / `settingsService.set`), so callers that surface the
   * outcome await it instead of dropping it. Existing callers that ignore the
   * returned promise stay valid; every existing side effect is preserved.
   */
  setVisible: (visible: boolean) => Promise<SettingsWriteResult>;
  /**
   * #3287 — `false` until the persisted `Fredo_companion_visible` read resolves,
   * then `true`. The seat render gates on it so a stored-off profile never paints
   * the interactive companion during the settings-load window (AC-2/REQ-3).
   */
  visibleLoaded: boolean;
  teleport: (x: number, y: number) => void;
  /**
   * #2870 ST-1: mark Fredo away from the home seat in THIS window without a
   * broadcast — the leaving window calls it with the cross-window gesture so no
   * transient second Fredo renders before the destination's broadcast lands.
   * Within-window teleports get the same flag from `teleport(x, y)`.
   */
  markAway: () => void;
  /** (Re)arm the host idle timer — any companion interaction; cancels an in-flight return. */
  notifyInteraction: () => void;
  idleTimeoutSeconds: number;
  setIdleTimeoutSeconds: (s: number) => Promise<SettingsWriteResult>;
  /**
   * #2876 ST-5: opt-in voice input. Persisted as `Fredo_companion_voice_enabled`
   * (DEFAULT false, privacy-first). Toggled only by the Companion settings control
   * and NEVER a precondition for companion chat.
   */
  voiceEnabled: boolean;
  setVoiceEnabled: (enabled: boolean) => Promise<SettingsWriteResult>;
  /**
   * #2877 ST-2: persisted input-device selection —
   * `Fredo_companion_voice_device_id` (DEFAULT '' = system default). A cpal
   * device id (name); the backend resolves it on the next capture session (R-3.2).
   */
  voiceDeviceId: string;
  setVoiceDeviceId: (deviceId: string) => Promise<SettingsWriteResult>;
  /**
   * #2892 ST-1 (REQ-9): persisted send-during-reply disposition
   * (`Fredo_companion_send_during_reply`, DEFAULT 'queue'). The SETTING lives
   * here; its consumption (accept / queue / interrupt) is the entity + launcher.
   */
  sendDuringReply: CompanionSendDisposition;
  setSendDuringReply: (d: CompanionSendDisposition) => Promise<SettingsWriteResult>;
  /**
   * #2892 ST-1 (REQ-10): persisted reply hold-open grace, integer ms
   * (`Fredo_companion_reply_leave_grace_ms`, DEFAULT 2000, clamped [0, 60000]).
   * Feeds `useReplyProtection` (ST-2).
   */
  replyLeaveGraceMs: number;
  setReplyLeaveGraceMs: (ms: number) => Promise<SettingsWriteResult>;
  /**
   * #2892 ST-1 (REQ-3): transient truth — a reply generation is genuinely in
   * flight. Written ONLY by the CompanionEntity (mirrors the `isInUse`
   * single-writer invariant) and cleared on unmount; it never includes the
   * read-hold `replyProtected` state. NEVER persisted.
   */
  replyInFlight: boolean;
  setReplyInFlight: (v: boolean) => void;
  /**
   * #2892 ST-1 (REQ-5): transient count of accepted sends awaiting dispatch
   * (0 = none). Written by the CompanionEntity; drives the launcher's waiting
   * indicator. NEVER persisted.
   */
  queuedSendCount: number;
  setQueuedSendCount: (n: number) => void;
  /** Called by FredoCompanion on leave-motion settle; settles hidden + broadcasts. */
  confirmAutoReturn: () => void;
  /** FredoCompanion reports whether this webview currently displays the companion. */
  setHosting: (hosting: boolean) => void;
  /** FredoCompanion reports continuous use (open game / active stream / talk). */
  setInUse: (inUse: boolean) => void;
  /**
   * #3120 (rework) ST-2 — the teleport-attached instruction box is open.
   * Transient state owned by this provider; the entity/host write it, the
   * composer reads it. NEVER persisted.
   */
  composerOpen: boolean;
  openComposer: () => void;
  closeComposer: () => void;
  /**
   * #3120 (rework) ST-2-R4 — advanced on every `TELEPORT`. The hosting overlay
   * keys its settle-open effect on it (the seat can never own — and lose — the
   * timer, because a same-window teleport unmounts the seat in the same commit).
   */
  teleportSeq: number;
  /**
   * #3120 (rework) ST-2-R4 — advanced by EVERY `OPEN_COMPOSER` (including a
   * repeat request while the box is already open). The composer re-focuses on
   * each value, so a repeated `Ask` re-focuses instead of silently no-oping.
   */
  composerRequestSeq: number;
}

// ── Reducer ──────────────────────────────────────────────────────────────────

const initialState: CompanionContextState = {
  animState: 'idle',
  message: null,
  messageDuration: 4000,
  isVisible: false,
  isAway: false,
  // #2870 ST-2b: there is NO bottom-right corner default. Fredo renders at the
  // home seat (its own flow position) until a teleport moves him; the away
  // overlay's real coordinates come ONLY from a teleport target / gesture.
  position: { x: 0, y: 0 },
  isAutoHidden: false,
  isAutoReturning: false,
  isHosting: false,
  isInUse: false,
  composerOpen: false,
  teleportSeq: 0,
  composerRequestSeq: 0,
};

function reducer(state: CompanionContextState, action: CompanionAction): CompanionContextState {
  switch (action.type) {
    case 'SET_STATE':
      return { ...state, animState: action.payload };
    case 'SHOW_MESSAGE':
      return { ...state, message: action.payload.text, messageDuration: action.payload.duration, animState: 'talk' };
    case 'HIDE_MESSAGE':
      return { ...state, message: null, animState: state.animState === 'talk' ? 'idle' : state.animState };
    case 'SET_VISIBLE':
      // Showing (or hiding by preference) clears any transient auto-return so the
      // companion is designated present again — without touching the persisted key.
      // #2870 ST-1: a role change also returns Fredo HOME (R-3 — OFF renders the
      // decorative mascot at the seat; ON renders the companion in place).
      return { ...state, isVisible: action.payload, isAway: false, isAutoHidden: false, isAutoReturning: false, composerOpen: false };
    case 'TELEPORT':
      // #2870 ST-1: the ONLY relocation mechanism — any teleport leaves the seat.
      // #2870 F-68: a relocation MUST clear any prior hide state so the relocated
      // Fredo is present at its new location. A stale `isAutoHidden` (left by a
      // prior idle auto-return) otherwise gates the away overlay off AND keeps the
      // host idle gate disarmed → zero Fredos, stuck until an OFF/ON toggle.
      // #3120 (rework) ST-2: the composer is teleport-attached — it closes during
      // flight and re-opens on the destination settle. ST-2-R4: the seq bump is
      // the settle-open signal the SURVIVING overlay (not the unmounting seat)
      // consumes.
      return { ...state, position: action.payload, isAway: true, isAutoHidden: false, isAutoReturning: false, composerOpen: false, teleportSeq: state.teleportSeq + 1 };
    case 'MARK_AWAY':
      // #2870 ST-1: idempotent local away (cross-window leave).
      // #2870 F-68: clear any prior hide state on relocation too (idempotent when
      // already away AND already un-hidden — no state churn).
      return state.isAway && !state.isAutoHidden
        ? state
        : { ...state, isAway: true, isAutoHidden: false };
    case 'AUTO_RETURN_REQUESTED':
      return state.isAutoReturning ? state : { ...state, isAutoReturning: true };
    case 'AUTO_RETURN_SETTLED':
      // #2870 ST-1: the idle auto-return is a RETURN to the home seat (R-3/R-5).
      return { ...state, isAway: false, isAutoHidden: true, isAutoReturning: false, composerOpen: false };
    case 'CANCEL_AUTO_RETURN':
      return state.isAutoReturning ? { ...state, isAutoReturning: false } : state;
    case 'SET_HOSTING':
      return state.isHosting === action.payload ? state : { ...state, isHosting: action.payload };
    case 'SET_IN_USE':
      return state.isInUse === action.payload ? state : { ...state, isInUse: action.payload };
    case 'OPEN_COMPOSER':
      // #3120 (rework) ST-2-R4: NOT a boolean latch — EVERY request is a new
      // state (the seq advances even when already open) so a repeat `Ask`
      // re-renders the composer and re-focuses its input.
      return {
        ...state,
        composerOpen: true,
        composerRequestSeq: state.composerRequestSeq + 1,
      };
    case 'CLOSE_COMPOSER':
      return state.composerOpen ? { ...state, composerOpen: false } : state;
    case 'SYNC_PRESENCE': {
      // Remote presence: apply fields that were provided, always clear the local
      // in-flight return. Never persists (setVisible is the only persisted writer).
      const nextVisible = action.payload.visible === undefined ? state.isVisible : action.payload.visible;
      const nextAutoHidden = action.payload.autoHidden === undefined ? state.isAutoHidden : action.payload.autoHidden;
      // #2870 ST-1: the canonical home/away location is synced too (a remote
      // teleport marks Fredo away; a remote idle-settle/show brings him home).
      const nextAway = action.payload.away === undefined ? state.isAway : action.payload.away;
      if (
        nextVisible === state.isVisible
        && nextAutoHidden === state.isAutoHidden
        && nextAway === state.isAway
        && !state.isAutoReturning
      ) {
        return state; // idempotent — prevents a self-echo broadcast from looping
      }
      return {
        ...state,
        isVisible: nextVisible,
        isAway: nextAway,
        isAutoHidden: nextAutoHidden,
        isAutoReturning: false,
      };
    }
    default:
      return state;
  }
}

// ── Context ───────────────────────────────────────────────────────────────────

const CompanionContext = createContext<CompanionContextValue | null>(null);

export const CompanionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // ── Persisted settings loaded from SQLite (with localStorage fallback) ──
  // #3287 — the visibility key has ONE owner (the constant above) and a
  // first-run default of `true`; the 3rd tuple element (`visibleLoaded`) gates
  // the seat render so a stored-off profile never flashes the interactive entity.
  const [persistedVisible, setPersistedVisible, visibleLoaded] = usePersistedSetting<boolean>(
    COMPANION_VISIBLE_SETTING_KEY, DEFAULT_COMPANION_VISIBLE,
    (v) => String(v),
    (r) => r === 'true',
  );

  // #3287 — the persisted "the first-run welcome has been shown" flag. Written
  // ONLY by the welcome effect below (never by the OFF→ON transition).
  const [welcomeSeen, setWelcomeSeen, welcomeSeenLoaded] = usePersistedSetting<boolean>(
    COMPANION_WELCOME_SEEN_SETTING_KEY, DEFAULT_COMPANION_WELCOME_SEEN,
    (v) => String(v),
    (r) => r === 'true',
  );

  const [idleTimeoutSeconds, setIdleTimeout] = usePersistedSetting<number>(
    IDLE_TIMEOUT_SETTING_KEY, DEFAULT_IDLE_TIMEOUT_S,
    (v) => String(v),
    (r) => clampIdleTimeout(Number(r)),
  );

  // #2876 ST-5 — opt-in voice input (DEFAULT false). Only the settings toggle
  // writes this key; it is never touched by the visibility/presence plumbing.
  // Spec #3556 R-3.3 — the raw hook setter is wrapped below so the forced-failure
  // lever is read BEFORE any write (and before the optimistic state move).
  const [voiceEnabled, setVoiceEnabledPersisted] = usePersistedSetting<boolean>(
    VOICE_ENABLED_SETTING_KEY, DEFAULT_VOICE_ENABLED,
    (v) => String(v),
    (r) => r === 'true',
  );

  // #2877 ST-2 — the selected input device ('' = system default). Same
  // persistence path as the enable switch.
  const [voiceDeviceId, setVoiceDeviceIdPersisted] = usePersistedSetting<string>(
    VOICE_DEVICE_ID_SETTING_KEY, DEFAULT_VOICE_DEVICE_ID,
    (v) => v,
    (r) => r,
  );

  // #2892 ST-1 (REQ-9) — persisted send-during-reply disposition. Same
  // `usePersistedSetting` path as the idle timeout; a stale/unknown stored
  // value heals to the 'queue' default via `parseSendDuringReply`.
  const [sendDuringReply, setSendDuringReplyValue] = usePersistedSetting<CompanionSendDisposition>(
    COMPANION_SEND_DURING_REPLY_KEY, DEFAULT_COMPANION_SEND_DURING_REPLY,
    (v) => v,
    (r) => parseSendDuringReply(r),
  );

  // #2892 ST-1 (REQ-10) — persisted reply hold-open grace (integer ms). Same
  // path; a non-numeric stored value heals to 2000, out-of-range clamps.
  const [replyLeaveGraceMs, setReplyLeaveGraceMsValue] = usePersistedSetting<number>(
    REPLY_LEAVE_GRACE_SETTING_KEY, DEFAULT_REPLY_LEAVE_GRACE_MS,
    (v) => String(v),
    (r) => clampReplyLeaveGraceMs(Number(r)),
  );

  // #2892 ST-1 (REQ-3/REQ-5) — the two transient signals. Plain state, NEVER
  // persisted: the CompanionEntity is their single writer (reply truth +
  // queued-send count) and they vanish with the provider, exactly like
  // `isInUse` above.
  const [replyInFlight, setReplyInFlight] = useState(false);
  const [queuedSendCount, setQueuedSendCount] = useState(0);

  const [state, dispatch] = useReducer(reducer, {
    ...initialState,
    isVisible: persistedVisible,
  });

  // Sync persisted state back when the hook loads async values from SQLite
  useEffect(() => { dispatch({ type: 'SET_VISIBLE', payload: persistedVisible }); }, [persistedVisible]);

  // Latest state/timeout read from refs so the imperative timer helpers stay
  // referentially stable (never effect deps → no re-render loops, AGENTS.md #523).
  const stateRef = useRef(state);
  stateRef.current = state;
  const idleTimeoutRef = useRef(idleTimeoutSeconds);
  idleTimeoutRef.current = idleTimeoutSeconds;

  // Host-owned idle timer — one setTimeout handle in a ref, cleared before
  // re-arm and on unmount (mirrors dismissTimerRef). Never a setInterval.
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current) { clearTimeout(idleTimerRef.current); idleTimerRef.current = null; }
  }, []);
  const armIdleTimer = useCallback(() => {
    clearIdleTimer();
    idleTimerRef.current = setTimeout(() => {
      idleTimerRef.current = null;
      dispatch({ type: 'AUTO_RETURN_REQUESTED' });
    }, idleTimeoutRef.current * 1000);
  }, [clearIdleTimer]);

  // #2853 ST-3: every companion interaction (re)arms the host idle timer and
  // recalls Fredo if he is mid auto-return. Host-local — only the host owns a
  // timer, so no cross-window reset broadcast is needed.
  const notifyInteraction = useCallback(() => {
    const s = stateRef.current;
    // No-op unless the companion is designated present in this (host) window.
    if (!s.isVisible || !s.isHosting || s.isAutoHidden) return;
    // An interaction during the leave motion recalls Fredo instead of hiding him.
    if (s.isAutoReturning) dispatch({ type: 'CANCEL_AUTO_RETURN' });
    armIdleTimer();
  }, [armIdleTimer]);

  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setState = useCallback((s: CompanionState) => {
    dispatch({ type: 'SET_STATE', payload: s });
  }, []);

  const showMessage = useCallback((text: string, duration = 4000) => {
    // #2853 ST-3: a shown message is a companion interaction — reset the idle timer.
    notifyInteraction();
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    dispatch({ type: 'SHOW_MESSAGE', payload: { text, duration } });
    dismissTimerRef.current = setTimeout(() => {
      dispatch({ type: 'HIDE_MESSAGE' });
    }, duration);
  }, [notifyInteraction]);

  const hideMessage = useCallback(() => {
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    dispatch({ type: 'HIDE_MESSAGE' });
  }, []);

  // #3287 AC-3/AC-5 — the first-ever visible session greets exactly once.
  // Gates: never greet on a pre-load default (`visibleLoaded`/`welcomeSeenLoaded`),
  // never greet a stored-'false' profile (`persistedVisible`), never re-greet once
  // the flag is set (`welcomeSeen`). Deps are primitives + stable useCallbacks only
  // — no array `.length`, no fresh object dep (AGENTS.md #523).
  useEffect(() => {
    if (!visibleLoaded || !welcomeSeenLoaded) return;
    if (!persistedVisible) return;
    if (welcomeSeen) return;
    showMessage(WELCOME_TEXT, 4000);
    setWelcomeSeen(true);
  }, [visibleLoaded, welcomeSeenLoaded, persistedVisible, welcomeSeen, showMessage, setWelcomeSeen]);

  // Broadcast transient presence to every webview (global Tauri event). Guarded
  // so dev/jsdom never attempts the dynamic import.
  const emitPresence = useCallback((payload: Omit<CompanionPresencePayload, 'from'>) => {
    if (!IS_TAURI) return;
    // Spec #3383 ST-4 — the companion overlay holds NO `core:event:allow-emit`
    // grant (its capability is least-privilege), so it must never attempt to
    // broadcast presence: the emit would be refused and reject. Every other
    // window keeps broadcasting exactly as today.
    if (isCompanionOverlayWindow()) return;
    import('@tauri-apps/api/event')
      .then(({ emit }) => {
        emit('companion-presence', { from: readHostingWebviewId(), ...payload });
      })
      .catch((error) => {
        // A refused broadcast is LOGGED, never an unhandled rejection.
        console.warn('[companion] presence broadcast failed', error);
      });
  }, []);

  const setVisible = useCallback((visible: boolean): Promise<SettingsWriteResult> => {
    // #3287 — `setVisible` is the ONLY writer of `Fredo_companion_visible`; the
    // OFF→ON welcome fire was REMOVED (the greeting now belongs to the persisted
    // first-ever-visible-session effect above).
    // Spec #3556 R-3.3 — the forced-failure lever is read BEFORE any side
    // effect, so a forced failure moves neither the local state nor the key.
    const forced = forcedWriteFailure();
    if (forced !== null) return Promise.resolve(forced);
    // Apply locally FIRST, then broadcast — the host companion unmounts before
    // any other window's mascot mounts (never two Fredos).
    dispatch({ type: 'SET_VISIBLE', payload: visible });
    const write = setPersistedVisible(visible);
    emitPresence({ reason: visible ? 'show' : 'hide', visible, autoHidden: false, away: false });
    return write;
  }, [setPersistedVisible, emitPresence]);

  // #2876 ST-5 / #2877 ST-2 — the raw voice hook setters exposed with the
  // forced-failure lever read per write (R-3.1/R-3.3). The hook setter is still
  // the implementation, so the optimistic state update and the
  // `settingsService.set` write are unchanged when the lever is inert.
  const setVoiceEnabled = useCallback((enabled: boolean): Promise<SettingsWriteResult> => {
    const forced = forcedWriteFailure();
    if (forced !== null) return Promise.resolve(forced);
    return setVoiceEnabledPersisted(enabled);
  }, [setVoiceEnabledPersisted]);

  const setVoiceDeviceId = useCallback((deviceId: string): Promise<SettingsWriteResult> => {
    const forced = forcedWriteFailure();
    if (forced !== null) return Promise.resolve(forced);
    return setVoiceDeviceIdPersisted(deviceId);
  }, [setVoiceDeviceIdPersisted]);

  const teleport = useCallback((x: number, y: number) => {
    // #2853 ST-3: a teleport is a companion interaction — reset the idle timer.
    notifyInteraction();
    // #2870 ST-1: a teleport is the ONLY relocation mechanism — Fredo leaves the
    // home seat, so mark him away locally AND broadcast the new location.
    // #2870 F-68: the broadcast also carries `autoHidden:false` so remote windows
    // clear a stale hide flag instead of retaining it (which would hide the
    // relocated Fredo there too).
    dispatch({ type: 'TELEPORT', payload: { x, y } });
    emitPresence({ reason: 'teleport', away: true, autoHidden: false });
  }, [notifyInteraction, emitPresence]);

  const markAway = useCallback(() => {
    // #2870 ST-1: local-only away for the leaving window (no broadcast — the
    // destination's `teleport` broadcast is authoritative for other windows).
    dispatch({ type: 'MARK_AWAY' });
  }, []);

  const confirmAutoReturn = useCallback(() => {
    // Settle locally FIRST, then broadcast the global presence.
    dispatch({ type: 'AUTO_RETURN_SETTLED' });
    emitPresence({ reason: 'idle-settle', autoHidden: true, away: false });
  }, [emitPresence]);

  const setHosting = useCallback((hosting: boolean) => {
    dispatch({ type: 'SET_HOSTING', payload: hosting });
  }, []);

  const setInUse = useCallback((inUse: boolean) => {
    dispatch({ type: 'SET_IN_USE', payload: inUse });
  }, []);

  // #3120 (rework) ST-2 — the instruction box open/close pair. Idempotent in the
  // reducer (no state write when already in the requested state).
  const openComposer = useCallback(() => {
    dispatch({ type: 'OPEN_COMPOSER' });
  }, []);

  const closeComposer = useCallback(() => {
    dispatch({ type: 'CLOSE_COMPOSER' });
  }, []);

  const setIdleTimeoutSeconds = useCallback((s: number): Promise<SettingsWriteResult> => {
    const forced = forcedWriteFailure();
    if (forced !== null) return Promise.resolve(forced);
    return setIdleTimeout(clampIdleTimeout(s));
  }, [setIdleTimeout]);

  // #2892 ST-1 (REQ-9): persist the disposition; a non-disposition value at
  // runtime heals to the default (mirrors the load-time parse).
  const setSendDuringReply = useCallback((d: CompanionSendDisposition): Promise<SettingsWriteResult> => {
    const forced = forcedWriteFailure();
    if (forced !== null) return Promise.resolve(forced);
    return setSendDuringReplyValue(d === 'interrupt' ? 'interrupt' : DEFAULT_COMPANION_SEND_DURING_REPLY);
  }, [setSendDuringReplyValue]);

  // #2892 ST-1 (REQ-10): persist the grace as a clamped integer ms.
  const setReplyLeaveGraceMs = useCallback((ms: number): Promise<SettingsWriteResult> => {
    const forced = forcedWriteFailure();
    if (forced !== null) return Promise.resolve(forced);
    return setReplyLeaveGraceMsValue(clampReplyLeaveGraceMs(ms));
  }, [setReplyLeaveGraceMsValue]);

  // Presence sync from other webviews — apply remote show/hide/settle WITHOUT
  // ever writing a persisted key (no echo/persist loop).
  useEffect(() => {
    if (!IS_TAURI) return;
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    import('@tauri-apps/api/event').then(({ listen }) => {
      listen<CompanionPresencePayload>('companion-presence', (ev) => {
        const { visible, autoHidden, away } = ev.payload;
        dispatch({ type: 'SYNC_PRESENCE', payload: { visible, autoHidden, away } });
      }).then((fn) => {
        if (cancelled) { fn(); return; }
        unlisten = fn;
      });
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  // Arm the idle timer ONLY while designated present in the hosting window.
  // Primitive deps only (no array .length / object identity) so this can never
  // loop; idleTimeoutSeconds is a dep so a mid-countdown change re-arms with it.
  useEffect(() => {
    const gate = state.isVisible && state.isHosting && !state.isAutoHidden && !state.isAutoReturning && !state.isInUse;
    if (!gate) { clearIdleTimer(); return; }
    armIdleTimer();
    return clearIdleTimer;
  }, [state.isVisible, state.isHosting, state.isAutoHidden, state.isAutoReturning, state.isInUse, idleTimeoutSeconds, armIdleTimer, clearIdleTimer]);

  // Clear the idle timer on unmount.
  useEffect(() => () => clearIdleTimer(), [clearIdleTimer]);

  const value = useMemo<CompanionContextValue>(() => ({
    state, setState, showMessage, hideMessage, setVisible, visibleLoaded, teleport, markAway,
    notifyInteraction, idleTimeoutSeconds, setIdleTimeoutSeconds,
    confirmAutoReturn, setHosting, setInUse, voiceEnabled, setVoiceEnabled,
    voiceDeviceId, setVoiceDeviceId,
    sendDuringReply, setSendDuringReply, replyLeaveGraceMs, setReplyLeaveGraceMs,
    replyInFlight, setReplyInFlight, queuedSendCount, setQueuedSendCount,
    composerOpen: state.composerOpen, openComposer, closeComposer,
    teleportSeq: state.teleportSeq,
    composerRequestSeq: state.composerRequestSeq,
  }), [
    state, setState, showMessage, hideMessage, setVisible, visibleLoaded, teleport, markAway,
    notifyInteraction, idleTimeoutSeconds, setIdleTimeoutSeconds,
    confirmAutoReturn, setHosting, setInUse, voiceEnabled, setVoiceEnabled,
    voiceDeviceId, setVoiceDeviceId,
    sendDuringReply, setSendDuringReply, replyLeaveGraceMs, setReplyLeaveGraceMs,
    replyInFlight, setReplyInFlight, queuedSendCount, setQueuedSendCount,
    openComposer, closeComposer,
  ]);

  return (
    <CompanionContext.Provider value={value}>
      {children}
    </CompanionContext.Provider>
  );
};

export const useCompanion = (): CompanionContextValue => {
  const ctx = useContext(CompanionContext);
  if (!ctx) throw new Error('useCompanion must be used inside <CompanionProvider>');
  return ctx;
};

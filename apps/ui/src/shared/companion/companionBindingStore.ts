/**
 * Spec #3293 ST-2 — the per-webview MIRROR of the host-owned companion binding.
 *
 * # What this is, and what it is not
 *
 * The ONE authority for "which application AND which window/instance is the
 * companion bound to" is the HOST (`applications/companion_binding` in the Tauri
 * crate): a per-webview value cannot answer after the window that held it is gone,
 * and a teleport can arrive in a window other than the one that issued it. This
 * module is the local mirror every consumer reads — the composer's bound-scope
 * badge and the turn resolver — hydrated by `companion_binding_get` on mount and
 * kept current by the `companion-binding:changed` broadcast.
 *
 * **There is no product write path here.** [`hydrateCompanionBinding`] is for the
 * HOST event and the mount hydration only; no submit, no badge and no announcement
 * may call it. The binding is cleared ONLY by a host loss event or replaced by
 * another successful teleport — never by presence, never by the idle auto-return,
 * never by a turn.
 *
 * # Why module-scoped
 *
 * The same reason as `app-intelligibility/regionStore.ts` and
 * `placement/placementStore.ts`: a React ref resets on every mount/unmount, and the
 * binding must survive a re-render, a component remount and a composer
 * close/reopen. The value therefore lives at MODULE scope alongside a listener set,
 * so a consumer subscribes (`useSyncExternalStore`-style) and never samples a stale
 * claim.
 *
 * # Never persisted
 *
 * No `localStorage`, no settings key, no backend persistence: a restart must not
 * resurrect a dead binding (the host record is in-memory by design).
 *
 * # The wire vocabulary
 *
 * The types below MIRROR the Rust contract in
 * `apps/tauri/src-tauri/src/applications/companion_binding/state.rs` — they are a
 * mirror, never a second declaration of the concept. The refusal vocabulary is
 * CLOSED (six members, including `homeDestination` — home is not a teleport
 * destination); the copy source
 * (`app-intelligibility/boundTargetCopy.ts`) carries ONE sentence per non-loss
 * reason.
 */
import type { CompanionBinding } from '../app-intelligibility/companionBinding';

/** The global broadcast carrying the binding now in force. */
export const COMPANION_BINDING_CHANGED_EVENT = 'companion-binding:changed';
/** The global broadcast announcing that the bound target was LOST. */
export const COMPANION_BINDING_LOST_EVENT = 'companion-binding:lost';

/**
 * Why a teleport was refused (the CLOSED vocabulary). Every member is
 * user-distinguishable and has its OWN sentence in `teleportRefusalReply`.
 */
export type TeleportRefusalReason =
  | 'unknownWindow'
  | 'homeDestination'
  | 'windowClosed'
  | 'windowMinimized'
  | 'teleportInFlight'
  | 'targetNotAddressable';

/** The typed outcome of `companion_binding_teleport` — never a silent no-op. */
export type TeleportOutcome =
  | { readonly kind: 'bound'; readonly binding: CompanionBinding }
  | { readonly kind: 'refused'; readonly reason: TeleportRefusalReason };

/** Why a bound target was lost. */
export type BindingLossReason = 'windowClosed' | 'windowDestroyed' | 'appRemoved';

/** Why `companion-binding:changed` was broadcast. */
export type BindingChangeReason = 'teleported' | 'cleared';

/** The `companion-binding:changed` payload. `binding` is an EXPLICIT `null`. */
export interface CompanionBindingChangedPayload {
  readonly binding: CompanionBinding | null;
  readonly reason: BindingChangeReason;
}

/** The `companion-binding:lost` payload — names the target that was lost. */
export interface CompanionBindingLostPayload {
  readonly binding: CompanionBinding;
  readonly reason: BindingLossReason;
}

type Listener = () => void;

/** The binding in force in THIS webview, or `null` when none is. */
let current: CompanionBinding | null = null;

/** The subscribers (one set for the module — no per-consumer channel). */
const listeners = new Set<Listener>();

function notify(): void {
  // Snapshot: a listener may unsubscribe (or subscribe) while being notified.
  for (const listener of [...listeners]) listener();
}

/** A structurally whole binding, or `null` for anything malformed. */
function normalizeBinding(next: CompanionBinding | null): CompanionBinding | null {
  if (next === null || typeof next !== 'object') return null;
  if (typeof next.appId !== 'string' || typeof next.hostingId !== 'string') return null;
  return Object.freeze({ appId: next.appId, hostingId: next.hostingId });
}

/**
 * The binding in force, or `null`. Returns the SAME frozen object until the
 * binding changes, so it satisfies `useSyncExternalStore`'s identity contract.
 */
export function readCompanionBinding(): CompanionBinding | null {
  return current;
}

/**
 * Subscribe to binding changes (a hydration). Returns the unsubscribe function —
 * the `useSyncExternalStore` listener contract.
 */
export function subscribeCompanionBinding(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Adopt the host's binding. HOST EVENT / MOUNT HYDRATION ONLY — there is no
 * product write path in this module.
 *
 * Notifies ONCE per real change (a repeated identical hydration is a no-op, so a
 * duplicated effect or a replayed event cannot flap a reader).
 */
export function hydrateCompanionBinding(next: CompanionBinding | null): void {
  const normalized = normalizeBinding(next);
  if (
    current !== null &&
    normalized !== null &&
    current.appId === normalized.appId &&
    current.hostingId === normalized.hostingId
  ) {
    return;
  }
  if (current === null && normalized === null) return;
  current = normalized;
  notify();
}

/**
 * Drop the mirror and every subscriber. TEST ONLY — never call from product code
 * (a test-only reset must not become a clear path).
 */
export function resetCompanionBindingForTests(): void {
  current = null;
  listeners.clear();
}

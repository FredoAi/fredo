/**
 * Spec #3246 C1 — the ATTACHED REGION: the one-shot subject of the turn(s)
 * composed while it is attached.
 *
 * # What is attached, and for how long
 *
 * The user points at a part of the placed app; that rectangle is attached to
 * the composer. While it is attached it is the SUBJECT of each turn submitted
 * (`regionSelection.ts`'s geometry decides whether it may be attached at all).
 * Its lifetime is exactly (R-1.3, amended by UI/UX D-1):
 *
 *     commit → read at each submit → clear on turn SETTLE / composer close /
 *     placement change
 *
 * Two properties of that lifetime are load-bearing and each is the defect this
 * module exists to prevent:
 *
 *   - **Read, never consumed at submit.** A clearing "consume" would drop the
 *     subject on the `needs-clarification` ask-answer turn — the second half of
 *     one order — and the clarified order would silently run whole-app while
 *     the user believes they pointed. So [`readPendingRegion`] is
 *     NON-clearing, and the lifetime ends at the explicit
 *     [`clearPendingRegion`] call sites (the settle / close / move edges C3
 *     owns).
 *   - **Never remembered.** No region survives a settled turn, a closed
 *     composer or a placement change: there is no history, no stack and no
 *     persistence here, so "the next instruction is for all of the app" is the
 *     only thing a cleared region can mean (the backlog's "no region memory
 *     across turns").
 *
 * # Why module-scoped
 *
 * The same reason as `shared/placement/placementStore.ts`: React refs reset on
 * mount/unmount and composer `useState` dies with the box, while the attachment
 * must outlive a re-render and be readable at submit time with no render cycle.
 * The live value therefore lives at MODULE scope, alongside a listener set.
 *
 * Deliberately TRANSIENT: nothing is written to `localStorage`, a settings key,
 * or the backend. Persisting a region would resurrect a selection after a
 * restart — a subject the user never re-indicated — which is precisely the
 * memory R-1.3 forbids. This module stores ONE region and no conversation.
 *
 * Pure of React, DOM and IPC by construction; unit-testable without a renderer.
 */

import type { ScreenRegion } from './regionSelection';

/** The attached region and the app whose frame it was drawn inside. */
export interface PendingRegion {
  /**
   * The committed rectangle — CSS px, viewport-relative (unrounded; the
   * capture converts to physical px once, at the seam).
   */
  readonly region: ScreenRegion;
  /** The application the region belongs to. The subject's app, by construction. */
  readonly appId: string;
}

type Listener = () => void;

/** The attached region, or `null` when nothing is attached. */
let current: PendingRegion | null = null;

/** The subscribers (one set for the module — no per-consumer channel). */
const listeners = new Set<Listener>();

function notify(): void {
  // Snapshot: a listener may unsubscribe (or subscribe) while being notified.
  for (const listener of [...listeners]) listener();
}

/** A structurally valid rectangle — finite, and with a positive extent. */
function isValidRegion(region: ScreenRegion): boolean {
  return (
    Number.isFinite(region.x) &&
    Number.isFinite(region.y) &&
    Number.isFinite(region.width) &&
    Number.isFinite(region.height) &&
    region.width > 0 &&
    region.height > 0
  );
}

/** Are two attachments the same region for the same app? */
function isSameAttachment(a: PendingRegion, region: ScreenRegion, appId: string): boolean {
  return (
    a.appId === appId &&
    a.region.x === region.x &&
    a.region.y === region.y &&
    a.region.width === region.width &&
    a.region.height === region.height
  );
}

/**
 * Attach `region` as the subject for the next turn(s) submitted while it is
 * attached.
 *
 * FAILS CLOSED on input that is not a selection: a blank app id (nothing was
 * placed, so there is no frame the rectangle belongs to) or a non-region
 * rectangle (non-finite / non-positive extent) attaches NOTHING and notifies
 * nobody. It does not re-derive the minimum — that decision belongs to
 * `clampRegionToFrame` / `classifyRegionCapture` (one owner per fact, G-505);
 * this store only refuses what is not a rectangle at all.
 *
 * Re-committing the SAME rectangle for the SAME app is a no-op (no notify), so
 * a duplicated effect cannot flap a reader; a different rectangle or a
 * different app REPLACES the attachment (never appends — there is no history).
 */
export function commitPendingRegion(region: ScreenRegion, appId: string): void {
  const trimmedId = appId.trim();
  if (trimmedId === '') return;
  if (!isValidRegion(region)) return;
  if (current !== null && isSameAttachment(current, region, trimmedId)) return;

  current = Object.freeze({
    region: Object.freeze({
      x: region.x,
      y: region.y,
      width: region.width,
      height: region.height,
    }),
    appId: trimmedId,
  });
  notify();
}

/**
 * The attached region, or `null` when nothing is attached. NON-CLEARING: the
 * submit read (R-1.3 as amended — the ask-answer turn must still find it).
 *
 * Returns the same frozen object until the attachment changes, so it satisfies
 * `useSyncExternalStore`'s identity-stability contract without a cache.
 */
export function readPendingRegion(): PendingRegion | null {
  return current;
}

/**
 * Clear the attached region — the lifetime end (turn settle / composer close /
 * placement change, R-1.3). Idempotent: clearing when nothing is attached
 * notifies nobody, so a duplicated edge cannot flap the state, and a clear
 * leaves no trace a later turn could inherit.
 */
export function clearPendingRegion(): void {
  if (current === null) return;
  current = null;
  notify();
}

/**
 * Subscribe to attachment changes (a commit or a clear). Returns the
 * unsubscribe function — the `useSyncExternalStore` listener contract.
 */
export function subscribePendingRegion(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Drop the attachment and every subscriber. TEST ONLY — never call from
 * product code (a test-only reset must not become a clear path).
 */
export function resetPendingRegionForTests(): void {
  current = null;
  listeners.clear();
}

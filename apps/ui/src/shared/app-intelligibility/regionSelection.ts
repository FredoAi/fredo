/**
 * Spec #3246 C1 — the geometry + refusal model of a REGION of the placed app.
 *
 * # What a region is
 *
 * A region is a rectangle over the surface of the application Fredo is placed
 * in — "the part of the screen I mean", not another window's content. It is
 * expressed in **CSS px, viewport-relative**: exactly the space
 * `ScreenOutlineNode.bbox` (`screenOutline.ts:51-62`) uses, so a region and the
 * retained outline projector's boxes speak one language and a node can be tested
 * for intersection without a unit conversion. (The projector is RETAINED by spec
 * #3290 as the region leg; `AgentComponent` carries no geometry, so a component
 * snapshot cannot answer "inside the rectangle".) The physical-pixel conversion
 * happens once, at the capture seam ([`physicalRegionRect`]), and only through
 * the shipped recipe.
 *
 * # Why the model lives here, alone
 *
 * This module is PURE: no React, no DOM read, no IPC, no capture. The
 * environment `classifyRegionCapture` reasons about is INJECTED
 * ([`RegionCaptureEnv`]), never read, so every refusal the UI shows can be
 * pinned without a renderer and the classification cannot silently drift from
 * the environment it claims to describe.
 *
 * # The closed sets (G-530)
 *
 * Two vocabularies leave this module and both are closed:
 *
 *   - [`REGION_SCOPES`] — the turn's screen-read scope (`'app' | 'region'`),
 *     the receipt's `regionScope` vocabulary (R-2.3). A third member is a
 *     contract change, so the set is asserted by equality in the unit pin.
 *   - [`RegionCaptureRefusal`] — the reasons a region capture is refused BEFORE
 *     any invoke (R-1.4 / R-1.5 / R-3.2). Merging two causes into one reason
 *     would let one sentence describe a fault the mechanism cannot
 *     distinguish (UI/UX §10, G-505), so the four are kept distinct.
 */

import type { TargetRect } from './captureTarget';

/**
 * A rectangle in CSS px, VIEWPORT-relative — the same space
 * `ScreenOutlineNode.bbox` (`screenOutline.ts:51-62`) uses. Values are UNROUNDED:
 * the badge paints integers, but the physical conversion must start from the exact
 * selection (UI/UX §11: CSS px and physical px are never asserted equal).
 */
export interface ScreenRegion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The turn's screen-read scope. The receipt's `regionScope` vocabulary —
 * CLOSED, exactly two members (R-2.3).
 */
export const REGION_SCOPES = ['app', 'region'] as const;

/** One member of [`REGION_SCOPES`]. */
export type RegionScope = (typeof REGION_SCOPES)[number];

/** Shortest side a committed region may have, in CSS px (R-1.5). */
export const MIN_REGION_SIDE_PX = 24;

/**
 * Smallest area a committed region may have, in CSS px² (R-1.5). Today this is
 * algebraically implied by two sides of [`MIN_REGION_SIDE_PX`] — it is kept as
 * the declared floor so a future change to the side minimum cannot silently
 * admit a sliver.
 */
export const MIN_REGION_AREA_PX = 24 * 24;

/**
 * Why a region capture is refused BEFORE any invoke happens. CLOSED set.
 */
export type RegionCaptureRefusal =
  /** The placed app renders in its own webview — no host-webview gesture can reach it (R-1.4). */
  | 'separateWebview'
  /** The placed app's `[data-fredo-app-id]` root is not mounted in this webview (R-3.2). */
  | 'notMounted'
  /** The placed app's webview does not hold focus at capture time (R-3.2). */
  | 'notFrontmost'
  /** The selection's rectangle is below the minimum side/area (R-1.5). */
  | 'belowMinimum';

/**
 * The environment the gesture runs in — INJECTED, never read by this module, so
 * the classification is pure and every refusal is unit-pinnable.
 */
export interface RegionCaptureEnv {
  /** Where the placed app renders (the app's origin, never a per-app choice). */
  readonly origin: 'built-in' | 'installed';
  /** Is the placed app's in-window root mounted in this webview? */
  readonly mounted: boolean;
  /** Does the placed app's webview hold focus right now? */
  readonly webviewFocused: boolean;
}

/**
 * The subset of `DOMRect` this module needs — structurally satisfied by a real
 * `getBoundingClientRect()` result, so callers pass the element's rect
 * directly and tests pass a literal.
 */
export interface DOMRectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A raw pointer drag: the two corners the gesture visited, in viewport CSS px,
 * in the order the pointer moved. A right-to-left or bottom-to-top drag is
 * normalised by [`clampRegionToFrame`] — the rectangle is what the user
 * enclosed, not the direction they drew it in.
 */
export interface DragRect {
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
}

/** Every component finite (a NaN rect is never a region). */
function isFiniteRect(rect: {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}): boolean {
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height)
  );
}

/**
 * Is `region` below the committed minimum (R-1.5)? A non-finite rectangle is
 * treated as below the minimum — a value that cannot describe an area is never
 * a committable selection.
 */
function isBelowRegionMinimum(region: ScreenRegion): boolean {
  if (!isFiniteRect(region)) return true;
  if (region.width < MIN_REGION_SIDE_PX) return true;
  if (region.height < MIN_REGION_SIDE_PX) return true;
  return region.width * region.height < MIN_REGION_AREA_PX;
}

/**
 * Clamp a drag to the placed app's frame; `null` when the result is degenerate.
 *
 * # Why the frame, not the viewport (R-3.1)
 *
 * The frame is the placed app root's `getBoundingClientRect()` — both arguments
 * are viewport CSS px, so the clamp is a plain intersection. A selection can
 * therefore never describe coordinates outside the app it was drawn over: the
 * rectangle is anchored to the app's frame BY CONSTRUCTION, which is the
 * affirmative half of AC3 (`window.screenX/Y` never enters this module).
 *
 * A drag that ends outside the frame is clamped to the frame edge (the gesture
 * keeps working as the user expects); a drag that encloses nothing at or above
 * the minimum — including a drag entirely outside the frame, a zero-size frame,
 * or a non-finite pointer reading — is `null`, never a degenerate region. The
 * caller treats `null` as a visible refusal, so a 1-px drag cannot commit.
 */
export function clampRegionToFrame(frame: DOMRectLike, drag: DragRect): ScreenRegion | null {
  const { startX, startY, endX, endY } = drag;
  if (
    !Number.isFinite(startX) ||
    !Number.isFinite(startY) ||
    !Number.isFinite(endX) ||
    !Number.isFinite(endY) ||
    !Number.isFinite(frame.left) ||
    !Number.isFinite(frame.top) ||
    !Number.isFinite(frame.width) ||
    !Number.isFinite(frame.height)
  ) {
    return null;
  }

  const frameRight = frame.left + frame.width;
  const frameBottom = frame.top + frame.height;

  // The rectangle the pointer enclosed, normalised so any drag direction works.
  const x = Math.max(Math.min(startX, endX), frame.left);
  const y = Math.max(Math.min(startY, endY), frame.top);
  const right = Math.min(Math.max(startX, endX), frameRight);
  const bottom = Math.min(Math.max(startY, endY), frameBottom);

  const region: ScreenRegion = {
    x,
    y,
    width: right - x,
    height: bottom - y,
  };
  return isBelowRegionMinimum(region) ? null : Object.freeze(region);
}

/**
 * The classification R-1.4 / R-1.5 / R-3.2 rest on. PURE — the environment is
 * injected, never read here.
 *
 * Precedence is deliberate: the TIER is checked first (a separate webview can
 * never be pointed at, whatever else is true), then mount, then focus, then the
 * geometry. So a refusal names the decisive cause rather than an incidental
 * one, and `null` means "this selection may be captured".
 *
 * The focus guard is the honest half of AC3: a capture reads MONITOR pixels, so
 * an unfocused target could show another window's content. Refusing
 * (`notFrontmost`) instead of guessing is the closure claim, and the residual
 * (an always-on-top overlay over a *focused* Fredo) is documented rather than
 * denied (R-3.4).
 */
export function classifyRegionCapture(
  region: ScreenRegion,
  env: RegionCaptureEnv,
): RegionCaptureRefusal | null {
  if (env.origin === 'installed') return 'separateWebview';
  if (!env.mounted) return 'notMounted';
  if (!env.webviewFocused) return 'notFrontmost';
  if (isBelowRegionMinimum(region)) return 'belowMinimum';
  return null;
}

/** Clamp `value` into `[low, high]`, tolerating an inverted (degenerate) range. */
function clampNumber(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), Math.max(low, high));
}

/**
 * CSS region → PHYSICAL rect, given the app's CSS frame and its physical rect.
 *
 * # The recipe
 *
 * `captureTarget.ts:107-119` resolves an in-window app's physical rect as
 * `(window.screenX + left) * dpr`, `… * dpr`. A region inside that frame keeps
 * the same offset and scale, so the mapping is:
 *
 *     physical.x = appPhysical.x + (region.x - frame.left) * scaleX
 *
 * where `scaleX`/`scaleY` are the ratio the app's physical rect already
 * carries (`physical.width / frame.width`, i.e. the device pixel ratio).
 * Deriving the scale from the two rects keeps this function pure and
 * parameter-free — no `window` read, no second copy of the recipe — and a
 * device pixel ratio of 1 simply yields the same numbers.
 *
 * The result is CLAMPED to the app's physical rect (a rounding step can
 * otherwise land one pixel outside) and rounded, matching the shipped recipe's
 * integer physical coordinates. It is never `null`: callers pass a region that
 * [`clampRegionToFrame`] already accepted, and a physical rect that is too
 * small still describes a valid 1-px capture attempt rather than a silent
 * full-screen read.
 */
export function physicalRegionRect(
  appFrameCss: DOMRectLike,
  appRectPhysical: TargetRect,
  region: ScreenRegion,
): TargetRect {
  const scaleX = appFrameCss.width > 0 ? appRectPhysical.width / appFrameCss.width : 1;
  const scaleY = appFrameCss.height > 0 ? appRectPhysical.height / appFrameCss.height : 1;

  const physicalLeft = appRectPhysical.x;
  const physicalTop = appRectPhysical.y;
  const physicalRight = appRectPhysical.x + appRectPhysical.width;
  const physicalBottom = appRectPhysical.y + appRectPhysical.height;

  const left = clampNumber(
    physicalLeft + (region.x - appFrameCss.left) * scaleX,
    physicalLeft,
    physicalRight,
  );
  const top = clampNumber(
    physicalTop + (region.y - appFrameCss.top) * scaleY,
    physicalTop,
    physicalBottom,
  );
  const right = clampNumber(
    left + region.width * scaleX,
    physicalLeft,
    physicalRight,
  );
  const bottom = clampNumber(
    top + region.height * scaleY,
    physicalTop,
    physicalBottom,
  );

  const x = Math.round(left);
  const y = Math.round(top);
  return Object.freeze({
    x,
    y,
    width: Math.max(1, Math.round(right) - x),
    height: Math.max(1, Math.round(bottom) - y),
  });
}

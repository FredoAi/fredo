/**
 * #3210 ST-3 — the avatar's camera framing contract.
 *
 * The flat SVG this base replaces occupied a known fraction of its canvas: the
 * union of its 58 body rects spanned x 87…927 of 1014 (0.8284) and y 67…1234 of
 * 1264 (0.9233), leaving a 0.0237 bottom margin and symmetric side margins. That
 * union is the proportion the mascot occupies inside its reserved box, so it is
 * the contract the orthographic camera reproduces — not a design choice.
 *
 * The table that produced it is deleted by this base's cut-over, so the four
 * fractions are FROZEN LITERALS here. Nothing shipped depends on a module this
 * spec deletes.
 *
 * #3284 — the fractions are per-ASPECT, not one frozen set. A box whose aspect is
 * portrait (the away overlay, 0.8) renders the authored PORTRAIT proportions
 * unchanged; a SQUARE box (the Home seat, 1:1) makes the HEIGHT the binding
 * constraint, so its width fraction must state what the body actually spans of a
 * square frame (`contentHeightFraction × bodyAspect` = 0.9233 × 0.71975 = 0.6646)
 * instead of carrying the portrait 0.8284, which would overstate the drawn width
 * by a third. `framingFractionsFor(boxAspect)` is the ONE selector.
 *
 * Camera-space convention (what `computeOrthoFraming` returns):
 *   - `left` / `right` / `top` / `bottom` are OFFSETS from the frame centre, i.e.
 *     directly assignable to an `OrthographicCamera`'s frustum while the camera
 *     sits at the frame centre in X and at `centerY` in Y.
 *   - `centerY` is the ABSOLUTE world Y of the frame centre (the caller places the
 *     camera there); the body's feet therefore land `bottomMarginFraction` above
 *     the frame's bottom edge.
 *
 * The fitting span is the TIGHTER of the vertical and horizontal requirements, so
 * neither the height nor the width of the measured body can overflow the frame.
 */

import type { Box3 } from 'three';

/** The four body proportions the camera reproduces inside a frame. */
export interface AvatarFramingFractions {
  /** Body width as a fraction of the frame width. */
  readonly contentWidthFraction: number;
  /** Body height as a fraction of the frame height (1167 / 1264). */
  readonly contentHeightFraction: number;
  /** Margin below the feet, as a fraction of the frame height (30 / 1264). */
  readonly bottomMarginFraction: number;
  /** The body's horizontal centre as a fraction of the frame width (symmetric). */
  readonly anchorXFraction: number;
}

/**
 * The PORTRAIT box fractions — the frozen SVG-derived values (`### Resolved
 * Unknowns` U-5, Domain Model §3). Used by the away overlay (80 × 100) and the
 * component-only `md` size. Renamed from `AVATAR_FRAMING`; the VALUES are unchanged.
 */
export const AVATAR_FRAMING_PORTRAIT: AvatarFramingFractions = {
  /** Body width as a fraction of the frame width (840 / 1014). */
  contentWidthFraction: 0.8284,
  /** Body height as a fraction of the frame height (1167 / 1264). */
  contentHeightFraction: 0.9233,
  /** Margin below the feet, as a fraction of the frame height (30 / 1264). */
  bottomMarginFraction: 0.0237,
  /** The body's horizontal centre as a fraction of the frame width (symmetric). */
  anchorXFraction: 0.5,
};

/** The flat-SVG body union's own aspect (840 wide : 1167 tall). */
const BODY_ASPECT = 840 / 1167;

/**
 * The SQUARE box fractions (the Home seat, 1:1). Only the WIDTH fraction moves,
 * and it is DERIVED: in a square frame the height fit is the binding constraint, so
 * the body spans `0.9233 × 0.71975 = 0.6646` of the frame width (106.3 px of the
 * 160 px seat). Height / feet margin / anchor are the authored portrait proportions
 * and stay exactly as they were.
 */
export const AVATAR_FRAMING_SQUARE: AvatarFramingFractions = {
  contentWidthFraction: AVATAR_FRAMING_PORTRAIT.contentHeightFraction * BODY_ASPECT,
  contentHeightFraction: AVATAR_FRAMING_PORTRAIT.contentHeightFraction,
  bottomMarginFraction: AVATAR_FRAMING_PORTRAIT.bottomMarginFraction,
  anchorXFraction: AVATAR_FRAMING_PORTRAIT.anchorXFraction,
};

/**
 * A frame at or above this aspect renders the SQUARE fraction set; below it, the
 * portrait set. 0.9 sits between the shipped overlay's 0.8 and any square-ish
 * container read, so the overlay keeps its authored proportions and the Home seat
 * (1.0) selects the square set.
 */
export const AVATAR_FRAMING_SQUARE_MIN_ASPECT = 0.9;

/** The ONE fraction-set selector for a render-target aspect. */
export function framingFractionsFor(boxAspect: number): AvatarFramingFractions {
  // An unmeasurable aspect never reaches a real render (`computeOrthoFraming`
  // substitutes the DECLARED aspect first); if one does, the square set is the
  // safe default because it can only ever widen the frame, never clip the body.
  const aspect = Number.isFinite(boxAspect) && boxAspect > 0 ? boxAspect : AVATAR_FRAMING_SQUARE_MIN_ASPECT;
  return aspect >= AVATAR_FRAMING_SQUARE_MIN_ASPECT ? AVATAR_FRAMING_SQUARE : AVATAR_FRAMING_PORTRAIT;
}

/** A camera-space orthographic frustum plus the absolute Y of its centre. */
export interface OrthoFraming {
  /** Horizontal half-extent to the left of the frame centre (`-frameWidth / 2`). */
  readonly left: number;
  /** Horizontal half-extent to the right of the frame centre (`frameWidth / 2`). */
  readonly right: number;
  /** Vertical half-extent above the frame centre (`frameHeight / 2`). */
  readonly top: number;
  /** Vertical half-extent below the frame centre (`-frameHeight / 2`). */
  readonly bottom: number;
  /** ABSOLUTE world Y of the frame centre. */
  readonly centerY: number;
}

/** A degenerate (empty) measured box still has to yield a finite, drawable frame. */
const MIN_FRAME_SPAN = 1;

/**
 * Fit an orthographic frame to a measured body box.
 *
 * `boxAspect` is the render target's width / height (1.0 at the Home seat, 0.8 at
 * the away overlay), so the frame's own aspect always matches the canvas and
 * nothing distorts. `declaredAspect` is the SEAT's declared ratio
 * (`AVATAR_SEAT[seat].aspect`): it is the fallback when the canvas cannot be
 * measured (a degenerate 0×0 read), replacing the deleted `FALLBACK_BOX_ASPECT`
 * 0.8 — a frozen portrait assumption that would build a 0.8-wide frustum for a
 * 1.0-wide viewport and clip the square seat's sides (spec #3284 R8).
 */
export function computeOrthoFraming(
  box: Box3,
  boxAspect: number,
  declaredAspect: number,
): OrthoFraming {
  const fallbackAspect =
    Number.isFinite(declaredAspect) && declaredAspect > 0 ? declaredAspect : 1;
  const aspect = Number.isFinite(boxAspect) && boxAspect > 0 ? boxAspect : fallbackAspect;
  const fractions = framingFractionsFor(aspect);

  const bodyWidth = box.max.x - box.min.x;
  const bodyHeight = box.max.y - box.min.y;
  const centreX = (box.min.x + box.max.x) / 2;
  const measured =
    Number.isFinite(bodyWidth) &&
    Number.isFinite(bodyHeight) &&
    Number.isFinite(centreX) &&
    bodyWidth >= 0 &&
    bodyHeight >= 0 &&
    !box.isEmpty();

  if (!measured) {
    // No usable measurement (an empty or non-finite box): a centred unit frame, so
    // the caller still has a finite camera rather than a NaN frustum.
    const halfHeight = MIN_FRAME_SPAN / 2;
    const halfWidth = halfHeight * aspect;
    return { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight, centerY: 0 };
  }

  // The frame must be tall enough for BOTH constraints; the larger span wins.
  const spanForHeight = bodyHeight > 0 ? bodyHeight / fractions.contentHeightFraction : 0;
  const spanForWidth = bodyWidth > 0 ? bodyWidth / (fractions.contentWidthFraction * aspect) : 0;
  const frameHeight = Math.max(spanForHeight, spanForWidth, MIN_FRAME_SPAN);
  const frameWidth = frameHeight * aspect;

  // Feet sit `bottomMarginFraction` above the frame's bottom edge.
  const centerY = box.min.y - fractions.bottomMarginFraction * frameHeight + frameHeight / 2;

  return {
    left: -frameWidth / 2,
    right: frameWidth / 2,
    top: frameHeight / 2,
    bottom: -frameHeight / 2,
    centerY,
  };
}

/**
 * AC3's assertion seam (spec #3284 R4): does the WHOLE measured body box lie
 * inside the frame this `OrthoFraming` describes?
 *
 * The frame's world X range is the body's own horizontal centre ± the frustum
 * half-extents (that is where the caller places the camera — `framingCenterX`), and
 * its Y range is `centerY ± top/bottom`. A `false` here is exactly the clipped-body
 * defect AC3 forbids; the comparator is deliberately exact (no tolerance beyond
 * floating-point noise), so an inflated body box reports `false` rather than
 * passing vacuously.
 */
export function framingContainsBody(box: Box3, framing: OrthoFraming): boolean {
  const bodyWidth = box.max.x - box.min.x;
  const bodyHeight = box.max.y - box.min.y;
  const centreX = (box.min.x + box.max.x) / 2;
  const finite =
    Number.isFinite(box.min.x) &&
    Number.isFinite(box.max.x) &&
    Number.isFinite(box.min.y) &&
    Number.isFinite(box.max.y) &&
    Number.isFinite(bodyWidth) &&
    Number.isFinite(bodyHeight) &&
    Number.isFinite(centreX) &&
    Number.isFinite(framing.left) &&
    Number.isFinite(framing.right) &&
    Number.isFinite(framing.top) &&
    Number.isFinite(framing.bottom) &&
    Number.isFinite(framing.centerY);
  if (!finite || box.isEmpty() || bodyWidth < 0 || bodyHeight < 0) return false;

  const frameLeft = centreX + framing.left;
  const frameRight = centreX + framing.right;
  const frameTop = framing.centerY + framing.top;
  const frameBottom = framing.centerY + framing.bottom;
  // Floating-point noise only: the fit is exact by construction, so anything a
  // real extent can push past an edge must report `false`.
  const epsilon = 1e-9;

  return (
    box.min.x >= frameLeft - epsilon &&
    box.max.x <= frameRight + epsilon &&
    box.min.y >= frameBottom - epsilon &&
    box.max.y <= frameTop + epsilon
  );
}

/** The measured body box's horizontal centre — where the camera is placed in X. */
export function framingCenterX(box: Box3): number {
  const centreX = (box.min.x + box.max.x) / 2;
  return Number.isFinite(centreX) ? centreX : 0;
}

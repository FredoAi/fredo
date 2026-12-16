/**
 * #3210 ST-3 — the framing contract (`three/avatarFraming.ts`), revised by #3284.
 *
 * The numbers asserted here are the ones the deleted SVG produced: the 58-rect body
 * union spanned 0.8284 of the canvas width and 0.9233 of its height, with the feet
 * 0.0237 above the bottom edge. The reference canvas is 1014x1264, so the PORTRAIT
 * fraction set reproduces the committed art's 0.8-aspect frame (the component-only
 * 132×165 `AVATAR_MD`; the 80×100 fixture below is the art ratio, not a seat box).
 *
 * #3284 — the fractions are per-ASPECT. A SQUARE frame (the 160 × 160 Home seat and,
 * since #3465, the 80 × 80 overlay seat) is HEIGHT-fitted, so its width fraction
 * states what the body actually spans (`0.9233 × 840/1167 = 0.6646`, i.e. 106.3 px
 * of the 160 px seat) instead of carrying the portrait 0.8284. `framingContainsBody`
 * is AC3's assertion seam.
 */

import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';

import {
  AVATAR_FRAMING_PORTRAIT,
  AVATAR_FRAMING_SQUARE,
  AVATAR_FRAMING_SQUARE_MIN_ASPECT,
  computeOrthoFraming,
  framingCenterX,
  framingContainsBody,
  framingFractionsFor,
} from '../three/avatarFraming';
import { AVATAR_FRAMING_CLIPS } from '../avatarClips';
import { AVATAR_SEAT } from '../fredoAvatarSizes';

/** The committed art's portrait ratio (80 / 100 — the 132×165 `AVATAR_MD` box). */
const BOX_ASPECT = 80 / 100;
/** The Home (and, since #3465, the overlay) seat ratio (1:1). */
const SQUARE_ASPECT = 1;

/** The flat-SVG body union: 840 wide × 1167 tall (the source of both fraction sets). */
const BODY_W = 840;
const BODY_H = 1167;

/** Build a body box from its extents (the camera fit reads only the extents). */
function bodyBox(minX: number, minY: number, width: number, height: number): Box3 {
  return new Box3().setFromPoints([
    new Vector3(minX, minY, 0),
    new Vector3(minX + width, minY + height, 0),
  ]);
}

/** The reference body, centred on x = 0, feet at y = 0. */
function referenceBody(): Box3 {
  return bodyBox(-BODY_W / 2, 0, BODY_W, BODY_H);
}

/** Uniformly scale a box about its own centre (the AC3 comparator control). */
function inflate(box: Box3, factor: number): Box3 {
  const centre = new Vector3();
  const size = new Vector3();
  box.getCenter(centre);
  box.getSize(size);
  const half = size.multiplyScalar(factor / 2);
  return new Box3(
    new Vector3(centre.x - half.x, centre.y - half.y, centre.z),
    new Vector3(centre.x + half.x, centre.y + half.y, centre.z),
  );
}

describe('AVATAR_FRAMING_PORTRAIT (the frozen literals, U-5)', () => {
  it('pins the SVG-derived fractions so art drift cannot silently re-frame', () => {
    expect(AVATAR_FRAMING_PORTRAIT.contentWidthFraction).toBe(0.8284);
    expect(AVATAR_FRAMING_PORTRAIT.contentHeightFraction).toBe(0.9233);
    expect(AVATAR_FRAMING_PORTRAIT.bottomMarginFraction).toBe(0.0237);
    expect(AVATAR_FRAMING_PORTRAIT.anchorXFraction).toBe(0.5);
  });
});

describe('AVATAR_FRAMING_SQUARE (#3284 ST-4 — the Home seat is height-fitted)', () => {
  it('derives the WIDTH fraction instead of carrying the portrait 0.8284', () => {
    // 0.9233 × (840 / 1167) = 0.6646 — the body spans 106.3 px of a 160 px square.
    expect(AVATAR_FRAMING_SQUARE.contentWidthFraction).toBeCloseTo(0.6646, 4);
    expect(AVATAR_FRAMING_SQUARE.contentWidthFraction).toBeCloseTo(
      AVATAR_FRAMING_PORTRAIT.contentHeightFraction * (BODY_W / BODY_H),
      10,
    );
    // The mutation that must redden: a stale `contentWidthFraction: 0.8284` in the
    // square set (it claims 132.5 px of a 160 px frame — a body 25% wider than drawn).
    expect(AVATAR_FRAMING_SQUARE.contentWidthFraction).not.toBe(
      AVATAR_FRAMING_PORTRAIT.contentWidthFraction,
    );
  });

  it('keeps the height, feet margin and anchor exactly as authored', () => {
    expect(AVATAR_FRAMING_SQUARE.contentHeightFraction).toBe(
      AVATAR_FRAMING_PORTRAIT.contentHeightFraction,
    );
    expect(AVATAR_FRAMING_SQUARE.bottomMarginFraction).toBe(
      AVATAR_FRAMING_PORTRAIT.bottomMarginFraction,
    );
    expect(AVATAR_FRAMING_SQUARE.anchorXFraction).toBe(AVATAR_FRAMING_PORTRAIT.anchorXFraction);
  });

  it('states the drawn body width the SEAT expects (0.6646 × 160 = 106.3 px)', () => {
    const drawnBodyWidth = AVATAR_FRAMING_SQUARE.contentWidthFraction * 160;
    expect(drawnBodyWidth).toBeCloseTo(106.3, 1);
  });
});

describe('framingFractionsFor — the ONE selector (#3284 R4/R8)', () => {
  it('selects the SQUARE set at 1.0 and above the declared threshold', () => {
    expect(AVATAR_FRAMING_SQUARE_MIN_ASPECT).toBe(0.9);
    expect(framingFractionsFor(1)).toBe(AVATAR_FRAMING_SQUARE);
    expect(framingFractionsFor(AVATAR_FRAMING_SQUARE_MIN_ASPECT)).toBe(AVATAR_FRAMING_SQUARE);
    expect(framingFractionsFor(1.6)).toBe(AVATAR_FRAMING_SQUARE);
  });

  it('selects the PORTRAIT set below the threshold (the art ratio / AVATAR_MD at 0.8)', () => {
    expect(framingFractionsFor(BOX_ASPECT)).toBe(AVATAR_FRAMING_PORTRAIT);
    expect(framingFractionsFor(0.89)).toBe(AVATAR_FRAMING_PORTRAIT);
    expect(framingFractionsFor(0.5)).toBe(AVATAR_FRAMING_PORTRAIT);
  });

  it('selects the SQUARE set for the overlay seat — both seats are 1:1 (#3465 ST-2)', () => {
    const overlayAspect = AVATAR_SEAT.overlay.width / AVATAR_SEAT.overlay.height;
    const homeAspect = AVATAR_SEAT.home.width / AVATAR_SEAT.home.height;
    expect(overlayAspect).toBe(1);
    expect(overlayAspect).toBe(homeAspect);
    expect(framingFractionsFor(overlayAspect)).toBe(AVATAR_FRAMING_SQUARE);
    expect(framingFractionsFor(homeAspect)).toBe(AVATAR_FRAMING_SQUARE);
  });
});

describe('computeOrthoFraming — the portrait result is numerically unchanged', () => {
  it('reproduces the reference proportions at the shipped overlay size', () => {
    // The body occupies exactly the frozen fractions of an 80x100 portrait frame.
    const box = bodyBox(-33.136, 5, 66.272, 92.33);
    const framing = computeOrthoFraming(box, BOX_ASPECT, BOX_ASPECT);

    expect(framing.right - framing.left).toBeCloseTo(80, 5);
    expect(framing.top - framing.bottom).toBeCloseTo(100, 5);
    expect(framing.left).toBeCloseTo(-40, 5);
    expect(framing.top).toBeCloseTo(50, 5);

    // Feet sit bottomMarginFraction above the frame's bottom edge.
    const frameBottom = framing.centerY + framing.bottom;
    expect(box.min.y - frameBottom).toBeCloseTo(0.0237 * 100, 5);
    expect(framing.centerY).toBeCloseTo(52.63, 5);
  });

  it('fits the WIDTH when the body is wider than the portrait width fraction', () => {
    const box = bodyBox(-60, 0, 120, 10);
    const framing = computeOrthoFraming(box, BOX_ASPECT, BOX_ASPECT);

    const frameWidth = framing.right - framing.left;
    expect(120 / frameWidth).toBeCloseTo(0.8284, 4);
    // The frame still matches the canvas aspect, so nothing distorts.
    expect(frameWidth / (framing.top - framing.bottom)).toBeCloseTo(BOX_ASPECT, 6);
  });

  it('fits the HEIGHT when the body is tall and narrow', () => {
    const box = bodyBox(-5, 0, 10, 92.33);
    const framing = computeOrthoFraming(box, BOX_ASPECT, BOX_ASPECT);

    expect(framing.top - framing.bottom).toBeCloseTo(100, 5);
    expect(10 / (framing.right - framing.left)).toBeLessThan(
      AVATAR_FRAMING_PORTRAIT.contentWidthFraction,
    );
  });

  it('never re-fits per state: the same box always yields the same frame', () => {
    const box = bodyBox(-33, 0, 66, 92);
    expect(computeOrthoFraming(box, BOX_ASPECT, BOX_ASPECT)).toEqual(
      computeOrthoFraming(box, BOX_ASPECT, BOX_ASPECT),
    );
  });

  it('returns a finite centred frame for an empty measurement', () => {
    const framing = computeOrthoFraming(new Box3(), BOX_ASPECT, BOX_ASPECT);

    expect(Number.isFinite(framing.left)).toBe(true);
    expect(Number.isFinite(framing.centerY)).toBe(true);
    expect(framing.top).toBe(0.5);
    expect(framing.left).toBeCloseTo(-0.4, 6);
    expect(framing.centerY).toBe(0);
  });

  it('centres the camera on the measured body', () => {
    const box = bodyBox(12, 3, 40, 50);
    expect(framingCenterX(box)).toBeCloseTo(32, 6);
    expect(framingCenterX(new Box3())).toBe(0);
  });
});

describe('computeOrthoFraming — the degenerate fallback is the DECLARED aspect (R8)', () => {
  it('falls back to the DECLARED aspect, never the deleted 0.8 literal', () => {
    const box = bodyBox(-33.136, 5, 66.272, 92.33);
    // An unmeasurable canvas aspect: the declared seat aspect decides.
    expect(computeOrthoFraming(box, Number.NaN, SQUARE_ASPECT)).toEqual(
      computeOrthoFraming(box, SQUARE_ASPECT, SQUARE_ASPECT),
    );
    expect(computeOrthoFraming(box, 0, SQUARE_ASPECT)).toEqual(
      computeOrthoFraming(box, SQUARE_ASPECT, SQUARE_ASPECT),
    );
    // The discriminator: a square DECLARATION and a portrait DECLARATION must give
    // DIFFERENT frames — a frozen 0.8 would make these identical, which is exactly
    // the square-seat clipping hazard the fallback replacement removes.
    expect(computeOrthoFraming(box, Number.NaN, SQUARE_ASPECT)).not.toEqual(
      computeOrthoFraming(box, Number.NaN, BOX_ASPECT),
    );
    // …and the interim 1.0 from a `clientWidth || 1` read is NOT the fallback path.
    expect(computeOrthoFraming(box, Number.NaN, BOX_ASPECT)).toEqual(
      computeOrthoFraming(box, BOX_ASPECT, BOX_ASPECT),
    );
  });

  it('keeps a usable frame when the DECLARATION is also unusable', () => {
    const framing = computeOrthoFraming(referenceBody(), Number.NaN, Number.NaN);
    expect(Number.isFinite(framing.left)).toBe(true);
    expect(Number.isFinite(framing.centerY)).toBe(true);
    expect(framing.right - framing.left).toBeGreaterThan(0);
  });
});

describe('framingContainsBody — AC3\'s assertion seam (#3284 R4)', () => {
  it('contains the reference body at aspect 1.0 (the Home seat)', () => {
    const box = referenceBody();
    const framing = computeOrthoFraming(box, SQUARE_ASPECT, SQUARE_ASPECT);
    expect(framingContainsBody(box, framing)).toBe(true);
  });

  it('contains the reference body at the portrait art aspect 0.8 (AVATAR_MD)', () => {
    const box = referenceBody();
    const framing = computeOrthoFraming(box, BOX_ASPECT, BOX_ASPECT);
    expect(framingContainsBody(box, framing)).toBe(true);
  });

  it('holds for the union of the stamped framing clips at the square seat (12/12 read)', () => {
    // The renderer fits ONE camera per mount from the UNION of the 12
    // `AVATAR_FRAMING_CLIPS` poses (`measureBodyBox`), so the union box IS the
    // containment subject here — per-clip boxes need the parsed GLB and are the
    // live leg's read, not a unit pin. The count is reported (12 clips in the set),
    // and the comparator's own falsifiability is covered by the inflation control
    // below.
    const union = referenceBody();
    const framing = computeOrthoFraming(union, SQUARE_ASPECT, SQUARE_ASPECT);
    const contained: string[] = [];
    for (const clip of AVATAR_FRAMING_CLIPS) {
      expect(framingContainsBody(union, framing), `${clip} must be contained`).toBe(true);
      contained.push(clip);
    }
    expect(contained).toHaveLength(12);
  });

  it('REJECTS an inflated body box — the comparator is not trivially true', () => {
    const box = referenceBody();
    const framing = computeOrthoFraming(box, SQUARE_ASPECT, SQUARE_ASPECT);
    // 10% about the centre overruns the 0.0237 feet margin. (A 5% inflation still
    // fits by 0.8 px here, so 5% would be a VACUOUS control.)
    expect(framingContainsBody(inflate(box, 1.1), framing)).toBe(false);
  });

  it('rejects a body that leaves the frame on any edge', () => {
    const box = referenceBody();
    const framing = computeOrthoFraming(box, SQUARE_ASPECT, SQUARE_ASPECT);
    // Each probe pushes ONE edge past the frame the reference body produced.
    const halfWidth = (framing.right - framing.left) / 2;
    const wide = bodyBox(-halfWidth - 1, 0, (halfWidth + 1) * 2, BODY_H);
    expect(framingContainsBody(wide, framing)).toBe(false);
    const high = bodyBox(-BODY_W / 2, 0, BODY_W, framing.top - framing.bottom);
    expect(framingContainsBody(high, framing)).toBe(false);
    const sunkBelow = bodyBox(-BODY_W / 2, -1000, BODY_W, BODY_H);
    expect(framingContainsBody(sunkBelow, framing)).toBe(false);
  });

  it('reports FALSE for an unmeasurable body rather than passing vacuously', () => {
    const framing = computeOrthoFraming(referenceBody(), SQUARE_ASPECT, SQUARE_ASPECT);
    expect(framingContainsBody(new Box3(), framing)).toBe(false);
  });
});

/**
 * Spec #3246 C1 — the region geometry + refusal model (R-1.5, R-3.1 geometry
 * half, R-3.2 classifier half).
 *
 * These pins drive the REAL pure functions, never a re-implementation:
 *
 *   1. `REGION_SCOPES` is the CLOSED two-member vocabulary, asserted by
 *      SET EQUALITY (G-530) — a third member reddens it.
 *   2. `clampRegionToFrame` intersects a drag with the placed app's frame,
 *      normalises any drag direction, keeps sub-pixel precision, and returns
 *      `null` — never a degenerate region — below the minimum side/area, for a
 *      drag that encloses nothing inside the frame, or for a non-finite
 *      pointer reading.
 *   3. `classifyRegionCapture` is PURE (environment injected): the tier
 *      refuses first, then mount, then focus, then geometry — so an unfocused
 *      target REFUSES (`notFrontmost`) instead of capturing blind, and the
 *      focused control returns `null`.
 *   4. `physicalRegionRect` maps CSS → physical through the shipped recipe,
 *      anchored to the app's own frame (a second app at another screen
 *      position maps into ITS frame), clamped inside the app's physical rect.
 *      CSS px are never asserted equal to physical px (UI/UX §11).
 */

import { describe, expect, it } from 'vitest';

import {
  MIN_REGION_AREA_PX,
  MIN_REGION_SIDE_PX,
  REGION_SCOPES,
  clampRegionToFrame,
  classifyRegionCapture,
  physicalRegionRect,
  type DOMRectLike,
  type ScreenRegion,
} from '@/shared/app-intelligibility/regionSelection';

const FRAME: DOMRectLike = { left: 100, top: 50, width: 200, height: 100 };

/** A valid selection at least one side above the minimum. */
const VALID: ScreenRegion = { x: 120, y: 60, width: 80, height: 40 };

describe('REGION_SCOPES — the closed two-member scope vocabulary (R-2.3, G-530)', () => {
  it('is exactly the set {app, region} — a third member reddens this pin', () => {
    // Set equality, not a subset assertion: adding `'window'` (or any third
    // member) fails here, which is the point of a closed vocabulary.
    expect(new Set<string>(REGION_SCOPES)).toEqual(new Set<string>(['app', 'region']));
    expect(REGION_SCOPES).toEqual(['app', 'region']);
    expect(new Set<string>(REGION_SCOPES).size).toBe(REGION_SCOPES.length);
  });
});

describe('the committed minimum (R-1.5)', () => {
  it('is 24 px per side and 24×24 px² of area — one authority, not two numbers', () => {
    expect(MIN_REGION_SIDE_PX).toBe(24);
    expect(MIN_REGION_AREA_PX).toBe(MIN_REGION_SIDE_PX * MIN_REGION_SIDE_PX);
  });
});

describe('clampRegionToFrame — the selection can never leave the app frame (R-3.1)', () => {
  it('clamps a drag that runs past the frame edge to exactly the frame', () => {
    const region = clampRegionToFrame(FRAME, {
      startX: 150,
      startY: 80,
      endX: 400,
      endY: 400,
    });
    expect(region).toEqual({ x: 150, y: 80, width: 150, height: 70 });
    // Right/bottom edges ARE the frame's edges — never past them.
    expect(region!.x + region!.width).toBe(FRAME.left + FRAME.width);
    expect(region!.y + region!.height).toBe(FRAME.top + FRAME.height);
  });

  it('normalises a right-to-left, bottom-to-top drag into the enclosed rectangle', () => {
    expect(
      clampRegionToFrame(FRAME, { startX: 300, startY: 150, endX: 120, endY: 60 }),
    ).toEqual({ x: 120, y: 60, width: 180, height: 90 });
  });

  it('keeps sub-pixel CSS precision — the physical conversion starts from the exact rect', () => {
    expect(
      clampRegionToFrame(FRAME, {
        startX: 110.25,
        startY: 60.5,
        endX: 150.75,
        endY: 100.25,
      }),
    ).toEqual({ x: 110.25, y: 60.5, width: 40.5, height: 39.75 });
  });

  it('accepts a selection exactly at the minimum', () => {
    expect(
      clampRegionToFrame(FRAME, { startX: 110, startY: 60, endX: 134, endY: 84 }),
    ).toEqual({ x: 110, y: 60, width: 24, height: 24 });
  });

  it('refuses a 1-px drag — never a degenerate region', () => {
    expect(
      clampRegionToFrame(FRAME, { startX: 150, startY: 80, endX: 151, endY: 81 }),
    ).toBeNull();
  });

  it('refuses a drag one pixel below the minimum side', () => {
    expect(
      clampRegionToFrame(FRAME, { startX: 110, startY: 60, endX: 133, endY: 140 }),
    ).toBeNull();
  });

  it('refuses a drag that encloses nothing inside the frame', () => {
    expect(
      clampRegionToFrame(FRAME, { startX: 400, startY: 80, endX: 500, endY: 140 }),
    ).toBeNull();
  });

  it('refuses any drag over a zero-size frame', () => {
    const collapsed: DOMRectLike = { left: 100, top: 50, width: 0, height: 100 };
    expect(
      clampRegionToFrame(collapsed, { startX: 90, startY: 60, endX: 140, endY: 100 }),
    ).toBeNull();
  });

  it('refuses a non-finite pointer reading instead of committing NaN', () => {
    expect(
      clampRegionToFrame(FRAME, {
        startX: Number.NaN,
        startY: 60,
        endX: 140,
        endY: 100,
      }),
    ).toBeNull();
  });
});

describe('classifyRegionCapture — pure, injected environment (R-1.4 / R-1.5 / R-3.2)', () => {
  it('refuses the installed tier FIRST — even when mounted and focused', () => {
    // Removing the tier check would fall through to the focus/mount checks and
    // this valid, focused, built-in-shaped request would return null.
    expect(
      classifyRegionCapture(VALID, {
        origin: 'installed',
        mounted: true,
        webviewFocused: true,
      }),
    ).toBe('separateWebview');
  });

  it('names the tier even when the installed app is also unfocused', () => {
    expect(
      classifyRegionCapture(VALID, {
        origin: 'installed',
        mounted: false,
        webviewFocused: false,
      }),
    ).toBe('separateWebview');
  });

  it('refuses an unmounted target', () => {
    expect(
      classifyRegionCapture(VALID, {
        origin: 'built-in',
        mounted: false,
        webviewFocused: true,
      }),
    ).toBe('notMounted');
  });

  it('refuses an unfocused target with notFrontmost — the focus guard (R-3.2)', () => {
    // The Q13 pin: an unfocused target must REFUSE, not capture blind.
    expect(
      classifyRegionCapture(VALID, {
        origin: 'built-in',
        mounted: true,
        webviewFocused: false,
      }),
    ).toBe('notFrontmost');
  });

  it('does NOT refuse a focused, mounted, built-in target — the negative control', () => {
    expect(
      classifyRegionCapture(VALID, {
        origin: 'built-in',
        mounted: true,
        webviewFocused: true,
      }),
    ).toBeNull();
  });

  it('refuses a below-minimum rectangle even in a perfectly valid environment', () => {
    expect(
      classifyRegionCapture(
        { x: 120, y: 60, width: 23, height: 40 },
        { origin: 'built-in', mounted: true, webviewFocused: true },
      ),
    ).toBe('belowMinimum');
  });

  it('refuses a non-finite rectangle as belowMinimum', () => {
    expect(
      classifyRegionCapture(
        { x: 120, y: 60, width: Number.NaN, height: 40 },
        { origin: 'built-in', mounted: true, webviewFocused: true },
      ),
    ).toBe('belowMinimum');
  });
});

describe('physicalRegionRect — CSS → physical through the shipped recipe (R-3.1)', () => {
  const APP_CSS: DOMRectLike = { left: 100, top: 50, width: 200, height: 100 };
  const APP_PHYSICAL = { x: 200, y: 100, width: 400, height: 200 }; // scale 2 (dpr 2)

  it('maps the region offset from the app frame and scales by the app rect ratio', () => {
    const rect = physicalRegionRect(APP_CSS, APP_PHYSICAL, {
      x: 120,
      y: 60,
      width: 40,
      height: 20,
    });
    expect(rect).toEqual({ x: 240, y: 120, width: 80, height: 40 });
  });

  it('produces a rect INSIDE the app physical rect by construction', () => {
    const rect = physicalRegionRect(APP_CSS, APP_PHYSICAL, VALID);
    expect(rect.x).toBeGreaterThanOrEqual(APP_PHYSICAL.x);
    expect(rect.y).toBeGreaterThanOrEqual(APP_PHYSICAL.y);
    expect(rect.x + rect.width).toBeLessThanOrEqual(APP_PHYSICAL.x + APP_PHYSICAL.width);
    expect(rect.y + rect.height).toBeLessThanOrEqual(APP_PHYSICAL.y + APP_PHYSICAL.height);
  });

  it('clamps a selection at the frame edge to the app physical rect — never past it', () => {
    const rect = physicalRegionRect(APP_CSS, APP_PHYSICAL, {
      x: 290,
      y: 140,
      width: 40,
      height: 20,
    });
    expect(rect).toEqual({ x: 580, y: 280, width: 20, height: 20 });
    expect(rect.x + rect.width).toBe(APP_PHYSICAL.x + APP_PHYSICAL.width);
    expect(rect.y + rect.height).toBe(APP_PHYSICAL.y + APP_PHYSICAL.height);
  });

  it('anchors to the app frame — a second app at another screen position maps into ITS frame', () => {
    const secondCss: DOMRectLike = { left: 500, top: 300, width: 200, height: 100 };
    const secondPhysical = { x: 1000, y: 600, width: 400, height: 200 };

    const first = physicalRegionRect(APP_CSS, APP_PHYSICAL, {
      x: 110,
      y: 60,
      width: 40,
      height: 20,
    });
    const second = physicalRegionRect(secondCss, secondPhysical, {
      x: 510,
      y: 310,
      width: 40,
      height: 20,
    });

    // Same frame-relative selection (10, 10) → the same frame-relative physical
    // offset, in each app's OWN physical origin.
    expect(first).toEqual({ x: 220, y: 120, width: 80, height: 40 });
    expect(second).toEqual({ x: 1020, y: 620, width: 80, height: 40 });
    expect(second.x).not.toBe(first.x);
    expect(second.y).not.toBe(first.y);
  });

  it('relates to the UNROUNDED CSS rect (never asserts CSS px == physical px)', () => {
    const css: DOMRectLike = { left: 100, top: 50, width: 200, height: 100 };
    const physical = { x: 200, y: 100, width: 401, height: 200 }; // scale 2.005
    const scaleX = physical.width / css.width;

    const rect = physicalRegionRect(css, physical, {
      x: 110.4,
      y: 55.2,
      width: 40.6,
      height: 20.3,
    });

    const expectedLeft = physical.x + (110.4 - css.left) * scaleX;
    const expectedRight = expectedLeft + 40.6 * scaleX;
    expect(Math.abs(rect.x - expectedLeft)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(rect.x + rect.width - expectedRight)).toBeLessThanOrEqual(1);
    // The relation is not equality: CSS px and physical px differ at dpr ≠ 1.
    expect(rect.width).not.toBe(40.6);
  });

  it('falls back to a 1:1 scale for a zero-width CSS frame (defensive, never NaN)', () => {
    const collapsed: DOMRectLike = { left: 100, top: 50, width: 0, height: 100 };
    const rect = physicalRegionRect(collapsed, { x: 0, y: 0, width: 0, height: 200 }, VALID);
    expect(Number.isFinite(rect.x)).toBe(true);
    expect(Number.isFinite(rect.width)).toBe(true);
    expect(rect.width).toBeGreaterThanOrEqual(1);
  });
});

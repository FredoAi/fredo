/**
 * #2886 — the avatar-clearance placement contract (`replySurfaceLayout`), revised by
 * #3284 (per-seat clearance).
 *
 * STATIC / PRODUCT-UNIT pins for E1/E2/E4/E5/E6 (pure geometry, no DOM):
 *   - E1/E2: the placement NEVER intersects the measured avatar footprint and
 *            keeps `REPLY_AVATAR_CLEARANCE` on the placement axis.
 *   - E3:    the FACING edge is pinned at `footprint ± the SEAT's placementOffset`
 *            across the whole generation, so growth is one-directional.
 *   - E4/E6: ranked `above > right > left` at the seat (`below` is the away
 *            overlay's last resort); a candidate that would intersect the avatar,
 *            break the clearance or leave the region is REJECTED.
 *   - E5:    when no candidate is viable the surface takes the reduced extent and
 *            scrolls — never an avatar-intersecting rect.
 *
 * #3284 — the SEAT is an INPUT (`ReplyPlacementInput.seat`): the Home seat is
 * 160 × 160 and its placement offset is re-derived (14 + 10 = 24); the away overlay
 * (1:1 80 × 80 since #3465 ST-2) keeps the shipped 22 offset. The bound itself
 * (14 px) is box-independent.
 *
 * The legacy anchor-relative `computeReplyGeometry` path (the #2883 contract) is
 * pinned by the untouched `replySurfaceLayout.test.ts`; this suite pins the
 * #2886 viewport-px contract only.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  AVATAR_CLEARANCE,
  AVATAR_MOTION_RESERVE_PX,
  REPLY_AVATAR_CLEARANCE,
  REPLY_AVATAR_PLACEMENT_OFFSET,
  REPLY_BASE_H,
  REPLY_BASE_W,
  REPLY_GAP,
  REPLY_MARGIN,
  REPLY_MAX_W,
  REPLY_MIN_H,
  REPLY_MIN_USABLE_H,
  REPLY_MIN_USABLE_W,
  REPLY_TAIL,
  acceptsReplyCandidate,
  avatarClearanceFor,
  completeAvatarRect,
  computeReplyPlacement,
  deriveAwayRegion,
  separationOnAxis,
  type ReplyAvatarRect,
  type ReplyCandidate,
  type ReplyRect,
  type ReplyRegion,
} from '@/shared/components/companion/replySurfaceLayout';
import { AVATAR_HOME_SEAT, AVATAR_SM } from '@/shared/components/fredo-avatar/fredoAvatarSizes';

/** The HOME seat's declared box (160 × 160). */
const SEAT_W = AVATAR_HOME_SEAT.width;
const SEAT_H = AVATAR_HOME_SEAT.height;
/** The HOME seat's re-derived facing offset (14 + 10). */
const SEAT_OFFSET = 24;
/** Notch (58) + REPLY_MARGIN (8) — the region's already-inset top. */
const SAFE_TOP = 66;
const COLUMN_MAX_W = 960;
const COLUMN_PAD_X = 32;
/** Seat `mb="4"` (16) + the column's flex `gap={6}` (24). */
const COLUMN_GAP_ABOVE_BAR = 40;
/** 34vh — the launcher column's `paddingTop`, i.e. the seat's viewport top. */
const SEAT_TOP_FRACTION = 0.34;

function avatarAt(left: number, top: number, size = { width: SEAT_W, height: SEAT_H }): ReplyAvatarRect {
  return {
    top,
    left,
    right: left + size.width,
    bottom: top + size.height,
    width: size.width,
    height: size.height,
  };
}

/** Mirrors the launcher's measurement: window + seat top → the region. */
function regionFor(windowW: number, avatarTop: number, seatH = SEAT_H): ReplyRegion {
  const columnW = Math.min(windowW, COLUMN_MAX_W);
  const columnLeft = (windowW - columnW) / 2;
  return {
    safeTop: SAFE_TOP,
    barrierTop: avatarTop + seatH + COLUMN_GAP_ABOVE_BAR,
    boundsLeft: columnLeft + COLUMN_PAD_X + REPLY_MARGIN,
    boundsRight: columnLeft + columnW - COLUMN_PAD_X - REPLY_MARGIN,
  };
}

/** The shipped Home seat: 160×160, centred in the column, 34vh down. */
function seatScene(windowW: number, windowH: number, offsetX = 0) {
  const avatarTop = Math.round(windowH * SEAT_TOP_FRACTION);
  return {
    avatar: avatarAt(windowW / 2 - SEAT_W / 2 + offsetX, avatarTop),
    region: regionFor(windowW, avatarTop),
    viewport: { width: windowW, height: windowH },
  };
}

/** The away overlay: the 1:1 80×80 box at the same band top. */
function overlayScene(windowW: number, windowH: number) {
  const avatarTop = Math.round(windowH * SEAT_TOP_FRACTION);
  return {
    avatar: avatarAt(windowW / 2 - AVATAR_SM.width / 2, avatarTop, AVATAR_SM),
    region: regionFor(windowW, avatarTop, AVATAR_SM.height),
    viewport: { width: windowW, height: windowH },
  };
}

function intersectArea(a: ReplyRect, b: ReplyAvatarRect): number {
  const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return ix * iy;
}

describe('#3284 ST-5 — the per-seat clearance table', () => {
  it('binds 14 px = tail 10 + 4 and out-runs the card’s own spacing rhythm', () => {
    expect(REPLY_AVATAR_CLEARANCE).toBe(14);
    expect(REPLY_AVATAR_CLEARANCE).toBe(REPLY_TAIL + 4);
    // The UI/UX design constraint that must survive: separation > GAP > MARGIN,
    // with the 10 px tail strictly inside the strip (≥ 4 px of clear air).
    expect(REPLY_AVATAR_CLEARANCE).toBeGreaterThan(REPLY_GAP);
    expect(REPLY_GAP).toBeGreaterThan(REPLY_MARGIN);
    expect(REPLY_AVATAR_CLEARANCE - REPLY_TAIL).toBeGreaterThanOrEqual(4);
  });

  it('re-derives the HOME reserve from the 160 px keyframe envelope (never a literal)', () => {
    // The expression the module uses: ceil(3 + 160 × 0.03) + 2 = 10.
    const derived = Math.ceil(3 + AVATAR_HOME_SEAT.height * 0.03) + 2;
    expect(derived).toBe(10);
    expect(AVATAR_CLEARANCE.home.reserve).toBe(derived);
    // The mutation that must redden: carrying the overlay's reserve 8 gives 22.
    expect(AVATAR_CLEARANCE.home.reserve).not.toBe(AVATAR_MOTION_RESERVE_PX);
    expect(AVATAR_CLEARANCE.home.reserve).not.toBe(8);
  });

  it('pins the two seats exactly: home {14, 10, 24}, overlay {14, 8, 22}', () => {
    expect(AVATAR_CLEARANCE.home).toEqual({ clearance: 14, reserve: 10, placementOffset: 24 });
    expect(AVATAR_CLEARANCE.overlay).toEqual({ clearance: 14, reserve: 8, placementOffset: 22 });
    expect(avatarClearanceFor('home')).toBe(AVATAR_CLEARANCE.home);
    expect(avatarClearanceFor('overlay')).toBe(AVATAR_CLEARANCE.overlay);
    // offset = clearance + reserve on BOTH seats.
    for (const seat of ['home', 'overlay'] as const) {
      expect(AVATAR_CLEARANCE[seat].placementOffset).toBe(
        AVATAR_CLEARANCE[seat].clearance + AVATAR_CLEARANCE[seat].reserve,
      );
    }
  });

  it('keeps the overlay offset as the retained alias (22) — the away path is unchanged', () => {
    expect(AVATAR_MOTION_RESERVE_PX).toBe(8);
    expect(REPLY_AVATAR_PLACEMENT_OFFSET).toBe(22);
    expect(REPLY_AVATAR_PLACEMENT_OFFSET).toBe(AVATAR_CLEARANCE.overlay.placementOffset);
  });

  it('keeps the bound BOX-INDEPENDENT: both seats share the 14 px floor', () => {
    // A row expecting the bound to grow with the seat is an authoring defect by
    // construction — the tail is 10 px of ink plus fixed clear air.
    expect(AVATAR_CLEARANCE.home.clearance).toBe(REPLY_AVATAR_CLEARANCE);
    expect(AVATAR_CLEARANCE.overlay.clearance).toBe(REPLY_AVATAR_CLEARANCE);
  });

  it('binds the shrink+scroll WIDTH floor to the Home seat’s declared width', () => {
    expect(REPLY_MIN_USABLE_W).toBe(160);
    expect(REPLY_MIN_USABLE_W).toBe(AVATAR_HOME_SEAT.width);
    expect(REPLY_MIN_USABLE_H).toBe(48);
  });

  it('pins the floor as a SOURCE assertion, not the retired `SEAT_W * 2` magnitude', () => {
    // The rewritten pin: 160 === the Home seat's width. The retired form demanded
    // 320 against a 338 px side budget at the 900×600 minimum (18 px of slack, i.e.
    // no tolerance) and would silently delete both side placements.
    expect(REPLY_MIN_USABLE_W).toBe(AVATAR_HOME_SEAT.width);
    expect(REPLY_MIN_USABLE_W).not.toBe(SEAT_W * 2);
    const floorSource = readFileSync(
      resolve(process.cwd(), 'src/shared/components/companion/replySurfaceLayout.ts'),
      'utf8',
    );
    expect(floorSource).toContain('export const REPLY_MIN_USABLE_W = AVATAR_HOME_SEAT.width;');
    // …and the retired justification is gone from the module.
    expect(floorSource).not.toContain("≥ 2× the avatar's 80 px width");
  });
});

describe('#2886 — completeAvatarRect (a degenerate box can never collapse the placement)', () => {
  it('passes a real measured rect through unchanged', () => {
    const rect = avatarAt(660, 306);
    expect(completeAvatarRect(rect, { width: 160, height: 160 })).toEqual(rect);
  });

  it('completes a zero-height/zero-width box from the declared avatar size', () => {
    // The LIVE state of the wrapper that contains only the bubble: height 0.
    expect(
      completeAvatarRect(
        { top: 600, left: 460, right: 460, bottom: 600, width: 0, height: 0 },
        { width: 160, height: 160 },
      ),
    ).toEqual({ top: 600, left: 460, right: 620, bottom: 760, width: 160, height: 160 });

    // A zero-HEIGHT-only box (a full-width in-flow wrapper) keeps its width.
    expect(
      completeAvatarRect(
        { top: 600, left: 460, right: 620, bottom: 600, width: 160, height: 0 },
        { width: 160, height: 160 },
      ),
    ).toEqual({ top: 600, left: 460, right: 620, bottom: 760, width: 160, height: 160 });

    // The overlay path completes from its OWN declared box (AC5).
    expect(
      completeAvatarRect(
        { top: 600, left: 460, right: 460, bottom: 600, width: 0, height: 0 },
        AVATAR_SM,
      ),
    ).toEqual({ top: 600, left: 460, right: 540, bottom: 680, width: 80, height: 80 });
  });

  it('returns null for a missing or non-finite rect', () => {
    expect(completeAvatarRect(null, { width: 160, height: 160 })).toBeNull();
    expect(completeAvatarRect(undefined, { width: 160, height: 160 })).toBeNull();
    expect(
      completeAvatarRect(
        { top: Number.NaN, left: 0, right: 1, bottom: 1, width: 1, height: 1 },
        { width: 160, height: 160 },
      ),
    ).toBeNull();
  });
});

describe('#2886 — the acceptance rule (E4/E6)', () => {
  const avatar = avatarAt(620, 204);
  const region = regionFor(1400, 204);
  const viewport = { width: 1400, height: 900 };

  const REPLY_W_BUDGET = 880;
  const candidate = (rect: ReplyRect, placement: ReplyCandidate['placement'] = 'above'): ReplyCandidate => ({
    placement,
    rect,
    clearance: separationOnAxis(rect, avatar, placement),
    available: 226,
    widthBudget: REPLY_W_BUDGET,
    scrollable: false,
  });

  it('accepts a rect pinned at the clearance, inside the region', () => {
    const rect: ReplyRect = { left: 420, top: 66, right: 980, bottom: 180, width: 560, height: 114 };
    expect(candidate(rect).clearance).toBe(avatar.top - rect.bottom);
    expect(acceptsReplyCandidate(candidate(rect), avatar, region, viewport, 'grown')).toBe(true);
  });

  it('rejects a rect that intersects the avatar, even when it looks contained', () => {
    const rect: ReplyRect = { left: 620, top: 150, right: 900, bottom: 300, width: 280, height: 150 };
    expect(intersectArea(rect, avatar)).toBeGreaterThan(0);
    expect(acceptsReplyCandidate(candidate(rect), avatar, region, viewport, 'grown')).toBe(false);
  });

  it('rejects a rect that leaves the region (bar/tiles, column clip, notch) or the window', () => {
    const base: ReplyRect = { left: 420, top: 100, right: 980, bottom: 180, width: 560, height: 80 };
    const tooLow: ReplyRect = { ...base, bottom: region.barrierTop, top: region.barrierTop - 80 };
    const tooFarRight: ReplyRect = { ...base, right: region.boundsRight + 1 };
    const tooHigh: ReplyRect = { ...base, top: region.safeTop - 1, bottom: region.safeTop - 1 + 80 };
    const aboveWindow: ReplyRect = { ...base, left: -1, right: 559 };
    for (const rect of [tooLow, tooFarRight, tooHigh, aboveWindow]) {
      expect(acceptsReplyCandidate(candidate(rect), avatar, region, viewport, 'grown')).toBe(false);
    }
  });

  it('rejects a candidate with no usable width', () => {
    const narrow: ReplyCandidate = {
      ...candidate({ left: 420, top: 66, right: 980, bottom: 180, width: 560, height: 114 }),
      widthBudget: REPLY_MIN_USABLE_W - 1,
    };
    expect(acceptsReplyCandidate(narrow, avatar, region, viewport, 'grown')).toBe(false);
  });
});

describe('#3284 — the two shipped viewports at the 160 × 160 Home seat', () => {
  it('1400×900: `above`, bottom pinned at avatar.top − 24, height capped at 218 and scrolling', () => {
    const { avatar, region, viewport } = seatScene(1400, 900);
    expect(avatar.top).toBe(306);
    const placement = computeReplyPlacement({
      avatar,
      region,
      viewport,
      contentHeightPx: 5000,
      allowBelow: false,
      seat: 'home',
    });

    expect(placement.placement).toBe('above');
    // The facing edge is the bound (14) PLUS the SEAT's reserve (10).
    expect(placement.bottom).toBe(avatar.top - SEAT_OFFSET); // 282
    expect(placement.bottom).toBe(282);
    expect(placement.height).toBe(282 - 66); // 216
    expect(placement.top).toBe(region.safeTop);
    expect(placement.width).toBe(REPLY_MAX_W);
    expect(placement.scrollable).toBe(true);
    expect(placement.clearance).toBe(SEAT_OFFSET);
    // The live bar the tester measures: separation ∈ [bound, offset].
    expect(placement.clearance - 6.0).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
    expect(placement.clearance).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
    expect(intersectArea(placement, avatar)).toBe(0);
  });

  it('900×600 (shipped minimum): `above` is non-viable, the sides take over', () => {
    const { avatar, region, viewport } = seatScene(900, 600);
    expect(avatar.top).toBe(204);
    expect(avatar.width).toBe(160);
    expect(avatar.height).toBe(160);
    // 204 − 24 − 66 = 114 px of air < REPLY_MIN_H (120) → `above` is rejected.
    // Do NOT “fix” this by shrinking REPLY_MIN_H.
    expect(avatar.top - SEAT_OFFSET).toBe(180);
    expect(avatar.top - SEAT_OFFSET - region.safeTop).toBe(114);
    expect(avatar.top - SEAT_OFFSET - region.safeTop).toBeLessThan(REPLY_MIN_H);

    const placement = computeReplyPlacement({
      avatar,
      region,
      viewport,
      contentHeightPx: 5000,
      allowBelow: false,
      seat: 'home',
    });

    expect(placement.placement).toBe('right');
    expect(placement.left).toBe(avatar.right + SEAT_OFFSET);
    expect(placement.left - avatar.right).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
    expect(placement.bottom).toBe(region.barrierTop - REPLY_MARGIN);
    expect(placement.scrollable).toBe(true);
    expect(placement.clearance).toBe(SEAT_OFFSET);
    expect(intersectArea(placement, avatar)).toBe(0);
    // The measured side band: taller than the 120 floor and at least the 160 width
    // floor — the seat growth GREW the side band by 60 px (barrierTop 344 → 404).
    expect(placement.height).toBeGreaterThanOrEqual(REPLY_MIN_H);
    expect(placement.width).toBeGreaterThanOrEqual(REPLY_MIN_USABLE_W);
    // The measured side budget the 160 floor leaves room inside (338 px per the
    // plan's arithmetic; this suite's column model gives 306 at 900 px wide).
    expect(region.boundsRight - (avatar.right + SEAT_OFFSET)).toBeGreaterThanOrEqual(
      REPLY_MIN_USABLE_W,
    );
  });

  it('< 900 wide (dev viewport): the sides take over when `above` has no room', () => {
    const avatar = avatarAt(370, 130);
    const region: ReplyRegion = { safeTop: 66, barrierTop: 330, boundsLeft: 40, boundsRight: 860 };
    const viewport = { width: 900, height: 600 };
    const placement = computeReplyPlacement({
      avatar,
      region,
      viewport,
      contentHeightPx: 5000,
      allowBelow: false,
      seat: 'home',
    });

    expect(placement.placement).toBe('right');
    expect(placement.left).toBe(avatar.right + SEAT_OFFSET);
    expect(placement.clearance).toBe(SEAT_OFFSET);
    expect(placement.bottom).toBe(region.barrierTop - REPLY_MARGIN);
    expect(placement.right).toBeLessThanOrEqual(region.boundsRight);
    expect(intersectArea(placement, avatar)).toBe(0);
  });

  it('mirrors to `left` when the right side has no horizontal room', () => {
    const avatar = avatarAt(370, 130);
    const region: ReplyRegion = {
      safeTop: 66,
      barrierTop: 330,
      boundsLeft: 40,
      boundsRight: avatar.right + SEAT_OFFSET,
    };
    const placement = computeReplyPlacement({
      avatar,
      region,
      viewport: { width: 900, height: 600 },
      contentHeightPx: 5000,
      allowBelow: false,
      seat: 'home',
    });

    expect(placement.placement).toBe('left');
    expect(placement.right).toBe(avatar.left - SEAT_OFFSET);
    expect(placement.left).toBeGreaterThanOrEqual(region.boundsLeft);
    expect(intersectArea(placement, avatar)).toBe(0);
  });
});

describe('#3284 AC5 / #3465 ST-2 — the away overlay keeps its 22 offset at 80 × 80', () => {
  it('places a side reply exactly 22 px from the overlay footprint', () => {
    const { avatar, region, viewport } = overlayScene(900, 600);
    expect(avatar.width).toBe(80);
    expect(avatar.height).toBe(80);
    const placement = computeReplyPlacement({
      avatar,
      region,
      viewport,
      contentHeightPx: 5000,
      allowBelow: true,
      seat: 'overlay',
    });

    expect(placement.placement).toBe('right');
    expect(placement.left - avatar.right).toBe(REPLY_AVATAR_PLACEMENT_OFFSET);
    expect(placement.clearance).toBe(REPLY_AVATAR_PLACEMENT_OFFSET);
    expect(intersectArea(placement, avatar)).toBe(0);
  });

  it('selects the OVERLAY offset for the same scene the HOME seat places at 24', () => {
    const seat = seatScene(1400, 900);
    const overlay = overlayScene(1400, 900);
    const seatPlacement = computeReplyPlacement({
      ...seat,
      contentHeightPx: 5000,
      allowBelow: false,
      seat: 'home',
    });
    const overlayPlacement = computeReplyPlacement({
      ...overlay,
      contentHeightPx: 5000,
      allowBelow: true,
      seat: 'overlay',
    });
    expect(seatPlacement.bottom).toBe(seat.avatar.top - SEAT_OFFSET);
    expect(overlayPlacement.clearance).toBe(REPLY_AVATAR_PLACEMENT_OFFSET);
    expect(SEAT_OFFSET - REPLY_AVATAR_PLACEMENT_OFFSET).toBe(2);
  });
});

describe('#2886 — a one-liner keeps today’s 240×120 (E5) at the placement offset', () => {
  it('1400×900: the base card is centred on the avatar, 24 px above it, no scroller', () => {
    const { avatar, region, viewport } = seatScene(1400, 900);
    const placement = computeReplyPlacement({
      avatar,
      region,
      viewport,
      contentHeightPx: 40,
      allowBelow: false,
      seat: 'home',
    });

    expect(placement.tier).toBe('base');
    expect(placement.placement).toBe('above');
    expect(placement.width).toBe(REPLY_BASE_W);
    expect(placement.height).toBe(REPLY_BASE_H);
    expect(placement.scrollable).toBe(false);
    expect(placement.left + placement.width / 2).toBe(avatar.left + avatar.width / 2);
    expect(placement.bottom).toBe(avatar.top - SEAT_OFFSET);
    expect(placement.clearance).toBe(SEAT_OFFSET);
    expect(placement.clearance).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
  });

  it('900×600: the one-liner ALSO flips to `right` — still 240×120 base, no scroller', () => {
    const { avatar, region, viewport } = seatScene(900, 600);
    const placement = computeReplyPlacement({
      avatar,
      region,
      viewport,
      contentHeightPx: 40,
      allowBelow: false,
      seat: 'home',
    });

    expect(placement.placement).toBe('right');
    expect(placement.tier).toBe('base');
    expect(placement.width).toBe(REPLY_BASE_W);
    expect(placement.height).toBe(REPLY_BASE_H);
    expect(placement.scrollable).toBe(false);
    expect(placement.left).toBe(avatar.right + SEAT_OFFSET);
    expect(placement.left - avatar.right).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
    expect(intersectArea(placement, avatar)).toBe(0);
  });
});

describe('#2886 — the facing edge is pinned across the whole generation (E3)', () => {
  it('holds the bottom edge at avatar.top − 24 and grows only upward', () => {
    const { avatar, region, viewport } = seatScene(1400, 900);
    const heights: number[] = [];
    for (const contentHeightPx of [0, 93, 150, 400, 5000]) {
      const placement = computeReplyPlacement({
        avatar,
        region,
        viewport,
        contentHeightPx,
        allowBelow: false,
        seat: 'home',
      });
      expect(placement.placement).toBe('above');
      expect(placement.bottom).toBe(avatar.top - SEAT_OFFSET);
      expect(placement.top).toBeGreaterThanOrEqual(region.safeTop);
      expect(intersectArea(placement, avatar)).toBe(0);
      heights.push(placement.height);
    }
    // Growth is monotonic: base 120 → the content height → the cap.
    for (let i = 1; i < heights.length; i += 1) {
      expect(heights[i]).toBeGreaterThanOrEqual(heights[i - 1]);
    }
    expect(heights[0]).toBe(REPLY_BASE_H);
    expect(heights[heights.length - 1]).toBe(216);
  });
});

describe('#2886 — the never-cover invariant holds for every scene (E1/E4/E6)', () => {
  const windows: Array<[number, number]> = [
    [900, 600],
    [1024, 768],
    [1280, 800],
    [1400, 900],
    [1600, 1000],
    [900, 450],
  ];

  it('never intersects the avatar, never leaves the region, never picks a seat `below`', () => {
    for (const [windowW, windowH] of windows) {
      for (const offset of [-250, -120, 0, 120, 250]) {
        for (const contentHeightPx of [0, 40, 93, 500, 5000]) {
          const { avatar, region, viewport } = seatScene(windowW, windowH, offset);
          const placement = computeReplyPlacement({
            avatar,
            region,
            viewport,
            contentHeightPx,
            allowBelow: false,
            seat: 'home',
          });

          expect(['above', 'right', 'left']).toContain(placement.placement);
          expect(intersectArea(placement, avatar)).toBe(0);
          expect(placement.clearance).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
          expect(placement.width).toBeGreaterThan(0);
          expect(placement.height).toBeGreaterThan(0);
          // Region + window containment.
          expect(placement.left).toBeGreaterThanOrEqual(region.boundsLeft);
          expect(placement.right).toBeLessThanOrEqual(region.boundsRight);
          expect(placement.top).toBeGreaterThanOrEqual(region.safeTop);
          expect(placement.bottom).toBeLessThanOrEqual(region.barrierTop - REPLY_MARGIN);
          expect(placement.top).toBeGreaterThanOrEqual(0);
          expect(placement.bottom).toBeLessThanOrEqual(windowH);
          expect(placement.left).toBeGreaterThanOrEqual(0);
          expect(placement.right).toBeLessThanOrEqual(windowW);
        }
      }
    }
  });

  it('uses `below` only when the caller allows it (the away overlay)', () => {
    // The shipped away scene: an 80 × 80 overlay footprint, no room above, and
    // both side budgets narrower than the base card (240) — so the legacy `below`
    // rank is the only viable candidate, exactly as before #3284.
    const avatar = avatarAt(660, 100, AVATAR_SM);
    const region: ReplyRegion = { safeTop: 66, barrierTop: 400, boundsLeft: 500, boundsRight: 900 };
    const viewport = { width: 900, height: 600 };

    const seat = computeReplyPlacement({
      avatar,
      region,
      viewport,
      contentHeightPx: 5000,
      allowBelow: false,
      seat: 'home',
    });
    expect(['above', 'right', 'left']).toContain(seat.placement);
    expect(intersectArea(seat, avatar)).toBe(0);
    expect(seat.placement).not.toBe('below');

    const away = computeReplyPlacement({
      avatar,
      region,
      viewport,
      contentHeightPx: 0,
      allowBelow: true,
      seat: 'overlay',
    });
    expect(away.placement).toBe('below');
    expect(away.top).toBe(avatar.bottom + REPLY_AVATAR_PLACEMENT_OFFSET);
    expect(away.clearance).toBe(REPLY_AVATAR_PLACEMENT_OFFSET);
    expect(away.clearance).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
    expect(intersectArea(away, avatar)).toBe(0);
  });
});

describe('#2886 — no viable candidate ⇒ reduced extent + scroll, never an overlap (E5)', () => {
  it('degrades with `scrollable: true`, keeping the clearance and the pinned facing edge', () => {
    // above-air 20 px and side extent 26 px: below REPLY_MIN_H / the floor.
    const avatar = avatarAt(410, 100);
    const region: ReplyRegion = { safeTop: 66, barrierTop: 100, boundsLeft: 40, boundsRight: 860 };
    const placement = computeReplyPlacement({
      avatar,
      region,
      viewport: { width: 900, height: 600 },
      contentHeightPx: 5000,
      allowBelow: false,
      seat: 'home',
    });

    expect(placement.scrollable).toBe(true);
    expect(placement.placement).toBe('above');
    expect(placement.bottom).toBe(avatar.top - SEAT_OFFSET);
    expect(placement.clearance).toBe(SEAT_OFFSET);
    expect(intersectArea(placement, avatar)).toBe(0);
    // The floor is honoured when the region can afford it; here the region itself
    // is smaller than the floor (the documented dev-only residual).
    expect(placement.height).toBeGreaterThan(0);
    expect(placement.height).toBeLessThanOrEqual(REPLY_MIN_USABLE_H);
    expect(placement.width).toBeGreaterThan(0);
  });

  it('floors the degraded height at REPLY_MIN_USABLE_H when the region can afford it', () => {
    // above-air 74 px (≥ the 48 px floor, < REPLY_MIN_H) and no side room at all;
    // short content so the floor — not the content — sets the height.
    const avatar = avatarAt(410, 140);
    const region: ReplyRegion = {
      safeTop: 66,
      barrierTop: 148,
      boundsLeft: avatar.left - SEAT_OFFSET,
      boundsRight: avatar.right + SEAT_OFFSET,
    };
    const placement = computeReplyPlacement({
      avatar,
      region,
      viewport: { width: 900, height: 600 },
      contentHeightPx: 10,
      allowBelow: false,
      seat: 'home',
    });

    expect(placement.placement).toBe('above');
    expect(placement.height).toBe(REPLY_MIN_USABLE_H);
    expect(placement.scrollable).toBe(true);
    expect(placement.bottom).toBe(avatar.top - SEAT_OFFSET);
    expect(intersectArea(placement, avatar)).toBe(0);
  });
});

describe('#2886 — deriveAwayRegion', () => {
  it('tightens the viewport bounds with the published launcher region', () => {
    const published = {
      region: { safeTop: 66, barrierTop: 500, boundsLeft: 260, boundsRight: 1140 },
      viewport: { width: 1400, height: 900 },
    };
    expect(deriveAwayRegion(published, { width: 1400, height: 900 })).toEqual({
      safeTop: 66,
      barrierTop: 500,
      boundsLeft: REPLY_MARGIN,
      boundsRight: 1400 - REPLY_MARGIN,
    });
  });

  it('falls back to the viewport inset by REPLY_MARGIN without a publication (terminal window)', () => {
    expect(deriveAwayRegion(null, { width: 800, height: 600 })).toEqual({
      safeTop: REPLY_MARGIN,
      barrierTop: 600 - REPLY_MARGIN,
      boundsLeft: REPLY_MARGIN,
      boundsRight: 800 - REPLY_MARGIN,
    });
  });

  it('clamps a published barrier that would leave the viewport', () => {
    const published = {
      region: { safeTop: 66, barrierTop: 5000, boundsLeft: 0, boundsRight: 0 },
      viewport: { width: 800, height: 600 },
    };
    expect(deriveAwayRegion(published, { width: 800, height: 600 }).barrierTop).toBe(600 - REPLY_MARGIN);
  });
});

/**
 * #2886 round 2 (F1) — the anchor must be the avatar's LAYOUT box, never the
 * animated wrapper's transformed rect.
 *
 * This is a documented STATIC pin (the same pattern the #2883 `SpeechBubble`
 * suite uses for its source invariants): a jsdom test cannot produce a real CSS
 * animation, so the binding guarantee is asserted against the ONE function that
 * produces the placement footprint. The round-1 defect was exactly this read —
 * `wrapperRef.current.getBoundingClientRect()` returned the IDLE/HAPPY frame, so
 * the placement tracked a 6.0 px bob (facing edge moved 3.37 px, strip 8.00 px).
 */
describe('#2886 — the placement footprint is the MOTION-INVARIANT layout box (static pin)', () => {
  const ENTITY_PATH = 'src/shared/components/companion/CompanionEntity.tsx';
  const entitySource = readFileSync(resolve(process.cwd(), ENTITY_PATH), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );

  /** The ONE function that builds the placement footprint. */
  function measureAvatarRectSource(): string {
    const start = entitySource.indexOf('const measureAvatarRect = useCallback(');
    expect(start).toBeGreaterThanOrEqual(0);
    const endMarker = '}, [surface, displayPos.x, displayPos.y, seatBox]);';
    const end = entitySource.indexOf(endMarker, start);
    expect(end).toBeGreaterThan(start);
    return entitySource.slice(start, end);
  }

  it('derives the seat box from the offset chain and the overlay box from displayPos', () => {
    const body = measureAvatarRectSource();
    // The seat: the offsetParent's viewport box + its border + the element's
    // offsets − its scroll (the same transform-immune source `getAvatarSize` uses).
    for (const term of [
      'offsetParent',
      'clientTop',
      'clientLeft',
      'offsetTop',
      'offsetLeft',
      'scrollTop',
      'scrollLeft',
      'offsetWidth',
      'offsetHeight',
    ]) {
      expect(body).toContain(term);
    }
    // The away overlay (`position: fixed`, `offsetParent === null`): the declared
    // position + size, never the transformed rect.
    expect(body).toContain('displayPos');
  });

  it('never reads the ANIMATED wrapper’s getBoundingClientRect', () => {
    const body = measureAvatarRectSource();
    // The measured element's own rect IS the animated box — reading it is the
    // defect. Exactly ONE rect read survives, and it belongs to the (static)
    // `offsetParent` that supplies the viewport origin — never `el`/`wrapperRef`.
    const rectReads = body.match(/[\w$.]+\.getBoundingClientRect\(\)/g) ?? [];
    expect(rectReads).toEqual(['parent.getBoundingClientRect()']);
    expect(body).not.toMatch(/\bel\s*\.\s*getBoundingClientRect/);
    // The wrapper's OWN size is read transform-immune (`offsetWidth/offsetHeight`).
    expect(body).toMatch(/el\.offsetWidth/);
    expect(body).toMatch(/el\.offsetHeight/);
  });

  it('keeps the rAF coalescing, the epsilon guard and the degenerate-rect safety net', () => {
    expect(entitySource).toContain('requestAnimationFrame');
    expect(entitySource).toContain('nearAvatarRect(prev, next)');
    expect(entitySource).toContain('AVATAR_RECT_EPSILON_PX');
    expect(measureAvatarRectSource()).toContain('completeAvatarRect');
  });

  it('#3284 — completes a degenerate box from the SURFACE’S seat, never one frozen pair', () => {
    const body = measureAvatarRectSource();
    // The fallback is the seat table entry for THIS surface…
    expect(body).toContain('completeAvatarRect(raw, seatBox)');
    // …so the pre-change single-box fallback (AVATAR_SM for both surfaces) is gone.
    expect(body).not.toContain('completeAvatarRect(raw, AVATAR_SM)');
  });
});

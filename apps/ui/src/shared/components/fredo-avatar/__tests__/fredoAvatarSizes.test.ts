import { describe, expect, it } from 'vitest';

import {
  AVATAR_HOME_SEAT,
  AVATAR_HOME_SEAT_CSS,
  AVATAR_MD,
  AVATAR_OVERLAY,
  AVATAR_SEAT,
  AVATAR_SEAT_CSS,
  AVATAR_SIZE,
  AVATAR_SIZE_ASPECT,
  AVATAR_SM,
  AVATAR_SM_CSS,
  FREDO_AVATAR_ASPECT_PORTRAIT,
  FREDO_AVATAR_ASPECT_SQUARE,
  aspectHeight,
  avatarSeatCss,
  avatarSeatForSurface,
  toCssPx,
} from '../fredoAvatarSizes';

/**
 * #2870 ST-3-R3 — the Chakra-prop size conversion.
 *
 * Chakra v3 resolves a BARE NUMBER in `width`/`height` to a theme `sizes`
 * token (`width={80}` → `sizes.80` = 320px), so the reserved seat must pass a
 * unit STRING. These pins lock BOTH halves of the contract:
 *   - the numeric boxes stay numeric (inline styles / teleport math / speech-bubble
 *     consumers depend on numbers);
 *   - the shared conversion returns the unit-string pairs Chakra needs.
 *
 * #3284 ST-6 — the SEAT contract; **Spec #3465 ST-2** — both seats are 1:1 now:
 * the Home seat is 160 × 160 and the away overlay is 80 × 80, both declared ONCE
 * in `AVATAR_SEAT` with `FREDO_AVATAR_ASPECT_SQUARE` so the rendered ratio matches
 * the home seat. A half-migration (a carried portrait height, a seat that inherits
 * its sibling's entry) must redden here. `AVATAR_MD` stays 132 × 165 portrait.
 */
describe('fredoAvatarSizes — shared px-string conversion (#2870 ST-3-R3)', () => {
  it('keeps AVATAR_SM numeric (80 × 80) for the overlay/inline-style consumers', () => {
    expect(AVATAR_SM).toEqual({ width: 80, height: 80 });
    expect(typeof AVATAR_SM.width).toBe('number');
    expect(typeof AVATAR_SM.height).toBe('number');
  });

  it('toCssPx converts a numeric px length to its CSS unit string', () => {
    expect(toCssPx(80)).toBe('80px');
    expect(toCssPx(100)).toBe('100px');
    expect(toCssPx(160)).toBe('160px');
  });

  it('AVATAR_SM_CSS is the unit-string pair derived from AVATAR_SM (never bare numbers)', () => {
    expect(AVATAR_SM_CSS).toEqual({ width: '80px', height: '80px' });
    expect(AVATAR_SM_CSS.width).toBe(toCssPx(AVATAR_SM.width));
    expect(AVATAR_SM_CSS.height).toBe(toCssPx(AVATAR_SM.height));
  });
});

describe('#3284 ST-1 — the declared per-seat aspect table (R2)', () => {
  it('derives the Home seat height from 1:1 — never a free portrait literal', () => {
    expect(FREDO_AVATAR_ASPECT_SQUARE).toEqual({ width: 1, height: 1 });
    expect(AVATAR_SEAT.home.aspect).toBe(FREDO_AVATAR_ASPECT_SQUARE);
    expect(AVATAR_SEAT.home.width).toBe(160);
    // The mutation that must redden: `height: 100` (or any carried portrait
    // literal) as the Home height — 160 is DERIVED, so 100 ≠ aspectHeight(160, 1:1).
    expect(AVATAR_SEAT.home.height).toBe(aspectHeight(160, FREDO_AVATAR_ASPECT_SQUARE));
    expect(AVATAR_SEAT.home.height).toBe(160);
    expect(AVATAR_SEAT.home.height).not.toBe(100);
    expect(AVATAR_SEAT.home.height).not.toBe(AVATAR_SEAT.home.width * (1264 / 1014));
  });

  it('paints the away overlay as a 1:1 square at 80 × 80 — the same ratio as home (#3465 ST-2)', () => {
    expect(FREDO_AVATAR_ASPECT_SQUARE).toEqual({ width: 1, height: 1 });
    expect(AVATAR_SEAT.overlay.aspect).toBe(FREDO_AVATAR_ASPECT_SQUARE);
    expect(AVATAR_SEAT.overlay.width).toBe(80);
    expect(AVATAR_SEAT.overlay.height).toBe(aspectHeight(80, FREDO_AVATAR_ASPECT_SQUARE));
    expect(AVATAR_SEAT.overlay.height).toBe(80);
    // The rendered width:height ratio equals the home seat's ratio (1.0).
    expect(AVATAR_SEAT.overlay.width / AVATAR_SEAT.overlay.height).toBe(1);
    expect(AVATAR_SEAT.overlay.width / AVATAR_SEAT.overlay.height).toBe(
      AVATAR_SEAT.home.width / AVATAR_SEAT.home.height,
    );
  });

  it('declares the two seats with their own boxes and ONE shared square ratio (Home untouched)', () => {
    expect(AVATAR_SEAT.home).not.toEqual(AVATAR_SEAT.overlay);
    expect(AVATAR_SEAT.home.aspect).toBe(AVATAR_SEAT.overlay.aspect);
    expect(AVATAR_SEAT.home.aspect).toBe(FREDO_AVATAR_ASPECT_SQUARE);
    // Square in both dimensions on both seats; the overlay box is 80, the home 160.
    expect(AVATAR_SEAT.home.width).toBe(AVATAR_SEAT.home.height);
    expect(AVATAR_SEAT.overlay.width).toBe(AVATAR_SEAT.overlay.height);
    expect(AVATAR_SEAT.overlay.width).not.toBe(AVATAR_SEAT.home.width);
  });

  it('paints each seat with its own FredoAvatar size (no shared "sm")', () => {
    expect(AVATAR_SEAT.home.size).toBe('home');
    expect(AVATAR_SEAT.overlay.size).toBe('sm');
    expect(AVATAR_SEAT.home.size).not.toBe(AVATAR_SEAT.overlay.size);
  });

  it('exposes the home target and the overlay box from the SAME table', () => {
    expect(AVATAR_HOME_SEAT).toEqual({ width: 160, height: 160 });
    expect(AVATAR_OVERLAY).toEqual({ width: 80, height: 80 });
    // `AVATAR_SM` is RETAINED as the overlay alias — its meaning is the away box.
    expect(AVATAR_SM).toBe(AVATAR_OVERLAY);
    expect(AVATAR_HOME_SEAT).not.toEqual(AVATAR_OVERLAY);
    // The portrait ratio stays frozen for the committed art / AVATAR_MD only.
    expect(FREDO_AVATAR_ASPECT_PORTRAIT).toEqual({ width: 1014, height: 1264 });
  });

  it('keeps AVATAR_MD at 132 × 165 (component-only, unchanged)', () => {
    expect(AVATAR_MD).toEqual({ width: 132, height: 165 });
  });

  it('maps a CompanionEntity surface to its seat — ONE mapping, no second vocabulary', () => {
    expect(avatarSeatForSurface('seat')).toBe('home');
    expect(avatarSeatForSurface('overlay')).toBe('overlay');
  });
});

describe('#3284 ST-1 — the painting sizes (R1/R7)', () => {
  it('AVATAR_SIZE.home IS the Home seat box; sm IS the overlay box', () => {
    expect(AVATAR_SIZE.home).toBe(AVATAR_HOME_SEAT);
    expect(AVATAR_SIZE.sm).toBe(AVATAR_OVERLAY);
    expect(AVATAR_SIZE.md).toBe(AVATAR_MD);
    expect(AVATAR_SIZE[AVATAR_SEAT.home.size]).toBe(AVATAR_HOME_SEAT);
    expect(AVATAR_SIZE[AVATAR_SEAT.overlay.size]).toBe(AVATAR_OVERLAY);
  });

  it('declares the aspect each painted size uses — derived from the seat table', () => {
    expect(AVATAR_SIZE_ASPECT.home).toBe(AVATAR_SEAT.home.aspect);
    expect(AVATAR_SIZE_ASPECT.sm).toBe(AVATAR_SEAT.overlay.aspect);
    expect(AVATAR_SIZE_ASPECT.md).toBe(FREDO_AVATAR_ASPECT_PORTRAIT);
    // Both seat sizes are SQUARE (same ratio as each other); the component-only
    // `md` keeps the portrait art ratio — a carried portrait on either seat reddens.
    expect(AVATAR_SIZE_ASPECT.home).toBe(FREDO_AVATAR_ASPECT_SQUARE);
    expect(AVATAR_SIZE_ASPECT.sm).toBe(FREDO_AVATAR_ASPECT_SQUARE);
    expect(AVATAR_SIZE_ASPECT.home).toBe(AVATAR_SIZE_ASPECT.sm);
    expect(AVATAR_SIZE_ASPECT.md).not.toBe(FREDO_AVATAR_ASPECT_SQUARE);
  });

  it('renders each seat as a Chakra unit-string pair from the ONE table', () => {
    expect(AVATAR_SEAT_CSS.home).toEqual({ width: '160px', height: '160px' });
    expect(AVATAR_SEAT_CSS.overlay).toEqual({ width: '80px', height: '80px' });
    expect(AVATAR_HOME_SEAT_CSS).toEqual(AVATAR_SEAT_CSS.home);
    expect(AVATAR_SM_CSS).toEqual(AVATAR_SEAT_CSS.overlay);
    expect(avatarSeatCss('home')).toEqual(AVATAR_HOME_SEAT_CSS);
    expect(avatarSeatCss('overlay')).toEqual(AVATAR_SM_CSS);
  });
});

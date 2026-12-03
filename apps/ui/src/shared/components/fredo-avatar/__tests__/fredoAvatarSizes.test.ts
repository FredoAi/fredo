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
 * #3284 ST-6 — the SEAT contract. The single frozen portrait aspect is retired: the
 * Home seat is 1:1 at 160 × 160 and the away overlay keeps 1014:1264 at 80 × 100,
 * both declared ONCE in `AVATAR_SEAT`. A half-migration (a carried portrait height, a
 * seat that inherits its sibling's entry) must redden here.
 */
describe('fredoAvatarSizes — shared px-string conversion (#2870 ST-3-R3)', () => {
  it('keeps AVATAR_SM numeric (80 × 100) for the overlay/inline-style consumers', () => {
    expect(AVATAR_SM).toEqual({ width: 80, height: 100 });
    expect(typeof AVATAR_SM.width).toBe('number');
    expect(typeof AVATAR_SM.height).toBe('number');
  });

  it('toCssPx converts a numeric px length to its CSS unit string', () => {
    expect(toCssPx(80)).toBe('80px');
    expect(toCssPx(100)).toBe('100px');
    expect(toCssPx(160)).toBe('160px');
  });

  it('AVATAR_SM_CSS is the unit-string pair derived from AVATAR_SM (never bare numbers)', () => {
    expect(AVATAR_SM_CSS).toEqual({ width: '80px', height: '100px' });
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

  it('keeps the away overlay on the portrait ratio at 80 × 100 (AC5)', () => {
    expect(FREDO_AVATAR_ASPECT_PORTRAIT).toEqual({ width: 1014, height: 1264 });
    expect(AVATAR_SEAT.overlay.aspect).toBe(FREDO_AVATAR_ASPECT_PORTRAIT);
    expect(AVATAR_SEAT.overlay.width).toBe(80);
    expect(AVATAR_SEAT.overlay.height).toBe(aspectHeight(80, FREDO_AVATAR_ASPECT_PORTRAIT));
    expect(AVATAR_SEAT.overlay.height).toBe(100);
  });

  it('declares the two seats independently and NOT equal (R7 / AC5)', () => {
    expect(AVATAR_SEAT.home).not.toEqual(AVATAR_SEAT.overlay);
    expect(AVATAR_SEAT.home.aspect).not.toEqual(AVATAR_SEAT.overlay.aspect);
    // Square in both dimensions; the overlay is the portrait box.
    expect(AVATAR_SEAT.home.width).toBe(AVATAR_SEAT.home.height);
    expect(AVATAR_SEAT.overlay.width).not.toBe(AVATAR_SEAT.overlay.height);
  });

  it('paints each seat with its own FredoAvatar size (no shared "sm")', () => {
    expect(AVATAR_SEAT.home.size).toBe('home');
    expect(AVATAR_SEAT.overlay.size).toBe('sm');
    expect(AVATAR_SEAT.home.size).not.toBe(AVATAR_SEAT.overlay.size);
  });

  it('exposes the AC1 target and the AC5 control from the SAME table', () => {
    expect(AVATAR_HOME_SEAT).toEqual({ width: 160, height: 160 });
    expect(AVATAR_OVERLAY).toEqual({ width: 80, height: 100 });
    // `AVATAR_SM` is RETAINED as the overlay alias — its meaning is the away box.
    expect(AVATAR_SM).toBe(AVATAR_OVERLAY);
    expect(AVATAR_HOME_SEAT).not.toEqual(AVATAR_OVERLAY);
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
    // The Home size is SQUARE — the pre-change module had ONE portrait aspect for
    // every size, so this assertion is red on the unfixed tree.
    expect(AVATAR_SIZE_ASPECT.home).not.toBe(AVATAR_SIZE_ASPECT.sm);
  });

  it('renders each seat as a Chakra unit-string pair from the ONE table', () => {
    expect(AVATAR_SEAT_CSS.home).toEqual({ width: '160px', height: '160px' });
    expect(AVATAR_SEAT_CSS.overlay).toEqual({ width: '80px', height: '100px' });
    expect(AVATAR_HOME_SEAT_CSS).toEqual(AVATAR_SEAT_CSS.home);
    expect(AVATAR_SM_CSS).toEqual(AVATAR_SEAT_CSS.overlay);
    expect(avatarSeatCss('home')).toEqual(AVATAR_HOME_SEAT_CSS);
    expect(avatarSeatCss('overlay')).toEqual(AVATAR_SM_CSS);
  });
});

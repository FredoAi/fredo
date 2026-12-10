/**
 * Spec #3383 ST-3R-7/8 — the overlay window's CLIENT-AREA box arithmetic and the
 * avatar's seat, pinned without a DOM.
 *
 * The box is the parts' INTRINSIC union + the 8 px gutter (the window is
 * `decorationless`, so the client area is the whole window). The helper never
 * clamps: the host's `clamp_box` stays the ONE clamp to `[96 × 116, 576 × 314]`
 * plus the target's work area, so the game card's 398 px union is reported
 * honestly and clamped there.
 */
import { describe, expect, it } from 'vitest';

import { AVATAR_SM } from '../../fredo-avatar/fredoAvatarSizes';
import { overlayAvatarSeat, overlayContentBox } from '../replySurfaceLayout';

const avatar = { width: AVATAR_SM.width, height: AVATAR_SM.height };

describe('overlayContentBox (Spec #3383 ST-3R-7)', () => {
  it('no part: the resting floor box is the avatar + 2 × gutter', () => {
    expect(overlayContentBox({ avatar, composer: null, reply: null })).toEqual({
      width: 96,
      height: 116,
    });
  });

  it('composer open at its resting height: 416 × 222', () => {
    expect(
      overlayContentBox({ avatar, composer: { width: 400, height: 92 }, reply: null }),
    ).toEqual({ width: 416, height: 222 });
  });

  it('composer at its max height (textarea grown + order ticker): 416 × 314 — exactly the declared ceiling', () => {
    expect(
      overlayContentBox({ avatar, composer: { width: 400, height: 184 }, reply: null }),
    ).toEqual({ width: 416, height: 314 });
  });

  it('reply card up: 256 × 250', () => {
    expect(
      overlayContentBox({ avatar, composer: null, reply: { width: 240, height: 120 } }),
    ).toEqual({ width: 256, height: 250 });
  });

  it('the game card: the intrinsic union is 224 × 398 — the HOST clamps it (the helper never clamps)', () => {
    const box = overlayContentBox({
      avatar,
      composer: null,
      reply: { width: 208, height: 268 },
    });
    expect(box).toEqual({ width: 224, height: 398 });
    // Above the declared 314 ceiling: reported honestly, clamped by the host.
    expect(box.height).toBeGreaterThan(314);
  });

  it('both up: the conservative side-placed union', () => {
    expect(
      overlayContentBox({
        avatar,
        composer: { width: 400, height: 92 },
        reply: { width: 240, height: 120 },
      }),
    ).toEqual({
      width: AVATAR_SM.width + 14 + 400 + 16, // 510
      height: AVATAR_SM.height + 14 + 120 + 16, // 250
    });
  });

  it('a measured avatar wider than the declared box drives the width', () => {
    expect(
      overlayContentBox({ avatar: { width: 120, height: 150 }, composer: null, reply: null }),
    ).toEqual({ width: 136, height: 166 });
  });
});

describe('overlayAvatarSeat (Spec #3383 ST-3R-8)', () => {
  it('is the bottom-left gutter cell at every box height', () => {
    expect(overlayAvatarSeat(116)).toEqual({ x: 8, y: 8 });
    expect(overlayAvatarSeat(222)).toEqual({ x: 8, y: 114 });
    expect(overlayAvatarSeat(314)).toEqual({ x: 8, y: 206 });
  });
});

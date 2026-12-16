/**
 * Spec #3383 ST-3R-7/8, re-cut by Spec #3465 ST-2 — the overlay window's
 * CLIENT-AREA box arithmetic and the avatar's seat, pinned without a DOM.
 *
 * The box is the STACKED column — response above, avatar, composer below —
 * computed from the parts' INTRINSIC sizes plus the 8 px gutter. The helper
 * never clamps: the host's `clamp_box` stays the ONE clamp to `[96 × 96, 576 × 440]`
 * plus the target's work area, so a taller reply is reported honestly and
 * clamped there.
 */
import { describe, expect, it } from 'vitest';

import { AVATAR_SM } from '../../fredo-avatar/fredoAvatarSizes';
import {
  COMPOSER_FACING_OFFSET,
  REPLY_MARGIN,
  avatarClearanceFor,
  overlayAvatarSeat,
  overlayContentBox,
} from '../replySurfaceLayout';

const avatar = { width: AVATAR_SM.width, height: AVATAR_SM.height };
const REPLY_OFFSET = avatarClearanceFor('overlay').placementOffset;

/** The declared stacked formula, stated independently of the implementation. */
function stacked(parts: {
  avatar: { width: number; height: number };
  composer: { width: number; height: number } | null;
  reply: { width: number; height: number } | null;
}): { width: number; height: number } {
  return {
    width: Math.max(parts.avatar.width, parts.composer?.width ?? 0, parts.reply?.width ?? 0) + 2 * REPLY_MARGIN,
    height:
      REPLY_MARGIN +
      (parts.reply ? REPLY_OFFSET + parts.reply.height : 0) +
      parts.avatar.height +
      (parts.composer ? COMPOSER_FACING_OFFSET + parts.composer.height : 0) +
      REPLY_MARGIN,
  };
}

describe('overlayContentBox (Spec #3465 ST-2 stacked column)', () => {
  it('pins the operands: square 80 × 80 avatar, 22 reply offset, 14 composer offset, 8 gutter', () => {
    expect(avatar).toEqual({ width: 80, height: 80 });
    expect(REPLY_OFFSET).toBe(22);
    expect(COMPOSER_FACING_OFFSET).toBe(14);
    expect(REPLY_MARGIN).toBe(8);
  });

  it('no part: the resting floor box is the avatar + 2 × gutter = 96 × 96', () => {
    expect(overlayContentBox({ avatar, composer: null, reply: null })).toEqual({
      width: 96,
      height: 96,
    });
  });

  it('composer only at its resting 64: 416 × 174', () => {
    const parts = { avatar, composer: { width: 400, height: 64 }, reply: null };
    expect(overlayContentBox(parts)).toEqual({ width: 416, height: 174 });
    expect(overlayContentBox(parts)).toEqual(stacked(parts));
  });

  it('composer only with the order ticker (92): 416 × 202', () => {
    const parts = { avatar, composer: { width: 400, height: 92 }, reply: null };
    expect(overlayContentBox(parts)).toEqual({ width: 416, height: 202 });
  });

  it('reply only (240 × 120): 256 × 238', () => {
    const parts = { avatar, composer: null, reply: { width: 240, height: 120 } };
    expect(overlayContentBox(parts)).toEqual({ width: 256, height: 238 });
    expect(overlayContentBox(parts)).toEqual(stacked(parts));
  });

  it('reply + resting composer: 416 × 316', () => {
    const parts = {
      avatar,
      composer: { width: 400, height: 64 },
      reply: { width: 240, height: 120 },
    };
    expect(overlayContentBox(parts)).toEqual({ width: 416, height: 316 });
    expect(overlayContentBox(parts)).toEqual(stacked(parts));
  });

  it('worst case — reply + max composer with ticker (188): 416 × 440', () => {
    const parts = {
      avatar,
      composer: { width: 400, height: 188 },
      reply: { width: 240, height: 120 },
    };
    expect(overlayContentBox(parts)).toEqual({ width: 416, height: 440 });
    expect(overlayContentBox(parts)).toEqual(stacked(parts));
  });

  it('the game card reply (208 × 268): 224 × 386 — the HOST clamps it (the helper never clamps)', () => {
    const parts = { avatar, composer: null, reply: { width: 208, height: 268 } };
    expect(overlayContentBox(parts)).toEqual({ width: 224, height: 386 });
  });

  it('a measured avatar wider than the declared box drives the width', () => {
    const parts = { avatar: { width: 120, height: 150 }, composer: null, reply: null };
    expect(overlayContentBox(parts)).toEqual({ width: 136, height: 166 });
  });

  it('every case is the stacked sum of the actually rendered parts', () => {
    const cases = [
      { avatar, composer: null, reply: null },
      { avatar, composer: { width: 400, height: 64 }, reply: null },
      { avatar, composer: { width: 400, height: 188 }, reply: null },
      { avatar, composer: null, reply: { width: 240, height: 120 } },
      { avatar, composer: { width: 400, height: 64 }, reply: { width: 240, height: 120 } },
      { avatar, composer: { width: 400, height: 188 }, reply: { width: 240, height: 120 } },
      { avatar, composer: null, reply: { width: 208, height: 268 } },
    ];
    for (const parts of cases) {
      expect(overlayContentBox(parts)).toEqual(stacked(parts));
    }
  });
});

describe('overlayAvatarSeat (Spec #3465 ST-2 reply-aware seat)', () => {
  it('is the top-left gutter cell when no reply is present — (8, 8)', () => {
    expect(overlayAvatarSeat({ reply: null })).toEqual({ x: 8, y: 8 });
  });

  it('moves down by the 22 px reply offset + reply height beneath a reply', () => {
    expect(overlayAvatarSeat({ reply: { width: 240, height: 120 } })).toEqual({ x: 8, y: 150 });
    expect(overlayAvatarSeat({ reply: { width: 208, height: 268 } })).toEqual({ x: 8, y: 298 });
  });

  it('stays in the gutter regardless of the composer (the seat ignores the composer part)', () => {
    expect(overlayAvatarSeat({ reply: null })).toEqual({ x: REPLY_MARGIN, y: REPLY_MARGIN });
  });
});

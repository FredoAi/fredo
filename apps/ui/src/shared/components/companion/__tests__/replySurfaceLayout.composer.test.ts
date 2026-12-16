/**
 * Spec #3120 (rework) ST-2, re-cut by Spec #3465 ST-2 — pure instruction-composer
 * placement.
 *
 * Work bullet (b): the composer ranks `below > above > right > left` (the
 * stacked teleported column places the composer below the avatar), keeps at
 * least `COMPOSER_FACING_OFFSET` (14 px) of facing separation, avoids the
 * visible SpeechBubble rect, stays inside the measured region/viewport, and
 * degrades (shrink + scroll) without ever covering the avatar.
 */

import { describe, expect, it } from 'vitest';

import {
  COMPOSER_FACING_OFFSET,
  COMPOSER_GAP,
  COMPOSER_H,
  COMPOSER_MAX_H,
  COMPOSER_W,
  REPLY_AVATAR_CLEARANCE,
  computeComposerPlacement,
} from '../replySurfaceLayout';
import type {
  ReplyAvatarRect,
  ReplyRect,
  ReplyRegion,
} from '../replySurfaceLayout';

const VIEWPORT = { width: 1000, height: 800 };
const REGION: ReplyRegion = { safeTop: 8, barrierTop: 800, boundsLeft: 8, boundsRight: 992 };
const SIZE = { width: COMPOSER_W, height: COMPOSER_H };

function avatar(left: number, top: number, width = 80, height = 80): ReplyAvatarRect {
  return { left, top, right: left + width, bottom: top + height, width, height };
}

function intersects(a: ReplyRect, b: ReplyRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

describe('computeComposerPlacement', () => {
  it('exports COMPOSER_FACING_OFFSET = 14 = max(COMPOSER_GAP, REPLY_AVATAR_CLEARANCE)', () => {
    expect(COMPOSER_GAP).toBe(8);
    expect(REPLY_AVATAR_CLEARANCE).toBe(14);
    expect(COMPOSER_FACING_OFFSET).toBe(14);
    expect(COMPOSER_FACING_OFFSET).toBe(Math.max(COMPOSER_GAP, REPLY_AVATAR_CLEARANCE));
  });

  it('ranks BELOW first when there is room', () => {
    const placement = computeComposerPlacement({
      avatar: avatar(400, 400),
      region: REGION,
      viewport: VIEWPORT,
      size: SIZE,
    });
    expect(placement.placement).toBe('below');
    expect(placement.top).toBe(480 + COMPOSER_FACING_OFFSET);
    expect(placement.bottom).toBeLessThanOrEqual(REGION.barrierTop - 8);
    expect(placement.clearance).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
  });

  it('centres a below placement on the avatar and clamps it inside the region', () => {
    const placement = computeComposerPlacement({
      avatar: avatar(900, 300),
      region: REGION,
      viewport: VIEWPORT,
      size: SIZE,
    });
    expect(placement.placement).toBe('below');
    // avatar centre 940, card 400 wide → centred left 740, clamped to 992 − 400 = 592.
    expect(placement.left).toBe(592);
    expect(placement.right).toBeLessThanOrEqual(REGION.boundsRight);
  });

  it('falls back to ABOVE when there is no vertical room below', () => {
    const placement = computeComposerPlacement({
      avatar: avatar(400, 700),
      region: REGION,
      viewport: VIEWPORT,
      size: SIZE,
    });
    expect(placement.placement).toBe('above');
    expect(placement.top + placement.height).toBeLessThanOrEqual(700 - REPLY_AVATAR_CLEARANCE);
    expect(placement.clearance).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
  });

  it('falls back to RIGHT when below is blocked and there is no vertical room above', () => {
    // The bubble covers the below candidate (top 124..188, centred 240..640).
    const bubble: ReplyRect = { left: 200, top: 110, right: 700, bottom: 200, width: 500, height: 90 };
    const placement = computeComposerPlacement({
      avatar: avatar(400, 30),
      region: REGION,
      viewport: VIEWPORT,
      size: SIZE,
      avoid: bubble,
    });
    expect(placement.placement).toBe('right');
    expect(placement.left).toBeGreaterThanOrEqual(480 + REPLY_AVATAR_CLEARANCE);
    expect(intersects(placement, bubble)).toBe(false);
  });

  it('falls back to LEFT when below is blocked and neither above nor the right side fits', () => {
    const bubble: ReplyRect = { left: 500, top: 110, right: 992, bottom: 200, width: 492, height: 90 };
    const placement = computeComposerPlacement({
      avatar: avatar(900, 30),
      region: REGION,
      viewport: VIEWPORT,
      size: SIZE,
      avoid: bubble,
    });
    expect(placement.placement).toBe('left');
    expect(placement.right).toBeLessThanOrEqual(900 - REPLY_AVATAR_CLEARANCE);
    expect(intersects(placement, bubble)).toBe(false);
  });

  it('returns below when room exists and never covers the avatar', () => {
    for (const top of [10, 100, 400, 700]) {
      for (const left of [10, 200, 500, 900]) {
        const footprint = avatar(left, top);
        const placement = computeComposerPlacement({
          avatar: footprint,
          region: REGION,
          viewport: VIEWPORT,
          size: SIZE,
        });
        expect(['below', 'above', 'right', 'left']).toContain(placement.placement);
        expect(intersects(placement, footprint)).toBe(false);
        expect(placement.clearance).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
      }
    }
  });

  it('never intersects the avatar and always keeps >= 14 px clearance', () => {
    for (const top of [0, 8, 60, 300, 600, 700]) {
      for (const left of [0, 8, 60, 300, 600, 900]) {
        const footprint = avatar(left, top);
        const placement = computeComposerPlacement({
          avatar: footprint,
          region: REGION,
          viewport: VIEWPORT,
          size: SIZE,
        });
        expect(intersects(placement, footprint)).toBe(false);
        expect(placement.clearance).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
      }
    }
  });

  it('avoids the visible SpeechBubble rect: a bubble blocking below sends the card to above', () => {
    const bubble: ReplyRect = { left: 200, top: 480, right: 650, bottom: 560, width: 450, height: 80 };
    const placement = computeComposerPlacement({
      avatar: avatar(400, 400),
      region: REGION,
      viewport: VIEWPORT,
      size: SIZE,
      avoid: bubble,
    });
    expect(placement.placement).toBe('above');
    expect(intersects(placement, bubble)).toBe(false);
  });

  it('avoids the visible SpeechBubble rect: a bubble blocking above leaves below chosen', () => {
    const bubble: ReplyRect = { left: 200, top: 340, right: 600, bottom: 390, width: 400, height: 50 };
    const placement = computeComposerPlacement({
      avatar: avatar(400, 400),
      region: REGION,
      viewport: VIEWPORT,
      size: SIZE,
      avoid: bubble,
    });
    expect(placement.placement).toBe('below');
    expect(intersects(placement, bubble)).toBe(false);
  });

  it('stays inside the region and the viewport at every corner', () => {
    for (const top of [0, 20, 400, 760]) {
      for (const left of [0, 20, 400, 920]) {
        const placement = computeComposerPlacement({
          avatar: avatar(left, top),
          region: REGION,
          viewport: VIEWPORT,
          size: SIZE,
        });
        expect(placement.left).toBeGreaterThanOrEqual(REGION.boundsLeft - 0.001);
        expect(placement.right).toBeLessThanOrEqual(REGION.boundsRight + 0.001);
        expect(placement.top).toBeGreaterThanOrEqual(REGION.safeTop - 0.001);
        expect(placement.bottom).toBeLessThanOrEqual(VIEWPORT.height + 0.001);
        expect(placement.right).toBeLessThanOrEqual(VIEWPORT.width + 0.001);
      }
    }
  });

  it('degrades by shrinking (never covering Fredo) when the region is tiny', () => {
    const tinyViewport = { width: 160, height: 120 };
    const tinyRegion: ReplyRegion = { safeTop: 8, barrierTop: 120, boundsLeft: 8, boundsRight: 152 };
    const footprint = avatar(8, 10);
    const placement = computeComposerPlacement({
      avatar: footprint,
      region: tinyRegion,
      viewport: tinyViewport,
      size: SIZE,
    });
    expect(intersects(placement, footprint)).toBe(false);
    expect(placement.clearance).toBeGreaterThanOrEqual(REPLY_AVATAR_CLEARANCE);
    expect(placement.scrollable).toBe(true);
    expect(placement.width).toBeLessThanOrEqual(COMPOSER_W);
  });

  it('grows the card with the textarea without changing the clearance or the below edge', () => {
    const footprint = avatar(400, 400);
    const resting = computeComposerPlacement({
      avatar: footprint,
      region: REGION,
      viewport: VIEWPORT,
      size: { width: COMPOSER_W, height: COMPOSER_H },
    });
    const grown = computeComposerPlacement({
      avatar: footprint,
      region: REGION,
      viewport: VIEWPORT,
      size: { width: COMPOSER_W, height: COMPOSER_MAX_H },
    });
    expect(resting.placement).toBe('below');
    expect(grown.placement).toBe('below');
    expect(grown.clearance).toBe(resting.clearance);
    expect(grown.top).toBe(resting.top);
    expect(grown.bottom).toBeGreaterThan(resting.bottom);
  });
});

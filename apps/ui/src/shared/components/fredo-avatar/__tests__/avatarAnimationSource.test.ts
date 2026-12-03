/**
 * Spec #3283 ST-2 — the ONE whole-element-motion rule and the stylesheet gate it
 * drives (F-AM-9 (a) + (b)).
 *
 * (a) the pure 2×2 resolver and the attribute constant;
 * (b) `companion.css` READ AS TEXT. jsdom cannot resolve the shipped stylesheets,
 *     so an `animationName` assertion there would be a false pin: what is pinned
 *     here is the selector contract — every state rule carries the
 *     `[data-avatar-anim='css']` qualifier, the state set is exactly the nine
 *     authored moods (no tenth selector — R-AV-12(c)), and NO keyframe was
 *     deleted (the poster / still / reduced-motion path has no other animator).
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  AVATAR_ANIMATION_SOURCE_ATTRIBUTE,
  resolveAvatarAnimationSource,
} from '../avatarAnimationSource';

const COMPANION_CSS = 'src/shared/components/companion/companion.css';

const readSource = (relativePath: string): string =>
  readFileSync(resolve(process.cwd(), relativePath), 'utf8');

/** The nine authored wrapper moods — the ONLY `data-state` values companion.css may key on. */
const NINE_STATES = [
  'idle',
  'talk',
  'teleport-out',
  'teleport-in',
  'thinking',
  'joking',
  'happy',
  'playful',
  'error',
] as const;

/** The ten avatar keyframes companion.css declares (the cursor keyframe is separate). */
const TEN_KEYFRAMES = [
  'fredo-talk-pulse',
  'fredo-teleport-out-motion',
  'fredo-teleport-in-motion',
  'fredo-thinking-ponder',
  'fredo-joking-jiggle',
  'fredo-happy-bounce',
  'fredo-playful-wobble',
  'fredo-error-shake',
  'fredo-teleport-out-fade',
  'fredo-teleport-in-fade',
] as const;

describe('#3283 resolveAvatarAnimationSource — the 2×2 table', () => {
  it('is `renderer` iff the shell is live AND playing', () => {
    expect(resolveAvatarAnimationSource('live', 'play')).toBe('renderer');

    // Mutation that must redden: a rule that returns 'renderer' for a still frame
    // (the live-but-still `talk` case would then lose its only animator), or for
    // the poster path.
    expect(resolveAvatarAnimationSource('live', 'still')).toBe('css');
    expect(resolveAvatarAnimationSource('poster', 'play')).toBe('css');
    expect(resolveAvatarAnimationSource('poster', 'still')).toBe('css');
  });

  it('publishes the consumer-wrapper attribute name', () => {
    expect(AVATAR_ANIMATION_SOURCE_ATTRIBUTE).toBe('data-avatar-anim');
  });
});

describe('#3283 companion.css — every state rule is gated, no keyframe deleted', () => {
  const css = readSource(COMPANION_CSS);
  const reduceStart = css.indexOf('@media (prefers-reduced-motion: reduce)');
  const outsideReduce = reduceStart === -1 ? css : css.slice(0, reduceStart);
  const reduceBlock = reduceStart === -1 ? '' : css.slice(reduceStart);

  it('carries the [data-avatar-anim=\'css\'] qualifier on all NINE state rules', () => {
    expect(reduceStart, 'companion.css must keep its reduced-motion block').toBeGreaterThan(-1);
    for (const state of NINE_STATES) {
      // Mutation that must redden: conditioning 8 of 9 (this exact selector loses
      // its qualifier and the un-gated mood animates over the mixer again).
      const rule = new RegExp(
        `\\.fredo-companion-avatar\\[data-avatar-anim='css'\\]\\[data-state='${state}'\\]\\s*\\{`,
      );
      expect(outsideReduce, `${state} state rule must be gated`).toMatch(rule);
    }
  });

  it('carries the qualifier on the THREE reduced-motion rules too (redundant, consistent)', () => {
    // Mutation that must redden: dropping the qualifier from the block. It is
    // STRICTLY redundant (reduce ⇒ still ⇒ css by construction) and is pinned as
    // consistency, never as a behaviour change.
    for (const state of NINE_STATES) {
      expect(reduceBlock, `${state} reduce selector must be gated`).toContain(
        `[data-avatar-anim='css'][data-state='${state}']`,
      );
    }
    expect(reduceBlock).toMatch(/animation:\s*none;/);
    expect(reduceBlock).toContain('fredo-teleport-out-fade');
    expect(reduceBlock).toContain('fredo-teleport-in-fade');
  });

  it('keys on exactly the NINE authored states — no tenth selector, none dropped', () => {
    const values = new Set(
      Array.from(css.matchAll(/\[data-state='([^']+)'\]/g), (match) => match[1]),
    );

    // Mutation that must redden: a new `[data-state='<emotion>']` rule (R-AV-12(c))
    // or a deleted mood.
    expect(Array.from(values).sort()).toEqual([...NINE_STATES].sort());
  });

  it('still declares all ten avatar keyframes (gated, never deleted)', () => {
    const declared = Array.from(css.matchAll(/@keyframes\s+([A-Za-z0-9_-]+)/g), (match) => match[1]);

    for (const name of TEN_KEYFRAMES) {
      expect(declared, `${name} must still be declared`).toContain(name);
    }
    // The speech-bubble cursor is out of scope and untouched.
    expect(declared).toContain('Fredo-cursor-blink');
    expect(css).toMatch(/\.fredo-cursor\s*\{\s*animation:\s*none\s*!important;\s*\}/);
  });
});

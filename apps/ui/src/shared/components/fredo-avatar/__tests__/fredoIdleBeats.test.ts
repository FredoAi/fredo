import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { AVATAR_CLIPS } from '../avatarClips';
import { DOOM_CLIPS, isDoomClipName } from '../doomClips';
import { FREDO_AVATAR_STATES } from '../fredoAvatarStates';
import {
  DEFAULT_IDLE_BEAT_RNG,
  FREDO_IDLE_BEAT_HOLD_MS,
  FREDO_IDLE_EXCLUDED_STATES,
  FREDO_IDLE_MIN_DISTINCT,
  FREDO_IDLE_POOL,
  FREDO_IDLE_RECENT_WINDOW,
  IDLE_BEAT_DELAY_MS,
  createSeededRng,
  selectIdleBeat,
} from '../fredoIdleBeats';
import type { FredoIdleState } from '../fredoIdleBeats';

/**
 * #3286 ST-1 — the idle-beat declaration + the pure selector.
 *
 * Pins the EXACT pool (23 authored states minus the seven activity-claiming ones),
 * the per-state hold derived from the authored clip length, the retired 1800 ms flat
 * window, Doom disjointness, and the seeded no-repeat / K-distinctness floor.
 *
 * Pure + synchronous — no render, no timers.
 */

/** vitest runs with cwd = apps/ui (the package root). */
const readSource = (relativePath: string): string =>
  readFileSync(resolve(process.cwd(), relativePath), 'utf8');

/** Thread a seeded selector `runs` times, newest-first history as the hook does. */
function seededSequence(seed: number, runs: number, pool?: readonly FredoIdleState[]): FredoIdleState[] {
  const rng = createSeededRng(seed);
  let history: FredoIdleState[] = [];
  const out: FredoIdleState[] = [];
  for (let i = 0; i < runs; i += 1) {
    const state = selectIdleBeat({ rng, history, ...(pool ? { pool } : {}) });
    out.push(state);
    history = [state, ...history].slice(0, FREDO_IDLE_RECENT_WINDOW);
  }
  return out;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('#3286 AC2 — FREDO_IDLE_POOL is EXACTLY the 23 authored states minus the seven', () => {
  it('is the 16 members in vocabulary order', () => {
    expect([...FREDO_IDLE_POOL]).toEqual([
      'idle',
      'happy',
      'playful',
      'joking',
      'greeting',
      'uwu',
      'love',
      'sad',
      'surprised',
      'sleepy',
      'skeptical',
      'confused',
      'silly',
      'squint',
      'angry',
      'funny',
    ]);
    expect(FREDO_IDLE_POOL).toHaveLength(16);
  });

  it('derives from the ONE vocabulary: 16 + 7 = 23, no overlap', () => {
    expect(FREDO_AVATAR_STATES).toHaveLength(23);
    const pool = new Set<string>(FREDO_IDLE_POOL);
    const excluded = new Set<string>(FREDO_IDLE_EXCLUDED_STATES);
    expect(pool.size + excluded.size).toBe(23);
    for (const state of FREDO_IDLE_EXCLUDED_STATES) expect(pool.has(state)).toBe(false);
    // The pool is exactly the vocabulary minus the exclusions (no invented member).
    for (const state of FREDO_AVATAR_STATES) {
      expect(pool.has(state) || excluded.has(state)).toBe(true);
    }
  });

  it('exports the exact exclusion set (seven, in the declared order)', () => {
    expect([...FREDO_IDLE_EXCLUDED_STATES]).toEqual([
      'talk',
      'teleport-out',
      'teleport-in',
      'thinking',
      'working',
      'listening',
      'error',
    ]);
  });

  it('is frozen and every member has its own looping authored clip', () => {
    expect(Object.isFrozen(FREDO_IDLE_POOL)).toBe(true);
    for (const state of FREDO_IDLE_POOL) {
      expect(AVATAR_CLIPS[state], `${state} must have an authored clip`).toBeDefined();
      expect(AVATAR_CLIPS[state].loop, `${state} must loop`).toBe(true);
    }
  });

  it('shares NO name with the Doom performance clips', () => {
    for (const state of FREDO_IDLE_POOL) {
      expect(isDoomClipName(state)).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(DOOM_CLIPS, state)).toBe(false);
    }
  });
});

describe('#3286 AC4 — the hold is each state\u2019s OWN authored clip length', () => {
  it('maps every entry from AVATAR_CLIPS[state].durationSeconds (1333 ms today)', () => {
    expect(Object.keys(FREDO_IDLE_BEAT_HOLD_MS)).toEqual([...FREDO_IDLE_POOL]);
    for (const state of FREDO_IDLE_POOL) {
      expect(FREDO_IDLE_BEAT_HOLD_MS[state], `${state} hold`).toBe(
        Math.round(AVATAR_CLIPS[state].durationSeconds * 1000),
      );
      expect(FREDO_IDLE_BEAT_HOLD_MS[state], `${state} hold`).toBe(1333);
      // The retired flat window must not survive.
      expect(FREDO_IDLE_BEAT_HOLD_MS[state], `${state} hold`).not.toBe(1800);
    }
  });

  it('builds the record by MAPPING the clip table, never a literal', () => {
    const source = readSource('src/shared/components/fredo-avatar/fredoIdleBeats.ts');
    expect(source).toMatch(/FREDO_IDLE_BEAT_HOLD_MS[\s\S]*Object\.fromEntries\(/);
    expect(source).toMatch(/FREDO_IDLE_POOL\.map\(/);
    expect(source).toMatch(/AVATAR_CLIPS\[s\]\.durationSeconds/);
    // A literal `1333` hold table would be the defect the mapping exists to prevent.
    expect(source).not.toMatch(/FREDO_IDLE_BEAT_HOLD_MS[^=]*=\s*Object\.freeze\(\{\s*idle:\s*\d+/);
  });
});

describe('#3286 — the constants are the pinned values', () => {
  it('exposes the 12000 ms threshold, the 2-window and K = 3', () => {
    expect(IDLE_BEAT_DELAY_MS).toBe(12000);
    expect(FREDO_IDLE_RECENT_WINDOW).toBe(2);
    expect(FREDO_IDLE_MIN_DISTINCT).toBe(3);
  });
});

describe('#3286 — createSeededRng / DEFAULT_IDLE_BEAT_RNG', () => {
  it('returns values in [0, 1)', () => {
    const rng = createSeededRng(123);
    for (let i = 0; i < 100; i += 1) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('reproduces the identical sequence for one seed and diverges for another', () => {
    expect(seededSequence(20261203, 200)).toEqual(seededSequence(20261203, 200));
    expect(seededSequence(7, 200)).not.toEqual(seededSequence(20261203, 200));
  });

  it('DEFAULT_IDLE_BEAT_RNG calls Math.random at CALL time (a spy stays effective)', () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(DEFAULT_IDLE_BEAT_RNG()).toBe(0.5);
    spy.mockReturnValue(0.25);
    expect(DEFAULT_IDLE_BEAT_RNG()).toBe(0.25);
  });
});

describe('#3286 AC1/AC3 — the seeded selector\u2019s distinctness floor', () => {
  it('never repeats inside the 2-window over 500 seeded beats', () => {
    const seq = seededSequence(20261203, 500);
    for (let i = 0; i < seq.length; i += 1) {
      if (i >= 1) expect(seq[i], `b(${i}) must differ from b(${i - 1})`).not.toBe(seq[i - 1]);
      if (i >= 2) expect(seq[i], `b(${i}) must differ from b(${i - 2})`).not.toBe(seq[i - 2]);
    }
  });

  it('holds >= 3 distinct members over every 4-beat window and >= 10 over 200 reads', () => {
    const seq = seededSequence(20261203, 200);
    // Any 3 consecutive are pairwise distinct (the window makes them so).
    for (let i = 2; i < seq.length; i += 1) {
      expect(new Set(seq.slice(i - 2, i + 1)).size, `3-window at ${i}`).toBe(3);
    }
    for (let i = 3; i < seq.length; i += 1) {
      expect(
        new Set(seq.slice(i - 3, i + 1)).size,
        `4-window at ${i}`,
      ).toBeGreaterThanOrEqual(FREDO_IDLE_MIN_DISTINCT);
    }
    expect(new Set(seq).size).toBeGreaterThanOrEqual(10);
  });

  it('never returns a constant (the pre-change `playful`-every-beat control)', () => {
    const seq = seededSequence(20261203, 50);
    expect(new Set(seq).size).toBeGreaterThan(1);
  });

  it('uses the full pool when history is empty or shorter than the window', () => {
    // History length 0 and 1 must never throw; a caller-supplied short pool still
    // returns a member (the degenerate case documented, not an error).
    expect(() => selectIdleBeat({ rng: createSeededRng(1) })).not.toThrow();
    expect(() => selectIdleBeat({ rng: createSeededRng(1), history: ['idle'] })).not.toThrow();
    // A 2-member pool with a full 2-window: eligible empties, the full pool is used.
    const pool: readonly FredoIdleState[] = ['idle', 'happy'];
    const rng = createSeededRng(3);
    for (let i = 0; i < 20; i += 1) {
      const state = selectIdleBeat({ rng, history: ['idle', 'happy'], pool });
      expect(pool).toContain(state);
    }
  });

  it('honours a caller-supplied pool and never repeats inside the window there', () => {
    const pool: readonly FredoIdleState[] = ['idle', 'happy', 'playful', 'joking'];
    const seq = seededSequence(99, 50, pool);
    for (const state of seq) expect(pool).toContain(state);
    for (let i = 1; i < seq.length; i += 1) {
      expect(seq[i]).not.toBe(seq[i - 1]);
      if (i >= 2) expect(seq[i]).not.toBe(seq[i - 2]);
    }
  });
});

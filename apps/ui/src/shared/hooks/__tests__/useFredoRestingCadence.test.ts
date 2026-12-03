import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  FREDO_IDLE_BEAT_HOLD_MS,
  FREDO_IDLE_POOL,
  IDLE_BEAT_DELAY_MS,
  createSeededRng,
  selectIdleBeat,
} from '../../components/fredo-avatar/fredoIdleBeats';
import type { FredoIdleState } from '../../components/fredo-avatar/fredoIdleBeats';
import { useFredoRestingCadence } from '../useFredoRestingCadence';
import type { FredoRestingCadenceOptions } from '../useFredoRestingCadence';

/**
 * #3286 ST-2 — the rewritten resting-cadence hook.
 *
 * Pins the varied beat (a pool draw, not a fixed `playful`), the per-state hold
 * derived from the authored clip, the three gates (active / Doom / reduced motion),
 * the single-timer discipline (no `setInterval`, cleared on unmount and on every
 * gate flip) and the primitive-only effect deps (the #523 rule).
 */

/** A constant RNG so a beat's identity is deterministic. */
const fixedRng = (value: number) => (): number => value;

/** Advance the fake clock inside `act` so React state commits flush. */
const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const firstBeatFrom = (rng: () => number): FredoIdleState =>
  selectIdleBeat({ rng, history: [] });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('#3286 AC1/AC4 — the hook draws a beat and holds it for its own clip', () => {
  it('stays idle through the delay, draws a pool member, then returns to idle', () => {
    vi.useFakeTimers();
    const rng = fixedRng(0.9);
    const beat = firstBeatFrom(rng);
    expect(beat, 'the fixed rng must draw a non-idle beat').not.toBe('idle');

    const { result } = renderHook(() => useFredoRestingCadence(false, { rng }));
    expect(result.current).toBe('idle');

    advance(IDLE_BEAT_DELAY_MS - 1);
    expect(result.current).toBe('idle'); // threshold not reached

    advance(1);
    expect(result.current).toBe(beat);

    // The hold is that state's OWN authored clip length, never a flat window.
    advance(FREDO_IDLE_BEAT_HOLD_MS[beat] - 1);
    expect(result.current).toBe(beat);
    advance(1);
    expect(result.current).toBe('idle');

    // The next beat fires after a fresh full delay.
    advance(IDLE_BEAT_DELAY_MS);
    expect(result.current).not.toBe('idle');
  });

  it('never draws the same state on two consecutive beats', () => {
    vi.useFakeTimers();
    const rng = createSeededRng(20261203);
    const { result } = renderHook(() => useFredoRestingCadence(false, { rng }));

    const seen: FredoIdleState[] = [];
    for (let i = 0; i < 5; i += 1) {
      advance(IDLE_BEAT_DELAY_MS);
      seen.push(result.current);
      advance(FREDO_IDLE_BEAT_HOLD_MS[result.current as FredoIdleState]);
    }
    expect(seen.every((s) => FREDO_IDLE_POOL.includes(s))).toBe(true);
    for (let i = 1; i < seen.length; i += 1) {
      expect(seen[i], `beat ${i} must differ from beat ${i - 1}`).not.toBe(seen[i - 1]);
    }
  });

  it('the retired `holdMs` option is inert at runtime (the hold stays clip-derived)', () => {
    vi.useFakeTimers();
    const rng = fixedRng(0.9);
    const beat = firstBeatFrom(rng);
    const retired = { holdMs: 5000 } as unknown as FredoRestingCadenceOptions;

    const { result } = renderHook(() => useFredoRestingCadence(false, { rng, ...retired }));
    advance(IDLE_BEAT_DELAY_MS);
    expect(result.current).toBe(beat);
    advance(FREDO_IDLE_BEAT_HOLD_MS[beat] - 1);
    expect(result.current).toBe(beat);
    // The hold ends at the clip-derived length, NOT the retired 5000 ms window.
    advance(1);
    expect(result.current).toBe('idle');
  });
});

describe('#3286 AC5 — the active gate cancels the beat and restarts the threshold', () => {
  it('cancels an in-flight beat and arms nothing while active', () => {
    vi.useFakeTimers();
    const rng = fixedRng(0.9);
    const { result, rerender } = renderHook(
      ({ active }: { active: boolean }) => useFredoRestingCadence(active, { rng }),
      { initialProps: { active: false } },
    );

    advance(IDLE_BEAT_DELAY_MS);
    expect(result.current).not.toBe('idle');

    rerender({ active: true });
    expect(result.current).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);

    advance(IDLE_BEAT_DELAY_MS + FREDO_IDLE_BEAT_HOLD_MS.angry + 5000);
    expect(result.current).toBe('idle');

    // Return to rest → a FULL fresh delay (no beat before it).
    rerender({ active: false });
    advance(IDLE_BEAT_DELAY_MS - 1);
    expect(result.current).toBe('idle');
    advance(1);
    expect(result.current).not.toBe('idle');
  });
});

describe('#3286 AC5/AC6 — the Doom and reduced-motion gates schedule nothing', () => {
  it('never schedules a beat while doomEngaged is true', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useFredoRestingCadence(false, { rng: fixedRng(0.9), doomEngaged: true }),
    );
    expect(result.current).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
    advance(IDLE_BEAT_DELAY_MS + FREDO_IDLE_BEAT_HOLD_MS.angry + 5000);
    expect(result.current).toBe('idle');
  });

  it('never schedules a beat while reducedMotion is true', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useFredoRestingCadence(false, { rng: fixedRng(0.9), reducedMotion: true }),
    );
    expect(result.current).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
    advance(IDLE_BEAT_DELAY_MS + FREDO_IDLE_BEAT_HOLD_MS.angry + 5000);
    expect(result.current).toBe('idle');
  });

  it('flipping doomEngaged mid-beat ends the in-flight beat', () => {
    vi.useFakeTimers();
    const rng = fixedRng(0.9);
    const { result, rerender } = renderHook(
      ({ doomEngaged }: { doomEngaged: boolean }) =>
        useFredoRestingCadence(false, { rng, doomEngaged }),
      { initialProps: { doomEngaged: false } },
    );
    advance(IDLE_BEAT_DELAY_MS);
    expect(result.current).not.toBe('idle');

    rerender({ doomEngaged: true });
    expect(result.current).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('flipping reducedMotion mid-beat ends the in-flight beat', () => {
    vi.useFakeTimers();
    const rng = fixedRng(0.9);
    const { result, rerender } = renderHook(
      ({ reducedMotion }: { reducedMotion: boolean }) =>
        useFredoRestingCadence(false, { rng, reducedMotion }),
      { initialProps: { reducedMotion: false } },
    );
    advance(IDLE_BEAT_DELAY_MS);
    expect(result.current).not.toBe('idle');

    rerender({ reducedMotion: true });
    expect(result.current).toBe('idle');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('releasing the gate re-arms a FULL 12000 ms (never a shortened remainder)', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ doomEngaged }: { doomEngaged: boolean }) =>
        useFredoRestingCadence(false, { rng: fixedRng(0.9), doomEngaged }),
      { initialProps: { doomEngaged: true } },
    );
    advance(5000);
    rerender({ doomEngaged: false });
    advance(IDLE_BEAT_DELAY_MS - 1);
    expect(result.current).toBe('idle');
    advance(1);
    expect(result.current).not.toBe('idle');
  });
});

describe('#3286 NFR-1/NFR-2 — one timer, primitive deps', () => {
  it('arms exactly one timer and clears it on unmount', () => {
    vi.useFakeTimers();
    const { unmount } = renderHook(() => useFredoRestingCadence(false, { rng: fixedRng(0.9) }));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    // Nothing is armed after unmount; running the clock must not throw.
    act(() => {
      vi.runAllTimers();
    });
  });

  it('never uses `setInterval` (one `setTimeout` ref by construction)', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/shared/hooks/useFredoRestingCadence.ts'),
      'utf8',
    );
    // The comment names `setInterval`; the ban is on the CALL, so match the call form.
    expect(source).not.toMatch(/setInterval\s*\(/);
  });

  it('a FRESH options object + rng closure every render never re-arms the cadence', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ active }: { active: boolean }) =>
        // New object identity each render; identical values → deps must not change.
        useFredoRestingCadence(active, { rng: () => 0.9, delayMs: IDLE_BEAT_DELAY_MS }),
      { initialProps: { active: false } },
    );
    for (let i = 0; i < 20; i += 1) rerender({ active: false });
    // If the options object / rng sat in the deps array the timer would re-arm each
    // render and never fire.
    advance(IDLE_BEAT_DELAY_MS);
    expect(result.current).toBe('angry');
  });
});

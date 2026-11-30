/**
 * Spec #3246 C1 — the attached-region store (R-1.3, amended by UI/UX D-1).
 *
 * The pins that matter, and the defect each one forbids:
 *
 *   1. the submit read is NON-CLEARING — a clearing "consume" would drop the
 *      subject on the `needs-clarification` ask-answer turn (the second half of
 *      ONE order), which is the amendment's whole point;
 *   2. `clearPendingRegion` is the ONLY lifetime end and is idempotent — a
 *      second clear is silent, so a duplicated settle/close/move edge cannot
 *      flap a reader;
 *   3. the store holds exactly ONE attachment — a second commit REPLACES, never
 *      appends (no history, so nothing can be inherited after a settle);
 *   4. nothing is persisted (no `localStorage`/`sessionStorage`);
 *   5. a non-selection is never attached (blank app id / non-region rectangle).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearPendingRegion,
  commitPendingRegion,
  readPendingRegion,
  resetPendingRegionForTests,
  subscribePendingRegion,
} from '@/shared/app-intelligibility/regionStore';

const REGION = { x: 120, y: 60, width: 80, height: 40 };
const OTHER_REGION = { x: 10, y: 20, width: 30, height: 24 };

beforeEach(() => {
  resetPendingRegionForTests();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('the attached region — commit / read / clear (R-1.3)', () => {
  it('reads null when nothing is attached', () => {
    expect(readPendingRegion()).toBeNull();
  });

  it('reads the committed region and the app it belongs to', () => {
    commitPendingRegion(REGION, 'wireframe');
    expect(readPendingRegion()).toEqual({ region: REGION, appId: 'wireframe' });
  });

  it('READ IS NON-CLEARING: the ask-answer turn still finds the subject (UI/UX D-1)', () => {
    commitPendingRegion(REGION, 'wireframe');

    // Turn 1 (order) and turn 2 (the answer to `needs-clarification`) both read.
    const firstSubmit = readPendingRegion();
    const answerSubmit = readPendingRegion();

    expect(firstSubmit).not.toBeNull();
    expect(answerSubmit).toEqual(firstSubmit);
    // A clearing consume would have returned null here — the defect this pin
    // exists to catch (the clarified order would silently run whole-app).
    expect(readPendingRegion()).not.toBeNull();
  });

  it('gives a reader a STABLE frozen snapshot until the attachment changes', () => {
    commitPendingRegion(REGION, 'wireframe');
    const first = readPendingRegion();
    const second = readPendingRegion();

    expect(second).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first!.region)).toBe(true);
  });

  it('trims the app id and freezes the stored rectangle', () => {
    commitPendingRegion(REGION, '  wireframe  ');
    expect(readPendingRegion()!.appId).toBe('wireframe');
  });

  it('clears the attachment — the lifetime end — and is idempotent', () => {
    const listener = vi.fn();
    subscribePendingRegion(listener);
    commitPendingRegion(REGION, 'wireframe');

    clearPendingRegion();
    expect(readPendingRegion()).toBeNull();

    clearPendingRegion();
    expect(readPendingRegion()).toBeNull();
    // One notify for the commit, one for the first clear; the second is silent.
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('one attachment, no history (R-1.3: no region memory across turns)', () => {
  it('REPLACES on a second commit — it never accumulates', () => {
    commitPendingRegion(REGION, 'wireframe');
    commitPendingRegion(OTHER_REGION, 'wireframe');

    expect(readPendingRegion()).toEqual({ region: OTHER_REGION, appId: 'wireframe' });
    // The previous selection is unrecoverable: there is no list to read.
    expect(readPendingRegion()).not.toEqual({ region: REGION, appId: 'wireframe' });
  });

  it('replaces when the APP changes, even for the same rectangle', () => {
    commitPendingRegion(REGION, 'wireframe');
    commitPendingRegion(REGION, 'mission-monitor');
    expect(readPendingRegion()).toEqual({ region: REGION, appId: 'mission-monitor' });
  });

  it('does not notify (or change anything) when the same attachment is re-committed', () => {
    const listener = vi.fn();
    subscribePendingRegion(listener);

    commitPendingRegion(REGION, 'wireframe');
    commitPendingRegion(REGION, 'wireframe');

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('persists NOTHING — no localStorage, no sessionStorage', () => {
    commitPendingRegion(REGION, 'wireframe');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});

describe('the store refuses what is not a selection', () => {
  it('attaches nothing for a blank app id', () => {
    const listener = vi.fn();
    subscribePendingRegion(listener);

    commitPendingRegion(REGION, '   ');

    expect(readPendingRegion()).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it('attaches nothing for a non-region rectangle (non-finite / non-positive extent)', () => {
    commitPendingRegion({ x: 0, y: 0, width: Number.NaN, height: 40 }, 'wireframe');
    expect(readPendingRegion()).toBeNull();

    commitPendingRegion({ x: 0, y: 0, width: 40, height: 0 }, 'wireframe');
    expect(readPendingRegion()).toBeNull();
  });

  it('does not let a refused commit disturb an already-attached region', () => {
    commitPendingRegion(REGION, 'wireframe');
    commitPendingRegion({ x: 0, y: 0, width: 0, height: 0 }, 'wireframe');
    expect(readPendingRegion()).toEqual({ region: REGION, appId: 'wireframe' });
  });
});

describe('subscribePendingRegion', () => {
  it('notifies on commit and clear, and stops after unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = subscribePendingRegion(listener);

    commitPendingRegion(REGION, 'wireframe');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    clearPendingRegion();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('supports several independent subscribers', () => {
    const a = vi.fn();
    const b = vi.fn();
    subscribePendingRegion(a);
    subscribePendingRegion(b);

    commitPendingRegion(REGION, 'wireframe');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });
});

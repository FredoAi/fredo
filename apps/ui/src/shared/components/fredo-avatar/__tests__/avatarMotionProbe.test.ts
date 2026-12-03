/**
 * Spec #3283 ST-1 — the motion probe's committed unit pin (F-AM-7).
 *
 * The probe is the instrument the spec's temporal acceptance rows are read with
 * (`window.__fredoAvatarMotionProbe`, a 600-slot pre-allocated ring written by the
 * renderer at the end of every drawn frame). These are the EXACT published values:
 * the global key, the capacity, idempotent install, the nine sample fields, the
 * frozen-copy read, the 601st-write ring wrap, a recorded `totalWeight: 0`
 * returned verbatim, `clear()`, and a DOM-less install that neither throws nor
 * creates a global.
 *
 * Each pin names the mutation that must redden it; the ring is module-scoped, so
 * every test clears it first (the probe is a singleton by design).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AVATAR_MOTION_PROBE_CAPACITY,
  AVATAR_MOTION_PROBE_GLOBAL_KEY,
  installAvatarMotionProbe,
  recordAvatarMotionSample,
  type AvatarMotionSample,
} from '../avatarMotionProbe';

/** The published field set — a tenth field is a contract break, not an extension. */
const PUBLISHED_FIELDS = [
  'clip',
  'clipWeight',
  'fromClip',
  'fromWeight',
  'posterOpacity',
  'posterVisibility',
  'render',
  't',
  'totalWeight',
];

/** Record one sample with recognisable values, overridable per test. */
function record(
  clip: string,
  overrides: Partial<{
    fromClip: string;
    clipWeight: number;
    fromWeight: number;
    totalWeight: number;
    posterVisibility: string;
    posterOpacity: string;
    render: string;
  }> = {},
): void {
  recordAvatarMotionSample(
    clip,
    overrides.fromClip ?? '',
    overrides.clipWeight ?? 1,
    overrides.fromWeight ?? 0,
    overrides.totalWeight ?? 1,
    overrides.posterVisibility ?? 'hidden',
    overrides.posterOpacity ?? '0',
    overrides.render ?? 'live',
  );
}

const globalKey = (): unknown => (window as unknown as Record<string, unknown>)[AVATAR_MOTION_PROBE_GLOBAL_KEY];

describe('#3283 avatar motion probe — the published reader', () => {
  beforeEach(() => {
    installAvatarMotionProbe().clear();
    delete (window as unknown as Record<string, unknown>)[AVATAR_MOTION_PROBE_GLOBAL_KEY];
  });

  it('installs exactly ONE global, idempotently, with the published capacity', () => {
    const first = installAvatarMotionProbe();
    const second = installAvatarMotionProbe();

    // Mutation that must redden: a dropped idempotence guard (a fresh object per
    // call) — the two reads would stop being the same reference.
    expect(second).toBe(first);
    expect(globalKey()).toBe(first);
    expect(first.capacity).toBe(600);
    expect(AVATAR_MOTION_PROBE_CAPACITY).toBe(600);
    expect(AVATAR_MOTION_PROBE_GLOBAL_KEY).toBe('__fredoAvatarMotionProbe');
  });

  it('records the published nine fields verbatim, including a zero total weight', () => {
    const probe = installAvatarMotionProbe();
    record('talk', { fromClip: 'idle', clipWeight: 0.22, fromWeight: 0.78, totalWeight: 0 });

    const samples = probe.read();
    expect(samples).toHaveLength(1);
    const sample = samples[0];

    // Mutation that must redden: a renamed/removed field (the key set).
    expect(Object.keys(sample).sort()).toEqual(PUBLISHED_FIELDS);
    expect(sample.clip).toBe('talk');
    expect(sample.fromClip).toBe('idle');
    expect(sample.clipWeight).toBe(0.22);
    expect(sample.fromWeight).toBe(0.78);
    // A zero is a MEANINGFUL reading (the neutral-frame row exists to catch it):
    // it must come back verbatim, never be dropped or defaulted.
    expect(sample.totalWeight).toBe(0);
    expect(sample.posterVisibility).toBe('hidden');
    expect(sample.posterOpacity).toBe('0');
    expect(sample.render).toBe('live');
    expect(typeof sample.t).toBe('number');
  });

  it('hands out FROZEN copies — a reader can never rewrite recorded history', () => {
    const probe = installAvatarMotionProbe();
    record('idle');

    const sample = probe.read()[0];
    expect(Object.isFrozen(sample)).toBe(true);

    // Mutation that must redden: `read()` returning the LIVE ring slots — the
    // write below would either succeed or silently change the next read.
    expect(() => {
      (sample as unknown as { clip: string }).clip = 'mutated';
    }).toThrow(TypeError);

    expect(probe.read()[0].clip).toBe('idle');
  });

  it('keeps the newest 600 samples and drops the oldest on the 601st write', () => {
    const probe = installAvatarMotionProbe();
    for (let index = 0; index < 601; index += 1) record(`clip-${index}`);

    expect(probe.count()).toBe(600);
    const samples = probe.read();
    expect(samples).toHaveLength(600);
    // Mutation that must redden: a capacity of 599/601, or a read that reports
    // the ring's raw order (the 1st write, `clip-0`, would survive).
    expect(samples[0].clip).toBe('clip-1');
    expect(samples[samples.length - 1].clip).toBe('clip-600');
  });

  it('clear() drops the retained samples and keeps the probe installed', () => {
    const probe = installAvatarMotionProbe();
    record('idle');
    record('talk');
    expect(probe.count()).toBe(2);

    probe.clear();

    expect(probe.count()).toBe(0);
    expect(probe.read()).toHaveLength(0);
    // Mutation that must redden: a clear() that uninstalls the global.
    expect(globalKey()).toBe(probe);
    record('happy');
    expect(probe.read()).toHaveLength(1);
    expect(probe.read()[0].clip).toBe('happy');
  });

  it('a DOM-less install neither throws nor creates a global', () => {
    vi.stubGlobal('window', undefined);
    try {
      const probe = installAvatarMotionProbe();
      expect(probe.capacity).toBe(600);
      // Mutation that must redden: an unguarded `window[...] = probe` write.
      expect((globalThis as unknown as Record<string, unknown>)[AVATAR_MOTION_PROBE_GLOBAL_KEY]).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/** Compile-time reminder that a sample is exactly the published shape. */
const _shape: (sample: AvatarMotionSample) => string = (sample) =>
  `${sample.clip}|${sample.fromClip}|${sample.totalWeight}`;
void _shape;

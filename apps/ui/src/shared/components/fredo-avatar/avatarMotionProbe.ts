/**
 * #3283 ST-1 — the avatar MOTION PROBE.
 *
 * The acceptance rows for this spec (a state change never re-presents the poster,
 * a clip-to-clip transition keeps both weights inside the authored crossfade, no
 * frame is ever at a neutral/rest pose, the teleport pair stays one continuous
 * performance) are TEMPORAL: a settled screenshot cannot carry them, because the
 * defect settles. This module is the instrument those rows are read with — a
 * module-scoped, PRE-ALLOCATED ring of per-frame samples the renderer writes and
 * the running webview reads through ONE page global:
 *
 *   `window.__fredoAvatarMotionProbe`
 *
 * ## Shipped in every build mode, deliberately
 *
 * There is NO dev-only guard and no arm step: the rows are measured by driving
 * the SHIPPED surface, so a probe behind `import.meta.env.DEV` would be absent
 * from the artefact under test — a release-path regression would be
 * *unmeasurable* rather than passing. Recording is always on.
 *
 * ## Why it cannot change what is drawn (the non-functional contract)
 *
 *  - `recordAvatarMotionSample` mutates the NEXT PRE-ALLOCATED slot in place: no
 *    object/array is created while recording, so the 30 fps frame budget is
 *    untouched.
 *  - It never calls `getComputedStyle` and never takes a layout read. The only
 *    values it accepts are the strings/numbers the renderer already holds (the
 *    poster layer's DECLARED inline style, the avatar root's `data-avatar-render`
 *    attribute, the mixer's own effective weights).
 *  - `read()` is the ONLY allocating operation, and it runs at test time.
 *  - It attaches exactly ONE global, idempotently, and a DOM-less import/install
 *    (SSR, a bare jsdom module load) neither throws nor creates a global.
 *
 * The ring is frozen-on-read: each sample is handed out as an `Object.freeze`d
 * copy, so a reader can never mutate recorded history (a live-ring read would let
 * one assertion poison the next).
 */

/** One recorded frame. Field set is published — consumers must not extend it. */
export interface AvatarMotionSample {
  /** `performance.now()` at the sampled frame (ms, monotonic). */
  readonly t: number;
  /** The mixer's applied clip (`AvatarRenderedClip`) at this frame. */
  readonly clip: string;
  /** The clip the current/last transition faded OUT of; `''` when none. */
  readonly fromClip: string;
  /** Effective weight of `clip` AFTER this frame's mixer update. */
  readonly clipWeight: number;
  /** Effective weight of `fromClip`; `0` when none. */
  readonly fromWeight: number;
  /** Sum of EVERY running action's effective weight after this frame's update. */
  readonly totalWeight: number;
  /** The poster layer's DECLARED inline visibility (`'visible' | 'hidden' | ''`). */
  readonly posterVisibility: string;
  /** The poster layer's DECLARED inline opacity (`'0' | '1' | ''`). */
  readonly posterOpacity: string;
  /** The avatar root's declared phase (`data-avatar-render`: `'poster' | 'live' | ''`). */
  readonly render: string;
}

/** The reader surface published on the global. */
export interface AvatarMotionProbe {
  /** Ring depth (fixed at {@link AVATAR_MOTION_PROBE_CAPACITY}). */
  readonly capacity: number;
  /** Frozen copies of the retained samples, oldest first. Allocates on READ only. */
  read(): readonly AvatarMotionSample[];
  /** How many samples are retained right now. */
  count(): number;
  /** Drop the retained samples (keeps the probe installed). */
  clear(): void;
}

/** The ONE global the tester reads: `window.__fredoAvatarMotionProbe`. */
export const AVATAR_MOTION_PROBE_GLOBAL_KEY = '__fredoAvatarMotionProbe';

/** Ring depth. 600 × (1/30 s) ≈ 20 s of history at the shipped 30 fps cap. */
export const AVATAR_MOTION_PROBE_CAPACITY = 600;

/** A mutable ring slot. The PUBLIC sample is the frozen copy `read()` hands out. */
interface MotionSlot {
  t: number;
  clip: string;
  fromClip: string;
  clipWeight: number;
  fromWeight: number;
  totalWeight: number;
  posterVisibility: string;
  posterOpacity: string;
  render: string;
}

/** The pre-allocated ring — created ONCE, at module load, never per frame. */
const ring: MotionSlot[] = Array.from(
  { length: AVATAR_MOTION_PROBE_CAPACITY },
  (): MotionSlot => ({
    t: 0,
    clip: '',
    fromClip: '',
    clipWeight: 0,
    fromWeight: 0,
    totalWeight: 0,
    posterVisibility: '',
    posterOpacity: '',
    render: '',
  }),
);

/** Index of the next slot to write (also the oldest slot once the ring wrapped). */
let head = 0;
/** How many slots hold live samples (saturates at the capacity). */
let retained = 0;

/** Monotonic frame stamp; `performance.now()` in a DOM host, `Date.now()` elsewhere. */
function now(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Record one frame. ALLOCATION-FREE: mutates the next pre-allocated slot in place.
 *
 * Nothing here throws into the render loop, and nothing here reads a style or a
 * layout — the caller passes the values it already holds.
 */
export function recordAvatarMotionSample(
  clip: string,
  fromClip: string,
  clipWeight: number,
  fromWeight: number,
  totalWeight: number,
  posterVisibility: string,
  posterOpacity: string,
  render: string,
): void {
  const slot = ring[head];
  slot.t = now();
  slot.clip = clip;
  slot.fromClip = fromClip;
  slot.clipWeight = clipWeight;
  slot.fromWeight = fromWeight;
  slot.totalWeight = totalWeight;
  slot.posterVisibility = posterVisibility;
  slot.posterOpacity = posterOpacity;
  slot.render = render;

  head = (head + 1) % AVATAR_MOTION_PROBE_CAPACITY;
  if (retained < AVATAR_MOTION_PROBE_CAPACITY) retained += 1;
}

/** The frozen reader. Module-scoped so the install is idempotent by identity. */
const probe: AvatarMotionProbe = Object.freeze({
  capacity: AVATAR_MOTION_PROBE_CAPACITY,
  read(): readonly AvatarMotionSample[] {
    const samples: AvatarMotionSample[] = [];
    const oldest = (head - retained + AVATAR_MOTION_PROBE_CAPACITY) % AVATAR_MOTION_PROBE_CAPACITY;
    for (let index = 0; index < retained; index += 1) {
      const slot = ring[(oldest + index) % AVATAR_MOTION_PROBE_CAPACITY];
      // A frozen COPY: recorded history is immutable from the reader's side.
      samples.push(
        Object.freeze({
          t: slot.t,
          clip: slot.clip,
          fromClip: slot.fromClip,
          clipWeight: slot.clipWeight,
          fromWeight: slot.fromWeight,
          totalWeight: slot.totalWeight,
          posterVisibility: slot.posterVisibility,
          posterOpacity: slot.posterOpacity,
          render: slot.render,
        }),
      );
    }
    return samples;
  },
  count(): number {
    return retained;
  },
  clear(): void {
    head = 0;
    retained = 0;
  },
});

/**
 * Install once (idempotent) and return the probe; no-op outside a DOM host.
 *
 * `target` exists so a suite can prove the DOM-less path without deleting the
 * real `window`; production callers pass nothing.
 */
export function installAvatarMotionProbe(target?: Window): AvatarMotionProbe {
  const host = target ?? (typeof window !== 'undefined' ? window : undefined);
  if (!host) return probe;
  const record = host as unknown as Record<string, unknown>;
  if (record[AVATAR_MOTION_PROBE_GLOBAL_KEY] !== probe) {
    record[AVATAR_MOTION_PROBE_GLOBAL_KEY] = probe;
  }
  return probe;
}

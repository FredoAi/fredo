/**
 * #3286 ST-1 — the idle-beat declaration + the pure seeded selector.
 *
 * Before this module the resting companion replayed ONE authored beat forever
 * (`useFredoRestingCadence` emitted a hard-coded `'playful'` after 12 s and held it
 * for a flat 1800 ms). This module replaces that assumption with a DECLARED pool and
 * a DETERMINISTIC selector, so the resting cadence can draw a different already-
 * authored clip every beat without authoring any new art:
 *
 *  - `FREDO_IDLE_POOL` — the 16 shipped idle states: every authored clip
 *    (`FREDO_AVATAR_STATES`, 23) LESS the seven activity-claiming states. `idle` is
 *    IN the pool because the closed formula is "every authored clip, less the seven"
 *    and `idle` has an authored clip; a beat drawn as `idle` is a visual
 *    continuation (recorded in the spec's Discussion, never a silent substitution).
 *  - `FREDO_IDLE_BEAT_HOLD_MS` — the per-state hold, DERIVED from each state's own
 *    authored clip length (`AVATAR_CLIPS[state].durationSeconds`), never a flat
 *    window. Every shipped clip is 1.333 s today, so every entry is 1333 ms.
 *  - `selectIdleBeat` — the pure selection seam. It excludes the previous
 *    `FREDO_IDLE_RECENT_WINDOW` (2) selections, so no state is chosen on two
 *    consecutive beats and any four consecutive beats hold at least
 *    `FREDO_IDLE_MIN_DISTINCT` (3) distinct members — by construction, not by luck.
 *
 * No Doom, no new clip/art/vocabulary/CSS: the pool is a strict `FredoAvatarState`
 * subset and Doom is a parallel table (`doomClips.ts`), so "never select Doom" is a
 * type-level fact plus an explicit test.
 *
 * Pure + synchronous + unit-testable: no React, no timers, no DOM.
 */

import { FREDO_AVATAR_STATES, type FredoAvatarState } from './fredoAvatarStates';
import { AVATAR_CLIPS } from './avatarClips';

/**
 * The seven states that are NOT idle beats: each owns an activity/lifecycle trigger
 * (a live generation, a teleport one-shot, a pending LLM response, an executing
 * skill, a live voice capture, a failure), so drawing one as an ambient beat would
 * misreport activity. Excluded BY NAME, never by a `loop` flag (the two teleports
 * are one-shots today, but the exclusion is a semantic choice, not a timing one).
 */
export const FREDO_IDLE_EXCLUDED_STATES = [
  'talk',
  'teleport-out',
  'teleport-in',
  'thinking',
  'working',
  'listening',
  'error',
] as const satisfies readonly FredoAvatarState[];

type ExcludedIdleState = (typeof FREDO_IDLE_EXCLUDED_STATES)[number];

const EXCLUDED: ReadonlySet<string> = new Set(FREDO_IDLE_EXCLUDED_STATES);

/**
 * The 16 shipped idle states: every authored clip less the activity-claiming seven.
 * Frozen so a consumer cannot mutate the pool it selects from, and derived from the
 * ONE vocabulary (`FREDO_AVATAR_STATES`) so a 24th state joins the pool by itself.
 */
export const FREDO_IDLE_POOL = Object.freeze(
  FREDO_AVATAR_STATES.filter(
    (s): s is Exclude<FredoAvatarState, ExcludedIdleState> => !EXCLUDED.has(s),
  ),
);

/** A member of `FREDO_IDLE_POOL` (16 states; includes `idle`). */
export type FredoIdleState = (typeof FREDO_IDLE_POOL)[number];

/** The established idle threshold, unchanged (12000 ms). */
export const IDLE_BEAT_DELAY_MS = 12000;

/** A state selected in the previous 2 beats is ineligible (no immediate repeat). */
export const FREDO_IDLE_RECENT_WINDOW = 2;

/** The distinct-member floor guaranteed over any four consecutive beats (K = 3). */
export const FREDO_IDLE_MIN_DISTINCT = 3;

/**
 * Per-state hold: the authored clip length, not a flat window. Built by MAPPING the
 * clip table, so a future clip with a different `durationSeconds` changes only its
 * own entry. All 16 are 1333 ms today.
 */
export const FREDO_IDLE_BEAT_HOLD_MS: Readonly<Record<FredoIdleState, number>> = Object.freeze(
  Object.fromEntries(
    FREDO_IDLE_POOL.map((s) => [s, Math.round(AVATAR_CLIPS[s].durationSeconds * 1000)]),
  ) as Record<FredoIdleState, number>,
);

/** The seeded-random seam: a function returning a value in `[0, 1)`. */
export type IdleBeatRng = () => number;

/**
 * The production RNG: `Math.random()` is called at CALL time (never captured), so a
 * test's `vi.spyOn(Math, 'random')` stays effective.
 */
export const DEFAULT_IDLE_BEAT_RNG: IdleBeatRng = () => Math.random();

/**
 * A deterministic `IdleBeatRng` (mulberry32) for repeatable test sequences. The same
 * seed reproduces the identical sequence; two different seeds diverge.
 */
export function createSeededRng(seed: number): IdleBeatRng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Inputs to the pure selector. */
export interface SelectIdleBeatArgs {
  readonly rng: IdleBeatRng;
  /** Newest-first prior selections; defaults to `[]`. */
  readonly history?: readonly FredoIdleState[];
  /** Defaults to `FREDO_IDLE_POOL`. */
  readonly pool?: readonly FredoIdleState[];
}

/**
 * Select the next idle beat.
 *
 * Eligible = the pool minus the newest `FREDO_IDLE_RECENT_WINDOW` history entries;
 * the pick is `floor(rng() * n)`. When the window leaves nothing eligible (a pool
 * no larger than the window, or a caller-supplied short pool) the full pool is used
 * so the selector never throws — the degenerate case returns a member, never an
 * error.
 */
export function selectIdleBeat({
  rng,
  history = [],
  pool = FREDO_IDLE_POOL,
}: SelectIdleBeatArgs): FredoIdleState {
  const recent = new Set(history.slice(0, FREDO_IDLE_RECENT_WINDOW));
  const eligible = pool.filter((state) => !recent.has(state));
  const candidates = eligible.length > 0 ? eligible : pool;
  const index = Math.floor(rng() * candidates.length);
  return candidates[index] as FredoIdleState;
}

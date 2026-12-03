import { useEffect, useRef, useState } from 'react';

import {
  DEFAULT_IDLE_BEAT_RNG,
  FREDO_IDLE_BEAT_HOLD_MS,
  FREDO_IDLE_RECENT_WINDOW,
  IDLE_BEAT_DELAY_MS,
  selectIdleBeat,
} from '../components/fredo-avatar/fredoIdleBeats';
import type { FredoIdleState, IdleBeatRng } from '../components/fredo-avatar/fredoIdleBeats';

export interface FredoRestingCadenceOptions {
  /** Sustained rest required before a beat is drawn. Defaults to 12000 ms. */
  delayMs?: number;
  /** The seeded-random seam; read through a ref, so it is never an effect dep. */
  rng?: IdleBeatRng;
  /** Doom is engaged — no beat is scheduled and an in-flight beat ends. */
  doomEngaged?: boolean;
  /** Host prefers reduced motion — no beat is scheduled and an in-flight beat ends. */
  reducedMotion?: boolean;
}

/**
 * #2854, rewritten #3286 — the shared resting cadence for the Fredo avatar.
 *
 * While `active === false` (truly resting — no activity signal) the hook DRAWS a
 * beat from `FREDO_IDLE_POOL` after `delayMs` of sustained rest, holds it for that
 * state's OWN authored clip length (`FREDO_IDLE_BEAT_HOLD_MS[state]`), returns to
 * `'idle'`, and repeats on the cadence. The draw excludes the previous
 * `FREDO_IDLE_RECENT_WINDOW` selections, so the same state never plays on two
 * consecutive beats.
 *
 * Gates (any true ⇒ `'idle'`, no timer): `active`, `doomEngaged`, `reducedMotion`.
 * The flat `holdMs` option is RETIRED — the hold is derived per state.
 *
 * Implemented with a SINGLE `setTimeout` ref (never `setInterval`): the ref is
 * cleared before every re-arm and on unmount / on any gate flip, so no timer can
 * leak. The effect deps are PRIMITIVES only; `rng` and the selection history are
 * read through refs, so no per-render object identity can re-arm the cadence
 * (AGENTS.md #523).
 *
 * @returns the current beat state (a `FredoIdleState`), or `'idle'` between beats.
 */
export function useFredoRestingCadence(
  active: boolean,
  {
    delayMs = IDLE_BEAT_DELAY_MS,
    rng = DEFAULT_IDLE_BEAT_RNG,
    doomEngaged = false,
    reducedMotion = false,
  }: FredoRestingCadenceOptions = {},
): FredoIdleState {
  const [resting, setResting] = useState<FredoIdleState>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Newest-first selection history (at most `FREDO_IDLE_RECENT_WINDOW` entries).
  const historyRef = useRef<FredoIdleState[]>([]);
  // The RNG is read through a ref so a fresh closure each render never re-arms the
  // cadence; a changed `rng` takes effect on the NEXT selection, not by re-arming.
  const rngRef = useRef(rng);
  rngRef.current = rng;

  useEffect(() => {
    const clear = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    clear();

    if (active || doomEngaged || reducedMotion) {
      // Not eligible to beat: cancel any in-flight beat and reset the cadence. The
      // threshold restarts from zero when the gate releases.
      setResting('idle');
      return clear;
    }

    // Resting: wait out the delay, draw a beat, hold it for its OWN clip length,
    // then re-arm the cadence.
    const scheduleBeat = () => {
      timerRef.current = setTimeout(() => {
        const state = selectIdleBeat({ rng: rngRef.current, history: historyRef.current });
        historyRef.current = [state, ...historyRef.current].slice(0, FREDO_IDLE_RECENT_WINDOW);
        setResting(state);
        timerRef.current = setTimeout(() => {
          setResting('idle');
          scheduleBeat();
        }, FREDO_IDLE_BEAT_HOLD_MS[state]);
      }, delayMs);
    };
    scheduleBeat();

    return clear;
  }, [active, delayMs, doomEngaged, reducedMotion]);

  return resting;
}

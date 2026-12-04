/**
 * Spec #3305 ST-3 - the composition waiver set.
 *
 * A waiver excuses ONE `reflex` finding on the record; it is per-file and
 * per-rule, carries a NON-EMPTY reason naming the LAYOUT property that justifies
 * it (e.g. "dense data grid; radii encode target-size affordances"), and cites a
 * live issue. A waiver that matches NO current finding is STALE and FAILS the
 * gate (exit 2, fail closed) - suppression cannot rot.
 *
 * -------------------------------------------------------------------------
 * DERIVED, NOT HAND-AUTHORED (G-511). Provenance of the committed set:
 *   derivation run : Spec #3305 advisory landing
 *   Derived at:      52f6411ceb2c46e4380301a3dee1f7a9f7d970e8 (spec/3305 tip,
 *                    2026-12-04) - `pnpm --filter @fredo/ui composition:gate`
 *                    in advisory mode returned 10 unwaived findings across 9
 *                    files (spacing-value-count 6, distinct-radii 2,
 *                    spinner-where-skeleton 1, heading-sizes-per-view 1).
 *   reading        : the owner's reviewed reading (waived vs baselined vs
 *                    fixed) routes through the Orchestrator as a Product Owner
 *                    `Status`.
 *
 * The day-one set is EMPTY: the advisory landing does not pre-waive a single
 * finding (the honest finding count is the metric, not a hidden suppression
 * list). `COMPOSITION_WAIVER_MAX` is frozen at this file's entry count so the
 * set can never silently grow.
 * -------------------------------------------------------------------------
 */

import type { CompositionWaiver } from './evaluateComposition';

/**
 * The frozen waiver count. `COMPOSITION_WAIVERS.length` must equal this
 * constant; the set may never grow past it (ratchet-down only).
 */
export const COMPOSITION_WAIVER_MAX = 0;

/** The waivers derived from the first advisory run (empty on this landing). */
export const COMPOSITION_WAIVERS: readonly CompositionWaiver[] = [];

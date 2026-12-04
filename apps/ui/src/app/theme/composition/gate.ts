/**
 * Spec #3305 ST-3 - the composition gate's pure mode selector.
 *
 * The gate has THREE modes and each maps to a distinct exit code:
 *   - `advisory` - findings print, the build is NOT failed (this landing's mode).
 *     Flips to `blocking` only as ONE declared change naming the tier.
 *   - `blocking` - an UNWAIVED `floor` finding (only `heading-skipped-levels`)
 *     fails the build; a `reflex` finding never blocks on taste.
 *   - `strict`   - ANY finding fails the build (the eventual ratchet).
 *
 * Fail-closed is UNCONDITIONAL (AC4): an instrument error (`errors` non-empty -
 * a malformed waiver, an over-cap waiver set, an unreadable scan) or a void
 * waiver (`staleWaivers` non-empty - a waiver that suppresses nothing) returns
 * `2` in EVERY mode, `advisory` included, and outranks any finding.
 */

import type { CompositionEvaluation } from './evaluateComposition';

export type GateMode = 'advisory' | 'blocking' | 'strict';

export function gateExitCode(mode: GateMode, evaluation: CompositionEvaluation): 0 | 1 | 2 {
  if (evaluation.errors.length > 0 || evaluation.staleWaivers.length > 0) return 2;
  if (mode === 'blocking' && evaluation.findings.some((finding) => finding.tier === 'floor')) {
    return 1;
  }
  if (mode === 'strict' && evaluation.findings.length > 0) return 1;
  return 0;
}

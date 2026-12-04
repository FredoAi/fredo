/**
 * Spec #3305 ST-2 - the composition dimension's evaluation semantics: the exact
 * mirror of `rawColorEvaluate.ts` for the composition scan.
 *
 * `scanComposition` is POLICY-FREE (it returns every matched literal - the
 * producer stage); THIS module owns BOTH excuse layers in ONE place, so there is
 * a single source of "what is a composition violation":
 *   1. The **allowlist filter** runs first: a hit is permitted iff some entry
 *      pins its exact `{file, ruleClass, literal}` triple
 *      (`normalizeCompositionLiteral`-normalised). The allowlist is the ONLY
 *      permanent permit and it is literal-pinned, so an allowlisted file does
 *      NOT license an unpinned literal in the same class.
 *   2. The **waiver diff** on the surviving per-surface findings:
 *        - a finding whose `{file, ruleId}` matches no waiver -> `findings`
 *          (the ratchet subject: NEW -> FAIL in strict mode);
 *        - a waiver that matches no finding -> `staleWaivers` (ratchet-down ->
 *          instrument error, FAIL CLOSED);
 *        - a malformed waiver (empty reason, non-live issue) or a waiver set
 *          grown past `max` -> `errors` (FAIL CLOSED).
 *
 * Both excuse layers are literal/rule-pinned, so a NEW literal added to a
 * listed/waived file is still reported - anti-widening is preserved.
 *
 * A caller FAILS the gate when `gateExitCode` returns 1 or 2 (see `gate.ts`).
 * Pure and deterministic - no filesystem/browser/random access. Read-only: it
 * never writes the allowlist, the waiver set or any source.
 */

import { normalizeCompositionLiteral, type CompositionHit } from './scanComposition';
import { evaluateSurface, type RuleId, type Tier } from './rules';

/** A single composition violation for one surface. */
export interface CompositionFinding {
  ruleId: RuleId;
  tier: Tier;
  file: string;
  line: number;
  detail: string;
}

/** A per-file, per-rule waiver - a `reflex` finding excused on the record. */
export interface CompositionWaiver {
  /** POSIX-relative path from the repo root; exact match. */
  file: string;
  /** The rule being waived. */
  ruleId: RuleId;
  /** Non-empty human reason naming the LAYOUT property that justifies it. */
  reason: string;
  /** Live issue that owns the fix. */
  issue: number;
}

/** One literal-pinned data/art/gradient permit. */
export interface CompositionAllowlistEntry {
  /** POSIX-relative path from the repo root; exact match, no glob. */
  file: string;
  /** The rule class whose literals are permitted (`radii`/`spacing`/`gradients`/...). */
  ruleClass: string;
  /** EXACT `normalizeCompositionLiteral`-normalised literals permitted in this file. */
  literals: readonly string[];
  /** Issue reference recording the reviewed allowlisting edit. */
  note: string;
}

/** The pure evaluation result - the composition gate's sole oracle. */
export interface CompositionEvaluation {
  /** Unwaived, un-allowlisted findings -> FAIL in strict mode (the ratchet subject). */
  findings: CompositionFinding[];
  /** Findings excused by a matching waiver. */
  baselined: CompositionFinding[];
  /** Waivers that match no live finding -> FAIL (ratchet-down). */
  staleWaivers: CompositionWaiver[];
  /** Malformed waivers / an over-cap waiver set / unreadable input -> FAIL. */
  errors: string[];
}

/** A collision-free identity for a `{file, ruleClass, literal}` triple. */
function hitKey(file: string, ruleClass: string, literal: string): string {
  return `${file}\u0000${ruleClass}\u0000${literal}`;
}

/**
 * Apply the allowlist filter, then diff the surviving findings against the
 * committed waiver set.
 */
export function evaluateComposition(
  hits: readonly CompositionHit[],
  allowlist: readonly CompositionAllowlistEntry[],
  waivers: readonly CompositionWaiver[],
  max: number,
): CompositionEvaluation {
  const errors: string[] = [];

  for (const waiver of waivers) {
    if (typeof waiver.reason !== 'string' || waiver.reason.trim() === '') {
      errors.push(`composition waiver "${waiver.file}:${waiver.ruleId}" has an empty reason`);
    }
    if (!Number.isInteger(waiver.issue) || waiver.issue <= 0) {
      errors.push(
        `composition waiver "${waiver.file}:${waiver.ruleId}" must cite a live issue number, got ${String(waiver.issue)}`,
      );
    }
  }
  if (waivers.length > max) {
    errors.push(
      `composition waiver set grew to ${waivers.length} entries, over the frozen cap COMPOSITION_WAIVER_MAX=${max}`,
    );
  }

  const allowedKeys = new Set<string>();
  for (const entry of allowlist) {
    for (const literal of entry.literals) {
      allowedKeys.add(hitKey(entry.file, entry.ruleClass, normalizeCompositionLiteral(literal)));
    }
  }

  const surviving = hits.filter(
    (hit) => !allowedKeys.has(hitKey(hit.file, hit.ruleClass, hit.literal)),
  );

  const byFile = new Map<string, CompositionHit[]>();
  for (const hit of surviving) {
    const list = byFile.get(hit.file);
    if (list) list.push(hit);
    else byFile.set(hit.file, [hit]);
  }

  const computed: CompositionFinding[] = [];
  for (const [file, fileHits] of byFile) {
    for (const finding of evaluateSurface(fileHits)) {
      computed.push({ ...finding, file });
    }
  }
  computed.sort(
    (a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.ruleId.localeCompare(b.ruleId),
  );

  const waiverUsed = new Set<number>();
  const findings: CompositionFinding[] = [];
  const baselined: CompositionFinding[] = [];
  for (const finding of computed) {
    const index = waivers.findIndex(
      (waiver, i) =>
        !waiverUsed.has(i) && waiver.file === finding.file && waiver.ruleId === finding.ruleId,
    );
    if (index >= 0) {
      waiverUsed.add(index);
      baselined.push(finding);
    } else {
      findings.push(finding);
    }
  }

  const staleWaivers = waivers.filter((_, i) => !waiverUsed.has(i));

  return { findings, baselined, staleWaivers, errors };
}

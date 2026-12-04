/**
 * Spec #3305 ST-2 - the seven composition rules and their per-surface predicates.
 *
 * A "surface" is a FILE (the gate's only scope, PINNED by the plan: a layout file
 * hosts every view and one view can span many files, so a strict per-view reading
 * is not derivable from source alone - that residual is DECLARED, G-445). Each
 * rule is one `RuleDefinition`; the per-surface analysis groups the scanner's hits
 * by `ruleClass` and applies the rule's named bound from `constants.ts`.
 *
 * Tier (AC2): exactly ONE rule is a hard `floor` (`heading-skipped-levels` - a
 * structural/semantic defect: a skipped heading level breaks the document
 * outline). The other six are `reflex`: warn, waivable on the record. A `reflex`
 * finding never blocks; only an unwaived `floor` finding can, in `blocking` mode.
 */

import {
  GRADIENTS_MAX,
  HEADING_SIZES_MAX,
  RADII_MAX,
  SHADOWS_MAX,
  SPACING_MAX,
  SPACING_UNIFORM_MIN_SITES,
} from './constants';
import type { CompositionHit } from './scanComposition';

/** The seven rule ids (the binding names block). */
export type RuleId =
  | 'distinct-radii'
  | 'distinct-shadows'
  | 'distinct-gradients'
  | 'spacing-value-count'
  | 'heading-skipped-levels'
  | 'heading-sizes-per-view'
  | 'spinner-where-skeleton';

/** A rule is either a waivable `reflex` or the one hard `floor`. */
export type Tier = 'reflex' | 'floor';

export interface RuleDefinition {
  readonly id: RuleId;
  readonly ruleClass: string;
  readonly tier: Tier;
}

/** The rule registry - ids, the class each reads, and its tier. */
export const RULES: readonly RuleDefinition[] = [
  { id: 'distinct-radii', ruleClass: 'radii', tier: 'reflex' },
  { id: 'distinct-shadows', ruleClass: 'shadows', tier: 'reflex' },
  { id: 'distinct-gradients', ruleClass: 'gradients', tier: 'reflex' },
  { id: 'spacing-value-count', ruleClass: 'spacing', tier: 'reflex' },
  { id: 'heading-skipped-levels', ruleClass: 'heading', tier: 'floor' },
  { id: 'heading-sizes-per-view', ruleClass: 'heading', tier: 'reflex' },
  { id: 'spinner-where-skeleton', ruleClass: 'spinner', tier: 'reflex' },
];

/** A finding for one surface, before it is keyed to a file by the oracle. */
export interface SurfaceFinding {
  ruleId: RuleId;
  tier: Tier;
  line: number;
  detail: string;
}

interface Distinct {
  values: string[];
  firstLine: number;
}

/** Distinct normalised literals (first-appearance order) plus a representative line. */
function distinct(hits: readonly CompositionHit[]): Distinct {
  const seen = new Set<string>();
  const values: string[] = [];
  for (const hit of hits) {
    if (!seen.has(hit.literal)) {
      seen.add(hit.literal);
      values.push(hit.literal);
    }
  }
  return { values, firstLine: hits.length > 0 ? hits[0].line : 0 };
}

function parseHeadingLevel(literal: string): number | null {
  const m = /^h([1-6])$/.exec(literal.trim().toLowerCase());
  return m ? Number(m[1]) : null;
}

/**
 * Apply every rule to ONE surface's hits and return the findings. Rules are
 * evaluated independently; a surface may legitimately trip more than one, but
 * every planted fixture in the suite exceeds EXACTLY ONE rule's bound.
 */
export function evaluateSurface(hits: readonly CompositionHit[]): SurfaceFinding[] {
  const findings: SurfaceFinding[] = [];
  const byClass = new Map<string, CompositionHit[]>();
  for (const hit of hits) {
    const list = byClass.get(hit.ruleClass);
    if (list) list.push(hit);
    else byClass.set(hit.ruleClass, [hit]);
  }

  // (1) distinct radii / shadows / gradients.
  const radii = distinct(byClass.get('radii') ?? []);
  if (radii.values.length > RADII_MAX) {
    findings.push({
      ruleId: 'distinct-radii',
      tier: 'reflex',
      line: radii.firstLine,
      detail: `${radii.values.length} distinct border radii (max ${RADII_MAX}): ${radii.values.join(', ')}`,
    });
  }

  const shadows = distinct(byClass.get('shadows') ?? []);
  if (shadows.values.length > SHADOWS_MAX) {
    findings.push({
      ruleId: 'distinct-shadows',
      tier: 'reflex',
      line: shadows.firstLine,
      detail: `${shadows.values.length} distinct box shadows (max ${SHADOWS_MAX}): ${shadows.values.join(', ')}`,
    });
  }

  const gradients = distinct(byClass.get('gradients') ?? []);
  if (gradients.values.length > GRADIENTS_MAX) {
    findings.push({
      ruleId: 'distinct-gradients',
      tier: 'reflex',
      line: gradients.firstLine,
      detail: `${gradients.values.length} distinct gradients (max ${GRADIENTS_MAX}): ${gradients.values.join(', ')}`,
    });
  }

  // (2) spacing value count (distinct branch OR uniform branch).
  const spacingHits = byClass.get('spacing') ?? [];
  const spacing = distinct(spacingHits);
  if (spacing.values.length > SPACING_MAX) {
    findings.push({
      ruleId: 'spacing-value-count',
      tier: 'reflex',
      line: spacing.firstLine,
      detail: `${spacing.values.length} distinct spacing values (max ${SPACING_MAX}): ${spacing.values.join(', ')}`,
    });
  } else if (
    spacingHits.length >= SPACING_UNIFORM_MIN_SITES &&
    spacing.values.length === 1
  ) {
    findings.push({
      ruleId: 'spacing-value-count',
      tier: 'reflex',
      line: spacing.firstLine,
      detail: `one spacing value ("${spacing.values[0]}") across ${spacingHits.length} sites - a uniform scale reads as unstyled (min ${SPACING_UNIFORM_MIN_SITES} sites)`,
    });
  }

  // (3) heading scale: skipped levels (floor) and >2 sizes / descending order (reflex).
  const headingHits = byClass.get('heading') ?? [];
  const levels = headingHits
    .map((hit) => parseHeadingLevel(hit.literal))
    .filter((n): n is number => n !== null);
  if (levels.length > 0) {
    const present = new Set(levels);
    const min = Math.min(...levels);
    const max = Math.max(...levels);
    const missing: number[] = [];
    for (let level = min; level <= max; level += 1) {
      if (!present.has(level)) missing.push(level);
    }
    if (missing.length > 0) {
      findings.push({
        ruleId: 'heading-skipped-levels',
        tier: 'floor',
        line: headingHits[0].line,
        detail: `heading scale skips h${missing.join(', h')} within [h${min}..h${max}]`,
      });
    }
    const descending = levels.some((level, i) => i > 0 && level < levels[i - 1]);
    if (present.size > HEADING_SIZES_MAX || descending) {
      findings.push({
        ruleId: 'heading-sizes-per-view',
        tier: 'reflex',
        line: headingHits[0].line,
        detail: descending
          ? `heading levels are not non-decreasing in source order (${levels.map((l) => `h${l}`).join(', ')})`
          : `${present.size} distinct heading sizes (max ${HEADING_SIZES_MAX}): ${[...present].sort().map((l) => `h${l}`).join(', ')}`,
      });
    }
  }

  // (4) spinner where a skeleton exists.
  const spinnerHits = byClass.get('spinner') ?? [];
  const spinnerLiterals = new Set(spinnerHits.map((hit) => hit.literal.toLowerCase()));
  if (spinnerLiterals.has('spinner') && spinnerLiterals.has('skeleton')) {
    findings.push({
      ruleId: 'spinner-where-skeleton',
      tier: 'reflex',
      line: spinnerHits[0].line,
      detail: 'renders a Spinner alongside a Skeleton - one loading state, two treatments',
    });
  }

  return findings;
}

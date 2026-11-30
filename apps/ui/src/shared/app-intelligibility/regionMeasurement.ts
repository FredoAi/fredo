/**
 * Spec #3246 C4 — the region-order equivalence MEASUREMENT surface (AC2).
 *
 * # What this module owns
 *
 * AC2: *"the same order given by typing the equivalent target reaches the same
 * outcome"* — and the plan requires that claim to be **measured**, not asserted:
 * two independent live turns (one region-scoped, one typed) must produce the same
 * `OrderInvocation.fingerprint`, the same action id and args, and the same
 * outcome, and a committed record must name the commit it measured.
 *
 * This module is the ONE place that record's SHAPE is defined and derived from a
 * run's readings. It is deliberately a sibling of `measurement.ts` (AC-4's
 * screen-read record) and mirrors its discipline: `measurement.ts` owns the
 * screen-read number, this module owns the region-vs-typed equivalence — neither
 * re-blesses the other's schema.
 *
 * # Why the region can be equal at all (R-2.1)
 *
 * The region is NOT an order argument. `buildOrderInvocation(appId, actionId,
 * args)` is untouched by this slice and the `order` skill schema is still exactly
 * `action` + `arguments`, so a region turn and the typed turn naming the same
 * target produce the SAME fingerprint *by construction*. This module records that
 * equality rather than creating it: `sameFingerprint` is a comparison of two
 * readings, never a derivation from one.
 *
 * # Derived from a run, never hand-authored (G-511); refused, never defaulted
 *
 * [`regionOrderEquivalence`] THROWS on a reading that is missing a field, that is
 * ill-scoped (the region turn must read `'region'`, the typed turn `'app'`), that
 * carries a region rectangle on the wrong side of that scope, and on a
 * `runIdentity` that cannot name its measured run — an empty/blank
 * `runIdentity.commit` above all. A record that cannot say WHICH commit produced
 * it is not a measurement, so it is refused rather than filled in.
 *
 * The predicates are the committed writer's, deliberately field-for-field
 * (G-466): `.opencode/tests/region-order/build-equivalence-record.mjs` derives the
 * committed record from a live capture, and [`serializeRegionOrderEquivalence`]
 * emits the SAME bytes (2-space indent, trailing newline) — so the product builder
 * and the committed writer cannot drift into two record formats, and a record is
 * byte-identical whichever of the two produced it.
 *
 * # What a `false` flag means
 *
 * A flag is a real measurement, never a failure to hide: if the two live turns
 * genuinely differ, the record says so and the AC2 row FAILs. This module never
 * invents a pass.
 *
 * Pure by construction: no React, no DOM, no IPC, no I/O, no side effects.
 */

import { canonicalOrderArgs } from '../order/orderActions';
import { REGION_SCOPES, type RegionScope } from './regionSelection';
import type { InjectionRegionRect } from './injection';

/** The record format's version (AC2's record; AC-4's schema stays `measurement.ts`'s). */
export const REGION_ORDER_RECORD_SCHEMA_VERSION = 1;

/** The acceptance criterion this record answers. */
export const REGION_ORDER_RECORD_AC = 'AC2';

/**
 * The closed outcome vocabulary a turn's reading may carry — the shipped order
 * outcomes, in ONE runtime enumeration so a reader and the record cannot drift.
 */
export const REGION_ORDER_OUTCOMES = [
  'performed',
  'needs-confirmation',
  'refused',
  'failed',
] as const;

/** One member of {@link REGION_ORDER_OUTCOMES}. */
export type RegionOrderOutcome = (typeof REGION_ORDER_OUTCOMES)[number];

/**
 * Who/where/when produced the measurement — the run identity.
 *
 * `commit` is the spec-branch tip the tested tree was **served at**, and it is
 * REQUIRED: a record that cannot name its measured commit is refused (the same
 * guard the committed writer applies, G-466).
 */
export interface RegionOrderRunIdentity {
  /** The spec-branch commit the run measured (7–40 hex, as `git rev-parse` prints it). */
  readonly commit: string;
  /** When the run captured the two turns (ISO 8601). */
  readonly capturedAt: string;
  /** The target application both turns were aimed at. */
  readonly appId: string;
}

/**
 * ONE turn's measured reading.
 *
 * `regionScope` is the receipt's own REQUIRED discriminator (Spec #3246 C2,
 * R-2.3) and `regionRect` is the receipt's PHYSICAL rectangle — present iff the
 * turn is region-scoped (G-413). Both are read back from the turn's
 * `companion.injection` span, which is why they ride the reading: a reading is
 * what the RUN reported, never a value a caller may supply to make the record
 * look right.
 */
export interface RegionOrderTurnReading {
  readonly actionId: string;
  readonly args: Readonly<Record<string, string>>;
  readonly fingerprint: string;
  readonly outcome: RegionOrderOutcome;
  readonly regionScope: RegionScope;
  /**
   * The PHYSICAL rectangle the region turn was cropped to. ABSENT for the typed
   * (whole-app) turn — carrying one there is refused, exactly as the committed
   * writer refuses it (never `null`, never a fabricated `0` rect).
   */
  readonly regionRect?: InjectionRegionRect;
}

/** The derived record committed under `.opencode/tests/region-order/equivalence.json`. */
export interface RegionOrderEquivalenceRecord {
  readonly schemaVersion: typeof REGION_ORDER_RECORD_SCHEMA_VERSION;
  readonly ac: typeof REGION_ORDER_RECORD_AC;
  readonly runIdentity: RegionOrderRunIdentity;
  /** MUST read `regionScope: 'region'`. */
  readonly regionTurn: RegionOrderTurnReading;
  /** MUST read `regionScope: 'app'`. */
  readonly typedTurn: RegionOrderTurnReading;
  /**
   * DERIVED equality flags — all four true IS AC2. A `false` is a real
   * measurement the AC2 row then FAILs; it is never rounded up.
   */
  readonly equivalent: {
    readonly sameActionId: boolean;
    readonly sameArgs: boolean;
    readonly sameFingerprint: boolean;
    readonly sameOutcome: boolean;
  };
}

/** The two readings + run identity a run provides to the measurement surface. */
export interface RegionOrderEquivalenceInput {
  readonly runIdentity: RegionOrderRunIdentity;
  readonly regionTurn: RegionOrderTurnReading;
  readonly typedTurn: RegionOrderTurnReading;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** The closed scope vocabulary, as a guard so a reader narrows instead of casting. */
function isRegionScope(value: unknown): value is RegionScope {
  return typeof value === 'string' && (REGION_SCOPES as readonly string[]).includes(value);
}

/**
 * Read one REQUIRED key, refusing an absent one by name.
 *
 * Presence is judged on the object's OWN keys (`hasOwnProperty`): the readings
 * come from `JSON.parse`d span attributes, so an inherited key is never a
 * measurement — it is a caller bug.
 */
function requireKey(source: Record<string, unknown>, key: string, label: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(source, key)) {
    throw new Error(
      `${label}.${key} is missing — a placeholder is not a measurement (G-511)`,
    );
  }
  return source[key];
}

function readRunIdentity(value: unknown): RegionOrderRunIdentity {
  if (!isPlainObject(value)) {
    throw new Error('runIdentity is missing — a record that cannot name its measured run is refused');
  }
  for (const key of ['commit', 'capturedAt', 'appId'] as const) {
    if (!isNonEmptyString(requireKey(value, key, 'runIdentity'))) {
      throw new Error(
        `runIdentity.${key} is empty — a record that cannot name its measured run is refused (G-511)`,
      );
    }
  }
  return {
    commit: value.commit as string,
    capturedAt: value.capturedAt as string,
    appId: value.appId as string,
  };
}

/**
 * Read one turn's reading, refusing a missing field, an outcome or scope outside
 * the closed vocabularies, a scope other than the side's REQUIRED one, and a
 * `regionRect` on the wrong side of that scope.
 */
function readTurn(
  value: unknown,
  label: string,
  expectedScope: RegionScope,
  mustCarryRect: boolean,
): RegionOrderTurnReading {
  if (!isPlainObject(value)) {
    throw new Error(`${label} is missing — both turns must be measured on the run`);
  }
  const actionId = requireKey(value, 'actionId', label);
  const args = requireKey(value, 'args', label);
  const fingerprint = requireKey(value, 'fingerprint', label);
  const outcome = requireKey(value, 'outcome', label);
  const regionScope = requireKey(value, 'regionScope', label);

  if (!isNonEmptyString(actionId)) throw new Error(`${label}.actionId is empty`);
  if (!isNonEmptyString(fingerprint)) throw new Error(`${label}.fingerprint is empty`);
  if (!isPlainObject(args)) throw new Error(`${label}.args is not an object`);
  if (!(REGION_ORDER_OUTCOMES as readonly string[]).includes(outcome as string)) {
    throw new Error(
      `${label}.outcome "${String(outcome)}" is not one of ${REGION_ORDER_OUTCOMES.join('|')}`,
    );
  }
  if (!isRegionScope(regionScope)) {
    throw new Error(
      `${label}.regionScope "${String(regionScope)}" is not one of ${REGION_SCOPES.join('|')}`,
    );
  }
  if (regionScope !== expectedScope) {
    throw new Error(
      `${label}.regionScope must be "${expectedScope}" (read "${String(regionScope)}") — ` +
        'a turn that cannot name its scope is not a measurement',
    );
  }

  const hasRect = value.regionRect !== undefined && value.regionRect !== null;
  if (mustCarryRect && !hasRect) {
    throw new Error(
      `${label}.regionRect must be PRESENT for a region turn (proof a real region was read)`,
    );
  }
  if (!mustCarryRect && hasRect) {
    throw new Error(
      `${label}.regionRect must be ABSENT for a whole-app turn (never null/0 — G-413)`,
    );
  }

  const reading: RegionOrderTurnReading = {
    actionId: actionId as string,
    args: { ...(args as Record<string, string>) },
    fingerprint: fingerprint as string,
    outcome: outcome as RegionOrderOutcome,
    regionScope,
    ...(hasRect ? { regionRect: value.regionRect as InjectionRegionRect } : {}),
  };
  return reading;
}

/**
 * Build the AC2 record from a run's two readings, or THROW.
 *
 * The region turn must read `regionScope: 'region'` and carry its physical
 * rectangle; the typed turn must read `'app'` and carry none; the run identity
 * must name a commit. Every equality flag is DERIVED from the readings —
 * `sameArgs` compares the canonical argument form, so key order can never make
 * two equal maps read as different while a real value change always does.
 */
export function regionOrderEquivalence(
  input: RegionOrderEquivalenceInput,
): RegionOrderEquivalenceRecord {
  if (!isPlainObject(input)) {
    throw new Error('the equivalence input is missing — a record needs two measured turns');
  }
  const runIdentity = readRunIdentity(input.runIdentity);
  const regionTurn = readTurn(input.regionTurn, 'regionTurn', 'region', true);
  const typedTurn = readTurn(input.typedTurn, 'typedTurn', 'app', false);

  return {
    schemaVersion: REGION_ORDER_RECORD_SCHEMA_VERSION,
    ac: REGION_ORDER_RECORD_AC,
    runIdentity,
    regionTurn,
    typedTurn,
    equivalent: {
      sameActionId: regionTurn.actionId === typedTurn.actionId,
      // The shipped canonical form (`canonicalOrderArgs`) — ONE rule shared with
      // the fingerprint recipe and the committed writer, so "same args" means the
      // same thing everywhere.
      sameArgs: canonicalOrderArgs(regionTurn.args) === canonicalOrderArgs(typedTurn.args),
      sameFingerprint: regionTurn.fingerprint === typedTurn.fingerprint,
      sameOutcome: regionTurn.outcome === typedTurn.outcome,
    },
  };
}

/**
 * The exact committed JSON text for a record — byte-identical to the committed
 * writer's `serializeRecord` (2-space indent, trailing newline), so the product
 * builder and `.opencode/tests/region-order/build-equivalence-record.mjs` cannot
 * produce two different files for one measurement (G-466).
 */
export function serializeRegionOrderEquivalence(record: RegionOrderEquivalenceRecord): string {
  return `${JSON.stringify(record, null, 2)}\n`;
}

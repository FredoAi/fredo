/**
 * Spec #3244 ST-6 — the screen-read MEASUREMENT surface (AC-4).
 *
 * # What this module owns
 *
 * AC-4: *"The amount of screen Fredo can act on is **measured**, not asserted — the
 * small-model limit is a recorded number, not a hope."* This module is the ONE
 * place the recorded number's SHAPE is defined and produced from a run's inputs:
 *
 *   - the AC-4 NUMBER is the STRUCTURED leg's measured size — its UTF-8 byte count,
 *     carried with its entity count (components for a snapshot leg, projected nodes
 *     for an outline leg), its truncation flag, the derived headroom against the
 *     byte budget and the derived cap that bound first; and
 *   - the SCREENSHOT leg's size — the engine's ENCODED visual-token count
 *     (`MediaPlan::image_tokens`), read back from the turn's `telemetry_spans`
 *     `companion.injection` record — is recorded as **rig-cost context for NFR-1**.
 *
 * # Schema v3 — the structured leg, whichever one it is (Spec #3290 ST-2)
 *
 * v2 recorded an OUTLINE (`outline.utf8Bytes` / `outline.nodeCount`) because the
 * structured leg was always the DOM projection. Since #3290 a WHOLE-APP turn's leg
 * is the application's own component snapshot, so the record names the leg it
 * measured (`structured.leg`) and counts its entities generically. A v1 or v2
 * record is REFUSED: the retired premise ("the leg is always an outline") must not
 * be re-blessed by parsing a stale file.
 *
 * # Why the image-token count is NOT the AC-4 number
 *
 * `image_tokens` is the sum of the multimodal image chunks' token counts for a
 * fixed-size window capture, so it is a constant of *(projector, image
 * dimensions)* — **density-invariant by construction**. A live round observed
 * `840` on every turn regardless of screen (11 outline nodes and 68 alike), so it
 * cannot express a screen-read LIMIT even with a perfectly working uplink. The
 * structured leg's byte/entity size *does* vary with the screen, so that is the
 * number AC-4 records; the image-token count is retained (deleting it would remove
 * the only recorded bound on the image leg) and DEMOTED to rig-cost context.
 *
 * # Derived from a run, never hand-authored (G-511)
 *
 * Every recorded number is derived from the structured leg the run actually injected
 * and the image-token count the engine actually encoded (passed in from
 * `telemetry_spans`). [`screenReadRecord`] therefore REFUSES a missing count — a
 * fabricated or placeholder number is worse than no record, so the surface fails
 * closed rather than writing a `0`.
 *
 * # The committed record
 *
 * [`serializeScreenReadRecord`] renders the exact JSON committed under
 * `.opencode/tests/app-intelligibility/measurement/` (see that directory's
 * README). The tester's AC-4 live leg fills it from a real run.
 *
 * Pure by construction: no React, no DOM, no IPC, no side effects.
 */

import { SCREEN_OUTLINE_MAX_BYTES, SCREEN_OUTLINE_MAX_NODES } from './screenOutline';
import {
  SCREEN_SNAPSHOT_MAX_BYTES,
  SCREEN_SNAPSHOT_MAX_COMPONENTS,
  structuredLegBytes,
  type StructuredLeg,
  type StructuredLegSource,
} from './screenSnapshot';

/**
 * The record format's version.
 *
 * **v2** re-defined the recorded number (`structuredLeg` bytes became the AC-4
 * number, the image-token count was demoted to rig context). **v3** (Spec #3290
 * ST-2) names the LEG that was measured and counts its entities generically, so a
 * snapshot leg and an outline leg are both recordable and distinguishable. v1/v2
 * records are REFUSED — the retired premises must not be re-blessable by a stale
 * file.
 */
export const SCREEN_READ_RECORD_SCHEMA_VERSION = 3;

/** The acceptance criterion this record answers. */
export const SCREEN_READ_RECORD_AC = 'AC-4';

/** Who/where/when produced the measurement — the run identity. */
export interface ScreenReadRunIdentity {
  /** The spec-branch commit the run measured (40-hex). */
  readonly commit: string;
  /** When the run captured the pair (ISO 8601). */
  readonly capturedAt: string;
  /** The target application the measured turn was aimed at. */
  readonly appId: string;
  /** The `span_id` of the `companion.injection` record this was read from. */
  readonly injectionSpanId: string;
}

/**
 * Which cap limited what actually crossed the turn.
 *
 * One rule, stated here only (so the suite cannot drift from it):
 *   - `none` — nothing was truncated;
 *   - `entities` — truncated AND the entity count reached the entity cap;
 *   - `bytes` — truncated with the entity count under the cap, i.e. the byte
 *     fitter trimmed entities below the cap and was the last binder. This is also
 *     the meaningful one, because it is the cap that limited what crossed.
 */
export type ScreenReadBindingCap = 'bytes' | 'entities' | 'none';

/** The recorded amount of screen Fredo can act on (AC-4). */
export interface ScreenReadRecord {
  readonly schemaVersion: number;
  readonly ac: typeof SCREEN_READ_RECORD_AC;
  readonly runIdentity: ScreenReadRunIdentity;
  /** The injected structured leg's size — the pair's screen-read limit. */
  readonly structured: {
    /** WHICH leg this number measures (the closed vocabulary, Spec #3290). */
    readonly leg: StructuredLegSource;
    /** **The AC-4 NUMBER** — UTF-8 bytes of the structured leg the turn carried. */
    readonly utf8Bytes: number;
    /** How many entities the leg carries (components, or projected nodes). */
    readonly entityCount: number;
    /** Whether a cap bit (the leg was truncated). */
    readonly truncated: boolean;
    /** DERIVED: bytes still available under the byte budget (clamped at 0). */
    readonly bytesHeadroom: number;
    /** DERIVED: which cap bound first (see {@link ScreenReadBindingCap}). */
    readonly bindingCap: ScreenReadBindingCap;
  };
  /**
   * The injected screenshot leg's encoded cost — **rig context for NFR-1, NOT the
   * AC-4 number** (it is density-invariant; see this module's header).
   */
  readonly screenshot: {
    /** The engine's `MediaPlan::image_tokens` for the run. */
    readonly encodedImageTokens: number;
  };
  /** The caps the run's structured leg was produced under. */
  readonly capsInForce: {
    readonly maxEntities: number;
    readonly maxBytes: number;
  };
}

/** The inputs a run provides to the measurement surface. */
export interface ScreenReadRunInput {
  readonly runIdentity: ScreenReadRunIdentity;
  /** The structured leg the run actually injected into the turn. */
  readonly structured: StructuredLeg;
  /**
   * The engine's encoded image-token count, read back from `telemetry_spans`.
   * `null` when the run produced no image leg — which REFUSES a record.
   */
  readonly encodedImageTokens: number | null;
}

/** The caps in force for a given leg — ONE derivation, from the ONE constants. */
export function legCaps(leg: StructuredLeg): { readonly maxEntities: number; readonly maxBytes: number } {
  return leg.leg === 'snapshot'
    ? { maxEntities: SCREEN_SNAPSHOT_MAX_COMPONENTS, maxBytes: SCREEN_SNAPSHOT_MAX_BYTES }
    : { maxEntities: SCREEN_OUTLINE_MAX_NODES, maxBytes: SCREEN_OUTLINE_MAX_BYTES };
}

/** The entity count of a leg (components for a snapshot, projected nodes otherwise). */
export function legEntityCount(leg: StructuredLeg): number {
  return leg.leg === 'snapshot' ? leg.snapshot.components.length : leg.outline.nodes.length;
}

/** Whether the leg declares itself truncated. */
export function legTruncated(leg: StructuredLeg): boolean {
  return leg.leg === 'snapshot' ? leg.truncated : leg.outline.truncated;
}

/**
 * The ONE `bindingCap` rule (see {@link ScreenReadBindingCap}).
 *
 * Exported so the writer's self-check and any reader apply the same derivation
 * instead of re-deriving it a second, drifting way.
 */
export function deriveBindingCap(
  truncated: boolean,
  entityCount: number,
  maxEntities: number,
): ScreenReadBindingCap {
  if (!truncated) return 'none';
  if (entityCount >= maxEntities) return 'entities';
  return 'bytes';
}

/**
 * Build the AC-4 record from a run's inputs.
 *
 * Throws when the run carries no engine image-token readout: the record must be
 * DERIVED FROM A RUN, so a missing measurement is a loud failure, never a
 * placeholder `0` (G-511). Throws when the leg claims more than the caps allow — a
 * record can never assert that an over-cap leg crossed.
 */
export function screenReadRecord(input: ScreenReadRunInput): ScreenReadRecord {
  const tokens = input.encodedImageTokens;
  if (tokens === null || !Number.isFinite(tokens) || tokens < 0) {
    throw new Error(
      'the screen-read record needs the engine\'s encoded image-token count, read back from ' +
        'telemetry_spans (the companion.injection record). Never hand-author a number (G-511).',
    );
  }
  const leg = input.structured;
  const caps = legCaps(leg);
  const utf8Bytes = structuredLegBytes(leg);
  const entityCount = legEntityCount(leg);
  const truncated = legTruncated(leg);
  if (utf8Bytes > caps.maxBytes) {
    throw new Error(
      `the structured leg is ${utf8Bytes} bytes, over the ${caps.maxBytes}-byte cap: an ` +
        'over-cap leg cannot have crossed a turn, so this is not a measurement',
    );
  }
  if (entityCount > caps.maxEntities) {
    throw new Error(
      `the structured leg carries ${entityCount} entities, over the ${caps.maxEntities}-entity ` +
        'cap: an over-cap leg cannot have crossed a turn, so this is not a measurement',
    );
  }
  return {
    schemaVersion: SCREEN_READ_RECORD_SCHEMA_VERSION,
    ac: SCREEN_READ_RECORD_AC,
    runIdentity: input.runIdentity,
    structured: {
      leg: leg.leg,
      utf8Bytes,
      entityCount,
      truncated,
      bytesHeadroom: Math.max(0, caps.maxBytes - utf8Bytes),
      bindingCap: deriveBindingCap(truncated, entityCount, caps.maxEntities),
    },
    screenshot: { encodedImageTokens: Math.round(tokens) },
    capsInForce: { maxEntities: caps.maxEntities, maxBytes: caps.maxBytes },
  };
}

/** The exact committed JSON text for a record (stable key order, 2-space indent). */
export function serializeScreenReadRecord(record: ScreenReadRecord): string {
  return JSON.stringify(record, null, 2);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The only values `bindingCap` may take. */
const BINDING_CAPS: readonly ScreenReadBindingCap[] = ['bytes', 'entities', 'none'];

/** The only values `structured.leg` may take (the closed leg vocabulary). */
const LEG_SOURCES: readonly StructuredLegSource[] = ['snapshot', 'outline-projection'];

/**
 * Parse a committed record, refusing a malformed, placeholder, or pre-v3 one.
 *
 * A record whose numbers are absent (a hand-written stub) or non-numeric FAILS —
 * so a fabricated file cannot masquerade as a measurement. A **v1/v2** record is
 * refused too: those schemas recorded an outline unconditionally, a premise v3
 * retired, and a stale file must not be re-blessed by parsing it.
 */
export function parseScreenReadRecord(text: string): ScreenReadRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('the screen-read record is not valid JSON');
  }
  const record = parsed as Partial<ScreenReadRecord>;
  if (
    record.schemaVersion !== SCREEN_READ_RECORD_SCHEMA_VERSION ||
    record.ac !== SCREEN_READ_RECORD_AC ||
    typeof record.runIdentity !== 'object' ||
    record.runIdentity === null ||
    typeof record.structured !== 'object' ||
    record.structured === null ||
    typeof record.screenshot !== 'object' ||
    record.screenshot === null ||
    typeof record.capsInForce !== 'object' ||
    record.capsInForce === null
  ) {
    throw new Error(
      `the screen-read record does not match the AC-4 schema (v${SCREEN_READ_RECORD_SCHEMA_VERSION})`,
    );
  }
  if (
    !LEG_SOURCES.includes(record.structured.leg as StructuredLegSource) ||
    !isFiniteNumber(record.structured.utf8Bytes) ||
    !isFiniteNumber(record.structured.entityCount) ||
    typeof record.structured.truncated !== 'boolean' ||
    !isFiniteNumber(record.structured.bytesHeadroom) ||
    !BINDING_CAPS.includes(record.structured.bindingCap as ScreenReadBindingCap) ||
    !isFiniteNumber(record.screenshot.encodedImageTokens) ||
    !isFiniteNumber(record.capsInForce.maxEntities) ||
    !isFiniteNumber(record.capsInForce.maxBytes)
  ) {
    throw new Error(
      'the screen-read record carries no measured number (a hand-authored stub is not a measurement)',
    );
  }
  // The derived fields must agree with the stated caps and flag — a record whose
  // headroom or binding cap contradicts its own numbers is self-inconsistent, and
  // a self-consistent-but-wrong number is exactly the shape a schema bump retires.
  if (record.structured.utf8Bytes > record.capsInForce.maxBytes) {
    throw new Error(
      'the screen-read record claims an over-cap leg crossed: utf8Bytes exceeds capsInForce.maxBytes',
    );
  }
  if (record.structured.entityCount > record.capsInForce.maxEntities) {
    throw new Error(
      'the screen-read record claims an over-cap leg crossed: entityCount exceeds capsInForce.maxEntities',
    );
  }
  const headroom = Math.max(0, record.capsInForce.maxBytes - record.structured.utf8Bytes);
  if (record.structured.bytesHeadroom !== headroom) {
    throw new Error(
      'the screen-read record\'s bytesHeadroom contradicts its own bytes and cap ' +
        `(${record.structured.bytesHeadroom} !== ${headroom})`,
    );
  }
  const binding = deriveBindingCap(
    record.structured.truncated,
    record.structured.entityCount,
    record.capsInForce.maxEntities,
  );
  if (record.structured.bindingCap !== binding) {
    throw new Error(
      `the screen-read record's bindingCap contradicts its own numbers ` +
        `(${record.structured.bindingCap} !== ${binding})`,
    );
  }
  return record as ScreenReadRecord;
}

/**
 * Spec #3290 ST-1 — the structured leg of a companion turn, and the pair that
 * carries it beside the screenshot.
 *
 * # What this module owns
 *
 * A turn's screen input has TWO legs. The SCREENSHOT leg is the host capture
 * (`captureTarget.ts:captureTargetRegion`) and is unchanged by this spec. This
 * module owns the OTHER leg's SHAPE: after #3290 that leg is, for a WHOLE-APP
 * turn, the application's OWN component snapshot (the #3289/#3345 seam,
 * `app-agent/index.ts`) rather than a bounded projection of its rendered DOM.
 *
 * # Why the pair is re-homed here, not re-shaped in place
 *
 * `ScreenPair` (`screenOutline.ts:80`) lives with the DOM projector. The
 * projector is RETAINED (its installed producer `agent_seam.js:139` consumes it)
 * and so is `ScreenPair`, as the legacy carrier — but the turn's injected pair
 * gains a structured member whose type the projector module does not own. So the
 * pair is re-homed onto this module and only its structured member changes:
 * `screenshotPngBase64` keeps its exact name, type and REQUIRED status (the
 * screen-input invariant), and `region` / `regionCaptureRect` are unchanged.
 *
 * # ONE member, discriminated — never two optional members
 *
 * {@link StructuredLeg} is a union of exactly two arms and both are closed. If a
 * turn could carry a snapshot AND an outline, the receipt's
 * `structuredLegSource` would be a claim about which of two REAL values the
 * composer "preferred" rather than a fact about what it read. The union makes
 * that state unrepresentable, which is what makes the receipt honest by
 * construction.
 *
 * # The one legitimate reason the second arm survives
 *
 * A REGION turn is still `outline-projection`, forever: `AgentComponent`
 * (`app-agent/index.ts:67-78`) carries no geometry, so "which components are
 * inside the user's rectangle" is a question the component model cannot answer,
 * and `projectOutlineInRegion` (`screenOutline.ts:386`) filters on
 * `ScreenOutlineNode.bbox`. That is a different READING SUBJECT, never a
 * fallback — the receipt distinguishes the two by scope, and a reader that
 * conflates them makes the retirement count unreachable.
 *
 * # Bounds (declare or degrade — never a silent over-cap, never a dropped turn)
 *
 *   - {@link SCREEN_SNAPSHOT_MAX_COMPONENTS} (120) — the component cap, carrying
 *     the retiring whole-app outline leg's node cap.
 *   - {@link SCREEN_SNAPSHOT_MAX_BYTES} (8192) — the MESSAGE budget, unchanged
 *     from the shipped fitter; the header, the region line and the leg label are
 *     deducted from it before the leg is fitted.
 *
 * Both sit well inside `BEACON_MAX_BYTES` (16 KiB, `beacon.rs:104`) and both live
 * on the FRONTEND only — a second copy on the Rust side would be a second
 * authority for one number (drift).
 *
 * Pure by construction: no React, no DOM, no IPC, no side effects.
 */

import type { AgentComponent, AppSnapshot } from '../app-agent';
import type { TargetRect } from './captureTarget';
import type { ScreenRegion } from './regionSelection';
import { contentDigest, fitOutlineToBytes, serializeOutline, utf8ByteLength } from './screenOutline';
import type { ScreenOutline } from './screenOutline';

/**
 * The closed vocabulary of legs that can produce the structured input. Exactly
 * two members; a third is a contract change, so the set is pinned by equality.
 */
export const STRUCTURED_LEG_SOURCES = ['snapshot', 'outline-projection'] as const;

/** One member of {@link STRUCTURED_LEG_SOURCES} — the receipt's leg vocabulary. */
export type StructuredLegSource = (typeof STRUCTURED_LEG_SOURCES)[number];

/**
 * The turn's structured input. ONE member, discriminated — see this module's
 * header: two optional members would make `structuredLegSource` a preference
 * claim instead of a fact.
 */
export type StructuredLeg =
  | {
      readonly leg: 'snapshot';
      /** The application's own component snapshot (`{components: []}` is legal). */
      readonly snapshot: AppSnapshot;
      /** Did the bound bite this leg (the component cap or the byte budget). */
      readonly truncated: boolean;
    }
  | {
      readonly leg: 'outline-projection';
      readonly outline: ScreenOutline;
    };

/**
 * The per-turn injected pair: a FRESH screenshot plus the turn's structured leg.
 *
 * `screenshotPngBase64` is UNCHANGED and still REQUIRED — a turn carrying a
 * structured leg but no screenshot is unrepresentable by this type, which is the
 * screen-input invariant stated in the type system rather than in prose.
 */
export interface ScreenSnapshotPair {
  /** A base64-encoded PNG of the target's current screen (captured fresh per turn). */
  readonly screenshotPngBase64: string;
  /** The turn's structured input — exactly ONE leg. */
  readonly structured: StructuredLeg;
  /**
   * The region this turn is scoped to, in CSS px viewport-relative (the outline
   * `bbox` space). ABSENT KEY for a whole-app turn (G-413) — never `null`.
   */
  readonly region?: ScreenRegion;
  /**
   * The PHYSICAL sub-rectangle the screenshot was cropped to — the receipt's
   * `regionRect` unit. Present iff {@link ScreenSnapshotPair.region} is.
   */
  readonly regionCaptureRect?: TargetRect;
}

/** Component cap on the snapshot leg (carries the retiring leg's 120-node cap). */
export const SCREEN_SNAPSHOT_MAX_COMPONENTS = 120;

/** The MESSAGE budget the snapshot leg is fitted inside (unchanged 8192). */
export const SCREEN_SNAPSHOT_MAX_BYTES = 8192;

/** The leg's source, as the receipt records it (one derivation, one place). */
export function structuredLegSource(leg: StructuredLeg): StructuredLegSource {
  return leg.leg;
}

/**
 * The exact serialized snapshot the turn carries and the digest is taken over.
 *
 * `truncated` rides the serialization for the same reason it rides the outline's
 * (`serializeOutline`): the model sees what was read, and a shortened list that
 * did not say so would under-report itself. The receipt's `snapshotBytes` /
 * `snapshotDigest` are computed over THIS string, so a reader can recompute both
 * from the same bytes the turn carried.
 */
export function serializeSnapshot(snapshot: AppSnapshot, truncated: boolean): string {
  return JSON.stringify({
    appId: snapshot.appId,
    components: snapshot.components,
    truncated,
  });
}

/** The exact serialized structured leg (the message body and the receipt agree). */
export function serializeStructuredLeg(leg: StructuredLeg): string {
  return leg.leg === 'snapshot'
    ? serializeSnapshot(leg.snapshot, leg.truncated)
    : serializeOutline(leg.outline);
}

/** The UTF-8 byte length of the serialized structured leg. */
export function structuredLegBytes(leg: StructuredLeg): number {
  return utf8ByteLength(serializeStructuredLeg(leg));
}

/** The content digest of the serialized structured leg (freshness witness). */
export function structuredLegDigest(leg: StructuredLeg): string {
  return contentDigest(serializeStructuredLeg(leg));
}

/**
 * Trim a snapshot's components from the TAIL until its serialized form fits
 * `maxBytes`, applying the component cap first; declare `truncated` when anything
 * was removed. Never emits an over-cap payload, never silently drops — mirrors
 * `fitOutlineToBytes` (`screenOutline.ts:409`).
 *
 * A snapshot whose FIRST component alone exceeds the budget yields
 * `components: []` WITH `truncated: true`, which is distinguishable from an app
 * that genuinely exposes none (`[]`, `false`). The turn is never refused for an
 * over-cap leg: the screenshot still carries the pixels.
 */
export function fitSnapshotToBytes(
  snapshot: AppSnapshot,
  maxBytes: number,
  maxComponents: number = SCREEN_SNAPSHOT_MAX_COMPONENTS,
): { readonly snapshot: AppSnapshot; readonly truncated: boolean } {
  const budget = Number.isFinite(maxBytes) ? Math.max(0, Math.floor(maxBytes)) : 0;
  const cap = Number.isFinite(maxComponents) ? Math.max(0, Math.floor(maxComponents)) : 0;
  const capped: readonly AgentComponent[] = snapshot.components.slice(0, cap);
  let components: readonly AgentComponent[] = capped;
  let truncated = snapshot.components.length > capped.length;
  while (
    components.length > 0 &&
    utf8ByteLength(serializeSnapshot({ appId: snapshot.appId, components }, truncated)) > budget
  ) {
    components = components.slice(0, components.length - 1);
    truncated = true;
  }
  return { snapshot: { appId: snapshot.appId, components }, truncated };
}

/**
 * Fit EITHER leg to a byte budget, returning the same arm it was given.
 *
 * The outline arm is the shipped `fitOutlineToBytes` (so a region turn's fit is
 * byte-identical); the snapshot arm is {@link fitSnapshotToBytes}.
 */
export function fitStructuredLegToBytes(leg: StructuredLeg, maxBytes: number): StructuredLeg {
  if (leg.leg === 'outline-projection') {
    return { leg: 'outline-projection', outline: fitOutlineToBytes(leg.outline, maxBytes) };
  }
  const fitted = fitSnapshotToBytes(leg.snapshot, maxBytes);
  return { leg: 'snapshot', snapshot: fitted.snapshot, truncated: fitted.truncated };
}

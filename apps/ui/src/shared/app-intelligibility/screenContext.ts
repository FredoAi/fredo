/**
 * Spec #3244 ST-4 — compose the per-turn injected pair (the structured leg +
 * ST-3's screenshot).
 *
 * Spec #3290 ST-1 — the WHOLE-APP turn's structured leg is the application's own
 * component snapshot (the #3289/#3345 seam, `readAppSnapshot`), not a projection
 * of its rendered DOM; the REGION turn keeps the projection, because
 * `AgentComponent` carries no geometry and `projectOutlineInRegion` filters on
 * `ScreenOutlineNode.bbox`.
 *
 * # The two legs, and who owns each
 *
 *   - the STRUCTURED leg is {@link StructuredLeg} (`screenSnapshot.ts`): the app's
 *     snapshot for a whole-app turn, the DOM projection for a region turn (and for
 *     a whole-app turn with no snapshot source in this webview — the deprecation
 *     window); and
 *   - the SCREENSHOT leg is ST-3's host capture
 *     (`captureTarget.ts:captureTargetRegion`), composed here — never
 *     re-implemented, never re-declared, never cached.
 *
 * # One composition, one place
 *
 * `buildTurnScreenContext(appId, region?)` is the ONE call a dispatch site makes.
 * It resolves the target's description (ST-1), builds and fits the structured leg
 * to the turn's byte bound, and captures the screenshot FRESH (ST-3 / R-3a). A
 * leg that cannot be produced is a TYPED result, never a silent empty pair.
 *
 * # The fallback arm (REQ-4) — and why it is distinguishable from a region turn
 *
 * When this webview holds no snapshot source for the target (and the target is not
 * reading through the installed channel), the turn still answers: it records
 * `structuredLegSource: 'outline-projection'` with a WHOLE-APP scope. That
 * combination — `outline-projection` AND no region — is the fallback turn, and it
 * is the ONLY thing the retirement counter counts. A region turn is
 * `outline-projection` WITH a region, reading the projection as its own subject; it
 * is NOT a fallback, and counting it would make the counter unreachable while the
 * region modality exists.
 *
 * # The injection facts are NOT derived here (Spec #3246 C2)
 *
 * Spec #3244 also derived the turn's injection facts on this result, and no
 * production caller ever read them (`CompanionEntity` consumes `.pair` /
 * `.description` and builds the live facts in its own `screenTurnExtras`) — a dead
 * duplicate derivation. The receipt is therefore built in ONE place, from the pair
 * this function returns: everything the builder needs rides the pair, including
 * the region's PHYSICAL capture rect (`ScreenSnapshotPair.regionCaptureRect`), so a
 * call site cannot lose a receipt fact by composing from a narrower value.
 *
 * # Freshness (R-3a / AC-3)
 *
 * Nothing is cached: every call re-reads the snapshot (or re-projects the DOM) and
 * re-captures the screen, so the pair always reflects the app's current state.
 *
 * # A REGION of the placed app (Spec #3246)
 *
 * With a `region` the same composition runs scoped to it: the projection is
 * limited to the nodes inside the region, the capture is cropped to its physical
 * sub-rect of the app's OWN frame, and the region rides the pair (R-1.1 / R-3.1).
 * The two refusals the modality adds are typed (`regionUnsupported` for a separate
 * installed webview, `regionUnavailable` for an unmounted or unfocused target) and
 * fire BEFORE any capture, so a region turn is never dispatched against pixels it
 * cannot attribute (R-1.4 / R-3.2).
 *
 * # Typed "nothing to read" (R-2c)
 *
 * The `unavailable` result carries the reason, and the caller surfaces it — a turn
 * is never dispatched blind. An EMPTY component list is NOT such a case: it is a
 * real reading (`app-agent/index.ts:117-118`), which is why `terminal` — the one
 * exempt surface that is a registered, description-bearing app — still answers with
 * zero components instead of flipping to a refusal.
 */

import { readAppSnapshot, readInstalledAppSnapshot } from '../app-agent';
import { captureTargetRegion } from './captureTarget';
import { resolveAppDescription } from './description';
import type { AppDescription } from './description';
import { classifyRegionCapture } from './regionSelection';
import type { ScreenRegion } from './regionSelection';
import {
  SCREEN_OUTLINE_MAX_NODES,
  projectOutlineInRegion,
  simplifyDom,
  type ScreenOutline,
} from './screenOutline';
import type { ScreenSnapshotPair, StructuredLeg } from './screenSnapshot';
import { fitScreenContextStructuredLeg } from '../components/companion/companionDispatch';

/** Why a turn's screen context could not be produced. */
export type ScreenContextUnavailableReason =
  | 'unknownApp'
  /** The app is not rendered in THIS webview (it is not mounted here). */
  | 'notMountedHere'
  /**
   * Spec #3244 ST-7 — the app renders in a SEPARATE installed-app webview and its
   * structured input did not arrive through the host uplink (not open, timeout, or
   * a rejected nonce). A typed "nothing to read", never an empty pair.
   */
  | 'beaconUnavailable'
  /** The host capture produced nothing for the target's rectangle. */
  | 'captureUnavailable'
  /**
   * Spec #3246 — a REGION was indicated but the placed app renders in its own
   * installed-app webview (R-1.4): no host-webview gesture can reach it, so the
   * region modality refuses instead of falling back to a whole-app read.
   */
  | 'regionUnsupported'
  /**
   * Spec #3246 — a REGION was indicated but the placed app is not mounted here or
   * its webview does not hold focus (R-3.2), so the pixels at that rectangle
   * cannot be attributed to the placed app. Refuse; never guess.
   */
  | 'regionUnavailable';

/** The ONE result of building a turn's screen context. */
export type TurnScreenContext =
  | {
      readonly kind: 'context';
      readonly pair: ScreenSnapshotPair;
      readonly description: AppDescription;
    }
  | {
      readonly kind: 'unavailable';
      readonly appId: string;
      readonly reason: ScreenContextUnavailableReason;
    };

/**
 * The mounted element carrying `data-fredo-app-id` for `appId`, matched by
 * ATTRIBUTE VALUE (never a selector built from the id, so an id can never inject
 * into a query). Mirrors the lookup the shipped surfaces use.
 */
export function findInWindowAppRoot(appId: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const candidates = document.querySelectorAll<HTMLElement>('[data-fredo-app-id]');
  for (const candidate of candidates) {
    if (candidate.getAttribute('data-fredo-app-id') === appId) return candidate;
  }
  return null;
}

/**
 * Project the target app's mounted screen into a bounded outline.
 *
 * `null` when the app is not rendered in this webview — the typed "not here"
 * answer, never an empty outline pretending to be a screen.
 */
export function projectTargetScreenOutline(
  appId: string,
  maxNodes: number = SCREEN_OUTLINE_MAX_NODES,
): ScreenOutline | null {
  const root = findInWindowAppRoot(appId);
  if (root === null) return null;
  return simplifyDom(root, maxNodes);
}

/**
 * Spec #3246 — the same projection RESTRICTED to the indicated region (R-1.1).
 *
 * `null` when the app is not mounted here: a region belongs to a frame, and a
 * frame that is not in this webview cannot be the region's subject (R-3.2). An
 * EMPTY outline is a legal answer — the region may contain no named control —
 * and the screenshot leg still carries its pixels.
 */
export function projectRegionScreenOutline(
  appId: string,
  region: ScreenRegion,
  maxNodes: number = SCREEN_OUTLINE_MAX_NODES,
): ScreenOutline | null {
  const root = findInWindowAppRoot(appId);
  if (root === null) return null;
  return projectOutlineInRegion(root, region, maxNodes);
}

/** A structured leg, or the typed reason no leg could be produced. */
type StructuredLegResult =
  | { readonly leg: StructuredLeg }
  | { readonly reason: ScreenContextUnavailableReason };

/**
 * Build the turn's structured leg (Spec #3290 ST-1).
 *
 * Precedence, and each step's reason:
 *   1. a REGION turn projects the DOM inside the region — a component snapshot
 *      carries no geometry, so the region's subject can only be the projection
 *      (this is a different reading subject, never a fallback);
 *   2. a WHOLE-APP turn reads the app's OWN snapshot; `null` from the seam means
 *      this webview holds no source for the app, NOT that the app exposes nothing
 *      (an empty list is a reading and never reaches here);
 *   3. with no source, the app's mounted DOM is projected — the deprecation-window
 *      FALLBACK, which the receipt records by name (`fellBackForAppId`); and
 *   4. with no mounted frame either, the app may render in its own installed-app
 *      webview, so the installed read supplies the app's OWN snapshot through the
 *      shipped capability-scoped channel (#3350 ST-5 re-points that leg from the
 *      retiring outline pair at `readInstalledAppSnapshot`). `null` from that seam
 *      keeps the shipped typed reason (`beaconUnavailable`).
 */
async function buildStructuredLeg(
  appId: string,
  region: ScreenRegion | undefined,
): Promise<StructuredLegResult> {
  if (region !== undefined) {
    const projected = projectRegionScreenOutline(appId, region);
    return projected === null
      ? { reason: 'regionUnavailable' }
      : { leg: { leg: 'outline-projection', outline: projected } };
  }

  const snapshot = readAppSnapshot(appId);
  if (snapshot !== null) {
    // `truncated: false` here — the FITTER owns the declaration, and it sets it
    // when a cap bites (the pair always carries the fitted leg).
    return { leg: { leg: 'snapshot', snapshot, truncated: false } };
  }

  const projected = projectTargetScreenOutline(appId);
  if (projected !== null) {
    return { leg: { leg: 'outline-projection', outline: projected } };
  }

  // The installed branch reads the app's OWN component snapshot through the
  // capability-scoped installed-agent channel (#3345 ST-4's seam, its first
  // production caller). `null` is the typed "nothing to read" — the app is not
  // open, its seam did not deliver, or the reply timed out — and keeps the shipped
  // `beaconUnavailable` reason rather than inventing an empty snapshot.
  const installed = await readInstalledAppSnapshot(appId);
  if (installed !== null) {
    // `truncated: false` here — the FITTER owns the declaration (see above).
    return { leg: { leg: 'snapshot', snapshot: installed, truncated: false } };
  }
  return { reason: 'beaconUnavailable' };
}

/**
 * Build ONE turn's screen context: the fitted pair and the resolved description.
 *
 * The description is resolved FIRST (R-1b: an app with no resolved description
 * never produces a pair — the caller takes the typed-failure path instead), then
 * the structured leg is built and fitted to the turn's byte bound, then the
 * screenshot is captured fresh. The injection facts are derived from exactly these
 * values by the ONE receipt derivation (`CompanionEntity.screenTurnExtras`) — the
 * pair carries everything that derivation needs.
 *
 * Spec #3290 ST-1 — the structured leg's source, precedence and fallback arm are
 * documented on {@link buildStructuredLeg}.
 *
 * Spec #3246 — with a `region` (CSS px, viewport-relative) the SAME composition
 * runs scoped to it: the projection is restricted to it (R-1.1), the capture is
 * cropped to its physical sub-rect, and the region rides the pair. Every refusal
 * the region modality can produce is typed (R-1.4 / R-3.2) and happens BEFORE any
 * capture, so no turn is ever dispatched blind or against the wrong pixels. This is
 * the submit-time BELT: the gesture's commit-time refusal (the overlay's
 * `classifyRegionCapture` at `pointerup`) is the brace.
 */
export async function buildTurnScreenContext(
  appId: string,
  region?: ScreenRegion,
): Promise<TurnScreenContext> {
  const resolution = resolveAppDescription(appId);
  if (resolution.kind !== 'resolved') {
    return { kind: 'unavailable', appId, reason: 'unknownApp' };
  }
  const description = resolution.description;

  // R-1.4 / R-3.2 — the region's own classification, run on the environment as it
  // is at THIS submit. The classifier owns the precedence (tier → mount → focus →
  // geometry), so the reason names the decisive cause; a region that reaches here
  // below the minimum was not committed by the gesture (C1 clamps it) and is
  // treated as unavailable rather than captured.
  if (region !== undefined) {
    const refusal = classifyRegionCapture(region, {
      origin: resolution.origin,
      mounted: findInWindowAppRoot(appId) !== null,
      webviewFocused: typeof document === 'undefined' ? false : document.hasFocus(),
    });
    if (refusal !== null) {
      return {
        kind: 'unavailable',
        appId,
        reason: refusal === 'separateWebview' ? 'regionUnsupported' : 'regionUnavailable',
      };
    }
  }

  const structured = await buildStructuredLeg(appId, region);
  if (!('leg' in structured)) {
    return { kind: 'unavailable', appId, reason: structured.reason };
  }

  const fitted = fitScreenContextStructuredLeg(structured.leg, description, region);
  const captured = await captureTargetRegion(appId, region);
  if (captured === null) {
    return { kind: 'unavailable', appId, reason: 'captureUnavailable' };
  }

  // R-2.3 — a region turn may not reach the receipt without the physical rect it
  // was cropped to: the pair would then claim a scope it cannot describe. Refuse
  // (typed) rather than emit a half-truth.
  const regionCaptureRect = captured.regionRect;
  if (region !== undefined && regionCaptureRect === undefined) {
    return { kind: 'unavailable', appId, reason: 'captureUnavailable' };
  }

  const pair: ScreenSnapshotPair = {
    screenshotPngBase64: captured.screenshotPngBase64,
    structured: fitted,
    ...(region === undefined || regionCaptureRect === undefined
      ? {}
      : { region, regionCaptureRect }),
  };
  return { kind: 'context', pair, description };
}

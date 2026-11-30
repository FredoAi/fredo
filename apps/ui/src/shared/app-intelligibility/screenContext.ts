/**
 * Spec #3244 ST-4 — compose the per-turn injected pair (the DOM outline + ST-3's
 * screenshot).
 *
 * # The two legs, and who owns each
 *
 *   - the OUTLINE leg is this capsule's projector (`screenOutline.ts`), applied
 *     to the target's mounted DOM root in THIS webview; and
 *   - the SCREENSHOT leg is ST-3's host capture
 *     (`captureTarget.ts:captureTargetRegion`), composed here — never
 *     re-implemented, never re-declared.
 *
 * # One composition, one place
 *
 * `buildTurnScreenContext(appId, region?)` is the ONE call a dispatch site makes.
 * It resolves the target's description (ST-1), projects the outline, fits it to
 * the turn's byte bound, and captures the screenshot FRESH (ST-3 / R-3a). A leg
 * that cannot be produced is a TYPED result, never a silent empty pair.
 *
 * # The injection facts are NOT derived here (Spec #3246 C2)
 *
 * Spec #3244 also derived the turn's injection facts on this result, and no
 * production caller ever read them (`CompanionEntity` consumes `.pair` /
 * `.description` and builds the live facts in its own `screenTurnExtras`) — a dead
 * duplicate derivation that #3246's region facts would have made a third. The
 * receipt is therefore built in ONE place, from the pair this function returns:
 * everything the builder needs rides the pair, including the region's PHYSICAL
 * capture rect (`ScreenPair.regionCaptureRect`), so a call site cannot lose a
 * receipt fact by composing from a narrower value.
 *
 * # Freshness (R-3a / AC-3)
 *
 * Nothing is cached: every call re-projects the DOM and re-captures the screen, so
 * the pair always reflects the app's current state.
 *
 * # A REGION of the placed app (Spec #3246)
 *
 * With a `region` the same composition runs scoped to it: the outline is limited
 * to the nodes inside the region, the capture is cropped to its physical sub-rect
 * of the app's OWN frame, and the region rides the pair (R-1.1 / R-3.1). The two
 * refusals the modality adds are typed (`regionUnsupported` for a separate
 * installed webview, `regionUnavailable` for an unmounted or unfocused target) and
 * fire BEFORE any capture, so a region turn is never dispatched against pixels it
 * cannot attribute (R-1.4 / R-3.2). With no region the shipped whole-app pair is
 * byte-identical (R-1.2).
 *
 * # Typed "nothing to read" (R-2c)
 *
 * The `unavailable` result carries the reason, and the caller surfaces it — a turn
 * is never dispatched blind.
 */

import { captureTargetRegion } from './captureTarget';
import { resolveAppDescription } from './description';
import type { AppDescription } from './description';
import { requestInstalledOutline } from './installedOutline';
import { classifyRegionCapture } from './regionSelection';
import type { ScreenRegion } from './regionSelection';
import {
  SCREEN_OUTLINE_MAX_NODES,
  projectOutlineInRegion,
  simplifyDom,
  type ScreenOutline,
  type ScreenPair,
} from './screenOutline';
import { fitScreenContextOutline } from '../components/companion/companionDispatch';

/** Why a turn's screen context could not be produced. */
export type ScreenContextUnavailableReason =
  | 'unknownApp'
  /** The app is not rendered in THIS webview (it is not mounted here). */
  | 'notMountedHere'
  /**
   * Spec #3244 ST-7 — the app renders in a SEPARATE installed-app webview and its
   * outline did not arrive through the beacon uplink (not open, timeout, or a
   * rejected nonce). A typed "nothing to read", never an empty pair.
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
      readonly pair: ScreenPair;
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

/**
 * Build ONE turn's screen context: the fitted pair and the resolved description.
 *
 * The description is resolved FIRST (R-1b: an app with no resolved description
 * never produces a pair — the caller takes the typed-failure path instead), then
 * the outline is projected and fitted to the turn's byte bound, then the
 * screenshot is captured fresh. The injection facts are derived from exactly these
 * values by the ONE receipt derivation (`CompanionEntity.screenTurnExtras`) — the
 * pair carries everything that derivation needs.
 *
 * Spec #3246 — with a `region` (CSS px, viewport-relative) the SAME composition
 * runs scoped to it: the outline is projected over the region (R-1.1), the
 * capture is cropped to its physical sub-rect, and the region rides the pair.
 * Every refusal the region modality can produce is typed (R-1.4 / R-3.2) and
 * happens BEFORE any capture, so no turn is ever dispatched blind or against the
 * wrong pixels. This is the submit-time BELT: the gesture's commit-time refusal
 * (the overlay's `classifyRegionCapture` at `pointerup`) is the brace.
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

  // The outline leg: read the target's DOM HERE, restricted to the region when one
  // was indicated; otherwise the app renders in its OWN installed-app webview, so
  // fetch the outline through the host's beacon uplink (Spec #3244 ST-7) — the
  // same bounded `ScreenOutline` shape, so the rest of this composition is
  // unchanged. A region turn NEVER falls back to that beacon: an installed app was
  // already refused, and a whole-app installed outline is not the requested
  // subject (that fallback would falsify AC1 silently).
  const inWindowOutline =
    region === undefined
      ? projectTargetScreenOutline(appId)
      : projectRegionScreenOutline(appId, region);
  if (region !== undefined && inWindowOutline === null) {
    return { kind: 'unavailable', appId, reason: 'regionUnavailable' };
  }
  const outline = inWindowOutline ?? (await requestInstalledOutline(appId));
  if (outline === null) {
    return {
      kind: 'unavailable',
      appId,
      reason: inWindowOutline === null ? 'beaconUnavailable' : 'notMountedHere',
    };
  }

  const fitted = fitScreenContextOutline(outline, description, region);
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

  const pair: ScreenPair = {
    screenshotPngBase64: captured.screenshotPngBase64,
    outline: fitted,
    ...(region === undefined || regionCaptureRect === undefined
      ? {}
      : { region, regionCaptureRect }),
  };
  return { kind: 'context', pair, description };
}

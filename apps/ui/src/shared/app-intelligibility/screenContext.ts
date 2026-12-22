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
 * Spec #3350 ST-7 adds the BOUND composition beside it:
 * `buildBoundTurnScreenContext(binding, region?, reader?)` takes the recorded
 * `CompanionBinding` (`{ appId, hostingId }`) and reads it as a WHOLE — a partial
 * key is `boundTargetPartial` before any read or capture, and a vanished instance
 * is `boundInstanceGone` without ever reading a sibling hosting.
 *
 * # The BOUNDED-AWAIT invariant (Spec #3293 round 2, ITEM 1) — re-cut from a false claim
 *
 * This header used to assert that the unbound path was "unchanged (byte-identical
 * for every existing caller)" as a REGRESSION INVARIANT. That was false as a claim
 * about behaviour: the unbound path parked on an unbounded host capture await, so a
 * turn in a window with an in-document app never reached dispatch — it cleared the
 * composer text, left the surface empty and wrote no span. An invariant nobody
 * asserts is decoration.
 *
 * The invariant this file now carries is the bounded-await one, and it is asserted
 * by tests rather than stated as fact:
 *
 *   **No `await` on the submit path may lack a timeout or a guaranteed-settling
 *   branch.** Every host seam here is bounded (`captureTarget.ts`), so a capture
 *   that never settles becomes the typed `captureUnavailable` — and ANY remaining
 *   fault is surfaced by the caller's own catch (`CompanionEntity`). The unbound
 *   path's SUCCESS shape is byte-identical to before; its FAILURE shape is the
 *   typed signal, which is the point of the round.
 * (`CompanionEntity.submitResilience.test.tsx` — the four controls.)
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

import { readInstalledAppSnapshot } from '../app-agent';
import { agentBridgeFor } from '../app-agent/agentBridge';
import { captureTargetRegion } from './captureTarget';
import { locateAppDescriptionSource, resolveAppDescription } from './description';
import type { AppDescription } from './description';
import { isInstalledAppHostWindow } from '../window-system/windowIdentity';
import { classifyRegionCapture } from './regionSelection';
import type { ScreenRegion } from './regionSelection';
import {
  PRODUCTION_BOUND_READER,
  isWholeBinding,
  readBoundHostingSnapshot,
} from './companionBinding';
import type { BoundHostingReader, CompanionBinding } from './companionBinding';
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
  | 'regionUnavailable'
  /**
   * Spec #3350 ST-7 — the turn's binding is PARTIAL: the app id is known but the
   * window/instance is not (an empty `hostingId`). The ADDRESS is incomplete, not
   * the app: refused BEFORE any read and BEFORE any capture, so a partial key can
   * never be widened back to an app-scoped read that might land on a sibling.
   */
  | 'boundTargetPartial'
  /**
   * Spec #3350 ST-7 — the bound INSTANCE is gone: the bound hosting can no longer
   * read the app. The typed loss, never a substitution — no sibling hosting of
   * the same `appId` is read in its place, and nothing is captured.
   */
  | 'boundInstanceGone';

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
 * Spec #3564 ST-5 — is this turn's screenshot capture SKIPPED because the turn
 * runs in the installed host window against an installed-origin app?
 *
 * The `installed-*` host window holds the ordered eight-entry companion-host
 * capability set, which grants neither `installed_app_screen_rect` nor
 * `capture_target_region` (R-3.1 forbids widening it). The installed app's
 * snapshot IS the structured leg and the host read delivers it; asking for a
 * capture that can only be ACL-refused turned every bound/unbound installed turn
 * into `captureUnavailable`. In this one window, for an installed-origin target
 * on a whole-app turn, the pair is built with the empty-string screenshot
 * sentinel (`screenshotPngBase64: ''`) and the receipt records `screenshotBytes: 0`.
 *
 * Every other world keeps the capture: any capture-capable window (`main`,
 * `app-*`, `terminal`, `doom`), a built-in target in the installed host window,
 * and ANY region turn (a region for an installed app is refused
 * `regionUnsupported` before capture, and a region always needs its physical rect).
 */
function captureSkippedInInstalledHostWindow(
  appId: string,
  region: ScreenRegion | undefined,
): boolean {
  return (
    isInstalledAppHostWindow() &&
    locateAppDescriptionSource(appId)?.origin === 'installed' &&
    region === undefined
  );
}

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

  // Spec #3466 ST-3 — the whole-app leg reads the bound app's observation through
  // the ONE agent-bridge facade (`agentBridgeFor(appId).snapshot()`) and projects
  // ONLY `{ appId, components }` into the snapshot leg: the bridge's `catalogue` /
  // `observeOnly` protocol members are never screen-context bytes, and the
  // projection keeps an unflagged app's serialized snapshot byte-identical to the
  // pre-change read. `null` stays the shipped typed gap (no app source).
  const bridgeSnapshot = agentBridgeFor(appId).snapshot();
  if (bridgeSnapshot !== null) {
    const snapshot = {
      appId: bridgeSnapshot.appId,
      components: bridgeSnapshot.components,
    };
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
  const skipCapture = captureSkippedInInstalledHostWindow(appId, region);
  const captured = skipCapture ? null : await captureTargetRegion(appId, region);
  if (!skipCapture && captured === null) {
    return { kind: 'unavailable', appId, reason: 'captureUnavailable' };
  }

  // R-2.3 — a region turn may not reach the receipt without the physical rect it
  // was cropped to: the pair would then claim a scope it cannot describe. Refuse
  // (typed) rather than emit a half-truth.
  const regionCaptureRect = captured?.regionRect;
  if (region !== undefined && regionCaptureRect === undefined) {
    return { kind: 'unavailable', appId, reason: 'captureUnavailable' };
  }

  const pair: ScreenSnapshotPair = {
    screenshotPngBase64: captured?.screenshotPngBase64 ?? '',
    structured: fitted,
    ...(region === undefined || regionCaptureRect === undefined
      ? {}
      : { region, regionCaptureRect }),
  };
  return { kind: 'context', pair, description };
}

/**
 * Build ONE BOUND turn's screen context (Spec #3350 ST-7): the same fitted pair
 * and resolved description, with the structured leg read from the BOUND hosting.
 *
 * # The order, and why each step is where it is
 *
 *   1. the WHOLE-KEY check runs FIRST — before the description, before any read
 *      and before any capture. A partial binding is refused as
 *      `boundTargetPartial`, so an incomplete address can never be widened back
 *      to an app-scoped read that might land on a sibling window;
 *   2. the description is resolved (R-1b) — an app with no resolved description
 *      never produces a pair (`unknownApp`), exactly as the unbound path;
 *   3. a REGION is classified before any read (R-1.4 / R-3.2), so the region
 *      modality's refusals fire before pixels are touched — identical to the
 *      unbound path;
 *   4. the BOUND read asks the reader for EXACTLY the bound hosting. A vanished
 *      instance (`null` from the reader) is `boundInstanceGone` — the typed loss,
 *      and NO sibling hosting is read in its place (the reader is never called
 *      for one);
 *   5. the bound snapshot IS the structured leg (a bound turn reads the app's own
 *      component model, never a DOM projection), it is fitted to the turn's byte
 *      bound, and the screenshot is captured FRESH with the binding's `hostingId`
 *      in scope (Spec #3293 round 2, ITEM 2): the bound app may live in its own
 *      window, where the rect comes from the HOST rather than this document's DOM.
 *
 * Nothing is cached: every call re-reads the bound hosting and re-captures, so a
 * binding is never a cache (freshness is a rule).
 *
 * # Wired to the composer by #3293 ST-3
 *
 * The binding producer exists (Spec #3293 ST-2: the host records a `CompanionBinding`
 * when a teleport succeeds) and the composer's ONE addressee resolver
 * (`CompanionComposer.tsx` `resolveComposerAddressee`) is its production caller: a
 * turn with a WHOLE binding grounds through THIS function, while a mention and the
 * no-binding default keep calling {@link buildTurnScreenContext}. The partial-binding
 * refusal below is therefore reachable from the product: the resolver routes a
 * partial key here and the whole-key guard refuses it before any read or capture.
 */
export async function buildBoundTurnScreenContext(
  binding: CompanionBinding,
  region?: ScreenRegion,
  reader: BoundHostingReader = PRODUCTION_BOUND_READER,
): Promise<TurnScreenContext> {
  const appId = typeof binding.appId === 'string' ? binding.appId : '';

  // 1. Whole-key FIRST: a partial address is refused before any read or capture.
  if (!isWholeBinding(binding)) {
    return { kind: 'unavailable', appId, reason: 'boundTargetPartial' };
  }

  const resolution = resolveAppDescription(appId);
  if (resolution.kind !== 'resolved') {
    return { kind: 'unavailable', appId, reason: 'unknownApp' };
  }
  const description = resolution.description;

  // 3. The region's own classification, run BEFORE any read (R-1.4 / R-3.2).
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

  // 4. The BOUND read — exactly the bound hosting, never a sibling.
  const bound = await readBoundHostingSnapshot(binding, reader);
  if (bound.kind === 'partialBinding') {
    // Unreachable through the guard above, but the seam re-checks so a direct
    // caller of the reader cannot bypass it; map it to the observable reason.
    return { kind: 'unavailable', appId, reason: 'boundTargetPartial' };
  }
  if (bound.kind === 'boundInstanceGone') {
    return { kind: 'unavailable', appId, reason: 'boundInstanceGone' };
  }

  // 5. The bound snapshot is the leg; fit it, then capture FRESH. The capture is
  // HOSTING-SCOPED (Spec #3293 round 2, ITEM 2): the bound app may be rendered in
  // its OWN window, where this document has no frame for it, so the binding's
  // `hostingId` is what makes the rect resolvable. `truncated: false` here — the
  // FITTER owns the declaration.
  const fitted = fitScreenContextStructuredLeg(
    { leg: 'snapshot', snapshot: bound.snapshot, truncated: false },
    description,
    region,
  );
  const skipCapture = captureSkippedInInstalledHostWindow(appId, region);
  const captured = skipCapture
    ? null
    : await captureTargetRegion(appId, region, binding.hostingId);
  if (!skipCapture && captured === null) {
    return { kind: 'unavailable', appId, reason: 'captureUnavailable' };
  }

  // R-2.3 — a region turn may not reach the receipt without the physical rect.
  const regionCaptureRect = captured?.regionRect;
  if (region !== undefined && regionCaptureRect === undefined) {
    return { kind: 'unavailable', appId, reason: 'captureUnavailable' };
  }

  const pair: ScreenSnapshotPair = {
    screenshotPngBase64: captured?.screenshotPngBase64 ?? '',
    structured: fitted,
    ...(region === undefined || regionCaptureRect === undefined
      ? {}
      : { region, regionCaptureRect }),
  };
  return { kind: 'context', pair, description };
}

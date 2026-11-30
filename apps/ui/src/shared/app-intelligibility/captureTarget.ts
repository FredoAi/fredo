/**
 * Spec #3244 ST-3 — the frontend capture call: resolve a target app's physical
 * screen rectangle and capture it FRESH through the host seams.
 *
 * # What this owns
 *
 * The rect, not a recipe: an application can be rendered in ONE of two places,
 * and each needs its rectangle resolved differently:
 *
 *   - a **built-in** app renders INSIDE the main webview, so its rectangle is
 *     derived from the DOM using the shipped recipe — `getBoundingClientRect()`
 *     scaled by `devicePixelRatio`, offset by the window's `screenX/Y`
 *     (`TicTacToe.tsx:62-74`); and
 *   - an **installed** app renders in a SEPARATE webview, whose on-screen
 *     position the main webview cannot read — so the HOST resolves it
 *     (`installed_app_screen_rect`, spec ST-3) in physical pixels.
 *
 * Both branches converge on ONE capture call (`capture_target_region`), which
 * delegates to the shipped `capture_screen_region`. The branch is on the app's
 * ORIGIN (built-in vs installed), never on the app's id — there is no per-app
 * conditional anywhere on this path (the impossibility that keeps AC-2 honest).
 *
 * # Freshness (R-3a)
 *
 * The rectangle is resolved and the screen is captured on EVERY call — nothing
 * is cached, memoised or reused between calls, so a capture always reflects the
 * app's current screen.
 *
 * # Typed "nothing to capture"
 *
 * A `null` result is a typed, non-silent answer: the id is unknown, the installed
 * app is not open, or the in-window root is not mounted. The caller surfaces it
 * (R-2c); it is never a blind capture of the wrong rectangle.
 *
 * # The pair
 *
 * `CapturedPair` here carries the SCREENSHOT leg only. The DOM-outline leg of the
 * per-turn pair is ST-4's projector (`ScreenOutline` / `ScreenPair`); ST-4
 * composes the two into the injected pair. This file must not declare the
 * outline type — that would make two owners for one contract.
 */

import { adapterBridge } from '../utils/adapterBridge';
import { locateAppDescriptionSource } from './description';
import { physicalRegionRect } from './regionSelection';
import type { ScreenRegion } from './regionSelection';

/**
 * A physical-pixel rectangle on the desktop — the wire shape the host's
 * `capture_target_region` command consumes (mirrors the Rust `TargetRect`).
 */
export interface TargetRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The host capture seam's result (R-2b / R-3a). ST-3 owns the screenshot leg;
 * the `outline` leg is ST-4's and is composed into the turn's `ScreenPair`.
 *
 * Spec #3246 — a region-scoped capture additionally reports the PHYSICAL
 * sub-rectangle it was cropped to. The key is ABSENT for a whole-app capture
 * (G-413), so no receipt can read a region rectangle off a whole-app turn.
 */
export interface CapturedPair {
  /** A base64-encoded PNG of the target's current screen. */
  readonly screenshotPngBase64: string;
  /** The physical sub-rect captured — present iff the call carried a region. */
  readonly regionRect?: TargetRect;
}

/**
 * Resolve `appId`'s physical screen rectangle and capture it FRESH.
 *
 * Returns `null` — a typed "nothing to capture" — when the id is unknown to both
 * registries, when the installed app is not open, or when the in-window app root
 * is not mounted. Never throws for those cases and never captures a wrong region.
 *
 * Spec #3246 — with a `region` (CSS px, viewport-relative — the outline `bbox`
 * space) the capture is cropped to the PHYSICAL sub-rect of the placed app's own
 * frame (R-3.1), derived by the shared recipe [`physicalRegionRect`], and the
 * sub-rect is reported back on {@link CapturedPair.regionRect}. The no-region
 * call is unchanged: same rect resolution, same ONE invoke, same result shape
 * (R-1.2 / R-3.3). A region is refused for an installed app (which renders in its
 * own webview, R-1.4) and for an unmounted root — `null`, never a whole-app
 * fallback: the region IS the subject of such a turn.
 */
export async function captureTargetRegion(
  appId: string,
  region?: ScreenRegion,
): Promise<CapturedPair | null> {
  const source = locateAppDescriptionSource(appId);
  if (source === null) return null;

  if (region !== undefined) {
    // The region modality needs the placed app's OWN frame in THIS webview: an
    // installed app renders in a separate webview (no frame to clamp to) and an
    // unmounted root has no frame at all. `null` is the typed answer; the caller
    // has already refused with the typed sentence (R-1.4 / R-3.2).
    if (source.origin !== 'built-in') return null;
    const root = findInWindowAppRoot(appId);
    if (root === null) return null;

    const frame = root.getBoundingClientRect();
    const appRectPhysical = physicalRectFromFrame(frame);
    const regionRect = physicalRegionRect(frame, appRectPhysical, region);

    const screenshotPngBase64 = await adapterBridge.invoke<string>('capture_target_region', {
      rect: regionRect,
    });
    if (!screenshotPngBase64) return null;

    return { screenshotPngBase64, regionRect };
  }

  const rect =
    source.origin === 'installed'
      ? await resolveInstalledWindowRect(appId)
      : resolveInWindowRect(appId);
  if (rect === null) return null;

  const screenshotPngBase64 = await adapterBridge.invoke<string>('capture_target_region', { rect });
  if (!screenshotPngBase64) return null;

  return { screenshotPngBase64 };
}

/**
 * An installed app's physical rectangle, resolved by the HOST: the main webview
 * cannot read a separate window's position, so the backend reports its client
 * area in physical pixels. `null` when the app is not open.
 */
async function resolveInstalledWindowRect(appId: string): Promise<TargetRect | null> {
  const rect = await adapterBridge.invoke<TargetRect | null>('installed_app_screen_rect', {
    appId,
  });
  return rect ?? null;
}

/**
 * A built-in app's physical rectangle, derived from the DOM with the shipped
 * recipe (CSS pixels scaled by DPR, offset by the window origin). `null` when the
 * app's in-window root ([`data-fredo-app-id`]) is not mounted — e.g. the app is
 * shown in its own window, which ST-3 does not resolve.
 */
function resolveInWindowRect(appId: string): TargetRect | null {
  const root = findInWindowAppRoot(appId);
  if (root === null) return null;
  return physicalRectFromFrame(root.getBoundingClientRect());
}

/**
 * The shipped CSS → PHYSICAL recipe, in ONE place (R-3.1 / R-3.3): CSS pixels
 * scaled by `devicePixelRatio`, offset by the window origin. The region path
 * reuses it verbatim for the app's frame, then maps the region inside that frame
 * with {@link physicalRegionRect} — no second geometry convention.
 */
function physicalRectFromFrame(frame: {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}): TargetRect {
  const dpr = window.devicePixelRatio || 1;
  return {
    x: Math.round((window.screenX + frame.left) * dpr),
    y: Math.round((window.screenY + frame.top) * dpr),
    width: Math.round(frame.width * dpr),
    height: Math.round(frame.height * dpr),
  };
}

/**
 * The mounted element carrying [`data-fredo-app-id`] for `appId`, matched by
 * ATTRIBUTE VALUE (never a selector built from the id), so an id can never inject
 * into a query.
 */
function findInWindowAppRoot(appId: string): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>('[data-fredo-app-id]');
  for (const candidate of candidates) {
    if (candidate.getAttribute('data-fredo-app-id') === appId) return candidate;
  }
  return null;
}

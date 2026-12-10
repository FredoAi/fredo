/**
 * The companion overlay surface's paint gate + layout/presence report
 * (Spec #3383 ST-3R-4).
 *
 * The overlay holds no `core:window:*` grant, so the webview cannot size, show or
 * hide itself. It reports FACTS and the host decides visibility:
 *
 *   - the report is the PAINT GATE: the host refuses to show the window until the
 *     CURRENT generation has reported (no flash), and the report is the proof the
 *     overlay's `companion-teleport` listener is armed — the host emits the
 *     re-addressed arrival only after it;
 *   - `width`/`height` are the MEASURED painted box (the host sizes the window to
 *     it, so a resting surface is never a 576 × 314 transparent sheet);
 *   - `present: false` is the `auto-hidden` state, on which the host hides the
 *     window with the surface.
 *
 * The generation is read from the overlay route
 * (`?view=overlay&generation=<n>`, minted by the host when it builds the window).
 * An absent or invalid generation fails CLOSED: no report is sent, so a window
 * the host did not stamp can never open a gate.
 */
import { adapterBridge } from '../../shared/utils/adapterBridge';
import { isCompanionOverlayWindow } from '../../shared/window-system/windowIdentity';

/** The mounted companion surface's test id — the node whose box is the painted box. */
const COMPANION_SURFACE_TESTID = 'fredo-companion-surface';

/** The host's ONE overlay command (granted only to the `companion-overlay` class). */
export const COMPANION_OVERLAY_READY_COMMAND = 'companion_overlay_ready';

/**
 * The overlay route's `generation` — a positive integer, else `null`.
 *
 * Fail closed: a missing, non-numeric, zero or non-safe-integer value yields
 * `null` and the caller reports nothing.
 */
export function overlayGenerationFromSearch(search: string): number | null {
  const raw = new URLSearchParams(search).get('generation');
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const generation = Number(trimmed);
  return Number.isSafeInteger(generation) && generation > 0 ? generation : null;
}

/**
 * The measured painted box: the mounted surface's own rect, else the window's
 * client box (the resting floor before the surface mounts).
 */
export function readOverlaySurfaceBox(): { width: number; height: number } {
  if (typeof document !== 'undefined') {
    const surface = document.querySelector<HTMLElement>(
      `[data-testid="${COMPANION_SURFACE_TESTID}"]`,
    );
    const rect = surface?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      return { width: rect.width, height: rect.height };
    }
  }
  return { width: window.innerWidth, height: window.innerHeight };
}

/**
 * Report the overlay surface to the host.
 *
 * Returns the invoke promise (it never rejects — a refusal is LOGGED, never an
 * unhandled rejection, G-584), or `null` when this window is not the overlay or
 * carries no valid generation. Nothing here shows, hides or sizes the window: the
 * host owns visibility.
 */
export function reportOverlaySurface(present: boolean): Promise<void> | null {
  if (!isCompanionOverlayWindow()) return null;
  const generation = overlayGenerationFromSearch(window.location.search);
  if (generation === null) return null;
  const { width, height } = readOverlaySurfaceBox();
  return adapterBridge
    .invoke(COMPANION_OVERLAY_READY_COMMAND, { generation, width, height, present })
    .then(() => undefined)
    .catch((error: unknown) => {
      console.warn('[companion-overlay] surface report failed', error);
    });
}

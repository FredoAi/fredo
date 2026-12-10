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

/** The away avatar's class (the shipped marker every window renders it with). */
const COMPANION_AVATAR_SELECTOR = '.fredo-companion-avatar';

/**
 * The composer's region / screen-scope control family: the toggle, its attached
 * badge and its clear control. ANY of them means the control is offered.
 */
const COMPOSER_REGION_SELECTORS = [
  '[data-testid="fredo-companion-composer-region"]',
  '[data-testid="fredo-companion-composer-region-badge"]',
  '[data-testid="fredo-companion-composer-region-clear"]',
] as const;

/**
 * The composer's hold-to-speak (mic) affordance: the visually-hidden promise node
 * that renders only while the gesture is available.
 */
const COMPOSER_MIC_SELECTOR = '[data-testid="fredo-companion-composer-hint-sr"]';

/** The order confirmation card. */
const ORDER_CONFIRM_SELECTOR = '[data-testid="fredo-order-confirmation"]';

/** The avatar's bounding rect, in the surface's logical px. */
export interface OverlayAvatarRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The RENDERED facts the overlay reports for the Tester (Spec #3383 follow-up).
 *
 * The MCP bridge cannot reach a runtime-created webview, so the surface reports
 * what it actually rendered; the host logs it on the `surface reported` line and
 * the Tester reads it from `telemetry_logs`. These values are OBSERVABILITY ONLY:
 * the show gate ignores every one of them.
 */
export interface OverlayRenderedFacts {
  /** `getComputedStyle(document.body).backgroundColor` — must be transparent. */
  bodyBackground: string;
  /** The `--body-bg` token on `documentElement` — must stay non-empty. */
  bodyBgToken: string;
  /** The avatar's bounding rect, or `null` when it is not mounted. */
  avatarRect: OverlayAvatarRect | null;
  /** Does the composer render the region / screen-scope control? */
  regionControl: boolean;
  /** Does the composer render the hold-to-speak (mic) affordance? */
  micControl: boolean;
  /** Is an order confirmation rendered? */
  orderConfirm: boolean;
  /** The reply surface's text length (`0` when nothing is on it). */
  replyTextLength: number;
}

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
 * Read the RENDERED facts the Tester cannot inject for (Spec #3383 follow-up).
 *
 * Every value is read from the LIVE document at report time: the body's computed
 * background, the `--body-bg` token, the mounted avatar's rect, whether the
 * composer offers the region/mic affordances, whether an order confirmation is
 * up, and the reply surface's text length. Pure DOM reads — nothing is mutated.
 */
export function readOverlayRenderedFacts(): OverlayRenderedFacts {
  const present = (selector: string): boolean => document.querySelector(selector) !== null;
  const avatar = document.querySelector<HTMLElement>(COMPANION_AVATAR_SELECTOR);
  const avatarBox = avatar?.getBoundingClientRect();
  const surface = document.querySelector<HTMLElement>(
    `[data-testid="${COMPANION_SURFACE_TESTID}"]`,
  );
  return {
    bodyBackground: getComputedStyle(document.body).backgroundColor,
    bodyBgToken: getComputedStyle(document.documentElement)
      .getPropertyValue('--body-bg')
      .trim(),
    avatarRect: avatarBox
      ? {
          x: avatarBox.x,
          y: avatarBox.y,
          width: avatarBox.width,
          height: avatarBox.height,
        }
      : null,
    regionControl: COMPOSER_REGION_SELECTORS.some((selector) => present(selector)),
    micControl: present(COMPOSER_MIC_SELECTOR),
    orderConfirm: present(ORDER_CONFIRM_SELECTOR),
    replyTextLength: (surface?.textContent ?? '').trim().length,
  };
}

/**
 * Report the overlay surface to the host.
 *
 * Returns the invoke promise (it never rejects — a refusal is LOGGED, never an
 * unhandled rejection, G-584), or `null` when this window is not the overlay or
 * carries no valid generation. Nothing here shows, hides or sizes the window: the
 * host owns visibility. `rendered` rides the same payload for the Tester's
 * readings; the host's show gate ignores it.
 */
export function reportOverlaySurface(present: boolean): Promise<void> | null {
  if (!isCompanionOverlayWindow()) return null;
  const generation = overlayGenerationFromSearch(window.location.search);
  if (generation === null) return null;
  const { width, height } = readOverlaySurfaceBox();
  const rendered = readOverlayRenderedFacts();
  return adapterBridge
    .invoke(COMPANION_OVERLAY_READY_COMMAND, {
      generation,
      width,
      height,
      present,
      rendered,
    })
    .then(() => undefined)
    .catch((error: unknown) => {
      console.warn('[companion-overlay] surface report failed', error);
    });
}

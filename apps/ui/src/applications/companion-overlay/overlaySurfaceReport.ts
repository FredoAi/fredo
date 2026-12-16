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
 *   - `width`/`height` are the window's CLIENT AREA — the webview viewport — NOT
 *     a content-box measurement of a rendered node. The window is
 *     `decorationless`, so it has no frame and outer = client area; the painted
 *     content union (the avatar + the open composer/reply card) + the 8 px gutter
 *     IS that area. The host passes it to `inner_size` (and applies the ONE
 *     clamp). The parts contribute their REQUESTED sizes, never their rendered
 *     rects (the placement clamps a rect to the current viewport, so a rect would
 *     echo the window — F-3's defect);
 *   - `composerOpen` is the host's focus edge (ST-3R-9): a user click opens the
 *     composer, and only the closed→open transition of an already-painted
 *     surface may request OS focus;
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
import { AVATAR_SM } from '../../shared/components/fredo-avatar/fredoAvatarSizes';
import { COMPANION_COMPOSER_TESTID } from '../../shared/components/companion/CompanionComposer';
import {
  GAME_BUBBLE_TESTID,
  REPLY_SURFACE_TESTID,
} from '../../shared/components/companion/SpeechBubble';
import {
  overlayAvatarSeat,
  overlayContentBox,
} from '../../shared/components/companion/replySurfaceLayout';

/** The mounted companion surface's test id — the node whose box is the painted box. */
const COMPANION_SURFACE_TESTID = 'fredo-companion-surface';

/** The away avatar's class (the shipped marker every window renders it with). */
const COMPANION_AVATAR_SELECTOR = '.fredo-companion-avatar';

/** The composer card's REQUESTED-size stamp (Spec #3383 ST-3R-7). */
const COMPOSER_BOX_ATTR = 'data-composer-box';

/** The reply/game card's INTRINSIC-size stamp (Spec #3383 ST-3R-7). */
const REPLY_BOX_ATTR = 'data-reply-box';

/** The reply card and the game card — the two reply-part test ids. */
const REPLY_PART_SELECTOR = `[data-testid="${REPLY_SURFACE_TESTID}"], [data-testid="${GAME_BUBBLE_TESTID}"]`;

/** The composer card's test id (the composer part + the `composerOpen` fact). */
const COMPOSER_PART_SELECTOR = `[data-testid="${COMPANION_COMPOSER_TESTID}"]`;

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
  /**
   * The FOCUSED element's stable name — its `data-testid`, else its `role`, else
   * its tag — or `null` when nothing is focused (`body`/`html`/none).
   *
   * Spec #3383 observability follow-up: the round-7 tester proved the overlay
   * takes OS focus and the composer-focus edge fires, but injected keystrokes did
   * not reach the textarea. This reading answers the instrument's next question —
   * is the textarea the focused ELEMENT, or did focus land elsewhere?
   */
  activeElement: string | null;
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

/** Read a part's `WIDTHxHEIGHT` requested-size stamp; `null` when absent/malformed. */
function readRequestedSize(
  element: Element | null,
  attribute: string,
): { width: number; height: number } | null {
  const raw = element?.getAttribute(attribute);
  if (!raw) return null;
  const match = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(raw.trim());
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

/**
 * The overlay window's CLIENT-AREA box + the avatar's seat inside it.
 *
 * # The box model, stated once
 *
 * The overlay window is `decorationless`, so it has NO frame: its OUTER
 * rectangle and its CLIENT AREA (the webview viewport) are the same rectangle.
 * The box is the STACKED column — response above, avatar, composer below —
 * computed by `overlayContentBox` from the parts' INTRINSIC sizes plus the
 * 8 px gutter; the avatar's seat is the reply-aware `overlayAvatarSeat` cell.
 * Both are computed from ONE read of the parts so the reported box and seat can
 * never disagree.
 *
 * It is NOT a content-box measurement of a rendered node: a part's rendered rect
 * is clamped to the CURRENT viewport by the placement maths, so at a small window
 * it would echo the window (the defect F-3 records). The parts stamp their
 * REQUESTED sizes (`data-composer-box`, `data-reply-box`), and the avatar
 * contributes its measured footprint (or the declared `AVATAR_SM` box).
 *
 * Fallback: when NO part is measurable (the jsdom fixture / before the surface
 * mounts) the window's own client box is reported with the floor seat
 * `(REPLY_MARGIN, REPLY_MARGIN)`.
 */
export interface OverlaySurfaceBox {
  readonly width: number;
  readonly height: number;
  /** CSS px inside the reported box — the avatar's seat (required wire fields). */
  readonly avatarSeatX: number;
  readonly avatarSeatY: number;
}

export function readOverlaySurfaceBox(): OverlaySurfaceBox {
  const avatarElement =
    typeof document === 'undefined'
      ? null
      : document.querySelector<HTMLElement>(COMPANION_AVATAR_SELECTOR);
  const avatarRect = avatarElement?.getBoundingClientRect();
  const avatar =
    avatarRect && avatarRect.width > 0 && avatarRect.height > 0
      ? { width: avatarRect.width, height: avatarRect.height }
      : { width: AVATAR_SM.width, height: AVATAR_SM.height };
  const composer = readRequestedSize(
    typeof document === 'undefined' ? null : document.querySelector(COMPOSER_PART_SELECTOR),
    COMPOSER_BOX_ATTR,
  );
  const reply = readRequestedSize(
    typeof document === 'undefined' ? null : document.querySelector(REPLY_PART_SELECTOR),
    REPLY_BOX_ATTR,
  );
  const measurable =
    (avatarRect !== undefined && avatarRect.width > 0 && avatarRect.height > 0) ||
    composer !== null ||
    reply !== null;
  if (!measurable) {
    const floorSeat = overlayAvatarSeat({ reply: null });
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      avatarSeatX: floorSeat.x,
      avatarSeatY: floorSeat.y,
    };
  }
  const box = overlayContentBox({ avatar, composer, reply });
  const seat = overlayAvatarSeat({ reply });
  return {
    width: box.width,
    height: box.height,
    avatarSeatX: seat.x,
    avatarSeatY: seat.y,
  };
}

/**
 * Is the composer card mounted? (Spec #3383 ST-3R-9 — the host's focus edge.)
 *
 * The composer mounts only on a user click; the report carries this so the host
 * can request focus on the OPEN edge and never on the show path.
 */
export function readOverlayComposerOpen(): boolean {
  if (typeof document === 'undefined') return false;
  return document.querySelector(COMPOSER_PART_SELECTOR) !== null;
}

/**
 * The focused ELEMENT's stable name (Spec #3383 observability follow-up).
 *
 * A `data-testid` is the stable name; failing that the element's `role`, then its
 * tag name. `body` / `documentElement` / no element read as `null` — "nothing is
 * focused" is one meaning, never a tag that names a container.
 */
function readActiveElement(): string | null {
  const active = typeof document === 'undefined' ? null : document.activeElement;
  if (!active || active === document.body || active === document.documentElement) return null;
  const testId = active.getAttribute('data-testid');
  if (testId) return testId;
  const role = active.getAttribute('role');
  if (role) return role;
  return active.tagName.toLowerCase();
}

/**
 * Read the RENDERED facts the Tester cannot inject for (Spec #3383 follow-up).
 *
 * Every value is read from the LIVE document at report time: the body's computed
 * background, the `--body-bg` token, the mounted avatar's rect, whether the
 * composer offers the region/mic affordances, whether an order confirmation is
 * up, the reply surface's text length, and which element holds DOM focus. Pure
 * DOM reads — nothing is mutated.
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
    activeElement: readActiveElement(),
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
 *
 * `width`/`height` are the window's CLIENT AREA (the webview viewport): for a
 * decorationless window there is no frame, so outer = client area, and the
 * stacked painted content + the 8 px gutter IS that area (see
 * `readOverlaySurfaceBox`). The host sizes `inner_size` from it.
 *
 * `avatarSeatX`/`avatarSeatY` are REQUIRED (always sent, never optional): the
 * avatar's seat inside the reported box, computed from the same parts read as
 * the box. The host derives the window origin from the REPORTED seat so the
 * avatar's screen point stays fixed as the box grows around it.
 *
 * `composerOpen` is the host's focus edge (ST-3R-9): the composer mounts only on
 * a user click, so the host focuses the overlay on the closed→open transition of
 * an already-painted surface — never on the show path.
 */
export function reportOverlaySurface(present: boolean): Promise<void> | null {
  if (!isCompanionOverlayWindow()) return null;
  const generation = overlayGenerationFromSearch(window.location.search);
  if (generation === null) return null;
  const { width, height, avatarSeatX, avatarSeatY } = readOverlaySurfaceBox();
  const rendered = readOverlayRenderedFacts();
  const composerOpen = readOverlayComposerOpen();
  return adapterBridge
    .invoke(COMPANION_OVERLAY_READY_COMMAND, {
      generation,
      width,
      height,
      present,
      composerOpen,
      rendered,
      avatarSeatX,
      avatarSeatY,
    })
    .then(() => undefined)
    .catch((error: unknown) => {
      console.warn('[companion-overlay] surface report failed', error);
    });
}

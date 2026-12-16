/**
 * #2883 ST-3 — pure reply-surface layout (R-2.1, R-2.2, R-2.3, R-3.1).
 *
 * ONE pure module owns every tier / placement / clamp / size decision for the
 * companion's SEAT reply surface, so the growth policy is unit-pinned without a
 * DOM and `SpeechBubble` stays a thin renderer (ST-4 consumes this — see the
 * plan's `### API Contracts & Data Models`).
 *
 * Invariants (binding):
 * - No React, no DOM, no theme import. `document` / `window` are never read:
 *   the four viewport-px bounds are MEASURED by the launcher (ST-2, rAF-coalesced)
 *   and passed IN.
 * - The base tier is byte-identical to today's fixed card: 240 × 120, anchored
 *   `bottom: calc(100% + 10px)` and centred on the seat slot
 *   (`SpeechBubble.tsx:26-33`, `:137-153`). Short content keeps that geometry.
 * - The grown tier is `min(560, available)` wide ×
 *   `clamp(120, contentHeight, available)` tall, where `available` comes from the
 *   launcher-measured band — never the window alone.
 * - Seat placement candidates are `above > right > left` ONLY (`ReplyPlacement`
 *   has no `below` member). A seat `below` would occupy the command bar's own
 *   band and could never satisfy R-2.3; `below` stays exclusive to the fixed
 *   away-overlay path (`SpeechBubble.tsx:41-58`), which this module never touches.
 * - The grown width is capped by the launcher column's clip box (`boundsLeft` /
 *   `boundsRight`): the column is `overflowY:auto`, which per CSS clips both axes
 *   (`LauncherShell.tsx:1465-1470`), so a wider card would be clipped at the
 *   right edge (and could not be brought into view).
 * - The shipped `chooseSide` ranking/clamp for the FIXED (away overlay) path and
 *   the 208 × 268 game card are untouched by this module.
 *
 * Precondition on the inputs (holds by construction): the measured anchor is the
 * seat slot, a child of the launcher column the band is measured from, so the
 * anchor is inside the band (`boundsLeft <= anchor.left`,
 * `anchor.right <= boundsRight`) and below `safeTop`. Under that precondition
 * every grown result is contained in the band, hence in the window.
 *
 * #2886 — the avatar-clearance contract (the SEAT and the away OVERLAY).
 * #2883 sized and clamped the surface against the window/band only, so a grown
 * reply was drawn ON Fredo. `computeReplyGeometry` above stays the byte-compatible
 * ANCHOR-RELATIVE path for callers that supply no measured avatar footprint (it is
 * what the #2883 unit suite pins). The production path is
 * `computeReplyPlacement`: it takes the MEASURED avatar footprint
 * (`.fredo-companion-avatar` — the declared seat box) + the placement region as
 * first-class inputs and returns a VIEWPORT-px border box that
 *
 *   - never intersects the footprint (E1),
 *   - keeps the bound `REPLY_AVATAR_CLEARANCE` (14 px = tail 10 + 4) on the
 *     placement axis at every LIVE sample, with the FACING edge pinned at
 *     `footprint ± AVATAR_CLEARANCE[seat].placementOffset` — the bound PLUS that
 *     seat's motion reserve — so the avatar's own whole-element CSS motion can
 *     never eat into the bound and growth stays one-directional with a constant
 *     strip at every size (E2/E3),
 *   - ranks `above > right > left` at the seat (`below` stays exclusive to the
 *     away overlay), rejecting any candidate that intersects the footprint, breaks
 *     the bound clearance, leaves the region or the viewport (E4/E6),
 *   - degrades to the reduced extent + `scrollable` — order height → width →
 *     NEVER the separation — when no candidate is viable (E5).
 *
 * #3284 — the offset is PER SEAT (`AVATAR_CLEARANCE`): the Home seat's 160 px box
 * has a 7.8 px crown lift, so its placement offset is 24; the away overlay's 80 × 80
 * box keeps the shipped 22. The BOUND is box-independent (14) and does not move.
 *
 * Round-2 supersede: round 1 justified the bound against a "≤ ~5 px per side"
 * motion envelope. That was under-counted. The shipped `happy` keyframe
 * (`translateY(-3px) scale(1.03)`, origin `50% 100%`) lifts the CROWN by
 * 3 px translate + `100 × 0.03` = 3 px of top-edge scale lift = 6.0 px, and the
 * side sweeps (`joking` ±2.5°, `playful` ±3°) reach 4.4 px of corner sweep. The
 * bound is unchanged (it is the tester's `S`); the RESERVE absorbs the envelope —
 * see `AVATAR_MOTION_RESERVE_PX` and `AVATAR_CLEARANCE`.
 *
 * The size formula is NOT duplicated: the grown size still comes from
 * `grownHeight` / `REPLY_MAX_W` / `REPLY_MIN_H`; only the anchor arithmetic
 * differs (the footprint replaces the empty bubble wrapper).
 */

import {
  AVATAR_HOME_SEAT,
  type FredoAvatarSeat,
} from '../fredo-avatar/fredoAvatarSizes';

/** The bar's own `maxWidth` — the reply reads as "the bar's answer". */
export const REPLY_MAX_W = 560;
/** Today's height: a grown reply is never rendered shorter than the base tier. */
export const REPLY_MIN_H = 120;
/** Tail length: the gap between the card and the seat it points at. */
export const REPLY_TAIL = 10;
/** Shared gap constant (the fixed away-overlay ranking uses it; the seat maths here is TAIL-based). */
export const REPLY_GAP = 10;
/** Safety margin kept between the card and the band's edges / the command bar's box. */
export const REPLY_MARGIN = 8;
/** Today's fixed text card width. */
export const REPLY_BASE_W = 240;
/** Today's fixed text card height. */
export const REPLY_BASE_H = 120;
/** Today's card padding (`SpeechBubble.tsx:28`). */
export const REPLY_PAD = 14;

/** Inner content height of the base card (240 × 120 minus 2 × 14 px padding). */
const REPLY_BASE_CONTENT_H = REPLY_BASE_H - REPLY_PAD * 2;

export type ReplyTier = 'base' | 'grown';

/**
 * Seat placements — ranked `above > right > left`.
 * `below` is deliberately NOT a member (see the module header).
 */
export type ReplyPlacement = 'above' | 'right' | 'left';

/** The seat slot's viewport-px rect (measured by the launcher). */
export interface ReplyAnchor {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/**
 * The launcher-measured band the reply must live inside (viewport px).
 * `barrierTop` is the command-bar box top: the reply's bottom edge stays
 * `<= barrierTop - REPLY_MARGIN`, so it can never collide with the bar (R-2.3).
 */
export interface ReplySurfaceBounds {
  /** Notch bottom + `REPLY_MARGIN`. */
  safeTop: number;
  /** Command-bar box top. */
  barrierTop: number;
  /** Launcher column padding-box left + `REPLY_MARGIN` (the column clips its descendants). */
  boundsLeft: number;
  /** Launcher column padding-box right − `REPLY_MARGIN`. */
  boundsRight: number;
}

export interface ReplyGeometryInput {
  anchor: ReplyAnchor;
  /**
   * The measured band. `undefined` (or a degenerate/empty band) means "no
   * measurement" ⇒ today's behaviour exactly (base tier, no growth) — unit tests
   * and the away overlay are unaffected.
   */
  bounds?: ReplySurfaceBounds;
  /** Wrapped height of the reply at the candidate width. */
  contentHeightPx: number;
}

export interface ReplyGeometry {
  tier: ReplyTier;
  placement: ReplyPlacement;
  /** px, viewport-measured inputs. */
  width: number;
  height: number;
  /** Anchor-relative (the card is `position:absolute` inside the seat slot). */
  left: number;
  bottom: number;
  /** True when the content exceeds the height cap (the scroller takes over — R-3.1). */
  scrollable: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function normalizeContentHeight(contentHeightPx: number): number {
  return Number.isFinite(contentHeightPx) ? Math.max(0, contentHeightPx) : 0;
}

/** A band that can carry a surface at all: finite, non-empty, positive height. */
function isUsableBounds(
  bounds: ReplySurfaceBounds | undefined,
): bounds is ReplySurfaceBounds {
  if (!bounds) return false;
  const { safeTop, barrierTop, boundsLeft, boundsRight } = bounds;
  if (
    !Number.isFinite(safeTop) ||
    !Number.isFinite(barrierTop) ||
    !Number.isFinite(boundsLeft) ||
    !Number.isFinite(boundsRight)
  ) {
    return false;
  }
  return boundsRight - boundsLeft > 0 && barrierTop - safeTop > 0;
}

/**
 * `base` iff the reply fits the base card's content box (`REPLY_BASE_H - 2 * REPLY_PAD`
 * = 92 px) — so short content keeps byte-identical geometry. Unknown (non-finite)
 * content is treated as short: never grow on a measurement we do not have.
 */
export function chooseReplyTier(contentHeightPx: number): ReplyTier {
  return normalizeContentHeight(contentHeightPx) <= REPLY_BASE_CONTENT_H ? 'base' : 'grown';
}

/**
 * Ranked seat placement: `above`, then `right`, then `left`.
 *
 * `above` is chosen whenever the space between the seat and the safe top can
 * hold the minimum surface; otherwise a side placement wins when the band's
 * vertical extent (`barrierTop - REPLY_MARGIN - safeTop`) can, preferring the
 * side that actually has horizontal room. The fallback is always `above` (never
 * `below`), and `computeReplyGeometry` degrades a non-viable result to the base
 * tier.
 */
export function chooseReplyPlacement(
  anchor: ReplyAnchor,
  bounds: ReplySurfaceBounds,
): ReplyPlacement {
  const aboveAvailable = anchor.top - REPLY_TAIL - bounds.safeTop;
  if (aboveAvailable >= REPLY_MIN_H) return 'above';

  const sideAvailable = bounds.barrierTop - REPLY_MARGIN - bounds.safeTop;
  if (sideAvailable >= REPLY_MIN_H) {
    if (bounds.boundsRight - (anchor.right + REPLY_TAIL) > 0) return 'right';
    if (anchor.left - REPLY_TAIL - bounds.boundsLeft > 0) return 'left';
  }
  return 'above';
}

/** Today's card, unchanged: 240 × 120, centred on the seat, `bottom: calc(100% + TAIL)`. */
function baseGeometry(anchor: ReplyAnchor): ReplyGeometry {
  return {
    tier: 'base',
    placement: 'above',
    width: REPLY_BASE_W,
    height: REPLY_BASE_H,
    left: anchor.width / 2 - REPLY_BASE_W / 2,
    bottom: anchor.height + REPLY_TAIL,
    scrollable: false,
  };
}

function grownWidth(
  anchor: ReplyAnchor,
  bounds: ReplySurfaceBounds,
  placement: ReplyPlacement,
): number {
  if (placement === 'above') {
    return Math.max(0, Math.min(REPLY_MAX_W, bounds.boundsRight - bounds.boundsLeft));
  }
  if (placement === 'right') {
    return Math.max(0, Math.min(REPLY_MAX_W, bounds.boundsRight - (anchor.right + REPLY_TAIL)));
  }
  return Math.max(0, Math.min(REPLY_MAX_W, anchor.left - REPLY_TAIL - bounds.boundsLeft));
}

/** `clamp(REPLY_MIN_H, content, available)` with the lower bound relaxed to the available extent. */
function grownHeight(contentHeightPx: number, available: number): number {
  const content = normalizeContentHeight(contentHeightPx);
  if (available >= REPLY_MIN_H) return Math.min(Math.max(REPLY_MIN_H, content), available);
  return Math.max(0, available);
}

function grownLeft(
  anchor: ReplyAnchor,
  bounds: ReplySurfaceBounds,
  placement: ReplyPlacement,
  width: number,
): number {
  if (placement === 'above') {
    // Centred on the seat, clamped inside the measured band so nothing is clipped.
    const centred = anchor.width / 2 - width / 2;
    return clamp(
      centred,
      bounds.boundsLeft - anchor.left,
      bounds.boundsRight - width - anchor.left,
    );
  }
  if (placement === 'right') return anchor.right + REPLY_TAIL - anchor.left;
  return -(REPLY_TAIL + width);
}

function grownGeometry(
  anchor: ReplyAnchor,
  bounds: ReplySurfaceBounds,
  contentHeightPx: number,
  placement: ReplyPlacement,
): ReplyGeometry {
  const width = grownWidth(anchor, bounds, placement);
  const bottomEdgeY =
    placement === 'above' ? anchor.top - REPLY_TAIL : bounds.barrierTop - REPLY_MARGIN;
  const height = grownHeight(contentHeightPx, bottomEdgeY - bounds.safeTop);
  return {
    tier: 'grown',
    placement,
    width,
    height,
    left: grownLeft(anchor, bounds, placement, width),
    bottom: anchor.bottom - bottomEdgeY,
    scrollable: normalizeContentHeight(contentHeightPx) > height,
  };
}

/**
 * The one pure decision: content height + the measured band → tier, placement,
 * size and anchor-relative position.
 *
 * Tier `base` (exactly today's 240 × 120 geometry) is returned when the content
 * fits the base box OR when no usable band was measured. A grown result is only
 * returned when it is a real, contained rectangle; otherwise the module degrades
 * to the base tier rather than emitting a rect outside the band.
 */
export function computeReplyGeometry(input: ReplyGeometryInput): ReplyGeometry {
  const { anchor, bounds, contentHeightPx } = input;
  if (!isUsableBounds(bounds)) return baseGeometry(anchor);
  if (chooseReplyTier(contentHeightPx) === 'base') return baseGeometry(anchor);

  const placement = chooseReplyPlacement(anchor, bounds);
  const geometry = grownGeometry(anchor, bounds, contentHeightPx, placement);
  if (geometry.width <= 0 || geometry.height <= 0) return baseGeometry(anchor);
  return geometry;
}

// ── #2886 — avatar clearance + the viewport-px placement contract ────────────

/**
 * The minimum separation between the surface's border box and the avatar
 * footprint on the placement axis. BINDING value (PO decision 4): 14 px =
 * `REPLY_TAIL` (10) + 4 px of clear air at the tail tip. It out-runs the card's
 * own spacing rhythm (`REPLY_GAP` 10 > `REPLY_MARGIN` 8).
 *
 * BOX-INDEPENDENT, so it does NOT move with the seat (spec #3284): the strip is the
 * tail's own length plus fixed clear air, not a proportion of the avatar. The value
 * is the LIVE-separation FLOOR (`acceptsReplyCandidate` rejects below it) and the
 * tester's `S`; the PLACEMENT edge is pinned further out per seat by
 * `AVATAR_CLEARANCE[seat].placementOffset` (bound + the seat's motion reserve) so
 * the floor survives the avatar's motion.
 */
export const REPLY_AVATAR_CLEARANCE = REPLY_TAIL + 4; // 14

/**
 * The OVERLAY seat's whole-element CSS-motion envelope, absorbed by that seat's
 * PLACEMENT offset (never by the bound). Derived from the shipped keyframes in
 * `companion.css` / `fredoAvatarIdle.css`, NOT asserted:
 *
 *  - VERTICAL 6.0 px — `happy` (`translateY(-3px) scale(1.03)`, origin
 *    `50% 100%`): 3 px of translate plus `100 × 0.03` = 3 px of top-edge scale
 *    lift. The live frame the round-1 tester sampled (`scale 1.0298` +
 *    `translateY(-2.98px)`) is 5.96 px — the same keyframe, and exactly the
 *    6.00 px shortfall it measured (`14.00 − 8.00`). `idle` (`translateY(-2px)`),
 *    `talk` (`scaleY(1.02)`), `teleport-in` (`scale(1.04)`) and `thinking` stay
 *    ≤ 2.0 px.
 *  - HORIZONTAL 4.4 px — the side sweeps: `joking` `rotate(±2.5°)` about
 *    `50% 100%` and `playful` `rotate(±3°)` about `50% 85%`; the corner sweep is
 *    `40·sin 3° + 85·(1−cos 3°) ≈ 4.39 px`.
 *
 * 8 = ceil(6.0) + 2 px of sub-pixel headroom, so the LIVE measured separation on
 * the placement axis never drops below the bound (`22 − 6.0 = 16.0`).
 *
 * Retained as the OVERLAY reserve (spec #3284 AC5): the away overlay's box does not
 * move, so its envelope does not move. The HOME seat's reserve is the same
 * derivation at its own 160 px box — see `AVATAR_CLEARANCE.home`.
 */
export const AVATAR_MOTION_RESERVE_PX = 8;

/**
 * The HOME seat's whole-element motion envelope (spec #3284 ST-5) — the same
 * derivation the overlay's 8 uses, re-run at the declared 160 px seat:
 *
 *  - VERTICAL — `happy` = `translateY(-3px)` + `160 × 0.03` of top-edge scale = 7.8 px.
 *  - HORIZONTAL — `playful` about `50% 85%`: `80·cos 3° + 136·sin 3° − 80 = 7.01 px`.
 *
 * The vertical term binds, so `ceil(7.8) + 2 = 10`. Written as an EXPRESSION over
 * the seat's declared height (never the literal `10`) so the reserve re-derives if
 * the box ever moves — the "re-derived, not carried" half of AC4.
 */
const AVATAR_HOME_CROWN_LIFT_PX = 3 + AVATAR_HOME_SEAT.height * 0.03; // 7.8 at 160
const AVATAR_HOME_MOTION_RESERVE_PX = Math.ceil(AVATAR_HOME_CROWN_LIFT_PX) + 2; // 10

/** One seat's clearance contract: the bound, its motion reserve and their sum. */
export interface AvatarClearance {
  /** The binding separation floor (14 px on both seats). */
  readonly clearance: number;
  /** The seat's whole-element motion envelope, absorbed by the offset. */
  readonly reserve: number;
  /** The facing-edge pin: `clearance + reserve`. */
  readonly placementOffset: number;
}

/**
 * The per-seat clearance table (spec #3284 R5/AC5). The HOME entry is re-derived
 * from the 160 px seat (`14 / 10 / 24`); the OVERLAY entry is the shipped
 * `14 / 8 / 22`, byte-identical so `allowBelow: true` and the away composer do not
 * move.
 */
export const AVATAR_CLEARANCE: Record<FredoAvatarSeat, AvatarClearance> = {
  home: {
    clearance: REPLY_AVATAR_CLEARANCE,
    reserve: AVATAR_HOME_MOTION_RESERVE_PX,
    placementOffset: REPLY_AVATAR_CLEARANCE + AVATAR_HOME_MOTION_RESERVE_PX,
  },
  overlay: {
    clearance: REPLY_AVATAR_CLEARANCE,
    reserve: AVATAR_MOTION_RESERVE_PX,
    placementOffset: REPLY_AVATAR_CLEARANCE + AVATAR_MOTION_RESERVE_PX,
  },
};

/** The ONE seat → clearance accessor (never a bare offset). */
export function avatarClearanceFor(seat: FredoAvatarSeat): AvatarClearance {
  return AVATAR_CLEARANCE[seat];
}

/**
 * The OVERLAY seat's facing-edge pin, retained as a named alias (22 px): the away
 * overlay's `below` candidate and every existing caller of the shipped constant.
 * The SEAT path reads `avatarClearanceFor('home').placementOffset` instead.
 */
export const REPLY_AVATAR_PLACEMENT_OFFSET = AVATAR_CLEARANCE.overlay.placementOffset; // 22

/**
 * The shrink+scroll FLOOR (E5): at/below these the surface keeps its size and
 * scrolls internally instead of growing over Fredo. The never-cover rule still
 * wins over the floor when the region itself is smaller (documented residual,
 * dev-only sub-900×600 viewports). 48 = one 19 px text line inside the card's
 * 2 × 14 px padding, rounded to the launcher field's own 48 px minimum.
 *
 * Spec #3284 — the WIDTH floor is RE-SOURCED, not carried: it is the Home seat's
 * declared width (`AVATAR_HOME_SEAT.width`, 160). The retired justification ("≥ 2×
 * the avatar's 80 px width") would demand 320 at the new box, and the side band at
 * the 900 × 600 minimum is 338 px — 18 px of slack, i.e. no tolerance, and both side
 * placements would silently disappear.
 */
export const REPLY_MIN_USABLE_W = AVATAR_HOME_SEAT.width;
export const REPLY_MIN_USABLE_H = 48;

/**
 * #2886 — the avatar's footprint (viewport px). Same six fields as
 * `ReplyAnchor`, but the MEANING is the avatar element's **LAYOUT box** (no CSS
 * transform) — never the wrapper that contains only the bubble, and never the
 * animated rect. The entity derives it from the offset chain at the seat /
 * `displayPos` + the declared size in the away overlay, so an idle bob, a `happy`
 * scale or a `playful` sweep can never move the placement anchor (round-1 defect:
 * `getBoundingClientRect()` of the animated wrapper WAS the anchor).
 */
export type ReplyAvatarRect = ReplyAnchor;

/** The placement region (viewport px). Same four numbers #2883's band carries. */
export interface ReplyRegion {
  /** Notch bottom + `REPLY_MARGIN` (already inset — never inset twice). */
  safeTop: number;
  /** The bar/tiles barrier top (the raw box top; `REPLY_MARGIN` is applied here). */
  barrierTop: number;
  /** Already inset by `REPLY_MARGIN`. */
  boundsLeft: number;
  /** Already inset by `REPLY_MARGIN`. */
  boundsRight: number;
}

/** Seat placements plus the away overlay's legacy `below` candidate. */
export type ReplySide = ReplyPlacement | 'below';

/** An axis-aligned border box in viewport px. */
export interface ReplyRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ReplyPlacementInput {
  /** The MEASURED avatar footprint (use `completeAvatarRect` to normalise). */
  avatar: ReplyAvatarRect;
  region: ReplyRegion;
  viewport: { width: number; height: number };
  contentHeightPx: number;
  /** The away overlay ranks `below` too; the seat never allows it. */
  allowBelow: boolean;
  /**
   * WHICH seat this surface is placed against (spec #3284 R5/R6) — REQUIRED, so a
   * caller cannot silently inherit the wrong motion reserve: the Home seat's 160 px
   * box absorbs a 7.8 px crown lift (offset 24) while the away overlay keeps the
   * shipped 22. See `avatarClearanceFor`.
   */
  seat: FredoAvatarSeat;
}

/** The ONE placement decision, in viewport px (both surfaces consume it). */
export interface ReplyPlacementResult extends ReplyRect {
  tier: ReplyTier;
  placement: ReplySide;
  /** The separation actually applied on the placement axis (>= clearance). */
  clearance: number;
  /** Content exceeds the placed height — the #2883 scroller takes over. */
  scrollable: boolean;
}

/**
 * Complete a degenerate measured rect from the declared avatar size.
 * A hidden/zero-box element reports `width`/`height` 0 (and `right`/`bottom`
 * equal to `top`/`left`) — that is the LIVE state of the wrapper that contains
 * only the bubble, and the reason the #2883 grown card collapsed. Returns `null`
 * for a missing/non-finite rect so the caller keeps its no-footprint path.
 */
export function completeAvatarRect(
  rect: ReplyAnchor | null | undefined,
  fallback: { width: number; height: number },
): ReplyAvatarRect | null {
  if (!rect) return null;
  const { top, left, right, bottom, width, height } = rect;
  if (![top, left, right, bottom, width, height].every((n) => Number.isFinite(n))) return null;
  const w = width > 0 ? width : fallback.width;
  const h = height > 0 ? height : fallback.height;
  return {
    top,
    left,
    right: width > 0 ? right : left + w,
    bottom: height > 0 ? bottom : top + h,
    width: w,
    height: h,
  };
}

/**
 * The away overlay's region when no launcher measurement reaches it (the overlay
 * is rendered outside `LauncherShell`): the published launcher `safeTop` /
 * `barrierTop` tighten the viewport-derived bounds so the fixed card also keeps
 * clear of the bar and the tiles; without a publication (terminal window) the
 * region is the viewport inset by `REPLY_MARGIN`.
 */
export function deriveAwayRegion(
  published: { region: ReplyRegion } | null | undefined,
  viewport: { width: number; height: number },
): ReplyRegion {
  const vw = Number.isFinite(viewport.width) ? viewport.width : 0;
  const vh = Number.isFinite(viewport.height) ? viewport.height : 0;
  const bottom = vh - REPLY_MARGIN;
  return {
    safeTop: published ? published.region.safeTop : REPLY_MARGIN,
    barrierTop: Math.min(published ? published.region.barrierTop : bottom, bottom),
    boundsLeft: REPLY_MARGIN,
    boundsRight: vw - REPLY_MARGIN,
  };
}

const SEAT_SIDES: ReplySide[] = ['above', 'right', 'left'];
const AWAY_SIDES: ReplySide[] = ['above', 'right', 'left', 'below'];

function rectsIntersect(a: ReplyRect, b: ReplyAnchor): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/** Signed separation on the placement axis (negative ⇒ overlapping on that axis). */
export function separationOnAxis(
  rect: ReplyRect,
  avatar: ReplyAvatarRect,
  placement: ReplySide,
): number {
  switch (placement) {
    case 'above':
      return avatar.top - rect.bottom;
    case 'below':
      return rect.top - avatar.bottom;
    case 'right':
      return rect.left - avatar.right;
    default:
      return avatar.left - rect.right;
  }
}

export interface ReplyCandidate {
  placement: ReplySide;
  rect: ReplyRect;
  clearance: number;
  /** The extent available on the facing axis (height for above/below, vertical for a side). */
  available: number;
  /** The horizontal budget at the placement (drives the width and the viability floor). */
  widthBudget: number;
  scrollable: boolean;
}

function widthBudgetFor(
  placement: ReplySide,
  avatar: ReplyAvatarRect,
  region: ReplyRegion,
  placementOffset: number,
): number {
  if (placement === 'above' || placement === 'below') return region.boundsRight - region.boundsLeft;
  if (placement === 'right') return region.boundsRight - (avatar.right + placementOffset);
  return avatar.left - placementOffset - region.boundsLeft;
}

/** The bar/tiles barrier: the lowest y any surface edge may reach. */
function barrierBottom(region: ReplyRegion, viewport: { width: number; height: number }): number {
  return Math.min(region.barrierTop - REPLY_MARGIN, viewport.height - REPLY_MARGIN);
}

function horizontalSpan(
  placement: ReplySide,
  avatar: ReplyAvatarRect,
  region: ReplyRegion,
  width: number,
  placementOffset: number,
): { left: number; right: number } {
  if (placement === 'above' || placement === 'below') {
    const centred = avatar.left + avatar.width / 2 - width / 2;
    const maxLeft = region.boundsRight - width;
    const left = maxLeft < region.boundsLeft ? region.boundsLeft : clamp(centred, region.boundsLeft, maxLeft);
    return { left, right: left + width };
  }
  if (placement === 'right') {
    const left = avatar.right + placementOffset;
    return { left, right: left + width };
  }
  const right = avatar.left - placementOffset;
  return { left: right - width, right };
}

/**
 * Build one candidate at a ranked placement. `reduced` relaxes the size to the
 * available extent (the E5 degrade: height first, then width — never the
 * clearance), while the facing edge stays pinned at `footprint ± clearance` in
 * both modes.
 */
function buildCandidate(
  placement: ReplySide,
  avatar: ReplyAvatarRect,
  region: ReplyRegion,
  viewport: { width: number; height: number },
  contentHeightPx: number,
  tier: ReplyTier,
  reduced: boolean,
  placementOffset: number,
): ReplyCandidate {
  const widthBudget = Math.max(0, widthBudgetFor(placement, avatar, region, placementOffset));
  const naturalWidth = tier === 'base' ? REPLY_BASE_W : Math.min(REPLY_MAX_W, widthBudget);
  const width = Math.max(0, Math.min(REPLY_MAX_W, reduced ? widthBudget : naturalWidth));
  const content = normalizeContentHeight(contentHeightPx);

  const barrier = barrierBottom(region, viewport);
  // #2886 round 2 — the FACING edge is pinned at the bound PLUS the SEAT's motion
  // reserve (see `AVATAR_CLEARANCE[seat].placementOffset`), so the avatar's own CSS
  // bob/scale can never eat into the bound `REPLY_AVATAR_CLEARANCE` at a live
  // sample. The acceptance rule below still tests the BOUND, not the offset.
  const facingY = avatar.top - placementOffset;
  const belowY = avatar.bottom + placementOffset;

  const { left, right } = horizontalSpan(placement, avatar, region, width, placementOffset);
  const maxHeight = placement === 'above' ? facingY - region.safeTop : placement === 'below' ? barrier - belowY : barrier - region.safeTop;

  let height: number;
  if (tier === 'base' && !reduced) {
    height = REPLY_BASE_H;
  } else {
    height = grownHeight(content, maxHeight);
    if (reduced) {
      // Floor the *size*, never the separation: keep the usable minimum when the
      // region can afford it, otherwise take what the region has.
      height = Math.min(Math.max(maxHeight, 0), Math.max(content, Math.min(REPLY_MIN_USABLE_H, Math.max(maxHeight, 0))));
    }
  }

  let top: number;
  let bottom: number;
  if (placement === 'above') {
    bottom = facingY;
    top = bottom - height;
  } else if (placement === 'below') {
    top = belowY;
    bottom = top + height;
  } else {
    bottom = barrier;
    top = bottom - height;
  }

  const rect: ReplyRect = { left, top, right, bottom, width, height };
  return {
    placement,
    rect,
    clearance: separationOnAxis(rect, avatar, placement),
    available: maxHeight,
    widthBudget,
    scrollable: content > height,
  };
}

/** The ONE acceptance rule (E4/E6) — applied to a candidate's clamped rect. */
export function acceptsReplyCandidate(
  candidate: ReplyCandidate,
  avatar: ReplyAvatarRect,
  region: ReplyRegion,
  viewport: { width: number; height: number },
  tier: ReplyTier,
): boolean {
  const minWidth = tier === 'base' ? REPLY_BASE_W : REPLY_MIN_USABLE_W;
  if (candidate.widthBudget < minWidth) return false;
  if (candidate.available < REPLY_MIN_H) return false;
  const { rect } = candidate;
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (rectsIntersect(rect, avatar)) return false;
  if (candidate.clearance < REPLY_AVATAR_CLEARANCE) return false;
  if (rect.bottom > region.barrierTop - REPLY_MARGIN) return false;
  if (rect.left < region.boundsLeft) return false;
  if (rect.right > region.boundsRight) return false;
  if (rect.top < region.safeTop) return false;
  if (rect.left < 0 || rect.top < 0) return false;
  if (rect.right > viewport.width || rect.bottom > viewport.height) return false;
  return true;
}

function toResult(candidate: ReplyCandidate, tier: ReplyTier): ReplyPlacementResult {
  return {
    tier,
    placement: candidate.placement,
    ...candidate.rect,
    clearance: candidate.clearance,
    scrollable: candidate.scrollable,
  };
}

/**
 * The one pure placement decision for #2886: avatar footprint + region (viewport
 * px) → tier, ranked side, border box, clearance and `scrollable`.
 *
 * The natural size is the #2883 formula (`min(560, budget)` ×
 * `clamp(120, content, available)`, base 240×120 while the content fits); a
 * candidate is accepted only when it satisfies `acceptsReplyCandidate`. When no
 * candidate is viable the first side with any room degrades to the reduced extent
 * and `scrollable: true` — never an avatar-intersecting rect (E5/E6).
 */
export function computeReplyPlacement(input: ReplyPlacementInput): ReplyPlacementResult {
  const { avatar, region, viewport, contentHeightPx, allowBelow, seat } = input;
  const tier = chooseReplyTier(contentHeightPx);
  const sides = allowBelow ? AWAY_SIDES : SEAT_SIDES;
  // The SEAT owns the facing offset (bound + that seat's motion reserve): 24 at the
  // 160 px Home seat, the shipped 22 at the 80 × 80 away overlay.
  const { placementOffset } = avatarClearanceFor(seat);

  for (const placement of sides) {
    const candidate = buildCandidate(placement, avatar, region, viewport, contentHeightPx, tier, false, placementOffset);
    if (acceptsReplyCandidate(candidate, avatar, region, viewport, tier)) {
      return toResult(candidate, tier);
    }
  }

  for (const placement of sides) {
    const candidate = buildCandidate(placement, avatar, region, viewport, contentHeightPx, 'grown', true, placementOffset);
    if (candidate.available <= 0 || candidate.rect.width <= 0 || candidate.rect.height <= 0) continue;
    if (rectsIntersect(candidate.rect, avatar)) continue;
    if (candidate.clearance < REPLY_AVATAR_CLEARANCE) continue;
    // E5: the degraded surface scrolls — the #2883 scroller takes the overflow.
    return { ...toResult(candidate, 'grown'), scrollable: true };
  }

  // Enclosed region (never reachable at the shipped 900×600 minimum): keep the
  // top-ranked placement, pinned to the facing edge, at whatever extent is left —
  // still never overlapping the avatar.
  const fallback = buildCandidate(sides[0], avatar, region, viewport, contentHeightPx, 'grown', true, placementOffset);
  return toResult(fallback, 'grown');
}

/* ── #3120 ST-2 — the teleport-attached instruction composer ─────────────── */

/**
 * The composer's resting/minimum width (spec #3285 AC-1/AC-5 — RE-DERIVED from
 * the retired 320). The card is now a three-row command deck (context / input /
 * order); the 400 px width lets the target chip and the input stop competing for
 * one row. The pinned geometry suites move WITH this value (AC-5).
 */
export const COMPOSER_W = 400;
/**
 * The composer's RESTING/MINIMUM height (spec #3285 AC-1/AC-5 — RE-DERIVED from
 * the retired 40). UIUX-D3: the textarea auto-grows to `COMPOSER_MAX_H` and then
 * scrolls; a placement is always computed at the composer's CURRENT (measured)
 * height so growth never drives it onto Fredo.
 */
export const COMPOSER_H = 64;
/**
 * Auto-grow cap (spec #3285 AC-1/AC-5 — RE-DERIVED from the retired 96): beyond
 * this the textarea scrolls (UIUX-D3). A card whose textarea stopped growing at
 * the old 96 would never reach the roomier input the redesign promises.
 */
export const COMPOSER_MAX_H = 160;
/**
 * Spec #3243 ST-8 — the order ticker's single-line row height.
 *
 * The ticker is ONE line inside the composer card (a `lineClamp={1}` row with a
 * `title` for the hover fallback — the same treatment the target chip uses), so
 * the card's MAXIMUM height grows by exactly this much while the row is present.
 *
 * It is a NAMED constant with exactly one consumer (`composerMaxHeight` below)
 * because a clearance or collision assertion written against `COMPOSER_MAX_H`
 * alone would be wrong by this row's full height the moment a ticker exists —
 * and the ceiling it replaces is exactly where the pre-ticker card was bounded,
 * so the stale number reads plausible (G-253: derive, never assume a nominal sum).
 */
export const ORDER_TICKER_ROW_H = 24;

/**
 * The composer card's maximum height, DERIVED from its parts.
 *
 * `COMPOSER_MAX_H` bounds the textarea's auto-grow; the order ticker adds one
 * bounded row above it. Every clearance/collision assertion must read this
 * function rather than either flat constant, so a future row is added in one
 * place and cannot leave a stale nominal behind.
 */
export function composerMaxHeight(options?: { readonly withOrderTicker?: boolean }): number {
  return COMPOSER_MAX_H + (options?.withOrderTicker === true ? ORDER_TICKER_ROW_H : 0);
}
/** The base gap constant; the FACING separation always respects the bound. */
export const COMPOSER_GAP = 8;

/**
 * The composer's facing offset — the distance between the avatar footprint and
 * the composer card on the facing axis. The bound clearance wins over the smaller
 * base gap (`max(8, 14) = 14`), exported as the ONE source for the placement and
 * the stacked overlay box.
 */
export const COMPOSER_FACING_OFFSET = Math.max(COMPOSER_GAP, REPLY_AVATAR_CLEARANCE); // 14

/**
 * Placement input. The region is the SAME four-number contract the reply
 * surface uses (viewport px, already inset by `REPLY_MARGIN`), so the composer
 * and the bubble can never disagree about the safe band.
 */
export interface ComposerPlacementInput {
  readonly avatar: ReplyAvatarRect;
  readonly region: ReplyRegion;
  readonly viewport: { readonly width: number; readonly height: number };
  /** The composer's current size (height grows with the textarea). */
  readonly size: { readonly width: number; readonly height: number };
  /** The visible SpeechBubble rect — a candidate must never intersect it. */
  readonly avoid?: ReplyRect | null;
}

export interface ComposerPlacement extends ReplyRect {
  /** `below` > `above` > `right` > `left` — the composer prefers below the avatar. */
  readonly placement: ReplySide;
  /** The facing separation actually applied (≥ `REPLY_AVATAR_CLEARANCE`). */
  readonly clearance: number;
  /** True when the composer had to shrink below the requested size. */
  readonly scrollable: boolean;
}

/**
 * The composer's ranked placements — `below` first (the stacked teleported column:
 * response above, avatar, composer below). Every side still obeys the never-cover,
 * clearance, region and `avoid` acceptance rules.
 */
const COMPOSER_SIDES: readonly ReplySide[] = ['below', 'above', 'right', 'left'];

function composerBarrier(
  region: ReplyRegion,
  viewport: { readonly width: number; readonly height: number },
): number {
  return Math.min(region.barrierTop - REPLY_MARGIN, viewport.height - REPLY_MARGIN);
}

function buildComposerCandidate(
  placement: ReplySide,
  avatar: ReplyAvatarRect,
  region: ReplyRegion,
  viewport: { readonly width: number; readonly height: number },
  size: { readonly width: number; readonly height: number },
): ComposerPlacement {
  const facing = COMPOSER_FACING_OFFSET;
  const barrier = composerBarrier(region, viewport);
  const regionWidth = Math.max(0, region.boundsRight - region.boundsLeft);

  let widthBudget: number;
  if (placement === 'above' || placement === 'below') widthBudget = regionWidth;
  else if (placement === 'right') widthBudget = region.boundsRight - (avatar.right + facing);
  else widthBudget = avatar.left - facing - region.boundsLeft;

  const heightBudget =
    placement === 'above'
      ? avatar.top - facing - region.safeTop
      : placement === 'below'
        ? barrier - (avatar.bottom + facing)
        : barrier - region.safeTop;

  const width = Math.max(0, Math.min(size.width, widthBudget));
  const height = Math.max(0, Math.min(size.height, heightBudget));

  let left: number;
  if (placement === 'above' || placement === 'below') {
    const centred = avatar.left + avatar.width / 2 - width / 2;
    left = clamp(centred, region.boundsLeft, Math.max(region.boundsLeft, region.boundsRight - width));
  } else if (placement === 'right') {
    left = avatar.right + facing;
  } else {
    left = avatar.left - facing - width;
  }

  let top: number;
  if (placement === 'above') {
    top = avatar.top - facing - height;
  } else if (placement === 'below') {
    top = avatar.bottom + facing;
  } else {
    const centred = avatar.top + avatar.height / 2 - height / 2;
    top = clamp(centred, region.safeTop, Math.max(region.safeTop, barrier - height));
  }

  const rect: ReplyRect = { left, top, right: left + width, bottom: top + height, width, height };
  return {
    ...rect,
    placement,
    clearance: separationOnAxis(rect, avatar, placement),
    scrollable: size.width > width || size.height > height,
  };
}

function acceptsComposerCandidate(
  candidate: ComposerPlacement,
  avatar: ReplyAvatarRect,
  region: ReplyRegion,
  viewport: { readonly width: number; readonly height: number },
  avoid: ReplyRect | null,
): boolean {
  const rect = candidate;
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (rectsIntersect(rect, avatar)) return false;
  if (candidate.clearance < REPLY_AVATAR_CLEARANCE) return false;
  if (rect.left < region.boundsLeft - 0.001) return false;
  if (rect.right > region.boundsRight + 0.001) return false;
  if (rect.top < region.safeTop - 0.001) return false;
  if (rect.bottom > composerBarrier(region, viewport) + 0.001) return false;
  if (rect.left < 0 || rect.top < 0) return false;
  if (rect.right > viewport.width || rect.bottom > viewport.height) return false;
  if (avoid && rectsIntersect(rect, avoid)) return false;
  return true;
}

/**
 * The ONE pure composer placement decision (#3120 ST-2 / R-3.3).
 *
 * Ranked `below > above > right > left` — the teleported column places the
 * composer below the avatar (reply above, avatar, composer below). Every
 * candidate keeps the facing separation at/above `COMPOSER_FACING_OFFSET`
 * (`max(COMPOSER_GAP, REPLY_AVATAR_CLEARANCE)` = 14 px), stays inside the
 * measured region and the viewport, and rejects both the avatar footprint and
 * the visible SpeechBubble rect (`avoid`).
 *
 * Degradation (E5 analogue): when no full-size candidate is viable the module
 * retries with the extent the region can actually afford (height first, then
 * width) — it shrinks the CARD, never the separation — so the composer may
 * scroll but never covers Fredo. The final fallback is still the top-ranked
 * (`below`) candidate pinned to the facing edge with whatever extents remain; it
 * never intersects the avatar.
 */
export function computeComposerPlacement(input: ComposerPlacementInput): ComposerPlacement {
  const { avatar, region, viewport, size, avoid } = input;
  const safeAvoid = avoid ?? null;

  for (const placement of COMPOSER_SIDES) {
    const candidate = buildComposerCandidate(placement, avatar, region, viewport, size);
    // The full-size pass never shrinks the card: a side that cannot host the
    // requested height/width yields to the next ranked side (UIUX-D2), and only
    // the degrade pass below takes a reduced extent.
    if (candidate.scrollable) continue;
    if (acceptsComposerCandidate(candidate, avatar, region, viewport, safeAvoid)) return candidate;
  }

  // Degrade: the region may simply be too small for the resting card at a side.
  // Try the available extent at each ranked placement (still no avatar overlap).
  for (const placement of COMPOSER_SIDES) {
    const candidate = buildComposerCandidate(placement, avatar, region, viewport, size);
    if (candidate.width <= 0 || candidate.height <= 0) continue;
    if (rectsIntersect(candidate, avatar)) continue;
    if (candidate.clearance < REPLY_AVATAR_CLEARANCE) continue;
    if (acceptsComposerCandidate(candidate, avatar, region, viewport, safeAvoid)) {
      return { ...candidate, scrollable: true };
    }
  }

  // Enclosed region (never reachable at the shipped 900×600 minimum): keep the
  // top-ranked placement (`below`) at the extent the region can afford.
  const fallback = buildComposerCandidate(COMPOSER_SIDES[0] as ReplySide, avatar, region, viewport, size);
  return { ...fallback, scrollable: true };
}

/* ── Spec #3383 ST-3R-7/8 — the companion overlay window's CLIENT-AREA box ──── */

/**
 * A measured/declared 2-D size, in logical px.
 *
 * For a `decorationless` window the OUTER frame and the CLIENT area are the same
 * rectangle (there is no title bar or resize border), so a size here is both the
 * value the host passes to `inner_size` and the painted viewport.
 */
export interface OverlayPartSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The INTRINSIC parts the overlay's client area is the union of.
 *
 * Each part's size is its REQUESTED size — never its rendered rect: the placement
 * clamps a part to the current viewport (`computeComposerPlacement`), so at a
 * small window a rendered rect is the window again (the echo this exists to
 * avoid). `null` means "that part is not mounted".
 */
export interface OverlayContentParts {
  /** The measured avatar footprint (falls back to the declared `AVATAR_SM` box). */
  readonly avatar: OverlayPartSize;
  /** The composer card's requested box, or `null` when the composer is closed. */
  readonly composer: OverlayPartSize | null;
  /** The reply/game card's intrinsic box, or `null` when no card is up. */
  readonly reply: OverlayPartSize | null;
}

/**
 * The overlay window's CLIENT-AREA box, derived from the parts' INTRINSIC sizes —
 * the STACKED column: response above, avatar, composer below.
 *
 * The window is `decorationless`, so its client area is the whole window; the
 * painted content fills that area inside the 8 px gutter. This function is the
 * box MODEL: the host passes the result to `inner_size`, then clamps it to
 * `[96 × 96, 576 × 440]` + the target's work area — `clamp_box` stays the ONE
 * clamp, so nothing here clamps.
 *
 * Declared formula (derived from the actually rendered parts, never a nominal sum):
 *   - width  = `max(avatar.width, composer?.width ?? 0, reply?.width ?? 0) + 2 * REPLY_MARGIN`
 *   - height = `REPLY_MARGIN`
 *            + `(reply ? avatarClearanceFor('overlay').placementOffset + reply.height : 0)`   // 22 + h
 *            + `avatar.height`                                                                // 80
 *            + `(composer ? COMPOSER_FACING_OFFSET + composer.height : 0)`                    // 14 + h
 *            + `REPLY_MARGIN`
 *
 * Worked examples (avatar 80 × 80): no part 96 × 96; composer-only at resting
 * 64 416 × 174; reply-only 256 × 238; reply + composer resting 416 × 316; reply +
 * max composer (188 with ticker) 416 × 440.
 */
export function overlayContentBox(parts: OverlayContentParts): OverlayPartSize {
  const gutter = REPLY_MARGIN;
  const replyOffset = avatarClearanceFor('overlay').placementOffset;
  const { avatar, composer, reply } = parts;
  const width =
    Math.max(avatar.width, composer?.width ?? 0, reply?.width ?? 0) + gutter * 2;
  const height =
    gutter +
    (reply ? replyOffset + reply.height : 0) +
    avatar.height +
    (composer ? COMPOSER_FACING_OFFSET + composer.height : 0) +
    gutter;
  return { width, height };
}

/**
 * The avatar's seat inside the overlay's own client box — the reply-aware
 * top-left cell of the stacked column.
 *
 * `x = REPLY_MARGIN`; `y = REPLY_MARGIN + (reply ? avatarClearanceFor('overlay').placementOffset
 * + reply.height : 0)` — the avatar sits above the composer and, when a reply is
 * present, below the reply's 22 px placement offset + height. No reply ⇒ `(8, 8)`;
 * a 240 × 120 reply ⇒ `(8, 150)`.
 *
 * The surface REPORTS this seat (`avatarSeatX`/`avatarSeatY`); the host derives
 * the window origin from the REPORTED seat (`avatarScreenTopLeft − seat`) so the
 * avatar's SCREEN point stays fixed as the box grows around it.
 */
export function overlayAvatarSeat(
  parts: Pick<OverlayContentParts, 'reply'>,
): { readonly x: number; readonly y: number } {
  const replyOffset = avatarClearanceFor('overlay').placementOffset;
  return {
    x: REPLY_MARGIN,
    y: REPLY_MARGIN + (parts.reply ? replyOffset + parts.reply.height : 0),
  };
}

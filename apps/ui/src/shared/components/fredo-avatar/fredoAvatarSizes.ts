/**
 * Shared FREDO avatar display sizes — the SINGLE source for each seat's aspect
 * and box (spec #3284).
 *
 * Every box's height is ALWAYS derived from its width through a DECLARED aspect
 * (`aspectHeight`), never a separate height literal, so a box can never drift
 * from the ratio it renders at. Two seats exist and they are declared ONCE, in
 * `AVATAR_SEAT`:
 *
 *   - `home`    — the launcher seat: 1:1, 160 × 160 (`FREDO_AVATAR_ASPECT_SQUARE`).
 *   - `overlay` — the away/floating overlay: 1014:1264, 80 × 100
 *                 (`FREDO_AVATAR_ASPECT_PORTRAIT`, byte-identical to the pre-#3284
 *                 box).
 *
 * #3284 retired the single frozen aspect that made a square Home seat
 * inexpressible: the aspect is a per-seat CONTRACT now, and the union-keyed
 * `Record<FredoAvatarSeat, …>` makes a new seat impossible to declare without
 * its aspect, box and painting size (a compile error, not a silent 0.8).
 *
 * #3210 — the canonical rect table that used to publish the 1014:1264 ratio
 * (`fredoAvatarGeometry.ts`) is deleted by the 3D cut-over, so that ratio is a
 * frozen literal here (the PORTRAIT aspect is a property of the committed art,
 * not of any seat).
 */

/** The two seats the companion occupies. ONE vocabulary. */
export type FredoAvatarSeat = 'home' | 'overlay';

/** The `FredoAvatar` size union: which painting box a caller requests. */
export type FredoAvatarSize = 'sm' | 'md' | 'home';

/** A width:height ratio. */
export interface FredoAvatarAspect {
  readonly width: number;
  readonly height: number;
}

/** A rendered box, in CSS px. */
export interface FredoAvatarBox {
  readonly width: number;
  readonly height: number;
}

/**
 * The away/floating overlay ratio — the committed poster/character art's own
 * aspect (1014:1264, the frozen literal #3210 carries).
 */
export const FREDO_AVATAR_ASPECT_PORTRAIT: FredoAvatarAspect = { width: 1014, height: 1264 };

/** The Home seat ratio — 1:1 (spec #3284 AC1/AC5). */
export const FREDO_AVATAR_ASPECT_SQUARE: FredoAvatarAspect = { width: 1, height: 1 };

/** Height from width through the DECLARED aspect (never a free height literal). */
export const aspectHeight = (width: number, aspect: FredoAvatarAspect): number =>
  Math.round((width * aspect.height) / aspect.width);

/**
 * One seat's declared geometry. `height` is DERIVED from `width` + `aspect`, so a
 * seat cannot be declared with a height that contradicts its ratio.
 */
export interface FredoAvatarSeatConfig {
  readonly aspect: FredoAvatarAspect;
  readonly width: number;
  /** Derived: `aspectHeight(width, aspect)`. */
  readonly height: number;
  /** Which `FredoAvatar` size paints this seat's box. */
  readonly size: FredoAvatarSize;
}

/**
 * THE seat config surface — the ONLY place a seat's aspect and box are declared
 * (spec #3284 R7 / AC5). `Record<FredoAvatarSeat, …>` means a third seat cannot
 * compile without its entry, and changing one entry cannot change the other.
 */
export const AVATAR_SEAT: Record<FredoAvatarSeat, FredoAvatarSeatConfig> = {
  home: {
    aspect: FREDO_AVATAR_ASPECT_SQUARE,
    width: 160,
    height: aspectHeight(160, FREDO_AVATAR_ASPECT_SQUARE),
    size: 'home',
  },
  overlay: {
    aspect: FREDO_AVATAR_ASPECT_PORTRAIT,
    width: 80,
    height: aspectHeight(80, FREDO_AVATAR_ASPECT_PORTRAIT),
    size: 'sm',
  },
};

/** The AC1 measurement target (the Home seat's declared box). */
export const AVATAR_HOME_SEAT: FredoAvatarBox = {
  width: AVATAR_SEAT.home.width,
  height: AVATAR_SEAT.home.height,
};

/** The AC5 control (the away/floating overlay's declared box). */
export const AVATAR_OVERLAY: FredoAvatarBox = {
  width: AVATAR_SEAT.overlay.width,
  height: AVATAR_SEAT.overlay.height,
};

/**
 * Small — RETIRED MEANING: this is the OVERLAY box (80 × 100), not "the seat".
 * Retained as an alias of `AVATAR_OVERLAY` because the away paths (the overlay
 * entity, the away composer, the teleport clamp and the bubble defaults) must stay
 * byte-identical (AC5).
 */
export const AVATAR_SM = AVATAR_OVERLAY;

/** Medium — component-only (132 × 165, unchanged from PixelButler); no seat paints it. */
export const AVATAR_MD: FredoAvatarBox = {
  width: 132,
  height: aspectHeight(132, FREDO_AVATAR_ASPECT_PORTRAIT),
};

/**
 * Chakra-prop concern: convert a numeric pixel length to its CSS unit-string
 * form (`80` → `"80px"`).
 *
 * Chakra v3 resolves a BARE NUMBER in `width`/`height` as a theme `sizes`
 * token, NOT px — `width={80}` becomes `sizes.80` (320 px at a 16 px root).
 * Any Chakra `Box` that must render the avatar's exact footprint therefore has
 * to pass a unit STRING. This helper is that single conversion; the numeric
 * `AVATAR_SEAT` values stay untouched for the SVG-attribute / inline-style
 * consumers (`FredoAvatar.tsx`, `CompanionEntity.tsx`, `computeTeleportTarget`,
 * `SpeechBubble.tsx`).
 */
export const toCssPx = (value: number): string => `${value}px`;

/** Each seat's box as Chakra-ready CSS unit strings (never bare numbers). */
export const AVATAR_SEAT_CSS: Record<FredoAvatarSeat, { readonly width: string; readonly height: string }> = {
  home: { width: toCssPx(AVATAR_SEAT.home.width), height: toCssPx(AVATAR_SEAT.home.height) },
  overlay: {
    width: toCssPx(AVATAR_SEAT.overlay.width),
    height: toCssPx(AVATAR_SEAT.overlay.height),
  },
};

/** The overlay pair — retained alias of `AVATAR_SEAT_CSS.overlay` (80px × 100px). */
export const AVATAR_SM_CSS = AVATAR_SEAT_CSS.overlay;

/** The Home seat pair (160px × 160px) — the launcher slot + `EmptySeat`. */
export const AVATAR_HOME_SEAT_CSS = AVATAR_SEAT_CSS.home;

/** The ONE seat → CSS-pair accessor. */
export const avatarSeatCss = (
  seat: FredoAvatarSeat,
): { readonly width: string; readonly height: string } => AVATAR_SEAT_CSS[seat];

/**
 * `CompanionEntity`'s surface (`'seat' | 'overlay'`) → the seat key. ONE mapping,
 * no second vocabulary: an overlay read must never inherit the Home entry (that
 * would square the floating companion — the exact AC5 regression).
 */
export const avatarSeatForSurface = (surface: 'seat' | 'overlay'): FredoAvatarSeat =>
  surface === 'seat' ? 'home' : 'overlay';

/** Which box each `FredoAvatar` size paints. */
export const AVATAR_SIZE: Record<FredoAvatarSize, FredoAvatarBox> = {
  sm: AVATAR_OVERLAY,
  md: AVATAR_MD,
  home: AVATAR_HOME_SEAT,
};

/**
 * The DECLARED aspect each `FredoAvatar` size paints — derived from `AVATAR_SEAT`
 * for the seat sizes, so the renderer's degenerate-measurement fallback (spec
 * #3284 R8) is the declared ratio of the box it is actually painting. `md` is
 * component-only and keeps the portrait ratio.
 */
export const AVATAR_SIZE_ASPECT: Record<FredoAvatarSize, FredoAvatarAspect> = {
  sm: AVATAR_SEAT.overlay.aspect,
  md: FREDO_AVATAR_ASPECT_PORTRAIT,
  home: AVATAR_SEAT.home.aspect,
};

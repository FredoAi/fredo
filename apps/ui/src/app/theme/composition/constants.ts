/**
 * Spec #3305 ST-2 / ST-3 - the composition gate's named bounds and landing mode.
 *
 * Every threshold the seven rules apply is a NAMED constant here, never an
 * inline literal, so the bound a finding cites and the bound the rule applies
 * cannot drift apart. The bounds are the anti-slop "visual tells" bounds
 * (research/47 sec 5.1 Tier-2 rules 9-13; research/49 Gap D): a surface that
 * carries more than a handful of DISTINCT radii / shadows / gradients reads as
 * generic; a single spacing value repeated everywhere reads as unstyled; a
 * heading scale that skips a level or offers more than two sizes reads as
 * machine-assembled.
 *
 * The composition gate is a sibling of the contrast gate (#3033) but a distinct
 * DIMENSION: contrast covers colour, composition covers radii / shadows /
 * gradients / spacing / heading / spinner.
 */

/** Max distinct border-radius literals per surface (file) before `distinct-radii`. */
export const RADII_MAX = 3;

/** Max distinct box-shadow literals per surface before `distinct-shadows`. */
export const SHADOWS_MAX = 3;

/** Max distinct gradient literals per surface before `distinct-gradients`. */
export const GRADIENTS_MAX = 1;

/** Max distinct spacing-value literals per surface before `spacing-value-count`. */
export const SPACING_MAX = 6;

/** Min sites at ONE distinct spacing value that reads as an unspoken uniform scale. */
export const SPACING_UNIFORM_MIN_SITES = 4;

/** Max distinct heading sizes per surface before `heading-sizes-per-view`. */
export const HEADING_SIZES_MAX = 2;

/**
 * The gate's declared landing mode (Spec #3305, AC2). `advisory` prints every
 * finding and never fails the build; flipping a named tier to blocking is ONE
 * declared change (a later CI step), separate from this advisory landing.
 */
export const COMPOSITION_GATE_MODE = 'advisory';

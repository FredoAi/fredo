/**
 * Spec #3305 ST-3 - the composition allowlist (the ONLY permanent permit).
 *
 * A permit is for **non-UI data/art palettes and data-visualisation fills** that
 * legitimately carry literals: a chart/heatmap gradient that ENCODES data rather
 * than decorating, a canvas/WebGL node-identity hue, or a test fixture that
 * asserts scanner behaviour. This is exactly the same policy the contrast gate's
 * `ART_PALETTE_ALLOWLIST` applies to raw colours (theme/contract/allowlist.ts).
 *
 * Anti-widening (binding): an entry is **literal-pinned, not file-scoped** - a
 * hit is permitted IFF an entry has `entry.file === hit.file` (exact POSIX
 * relative path, NO glob/regex matching), `entry.ruleClass === hit.ruleClass`,
 * AND `entry.literals.includes(hit.literal)` (the `normalizeCompositionLiteral`
 * -normalised token). Listing a file therefore does NOT license a literal added
 * to that file later.
 *
 * Day-one state (Spec #3305, the advisory landing): EMPTY. Nothing on the tree
 * earns a permanent permit yet; the honest day-one finding count is the metric,
 * not a hidden waiver list. A reviewed edit adds one literal-pinned entry per
 * genuinely data-encoding literal, naming its issue in `note`.
 */

import type { CompositionAllowlistEntry } from './evaluateComposition';

/** The named composition allowlist - the ONLY permanent literal permit. */
export const COMPOSITION_ALLOWLIST: readonly CompositionAllowlistEntry[] = [];

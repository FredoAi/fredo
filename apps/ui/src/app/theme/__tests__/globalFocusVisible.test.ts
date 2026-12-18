/**
 * Spec #2946 ST-11 (R-1.3) — global visible focus + G-235 pre-validation.
 *
 * R-1.3 [continuous]: WHILE focus is anywhere inside Fredo, the focused element
 * renders a visible focus indicator that is not colour-only and clears its
 * contrast floor against the adjacent surface in both light and dark themes.
 *
 * This suite pins three things:
 *  1. `system.ts` ships ONE global `:focus-visible` treatment (2px accent
 *     outline + 2px offset, NEVER `outline: none`), plus the nav-surface
 *     variant that paints with `--accent-strong` — selector-only, no markup.
 *  2. The rule is emitted into Chakra's `base` cascade layer with no
 *     `!important`, so an existing per-component `_focusVisible` ring is
 *     PRESERVED (regression invariant), never overridden.
 *  3. The G-235 governing-tier table: for every shipped preset (the 18 curated
 *     presets + the reachable no-preset `classic` base) the suite computes the
 *     primary painted pair, the nav pair and the foreground-on-surface pair and
 *     asserts the tier (`absolute-3:1` | `no-worse-than-control`) is consistent
 *     with the theme tokens — settled BEFORE implementation, not after a FAIL.
 *
 * #3035 ST-3 re-based this suite (regression surface). ST-1 re-pointed
 * `accent.focusRing` — and the painted global `:focus-visible` ring — from the
 * raw brand fill (`--accent-primary`) to the deepened `accent.strong`
 * (`--accent-strong`), and split `border.default` onto the derived
 * `--border-strong`. The pins below now assert the NEW contract values, and the
 * G-235 table scores the DEEPENED ring (the same `accent.strong` mix the painted
 * rule resolves to). The `no-worse-than-control` machinery is retained (it still
 * governs any pair that genuinely cannot clear the absolute floor); it is simply
 * empty now that the deepened ring clears every preset.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { system } from '../system';
import { SEMANTIC_TOKENS } from '../contract';
import { colorMixValueFor } from '../../providers/ThemeProvider';
import { themes, themePresets } from '../../types/theme';
// #3033 ST-1 — the WCAG arithmetic is single-sourced into `../contrast/wcag`
// (the contrast gate's shared implementation). Imported, not re-declared; the
// assertions, floors and tiers below stay byte-identical (G-235 history).
import { type Rgb, contrast, mixSrgb, parseColor, round2 } from '../contrast/wcag';

// ── globalCss / token CSS readers (same shape the #2865 suite uses) ───────────

type Dict = Record<string, unknown>;

const globalBase = (): Dict => {
  const g = system.getGlobalCss() as Dict;
  return g['@layer base'] as Dict;
};

const tokenBase = (): Record<string, string> => {
  const tokenCss = system.getTokenCss() as Dict;
  const layer = tokenCss['@layer tokens'] as Dict | Dict[];
  const entry = Array.isArray(layer) ? layer[0] : layer;
  return entry['&:where(html, .chakra-theme)'] as Record<string, string>;
};

/** The global `:focus-visible` declaration (serialize prefixes the key with `&`). */
const globalFocusRule = (): Dict => globalBase()['&:focus-visible'] as Dict;

/** The nav-surface `:focus-visible` declaration, located by its selector. */
const navFocusRule = (): Dict => {
  const key = Object.keys(globalBase()).find((k) => k.includes('.fredo-window__header'));
  expect(key, 'nav-surface :focus-visible rule must exist').toBeTruthy();
  return globalBase()[key as string] as Dict;
};

const readSource = (relative: string): string =>
  fs.readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

/** Strip line and block comments from a source string (keeps string content). */
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

// ── WCAG contrast arithmetic (the G-235 pre-validation) ──────────────────────
// #3033 ST-1 — `Rgb`, `parseColor`, `contrast`, `mixSrgb`, `round2` (and the
// internal `luminance`) live in `../contrast/wcag`, imported above. The table
// below is byte-identical to its pre-extraction form (G-235 history).

// ── The table ────────────────────────────────────────────────────────────────

const ABSOLUTE_TIER = 'absolute-3:1';
const TOLERANCE_TIER = 'no-worse-than-control';
const ABSOLUTE_FLOOR = 3;
const TOLERANCE = 0.2;

/** The ThemeProvider `--accent-strong` derivation (T6): 55% accent + 45% text. */
const ACCENT_STRONG_ACCENT_PCT = 0.55;
const ACCENT_STRONG_TEXT_PCT = 0.45;

interface GoverningRow {
  id: string;
  /**
   * primary painted pair: the DEEPENED ring (`accent.focusRing` → `accent.strong`,
   * #3035 ST-1) vs bg.surface (--card-bg).
   */
  ringSurface: number;
  /** primary painted pair: deepened ring vs bg.canvas (--body-bg). */
  ringCanvas: number;
  /** worst-case primary pair — the value the tier is decided on. */
  primaryMin: number;
  primaryTier: string;
  /** |deepened ring − pre-change control| ratio for the primary pair (same token ⇒ 0). */
  primaryDelta: number;
  /** nav pair: ring (accent.strong) vs bg.subtle (--header-bg). */
  navStrong: number;
  navTier: string;
  navDelta: number;
  /** foreground-on-surface: focused glyph (fg.default) vs the control fill. */
  glyphSurface: number;
  glyphNav: number;
  glyphTier: string;
}

const BASE_COLORS = themes.classic.colors as unknown as Record<string, string>;

/** `preset ?? base` token resolution — exactly ThemeProvider's layering. */
const resolveToken = (presetColors: Record<string, string>, key: string): string =>
  presetColors[key] ?? BASE_COLORS[key];

/** Build the per-preset governing-tier table from the theme token data. */
function buildGoverningTierTable(): GoverningRow[] {
  const rows: Array<{ id: string; colors: Record<string, string> }> = [
    { id: 'classic (base — no preset)', colors: {} },
    ...themePresets.map((p) => ({ id: p.id, colors: p.colors as Record<string, string> })),
  ];

  return rows.map(({ id, colors }) => {
    const accent = parseColor(resolveToken(colors, 'accentPrimary'));
    const text = parseColor(resolveToken(colors, 'textPrimary'));
    const card = parseColor(resolveToken(colors, 'cardBg'));
    const body = parseColor(resolveToken(colors, 'bodyBg'));
    const header = parseColor(resolveToken(colors, 'headerBg'));
    expect(accent, `${id}: accentPrimary parseable`).toBeTruthy();
    expect(text, `${id}: textPrimary parseable`).toBeTruthy();
    expect(card, `${id}: cardBg parseable`).toBeTruthy();
    expect(body, `${id}: bodyBg parseable`).toBeTruthy();
    expect(header, `${id}: headerBg parseable`).toBeTruthy();

    // `--accent-strong` is a live color-mix over the resolved accent + text.
    const strong = mixSrgb(accent!, text!, ACCENT_STRONG_ACCENT_PCT, ACCENT_STRONG_TEXT_PCT);

    // #3035 ST-1 — the painted ring is the deepened `accent.strong`
    // (`accent.focusRing` was re-pointed from the raw brand fill), so the
    // G-235 table scores the DEEPENED ring, never the raw accent.
    const ringSurface = contrast(strong, card!);
    const ringCanvas = contrast(strong, body!);
    const primaryMin = Math.min(ringSurface, ringCanvas);
    const navStrong = contrast(strong, header!);
    const glyphSurface = contrast(text!, card!);
    const glyphNav = contrast(text!, header!);

    // The pre-change control painted the RAW brand fill (`--accent-primary`)
    // as the ring; `primaryDelta` measures how far the deepened ring moved from
    // it. A positive delta is normally an improvement; on a near-white accent
    // the deepened mix can dip marginally (still far above the floor), which the
    // governing tier accounts for.
    const primaryDelta = round2(Math.max(
      Math.abs(ringSurface - contrast(accent!, card!)),
      Math.abs(ringCanvas - contrast(accent!, body!)),
    ));
    const navDelta = round2(Math.abs(navStrong - contrast(strong, header!)));

    const primaryTier = primaryMin >= ABSOLUTE_FLOOR ? ABSOLUTE_TIER : TOLERANCE_TIER;
    const navTier = navStrong >= ABSOLUTE_FLOOR ? ABSOLUTE_TIER : TOLERANCE_TIER;
    const glyphTier =
      Math.min(glyphSurface, glyphNav) >= ABSOLUTE_FLOOR ? ABSOLUTE_TIER : TOLERANCE_TIER;

    return {
      id,
      ringSurface: round2(ringSurface),
      ringCanvas: round2(ringCanvas),
      primaryMin: round2(primaryMin),
      primaryTier,
      primaryDelta,
      navStrong: round2(navStrong),
      navTier,
      navDelta,
      glyphSurface: round2(glyphSurface),
      glyphNav: round2(glyphNav),
      glyphTier,
    };
  });
}

const TABLE = buildGoverningTierTable();

// ── Tests ────────────────────────────────────────────────────────────────────

describe('#2946 ST-11 global :focus-visible rule', () => {
  it('emits ONE global :focus-visible treatment with a tokenised 2px accent ring', () => {
    const rule = globalFocusRule();
    expect(rule, 'global :focus-visible rule').toBeTruthy();
    // #3035 ST-1 — the deepened ring (`accent.strong`) is now the painted
    // global treatment, not the raw brand fill.
    expect(rule.outline).toBe('2px solid var(--accent-strong)');
    expect(rule.outlineOffset).toBe('2px');
  });

  it('never ships an `outline: none` blanket override', () => {
    expect(globalFocusRule().outline).not.toBe('none');
    expect(JSON.stringify(globalBase())).not.toContain('outline:none');
    expect(globalFocusRule().outline).not.toBeUndefined();
  });

  it('nav-surface variant paints with the deepened --accent-strong (selector-only, no markup)', () => {
    const nav = navFocusRule();
    expect(nav.outline).toBe('2px solid var(--accent-strong)');
    expect(nav.outlineOffset).toBe('2px');
    // Both selector legs reference pre-existing DOM (chrome class + landmark role).
    const key = Object.keys(globalBase()).find((k) => k.includes('.fredo-window__header'))!;
    expect(key).toContain('[role="navigation"]');
    expect(key).toContain('nav');
  });

  it('resolves the ring tokens through the semantic-token bridge', () => {
    const base = tokenBase();
    // accent.focusRing (system.ts) and accent.strong — Chakra kebab-cases the
    // camelCase token segment (`focus-ring`). #3035 ST-1 re-pointed
    // accent.focusRing onto the deepened `--accent-strong`.
    expect(base['--chakra-colors-accent\\.focus-ring']).toBe('var(--accent-strong)');
    expect(base['--chakra-colors-accent\\.strong']).toBe('var(--accent-strong)');
    expect(globalFocusRule().outline).toContain(base['--chakra-colors-accent\\.focus-ring']);
    expect(navFocusRule().outline).toContain(base['--chakra-colors-accent\\.strong']);
  });

  it('lives in the base cascade layer with no !important, so component rings win', () => {
    // Chakra wraps globalCss in `@layer base`; unlayered component styles (all
    // the existing `_focusVisible` rings) beat it. This is the mechanism that
    // preserves the per-component rings — pinned here.
    const g = system.getGlobalCss() as Dict;
    expect(g['@layer base']).toBeTruthy();
    expect(JSON.stringify(globalBase())).not.toContain('!important');
  });

  it('keeps the `button { color: inherit }` pin and re-bases the outline chrome onto the recipe', () => {
    const base = globalBase();
    // The pre-existing globalCss `button { color: inherit }` pin is retained.
    expect(base['&button']).toEqual({ color: 'inherit' });
    // #3035 ST-1 rework — the outline/ghost chrome lives in the recipe (the
    // cascade-winning `@layer recipes` path), not in `button[data-variant=…]`
    // global rules that match nothing (Chakra v3.34.0 emits no `data-variant`).
    // Those dead selectors are GONE; the LIVE recipe carries the contract tokens.
    expect(base['&button[data-variant="outline"]']).toBeUndefined();
    expect(base['&button[data-variant="outline"]:hover']).toBeUndefined();
    const recipe = system.getRecipe('button') as {
      variants: { variant: Record<string, Record<string, unknown>> };
    };
    expect(recipe.variants.variant.outline.color).toBe('fg.default');
    expect(recipe.variants.variant.outline.borderColor).toBe('border.default');
  });

  it('source audit — zero hex/rgba and zero var()NN alpha-append in system.ts', () => {
    const source = stripComments(readSource('../system.ts'));
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/\b(?:rgba?|hsla?)\s*\(/);
    expect(source).not.toMatch(/var\(--[^)]+\)\d/);
  });
});

// ── #3471 round 2 — recipe focus-ring mapping (button + accordion) ───────────
// Chakra's built-in `button` recipe (`focusVisibleRing: "outside"`) and
// `accordion` slot recipe (`itemTrigger._focusVisible.outlineColor`) paint the
// stock `colors.colorPalette.focusRing` token (gray `#a1a1aa`) from
// `@layer recipes`, which outranks the `@layer base` global `:focus-visible`
// rule. `system.ts` maps both recipes onto the bridged `accent.focusRing` token;
// the pins below read the MERGED recipes through the system resolver (G-476),
// with a pre-fix stock control so the predicate reddens on the defect tree.

/** The bridged `accent.focusRing` token var (Chakra escapes the dotted leaf). */
const ACCENT_FOCUS_RING_VAR = 'var(--chakra-colors-accent\\.focus-ring)';
/** Chakra's stock palette ring var (`colorPalette.focusRing` → gray `#a1a1aa`). */
const STOCK_FOCUS_RING_VAR = 'var(--chakra-colors-color-palette-focus-ring)';
/**
 * #3487 ST-5 — the contract error token var the invalid Input maps onto
 * (`status.errorStrong`, Chakra kebab-cases the camelCase leaf).
 */
const STATUS_ERROR_STRONG_VAR = 'var(--chakra-colors-status\\.error-strong)';
const FOCUS_VISIBLE_SELECTOR = '&:is(:focus-visible, [data-focus-visible])';
/** The card-level ring selector RadioCard shares with the `segmentGroup` pattern. */
const CARD_FOCUS_SELECTOR = '&:has(input:focus-visible)';
/** Chakra's resolved `_invalid` condition key (the recipe's `_invalid`). */
const INVALID_SELECTOR = '&:is([data-invalid], [aria-invalid=true], [data-state=invalid])';
/** Chakra's resolved `_motionReduce` condition key. */
const MOTION_REDUCE_SELECTOR = '@media (prefers-reduced-motion: reduce)';

/** Resolve a recipe `base` through the system's own utility resolver. */
const resolvedBase = (base: Dict): Dict =>
  (system.css as unknown as (styles: Dict) => Dict)(base);

/** Resolve a composed recipe style (e.g. `base` + a variant) the same way. */
const resolvedRecipe = (...styles: Dict[]): Dict =>
  (system.css as unknown as (...styles: Dict[]) => Dict)(...styles);

/**
 * Optional per-recipe expectations for `focusRingViolations` (#3487 ST-5).
 * The defaults preserve the original `#3471` button/accordion behaviour: a
 * `:focus-visible` ring resolving `accent.focusRing`, no stock palette token.
 */
interface FocusRingExpectation {
  /**
   * Which focus-indicator mechanism the recipe must ship:
   *  - `focus-visible` (default): a `:focus-visible` / `[data-focus-visible]` ring;
   *  - `card`: the card-level `&:has(input:focus-visible)` outline (RadioCard);
   *  - `none`: no ring is expected (a slot such as the switch `thumb`).
   */
  ring?: 'focus-visible' | 'card' | 'none';
  /** Require the Input's `--focus-color` / `--error-color` contract mapping. */
  inputFocusColours?: boolean;
  /** Require the invalid-state pair (border + focus ring) on `status.errorStrong`. */
  invalidPair?: boolean;
  /** Require the `_motionReduce` `transition: none` suppression clause. */
  motionReduce?: boolean;
}

/**
 * Focus-ring predicate: the resolved focus-visible outline must paint the
 * bridged `accent.focusRing` token — directly, via `--focus-ring-color`, or via
 * the Input's `--focus-color` indirection — and the recipe must carry no stock
 * `colorPalette.focusRing` token. #3487 ST-5 extends the SAME predicate with the
 * `inputFocusColours` / `invalidPair` / `motionReduce` / `card` expectations so
 * the input, switch and radioCard recipes are pinned by one owning predicate.
 */
function focusRingViolations(
  resolved: Dict,
  expectation: FocusRingExpectation = {},
): string[] {
  const violations: string[] = [];
  if (JSON.stringify(resolved).includes(STOCK_FOCUS_RING_VAR)) {
    violations.push(`stock colorPalette.focusRing token present (${STOCK_FOCUS_RING_VAR})`);
  }

  const ring = expectation.ring ?? 'focus-visible';
  if (ring === 'card') {
    const cardFocus = resolved[CARD_FOCUS_SELECTOR] as Dict | undefined;
    if (!cardFocus) {
      violations.push(`no ${CARD_FOCUS_SELECTOR} card ring emitted`);
    } else {
      if (cardFocus.outline !== '2px solid') {
        violations.push(`card ring outline is not 2px solid: ${String(cardFocus.outline)}`);
      }
      if (cardFocus.outlineColor !== ACCENT_FOCUS_RING_VAR) {
        violations.push(
          `card ring outlineColor is not the accent ring: ${String(cardFocus.outlineColor)}`,
        );
      }
      if (cardFocus.outlineOffset !== '2px') {
        violations.push(`card ring outlineOffset is not 2px: ${String(cardFocus.outlineOffset)}`);
      }
    }
  } else if (ring === 'focus-visible') {
    const focusVisible = resolved[FOCUS_VISIBLE_SELECTOR] as Dict | undefined;
    if (!focusVisible) {
      violations.push('no :focus-visible rule emitted');
    } else {
      const ringVar = resolved['--focus-ring-color'];
      const outlineColor = focusVisible.outlineColor;
      if (outlineColor !== ACCENT_FOCUS_RING_VAR && outlineColor !== 'var(--focus-ring-color)') {
        violations.push(
          `focus-visible outlineColor is not the accent ring: ${String(outlineColor)}`,
        );
      }
      // #3487 ST-5 — the Input's outline variant sets `focusRingColor:
      // var(--focus-color)`; that indirection resolves the accent ring only
      // when the base `--focus-color` maps `accent.focusRing`.
      const resolvesAccent =
        ringVar === ACCENT_FOCUS_RING_VAR ||
        outlineColor === ACCENT_FOCUS_RING_VAR ||
        (ringVar === 'var(--focus-color)' &&
          resolved['--focus-color'] === ACCENT_FOCUS_RING_VAR);
      if (!resolvesAccent) {
        violations.push(
          `focus ring does not resolve to ${ACCENT_FOCUS_RING_VAR} (ring=${String(ringVar)}, outlineColor=${String(outlineColor)})`,
        );
      }
    }
  }

  if (expectation.inputFocusColours) {
    if (resolved['--focus-color'] !== ACCENT_FOCUS_RING_VAR) {
      violations.push(
        `input --focus-color is not ${ACCENT_FOCUS_RING_VAR}: ${String(resolved['--focus-color'])}`,
      );
    }
    if (resolved['--error-color'] !== STATUS_ERROR_STRONG_VAR) {
      violations.push(
        `input --error-color is not ${STATUS_ERROR_STRONG_VAR}: ${String(resolved['--error-color'])}`,
      );
    }
  }

  if (expectation.invalidPair) {
    const invalid = resolved[INVALID_SELECTOR] as Dict | undefined;
    if (!invalid) {
      violations.push('no invalid-state rule emitted');
    } else {
      if (invalid.borderColor !== STATUS_ERROR_STRONG_VAR) {
        violations.push(
          `invalid borderColor is not ${STATUS_ERROR_STRONG_VAR}: ${String(invalid.borderColor)}`,
        );
      }
      if (invalid['--focus-ring-color'] !== STATUS_ERROR_STRONG_VAR) {
        violations.push(
          `invalid focus ring is not ${STATUS_ERROR_STRONG_VAR}: ${String(invalid['--focus-ring-color'])}`,
        );
      }
    }
  }

  if (expectation.motionReduce) {
    const reduced = resolved[MOTION_REDUCE_SELECTOR] as Dict | undefined;
    if (!reduced || reduced.transition !== 'none') {
      violations.push(`no ${MOTION_REDUCE_SELECTOR} transition: none clause`);
    }
  }

  return violations;
}

/**
 * #3495 ST-1-F3 — the `segmentGroup` card-ring predicate. Chakra's built-in
 * `segmentGroup` recipe nests `focusRing: 'outside'` under the item's
 * `&:has(input:focus-visible)` block (`theme/recipes/segment-group.js:40-42`), so
 * the resolved ring geometry lands in a NESTED `&:is(:focus, [data-focus])` block
 * and its colour is read from the `--focus-ring-color` var declared on the card
 * block. The shipped mapping (`focusRingColor: 'accent.focusRing'`) must resolve
 * that var to the bridged `accent.focusRing` token, with no stock
 * `colorPalette.focusRing` var anywhere in the resolved item.
 */
function segmentGroupCardRingViolations(resolved: Dict): string[] {
  const violations: string[] = [];
  if (JSON.stringify(resolved).includes(STOCK_FOCUS_RING_VAR)) {
    violations.push(`stock colorPalette.focusRing token present (${STOCK_FOCUS_RING_VAR})`);
  }
  const card = resolved[CARD_FOCUS_SELECTOR] as Dict | undefined;
  if (!card) {
    violations.push(`no ${CARD_FOCUS_SELECTOR} card ring emitted`);
    return violations;
  }
  if (card['--focus-ring-color'] !== ACCENT_FOCUS_RING_VAR) {
    violations.push(
      `card --focus-ring-color is not the accent ring: ${String(card['--focus-ring-color'])}`,
    );
  }
  const geometry = card['&:is(:focus, [data-focus])'] as Dict | undefined;
  if (!geometry) {
    violations.push('no nested &:is(:focus, [data-focus]) ring geometry block emitted');
  } else if (geometry.outlineColor !== 'var(--focus-ring-color)') {
    violations.push(
      `nested ring outlineColor is not var(--focus-ring-color): ${String(geometry.outlineColor)}`,
    );
  }
  return violations;
}

describe('#3471 round 2 — Chakra recipes map their focus ring onto accent.focusRing', () => {
  it('pins the accent.focusRing token var the recipes resolve through', () => {
    const base = tokenBase();
    // The recipe emits `var(--chakra-colors-accent\.focus-ring)`; the bridge
    // defines that var as the deepened `--accent-strong` contract var.
    expect(ACCENT_FOCUS_RING_VAR).toContain('--chakra-colors-accent\\.focus-ring');
    expect(base['--chakra-colors-accent\\.focus-ring']).toBe('var(--accent-strong)');
  });

  it('resolves the merged button recipe focus ring to the accent token, not colorPalette.focusRing', () => {
    const recipe = system.getRecipe('button') as { base?: Dict };
    expect(recipe.base, 'merged button recipe base').toBeTruthy();
    const resolved = resolvedBase(recipe.base!);
    expect(resolved['--focus-ring-color']).toBe(ACCENT_FOCUS_RING_VAR);
    expect(JSON.stringify(resolved)).not.toContain(STOCK_FOCUS_RING_VAR);
    const focusVisible = resolved[FOCUS_VISIBLE_SELECTOR] as Dict;
    expect(focusVisible.outlineColor).toBe('var(--focus-ring-color)');
    expect(focusVisible.outlineWidth).toBe('var(--focus-ring-width, 2px)');
    expect(focusVisible.outlineOffset).toBe('var(--focus-ring-offset, 2px)');
    expect(focusVisible.outlineStyle).toBe('var(--focus-ring-style, solid)');
    expect(focusRingViolations(resolved)).toEqual([]);
  });

  it('maps the merged accordion slot recipe itemTrigger focus ring onto accent.focusRing', () => {
    const recipe = system.getSlotRecipe('accordion') as { base?: Record<string, Dict> };
    const trigger = recipe.base?.itemTrigger;
    expect(trigger, 'merged accordion itemTrigger base').toBeTruthy();
    expect(trigger!._focusVisible).toMatchObject({
      outline: '2px solid',
      outlineColor: 'accent.focusRing',
    });
    const resolved = resolvedBase(trigger!);
    const focusVisible = resolved[FOCUS_VISIBLE_SELECTOR] as Dict;
    expect(focusVisible.outline).toBe('2px solid');
    expect(focusVisible.outlineColor).toBe(ACCENT_FOCUS_RING_VAR);
    expect(JSON.stringify(resolved)).not.toContain(STOCK_FOCUS_RING_VAR);
    expect(focusRingViolations(resolved)).toEqual([]);
  });

  it('reddens the same predicate on the pre-fix stock recipe shapes (planted-violation control)', () => {
    // Pre-fix button: stock `focusVisibleRing: "outside"` with no base focus
    // colour resolves `--focus-ring-color` to Chakra's gray palette token.
    const stockButton = resolvedBase({ focusVisibleRing: 'outside' });
    expect(stockButton['--focus-ring-color']).toBe(STOCK_FOCUS_RING_VAR);
    expect(focusRingViolations(stockButton).length).toBeGreaterThan(0);

    // Pre-fix accordion: stock `itemTrigger._focusVisible` declares the gray
    // palette token directly.
    const stockAccordion = resolvedBase({
      _focusVisible: { outline: '2px solid', outlineColor: 'colorPalette.focusRing' },
    });
    expect(focusRingViolations(stockAccordion).length).toBeGreaterThan(0);

    // Non-vacuity: the LIVE merged bases pass the SAME predicate.
    expect(focusRingViolations(resolvedBase(system.getRecipe('button').base))).toEqual([]);
    expect(
      focusRingViolations(resolvedBase(system.getSlotRecipe('accordion').base.itemTrigger)),
    ).toEqual([]);
  });

  it('maps the merged segmentGroup slot recipe item ring onto accent.focusRing (the card block)', () => {
    const recipe = system.getSlotRecipe('segmentGroup') as { base?: Record<string, Dict> };
    const item = recipe.base?.item;
    expect(item, 'merged segmentGroup item base').toBeTruthy();

    // 1. The recipe-level mapping: the built-in `focusRing: 'outside'` geometry
    //    block (untouched) beside our ring-COLOUR token mapping (the switch arm's
    //    shape) — the mapping sits INSIDE the card block, where the built-in
    //    geometry reads it.
    expect(item![CARD_FOCUS_SELECTOR]).toMatchObject({
      focusRing: 'outside',
      focusRingColor: 'accent.focusRing',
    });

    const resolved = resolvedBase(item!);
    const card = resolved[CARD_FOCUS_SELECTOR] as Dict;

    // 2. The resolved card block maps the ring colour var onto the accent token,
    //    and no stock palette var survives anywhere in the resolved item.
    expect(card['--focus-ring-color']).toBe(ACCENT_FOCUS_RING_VAR);
    expect(JSON.stringify(resolved)).not.toContain(STOCK_FOCUS_RING_VAR);
    expect(segmentGroupCardRingViolations(resolved)).toEqual([]);

    // 3. The mechanism that makes the mapping reach the paint: the built-in
    //    geometry block reads its outline colour from `--focus-ring-color`
    //    (the 2px / 2px geometry is unchanged).
    const geometry = card['&:is(:focus, [data-focus])'] as Dict;
    expect(geometry.outlineColor).toBe('var(--focus-ring-color)');
    expect(geometry.outlineWidth).toBe('var(--focus-ring-width, 2px)');
    expect(geometry.outlineOffset).toBe('var(--focus-ring-offset, 2px)');
    expect(geometry.outlineStyle).toBe('var(--focus-ring-style, solid)');
  });

  it('reddens the segmentGroup card predicate on the pre-fix stock shape (planted-violation control)', () => {
    // The pre-fix `segmentGroup` item: the built-in `focusRing: 'outside'` with
    // NO colour mapping resolves `--focus-ring-color` to Chakra's gray palette
    // token, so the same two clauses redden.
    const stockItem = resolvedBase({ [CARD_FOCUS_SELECTOR]: { focusRing: 'outside' } });
    const stockCard = stockItem[CARD_FOCUS_SELECTOR] as Dict;
    expect(stockCard['--focus-ring-color']).toBe(STOCK_FOCUS_RING_VAR);
    expect(segmentGroupCardRingViolations(stockItem).length).toBeGreaterThan(0);

    // Non-vacuity: the LIVE merged item passes the SAME predicate.
    const live = system.getSlotRecipe('segmentGroup') as { base: Record<string, Dict> };
    expect(segmentGroupCardRingViolations(resolvedBase(live.base.item))).toEqual([]);
  });
});

// ── #3487 ST-5 — input / switch / radioCard recipe focus map ──────────────────
// Chakra's built-in recipes paint stock tokens or no ring at all (measured
// against the installed `@chakra-ui/react@3.34.0`: `theme/recipes/input.js:19-24,
// 69-70`, `theme/recipes/switch.js:82-90`, `theme/recipes/radio-card.js:16-32,
// 49-59`). `system.ts` maps the input focus colour + invalid pair, the switch
// `solid` variant control ring and the radioCard card-level ring onto the
// bridged `accent.focusRing` / `status.errorStrong` tokens, and suppresses the
// stock switch transition under `prefers-reduced-motion`. The SAME
// `focusRingViolations` predicate above carries the per-recipe expectations; the
// planted stock shapes below prove each clause reddens.

/** A loose view of the merged input recipe the system resolver returns. */
const mergedInputRecipe = (): { base: Dict; variants: { variant: Record<string, Dict> } } =>
  system.getRecipe('input') as unknown as {
    base: Dict;
    variants: { variant: Record<string, Dict> };
  };

/** A loose view of the merged switch slot recipe. */
const mergedSwitchRecipe = (): {
  base: Record<string, Dict>;
  variants: { variant: Record<string, Record<string, Dict>> };
} =>
  system.getSlotRecipe('switch') as unknown as {
    base: Record<string, Dict>;
    variants: { variant: Record<string, Record<string, Dict>> };
  };

/** A loose view of the merged radioCard slot recipe. */
const mergedRadioCardRecipe = (): { base: Record<string, Dict> } =>
  system.getSlotRecipe('radioCard') as unknown as { base: Record<string, Dict> };

describe('#3487 ST-5 — input / switch / radioCard recipe focus, invalid and reduced-motion map', () => {
  it('pins the contract token vars the new mappings resolve through', () => {
    const base = tokenBase();
    expect(base['--chakra-colors-accent\\.focus-ring']).toBe('var(--accent-strong)');
    expect(base['--chakra-colors-status\\.error-strong']).toBe(
      'color-mix(in srgb, var(--status-error) 50%, var(--text-primary) 50%)',
    );
  });

  it('maps the merged input recipe focus colour + invalid pair onto the contract tokens', () => {
    const recipe = mergedInputRecipe();
    const outline = recipe.variants.variant.outline;
    expect(outline, 'merged input outline variant').toBeTruthy();

    // The base overrides deep-merged over the built-in recipe.
    expect(recipe.base['--focus-color']).toBe('colors.accent.focusRing');
    expect(recipe.base['--error-color']).toBe('colors.status.errorStrong');
    expect(recipe.base._invalid).toMatchObject({
      borderColor: 'status.errorStrong',
      focusRingColor: 'status.errorStrong',
    });

    // The resolved base + default outline variant composition: the variant's
    // `focusRingColor: var(--focus-color)` resolves the accent ring, and the
    // invalid rule's border + ring resolve the contract error token.
    const resolved = resolvedRecipe(recipe.base, outline);
    expect(resolved['--focus-color']).toBe(ACCENT_FOCUS_RING_VAR);
    expect(resolved['--error-color']).toBe(STATUS_ERROR_STRONG_VAR);
    expect(resolved['--focus-ring-color']).toBe('var(--focus-color)');
    const focusVisible = resolved[FOCUS_VISIBLE_SELECTOR] as Dict;
    expect(focusVisible.outlineColor).toBe('var(--focus-ring-color)');
    const invalid = resolved[INVALID_SELECTOR] as Dict;
    expect(invalid.borderColor).toBe(STATUS_ERROR_STRONG_VAR);
    expect(invalid['--focus-ring-color']).toBe(STATUS_ERROR_STRONG_VAR);
    expect(
      focusRingViolations(resolved, { inputFocusColours: true, invalidPair: true }),
    ).toEqual([]);
  });

  it('maps the merged switch solid variant control ring + control/thumb reduced-motion clause', () => {
    const recipe = mergedSwitchRecipe();
    const solid = recipe.variants.variant.solid;
    // The focus-ring mapping lives at the VARIANT level (base-level loses to the
    // variant's `focusVisibleRing`), beside the untouched ring geometry.
    expect(solid.control.focusRingColor).toBe('accent.focusRing');
    expect(solid.control._motionReduce).toMatchObject({ transition: 'none' });
    expect(solid.thumb._motionReduce).toMatchObject({ transition: 'none' });

    // Resolved base + variant composition: the ring resolves the accent token and
    // the control carries the reduce-rule suppression.
    const resolvedControl = resolvedRecipe(recipe.base.control, solid.control);
    expect(resolvedControl['--focus-ring-color']).toBe(ACCENT_FOCUS_RING_VAR);
    expect(resolvedControl[MOTION_REDUCE_SELECTOR]).toMatchObject({ transition: 'none' });
    expect(focusRingViolations(resolvedControl, { motionReduce: true })).toEqual([]);

    // The thumb is the other half of the stock switch transition; the same
    // predicate's `motionReduce` clause pins its suppression.
    const resolvedThumb = resolvedRecipe(recipe.base.thumb, solid.thumb);
    expect(resolvedThumb[MOTION_REDUCE_SELECTOR]).toMatchObject({ transition: 'none' });
    expect(focusRingViolations(resolvedThumb, { ring: 'none', motionReduce: true })).toEqual([]);
  });

  it('maps the merged radioCard item to a card-level accent ring on its hidden input focus', () => {
    const recipe = mergedRadioCardRecipe();
    const item = recipe.base.item;
    expect(item[CARD_FOCUS_SELECTOR]).toMatchObject({
      outline: '2px solid',
      outlineColor: 'accent.focusRing',
      outlineOffset: '2px',
    });
    const resolved = resolvedBase(item);
    const cardFocus = resolved[CARD_FOCUS_SELECTOR] as Dict;
    expect(cardFocus.outline).toBe('2px solid');
    expect(cardFocus.outlineColor).toBe(ACCENT_FOCUS_RING_VAR);
    expect(cardFocus.outlineOffset).toBe('2px');
    expect(focusRingViolations(resolved, { ring: 'card' })).toEqual([]);
  });

  it('reddens the extended predicate on the pre-change stock shapes (planted-violation control)', () => {
    // Stock Input: base `--focus-color`/`--error-color` and `_invalid` paint the
    // palette focusRing and `border.error` red.
    const stockInput = resolvedRecipe(
      {
        '--focus-color': 'colors.colorPalette.focusRing',
        '--error-color': 'colors.border.error',
        _invalid: {
          focusRingColor: 'var(--error-color)',
          borderColor: 'var(--error-color)',
        },
      },
      { focusVisibleRing: 'inside', focusRingColor: 'var(--focus-color)' },
    );
    expect(
      focusRingViolations(stockInput, { inputFocusColours: true, invalidPair: true }).length,
    ).toBeGreaterThan(0);

    // Stock Switch solid control: `focusVisibleRing: "outside"` with no ring
    // colour and no `_motionReduce` clause.
    const stockSwitchControl = resolvedBase({ focusVisibleRing: 'outside' });
    expect(focusRingViolations(stockSwitchControl, { motionReduce: true }).length).toBeGreaterThan(
      0,
    );

    // Stock RadioCard item: no card-level ring at all (only the faint `_focus` wash).
    const stockRadioCardItem = resolvedBase({ _focus: { bg: 'colorPalette.muted/20' } });
    expect(focusRingViolations(stockRadioCardItem, { ring: 'card' }).length).toBeGreaterThan(0);

    // Non-vacuity: the LIVE merged recipes pass the SAME predicate.
    const inputLive = mergedInputRecipe();
    expect(
      focusRingViolations(resolvedRecipe(inputLive.base, inputLive.variants.variant.outline), {
        inputFocusColours: true,
        invalidPair: true,
      }),
    ).toEqual([]);
    const switchLive = mergedSwitchRecipe();
    expect(
      focusRingViolations(
        resolvedRecipe(switchLive.base.control, switchLive.variants.variant.solid.control),
        { motionReduce: true },
      ),
    ).toEqual([]);
    const radioLive = mergedRadioCardRecipe();
    expect(focusRingViolations(resolvedBase(radioLive.base.item), { ring: 'card' })).toEqual([]);
  });
});

describe('#2946 ST-11 G-235 per-preset governing-tier table', () => {
  it('covers every shipped preset plus the reachable no-preset base', () => {
    expect(TABLE).toHaveLength(themePresets.length + 1);
    const ids = TABLE.map((r) => r.id);
    for (const preset of themePresets) expect(ids).toContain(preset.id);
    expect(ids).toContain('classic (base — no preset)');
  });

  it('assigns a tier consistent with the absolute floor for every row', () => {
    for (const row of TABLE) {
      expect([ABSOLUTE_TIER, TOLERANCE_TIER], row.id).toContain(row.primaryTier);
      if (row.primaryTier === ABSOLUTE_TIER) {
        expect(row.primaryMin, `${row.id} absolute tier ⇒ ≥3:1`).toBeGreaterThanOrEqual(
          ABSOLUTE_FLOOR,
        );
      } else {
        // The declared tolerance governs where the pre-change control fails the floor.
        expect(row.primaryMin, `${row.id} tolerance tier ⇒ below floor`).toBeLessThan(
          ABSOLUTE_FLOOR,
        );
        expect(row.primaryDelta, `${row.id} within ≤0.2 of control`).toBeLessThanOrEqual(TOLERANCE);
      }
    }
  });

  it('holds the pre-change control guarantee via the tier (absolute clears; tolerance bounded)', () => {
    for (const row of TABLE) {
      // #3035 ST-3 — the deepened ring now clears the absolute floor on every
      // preset, so NO row needs the no-worse-than-control fallback; the machinery
      // remains for any pair that genuinely cannot clear (checked in the else leg).
      if (row.primaryTier === ABSOLUTE_TIER) {
        expect(row.primaryMin, `${row.id} absolute tier ⇒ ≥3:1`).toBeGreaterThanOrEqual(
          ABSOLUTE_FLOOR,
        );
      } else {
        // A pair that cannot clear must stay within the tolerance of the control.
        expect(row.primaryDelta, `${row.id} within ≤0.2 of control`).toBeLessThanOrEqual(TOLERANCE);
      }
      // The nav pair already painted `accent.strong` pre-change (delta === 0).
      expect(row.navDelta, `${row.id} nav delta`).toBeLessThanOrEqual(TOLERANCE);
    }
  });

  it('nav + foreground pairs clear the absolute floor on every preset', () => {
    for (const row of TABLE) {
      expect(row.navStrong, `${row.id} nav accent-strong`).toBeGreaterThanOrEqual(ABSOLUTE_FLOOR);
      expect(row.navTier, row.id).toBe(ABSOLUTE_TIER);
      expect(row.glyphTier, row.id).toBe(ABSOLUTE_TIER);
    }
  });

  it('pins the two canonical preset outcomes (both clear 3:1 on the deepened ring)', () => {
    // #3035 ST-3 — with the deepened ring, light-default (the pale-accent preset
    // that previously needed the tolerance tier) now clears the absolute floor,
    // exactly like dark. Neither row needs the no-worse-than-control fallback.
    const dark = TABLE.find((r) => r.id === 'dark')!;
    expect(dark.primaryTier).toBe(ABSOLUTE_TIER);
    expect(dark.primaryMin).toBeGreaterThanOrEqual(ABSOLUTE_FLOOR);

    const lightDefault = TABLE.find((r) => r.id === 'light-default')!;
    expect(lightDefault.primaryTier).toBe(ABSOLUTE_TIER);
    expect(lightDefault.primaryMin).toBeGreaterThanOrEqual(ABSOLUTE_FLOOR);
  });

  it('derives --accent-strong from the contract DERIVATIONS (single weight home)', () => {
    // #3034 ST-2 — the engine no longer inlines the weight: it reads the ONE
    // contract home (`SEMANTIC_TOKENS`) that the contrast gate also consumes, so
    // the derivation cannot drift from the G-235 table above. The derived
    // expression still resolves to the pinned 55/45 mix this suite was settled on.
    const provider = readSource('../../providers/ThemeProvider.tsx');
    expect(provider).toContain('SEMANTIC_TOKENS');
    const strong = SEMANTIC_TOKENS.find((token) => token.name === 'accent.strong');
    expect(strong, 'contract declares accent.strong').toBeDefined();
    expect(strong!.derivation!.weights).toEqual([0.55, 0.45]);
    expect(colorMixValueFor(strong!.derivation!)).toBe(
      'color-mix(in srgb, var(--accent-primary) 55%, var(--text-primary) 45%)',
    );
  });
});

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { ThemeMode, Theme, ThemeOverrides, ThemePreset } from '../types/theme';
import { themes, themePresets, USER_PRESET_PREFIX } from '../types/theme';
import { usePersistedSetting } from '../../shared/hooks/usePersistedSetting';
import type { SettingsWriteResult } from '../../applications/settings';
// #2971 ST-4 — the mode-scoped Doom layer. `DOOM_PALETTE` is the ONLY token
// record this file imports (never added to `themePresets`/`allPresets`); the
// module-scoped store is the ONE cross-mount engaged flag shared with the armor
// overlay (ST-5).
import { DOOM_PALETTE } from '../theme/doomTheme';
import { isDoomVisualEngaged, subscribeDoomVisual } from '../../shared/doom-mode';
// #2925 ST-1 — the three authored Life dim weights are the SINGLE number home.
// This is a legal DOWNWARD import (app → feature); feature → feature would be
// the forbidden edge. The provider composes the live `color-mix()` tokens from
// these so the engine's contrast guard and the paint expression cannot drift.
import {
  LIFE_CELL_MIX,
  LIFE_NEUTRAL_BG_MIX,
  LIFE_SCRIM_WEIGHT,
} from '../../applications/home/components/background/life/lifeConstants';
// #3034 ST-2 — the theme contract is the SINGLE home for every derivation weight
// (collapsing the triplication `ThemeProvider.tsx:291-295` ↔ `matrix.ts:121-125`
// ↔ `system.ts:114-115`). The engine derives its `color-mix()` presentation vars
// from `SEMANTIC_TOKENS` — no weight is inlined in this file any more. The
// `life.*` weights stay single-homed in `lifeConstants.ts` (imported above),
// whose slice owns a source-shape pin for the `--life-*` expressions.
import {
  SEMANTIC_TOKENS,
  type SemanticToken,
  type TokenDerivation,
} from '../theme/contract';
// Spec #3147 ST-5 — the ONE producer side of the installed-application theme
// transport. `scheduleThemePush` reads the resolved values this effect just
// wrote off `document.documentElement` AFTER paint and hands them to the
// backend mirror (serve-time injection is ST-3's; the live broadcast to every
// open `installed-*` window is `installed_apps_push_theme`). It carries no state
// and starts no subscription — it is ONE call at the end of this effect.
import { scheduleThemePush } from '../../shared/installed-apps/themeCapture';
// Spec #3383 ST-4 — the ONE overlay identity predicate: the overlay window keeps
// its body TRANSPARENT (it is drawn over a third-party window) while every other
// window paints the theme's opaque body exactly as today.
import { isCompanionOverlayWindow } from '../../shared/window-system/windowIdentity';

export interface ThemeContextType {
  currentTheme: ThemeMode;
  theme: Theme;
  /** Active per-key overrides (on top of the base theme) */
  overrides: ThemeOverrides;
  /** Set or clear a single override. Pass an empty string to remove the key. */
  setOverride: (key: keyof ThemeOverrides, value: string) => Promise<SettingsWriteResult>;
  /** Clear a batch of keys in ONE composed write, avoiding stale-closure drops. */
  clearOverrides: (keys: (keyof ThemeOverrides)[]) => Promise<SettingsWriteResult>;
  /** Remove all overrides, reverting to the base theme values. */
  resetOverrides: () => Promise<SettingsWriteResult>;
  /** Currently selected preset id, or '' for none. */
  selectedPreset: string;
  /** Apply a preset (its token values sit below per-token overrides). '' clears it. */
  setPreset: (presetId: string) => Promise<SettingsWriteResult>;
  /** Clear the selected preset AND all per-token overrides → stock base theme. */
  resetTheme: () => Promise<SettingsWriteResult>;
  /** User-created presets, persisted under 'Fredo_user_presets'. */
  userPresets: ThemePreset[];
  /** All selectable presets: user presets first, then the 18 built-ins. */
  allPresets: ThemePreset[];
  /** Resolve any preset by id (user first, then built-in); null when unmatched. */
  getPreset: (id: string) => ThemePreset | null;
  /**
   * Persist the CURRENT effective palette (override ?? preset ?? base, all 15
   * tokens) as a new user preset, select it, clear per-token overrides, and
   * return its id. Auto-titles 'Custom preset N'; id = 'user-<uuid>'.
   */
  createUserPresetFromCurrent: (name?: string) => Promise<SettingsWriteResult>;
}

/**
 * Compose multiple persisted writes: return the FIRST failure in attempt order,
 * or `{ ok: true }` when every write succeeded.
 */
function firstWriteFailure(results: readonly SettingsWriteResult[]): SettingsWriteResult {
  for (const result of results) {
    if (!result.ok) return result;
  }
  return { ok: true };
}

/**
 * Shared ThemeContext — used by ThemeProvider (localStorage).
 */
export const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
};

/**
 * #2864 ST-1 (T5) — on-accent foreground colors. `#ffffff` is
 * `ACCENT_CONTRAST_LIGHT`; `#0c1117` the near-black `ACCENT_CONTRAST_DARK`.
 */
const ACCENT_CONTRAST_LIGHT = '#ffffff';
const ACCENT_CONTRAST_DARK = '#0c1117';
const ACCENT_CONTRAST_DARK_RGB: [number, number, number] = [12, 17, 23];

/**
 * #2925 ST-1 — the derived Life `color-mix()` percentages, computed from the
 * authored weights in `lifeConstants.ts`. The cell mix targets a DERIVED
 * mid-neutral rather than `--text-primary` directly (HSL saturation is
 * scale-invariant under a multiplicative darken, so a near-black target did not
 * reduce chroma on light presets): `LIFE_NEUTRAL_BG_MIX = 0.3` ⇒
 * `--life-neutral: text-primary 70%, body-bg 30%`; `LIFE_CELL_MIX = 0.35` ⇒
 * `--life-cell: accent-strong 65%, life-neutral 35%`; `LIFE_SCRIM_WEIGHT = 0.12`
 * ⇒ `--life-dim: transparent 88%, overlay-bg 12%` (0.6 × 0.12 = 7.2% black).
 */
const LIFE_NEUTRAL_BG_PCT = LIFE_NEUTRAL_BG_MIX * 100;
const LIFE_NEUTRAL_TEXT_PCT = 100 - LIFE_NEUTRAL_BG_PCT;
const LIFE_CELL_MIX_PCT = LIFE_CELL_MIX * 100;
const LIFE_CELL_BASE_PCT = 100 - LIFE_CELL_MIX_PCT;
const LIFE_SCRIM_PCT = LIFE_SCRIM_WEIGHT * 100;
const LIFE_SCRIM_BASE_PCT = 100 - LIFE_SCRIM_PCT;

/** Authored var names — a derived token aliasing one is not engine-written. */
const AUTHORED_VAR_NAMES: ReadonlySet<string> = new Set(
  SEMANTIC_TOKENS.filter((token) => token.authored).map((token) => token.varName),
);

/**
 * #3034 ST-2 — the engine-written derived `color-mix` tokens, read from the
 * contract. Excludes:
 *  - the Chakra-only aliases (`accent.subtle` / `accent.muted` → `--accent-primary`)
 *    — their live mix is bridged in `theme/system.ts`, not written here;
 *  - the `life.*` presentation vars, whose numeric weights are single-homed in
 *    `lifeConstants.ts` and pinned by the Life slice's own source test.
 * Every weight below is the contract's — never a local literal.
 */
const ENGINE_COLOR_MIX_TOKENS: readonly SemanticToken[] = SEMANTIC_TOKENS.filter(
  (token) =>
    !token.authored &&
    token.derivation?.fn === 'color-mix' &&
    !AUTHORED_VAR_NAMES.has(token.varName) &&
    !token.name.startsWith('life.'),
);

/**
 * Build the `color-mix(in srgb, …)` value for a contract derivation. A single
 * colour stop mixes toward `transparent` (the visible-tint form); an unweighted
 * stop takes the remainder. The weights are the contract's percentages, so the
 * engine expression cannot drift from the gate's arithmetic.
 */
export function colorMixValueFor(derivation: TokenDerivation): string {
  const stops = derivation.sources.map((source, index) => {
    const weight = derivation.weights?.[index];
    return weight === undefined ? `var(${source})` : `var(${source}) ${Math.round(weight * 100)}%`;
  });
  if (stops.length === 1) stops.push('transparent');
  return `color-mix(in srgb, ${stops.join(', ')})`;
}

/**
 * Parse a CSS color (hex or rgb/rgba) into 0-255 RGB channels. Returns null for
 * anything unparseable so the caller can fall back deterministically.
 */
function parseAccentRgb(color: string): [number, number, number] | null {
  const value = color.trim().toLowerCase();
  let r: number;
  let g: number;
  let b: number;
  if (value.startsWith('#')) {
    const hex = value.slice(1);
    const expanded = hex.length === 3 || hex.length === 4;
    const rrggbb = expanded
      ? hex.slice(0, 3).split('').map((c) => c + c).join('')
      : hex.slice(0, 6);
    if (rrggbb.length !== 6) return null;
    r = parseInt(rrggbb.slice(0, 2), 16);
    g = parseInt(rrggbb.slice(2, 4), 16);
    b = parseInt(rrggbb.slice(4, 6), 16);
  } else {
    const fn = value.match(/^rgba?\(([^)]+)\)$/);
    if (!fn) return null;
    const parts = fn[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
    if (parts.length !== 3) return null;
    [r, g, b] = parts;
  }
  return [r, g, b].every((channel) => Number.isFinite(channel) && channel >= 0 && channel <= 255)
    ? [r, g, b]
    : null;
}

/** sRGB gamma-decoded channel (WCAG 2.x definition). */
function srgbToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance (0 = black, 1 = white). */
function relativeLuminance(rgb: [number, number, number]): number {
  return (
    0.2126 * srgbToLinear(rgb[0]) +
    0.7152 * srgbToLinear(rgb[1]) +
    0.0722 * srgbToLinear(rgb[2])
  );
}

/** WCAG contrast ratio between two relative luminances. */
function contrastRatio(a: number, b: number): number {
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * #2864 ST-1 (T5) — pick the on-accent foreground (`#ffffff` vs `#0c1117`) that
 * yields the higher WCAG contrast against `accent`. A tie resolves to `#ffffff`.
 * An unparseable accent falls back to `#ffffff` (the safe classic-accent choice).
 */
export function resolveAccentContrast(accent: string): string {
  const rgb = parseAccentRgb(accent);
  if (!rgb) return ACCENT_CONTRAST_LIGHT;
  const accentLuminance = relativeLuminance(rgb);
  const againstWhite = contrastRatio(1, accentLuminance);
  const againstDark = contrastRatio(relativeLuminance(ACCENT_CONTRAST_DARK_RGB), accentLuminance);
  return againstWhite >= againstDark ? ACCENT_CONTRAST_LIGHT : ACCENT_CONTRAST_DARK;
}

/**
 * #3034 ST-2 — resolve the NEW `status.onSolids` token: the foreground painted on
 * a solid status fill. It reuses the SAME `#ffffff` vs `#0c1117` WCAG-max
 * luminance rule as `resolveAccentContrast`, generalised to the resolved status
 * colours — the candidate with the higher MINIMUM contrast across every status
 * hue wins, so a status pill can never pair white-on-yellow. A tie resolves to
 * `#ffffff`; empty/unparseable input falls back to `#ffffff` (the safe choice).
 */
export function resolveOnSolids(statusColors: readonly string[]): string {
  const rgbs = statusColors
    .map(parseAccentRgb)
    .filter((rgb): rgb is [number, number, number] => rgb !== null);
  if (rgbs.length === 0) return ACCENT_CONTRAST_LIGHT;
  const minContrast = (candidate: string): number => {
    const candidateLuminance = relativeLuminance(parseAccentRgb(candidate)!);
    return Math.min(...rgbs.map((rgb) => contrastRatio(candidateLuminance, relativeLuminance(rgb))));
  };
  const againstWhite = minContrast(ACCENT_CONTRAST_LIGHT);
  const againstDark = minContrast(ACCENT_CONTRAST_DARK);
  return againstWhite >= againstDark ? ACCENT_CONTRAST_LIGHT : ACCENT_CONTRAST_DARK;
}

interface ThemeProviderProps {
  children: ReactNode;
}

/**
 * ThemeProvider — localStorage-backed theme provider.
 * Applies base theme CSS variables, then user overrides as a second pass.
 */
export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children }) => {
  // #2817 — The base theme is LOCKED to the single stock `classic` base. The
  // persisted 'Fredo_theme' read is dropped entirely so a stale persisted value
  // (e.g. 'turbo' from before the base-theme selector was removed) is NEVER read,
  // keeping the shell stable. The theme-preset + per-token override layers
  // (`override ?? preset ?? base`) still apply on top of this locked base.
  const activeTheme: ThemeMode = 'classic';

  const [overrides, setOverridesStorage] = usePersistedSetting<ThemeOverrides>(
    'Fredo_theme_overrides',
    {},
    JSON.stringify,
    (raw) => { try { return JSON.parse(raw); } catch { return {}; } },
  );
  // #2811 — Curated preset applied as a MIDDLE layer between the base theme and
  // per-token overrides. Persisted under its own key; '' = none (stock base).
  const [selectedPreset, setSelectedPreset] = usePersistedSetting<string>('Fredo_theme_preset', '');

  // #2845 — user presets persist alongside the built-ins under their own key.
  // A stale/unmatched preset id simply resolves to null → base theme (no crash),
  // mirroring the #2758 clamp behavior for the preset layer.
  const [userPresets, setUserPresets] = usePersistedSetting<ThemePreset[]>(
    'Fredo_user_presets',
    [],
    JSON.stringify,
    (raw) => { try { return JSON.parse(raw); } catch { return []; } },
  );

  // Resolve any preset by id — user presets (higher priority) then built-ins.
  // A stale/unmatched id resolves to null → base theme (no crash).
  const getPreset = (id: string): ThemePreset | null =>
    userPresets.find((p) => p.id === id) ?? themePresets.find((p) => p.id === id) ?? null;

  const activePreset = getPreset(selectedPreset);

  // All selectable presets: user presets first, then the 18 built-ins.
  const allPresets = useMemo(() => [...userPresets, ...themePresets], [userPresets]);

  // #2971 ST-4 — the module-scoped Doom-engagement flag (ST-2). Read through the
  // shipped external-store pattern so a `doom-mode-changed` broadcast re-runs the
  // theme effect and applies (or reverts) the Doom layer. Never a `useRef`: the
  // flag must survive component/window mount cycles (ENGINEERING_RULES).
  const doomEngaged = useSyncExternalStore(
    subscribeDoomVisual,
    isDoomVisualEngaged,
    isDoomVisualEngaged,
  );

  // All 15 user-overridable tokens (12 colors + 3 fonts) used to capture the
  // effective palette when persisting a new user preset.
  const USER_PRESET_TOKEN_KEYS: (keyof ThemeOverrides)[] = [
    'accentPrimary', 'accentSecondary', 'borderColor',
    'bodyBg', 'cardBg', 'headerBg',
    'textPrimary', 'textSecondary',
    'statusSuccess', 'statusWarning', 'statusError', 'statusInfo',
    'fontPrimary', 'fontSecondary', 'fontBase',
  ];

  // Capture the effective `override ?? preset ?? base` palette for all 15
  // tokens, persist it as a new user preset, select it, and clear per-token
  // overrides so the applied palette is byte-preserved. Composes the three
  // persisted writes and returns the FIRST failure (or `{ ok: true }`); each
  // write still updates its optimistic local state.
  const createUserPresetFromCurrent = (name?: string): Promise<SettingsWriteResult> => {
    const base = themes[activeTheme].colors as Record<keyof ThemeOverrides, string>;
    const palette: Partial<ThemeOverrides> = {};
    for (const key of USER_PRESET_TOKEN_KEYS) {
      const value = overrides[key]
        ?? (activePreset && (activePreset.colors as Partial<ThemeOverrides>)[key])
        ?? base[key];
      if (value) palette[key] = value;
    }
    const id = `${USER_PRESET_PREFIX}${crypto.randomUUID()}`;
    return Promise.all([
      setUserPresets([
        ...userPresets,
        { id, name: name ?? `Custom preset ${userPresets.length + 1}`, colors: palette },
      ]),
      setPreset(id),
      resetOverrides(),
    ]).then(firstWriteFailure);
  };

  // Apply CSS variables whenever theme or overrides change
  useEffect(() => {
    const theme = themes[activeTheme];
    const root = document.documentElement;

    // ── Spec #3383 ST-4 — the OPAQUE-BODY suppression for the companion overlay ─
    // The overlay is a TRANSPARENT always-on-top surface drawn over a third-party
    // window: an opaque `body` background would paint a sheet over the app it is
    // meant to sit on. So the overlay keeps the body TRANSPARENT while
    // `documentElement` still receives every token var below (`bg.surface` /
    // `accent.border` resolve exactly as in any other window). Every other window
    // paints byte-identically to today.
    const overlayWindow = isCompanionOverlayWindow();
    const paintBodyBackground = (value: string): void => {
      if (!overlayWindow) document.body.style.background = value;
    };
    if (overlayWindow) document.body.style.background = 'transparent';

    // --- Base theme ---
    root.style.setProperty('--body-bg', theme.colors.bodyBg);
    root.style.setProperty('--header-bg', theme.colors.headerBg);
    root.style.setProperty('--footer-bg', theme.colors.footerBg);
    root.style.setProperty('--card-bg', theme.colors.cardBg);
    root.style.setProperty('--card-hover-bg', theme.colors.cardHoverBg);
    root.style.setProperty('--text-primary', theme.colors.textPrimary);
    root.style.setProperty('--text-secondary', theme.colors.textSecondary);
    root.style.setProperty('--border-color', theme.colors.borderColor);
    root.style.setProperty('--accent-primary', theme.colors.accentPrimary);
    root.style.setProperty('--accent-secondary', theme.colors.accentSecondary);
    // #2745 ST-5 (AC-1): the subagent identity accent — set from the theme
    // record like every other CSS var, so the theming feature can restyle all
    // subagent surfaces (the revived rich SubagentNode + DetailPanel chip).
    root.style.setProperty('--accent-subagent', theme.colors.accentSubagent);
    // #2770 (AC-1/AC-2): the nested-subagent identity accent — set from the
    // theme record like every other CSS var, so a theme switch re-applies it
    // in the same one-pass effect (no stale color without remount).
    root.style.setProperty('--accent-nested-subagent', theme.colors.accentNestedSubagent);
    root.style.setProperty('--status-success', theme.colors.statusSuccess);
    root.style.setProperty('--status-warning', theme.colors.statusWarning);
    root.style.setProperty('--status-error', theme.colors.statusError);
    root.style.setProperty('--status-info', theme.colors.statusInfo);
    root.style.setProperty('--gradient-text', theme.colors.gradientText);
    root.style.setProperty('--gradient-button', theme.colors.gradientButton);
    root.style.setProperty('--node-bg', theme.colors.nodeBg);
    root.style.setProperty('--node-box-shadow', theme.colors.nodeBoxShadow);
    root.style.setProperty('--edge-gradient', theme.colors.edgeGradient);
    root.style.setProperty('--font-family', theme.colors.fontFamily);
    root.style.setProperty('--font-primary', theme.colors.fontPrimary);
    root.style.setProperty('--font-secondary', theme.colors.fontSecondary);
    root.style.setProperty('--font-base', theme.colors.fontBase);

    // --- #3034 ST-2: contract-driven derived presentation vars (base pass) ---
    // Every `color-mix()` expression is built from the contract's `SEMANTIC_TOKENS`
    // (the ONE weight home that also feeds the contrast gate), so a weight change
    // in the contract re-resolves here with no per-file edit — no per-preset
    // values, no remount. These are live var references, so they resolve against
    // whatever the preset/override/Doom passes put on `--text-primary` /
    // `--accent-primary` / `--body-bg` / … later. Covers T1 (`--hover-bg`),
    // T2 (`--text-subtle`), T3/T4 (scrollbar), T6 (`--accent-strong`) and the
    // avatar interior (`--fredo-avatar-interior`).
    for (const token of ENGINE_COLOR_MIX_TOKENS) {
      root.style.setProperty(token.varName, colorMixValueFor(token.derivation!));
    }
    // #2925 ST-1 — the Life field's three dimmed paint tokens. Set ONCE here,
    // like `--accent-strong`, as live `color-mix()` expressions so they
    // re-resolve against whatever the preset/override passes put on
    // `--accent-strong`/`--text-primary`/`--body-bg`/`--overlay-bg` (live
    // recolour, no remount). The three numeric weights are the single authored
    // home in `lifeConstants.ts` (`LIFE_NEUTRAL_BG_MIX` / `LIFE_CELL_MIX` /
    // `LIFE_SCRIM_WEIGHT`) — imported downward (app → feature) so the
    // expression cannot drift from the constants the engine's contrast guard
    // reads. `--life-neutral` is the mid-luminance chroma-reducing target
    // (`--text-primary` toward `--body-bg`); `--life-cell` blends the
    // accent-strong cell 35% toward it; `--life-dim` is the field-wide
    // translucent-black scrim (0.6 × 0.12 = 0.072 black).
    root.style.setProperty(
      '--life-neutral',
      `color-mix(in srgb, var(--text-primary) ${LIFE_NEUTRAL_TEXT_PCT}%, var(--body-bg) ${LIFE_NEUTRAL_BG_PCT}%)`,
    );
    root.style.setProperty(
      '--life-cell',
      `color-mix(in srgb, var(--accent-strong) ${LIFE_CELL_BASE_PCT}%, var(--life-neutral) ${LIFE_CELL_MIX_PCT}%)`,
    );
    root.style.setProperty(
      '--life-dim',
      `color-mix(in srgb, transparent ${LIFE_SCRIM_BASE_PCT}%, var(--overlay-bg) ${LIFE_SCRIM_PCT}%)`,
    );
    // #2917 ST-1 (T9): the FREDO avatar interior fill is now written by the
    // contract loop above (`avatar.interior` — accent mixed into the OPAQUE body
    // surface, NOT --card-bg, which is rgba(0,0,0,0.3) in the classic dark preset
    // and would re-open the hollow-figure defect). Opaque in every preset;
    // re-resolves live on any preset/accent change with no remount.
    // T7/T8 — base-record-only presentation values (never part of the override contract).
    root.style.setProperty('--overlay-bg', theme.colors.overlayBg);
    root.style.setProperty('--shadow-dialog', theme.colors.shadowDialog);

    paintBodyBackground(theme.colors.bodyBg);
    document.body.style.color = theme.colors.textPrimary;
    document.body.style.fontFamily = theme.colors.fontFamily;
    document.body.className = `theme-${activeTheme}`;

    // --- Preset (middle layer: base < preset < override) ---
    // #2811 — a curated preset's token values sit between the base theme and the
    // per-token override pass, so an individual override still wins over a preset
    // (override ?? preset ?? base). The special side-effects (body bg/text/font,
    // header→footer) mirror the override pass' behavior exactly so a light/dark
    // palette renders correctly. If a preset leaves a token out it falls through
    // to the base theme, so a preset never leaves a bare/undefined CSS var.
    if (activePreset) {
      const p = activePreset.colors;
      if (p.accentPrimary) root.style.setProperty('--accent-primary', p.accentPrimary);
      if (p.accentSecondary) root.style.setProperty('--accent-secondary', p.accentSecondary);
      if (p.borderColor) root.style.setProperty('--border-color', p.borderColor);
      if (p.bodyBg) {
        root.style.setProperty('--body-bg', p.bodyBg);
        paintBodyBackground(p.bodyBg);
      }
      if (p.cardBg) root.style.setProperty('--card-bg', p.cardBg);
      if (p.headerBg) {
        root.style.setProperty('--header-bg', p.headerBg);
        root.style.setProperty('--footer-bg', p.headerBg);
      }
      if (p.textPrimary) {
        root.style.setProperty('--text-primary', p.textPrimary);
        document.body.style.color = p.textPrimary;
      }
      if (p.textSecondary) root.style.setProperty('--text-secondary', p.textSecondary);
      if (p.statusSuccess) root.style.setProperty('--status-success', p.statusSuccess);
      if (p.statusWarning) root.style.setProperty('--status-warning', p.statusWarning);
      if (p.statusError) root.style.setProperty('--status-error', p.statusError);
      if (p.statusInfo) root.style.setProperty('--status-info', p.statusInfo);
      if (p.fontPrimary) root.style.setProperty('--font-primary', p.fontPrimary);
      if (p.fontSecondary) root.style.setProperty('--font-secondary', p.fontSecondary);
      if (p.fontBase) {
        root.style.setProperty('--font-base', p.fontBase);
        root.style.setProperty('--font-family', p.fontBase);
        document.body.style.fontFamily = p.fontBase;
      }
    }

    // --- Overrides (applied as a second pass) ---
    if (overrides.accentPrimary) root.style.setProperty('--accent-primary', overrides.accentPrimary);
    if (overrides.accentSecondary) root.style.setProperty('--accent-secondary', overrides.accentSecondary);
    if (overrides.borderColor) root.style.setProperty('--border-color', overrides.borderColor);
    if (overrides.bodyBg) {
      root.style.setProperty('--body-bg', overrides.bodyBg);
      paintBodyBackground(overrides.bodyBg);
    }
    if (overrides.cardBg) root.style.setProperty('--card-bg', overrides.cardBg);
    if (overrides.headerBg) {
      root.style.setProperty('--header-bg', overrides.headerBg);
      root.style.setProperty('--footer-bg', overrides.headerBg);
    }
    if (overrides.textPrimary) {
      root.style.setProperty('--text-primary', overrides.textPrimary);
      document.body.style.color = overrides.textPrimary;
    }
    if (overrides.textSecondary) root.style.setProperty('--text-secondary', overrides.textSecondary);
    if (overrides.statusSuccess) root.style.setProperty('--status-success', overrides.statusSuccess);
    if (overrides.statusWarning) root.style.setProperty('--status-warning', overrides.statusWarning);
    if (overrides.statusError) root.style.setProperty('--status-error', overrides.statusError);
    if (overrides.statusInfo) root.style.setProperty('--status-info', overrides.statusInfo);
    if (overrides.fontPrimary) root.style.setProperty('--font-primary', overrides.fontPrimary);
    if (overrides.fontSecondary) root.style.setProperty('--font-secondary', overrides.fontSecondary);
    if (overrides.fontBase) {
      root.style.setProperty('--font-base', overrides.fontBase);
      root.style.setProperty('--font-family', overrides.fontBase);
      document.body.style.fontFamily = overrides.fontBase;
    }

    // --- #2971 ST-4: mode-scoped Doom layer (base < preset < override < Doom) ---
    // Applied INSIDE this single effect, AFTER the override pass and BEFORE the
    // on-accent contrast computation, so flipping `doomEngaged` re-runs the whole
    // base → preset → override chain from the top. The revert on
    // `doomEngaged === false` is therefore byte-exact with ZERO storage writes:
    // the setter API below (`setOverride`/`setPreset`/`resetTheme`) is NEVER
    // called by this feature, so the user's persisted theme/overrides/accent stay
    // untouched. While engaged, Doom wins (unmistakable); the three lower layers
    // stay intact underneath and reappear verbatim when the layer is skipped.
    // Token-first: every value comes from `DOOM_PALETTE`; no `--doom-*` namespace.
    if (doomEngaged) {
      root.style.setProperty('--body-bg', DOOM_PALETTE.bodyBg);
      root.style.setProperty('--header-bg', DOOM_PALETTE.headerBg);
      root.style.setProperty('--footer-bg', DOOM_PALETTE.footerBg);
      root.style.setProperty('--card-bg', DOOM_PALETTE.cardBg);
      root.style.setProperty('--card-hover-bg', DOOM_PALETTE.cardHoverBg);
      root.style.setProperty('--text-primary', DOOM_PALETTE.textPrimary);
      root.style.setProperty('--text-secondary', DOOM_PALETTE.textSecondary);
      root.style.setProperty('--border-color', DOOM_PALETTE.borderColor);
      root.style.setProperty('--accent-primary', DOOM_PALETTE.accentPrimary);
      root.style.setProperty('--accent-secondary', DOOM_PALETTE.accentSecondary);
      root.style.setProperty('--accent-subagent', DOOM_PALETTE.accentSubagent);
      root.style.setProperty('--accent-nested-subagent', DOOM_PALETTE.accentNestedSubagent);
      root.style.setProperty('--status-success', DOOM_PALETTE.statusSuccess);
      root.style.setProperty('--status-warning', DOOM_PALETTE.statusWarning);
      root.style.setProperty('--status-error', DOOM_PALETTE.statusError);
      root.style.setProperty('--status-info', DOOM_PALETTE.statusInfo);
      root.style.setProperty('--gradient-text', DOOM_PALETTE.gradientText);
      root.style.setProperty('--gradient-button', DOOM_PALETTE.gradientButton);
      root.style.setProperty('--node-bg', DOOM_PALETTE.nodeBg);
      root.style.setProperty('--node-box-shadow', DOOM_PALETTE.nodeBoxShadow);
      root.style.setProperty('--edge-gradient', DOOM_PALETTE.edgeGradient);
      root.style.setProperty('--overlay-bg', DOOM_PALETTE.overlayBg);
      root.style.setProperty('--shadow-dialog', DOOM_PALETTE.shadowDialog);

      // Mirror the body paint to the Doom ground/ink (the base pass did this for
      // the user theme). Body className is deliberately NOT touched here.
      paintBodyBackground(DOOM_PALETTE.bodyBg);
      document.body.style.color = DOOM_PALETTE.textPrimary;

      // Recompute the on-accent foreground from the Doom accent, otherwise
      // `--accent-contrast` stays stale from the pre-mode accent.
      root.style.setProperty('--accent-contrast', resolveAccentContrast(DOOM_PALETTE.accentPrimary));

      // QA seams (G-187): class token + attribute on <html> only.
      root.classList.add('doom-mode');
      root.setAttribute('data-doom-mode', 'engaged');
    } else {
      root.classList.remove('doom-mode');
      root.removeAttribute('data-doom-mode');
    }

    // --- #2864 ST-1 (T5): on-accent foreground ---
    // Computed in JS from the RESOLVED accent (base → preset → override) — WCAG
    // relative luminance has no sufficient CSS equivalent. Reading the applied
    // inline value guarantees arbitrary user accentPrimary overrides are covered.
    const resolvedAccent = root.style.getPropertyValue('--accent-primary') || theme.colors.accentPrimary;
    root.style.setProperty('--accent-contrast', resolveAccentContrast(resolvedAccent));

    // --- #3034 ST-2: status-solid foreground (`status.onSolids`) ---
    // The contract declares `status.onSolids` (`--status-on-solids`) as a
    // `wcag-max-contrast` derivation over the four status tokens. Like the
    // on-accent foreground it is computed in JS (no sufficient CSS equivalent)
    // from the RESOLVED status vars — covering base, preset, override and Doom.
    const resolvedStatus = ['--status-success', '--status-warning', '--status-error', '--status-info']
      .map((name) => root.style.getPropertyValue(name))
      .filter((value): value is string => value.length > 0);
    root.style.setProperty('--status-on-solids', resolveOnSolids(resolvedStatus));

    // --- #3147 ST-5: publish the painted theme to the installed-app transport ---
    // ONE call site, at the very end of the effect: every declaration this
    // effect owns (base → preset → override → Doom, the contract-derived
    // `color-mix()` tokens, `--accent-contrast` and `--status-on-solids`) has now
    // been written, so the post-paint read sees the resolved values a child
    // document will consume. The producer derives `colorScheme` from the
    // resolved `--body-bg` luminance and pushes to the backend mirror, which is
    // what makes a closed app open in the CURRENT theme (R-1.4) and an open one
    // follow a change without reloading (R-1.5). No new effect, no subscription,
    // no polling — a failed push never affects this effect's own result.
    scheduleThemePush();
  }, [activeTheme, overrides, activePreset, doomEngaged]);

  const setOverride = (key: keyof ThemeOverrides, value: string): Promise<SettingsWriteResult> => {
    const next = { ...overrides };
    if (!value) {
      delete next[key];
    } else {
      next[key] = value;
    }
    return setOverridesStorage(next);
  };

  // Clear a batch of keys in ONE composed write. Without this, a multi-token
  // Discard loops `setOverride` over the SAME stale `overrides` render closure,
  // so under React batching only the last key's deletion survives (N-1 dirty
  // tokens remain). Deleting every key from a single copy and writing once keeps
  // the batch atomic (F-9 multi-edit).
  const clearOverrides = (keys: (keyof ThemeOverrides)[]): Promise<SettingsWriteResult> => {
    const next = { ...overrides };
    for (const key of keys) delete next[key];
    return setOverridesStorage(next);
  };

  const resetOverrides = (): Promise<SettingsWriteResult> => setOverridesStorage({});

  const setPreset = (presetId: string): Promise<SettingsWriteResult> =>
    setSelectedPreset(presetId);

  const resetTheme = (): Promise<SettingsWriteResult> =>
    // Attempts BOTH persisted writes (still clearing the selected preset AND
    // all overrides) and returns the first failure, or `{ ok: true }`.
    Promise.all([setSelectedPreset(''), setOverridesStorage({})]).then(firstWriteFailure);

  return (
    <ThemeContext.Provider
      value={{
        currentTheme: activeTheme,
        theme: themes[activeTheme],
        overrides,
        setOverride,
        clearOverrides,
        resetOverrides,
        selectedPreset,
        setPreset,
        resetTheme,
        userPresets,
        allPresets,
        getPreset,
        createUserPresetFromCurrent,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

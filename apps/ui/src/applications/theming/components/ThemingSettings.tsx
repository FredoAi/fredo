import React, { useEffect, useId, useState } from 'react';
import { Box, Button, HStack, Icon, Input, Text, VStack, chakra } from '@chakra-ui/react';
import { LuCircleAlert } from 'react-icons/lu';
import { useTheme } from '../../../app/providers/ThemeProvider';
import type { ThemeOverrides } from '../../../app/types/theme';
import {
  SETTINGS_SAVING_FEEDBACK,
  SETTINGS_SAVED_FEEDBACK,
  settingsWriteErrorText,
  useSettingsWrite,
  type SettingsWriteStatus,
} from '../../settings/useSettingsWrite';
import { SettingsResetButton } from '../../settings-app/components/SettingsSectionPrimitives';
import { SettingsStatusRegion } from '../../settings-app/components/SettingsSectionStates';
import { selectRecipeWith } from '../../../shared/utils/selectStyles';

// ── Fonts available (all loaded via Google Fonts in index.html) ───────────────
const FONT_OPTIONS = [
  { label: 'Inter', value: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" },
  { label: 'Lexend', value: "'Lexend', sans-serif" },
  { label: 'Orbitron', value: "'Orbitron', sans-serif" },
  { label: 'Fira Mono', value: "'Fira Mono', 'Courier New', monospace" },
  { label: 'JetBrains Mono', value: "'JetBrains Mono', monospace" },
] as const;

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Convert any CSS color string to a #rrggbb hex string for <input type="color">.
 * `fallback` is the theme's muted `textSecondary` value (never a local literal);
 * the color picker only accepts `#rrggbb`.
 */
function toHex(color: string, fallback: string): string {
  const s = (color || fallback).trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    const [, r, g, b] = s;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const m = s.match(/rgb[a]?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) return '#' + [m[1], m[2], m[3]].map((n) => parseInt(n).toString(16).padStart(2, '0')).join('');
  return fallback;
}

/** Match a font CSS value against FONT_OPTIONS by primary family name. */
function matchFont(value: string): string {
  const v = value.toLowerCase();
  for (const opt of FONT_OPTIONS) {
    const family = opt.value.split(',')[0].replace(/'/g, '').trim().toLowerCase();
    if (v.includes(family)) return opt.value;
  }
  // Fallback: generic monospace hint
  if (v.includes('mono') || v.includes('courier')) return "'Fira Mono', 'Courier New', monospace";
  return FONT_OPTIONS[0].value;
}

// ── Constants ─────────────────────────────────────────────────────────────────

/** Controller `source` id for the section "Reset to theme defaults" write. */
export type ThemeResetSource = 'theme-reset-defaults';
export const THEME_RESET_SOURCE: ThemeResetSource = 'theme-reset-defaults';

/** Controller `source` id for the inline preset affordance's save write. */
const PRESET_SAVE_SOURCE = 'theme-preset-save';

type ColorKey =
  | 'accentPrimary' | 'accentSecondary' | 'borderColor'
  | 'bodyBg' | 'cardBg' | 'headerBg'
  | 'textPrimary' | 'textSecondary'
  | 'statusSuccess' | 'statusWarning' | 'statusError' | 'statusInfo';
type FontKey = 'fontPrimary' | 'fontSecondary' | 'fontBase';

interface ColorRowDef {
  readonly label: string;
  /** Datum-bound accessible-name label (G-475), e.g. "Accent Primary". */
  readonly resetLabel: string;
  readonly key: ColorKey;
}

interface FontRowDef {
  readonly label: string;
  readonly resetLabel: string;
  readonly key: FontKey;
}

const ACCENT_ROWS: readonly ColorRowDef[] = [
  { label: 'Primary', resetLabel: 'Accent Primary', key: 'accentPrimary' },
  { label: 'Secondary', resetLabel: 'Accent Secondary', key: 'accentSecondary' },
  { label: 'Border', resetLabel: 'Accent Border', key: 'borderColor' },
];

const BG_ROWS: readonly ColorRowDef[] = [
  { label: 'App background', resetLabel: 'App background', key: 'bodyBg' },
  { label: 'Surface / cards', resetLabel: 'Surface / cards', key: 'cardBg' },
  { label: 'Header / sidebar', resetLabel: 'Header / sidebar', key: 'headerBg' },
];

const TEXT_ROWS: readonly ColorRowDef[] = [
  { label: 'Primary', resetLabel: 'Text Primary', key: 'textPrimary' },
  { label: 'Muted', resetLabel: 'Text Muted', key: 'textSecondary' },
];

const STATUS_ROWS: readonly ColorRowDef[] = [
  { label: 'Success', resetLabel: 'Status Success', key: 'statusSuccess' },
  { label: 'Warning', resetLabel: 'Status Warning', key: 'statusWarning' },
  { label: 'Error', resetLabel: 'Status Error', key: 'statusError' },
  { label: 'Info', resetLabel: 'Status Info', key: 'statusInfo' },
];

const FONT_ROWS: readonly FontRowDef[] = [
  { label: 'Heading', resetLabel: 'Font Heading', key: 'fontPrimary' },
  { label: 'Subheading', resetLabel: 'Font Subheading', key: 'fontSecondary' },
  { label: 'Body', resetLabel: 'Font Body', key: 'fontBase' },
];

/** Map a ThemeOverrides key to the corresponding Theme.colors key. */
const THEME_COLOR_MAP: Record<ColorKey, keyof import('../../../app/types/theme').Theme['colors']> = {
  accentPrimary: 'accentPrimary',
  accentSecondary: 'accentSecondary',
  borderColor: 'borderColor',
  bodyBg: 'bodyBg',
  cardBg: 'cardBg',
  headerBg: 'headerBg',
  textPrimary: 'textPrimary',
  textSecondary: 'textSecondary',
  statusSuccess: 'statusSuccess',
  statusWarning: 'statusWarning',
  statusError: 'statusError',
  statusInfo: 'statusInfo',
};

// ── Sub-components ─────────────────────────────────────────────────────────────

const selectStyles = selectRecipeWith({
  width: '100%',
  p: 2,
  fontWeight: '500',
  transition: 'all 0.2s',
});

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Text
    fontSize="xs"
    fontWeight="700"
    color="var(--text-secondary)"
    letterSpacing="wider"
    textTransform="uppercase"
    mb={2}
  >
    {children as React.ReactNode}
  </Text>
);

/**
 * ThemePresetSelector — a `chakra.select` over `allPresets` (user presets first, then
 * the 18 curated built-ins) plus a "Default / None" option that clears the preset
 * (returns to the stock base theme). Wired to `setPreset`/`selectedPreset` from
 * `useTheme()`. Never disabled: changing the preset applies immediately and clears
 * any open inline preset affordance. Token/vars only (AC3/AC5).
 */
const ThemePresetSelector: React.FC = () => {
  const { selectedPreset, setPreset, allPresets } = useTheme();
  return (
    <chakra.select
      {...selectStyles}
      value={selectedPreset}
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
        void setPreset(e.target.value);
      }}
      aria-label="Theme presets"
    >
      <option value="">Default / None</option>
      {allPresets.map((preset) => (
        <option key={preset.id} value={preset.id}>
          {preset.name}
        </option>
      ))}
    </chakra.select>
  );
};

interface RowOutcome {
  readonly feedback?: string;
  readonly error?: string;
}

/** Row-local settled write outcome: a `role="alert"` verbatim error, else a `role="status"` feedback line. */
const RowOutcomeMessages: React.FC<{ outcome: RowOutcome; testIdPrefix: string }> = ({
  outcome,
  testIdPrefix,
}) => {
  if (outcome.error) {
    return (
      <HStack
        role="alert"
        data-testid={`${testIdPrefix}-error`}
        gap={2}
        align="flex-start"
        mt={1}
      >
        <Icon
          as={LuCircleAlert}
          boxSize="3.5"
          color="status.errorStrong"
          aria-hidden="true"
          flexShrink={0}
          mt="0.5"
        />
        <Text fontSize="sm" color="fg.default" lineHeight="short">
          {outcome.error}
        </Text>
      </HStack>
    );
  }
  if (outcome.feedback) {
    return (
      <Box role="status" data-testid={`${testIdPrefix}-feedback`} mt={1}>
        <Text fontSize="xs" color="fg.muted">
          {outcome.feedback}
        </Text>
      </Box>
    );
  }
  return null;
};

interface ColorRowProps {
  label: string;
  value: string;
  hasOverride: boolean;
  resetLabel: string;
  resetTestId: string;
  outcome: RowOutcome;
  onChange: (val: string) => void;
  onReset: () => void;
}

const ColorRow: React.FC<ColorRowProps> = ({
  label,
  value,
  hasOverride,
  resetLabel,
  resetTestId,
  outcome,
  onChange,
  onReset,
}) => (
  <Box>
    <HStack justify="space-between" gap={3}>
      <Text fontSize="sm" color="var(--text-primary)" minW="80px">
        {label}
      </Text>
      <HStack gap={2} flex={1} justify="flex-end">
        {/* Color swatch — click opens native color picker.
            `_focusWithin` draws a token ring around the swatch so the opacity-0 native
            color input has a visible focus indicator (AC5 a11y / R-5). */}
        <Box
          position="relative"
          w="36px"
          h="28px"
          borderRadius="md"
          overflow="hidden"
          border="1px solid"
          borderColor="var(--border-color)"
          flexShrink={0}
          cursor="pointer"
          title={`Pick ${label} color`}
          _focusWithin={{ boxShadow: '0 0 0 2px var(--accent-primary)' }}
        >
          <Box position="absolute" inset={0} bg={value} />
          <chakra.input
            type="color"
            aria-label={`${label} color`}
            position="absolute"
            inset={0}
            opacity={0}
            w="full"
            h="full"
            cursor="pointer"
            value={value}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          />
        </Box>

        {/* Hex display field — read-only, updated by color picker */}
        <chakra.input
          value={value}
          readOnly
          fontFamily="mono"
          fontSize="xs"
          w="88px"
          px={2}
          py={1}
          borderRadius="md"
          border="1px solid"
          borderColor="var(--border-color)"
          bg="var(--card-bg)"
          color="var(--text-primary)"
          cursor="default"
          _focus={{ outline: 'none' }}
        />

        {/* Reset this row's override (disabled at default — recognition over recall) */}
        <Box flexShrink={0}>
          <SettingsResetButton
            label={resetLabel}
            testId={resetTestId}
            disabled={!hasOverride}
            onReset={onReset}
          />
        </Box>
      </HStack>
    </HStack>
    <RowOutcomeMessages outcome={outcome} testIdPrefix={resetTestId} />
  </Box>
);

// ── ThemePresetAffordance ──────────────────────────────────────────────────────

export interface ThemePresetAffordanceProps {
  /** Divergence present (`dirtyCount > 0 && activePreset !== null`). */
  readonly open: boolean;
  readonly presetName: string;
  readonly dirtyCount: number;
  /** Save-as-new-preset write status. */
  readonly status: SettingsWriteStatus;
  readonly error: string | null;
  readonly onSave: (name: string) => void;
  readonly onDiscard: () => void;
}

/**
 * ThemePresetAffordance — the NON-BLOCKING inline replacement for the retired
 * blocking `NewPresetPrompt` (Spec #3488 ST-3). A `role="region"` block inside
 * the Theme Presets group: no `Dialog.Root`, no backdrop, no focus trap — the
 * preset selector stays operable and changing the preset applies immediately.
 * Returns `null` when `!open`.
 */
export const ThemePresetAffordance: React.FC<ThemePresetAffordanceProps> = ({
  open,
  presetName,
  dirtyCount,
  status,
  error,
  onSave,
  onDiscard,
}) => {
  const [name, setName] = useState('');
  const errorId = useId();
  const saving = status === 'saving';
  const hasError = status === 'error' && typeof error === 'string' && error.length > 0;

  // A closed affordance starts fresh: never carry a stale name into the next divergence.
  useEffect(() => {
    if (!open) setName('');
  }, [open]);

  if (!open) return null;

  const countText =
    dirtyCount === 1
      ? `1 colour differs from ${presetName}.`
      : `${dirtyCount} colours differ from ${presetName}.`;

  return (
    <Box
      role="region"
      aria-label="Unsaved preset changes"
      data-testid="theme-preset-affordance"
      bg="bg.subtle"
      border="1px solid"
      borderColor="border.subtle"
      borderRadius="md"
      p={3}
      mt={3}
      transition="opacity 150ms ease, transform 150ms ease"
      _motionReduce={{ transition: 'none', animation: 'none' }}
    >
      <VStack gap={2} align="stretch">
        <Text role="status" data-testid="theme-preset-affordance-count" fontSize="sm" color="fg.default">
          {countText}
        </Text>
        <Input
          size="sm"
          borderRadius="md"
          aria-label="New preset name"
          data-testid="theme-preset-affordance-name"
          aria-invalid={hasError ? true : undefined}
          aria-describedby={hasError ? errorId : undefined}
          value={name}
          disabled={saving}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
        />
        <HStack gap={2}>
          <Button
            type="button"
            size="sm"
            minH="32px"
            data-testid="theme-preset-affordance-save"
            disabled={name.trim().length === 0 || saving}
            loading={saving}
            onClick={() => onSave(name.trim())}
          >
            Save as new preset
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            minH="32px"
            data-testid="theme-preset-affordance-discard"
            disabled={saving}
            onClick={onDiscard}
          >
            Discard
          </Button>
        </HStack>
        {hasError ? (
          <HStack
            role="alert"
            id={errorId}
            data-testid="theme-preset-affordance-error"
            gap={2}
            align="flex-start"
          >
            <Icon
              as={LuCircleAlert}
              boxSize="3.5"
              color="status.errorStrong"
              aria-hidden="true"
              flexShrink={0}
              mt="0.5"
            />
            <Text fontSize="sm" color="fg.default" lineHeight="short">
              {error}
            </Text>
          </HStack>
        ) : null}
      </VStack>
    </Box>
  );
};

// ── Main component ─────────────────────────────────────────────────────────────

export const ThemingSettings: React.FC = () => {
  const {
    theme,
    overrides,
    setOverride,
    clearOverrides,
    selectedPreset,
    setPreset,
    resetTheme,
    getPreset,
    createUserPresetFromCurrent,
  } = useTheme();

  // Resolve the active preset through the provider's `getPreset` (user first, then
  // built-in) — the SAME resolver the provider uses for `activePreset`, so the
  // inputs stay in lockstep with the applied preset. A stale/unmatched id resolves
  // to null → base theme (AC3, #2758 clamp preserved).
  const activePreset = getPreset(selectedPreset);

  // One controller drives the per-row resets, the section reset and the inline
  // preset save so every Theming write reports Saving… / Saved / verbatim error
  // at its control and in `theme-settings-status`.
  const themeWrite = useSettingsWrite();

  // R-2 (AC2): resolve the INPUT to the effective `override ?? preset ?? base` value.
  // `override` still wins; a preset token (or the base value when the preset omits it)
  // feeds `toHex`/`matchFont` so the visible control value matches the selected preset.
  // `activePreset?.colors?.[key]` guards the index against `undefined` when no preset is
  // selected (Default/None or Reset → selectedPreset === ''), so the base fall-back
  // renders instead of crashing the editor.
  const colorValue = (key: ColorKey): string =>
    toHex(
      overrides[key]
        ?? (activePreset?.colors as Partial<ThemeOverrides> | undefined)?.[key]
        ?? theme.colors[THEME_COLOR_MAP[key]],
      theme.colors.textSecondary,
    );

  const fontValue = (key: FontKey): string =>
    matchFont(
      (overrides[key] as string)
        ?? (activePreset?.colors as Partial<ThemeOverrides> | undefined)?.[key]
        ?? (theme.colors as Record<FontKey, string>)[key],
    );

  // ── Dirty-token tracking (R-3.2) ──────────────────────────────────────────────
  // Track the tokens the user has actively edited while a preset is selected. A
  // token is "dirty" only on a TRUE divergence: the edited value !== the preset's
  // token value (base when the preset omits it). "Default / None" (no preset) never
  // marks a token dirty — there is no preset to diverge from, and no affordance.
  const [dirtyTokens, setDirtyTokens] = useState<Set<keyof ThemeOverrides>>(new Set());

  // Preset token value for a given key: the preset's literal, else the base value
  // (matching the engine's `override ?? preset ?? base` truthy fall-through). The
  // optional `?.colors?.[key]` guards against `undefined` when no preset is selected.
  const presetValueOf = (key: keyof ThemeOverrides): string =>
    (activePreset?.colors as Partial<ThemeOverrides> | undefined)?.[key]
      ?? (theme.colors as Record<keyof ThemeOverrides, string>)[key];

  const updateDirtyTokens = (key: keyof ThemeOverrides, nextValue: string) => {
    if (!activePreset) return; // no preset → plain override, never dirty (AC3 negative)
    const presetValue = presetValueOf(key);
    const diverges = Boolean(nextValue) && nextValue !== presetValue;
    setDirtyTokens((prev) => {
      if (diverges === prev.has(key)) return prev;
      const next = new Set(prev);
      if (diverges) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const handleColorChange = (key: ColorKey, val: string) => {
    void setOverride(key, val);
    updateDirtyTokens(key, val);
  };

  const handleFontChange = (key: FontKey, val: string) => {
    void setOverride(key, val);
    updateDirtyTokens(key, val);
  };

  // A preset switch (or a reset) is a context change — clear the dirty set, so the
  // inline affordance closes immediately (R-3.2).
  useEffect(() => {
    setDirtyTokens(new Set());
  }, [selectedPreset]);

  const dirtyCount = dirtyTokens.size;
  const affordanceOpen = dirtyCount > 0 && activePreset !== null;

  // ── Row-local write outcomes ──────────────────────────────────────────────────
  const rowOutcome = (key: keyof ThemeOverrides): RowOutcome => {
    const source = `theme-reset-${key}`;
    if (themeWrite.source !== source) return {};
    if (themeWrite.status === 'saving') return { feedback: SETTINGS_SAVING_FEEDBACK };
    if (themeWrite.status === 'saved') return { feedback: SETTINGS_SAVED_FEEDBACK };
    if (themeWrite.status === 'error' && themeWrite.error) {
      return { error: settingsWriteErrorText(themeWrite.error) };
    }
    return {};
  };

  const themeResetOutcome: RowOutcome = (() => {
    if (themeWrite.source !== THEME_RESET_SOURCE) return {};
    if (themeWrite.status === 'saving') return { feedback: SETTINGS_SAVING_FEEDBACK };
    if (themeWrite.status === 'saved') return { feedback: SETTINGS_SAVED_FEEDBACK };
    if (themeWrite.status === 'error' && themeWrite.error) {
      return { error: settingsWriteErrorText(themeWrite.error) };
    }
    return {};
  })();

  // Accessible name is datum-bound (G-475): clearing the override restores the
  // selected preset's value when one is selected, else the base default.
  const resetLabelFor = (rowLabel: string): string =>
    activePreset ? `Reset ${rowLabel} to ${activePreset.name}` : `Reset ${rowLabel} to default`;

  // ── Per-row reset (R-1.1, R-1.3) ──────────────────────────────────────────────
  const handleRowReset = (key: keyof ThemeOverrides) => {
    const previous = overrides[key];
    let invoked = false;
    void themeWrite
      .run(async () => {
        invoked = true;
        return setOverride(key, '');
      }, `theme-reset-${key}`)
      .then((result) => {
        if (result.ok) {
          setDirtyTokens((prev) => {
            if (!prev.has(key)) return prev;
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        } else if (invoked && previous) {
          // A real (non-lever) write failure: the optimistic setter already
          // removed the override from local state — restore the previous value
          // so a failed reset never silently loses the user's edit (R-1.3).
          void setOverride(key, previous);
        }
      });
  };

  // ── Section reset (R-1.2, R-2.1, R-2.3) ───────────────────────────────────────
  const handleResetDefaults = () => {
    const previousPreset = selectedPreset;
    const previousOverrides = overrides;
    let invoked = false;
    void themeWrite
      .run(async () => {
        invoked = true;
        return resetTheme();
      }, THEME_RESET_SOURCE)
      .then((result) => {
        if (result.ok) {
          setDirtyTokens(new Set());
        } else if (invoked) {
          // Restore the visible non-default values after a real write failure.
          if (previousPreset) void setPreset(previousPreset);
          for (const [key, value] of Object.entries(previousOverrides)) {
            if (value) void setOverride(key as keyof ThemeOverrides, value);
          }
        }
      });
  };

  // ── Inline preset affordance write paths (R-3.2) ──────────────────────────────
  // Discard: revert ALL dirty tokens back to the preset in ONE composed write
  // (avoids the stale-closure batch bug where a forEach loop leaves N-1 keys).
  const handleDiscard = () => {
    if (dirtyTokens.size > 0) void clearOverrides([...dirtyTokens]);
    setDirtyTokens(new Set());
  };

  // Save: persist the current effective palette as a new user preset (the provider
  // captures `override ?? preset ?? base`, selects it, and clears overrides). On
  // success the dirty state clears and the affordance closes.
  const handleSave = (name: string) => {
    void themeWrite
      .run(() => createUserPresetFromCurrent(name), PRESET_SAVE_SOURCE)
      .then((result) => {
        if (result.ok) setDirtyTokens(new Set());
      });
  };

  const presetSaveActive = themeWrite.source === PRESET_SAVE_SOURCE;
  const presetSaveStatus: SettingsWriteStatus = presetSaveActive ? themeWrite.status : 'idle';
  const presetSaveError =
    presetSaveActive && themeWrite.error ? settingsWriteErrorText(themeWrite.error) : null;

  const liveMessage =
    themeWrite.status === 'error' && themeWrite.error
      ? settingsWriteErrorText(themeWrite.error)
      : themeWrite.status === 'saving'
        ? SETTINGS_SAVING_FEEDBACK
        : themeWrite.status === 'saved'
          ? SETTINGS_SAVED_FEEDBACK
          : null;
  const liveTone: 'status' | 'alert' = themeWrite.status === 'error' ? 'alert' : 'status';

  const hasAnyOverride = (Object.keys(overrides) as (keyof ThemeOverrides)[]).some((k) => !!overrides[k]);

  return (
    <Box p={6}>
      <VStack gap={6} align="stretch">

        {/* ── Theme Presets ───────────────────────────── */}
        <Box>
          <SectionLabel>Theme Presets</SectionLabel>
          <ThemePresetSelector />
          <ThemePresetAffordance
            open={affordanceOpen}
            presetName={activePreset?.name ?? ''}
            dirtyCount={dirtyCount}
            status={presetSaveStatus}
            error={presetSaveError}
            onSave={handleSave}
            onDiscard={handleDiscard}
          />
        </Box>

        {/* ── Accent Colors ──────────────────────────── */}
        <Box>
          <SectionLabel>Accent Colors</SectionLabel>
          <VStack gap={3} align="stretch">
            {ACCENT_ROWS.map(({ label, resetLabel, key }) => (
              <ColorRow
                key={key}
                label={label}
                value={colorValue(key)}
                hasOverride={!!overrides[key]}
                resetLabel={resetLabelFor(resetLabel)}
                resetTestId={`theme-reset-${key}`}
                outcome={rowOutcome(key)}
                onChange={(val) => handleColorChange(key, val)}
                onReset={() => handleRowReset(key)}
              />
            ))}
          </VStack>
        </Box>

        {/* ── Backgrounds ────────────────────────────── */}
        <Box>
          <SectionLabel>Backgrounds</SectionLabel>
          <VStack gap={3} align="stretch">
            {BG_ROWS.map(({ label, resetLabel, key }) => (
              <ColorRow
                key={key}
                label={label}
                value={colorValue(key)}
                hasOverride={!!overrides[key]}
                resetLabel={resetLabelFor(resetLabel)}
                resetTestId={`theme-reset-${key}`}
                outcome={rowOutcome(key)}
                onChange={(val) => handleColorChange(key, val)}
                onReset={() => handleRowReset(key)}
              />
            ))}
          </VStack>
        </Box>

        {/* ── Text ───────────────────────────────────── */}
        <Box>
          <SectionLabel>Text</SectionLabel>
          <VStack gap={3} align="stretch">
            {TEXT_ROWS.map(({ label, resetLabel, key }) => (
              <ColorRow
                key={key}
                label={label}
                value={colorValue(key)}
                hasOverride={!!overrides[key]}
                resetLabel={resetLabelFor(resetLabel)}
                resetTestId={`theme-reset-${key}`}
                outcome={rowOutcome(key)}
                onChange={(val) => handleColorChange(key, val)}
                onReset={() => handleRowReset(key)}
              />
            ))}
          </VStack>
        </Box>

        {/* ── Status ─────────────────────────────────── */}
        <Box>
          <SectionLabel>Status</SectionLabel>
          <VStack gap={3} align="stretch">
            {STATUS_ROWS.map(({ label, resetLabel, key }) => (
              <ColorRow
                key={key}
                label={label}
                value={colorValue(key)}
                hasOverride={!!overrides[key]}
                resetLabel={resetLabelFor(resetLabel)}
                resetTestId={`theme-reset-${key}`}
                outcome={rowOutcome(key)}
                onChange={(val) => handleColorChange(key, val)}
                onReset={() => handleRowReset(key)}
              />
            ))}
          </VStack>
        </Box>

        {/* ── Fonts ──────────────────────────────────── */}
        <Box>
          <SectionLabel>Fonts</SectionLabel>
          <VStack gap={3} align="stretch">
            {FONT_ROWS.map(({ label, resetLabel, key }) => (
              <Box key={key}>
                <HStack justify="space-between" align="center" gap={2} mb={1}>
                  <Text fontSize="xs" color="var(--text-secondary)">
                    {label}
                  </Text>
                  <SettingsResetButton
                    label={resetLabelFor(resetLabel)}
                    testId={`theme-reset-${key}`}
                    disabled={!overrides[key]}
                    onReset={() => handleRowReset(key)}
                  />
                </HStack>
                <chakra.select
                  {...selectStyles}
                  value={fontValue(key)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handleFontChange(key, e.target.value)}
                >
                  {FONT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </chakra.select>
                <RowOutcomeMessages outcome={rowOutcome(key)} testIdPrefix={`theme-reset-${key}`} />
              </Box>
            ))}
          </VStack>
        </Box>

        {/* ── Section reset (confirmed, reversible — no acknowledgement) ── */}
        {(hasAnyOverride || selectedPreset !== '') && (
          <Box pt={2} borderTop="1px solid" borderColor="var(--border-color)">
            <VStack align="flex-start" gap={1}>
              <SettingsResetButton
                variant="text"
                label="Reset to theme defaults"
                testId="theme-reset-defaults"
                confirmLabel="Reset theme defaults"
                confirmMessage="This clears your selected preset and every colour and font override, restoring the base theme."
                onReset={handleResetDefaults}
              />
              <RowOutcomeMessages outcome={themeResetOutcome} testIdPrefix="theme-reset-defaults" />
            </VStack>
          </Box>
        )}

      </VStack>

      <SettingsStatusRegion testId="theme-settings-status" tone={liveTone} message={liveMessage} />
    </Box>
  );
};

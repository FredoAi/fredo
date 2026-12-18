/**
 * Spec #3488 ST-3 — Appearance → Theming reset affordances + inline preset
 * affordance functional suite (QA rows Q-3, Q-5, Q-7, Q-12–Q-18; R-1.1–R-1.3,
 * R-2.1–R-2.4, R-3.1, R-3.2, R-3.4).
 *
 * Covers the reworked Theming pane end-to-end through the real `ThemeProvider`
 * + `settingsService` (the Tauri bridge is mocked at `adapterBridge` with a
 * database map, mirroring the Telemetry functional suite):
 *  - per-row `SettingsResetButton` (`theme-reset-<key>`): disabled without an
 *    override, datum-bound accessible name (`Reset Accent Primary to Light
 *    Default` / `Reset Accent Primary to default`), reset through
 *    `setOverride(key, '')` with `Saving…` → `Saved` or the verbatim
 *    `role="alert"` failure at the row, announced in `theme-settings-status`;
 *  - the confirmed, reversible "Reset to theme defaults" section reset
 *    (`theme-reset-defaults`, shared `settings-reset-dialog`, no ack),
 *    clearing BOTH `Fredo_theme_preset` and `Fredo_theme_overrides`;
 *  - `ThemePresetAffordance`: a non-blocking inline `role="region"` (never a
 *    dialog / focus trap), count line, name input, Save/Discard, `role="alert"`
 *    error, preset switch applies immediately and clears it, no affordance
 *    without a selected preset;
 *  - the G-275 failed-write lever (`window.__fredoForceFailSettingWrite` — set,
 *    a SEPARATE probe assertion, drive, clear; swept in shared teardown).
 */

import React from 'react';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { SETTINGS_WRITE_FAIL_GLOBAL } from '@/applications/settings/useSettingsWrite';
import { ThemeProvider } from '@/app/providers/ThemeProvider';
import { ThemingSettings, ThemePresetAffordance } from '../components/ThemingSettings';

const PROBE = 'forced settings write failure probe-3488';
const PROBE_ERROR_TEXT = `Couldn't save this setting: ${PROBE}`;

const db = new Map<string, string>();
const saved: Array<{ key: string; value: string }> = [];
let readCount = 0;
let saveGate: Promise<void> | null = null;

const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
  if (command === 'get_setting') {
    readCount += 1;
    const key = String(args?.key ?? '');
    return db.has(key) ? db.get(key) : null;
  }
  if (command === 'save_setting') {
    if (saveGate) await saveGate;
    const key = String(args?.key ?? '');
    const value = String(args?.value ?? '');
    saved.push({ key, value });
    db.set(key, value);
    return 'ok';
  }
  return undefined;
});

function leverWindow(): Record<string, unknown> {
  return window as unknown as Record<string, unknown>;
}

function setLeverAndProbe(): void {
  leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL] = PROBE;
  // SEPARATE probe assertion BEFORE driving — a probe that does not return the
  // string is a failed drive, never a PASS.
  expect(
    `${typeof leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL]}:${String(
      leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL],
    )}`,
  ).toBe(`string:${PROBE}`);
}

function clearLever(): void {
  delete leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL];
}

async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 40; i += 1) {
      await Promise.resolve();
    }
  });
}

function seedPreset(presetId: string, overrides: Record<string, string> = {}): void {
  db.set('Fredo_theme_preset', presetId);
  db.set('Fredo_theme_overrides', JSON.stringify(overrides));
  db.set('Fredo_user_presets', JSON.stringify([]));
}

function renderTheming() {
  return renderWithChakra(
    <ThemeProvider>
      <ThemingSettings />
    </ThemeProvider>,
  );
}

/** Wait until the ThemeProvider's three persisted reads have resolved + flushed. */
async function waitForReads(): Promise<void> {
  await waitFor(() => expect(readCount).toBeGreaterThanOrEqual(3));
  await flushAsync();
}

/** The native colour inputs in render order (accent 0-2, bg 3-5, text 6-7, status 8-11). */
function colorInput(index: number): HTMLInputElement {
  const inputs = document.querySelectorAll<HTMLInputElement>('input[type="color"]');
  const input = inputs[index];
  if (!input) throw new Error(`no color input at index ${index} (found ${inputs.length})`);
  return input;
}

function presetSelect(): HTMLSelectElement {
  return screen.getByLabelText('Theme presets') as HTMLSelectElement;
}

function persistedOverrides(): Record<string, string> {
  return JSON.parse(db.get('Fredo_theme_overrides') ?? '{}') as Record<string, string>;
}

/** The read-only hex display fields in render order (one per colour row). */
function hexField(index: number): HTMLInputElement {
  const fields = document.querySelectorAll<HTMLInputElement>('input[readonly]');
  const field = fields[index];
  if (!field) throw new Error(`no readonly hex field at index ${index} (found ${fields.length})`);
  return field;
}

function persistedUserPresets(): Array<{
  id: string;
  name: string;
  colors: Record<string, string>;
}> {
  return JSON.parse(db.get('Fredo_user_presets') ?? '[]') as Array<{
    id: string;
    name: string;
    colors: Record<string, string>;
  }>;
}

const ALL_ROW_KEYS = [
  'accentPrimary', 'accentSecondary', 'borderColor',
  'bodyBg', 'cardBg', 'headerBg',
  'textPrimary', 'textSecondary',
  'statusSuccess', 'statusWarning', 'statusError', 'statusInfo',
  'fontPrimary', 'fontSecondary', 'fontBase',
] as const;

beforeEach(() => {
  db.clear();
  saved.length = 0;
  readCount = 0;
  saveGate = null;
  localStorage.clear();
  invoke.mockClear();
  adapterBridge.setInvoke(invoke as never);
});

afterEach(() => {
  // Shared teardown sweep: the G-275 lever marker and every mutable fixture reset
  // so a leftover marker can never redden a later pin (G-565).
  clearLever();
  cleanup();
  adapterBridge.setInvoke(undefined as never);
  localStorage.clear();
  document.documentElement.removeAttribute('style');
  document.body.removeAttribute('style');
  vi.clearAllMocks();
});

// ── Per-row resets (R-1.1, R-1.3) ────────────────────────────────────────────

describe('#3488 ST-3 — Theming per-row resets (R-1.1, Q-3)', () => {
  it('renders a per-row reset for every colour and font row — disabled without an override, datum-bound name when a preset is selected', async () => {
    seedPreset('light-default', { accentPrimary: '#123456' });
    renderTheming();
    await waitForReads();

    for (const key of ALL_ROW_KEYS) {
      expect(screen.getByTestId(`theme-reset-${key}`)).toBeInTheDocument();
    }

    // The row WITH an override is enabled; its name/title name the selected preset (G-475).
    const accentReset = screen.getByTestId('theme-reset-accentPrimary');
    expect(accentReset).toBeEnabled();
    expect(accentReset).toHaveAttribute('aria-label', 'Reset Accent Primary to Light Default');
    expect(accentReset).toHaveAttribute('title', 'Reset Accent Primary to Light Default');

    // Rows without an override stay rendered but disabled, still named to the preset.
    const secondaryReset = screen.getByTestId('theme-reset-accentSecondary');
    expect(secondaryReset).toBeDisabled();
    expect(secondaryReset).toHaveAttribute('aria-label', 'Reset Accent Secondary to Light Default');

    const fontReset = screen.getByTestId('theme-reset-fontPrimary');
    expect(fontReset).toBeDisabled();
    expect(fontReset).toHaveAttribute('aria-label', 'Reset Font Heading to Light Default');
  });

  it('binds the accessible name to "default" when no preset is selected', async () => {
    seedPreset('', { accentPrimary: '#123456' });
    renderTheming();
    await waitForReads();

    const accentReset = screen.getByTestId('theme-reset-accentPrimary');
    expect(accentReset).toBeEnabled();
    expect(accentReset).toHaveAttribute('aria-label', 'Reset Accent Primary to default');
    expect(accentReset).toHaveAttribute('title', 'Reset Accent Primary to default');
  });

  it('per-row reset clears the override through the persistence path, shows Saving… then Saved at the row, announces it, and leaves other overrides untouched', async () => {
    seedPreset('light-default', { accentPrimary: '#123456', accentSecondary: '#654321' });
    renderTheming();
    await waitForReads();

    let release!: () => void;
    saveGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    fireEvent.click(screen.getByTestId('theme-reset-accentPrimary'));
    await flushAsync();

    // In flight: Saving… at the row and in the section live region.
    expect(screen.getByTestId('theme-reset-accentPrimary-feedback')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('theme-reset-accentPrimary-feedback')).toHaveTextContent('Saving…');
    expect(screen.getByTestId('theme-settings-status')).toHaveTextContent('Saving…');

    saveGate = null;
    release();
    await flushAsync();

    expect(screen.getByTestId('theme-reset-accentPrimary-feedback')).toHaveTextContent('Saved');
    expect(screen.getByTestId('theme-settings-status')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('theme-settings-status')).toHaveTextContent('Saved');

    // Persisted through the SAME path as a normal edit — other overrides untouched.
    expect(persistedOverrides()).toEqual({ accentSecondary: '#654321' });
    expect(saved).toContainEqual({
      key: 'Fredo_theme_overrides',
      value: JSON.stringify({ accentSecondary: '#654321' }),
    });

    // The row returns to the selected preset's value; the reset is disabled again.
    expect(colorInput(0).value).toBe('#00d1d1');
    expect(screen.getByTestId('theme-reset-accentPrimary')).toBeDisabled();
    expect(screen.getByTestId('theme-reset-accentSecondary')).toBeEnabled();
  });

  it('a failed per-row reset (G-275 lever) keeps the override visible, renders the verbatim role="alert" error at the row, announces tone=alert, and re-drives to Saved after clearing the lever', async () => {
    seedPreset('light-default', { accentPrimary: '#123456' });
    renderTheming();
    await waitForReads();

    setLeverAndProbe();
    fireEvent.click(screen.getByTestId('theme-reset-accentPrimary'));
    await flushAsync();

    const rowError = screen.getByTestId('theme-reset-accentPrimary-error');
    expect(rowError).toHaveAttribute('role', 'alert');
    expect(rowError).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(screen.queryByTestId('theme-reset-accentPrimary-feedback')).toBeNull();

    // The non-default value stays visible; the persisted override is unchanged.
    expect(colorInput(0).value).toBe('#123456');
    expect(persistedOverrides()).toEqual({ accentPrimary: '#123456' });
    expect(saved).toHaveLength(0);

    const status = screen.getByTestId('theme-settings-status');
    expect(status).toHaveAttribute('role', 'alert');
    expect(status).toHaveAttribute('aria-live', 'assertive');
    expect(status).toHaveTextContent(PROBE_ERROR_TEXT);

    // Clear the lever and re-drive → succeeds and clears the error.
    clearLever();
    fireEvent.click(screen.getByTestId('theme-reset-accentPrimary'));
    await flushAsync();

    expect(screen.queryByTestId('theme-reset-accentPrimary-error')).toBeNull();
    expect(screen.getByTestId('theme-reset-accentPrimary-feedback')).toHaveTextContent('Saved');
    expect(screen.getByTestId('theme-settings-status')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('theme-settings-status')).toHaveTextContent('Saved');
    expect(persistedOverrides()).toEqual({});
    expect(colorInput(0).value).toBe('#00d1d1');
  });
});

// ── Token change routed through the write controller (ST2-1) ─────────────────

describe('#3496 ST2-1 — token changes route through the shipped write controller (A1.5/A3.1)', () => {
  it('a colour token change routes through the controller: the NEW value shows while the slot reads Saving…, then Saved (immediacy preserved)', async () => {
    seedPreset('light-default', {});
    renderTheming();
    await waitForReads();

    let release!: () => void;
    saveGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    fireEvent.change(colorInput(0), { target: { value: '#ff0000' } });
    await flushAsync();

    // Immediacy (green–green): the local override sets synchronously, so the visible
    // hex shows the NEW value WHILE the row slot reads Saving… (the write is gated).
    expect(hexField(0).value).toBe('#ff0000');
    expect(screen.getByTestId('theme-reset-accentPrimary-feedback')).toHaveTextContent('Saving…');
    expect(screen.getByTestId('theme-settings-status')).toHaveTextContent('Saving…');

    saveGate = null;
    release();
    await flushAsync();

    expect(screen.getByTestId('theme-reset-accentPrimary-feedback')).toHaveTextContent('Saved');
    expect(screen.getByTestId('theme-settings-status')).toHaveTextContent('Saved');
    expect(persistedOverrides()).toEqual({ accentPrimary: '#ff0000' });
  });

  it('a failed colour token change (G-275 lever) renders the verbatim role="alert" error at the row and never Saved', async () => {
    seedPreset('light-default', {});
    renderTheming();
    await waitForReads();

    setLeverAndProbe();
    fireEvent.change(colorInput(0), { target: { value: '#ff0000' } });
    await flushAsync();

    const rowError = screen.getByTestId('theme-reset-accentPrimary-error');
    expect(rowError).toHaveAttribute('role', 'alert');
    expect(rowError).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(screen.queryByTestId('theme-reset-accentPrimary-feedback')).toBeNull();
    // Nothing persisted while the lever short-circuits the write.
    expect(persistedOverrides()).toEqual({});
    expect(saved).toHaveLength(0);

    const status = screen.getByTestId('theme-settings-status');
    expect(status).toHaveAttribute('role', 'alert');
    expect(status).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(status.textContent).not.toContain('Saved');
  });

  it('a font token change routes through the controller too (handleFontChange): a failed write renders the row error', async () => {
    seedPreset('light-default', {});
    renderTheming();
    await waitForReads();

    setLeverAndProbe();
    // The font rows live inside the collapsed "Advanced" disclosure — open it first.
    fireEvent.click(screen.getByTestId('appearance-advanced-trigger'));
    await flushAsync();
    fireEvent.change(screen.getByRole('combobox', { name: 'Heading' }), {
      target: { value: "'Orbitron', sans-serif" },
    });
    await flushAsync();

    const rowError = screen.getByTestId('theme-reset-fontPrimary-error');
    expect(rowError).toHaveAttribute('role', 'alert');
    expect(rowError).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(screen.queryByTestId('theme-reset-fontPrimary-feedback')).toBeNull();
    expect(persistedOverrides()).toEqual({});
  });
});

// ── Section reset (R-1.2, R-2.1–R-2.4) ───────────────────────────────────────

describe('#3488 ST-3 — Reset to theme defaults section reset (R-1.2, R-2.1–R-2.4, Q-5, Q-12–Q-15)', () => {
  it('renders only when an override or a preset is selected (existing condition)', async () => {
    db.set('Fredo_theme_preset', '');
    db.set('Fredo_theme_overrides', '{}');
    db.set('Fredo_user_presets', '[]');
    const first = renderTheming();
    await waitForReads();
    expect(screen.queryByTestId('theme-reset-defaults')).toBeNull();
    first.unmount();

    readCount = 0;
    seedPreset('light-default', {});
    renderTheming();
    await waitFor(() => expect(screen.getByTestId('theme-reset-defaults')).toBeInTheDocument());
    expect(screen.getByTestId('theme-reset-defaults')).toHaveTextContent('Reset to theme defaults');
  });

  it('confirms via the shared reversible alertdialog (no ack), cancel performs no change, and confirm clears BOTH persisted keys and announces Saved', async () => {
    seedPreset('light-default', { accentPrimary: '#123456' });
    renderTheming();
    await waitForReads();

    const trigger = screen.getByTestId('theme-reset-defaults');
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'settings-reset-dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent('Reset theme defaults');
    expect(dialog).toHaveTextContent(
      'This clears your selected preset and every colour and font override, restoring the base theme.',
    );
    // Reversible → no acknowledgement checkbox and confirm enabled immediately.
    expect(screen.queryByTestId('settings-reset-ack')).toBeNull();
    expect(screen.getByTestId('settings-reset-confirm')).not.toBeDisabled();
    // Initial focus lands on Cancel.
    await waitFor(() => expect(screen.getByTestId('settings-reset-cancel')).toHaveFocus());

    // Cancel performs NO write and returns focus to the trigger.
    fireEvent.click(screen.getByTestId('settings-reset-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(saved).toHaveLength(0);
    expect(db.get('Fredo_theme_preset')).toBe('light-default');
    expect(persistedOverrides()).toEqual({ accentPrimary: '#123456' });

    // Re-open and confirm → resetTheme runs once, clearing BOTH persisted keys.
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-reset-confirm'));
    await flushAsync();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    expect(db.get('Fredo_theme_preset')).toBe('');
    expect(persistedOverrides()).toEqual({});
    expect(saved).toEqual(
      expect.arrayContaining([
        { key: 'Fredo_theme_preset', value: '' },
        { key: 'Fredo_theme_overrides', value: '{}' },
      ]),
    );
    expect(saved.filter((entry) => entry.key === 'Fredo_theme_preset')).toHaveLength(1);
    expect(saved.filter((entry) => entry.key === 'Fredo_theme_overrides')).toHaveLength(1);

    // The live region announces Saved; the reset block is gone (back at defaults).
    expect(screen.getByTestId('theme-settings-status')).toHaveTextContent('Saved');
    expect(screen.queryByTestId('theme-reset-defaults')).toBeNull();
    expect(presetSelect().value).toBe('');
  });

  it('a failed section reset (G-275 lever) keeps the preset + overrides visible, renders the verbatim error at the control with tone=alert, and re-drives after clearing the lever', async () => {
    seedPreset('light-default', { accentPrimary: '#123456' });
    renderTheming();
    await waitForReads();

    setLeverAndProbe();
    fireEvent.click(screen.getByTestId('theme-reset-defaults'));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-reset-confirm'));
    await flushAsync();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    const resetError = screen.getByTestId('theme-reset-defaults-error');
    expect(resetError).toHaveAttribute('role', 'alert');
    expect(resetError).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(screen.queryByTestId('theme-reset-defaults-feedback')).toBeNull();

    const status = screen.getByTestId('theme-settings-status');
    expect(status).toHaveAttribute('role', 'alert');
    expect(status).toHaveTextContent(PROBE_ERROR_TEXT);

    // Non-defaults stay visible; nothing was written (the lever short-circuits).
    expect(presetSelect().value).toBe('light-default');
    expect(colorInput(0).value).toBe('#123456');
    expect(db.get('Fredo_theme_preset')).toBe('light-default');
    expect(persistedOverrides()).toEqual({ accentPrimary: '#123456' });
    expect(saved).toHaveLength(0);

    clearLever();
    fireEvent.click(screen.getByTestId('theme-reset-defaults'));
    await screen.findByRole('alertdialog');
    fireEvent.click(await screen.findByTestId('settings-reset-confirm'));
    await flushAsync();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    expect(screen.getByTestId('theme-settings-status')).toHaveTextContent('Saved');
    expect(db.get('Fredo_theme_preset')).toBe('');
    expect(persistedOverrides()).toEqual({});
  });
});

// ── Inline preset affordance through ThemingSettings (R-3.2) ─────────────────

describe('#3488 ST-3 — inline ThemePresetAffordance via ThemingSettings (R-3.2, Q-17, Q-18)', () => {
  it('opens no affordance and no dialog when a token is edited without a selected preset', async () => {
    seedPreset('', {});
    renderTheming();
    await waitForReads();

    fireEvent.change(colorInput(0), { target: { value: '#ff0000' } });
    await flushAsync();

    expect(screen.queryByTestId('theme-preset-affordance')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    // The plain override still applied + persisted (no preset to diverge from).
    expect(persistedOverrides()).toEqual({ accentPrimary: '#ff0000' });
  });

  it('renders inline (role=region, never a dialog), reports the true divergence count, keeps the preset select enabled, and changing the preset applies immediately and clears it', async () => {
    seedPreset('light-default', {});
    renderTheming();
    await waitForReads();

    const select = presetSelect();
    expect(select).toBeEnabled();

    colorInput(0).focus();
    fireEvent.change(colorInput(0), { target: { value: '#ff0000' } });
    await flushAsync();

    const affordance = await screen.findByTestId('theme-preset-affordance');
    expect(affordance).toHaveAttribute('role', 'region');
    expect(affordance).toHaveAttribute('aria-label', 'Unsaved preset changes');
    // NOT a modal: zero dialogs / alertdialogs, no focus trap; the edited control keeps focus.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
    expect(colorInput(0)).toHaveFocus();
    // The retired blocking prompt never mounts.
    expect(screen.queryByText('Create a new preset?')).toBeNull();

    const count = screen.getByTestId('theme-preset-affordance-count');
    expect(count).toHaveAttribute('role', 'status');
    expect(count).toHaveTextContent('1 colour differs from Light Default.');
    expect(screen.getByTestId('theme-preset-affordance-name')).toHaveAttribute(
      'aria-label',
      'New preset name',
    );
    // The preset selector stays operable at all times.
    expect(select).toBeEnabled();

    // A second divergence updates the count line.
    fireEvent.change(colorInput(1), { target: { value: '#00ff00' } });
    await flushAsync();
    expect(screen.getByTestId('theme-preset-affordance-count')).toHaveTextContent(
      '2 colours differ from Light Default.',
    );

    // Restoring one token to the preset value removes it from the dirty set.
    fireEvent.change(colorInput(1), { target: { value: '#00a8a8' } });
    await flushAsync();
    expect(screen.getByTestId('theme-preset-affordance-count')).toHaveTextContent(
      '1 colour differs from Light Default.',
    );

    // Changing the preset applies immediately and clears the affordance while diverged.
    fireEvent.change(select, { target: { value: 'dark' } });
    await flushAsync();
    expect(select).toHaveValue('dark');
    expect(screen.queryByTestId('theme-preset-affordance')).toBeNull();
    expect(saved).toContainEqual({ key: 'Fredo_theme_preset', value: 'dark' });
  });

  it('closes the affordance when the edited token is restored to the preset value (zero divergence)', async () => {
    seedPreset('light-default', {});
    renderTheming();
    await waitForReads();

    fireEvent.change(colorInput(0), { target: { value: '#ff0000' } });
    await flushAsync();
    expect(screen.getByTestId('theme-preset-affordance')).toBeInTheDocument();

    fireEvent.change(colorInput(0), { target: { value: '#00d1d1' } });
    await flushAsync();
    expect(screen.queryByTestId('theme-preset-affordance')).toBeNull();
  });

  it('Save persists a user preset with the user- prefix, selects it, closes the affordance, and blank name keeps Save disabled with no invented error', async () => {
    seedPreset('light-default', {});
    renderTheming();
    await waitForReads();

    fireEvent.change(colorInput(0), { target: { value: '#ff0000' } });
    await flushAsync();

    const nameInput = screen.getByTestId('theme-preset-affordance-name');
    const saveButton = screen.getByTestId('theme-preset-affordance-save');
    // Blank (and whitespace-only) name keeps Save disabled with no invented error.
    expect(saveButton).toBeDisabled();
    expect(screen.queryByTestId('theme-preset-affordance-error')).toBeNull();
    fireEvent.change(nameInput, { target: { value: '   ' } });
    expect(saveButton).toBeDisabled();
    expect(screen.queryByTestId('theme-preset-affordance-error')).toBeNull();

    fireEvent.change(nameInput, { target: { value: 'My Red Preset' } });
    expect(saveButton).toBeEnabled();
    fireEvent.click(saveButton);
    await flushAsync();
    await waitFor(() => expect(screen.queryByTestId('theme-preset-affordance')).toBeNull());

    const presets = persistedUserPresets();
    expect(presets).toHaveLength(1);
    expect(presets[0].id).toMatch(/^user-/);
    expect(presets[0].name).toBe('My Red Preset');
    expect(presets[0].colors.accentPrimary).toBe('#ff0000');
    // The new user preset is selected + the overrides were cleared.
    expect(presetSelect().value).toBe(presets[0].id);
    expect(saved).toContainEqual({ key: 'Fredo_theme_preset', value: presets[0].id });
    expect(persistedOverrides()).toEqual({});
  });

  it('Discard reverts the dirty tokens to the selected preset, closes the affordance, and writes no user preset', async () => {
    seedPreset('light-default', { accentSecondary: '#222222' });
    renderTheming();
    await waitForReads();

    fireEvent.change(colorInput(0), { target: { value: '#ff0000' } });
    await flushAsync();
    expect(screen.getByTestId('theme-preset-affordance-count')).toHaveTextContent(
      '1 colour differs from Light Default.',
    );
    expect(screen.getByTestId('theme-preset-affordance-save')).toBeDisabled();

    fireEvent.click(screen.getByTestId('theme-preset-affordance-discard'));
    await flushAsync();

    expect(screen.queryByTestId('theme-preset-affordance')).toBeNull();
    // Only the dirty token was reverted; the pre-existing override is untouched.
    expect(persistedOverrides()).toEqual({ accentSecondary: '#222222' });
    expect(persistedUserPresets()).toEqual([]);
    expect(saved.some((entry) => entry.key === 'Fredo_user_presets')).toBe(false);
  });

  it('a failed save (G-275 lever) renders the verbatim role="alert" error, marks the input invalid, keeps the affordance open, and re-drives after clearing the lever', async () => {
    seedPreset('light-default', {});
    renderTheming();
    await waitForReads();

    fireEvent.change(colorInput(0), { target: { value: '#ff0000' } });
    await flushAsync();
    fireEvent.change(screen.getByTestId('theme-preset-affordance-name'), {
      target: { value: 'Broken Preset' },
    });
    const writesBefore = saved.length;

    setLeverAndProbe();
    fireEvent.click(screen.getByTestId('theme-preset-affordance-save'));
    await flushAsync();

    const errorLine = screen.getByTestId('theme-preset-affordance-error');
    expect(errorLine).toHaveAttribute('role', 'alert');
    expect(errorLine).toHaveTextContent(PROBE_ERROR_TEXT);
    // Affordance stays open; the input is invalid and described by the error line.
    expect(screen.getByTestId('theme-preset-affordance')).toBeInTheDocument();
    const nameInput = screen.getByTestId('theme-preset-affordance-name');
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput).toHaveAttribute('aria-describedby', errorLine.id);
    // Save / Discard are re-enabled after the failure settles.
    expect(screen.getByTestId('theme-preset-affordance-save')).toBeEnabled();
    expect(screen.getByTestId('theme-preset-affordance-discard')).toBeEnabled();
    // Nothing was written while the lever was set.
    expect(saved.length).toBe(writesBefore);
    expect(persistedUserPresets()).toEqual([]);

    clearLever();
    fireEvent.click(screen.getByTestId('theme-preset-affordance-save'));
    await flushAsync();
    await waitFor(() => expect(screen.queryByTestId('theme-preset-affordance')).toBeNull());

    expect(persistedUserPresets()).toHaveLength(1);
    expect(screen.getByTestId('theme-settings-status')).toHaveTextContent('Saved');
  });
});

// ── ThemePresetAffordance unit contract (exported component) ────────────────

describe('#3488 ST-3 — exported ThemePresetAffordance contract (R-3.2)', () => {
  it('returns null when closed (no region, no dialog)', () => {
    renderWithChakra(
      <ThemePresetAffordance
        open={false}
        presetName="Light Default"
        dirtyCount={2}
        status="idle"
        error={null}
        onSave={() => {}}
        onDiscard={() => {}}
      />,
    );
    expect(screen.queryByTestId('theme-preset-affordance')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Unsaved preset changes' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders the singular and plural count copy bound to dirtyCount / presetName', () => {
    const { rerender } = renderWithChakra(
      <ThemePresetAffordance
        open
        presetName="Light Default"
        dirtyCount={1}
        status="idle"
        error={null}
        onSave={() => {}}
        onDiscard={() => {}}
      />,
    );
    const count = screen.getByTestId('theme-preset-affordance-count');
    expect(count).toHaveAttribute('role', 'status');
    expect(count).toHaveTextContent('1 colour differs from Light Default.');

    rerender(
      <ThemePresetAffordance
        open
        presetName="Dark"
        dirtyCount={4}
        status="idle"
        error={null}
        onSave={() => {}}
        onDiscard={() => {}}
      />,
    );
    expect(screen.getByTestId('theme-preset-affordance-count')).toHaveTextContent(
      '4 colours differ from Dark.',
    );
  });

  it('disables the name input and both actions while saving', () => {
    renderWithChakra(
      <ThemePresetAffordance
        open
        presetName="Light Default"
        dirtyCount={1}
        status="saving"
        error={null}
        onSave={() => {}}
        onDiscard={() => {}}
      />,
    );
    expect(screen.getByTestId('theme-preset-affordance-name')).toBeDisabled();
    expect(screen.getByTestId('theme-preset-affordance-save')).toBeDisabled();
    expect(screen.getByTestId('theme-preset-affordance-discard')).toBeDisabled();
  });

  it('renders the role="alert" error only for status=error with non-empty error, wires aria-invalid/aria-describedby, and invokes the callbacks', () => {
    const onSave = vi.fn();
    const onDiscard = vi.fn();
    const { rerender } = renderWithChakra(
      <ThemePresetAffordance
        open
        presetName="Light Default"
        dirtyCount={1}
        status="saved"
        error="stale error"
        onSave={onSave}
        onDiscard={onDiscard}
      />,
    );
    expect(screen.queryByTestId('theme-preset-affordance-error')).toBeNull();
    expect(screen.getByTestId('theme-preset-affordance-name')).not.toHaveAttribute('aria-invalid');

    rerender(
      <ThemePresetAffordance
        open
        presetName="Light Default"
        dirtyCount={1}
        status="error"
        error="Couldn't save this setting: boom"
        onSave={onSave}
        onDiscard={onDiscard}
      />,
    );
    const errorLine = screen.getByTestId('theme-preset-affordance-error');
    expect(errorLine).toHaveAttribute('role', 'alert');
    expect(errorLine).toHaveTextContent("Couldn't save this setting: boom");
    const input = screen.getByTestId('theme-preset-affordance-name');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', errorLine.id);

    // Blank name keeps Save disabled; typing enables it and invokes onSave with the trimmed name.
    expect(screen.getByTestId('theme-preset-affordance-save')).toBeDisabled();
    fireEvent.change(input, { target: { value: '  Saved Preset  ' } });
    expect(screen.getByTestId('theme-preset-affordance-save')).toBeEnabled();
    fireEvent.click(screen.getByTestId('theme-preset-affordance-save'));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('Saved Preset');

    fireEvent.click(screen.getByTestId('theme-preset-affordance-discard'));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });
});

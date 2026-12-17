/**
 * Spec #3488 ST-3 — per-section state/status consistency integration suite
 * (R-3, QA rows Q-16, Q-17, Q-19, Q-20, Q-21, Q-22, Q-23).
 *
 * Drives the three retained sections over the shared Settings contract:
 *  - Theming: one persistently mounted `theme-settings-status` live region
 *    present BEFORE any write, `Saving…` → `Saved` (and the verbatim
 *    `role="alert"` failure with tone=alert, never Saved) at the control +
 *    region; the non-blocking `ThemePresetAffordance` (region, zero dialogs,
 *    preset select stays operable); a theme section reset clearing BOTH
 *    persisted keys;
 *  - Telemetry: loading skeleton while the initial read is pending
 *    (`telemetry-settings-loading`, `role=status`, `aria-busy=true`, 6 rows)
 *    with `settings-telemetry-status` mounted throughout; per-control
 *    `Saving…` → `Saved`; a failed write at the failing control with the
 *    section remaining usable; the G-275 lever set/probed/driven/cleared;
 *  - Database: the deferred-commit exception — `settings-postgres-status`
 *    present BEFORE the write, the Apply busy state then the success result,
 *    and a failed Apply surfacing verbatim in the status strip + Apply result.
 *
 * The lever marker and every mutable fixture are swept in shared teardown.
 */

import React from 'react';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { SETTINGS_WRITE_FAIL_GLOBAL } from '@/applications/settings/useSettingsWrite';
import { ThemeProvider } from '@/app/providers/ThemeProvider';
import { USER_PRESET_PREFIX } from '@/app/types/theme';
import { ThemingSettings } from '@/applications/theming/components/ThemingSettings';
import { TelemetrySettings } from '@/applications/home/components/settings/TelemetrySettings';
import { PostgresSettings } from '../components/PostgresSettings';
import {
  DEFAULT_PG_CONFIG,
  DEFAULT_PG_LOG_VERBOSITY,
  type PgConfigView,
  type PgSupervisorStatusView,
} from '@/applications/postgres/postgresConfigStore';

const PROBE = 'forced settings write failure probe-3488';
const PROBE_ERROR_TEXT = `Couldn't save this setting: ${PROBE}`;

// ── Tauri bridge mock (Theming + Telemetry reads/writes/stats/purge) ─────────

const db = new Map<string, string>();
const saved: Array<{ key: string; value: string }> = [];
const invoked: Array<{ command: string; args?: Record<string, unknown> }> = [];
let readGate: Promise<void> | null = null;
let saveGate: Promise<void> | null = null;
let readCount = 0;

const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
  invoked.push({ command, args });
  if (command === 'get_setting') {
    readCount += 1;
    if (readGate) await readGate;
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
  if (command === 'telemetry_get_stats') {
    return { spanCount: 2, metricPointCount: 0, logCount: 0, storageBytes: 0 };
  }
  if (command === 'telemetry_purge') return 'ok';
  return undefined;
});

// ── PostgreSQL store mock (PostgresSettings reads + Apply) ───────────────────

const { getPostgresConfigMock, getPgSupervisorStatusMock, applyPostgresConfigMock } = vi.hoisted(
  () => ({
    getPostgresConfigMock: vi.fn(),
    getPgSupervisorStatusMock: vi.fn(),
    applyPostgresConfigMock: vi.fn(),
  }),
);

vi.mock('@/applications/postgres/postgresConfigStore', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/applications/postgres/postgresConfigStore')>();
  return {
    ...actual,
    getPostgresConfig: getPostgresConfigMock,
    getPgSupervisorStatus: getPgSupervisorStatusMock,
    applyPostgresConfig: applyPostgresConfigMock,
  };
});

const AUTO_DEFAULT_CONFIG: PgConfigView = {
  port: null,
  portMode: 'auto',
  logVerbosity: 'info',
  dataDir: '/data',
  configPath: '/data/postgresql.conf',
};

const READY_STATUS: PgSupervisorStatusView = { state: 'ready', port: 5432 };

// ── Helpers ───────────────────────────────────────────────────────────────────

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

async function waitForThemeReads(): Promise<void> {
  await waitFor(() => expect(readCount).toBeGreaterThanOrEqual(3));
  await flushAsync();
}

function colorInput(index: number): HTMLInputElement {
  const inputs = document.querySelectorAll<HTMLInputElement>('input[type="color"]');
  const input = inputs[index];
  if (!input) throw new Error(`no color input at index ${index}`);
  return input;
}

function persistedOverrides(): Record<string, string> {
  return JSON.parse(db.get('Fredo_theme_overrides') ?? '{}') as Record<string, string>;
}

function selectEl(testId: string): HTMLSelectElement {
  return screen.getByTestId(testId) as HTMLSelectElement;
}

async function renderTelemetryLoaded(): Promise<void> {
  renderWithChakra(<TelemetrySettings />);
  await waitFor(() =>
    expect(screen.getByTestId('settings-telemetry-tracing')).toBeInTheDocument(),
  );
}

async function renderPostgresLoaded(): Promise<void> {
  renderWithChakra(<PostgresSettings />);
  await waitFor(() =>
    expect(screen.getByTestId('settings-postgres-log-verbosity')).toBeEnabled(),
  );
}

beforeEach(() => {
  db.clear();
  saved.length = 0;
  invoked.length = 0;
  readCount = 0;
  readGate = null;
  saveGate = null;
  localStorage.clear();
  invoke.mockClear();
  adapterBridge.setInvoke(invoke as never);

  vi.clearAllMocks();
  getPostgresConfigMock.mockResolvedValue(AUTO_DEFAULT_CONFIG);
  getPgSupervisorStatusMock.mockResolvedValue(READY_STATUS);
  applyPostgresConfigMock.mockImplementation(
    async (input: { port: number | null; logVerbosity: string }) => ({
      ok: true,
      error: null,
      config: {
        ...AUTO_DEFAULT_CONFIG,
        port: input.port,
        portMode: input.port === null ? 'auto' : 'fixed',
        logVerbosity: input.logVerbosity,
      },
    }),
  );
});

afterEach(() => {
  // Shared teardown sweep: the G-275 lever marker + every mutable fixture reset.
  clearLever();
  readGate = null;
  saveGate = null;
  cleanup();
  adapterBridge.setInvoke(undefined as never);
  localStorage.clear();
  document.documentElement.removeAttribute('style');
  document.body.removeAttribute('style');
  vi.clearAllMocks();
});

// ── Theming: live region, Saving… → Saved / error, reset clears BOTH keys ────

describe('#3488 ST-3 — Theming per-section status consistency (R-3.1, R-3.4, Q-16)', () => {
  it('mounts theme-settings-status before any write, renders Saving… then Saved at the row + region, and never reports Saved for a failed write', async () => {
    seedPreset('light-default', { accentPrimary: '#123456' });
    renderTheming();
    await waitForThemeReads();

    // Present + idle BEFORE the write (persistently mounted live region).
    const status = screen.getByTestId('theme-settings-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status.textContent).toBe('');

    // Gated write: Saving… at the row and the region.
    let release!: () => void;
    saveGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    fireEvent.click(screen.getByTestId('theme-reset-accentPrimary'));
    await flushAsync();
    expect(screen.getByTestId('theme-reset-accentPrimary-feedback')).toHaveTextContent('Saving…');
    expect(status).toHaveTextContent('Saving…');
    expect(status).toHaveAttribute('role', 'status');

    saveGate = null;
    release();
    await flushAsync();
    expect(screen.getByTestId('theme-reset-accentPrimary-feedback')).toHaveTextContent('Saved');
    expect(status).toHaveTextContent('Saved');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).not.toHaveTextContent('Saving…');

    // Failed write (lever) → verbatim error at the row + assertive region, never Saved.
    // Diverge a second row through the UI so it has an override to reset.
    fireEvent.change(colorInput(1), { target: { value: '#654321' } });
    await flushAsync();
    expect(screen.getByTestId('theme-reset-accentSecondary')).toBeEnabled();
    setLeverAndProbe();
    fireEvent.click(screen.getByTestId('theme-reset-accentSecondary'));
    await flushAsync();

    const rowError = screen.getByTestId('theme-reset-accentSecondary-error');
    expect(rowError).toHaveAttribute('role', 'alert');
    expect(rowError).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(screen.queryByTestId('theme-reset-accentSecondary-feedback')).toBeNull();
    expect(status).toHaveAttribute('role', 'alert');
    expect(status).toHaveAttribute('aria-live', 'assertive');
    expect(status).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(status.textContent).not.toContain('Saved');

    clearLever();
  });

  it('a theme section reset clears BOTH persisted keys and announces Saved in theme-settings-status (R-3.4)', async () => {
    seedPreset('light-default', { accentPrimary: '#123456' });
    renderTheming();
    await waitForThemeReads();

    expect(screen.getByTestId('theme-settings-status').textContent).toBe('');
    fireEvent.click(screen.getByTestId('theme-reset-defaults'));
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
    expect(screen.getByTestId('theme-settings-status')).toHaveTextContent('Saved');
  });
});

// ── Theming: affordance is non-blocking (R-3.2) ──────────────────────────────

describe('#3488 ST-3 — Theming affordance stays non-blocking (R-3.2, Q-17)', () => {
  it('opens the inline region (no dialog), keeps the preset select operable, and clears on preset change while diverged', async () => {
    seedPreset('light-default', {});
    renderTheming();
    await waitForThemeReads();

    const select = screen.getByLabelText('Theme presets') as HTMLSelectElement;
    colorInput(0).focus();
    fireEvent.change(colorInput(0), { target: { value: '#ff0000' } });
    await flushAsync();

    expect(screen.getByTestId('theme-preset-affordance')).toHaveAttribute('role', 'region');
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
    expect(screen.getByTestId('theme-preset-affordance-count')).toHaveTextContent(
      '1 colour differs from Light Default.',
    );
    expect(select).toBeEnabled();
    expect(colorInput(0)).toHaveFocus();

    fireEvent.change(select, { target: { value: 'dark' } });
    await flushAsync();
    expect(select).toHaveValue('dark');
    expect(screen.queryByTestId('theme-preset-affordance')).toBeNull();
  });
});

// ── Telemetry: loading skeleton (R-3.3) ──────────────────────────────────────

describe('#3488 ST-3 — Telemetry loading skeleton (R-3.3, Q-19)', () => {
  it('renders telemetry-settings-loading (role=status, aria-busy=true, 6 rows) and the status region while the read is pending, then replaces it with the controls', async () => {
    let release!: () => void;
    readGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    renderWithChakra(<TelemetrySettings />);
    await flushAsync();

    const skeleton = screen.getByTestId('telemetry-settings-loading');
    expect(skeleton).toHaveAttribute('role', 'status');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(skeleton).toHaveAttribute('aria-label', 'Loading telemetry settings');
    expect(skeleton.children).toHaveLength(6);

    // The section live region is mounted even while loading; controls are not.
    const status = screen.getByTestId('settings-telemetry-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status.textContent).toBe('');
    expect(screen.queryByTestId('settings-telemetry-tracing')).toBeNull();

    readGate = null;
    release();
    await waitFor(() =>
      expect(screen.getByTestId('settings-telemetry-tracing')).toBeInTheDocument(),
    );
    expect(screen.queryByTestId('telemetry-settings-loading')).toBeNull();
    expect(screen.getByTestId('settings-telemetry-retention')).toBeInTheDocument();
    expect(screen.getByTestId('settings-telemetry-purge')).toBeInTheDocument();
  });
});

// ── Telemetry: Saving… → Saved and failing-control error (R-3.1, R-3.3) ──────

describe('#3488 ST-3 — Telemetry write feedback + error at the failing control (R-3.1, R-3.3, Q-16, Q-20)', () => {
  it('shows Saving… then Saved at the control and the section live region', async () => {
    await renderTelemetryLoaded();
    const status = screen.getByTestId('settings-telemetry-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).toBe('');

    let release!: () => void;
    saveGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    fireEvent.change(selectEl('settings-telemetry-retention'), { target: { value: '30' } });
    await flushAsync();

    const feedback = screen.getByTestId('telemetry-retentionDays-feedback');
    expect(feedback).toHaveAttribute('role', 'status');
    expect(feedback).toHaveTextContent('Saving…');
    expect(status).toHaveTextContent('Saving…');

    saveGate = null;
    release();
    await flushAsync();

    expect(screen.getByTestId('telemetry-retentionDays-feedback')).toHaveTextContent('Saved');
    expect(status).toHaveTextContent('Saved');
    expect(status).toHaveAttribute('role', 'status');
    expect(db.get('tracing.retention_days')).toBe('30');
  });

  it('a failed write renders the verbatim role="alert" error at the failing control, reverts the optimistic value, never reports Saved, and keeps the section usable', async () => {
    await renderTelemetryLoaded();
    const status = screen.getByTestId('settings-telemetry-status');

    setLeverAndProbe();
    fireEvent.change(selectEl('settings-telemetry-retention'), { target: { value: '30' } });
    await flushAsync();

    const errorNode = screen.getByTestId('telemetry-retentionDays-error');
    expect(errorNode).toHaveAttribute('role', 'alert');
    expect(errorNode).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(screen.queryByTestId('telemetry-retentionDays-feedback')).toBeNull();
    // Optimistic value reverted: the previously persisted value stays visible.
    expect(selectEl('settings-telemetry-retention')).toHaveValue('7');
    expect(db.has('tracing.retention_days')).toBe(false);
    expect(saved).toHaveLength(0);
    // Section live region is assertive with the verbatim error, never Saved.
    expect(status).toHaveAttribute('role', 'alert');
    expect(status).toHaveAttribute('aria-live', 'assertive');
    expect(status).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(status.textContent).not.toContain('Saved');
    // Section stays usable: purge + stats remain present.
    expect(screen.getByTestId('settings-telemetry-purge')).not.toBeDisabled();
    expect(screen.getByText('2 spans')).toBeInTheDocument();

    // Clear the lever → retry succeeds, clears the error and shows Saved.
    clearLever();
    fireEvent.change(selectEl('settings-telemetry-retention'), { target: { value: '30' } });
    await flushAsync();

    expect(screen.queryByTestId('telemetry-retentionDays-error')).toBeNull();
    expect(screen.getByTestId('telemetry-retentionDays-feedback')).toHaveTextContent('Saved');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveTextContent('Saved');
    expect(db.get('tracing.retention_days')).toBe('30');
  });
});

// ── Database: status strip present before the write, Apply outcomes ──────────

describe('#3488 ST-3 — Database status consistency (R-3.1, R-3.4, Q-16)', () => {
  it('mounts settings-postgres-status before any write, shows the applying state, then the success outcome in the strip + Apply result', async () => {
    let releaseApply!: () => void;
    applyPostgresConfigMock.mockImplementationOnce(async (input: { port: number | null; logVerbosity: string }) => {
      await new Promise<void>((resolve) => {
        releaseApply = resolve;
      });
      return {
        ok: true,
        error: null,
        config: {
          ...AUTO_DEFAULT_CONFIG,
          port: input.port,
          portMode: input.port === null ? 'auto' : 'fixed',
          logVerbosity: input.logVerbosity,
        },
      };
    });

    await renderPostgresLoaded();
    const status = screen.getByTestId('settings-postgres-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Connected — Automatic · Info');

    fireEvent.click(screen.getByTestId('settings-postgres-port-mode-fixed'));
    await waitFor(() =>
      expect(screen.getByTestId('settings-postgres-port-input')).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByTestId('settings-postgres-port-input'), {
      target: { value: '5439' },
    });
    const apply = screen.getByTestId('settings-postgres-apply');
    expect(apply).toBeEnabled();

    fireEvent.click(apply);
    await flushAsync();
    // In flight: busy status strip carries the applying text.
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveTextContent('Applying changes… restarting the database.');

    releaseApply();
    await flushAsync();
    await waitFor(() =>
      expect(screen.getByTestId('settings-postgres-apply-result')).toHaveTextContent(
        'Database restarted and reconnected.',
      ),
    );
    expect(applyPostgresConfigMock).toHaveBeenCalledTimes(1);
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveTextContent('Connected —');
  });

  it('a failed Apply surfaces verbatim in the status strip + Apply result and leaves the section usable', async () => {
    applyPostgresConfigMock.mockResolvedValueOnce({
      ok: false,
      error: 'port 5439 is already in use',
      config: AUTO_DEFAULT_CONFIG,
    });
    await renderPostgresLoaded();

    fireEvent.click(screen.getByTestId('settings-postgres-port-mode-fixed'));
    await waitFor(() =>
      expect(screen.getByTestId('settings-postgres-port-input')).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByTestId('settings-postgres-port-input'), {
      target: { value: '5439' },
    });
    fireEvent.click(screen.getByTestId('settings-postgres-apply'));
    await flushAsync();

    const result = await screen.findByTestId('settings-postgres-apply-result');
    expect(result).toHaveTextContent('Could not apply changes: port 5439 is already in use');
    const status = screen.getByTestId('settings-postgres-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveTextContent('Last change failed: port 5439 is already in use');
    // Section stays usable: the destructive trigger and Apply remain present.
    expect(screen.getByTestId('settings-postgres-reset')).not.toBeDisabled();
    expect(screen.getByTestId('settings-postgres-apply')).toBeInTheDocument();
  });

  it('keeps the frozen persistence literals byte-unchanged (R-3.4)', () => {
    expect(USER_PRESET_PREFIX).toBe('user-');
    expect(DEFAULT_PG_CONFIG).toEqual({
      port: null,
      portMode: 'auto',
      logVerbosity: 'info',
      dataDir: '',
      configPath: '',
    });
    expect(DEFAULT_PG_LOG_VERBOSITY).toBe('info');
  });
});

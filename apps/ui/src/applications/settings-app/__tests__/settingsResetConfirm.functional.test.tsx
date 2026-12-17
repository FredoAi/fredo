/**
 * Spec #3488 ST-3 — shared reset + destructive-confirmation contract
 * integration suite (R-1 / R-2, QA Q-23).
 *
 * Authored over the ST-1 shared primitives and the ST-4/ST-5 retained section
 * deliverables:
 *  - `SettingsResetButton` (icon reset with no confirm, text variant, optional
 *    confirmation alertdialog with acknowledgement gate, Cancel initial focus,
 *    focus return, confirm-at-most-once, cancel/dismiss performs nothing);
 *  - `SettingsDestructiveConfirm` (the ONE destructive alertdialog: role,
 *    aria-modal, aria-labelledby → title (never a heading), consequence copy,
 *    acknowledgement gate reset on open, busy locks dismissal, inline verbatim
 *    `role="alert"` error, focus return);
 *  - Telemetry per-control reset + failed reset at the failing control
 *    (G-275 lever: set → separate probe assertion → drive → clear; swept in
 *    shared teardown);
 *  - Telemetry section reset (reversible, no ack, one composed pass, never purges);
 *  - Database per-field resets through the Apply batch + Reset database through
 *    `SettingsDestructiveConfirm` (acknowledgement required);
 *  - Purge All Telemetry through `SettingsDestructiveConfirm`.
 */

import React from 'react';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { SETTINGS_WRITE_FAIL_GLOBAL } from '@/applications/settings/useSettingsWrite';
import {
  SettingsDestructiveConfirm,
  SettingsResetButton,
} from '../components/SettingsSectionPrimitives';
import { TelemetrySettings } from '@/applications/home/components/settings/TelemetrySettings';
import { PostgresSettings } from '../components/PostgresSettings';
import type {
  PgConfigView,
  PgSupervisorStatusView,
} from '@/applications/postgres/postgresConfigStore';

const PROBE = 'forced settings write failure probe-3488';
const PROBE_ERROR_TEXT = `Couldn't save this setting: ${PROBE}`;

// ── Tauri bridge mock (Telemetry reads/writes + purge/stats) ─────────────────

const db = new Map<string, string>();
const saved: Array<{ key: string; value: string }> = [];
const invoked: Array<{ command: string; args?: Record<string, unknown> }> = [];
let purgeShouldFail = false;

const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
  invoked.push({ command, args });
  if (command === 'get_setting') {
    const key = String(args?.key ?? '');
    return db.has(key) ? db.get(key) : null;
  }
  if (command === 'save_setting') {
    const key = String(args?.key ?? '');
    const value = String(args?.value ?? '');
    saved.push({ key, value });
    db.set(key, value);
    return 'ok';
  }
  if (command === 'telemetry_get_stats') {
    return { spanCount: 0, metricPointCount: 0, logCount: 0, storageBytes: 0 };
  }
  if (command === 'telemetry_purge') {
    if (purgeShouldFail) throw new Error('purge transport down');
    return 'ok';
  }
  return undefined;
});

// ── PostgreSQL store mock (PostgresSettings reads + Apply + Reset) ────────────

const {
  getPostgresConfigMock,
  getPgSupervisorStatusMock,
  applyPostgresConfigMock,
  resetPostgresDatabaseMock,
} = vi.hoisted(() => ({
  getPostgresConfigMock: vi.fn(),
  getPgSupervisorStatusMock: vi.fn(),
  applyPostgresConfigMock: vi.fn(),
  resetPostgresDatabaseMock: vi.fn(),
}));

vi.mock('@/applications/postgres/postgresConfigStore', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/applications/postgres/postgresConfigStore')>();
  return {
    ...actual,
    getPostgresConfig: getPostgresConfigMock,
    getPgSupervisorStatus: getPgSupervisorStatusMock,
    applyPostgresConfig: applyPostgresConfigMock,
    resetPostgresDatabase: resetPostgresDatabaseMock,
  };
});

const AUTO_DEFAULT_CONFIG: PgConfigView = {
  port: null,
  portMode: 'auto',
  logVerbosity: 'info',
  dataDir: '/data',
  configPath: '/data/postgresql.conf',
};

const FIXED_DEBUG_CONFIG: PgConfigView = {
  port: 5439,
  portMode: 'fixed',
  logVerbosity: 'debug1',
  dataDir: '/data',
  configPath: '/data/postgresql.conf',
};

const READY_STATUS: PgSupervisorStatusView = { state: 'ready', port: 5432 };

const RESET_CONSEQUENCE =
  'This re-initializes the embedded PostgreSQL cluster with the currently stored password. All data — sessions, events, telemetry, and application data — will be permanently deleted. This cannot be undone and there is no backup.';
const PURGE_CONSEQUENCE =
  'This permanently deletes all stored telemetry data — spans, metrics, and logs. This action cannot be undone.';
const TELEMETRY_SECTION_CONSEQUENCE =
  'This restores Tracing, Metrics, Logging, Retention, Min Log Level, and Aggregation to their defaults. Stored telemetry data is not deleted.';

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

function purgeInvoked(): number {
  return invoked.filter((call) => call.command === 'telemetry_purge').length;
}

function seedTelemetryNonDefaults(): void {
  db.set('tracing.enabled', 'false');
  db.set('tracing.metrics_enabled', 'false');
  db.set('tracing.logging_enabled', 'false');
  db.set('tracing.retention_days', '30');
  db.set('tracing.logging_level', 'DEBUG');
  db.set('tracing.metrics_aggregation_s', '30');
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

// ── Shared primitive harnesses ────────────────────────────────────────────────

const ResetButtonHarness: React.FC<{
  withConfirm?: boolean;
  withAck?: boolean;
  variant?: 'icon' | 'text';
}> = ({ withConfirm = false, withAck = false, variant = 'icon' }) => {
  const [calls, setCalls] = React.useState(0);
  return (
    <div>
      <h2>Harness section</h2>
      <SettingsResetButton
        label="Reset Harness field to default"
        testId="harness-reset"
        variant={variant}
        confirmLabel={withConfirm ? 'Reset harness field' : undefined}
        confirmMessage={withConfirm ? 'This restores the harness default.' : undefined}
        acknowledgeLabel={withAck ? 'I understand this clears the harness field' : undefined}
        onReset={() => setCalls((count) => count + 1)}
      />
      <output data-testid="harness-calls">{calls}</output>
    </div>
  );
};

const DestructiveHarness: React.FC<{
  withAck?: boolean;
  busy?: boolean;
  error?: string;
}> = ({ withAck = true, busy = false, error }) => {
  const [open, setOpen] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState(0);
  const [cancelled, setCancelled] = React.useState(0);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  return (
    <div>
      <h2>Destructive harness</h2>
      <button
        ref={triggerRef}
        type="button"
        data-testid="destructive-trigger"
        onClick={() => setOpen(true)}
      >
        Open destructive confirm
      </button>
      <output data-testid="destructive-confirmed">{confirmed}</output>
      <output data-testid="destructive-cancelled">{cancelled}</output>
      <SettingsDestructiveConfirm
        open={open}
        title="Erase the harness?"
        consequence="This erases every harness record. This cannot be undone."
        acknowledgeLabel={withAck ? 'I understand all harness data will be erased.' : undefined}
        confirmLabel="Erase harness"
        onConfirm={() => setConfirmed((count) => count + 1)}
        onCancel={() => {
          setCancelled((count) => count + 1);
          setOpen(false);
        }}
        triggerRef={triggerRef}
        busy={busy}
        error={error}
        testId="harness-destructive"
        errorTestId="harness-destructive-error"
      />
    </div>
  );
};

beforeEach(() => {
  db.clear();
  saved.length = 0;
  invoked.length = 0;
  purgeShouldFail = false;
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
  resetPostgresDatabaseMock.mockResolvedValue({ ok: true, error: null, port: 5432 });
});

afterEach(() => {
  // Shared teardown sweep: the G-275 lever marker + bridge mock reset.
  clearLever();
  cleanup();
  adapterBridge.setInvoke(undefined as never);
  localStorage.clear();
  vi.clearAllMocks();
});

// ── Shared primitive contract (ST-1) ─────────────────────────────────────────

describe('#3488 ST-3 — SettingsResetButton shared contract (R-1.1, R-1.2, R-2.2–R-2.4)', () => {
  it('icon reset without confirmLabel calls onReset exactly once with no dialog and carries the accessible name', () => {
    renderWithChakra(<ResetButtonHarness />);
    const trigger = screen.getByTestId('harness-reset');
    expect(trigger).toHaveAttribute('aria-label', 'Reset Harness field to default');
    expect(trigger).toHaveAttribute('title', 'Reset Harness field to default');

    fireEvent.click(trigger);
    expect(screen.getByTestId('harness-calls')).toHaveTextContent('1');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('text variant renders the label as visible text and its accessible name', () => {
    renderWithChakra(<ResetButtonHarness variant="text" withConfirm />);
    const trigger = screen.getByTestId('harness-reset');
    expect(trigger).toHaveTextContent('Reset Harness field to default');
    expect(trigger).toHaveAttribute('title', 'Reset Harness field to default');
  });

  it('a reversible confirmation (no acknowledgeLabel) opens the alertdialog with confirm enabled immediately, and cancel performs nothing + returns focus', async () => {
    const user = userEvent.setup();
    renderWithChakra(<ResetButtonHarness withConfirm />);
    const trigger = screen.getByTestId('harness-reset');

    fireEvent.click(trigger);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'settings-reset-dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent('Reset harness field');
    expect(dialog).toHaveTextContent('This restores the harness default.');
    expect(screen.queryByTestId('settings-reset-ack')).toBeNull();
    expect(screen.getByTestId('settings-reset-confirm')).not.toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('settings-reset-cancel')).toHaveFocus());

    await user.click(screen.getByTestId('settings-reset-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.getByTestId('harness-calls')).toHaveTextContent('0');
  });

  it('an irreversible confirmation gates confirm on the acknowledge label, resets it on re-open, calls onReset once, and returns focus', async () => {
    const user = userEvent.setup();
    renderWithChakra(<ResetButtonHarness withConfirm withAck />);
    const trigger = screen.getByTestId('harness-reset');

    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    const ack = screen.getByTestId('settings-reset-ack');
    const confirm = screen.getByTestId('settings-reset-confirm');
    expect(ack).not.toBeChecked();
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(screen.getByTestId('harness-calls')).toHaveTextContent('0');
    await waitFor(() => expect(screen.getByTestId('settings-reset-cancel')).toHaveFocus());

    fireEvent.click(ack);
    await waitFor(() => expect(confirm).not.toBeDisabled());

    // Double activation invokes onReset at most once.
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(screen.getByTestId('harness-calls')).toHaveTextContent('1');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());

    // Re-open: the acknowledgement resets to unchecked and the confirm is gated again.
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('settings-reset-ack')).not.toBeChecked());
    expect(screen.getByTestId('settings-reset-confirm')).toBeDisabled();
  });
});

describe('#3488 ST-3 — SettingsDestructiveConfirm shared contract (R-2.1–R-2.4)', () => {
  it('opens one alertdialog: title is Dialog.Title (never a heading) and labels it, consequence in words, initial focus Cancel, ack gate', async () => {
    renderWithChakra(<DestructiveHarness />);
    fireEvent.click(screen.getByTestId('destructive-trigger'));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'harness-destructive');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const title = screen.getByTestId('settings-destructive-title');
    expect(title).toHaveTextContent('Erase the harness?');
    expect(title.tagName).not.toMatch(/^H[1-6]$/);
    expect(dialog).toHaveAttribute('aria-labelledby', title.id);
    const consequence = screen.getByTestId('settings-destructive-consequence');
    expect(consequence).toHaveTextContent('This erases every harness record. This cannot be undone.');
    expect(screen.getByText('I understand all harness data will be erased.')).toBeInTheDocument();

    // Initial focus lands on Cancel; confirm is disabled until acknowledged.
    const cancel = screen.getByTestId('settings-destructive-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());
    const confirm = screen.getByTestId('settings-destructive-confirm-run');
    const ack = screen.getByTestId('settings-destructive-ack');
    expect(ack).not.toBeChecked();
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(screen.getByTestId('destructive-confirmed')).toHaveTextContent('0');

    // Acknowledge → confirm enabled → at most once, even double-activated.
    fireEvent.click(ack);
    await waitFor(() => expect(confirm).not.toBeDisabled());
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(screen.getByTestId('destructive-confirmed')).toHaveTextContent('1');
  });

  it('cancel performs no change (onCancel only) and returns focus; re-open resets the acknowledgement; Escape cancels', async () => {
    const user = userEvent.setup();
    renderWithChakra(<DestructiveHarness />);
    const trigger = screen.getByTestId('destructive-trigger');

    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-destructive-ack'));
    const cancel = screen.getByTestId('settings-destructive-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());
    await user.click(cancel);

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.getByTestId('destructive-confirmed')).toHaveTextContent('0');
    expect(screen.getByTestId('destructive-cancelled')).toHaveTextContent('1');

    // Re-open: ack is reset to unchecked; Escape cancels without confirming.
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('settings-destructive-ack')).not.toBeChecked());
    expect(screen.getByTestId('settings-destructive-confirm-run')).toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('settings-destructive-cancel')).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.getByTestId('destructive-confirmed')).toHaveTextContent('0');
    expect(screen.getByTestId('destructive-cancelled')).toHaveTextContent('2');
  });

  it('surfaces the verbatim role="alert" error inline and locks dismissal/actions while busy', async () => {
    const { rerender } = renderWithChakra(
      <DestructiveHarness error="Couldn't save this setting: boom" />,
    );
    fireEvent.click(screen.getByTestId('destructive-trigger'));
    await screen.findByRole('alertdialog');
    const errorLine = screen.getByTestId('harness-destructive-error');
    expect(errorLine).toHaveAttribute('role', 'alert');
    expect(errorLine).toHaveTextContent("Couldn't save this setting: boom");

    rerender(<DestructiveHarness busy error="busy failure" />);
    const cancel = screen.getByTestId('settings-destructive-cancel');
    const confirm = screen.getByTestId('settings-destructive-confirm-run');
    expect(cancel).toBeDisabled();
    expect(confirm).toBeDisabled();
    fireEvent.click(cancel);
    expect(screen.getByTestId('destructive-cancelled')).toHaveTextContent('0');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('without an acknowledgeLabel the confirm is enabled immediately (reversible)', async () => {
    renderWithChakra(<DestructiveHarness withAck={false} />);
    fireEvent.click(screen.getByTestId('destructive-trigger'));
    await screen.findByRole('alertdialog');
    expect(screen.queryByTestId('settings-destructive-ack')).toBeNull();
    const confirm = screen.getByTestId('settings-destructive-confirm-run');
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    expect(screen.getByTestId('destructive-confirmed')).toHaveTextContent('1');
  });
});

// ── Telemetry: per-control reset, failure at control, section reset ──────────

describe('#3488 ST-3 — Telemetry reset contract (R-1.1–R-1.3, Q-7)', () => {
  it('per-control reset writes the default through the persistence path and renders Saved at that control', async () => {
    db.set('tracing.enabled', 'false');
    await renderTelemetryLoaded();

    fireEvent.click(await screen.findByTestId('telemetry-tracingEnabled-reset'));
    await flushAsync();

    expect(db.get('tracing.enabled')).toBe('true');
    expect(saved).toContainEqual({ key: 'tracing.enabled', value: 'true' });
    expect(screen.getByTestId('telemetry-tracingEnabled-feedback')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('telemetry-tracingEnabled-feedback')).toHaveTextContent('Saved');
    expect(screen.getByTestId('settings-telemetry-status')).toHaveTextContent('Saved');
    expect(screen.getByTestId('telemetry-tracingEnabled-reset')).toBeDisabled();
    expect(purgeInvoked()).toBe(0);
  });

  it('a failed reset (G-275 lever) keeps the non-default value visible, renders the verbatim role="alert" error at the failing control, never Saved, and re-drives after clearing the lever', async () => {
    db.set('tracing.enabled', 'false');
    await renderTelemetryLoaded();

    setLeverAndProbe();
    fireEvent.click(screen.getByTestId('telemetry-tracingEnabled-reset'));
    await flushAsync();

    const errorNode = screen.getByTestId('telemetry-tracingEnabled-error');
    expect(errorNode).toHaveAttribute('role', 'alert');
    expect(errorNode).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(screen.queryByTestId('telemetry-tracingEnabled-feedback')).toBeNull();
    // Non-default stays visible; persisted value unchanged.
    expect(screen.getByTestId('settings-telemetry-tracing')).toHaveAttribute('data-state', 'unchecked');
    expect(db.get('tracing.enabled')).toBe('false');
    expect(saved).toHaveLength(0);
    expect(screen.getByTestId('settings-telemetry-status')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('settings-telemetry-status')).toHaveTextContent(PROBE_ERROR_TEXT);

    clearLever();
    fireEvent.click(screen.getByTestId('telemetry-tracingEnabled-reset'));
    await flushAsync();

    expect(screen.queryByTestId('telemetry-tracingEnabled-error')).toBeNull();
    expect(screen.getByTestId('telemetry-tracingEnabled-feedback')).toHaveTextContent('Saved');
    expect(db.get('tracing.enabled')).toBe('true');
  });

  it('section reset confirms through the shared reversible alertdialog: cancel and Escape perform no write, confirm writes all six defaults in ONE composed pass and never purges', async () => {
    const user = userEvent.setup();
    seedTelemetryNonDefaults();
    await renderTelemetryLoaded();

    const trigger = screen.getByTestId('settings-telemetry-reset-section');
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'settings-reset-dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent('Reset telemetry settings');
    expect(dialog).toHaveTextContent(TELEMETRY_SECTION_CONSEQUENCE);
    // Reversible → no acknowledgement.
    expect(screen.queryByTestId('settings-reset-ack')).toBeNull();
    expect(screen.getByTestId('settings-reset-confirm')).not.toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('settings-reset-cancel')).toHaveFocus());

    // Cancel performs no write and returns focus to the trigger.
    await user.click(screen.getByTestId('settings-reset-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(saved).toHaveLength(0);
    expect(purgeInvoked()).toBe(0);

    // Escape performs no write and returns focus.
    await user.click(trigger);
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('settings-reset-cancel')).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(saved).toHaveLength(0);
    expect(purgeInvoked()).toBe(0);

    // Confirm writes all six defaults in one composed pass (double activation at most once).
    await user.click(trigger);
    await screen.findByRole('alertdialog');
    const confirm = screen.getByTestId('settings-reset-confirm');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await flushAsync();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    expect(saved).toHaveLength(6);
    expect(db.get('tracing.enabled')).toBe('true');
    expect(db.get('tracing.metrics_enabled')).toBe('true');
    expect(db.get('tracing.metrics_aggregation_s')).toBe('60');
    expect(db.get('tracing.retention_days')).toBe('7');
    expect(db.get('tracing.logging_enabled')).toBe('true');
    expect(db.get('tracing.logging_level')).toBe('INFO');
    expect(purgeInvoked()).toBe(0);
    expect(screen.getByTestId('telemetry-resetSection-feedback')).toHaveTextContent('Saved');
    expect(screen.getByTestId('settings-telemetry-status')).toHaveTextContent('Saved');
  });
});

// ── Telemetry purge destructive confirmation ─────────────────────────────────

describe('#3488 ST-3 — Purge All Telemetry destructive confirmation (R-2.1–R-2.4)', () => {
  it('opens the shared alertdialog with ack gate, cancel/Escape purge nothing and return focus, and double confirm purges once', async () => {
    const user = userEvent.setup();
    await renderTelemetryLoaded();

    const trigger = screen.getByTestId('settings-telemetry-purge');
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'settings-telemetry-purge-confirm');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const title = screen.getByTestId('settings-destructive-title');
    expect(title).toHaveTextContent('Purge telemetry data?');
    expect(title.tagName).not.toMatch(/^H[1-6]$/);
    expect(dialog).toHaveAttribute('aria-labelledby', title.id);
    expect(screen.getByTestId('settings-destructive-consequence')).toHaveTextContent(
      PURGE_CONSEQUENCE,
    );
    expect(
      screen.getByText('I understand this permanently deletes all telemetry data'),
    ).toBeInTheDocument();

    const confirm = screen.getByTestId('settings-telemetry-purge-confirm-run');
    const ack = screen.getByTestId('settings-telemetry-purge-confirm-ack');
    const cancel = screen.getByTestId('settings-telemetry-purge-confirm-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(purgeInvoked()).toBe(0);

    // Ack → confirm enabled; cancel purges nothing and returns focus.
    fireEvent.click(ack);
    await waitFor(() => expect(confirm).not.toBeDisabled());
    await user.click(cancel);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(purgeInvoked()).toBe(0);

    // Re-open: the ack resets unchecked; Escape purges nothing and returns focus.
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    await waitFor(() =>
      expect(screen.getByTestId('settings-telemetry-purge-confirm-ack')).not.toBeChecked(),
    );
    expect(screen.getByTestId('settings-telemetry-purge-confirm-run')).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByTestId('settings-telemetry-purge-confirm-cancel')).toHaveFocus(),
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(purgeInvoked()).toBe(0);

    // Re-open, ack, double-activate confirm → purge exactly once.
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-telemetry-purge-confirm-ack'));
    const run = screen.getByTestId('settings-telemetry-purge-confirm-run');
    await waitFor(() => expect(run).not.toBeDisabled());
    fireEvent.click(run);
    fireEvent.click(run);
    await flushAsync();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(purgeInvoked()).toBe(1);
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('a failed purge leaves the dialog open with the inline verbatim role="alert" error (R-1.3)', async () => {
    purgeShouldFail = true;
    await renderTelemetryLoaded();

    fireEvent.click(screen.getByTestId('settings-telemetry-purge'));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-telemetry-purge-confirm-ack'));
    const confirm = screen.getByTestId('settings-telemetry-purge-confirm-run');
    await waitFor(() => expect(confirm).not.toBeDisabled());
    fireEvent.click(confirm);
    await flushAsync();

    expect(purgeInvoked()).toBe(1);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    const inlineError = screen.getByTestId('settings-telemetry-purge-confirm-error');
    expect(inlineError).toHaveAttribute('role', 'alert');
    expect(inlineError).toHaveTextContent("Couldn't save this setting: purge transport down");
  });
});

// ── Database: per-field resets through Apply + Reset database confirm ────────

describe('#3488 ST-3 — Database reset + destructive confirmation contract (R-1.1, R-1.4, R-2.1–R-2.4)', () => {
  it('per-field resets set the draft defaults and commit through the single Apply batch, never calling resetPostgresDatabase', async () => {
    const user = userEvent.setup();
    getPostgresConfigMock.mockResolvedValue(FIXED_DEBUG_CONFIG);
    await renderPostgresLoaded();

    expect(screen.queryByLabelText(/reset.*password/i)).toBeNull();

    await user.click(screen.getByTestId('settings-postgres-port-reset'));
    await user.click(screen.getByTestId('settings-postgres-port-mode-reset'));
    await user.click(screen.getByTestId('settings-postgres-verbosity-reset'));

    expect(screen.getByTestId('settings-postgres-port-mode-auto')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.queryByTestId('settings-postgres-port-input')).toBeNull();
    expect(screen.getByTestId('settings-postgres-log-verbosity')).toHaveValue('info');
    // Draft-only: no write yet, no database reset.
    expect(applyPostgresConfigMock).not.toHaveBeenCalled();
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();

    const apply = screen.getByTestId('settings-postgres-apply');
    expect(apply).toBeEnabled();
    await user.click(apply);

    await waitFor(() => expect(applyPostgresConfigMock).toHaveBeenCalledTimes(1));
    expect(applyPostgresConfigMock.mock.calls[0][0]).toMatchObject({
      port: null,
      logVerbosity: 'info',
    });
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
  });

  it('Reset database uses the shared destructive alertdialog: preserved copy, ack gate, Cancel initial focus, cancel/Escape no change + focus return, double confirm once', async () => {
    const user = userEvent.setup();
    await renderPostgresLoaded();

    const trigger = screen.getByTestId('settings-postgres-reset');
    expect(trigger).toHaveTextContent('Reset database…');
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'settings-postgres-reset-dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const title = screen.getByText('Reset the database?');
    expect(title.tagName).not.toMatch(/^H[1-6]$/);
    expect(dialog).toHaveAttribute('aria-labelledby', title.id);
    expect(screen.getByText(RESET_CONSEQUENCE)).toBeInTheDocument();
    expect(screen.getByText('I understand all data will be deleted.')).toBeInTheDocument();

    const ack = screen.getByTestId('settings-postgres-reset-ack');
    const cancel = screen.getByTestId('settings-postgres-reset-cancel');
    const confirm = screen.getByTestId('settings-postgres-reset-confirm');
    await waitFor(() => expect(cancel).toHaveFocus());
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();

    // Ack then cancel: no change, focus returns to the trigger.
    fireEvent.click(ack);
    await waitFor(() => expect(confirm).not.toBeDisabled());
    await user.click(cancel);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();

    // Re-open: ack resets; Escape performs nothing and returns focus.
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('settings-postgres-reset-ack')).not.toBeChecked());
    expect(screen.getByTestId('settings-postgres-reset-confirm')).toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('settings-postgres-reset-cancel')).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();

    // Re-open, ack, double-activate confirm → reset invoked exactly once.
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-postgres-reset-ack'));
    const run = screen.getByTestId('settings-postgres-reset-confirm');
    await waitFor(() => expect(run).not.toBeDisabled());
    fireEvent.click(run);
    fireEvent.click(run);
    await waitFor(() => expect(resetPostgresDatabaseMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(resetPostgresDatabaseMock).toHaveBeenCalledTimes(1);
  });

  it('a reset failure renders verbatim in the dialog inline role="alert" line and keeps the dialog open', async () => {
    const user = userEvent.setup();
    await renderPostgresLoaded();
    resetPostgresDatabaseMock.mockResolvedValueOnce({
      ok: false,
      error: 'forced reset failure probe-3488',
      port: null,
    });

    fireEvent.click(screen.getByTestId('settings-postgres-reset'));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-postgres-reset-ack'));
    const confirm = screen.getByTestId('settings-postgres-reset-confirm');
    await waitFor(() => expect(confirm).not.toBeDisabled());
    await user.click(confirm);

    const errorLine = await screen.findByTestId('settings-postgres-reset-error');
    expect(errorLine).toHaveAttribute('role', 'alert');
    expect(errorLine).toHaveTextContent('forced reset failure probe-3488');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });
});

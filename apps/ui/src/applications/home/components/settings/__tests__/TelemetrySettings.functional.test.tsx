/**
 * TelemetrySettings functional test (Spec #3488 ST-4, QA Q-23).
 *
 * Covers the reworked Agent & data → Telemetry section end-to-end through the
 * shipped Settings contract:
 *  - per-control default resets and the ONE composed section reset (defaults
 *    persisted, parent-toggle disable logic preserved, `telemetry_purge` never
 *    invoked by any reset);
 *  - the purge confirmation through `SettingsDestructiveConfirm` (alertdialog,
 *    initial focus Cancel, acknowledgement gate, cancel/Escape perform nothing,
 *    focus return to the purge trigger, success refreshes stats and closes);
 *  - the loading skeleton while the initial read is pending
 *    (`telemetry-settings-loading`, `role=status`, `aria-busy=true`);
 *  - failed writes via the shipped G-275 lever
 *    (`window.__fredoForceFailSettingWrite` — set, a SEPARATE probe assertion,
 *    drive, clear; the marker is swept in shared teardown);
 *  - section status / live-region consistency (`settings-telemetry-status`).
 *
 * The lever marker is restored in the shared `afterEach` teardown (never in a
 * per-test `finally`) so a leftover global can never redden a later pin.
 */

import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { SETTINGS_WRITE_FAIL_GLOBAL } from '@/applications/settings/useSettingsWrite';
import { TelemetrySettings } from '../TelemetrySettings';

const PROBE = 'forced settings write failure probe-3488';
const PROBE_ERROR_TEXT = `Couldn't save this setting: ${PROBE}`;

const db = new Map<string, string>();
const saved: Array<{ key: string; value: string }> = [];
const invoked: Array<{ command: string; args?: Record<string, unknown> }> = [];
let purgeShouldFail = false;
let readGate: Promise<void> | null = null;
let saveGate: Promise<void> | null = null;
let statsResponse = {
  spanCount: 0,
  metricPointCount: 0,
  logCount: 0,
  storageBytes: 0,
};

const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
  invoked.push({ command, args });
  if (command === 'get_setting') {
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
    return statsResponse;
  }
  if (command === 'telemetry_purge') {
    if (purgeShouldFail) throw new Error('purge transport down');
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

/** Flush the async read/write promise chains without timers (microtasks only). */
async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 40; i += 1) {
      await Promise.resolve();
    }
  });
}

function renderTelemetry() {
  return renderWithChakra(<TelemetrySettings />);
}

async function renderLoaded() {
  const result = renderTelemetry();
  await waitFor(() =>
    expect(screen.getByTestId('settings-telemetry-tracing')).toBeInTheDocument(),
  );
  return result;
}

function switchInput(testId: string): HTMLInputElement {
  const root = screen.getByTestId(testId);
  const input = root.querySelector('input[type="checkbox"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`no checkbox input inside ${testId}`);
  }
  return input;
}

/** Drive the switch the way a user does (the rendered control inside the label root). */
function toggleSwitch(testId: string): void {
  const root = screen.getByTestId(testId);
  const control = root.querySelector('[data-part="control"]');
  if (!(control instanceof HTMLElement)) {
    throw new Error(`no switch control inside ${testId}`);
  }
  fireEvent.click(control);
}

/** A disabled Chakra Switch root marks its hidden input disabled and carries `data-disabled`. */
function expectSwitchDisabled(testId: string): void {
  const root = screen.getByTestId(testId);
  expect(root).toHaveAttribute('data-disabled');
  expect(switchInput(testId)).toBeDisabled();
}

function selectEl(testId: string): HTMLSelectElement {
  return screen.getByTestId(testId) as HTMLSelectElement;
}

function purgeInvoked(): number {
  return invoked.filter((call) => call.command === 'telemetry_purge').length;
}

function seedNonDefaults(): void {
  db.set('tracing.enabled', 'false');
  db.set('tracing.metrics_enabled', 'false');
  db.set('tracing.logging_enabled', 'false');
  db.set('tracing.retention_days', '30');
  db.set('tracing.logging_level', 'DEBUG');
  db.set('tracing.metrics_aggregation_s', '30');
}

beforeEach(() => {
  db.clear();
  saved.length = 0;
  invoked.length = 0;
  purgeShouldFail = false;
  readGate = null;
  saveGate = null;
  statsResponse = { spanCount: 0, metricPointCount: 0, logCount: 0, storageBytes: 0 };
  localStorage.clear();
  invoke.mockClear();
  adapterBridge.setInvoke(invoke as never);
});

afterEach(() => {
  // Shared teardown: the G-275 lever marker and every mutable fixture reset so
  // a leftover marker can never redden a later pin.
  clearLever();
  cleanup();
  adapterBridge.setInvoke(undefined as never);
  localStorage.clear();
  vi.clearAllMocks();
});

// ── Loading skeleton ──────────────────────────────────────────────────────────

describe('TelemetrySettings — loading skeleton while initialising (R-3.3, Q-19)', () => {
  it('renders telemetry-settings-loading (role=status, aria-busy=true, 6 rows) and the status region while the read is pending, then replaces it with the controls', async () => {
    let release!: () => void;
    readGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    renderTelemetry();
    await flushAsync();

    const skeleton = screen.getByTestId('telemetry-settings-loading');
    expect(skeleton).toHaveAttribute('role', 'status');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(skeleton).toHaveAttribute('aria-label', 'Loading telemetry settings');
    expect(skeleton.children).toHaveLength(6);

    // Never a blank section, never `null`: the section status region is mounted
    // even while loading, and the controls are not rendered yet.
    const status = screen.getByTestId('settings-telemetry-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).toBe('');
    expect(screen.queryByTestId('settings-telemetry-tracing')).toBeNull();

    readGate = null;
    release();
    await waitFor(() =>
      expect(screen.getByTestId('settings-telemetry-tracing')).toBeInTheDocument(),
    );

    expect(screen.queryByTestId('telemetry-settings-loading')).toBeNull();
    expect(screen.getByTestId('settings-telemetry-metrics')).toBeInTheDocument();
    expect(screen.getByTestId('settings-telemetry-logging')).toBeInTheDocument();
    expect(screen.getByTestId('settings-telemetry-retention')).toBeInTheDocument();
    expect(screen.getByTestId('settings-telemetry-log-level')).toBeInTheDocument();
    expect(screen.getByTestId('settings-telemetry-aggregation')).toBeInTheDocument();
    expect(screen.getByTestId('settings-telemetry-purge')).toBeInTheDocument();
    expect(screen.getByTestId('settings-telemetry-reset-section')).toBeInTheDocument();
  });
});

// ── Defaults, stats and status region ─────────────────────────────────────────

describe('TelemetrySettings — loaded defaults, compact stats and live region (R-3.1, R-3.4)', () => {
  it('renders the six defaults, zero stats as text, and a persistently mounted status region', async () => {
    await renderLoaded();

    expect(screen.getByTestId('settings-telemetry-tracing')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(screen.getByTestId('settings-telemetry-metrics')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(screen.getByTestId('settings-telemetry-logging')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(selectEl('settings-telemetry-retention')).toHaveValue('7');
    expect(selectEl('settings-telemetry-log-level')).toHaveValue('INFO');
    expect(selectEl('settings-telemetry-aggregation')).toHaveValue('60');

    // Compact stats line: empty stats render zeros as text.
    expect(screen.getByText('0 spans')).toBeInTheDocument();
    expect(screen.getByText('0 metrics')).toBeInTheDocument();
    expect(screen.getByText('0 logs')).toBeInTheDocument();
    expect(screen.getByText('0 B')).toBeInTheDocument();

    // Live region present BEFORE any write, idle with no message.
    const status = screen.getByTestId('settings-telemetry-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status.textContent).toBe('');

    // Every control sits at its default → every per-control reset is disabled.
    expect(screen.getByTestId('telemetry-tracingEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-metricsEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-retentionDays-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingLevel-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-aggregationWindow-reset')).toBeDisabled();
    // The section reset is always available (even at defaults).
    expect(screen.getByTestId('settings-telemetry-reset-section')).not.toBeDisabled();
  });
});

// ── Stored-at-default values (R-1.1, Q-2) ────────────────────────────────────

describe('TelemetrySettings — stored-at-default values keep every reset disabled (R-1.1, Q-2)', () => {
  it('seeds the six defaults in storage, renders loaded, and keeps all six per-control resets disabled with no save', async () => {
    db.set('tracing.enabled', 'true');
    db.set('tracing.metrics_enabled', 'true');
    db.set('tracing.logging_enabled', 'true');
    db.set('tracing.logging_level', 'INFO');
    db.set('tracing.retention_days', '7');
    db.set('tracing.metrics_aggregation_s', '60');

    await renderLoaded();

    // Selects read the stored strings (the raw-string deserializer keeps '7'/'60' strings).
    expect(selectEl('settings-telemetry-retention')).toHaveValue('7');
    expect(selectEl('settings-telemetry-log-level')).toHaveValue('INFO');
    expect(selectEl('settings-telemetry-aggregation')).toHaveValue('60');

    // Every stored value equals its default → every per-control reset is disabled.
    expect(screen.getByTestId('telemetry-tracingEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-metricsEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-retentionDays-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingLevel-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-aggregationWindow-reset')).toBeDisabled();

    // Reading the stored defaults never writes.
    expect(saved).toHaveLength(0);
  });
});

// ── Per-control resets ───────────────────────────────────────────────────────

describe('TelemetrySettings — per-control resets (R-1.1, Q-2)', () => {
  it('restores each control to its default through the persistence path, with Saved at that control and no purge', async () => {
    seedNonDefaults();
    await renderLoaded();

    // Parent toggle OFF: every child control and its reset is disabled, even
    // where the child itself differs from its default.
    expect(screen.getByTestId('settings-telemetry-tracing')).toHaveAttribute(
      'data-state',
      'unchecked',
    );
    expectSwitchDisabled('settings-telemetry-metrics');
    expectSwitchDisabled('settings-telemetry-logging');
    expect(selectEl('settings-telemetry-retention')).toBeDisabled();
    expect(selectEl('settings-telemetry-log-level')).toBeDisabled();
    expect(selectEl('settings-telemetry-aggregation')).toBeDisabled();
    expect(screen.getByTestId('telemetry-metricsEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-retentionDays-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingLevel-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-aggregationWindow-reset')).toBeDisabled();
    // Tracing itself is diverged → its reset is offered.
    expect(screen.getByTestId('telemetry-tracingEnabled-reset')).not.toBeDisabled();

    // Reset Tracing first (turns the parent back on).
    fireEvent.click(screen.getByTestId('telemetry-tracingEnabled-reset'));
    await flushAsync();

    expect(screen.getByTestId('settings-telemetry-tracing')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(switchInput('settings-telemetry-tracing').checked).toBe(true);
    expect(db.get('tracing.enabled')).toBe('true');
    expect(saved).toContainEqual({ key: 'tracing.enabled', value: 'true' });
    expect(invoked).toContainEqual({
      command: 'telemetry_toggle',
      args: { enabled: true },
    });
    const tracingFeedback = screen.getByTestId('telemetry-tracingEnabled-feedback');
    expect(tracingFeedback).toHaveAttribute('role', 'status');
    expect(tracingFeedback.textContent).toBe('Saved');
    // Reset is now disabled (at default) and the tracing control keeps its row.
    expect(screen.getByTestId('telemetry-tracingEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('settings-telemetry-status').textContent).toBe('Saved');

    // Parent on → child resets become operable one by one.
    fireEvent.click(screen.getByTestId('telemetry-metricsEnabled-reset'));
    await flushAsync();
    expect(screen.getByTestId('settings-telemetry-metrics')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(db.get('tracing.metrics_enabled')).toBe('true');
    expect(screen.getByTestId('telemetry-metricsEnabled-feedback').textContent).toBe('Saved');

    fireEvent.click(screen.getByTestId('telemetry-loggingEnabled-reset'));
    await flushAsync();
    expect(screen.getByTestId('settings-telemetry-logging')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(db.get('tracing.logging_enabled')).toBe('true');

    fireEvent.click(screen.getByTestId('telemetry-retentionDays-reset'));
    await flushAsync();
    expect(selectEl('settings-telemetry-retention')).toHaveValue('7');
    expect(db.get('tracing.retention_days')).toBe('7');
    expect(saved).toContainEqual({ key: 'tracing.retention_days', value: '7' });
    expect(screen.getByTestId('telemetry-retentionDays-feedback').textContent).toBe('Saved');

    fireEvent.click(screen.getByTestId('telemetry-loggingLevel-reset'));
    await flushAsync();
    expect(selectEl('settings-telemetry-log-level')).toHaveValue('INFO');
    expect(db.get('tracing.logging_level')).toBe('INFO');
    expect(saved).toContainEqual({ key: 'tracing.logging_level', value: 'INFO' });
    expect(invoked).toContainEqual({
      command: 'telemetry_logging_set_level',
      args: { level: 'INFO' },
    });

    fireEvent.click(screen.getByTestId('telemetry-aggregationWindow-reset'));
    await flushAsync();
    expect(selectEl('settings-telemetry-aggregation')).toHaveValue('60');
    expect(db.get('tracing.metrics_aggregation_s')).toBe('60');
    expect(saved).toContainEqual({ key: 'tracing.metrics_aggregation_s', value: '60' });

    // Every reset now sits at its default → disabled.
    expect(screen.getByTestId('telemetry-metricsEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-retentionDays-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingLevel-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-aggregationWindow-reset')).toBeDisabled();

    // A reset never purges stored telemetry data.
    expect(purgeInvoked()).toBe(0);
  });

  it('keeps a child reset disabled while its parent toggle is off (edges: default preserved)', async () => {
    db.set('tracing.metrics_enabled', 'false');
    db.set('tracing.retention_days', '30');
    db.set('tracing.logging_level', 'DEBUG');
    // tracing.enabled stays absent → default true.
    await renderLoaded();

    expect(screen.getByTestId('telemetry-tracingEnabled-reset')).toBeDisabled();
    // Metrics differs from its default but tracing is on → its reset is enabled.
    expect(screen.getByTestId('telemetry-metricsEnabled-reset')).not.toBeDisabled();
    expect(screen.getByTestId('telemetry-retentionDays-reset')).not.toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingLevel-reset')).not.toBeDisabled();

    // Turn tracing off → every child (and its reset) is disabled again.
    toggleSwitch('settings-telemetry-tracing');
    await flushAsync();

    expect(db.get('tracing.enabled')).toBe('false');
    expectSwitchDisabled('settings-telemetry-metrics');
    expect(screen.getByTestId('telemetry-metricsEnabled-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-retentionDays-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-loggingLevel-reset')).toBeDisabled();
    expect(screen.getByTestId('telemetry-aggregationWindow-reset')).toBeDisabled();
  });
});

// ── Switch target size (A11Y-TARGET-SIZE, R-4.2, Q-30) ──────────────────────

describe('TelemetrySettings — switches meet the 32 px / 24 px minimum target (A11Y-TARGET-SIZE, R-4.2, Q-30)', () => {
  it('keeps each Switch.Root at a 32 px minimum target and its control at a 24 px minimum', async () => {
    await renderLoaded();

    for (const testId of [
      'settings-telemetry-tracing',
      'settings-telemetry-metrics',
      'settings-telemetry-logging',
    ]) {
      const root = screen.getByTestId(testId);
      expect(root).toHaveStyle({ minHeight: '32px', minWidth: '32px' });
      const control = root.querySelector('[data-part="control"]');
      if (!(control instanceof HTMLElement)) {
        throw new Error(`no switch control inside ${testId}`);
      }
      expect(control).toHaveStyle({ minHeight: '24px', minWidth: '24px' });
    }
  });
});

// ── Section reset ────────────────────────────────────────────────────────────

describe('TelemetrySettings — section default reset (R-1.2, Q-4)', () => {
  it('confirms with the reversible alertdialog (no ack), writes all six defaults in ONE composed pass and never purges', async () => {
    seedNonDefaults();
    await renderLoaded();

    fireEvent.click(screen.getByTestId('settings-telemetry-reset-section'));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'settings-reset-dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('settings-reset-dialog')).toHaveTextContent('Reset telemetry settings');
    expect(screen.getByTestId('settings-reset-dialog')).toHaveTextContent(
      'This restores Tracing, Metrics, Logging, Retention, Min Log Level, and Aggregation to their defaults. Stored telemetry data is not deleted.',
    );
    // Reversible → no acknowledgement checkbox; initial focus is Cancel.
    expect(screen.queryByTestId('settings-reset-ack')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('settings-reset-cancel')).toHaveFocus());
    expect(purgeInvoked()).toBe(0);

    fireEvent.click(screen.getByTestId('settings-reset-confirm'));
    await flushAsync();

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    // All six keys persisted as their defaults.
    expect(db.get('tracing.enabled')).toBe('true');
    expect(db.get('tracing.metrics_enabled')).toBe('true');
    expect(db.get('tracing.metrics_aggregation_s')).toBe('60');
    expect(db.get('tracing.retention_days')).toBe('7');
    expect(db.get('tracing.logging_enabled')).toBe('true');
    expect(db.get('tracing.logging_level')).toBe('INFO');
    expect(saved).toHaveLength(6);
    expect(saved).toEqual(
      expect.arrayContaining([
        { key: 'tracing.enabled', value: 'true' },
        { key: 'tracing.metrics_enabled', value: 'true' },
        { key: 'tracing.logging_enabled', value: 'true' },
        { key: 'tracing.retention_days', value: '7' },
        { key: 'tracing.logging_level', value: 'INFO' },
        { key: 'tracing.metrics_aggregation_s', value: '60' },
      ]),
    );

    // Controls show the defaults; outcome renders at the section control and live region.
    expect(screen.getByTestId('settings-telemetry-tracing')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(switchInput('settings-telemetry-tracing').checked).toBe(true);
    expect(selectEl('settings-telemetry-retention')).toHaveValue('7');
    expect(selectEl('settings-telemetry-log-level')).toHaveValue('INFO');
    expect(selectEl('settings-telemetry-aggregation')).toHaveValue('60');
    expect(screen.getByTestId('telemetry-resetSection-feedback')).toHaveAttribute(
      'role',
      'status',
    );
    expect(screen.getByTestId('telemetry-resetSection-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('settings-telemetry-status').textContent).toBe('Saved');
    expect(purgeInvoked()).toBe(0);

    // The switches stay operable after the reset (hidden input resynced).
    toggleSwitch('settings-telemetry-tracing');
    await flushAsync();
    expect(db.get('tracing.enabled')).toBe('false');
    expect(screen.getByTestId('settings-telemetry-tracing')).toHaveAttribute(
      'data-state',
      'unchecked',
    );
  });

  it('still confirms, reports Saved and never purges when the section already sits at its defaults', async () => {
    await renderLoaded();

    fireEvent.click(screen.getByTestId('settings-telemetry-reset-section'));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-reset-confirm'));
    await flushAsync();

    expect(screen.getByTestId('telemetry-resetSection-feedback').textContent).toBe('Saved');
    expect(saved).toHaveLength(6);
    expect(purgeInvoked()).toBe(0);
  });
});

// ── Failed writes (G-275 lever) ──────────────────────────────────────────────

describe('TelemetrySettings — failed writes surface at the failing control (R-1.3, R-3.3, Q-7, Q-20)', () => {
  it('a failed toggle renders the verbatim role="alert" error at the switch, reverts the optimistic toggle, announces with tone=alert, and the section stays usable', async () => {
    await renderLoaded();
    setLeverAndProbe();

    toggleSwitch('settings-telemetry-tracing');
    await flushAsync();

    // Error at the failing control, never Saved.
    const errorNode = screen.getByTestId('telemetry-tracingEnabled-error');
    expect(errorNode).toHaveAttribute('role', 'alert');
    expect(errorNode).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(screen.queryByTestId('telemetry-tracingEnabled-feedback')).toBeNull();
    expect(screen.queryByTestId('telemetry-retentionDays-error')).toBeNull();

    // Optimistic toggle reverted: previously persisted value stays visible.
    expect(screen.getByTestId('settings-telemetry-tracing')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(switchInput('settings-telemetry-tracing').checked).toBe(true);
    expect(db.has('tracing.enabled')).toBe(false);
    expect(saved).toHaveLength(0);

    // Section live region is assertive and carries the verbatim error.
    const status = screen.getByTestId('settings-telemetry-status');
    expect(status).toHaveAttribute('role', 'alert');
    expect(status).toHaveAttribute('aria-live', 'assertive');
    expect(status.textContent).toBe(PROBE_ERROR_TEXT);

    // The section remains usable: purge and the stats line are present.
    expect(screen.getByTestId('settings-telemetry-purge')).toBeInTheDocument();
    expect(screen.getByTestId('settings-telemetry-purge')).not.toBeDisabled();
    expect(screen.getByText('0 spans')).toBeInTheDocument();

    // Clear the lever → retry succeeds, clears the error and shows Saved.
    clearLever();
    toggleSwitch('settings-telemetry-tracing');
    await flushAsync();

    expect(screen.queryByTestId('telemetry-tracingEnabled-error')).toBeNull();
    expect(screen.getByTestId('telemetry-tracingEnabled-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('settings-telemetry-status')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('settings-telemetry-status').textContent).toBe('Saved');
    expect(db.get('tracing.enabled')).toBe('false');
    expect(screen.getByTestId('settings-telemetry-tracing')).toHaveAttribute(
      'data-state',
      'unchecked',
    );
  });

  it('a failed section reset leaves non-defaults visible, renders the error at the section control AND the first failing control, and never purges', async () => {
    seedNonDefaults();
    await renderLoaded();
    setLeverAndProbe();

    fireEvent.click(screen.getByTestId('settings-telemetry-reset-section'));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-reset-confirm'));
    await flushAsync();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    // Error at the section control and at the first failing control.
    const sectionError = screen.getByTestId('telemetry-resetSection-error');
    expect(sectionError).toHaveAttribute('role', 'alert');
    expect(sectionError).toHaveTextContent(PROBE_ERROR_TEXT);
    const controlError = screen.getByTestId('telemetry-tracingEnabled-error');
    expect(controlError).toHaveAttribute('role', 'alert');
    expect(controlError).toHaveTextContent(PROBE_ERROR_TEXT);
    expect(screen.queryByTestId('telemetry-resetSection-feedback')).toBeNull();
    expect(screen.getByTestId('settings-telemetry-status')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('settings-telemetry-status').textContent).toBe(PROBE_ERROR_TEXT);

    // Non-defaults stay visible; disk untouched (the lever short-circuits before any write).
    expect(screen.getByTestId('settings-telemetry-tracing')).toHaveAttribute(
      'data-state',
      'unchecked',
    );
    expect(selectEl('settings-telemetry-retention')).toHaveValue('30');
    expect(selectEl('settings-telemetry-log-level')).toHaveValue('DEBUG');
    expect(db.get('tracing.enabled')).toBe('false');
    expect(db.get('tracing.retention_days')).toBe('30');
    expect(saved).toHaveLength(0);
    expect(purgeInvoked()).toBe(0);

    // Clear the lever and re-drive the section reset → succeeds.
    clearLever();
    fireEvent.click(screen.getByTestId('settings-telemetry-reset-section'));
    await screen.findByRole('alertdialog');
    fireEvent.click(await screen.findByTestId('settings-reset-confirm'));
    await flushAsync();

    expect(screen.queryByTestId('telemetry-resetSection-error')).toBeNull();
    expect(screen.queryByTestId('telemetry-tracingEnabled-error')).toBeNull();
    expect(screen.getByTestId('telemetry-resetSection-feedback').textContent).toBe('Saved');
    expect(db.get('tracing.enabled')).toBe('true');
    expect(db.get('tracing.retention_days')).toBe('7');
    expect(db.get('tracing.logging_level')).toBe('INFO');
    expect(purgeInvoked()).toBe(0);
  });

  it('a later success from another control clears the section error and shows Saved only at the issuing control', async () => {
    await renderLoaded();
    setLeverAndProbe();

    toggleSwitch('settings-telemetry-tracing');
    await flushAsync();
    expect(screen.getByTestId('telemetry-tracingEnabled-error')).toBeInTheDocument();
    expect(screen.getByTestId('settings-telemetry-status')).toHaveAttribute('role', 'alert');

    clearLever();
    fireEvent.change(selectEl('settings-telemetry-retention'), { target: { value: '30' } });
    await flushAsync();

    expect(screen.queryByTestId('telemetry-tracingEnabled-error')).toBeNull();
    expect(screen.queryByTestId('telemetry-tracingEnabled-feedback')).toBeNull();
    expect(screen.getByTestId('telemetry-retentionDays-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('settings-telemetry-status')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('settings-telemetry-status').textContent).toBe('Saved');
    expect(db.get('tracing.retention_days')).toBe('30');
    expect(db.has('tracing.enabled')).toBe(false);
  });
});

// ── Saving → Saved feedback and live region consistency ──────────────────────

describe('TelemetrySettings — saving → saved feedback and live region consistency (R-3.1, Q-16)', () => {
  it('shows Saving… while in flight then Saved at the control and in the section live region', async () => {
    await renderLoaded();

    let releaseSave!: () => void;
    saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });

    fireEvent.change(selectEl('settings-telemetry-retention'), { target: { value: '30' } });
    await flushAsync();

    const savingFeedback = screen.getByTestId('telemetry-retentionDays-feedback');
    expect(savingFeedback).toHaveAttribute('role', 'status');
    expect(savingFeedback.textContent).toBe('Saving…');
    const savingStatus = screen.getByTestId('settings-telemetry-status');
    expect(savingStatus).toHaveAttribute('role', 'status');
    expect(savingStatus.textContent).toBe('Saving…');

    saveGate = null;
    releaseSave();
    await flushAsync();

    expect(screen.getByTestId('telemetry-retentionDays-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('settings-telemetry-status').textContent).toBe('Saved');
    expect(screen.getByTestId('settings-telemetry-status')).toHaveAttribute('role', 'status');
    expect(db.get('tracing.retention_days')).toBe('30');
  });
});

// ── Purge confirmation ───────────────────────────────────────────────────────

describe('TelemetrySettings — purge confirmation via SettingsDestructiveConfirm (R-2.1–R-2.4, Q-11, Q-13–Q-15)', () => {
  it('opens one alertdialog with the consequence copy, ack gate, initial focus Cancel; cancel/Escape perform nothing and return focus', async () => {
    const user = userEvent.setup();
    await renderLoaded();

    const trigger = screen.getByTestId('settings-telemetry-purge');
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toBe(screen.getByTestId('settings-telemetry-purge-confirm'));
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    const title = screen.getByTestId('settings-destructive-title');
    expect(title).toHaveTextContent('Purge telemetry data?');
    expect(title.tagName).not.toMatch(/^H[1-6]$/);
    expect(dialog).toHaveAttribute('aria-labelledby', title.id);
    expect(screen.getByTestId('settings-destructive-consequence')).toHaveTextContent(
      'This permanently deletes all stored telemetry data — spans, metrics, and logs. This action cannot be undone.',
    );
    expect(
      screen.getByText('I understand this permanently deletes all telemetry data'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('settings-telemetry-purge-confirm-error')).toBeNull();

    // Initial focus lands on Cancel.
    const cancel = screen.getByTestId('settings-telemetry-purge-confirm-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());

    // Irreversible: the confirm is disabled until the acknowledgement is checked.
    const confirm = screen.getByTestId('settings-telemetry-purge-confirm-run');
    const ack = screen.getByTestId('settings-telemetry-purge-confirm-ack');
    expect(ack).not.toBeChecked();
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(purgeInvoked()).toBe(0);

    // Ack enables confirm; cancel still performs nothing and returns focus to the trigger.
    fireEvent.click(ack);
    await waitFor(() => expect(confirm).not.toBeDisabled());
    fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(purgeInvoked()).toBe(0);
    expect(saved).toHaveLength(0);

    // Re-open: the ack resets to unchecked and the confirm is gated again.
    fireEvent.click(trigger);
    const reConfirm = await screen.findByTestId('settings-telemetry-purge-confirm-run');
    await waitFor(() =>
      expect(screen.getByTestId('settings-telemetry-purge-confirm-ack')).not.toBeChecked(),
    );
    expect(reConfirm).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByTestId('settings-telemetry-purge-confirm-cancel')).toHaveFocus(),
    );

    // Escape dismisses without purging and returns focus to the trigger.
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(purgeInvoked()).toBe(0);
  });

  it('acknowledged confirm purges exactly once, closes, refreshes stats and returns focus to the trigger', async () => {
    await renderLoaded();

    const trigger = screen.getByTestId('settings-telemetry-purge');
    const statsCallsBefore = invoked.filter((c) => c.command === 'telemetry_get_stats').length;

    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    const confirm = screen.getByTestId('settings-telemetry-purge-confirm-run');
    fireEvent.click(screen.getByTestId('settings-telemetry-purge-confirm-ack'));
    await waitFor(() => expect(confirm).not.toBeDisabled());

    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await flushAsync();

    expect(purgeInvoked()).toBe(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());

    const statsCallsAfter = invoked.filter((c) => c.command === 'telemetry_get_stats').length;
    expect(statsCallsAfter).toBe(statsCallsBefore + 1);
    expect(screen.getByTestId('settings-telemetry-purge')).not.toBeDisabled();
  });

  it('a rejected purge keeps the dialog open with an inline role="alert" error and the acknowledgement preserved', async () => {
    purgeShouldFail = true;
    await renderLoaded();

    const trigger = screen.getByTestId('settings-telemetry-purge');
    fireEvent.click(trigger);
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
    expect(screen.getByTestId('settings-telemetry-purge-confirm-ack')).toBeChecked();

    // Clear the failure, close and re-open the dialog (the primitive's confirm
    // is at-most-once per open), then confirm → succeeds and returns focus.
    purgeShouldFail = false;
    fireEvent.click(screen.getByTestId('settings-telemetry-purge-confirm-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());

    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('settings-telemetry-purge-confirm-ack'));
    const retryConfirm = screen.getByTestId('settings-telemetry-purge-confirm-run');
    await waitFor(() => expect(retryConfirm).not.toBeDisabled());
    fireEvent.click(retryConfirm);
    await flushAsync();

    expect(purgeInvoked()).toBe(2);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('the purge trigger keeps the destructive token treatment and the compact stats line stays behind the dialog', async () => {
    statsResponse = { spanCount: 3, metricPointCount: 4, logCount: 5, storageBytes: 2048 };
    await renderLoaded();

    const trigger = screen.getByTestId('settings-telemetry-purge');
    expect(trigger).toHaveTextContent('Purge All Telemetry');
    // The token treatment replaces the retired white-on-status fill.
    expect(trigger.textContent).not.toMatch(/\bwhite\b/i);

    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    expect(screen.getByText('3 spans')).toBeInTheDocument();
    expect(screen.getByText('4 metrics')).toBeInTheDocument();
    expect(screen.getByText('5 logs')).toBeInTheDocument();
    expect(screen.getByText('2.0 KB')).toBeInTheDocument();
  });
});

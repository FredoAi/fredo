/**
 * Spec #3488 ST-5 — Database (Postgres) settings functional suite (QA row Q-23).
 *
 * Covers the ST-5 capsule's EARS clauses:
 *  - R-1.1 per-field draft resets (`settings-postgres-port-mode-reset`,
 *    `settings-postgres-port-reset`, `settings-postgres-verbosity-reset`) set
 *    the draft default, are disabled at default, never write outside Apply, and
 *    commit through the single `applyPostgresConfig` batch;
 *  - R-1.2 section default-reset (`settings-postgres-reset-section`) resets the
 *    drafts only, carries the draft-only consequence copy (`Nothing changes
 *    until you choose Apply.`), needs no acknowledgement, and never invokes
 *    `resetPostgresDatabase`;
 *  - R-1.4 "Reset database" is NEVER a default-reset: the default-reset set is
 *    exactly the four affordances, and driving every one of them produces zero
 *    `resetPostgresDatabase` invocations;
 *  - R-2.1–R-2.4 Reset database routes through the shared
 *    `SettingsDestructiveConfirm` alertdialog mapped to the carried testids:
 *    role=alertdialog, aria-modal, preserved title/consequence copy, initial
 *    focus Cancel, acknowledgement gate (confirm disabled until ack, ack reset
 *    on re-open), cancel/Escape performs nothing, focus returns to the trigger,
 *    double confirm invokes at most once;
 *  - failure surface: a reset failure renders inside the dialog's inline
 *    `role="alert"` line (verbatim) with the dialog open.
 *
 * The PostgreSQL store is mocked at the module boundary so every assertion is
 * about the pane's draft/confirm behavior; the store's own normalization and
 * constants are the real module (`importOriginal`).
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import type { PgConfigView, PgSupervisorStatusView } from '@/applications/postgres/postgresConfigStore';
import { PostgresSettings } from '../PostgresSettings';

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
const SECTION_CONSEQUENCE =
  'This sets Port mode to Automatic and Log verbosity to info in the form. Nothing changes until you choose Apply.';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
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

/** Render the pane and wait until the initial config/supervisor read settles. */
async function renderLoaded(): Promise<void> {
  renderWithChakra(<PostgresSettings />);
  await waitFor(() => expect(screen.getByTestId('settings-postgres-password')).toBeEnabled());
}

/**
 * Expand the section's `settings-postgres-advanced` disclosure (#3497 ST-3).
 * Log verbosity now lives behind it (collapsed by default), so any row that
 * OPERATES the verbosity control expands first.
 */
function expandAdvanced(): void {
  const trigger = screen.getByTestId('settings-postgres-advanced-trigger');
  if (trigger.getAttribute('aria-expanded') === 'false') {
    fireEvent.click(trigger);
  }
}

/** Switch the draft Port mode to Fixed and type a fixed port. */
async function chooseFixedPort(portText: string): Promise<void> {
  fireEvent.click(screen.getByTestId('settings-postgres-port-mode-fixed'));
  await waitFor(() => expect(screen.getByTestId('settings-postgres-port-input')).toBeInTheDocument());
  fireEvent.change(screen.getByTestId('settings-postgres-port-input'), {
    target: { value: portText },
  });
}

/** Select a Log verbosity draft value (expanding the Advanced disclosure first). */
function chooseVerbosity(value: string): void {
  expandAdvanced();
  fireEvent.change(screen.getByTestId('settings-postgres-log-verbosity'), {
    target: { value },
  });
}

function portModeChecked(mode: 'auto' | 'fixed'): string | null {
  return screen.getByTestId(`settings-postgres-port-mode-${mode}`).getAttribute('aria-checked');
}

function verbosityValue(): string {
  return (screen.getByTestId('settings-postgres-log-verbosity') as HTMLSelectElement).value;
}

/** Open, acknowledge and confirm the Reset database dialog. */
async function confirmResetDatabase(): Promise<void> {
  fireEvent.click(screen.getByTestId('settings-postgres-reset'));
  const ack = await screen.findByTestId('settings-postgres-reset-ack');
  fireEvent.click(ack);
  const confirm = screen.getByTestId('settings-postgres-reset-confirm');
  await waitFor(() => expect(confirm).not.toBeDisabled());
  await userEvent.setup().click(confirm);
}

// ── Per-field draft resets (R-1.1) ───────────────────────────────────────────

describe('#3488 ST-5 — Database per-field draft resets (R-1.1)', () => {
  it('renders the reset affordances, disabled at default, with no password reset control', async () => {
    await renderLoaded();

    const section = screen.getByTestId('settings-postgres-section');
    const portModeReset = within(section).getByTestId('settings-postgres-port-mode-reset');
    const portReset = within(section).getByTestId('settings-postgres-port-reset');
    const verbosityReset = within(section).getByTestId('settings-postgres-verbosity-reset');
    const sectionReset = within(section).getByTestId('settings-postgres-reset-section');

    expect(portModeReset).toHaveAttribute('aria-label', 'Reset Port mode to default');
    expect(portReset).toHaveAttribute('aria-label', 'Reset Port to default');
    expect(verbosityReset).toHaveAttribute('aria-label', 'Reset Log verbosity to default');
    expect(sectionReset).toHaveTextContent('Reset section to defaults');

    // Drafts hydrated from the automatic/info config are all at defaults.
    expect(portModeReset).toBeDisabled();
    expect(portReset).toBeDisabled();
    expect(verbosityReset).toBeDisabled();
    expect(sectionReset).toBeDisabled();

    // The password stays write-only and is never reset-able.
    expect(within(section).queryByLabelText(/reset.*password/i)).toBeNull();
  });

  it('port-mode reset sets Port mode to Automatic, clears the fixed port text, and never writes', async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await chooseFixedPort('5439');

    const portModeReset = screen.getByTestId('settings-postgres-port-mode-reset');
    expect(portModeReset).toBeEnabled();
    expect(screen.getByTestId('settings-postgres-port-reset')).toBeEnabled();
    expect(screen.getByTestId('settings-postgres-apply')).toBeEnabled();

    await user.click(portModeReset);

    expect(portModeChecked('auto')).toBe('true');
    expect(screen.queryByTestId('settings-postgres-port-input')).toBeNull();
    // Draft now equals the persisted config, so Apply has nothing to commit.
    expect(screen.getByTestId('settings-postgres-apply')).toBeDisabled();
    expect(portModeReset).toBeDisabled();
    expect(applyPostgresConfigMock).not.toHaveBeenCalled();
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
  });

  it('port reset clears the fixed-port text and leaves Apply disabled until a valid port or Automatic', async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await chooseFixedPort('5439');

    const portReset = screen.getByTestId('settings-postgres-port-reset');
    const portInput = screen.getByTestId('settings-postgres-port-input') as HTMLInputElement;
    expect(portReset).toBeEnabled();
    expect(screen.getByTestId('settings-postgres-apply')).toBeEnabled();

    await user.click(portReset);

    expect(portInput.value).toBe('');
    expect(portInput).toHaveAttribute('aria-invalid', 'true');
    // portValid is false while Fixed has no port — preserved: Apply disabled.
    expect(screen.getByTestId('settings-postgres-apply')).toBeDisabled();
    expect(portReset).toBeDisabled();
    expect(applyPostgresConfigMock).not.toHaveBeenCalled();
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();

    // A valid port re-enables Apply (draft Fixed + 5440 differs from auto persisted).
    fireEvent.change(portInput, { target: { value: '5440' } });
    expect(screen.getByTestId('settings-postgres-apply')).toBeEnabled();
    expect(portReset).toBeEnabled();
  });

  it('port reset is disabled under Automatic even with leftover text', async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await chooseFixedPort('5439');

    // Return to Automatic — the fixed port text is no longer the control's draft.
    fireEvent.click(screen.getByTestId('settings-postgres-port-mode-auto'));
    await waitFor(() => expect(screen.queryByTestId('settings-postgres-port-input')).toBeNull());
    expect(screen.getByTestId('settings-postgres-port-reset')).toBeDisabled();

    // Switching back to Fixed still shows the draft text; the reset clears it.
    fireEvent.click(screen.getByTestId('settings-postgres-port-mode-fixed'));
    await waitFor(() => expect(screen.getByTestId('settings-postgres-port-input')).toBeInTheDocument());
    await user.click(screen.getByTestId('settings-postgres-port-reset'));
    expect((screen.getByTestId('settings-postgres-port-input') as HTMLInputElement).value).toBe('');
  });

  it('verbosity reset returns Log verbosity to info, is disabled at default, and never writes', async () => {
    const user = userEvent.setup();
    await renderLoaded();
    chooseVerbosity('debug1');
    await waitFor(() => expect(verbosityValue()).toBe('debug1'));

    const verbosityReset = screen.getByTestId('settings-postgres-verbosity-reset');
    expect(verbosityReset).toBeEnabled();
    await user.click(verbosityReset);

    expect(verbosityValue()).toBe('info');
    expect(verbosityReset).toBeDisabled();
    expect(screen.getByTestId('settings-postgres-apply')).toBeDisabled();
    expect(applyPostgresConfigMock).not.toHaveBeenCalled();
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
  });

  it('per-field resets set the draft defaults and Apply commits them through the single applyPostgresConfig batch', async () => {
    const user = userEvent.setup();
    getPostgresConfigMock.mockResolvedValue(FIXED_DEBUG_CONFIG);
    await renderLoaded();

    // Drafts hydrate from the persisted fixed/5439/debug1 config.
    expect(portModeChecked('fixed')).toBe('true');
    expect((screen.getByTestId('settings-postgres-port-input') as HTMLInputElement).value).toBe('5439');
    expect(verbosityValue()).toBe('debug1');
    expect(screen.getByTestId('settings-postgres-apply')).toBeDisabled();

    expandAdvanced();
    await user.click(screen.getByTestId('settings-postgres-port-reset'));
    await user.click(screen.getByTestId('settings-postgres-port-mode-reset'));
    await user.click(screen.getByTestId('settings-postgres-verbosity-reset'));

    expect(portModeChecked('auto')).toBe('true');
    expect(screen.queryByTestId('settings-postgres-port-input')).toBeNull();
    expect(verbosityValue()).toBe('info');
    // No per-field write: the draft default commits through the Apply batch only.
    expect(applyPostgresConfigMock).not.toHaveBeenCalled();
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();

    const apply = screen.getByTestId('settings-postgres-apply');
    expect(apply).toBeEnabled();
    await user.click(apply);

    await waitFor(() => expect(applyPostgresConfigMock).toHaveBeenCalledTimes(1));
    const payload = applyPostgresConfigMock.mock.calls[0][0] as {
      port: number | null;
      logVerbosity: string;
      newPassword?: string;
    };
    expect(payload).toMatchObject({ port: null, logVerbosity: 'info' });
    expect(payload.newPassword).toBeUndefined();
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByTestId('settings-postgres-apply-result')).toHaveTextContent(
        'Database restarted and reconnected.',
      ),
    );
  });
});

// ── Section default-reset (R-1.2) ────────────────────────────────────────────

describe('#3488 ST-5 — Database section default-reset (R-1.2)', () => {
  it('confirms with the draft-only consequence copy, resets drafts only, and never resets the database', async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await chooseFixedPort('5439');
    chooseVerbosity('debug1');
    await waitFor(() => expect(verbosityValue()).toBe('debug1'));

    const sectionReset = screen.getByTestId('settings-postgres-reset-section');
    expect(sectionReset).toBeEnabled();
    await user.click(sectionReset);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toBe(screen.getByTestId('settings-reset-dialog'));
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Reset form to defaults')).toBeInTheDocument();
    expect(screen.getByText(SECTION_CONSEQUENCE)).toBeInTheDocument();
    // Reversible: no acknowledgement checkbox.
    expect(screen.queryByTestId('settings-reset-ack')).toBeNull();

    const cancel = screen.getByTestId('settings-reset-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());

    const confirm = screen.getByTestId('settings-reset-confirm');
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    expect(portModeChecked('auto')).toBe('true');
    expect(screen.queryByTestId('settings-postgres-port-input')).toBeNull();
    expect(verbosityValue()).toBe('info');
    // The draft now equals the persisted config: nothing to commit.
    expect(screen.getByTestId('settings-postgres-apply')).toBeDisabled();
    expect(sectionReset).toBeDisabled();
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
    expect(applyPostgresConfigMock).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    // The section reset disables itself once the drafts equal the defaults; a
    // disabled trigger cannot receive focus, so focus return is asserted on the
    // Reset database dialog (where the trigger stays enabled).
  });

  it('cancelling the section reset leaves the drafts unchanged and performs no reset', async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await chooseFixedPort('5439');
    chooseVerbosity('debug1');
    await waitFor(() => expect(verbosityValue()).toBe('debug1'));

    await user.click(screen.getByTestId('settings-postgres-reset-section'));
    const cancel = await screen.findByTestId('settings-reset-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());
    await user.click(cancel);

    expect(portModeChecked('fixed')).toBe('true');
    expect((screen.getByTestId('settings-postgres-port-input') as HTMLInputElement).value).toBe('5439');
    expect(verbosityValue()).toBe('debug1');
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
    expect(applyPostgresConfigMock).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });
});

// ── Reset database destructive confirmation (R-1.4, R-2.1–R-2.4) ─────────────

describe('#3488 ST-5 — Reset database confirmation (R-1.4, R-2.1–R-2.4)', () => {
  it('opens the shared alertdialog with carried testids, preserved copy, Cancel focus, and the ack gate', async () => {
    const user = userEvent.setup();
    await renderLoaded();

    const trigger = screen.getByTestId('settings-postgres-reset');
    expect(trigger).toHaveTextContent('Reset database…');
    await user.click(trigger);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toBe(screen.getByTestId('settings-postgres-reset-dialog'));
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('settings-postgres-reset-dialog')).toBeInTheDocument();

    // Title is the Dialog.Title (never a heading element) and labels the dialog.
    const title = screen.getByText('Reset the database?');
    expect(title.tagName).not.toMatch(/^H[1-6]$/);
    const labelledBy = dialog.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)).toBe(title);

    // Consequence copy preserved verbatim.
    expect(screen.getByText(RESET_CONSEQUENCE)).toBeInTheDocument();
    expect(screen.getByText('I understand all data will be deleted.')).toBeInTheDocument();

    const cancel = screen.getByTestId('settings-postgres-reset-cancel');
    const confirm = screen.getByTestId('settings-postgres-reset-confirm');
    const ack = screen.getByTestId('settings-postgres-reset-ack');
    expect(cancel).toHaveTextContent('Cancel');
    expect(confirm).toHaveTextContent('Reset database');

    // Initial focus lands on Cancel.
    await waitFor(() => expect(cancel).toHaveFocus());

    // Irreversible: confirm disabled until acknowledged; clicking it does nothing.
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('settings-postgres-reset-error')).toBeNull();

    fireEvent.click(ack);
    await waitFor(() => expect(confirm).not.toBeDisabled());
    expect(ack).toBeChecked();

    await user.click(confirm);
    await waitFor(() => expect(resetPostgresDatabaseMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());

    // Re-open: the acknowledgement resets and the confirm is gated again.
    await user.click(trigger);
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('settings-postgres-reset-ack')).not.toBeChecked());
    expect(screen.getByTestId('settings-postgres-reset-confirm')).toBeDisabled();
  });

  it('cancel and Escape perform no change and return focus to the trigger', async () => {
    const user = userEvent.setup();
    await renderLoaded();
    const trigger = screen.getByTestId('settings-postgres-reset');

    // Cancel path (even with the ack checked).
    await user.click(trigger);
    const ack = await screen.findByTestId('settings-postgres-reset-ack');
    fireEvent.click(ack);
    const cancel = screen.getByTestId('settings-postgres-reset-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());
    await user.click(cancel);

    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());

    // Escape path.
    await user.click(trigger);
    await screen.findByRole('alertdialog');
    // G-528: the dialog's deferred activation registers the dismissable
    // layer (Escape listener) first, then lands initial focus on Cancel;
    // await that focus precondition before dispatching the key.
    const escapeCancel = screen.getByTestId('settings-postgres-reset-cancel');
    await waitFor(() => expect(escapeCancel).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('double-activating the enabled confirm invokes resetPostgresDatabase at most once', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByTestId('settings-postgres-reset'));
    const ack = await screen.findByTestId('settings-postgres-reset-ack');
    fireEvent.click(ack);
    const confirm = screen.getByTestId('settings-postgres-reset-confirm');
    await waitFor(() => expect(confirm).not.toBeDisabled());

    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(resetPostgresDatabaseMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(resetPostgresDatabaseMock).toHaveBeenCalledTimes(1);
  });

  it('renders a reset failure verbatim inside the dialog inline role=alert line and keeps the dialog open', async () => {
    await renderLoaded();
    resetPostgresDatabaseMock.mockResolvedValueOnce({
      ok: false,
      error: 'forced reset failure probe-3488',
      port: null,
    });

    await confirmResetDatabase();

    const errorLine = await screen.findByTestId('settings-postgres-reset-error');
    expect(errorLine).toHaveAttribute('role', 'alert');
    expect(errorLine.textContent).toBe('forced reset failure probe-3488');
    // The dialog stays open on failure.
    expect(screen.getByTestId('settings-postgres-reset-dialog')).toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('renders a thrown reset failure verbatim inside the dialog and keeps the dialog open', async () => {
    await renderLoaded();
    resetPostgresDatabaseMock.mockRejectedValueOnce(new Error('reset exploded'));

    await confirmResetDatabase();

    const errorLine = await screen.findByTestId('settings-postgres-reset-error');
    expect(errorLine).toHaveAttribute('role', 'alert');
    expect(errorLine.textContent).toBe('reset exploded');
    expect(screen.getByTestId('settings-postgres-reset-dialog')).toBeInTheDocument();
  });
});

// ── Enumeration: Reset database is never a default-reset (R-1.4) ─────────────

describe('#3488 ST-5 — Reset database is never a default-reset (R-1.4)', () => {
  it('enumerates exactly the four default-reset affordances and drives every one with zero resetPostgresDatabase invocations', async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await chooseFixedPort('5439');
    chooseVerbosity('debug1');
    await waitFor(() => expect(verbosityValue()).toBe('debug1'));

    const section = screen.getByTestId('settings-postgres-section');
    const resetTestIds = within(section)
      .getAllByRole('button')
      .map((element) => element.getAttribute('data-testid'))
      .filter((id): id is string => typeof id === 'string' && id.includes('reset'))
      .sort();

    expect(resetTestIds).toEqual(
      [
        'settings-postgres-port-mode-reset',
        'settings-postgres-port-reset',
        'settings-postgres-verbosity-reset',
        'settings-postgres-reset-section',
        // The destructive Reset database trigger is a separate action.
        'settings-postgres-reset',
      ].sort(),
    );

    const defaultResetIds = resetTestIds.filter((id) => id !== 'settings-postgres-reset');
    expect(defaultResetIds).toEqual(
      [
        'settings-postgres-port-mode-reset',
        'settings-postgres-port-reset',
        'settings-postgres-verbosity-reset',
        'settings-postgres-reset-section',
      ].sort(),
    );

    // None of the default-reset affordances is named or exposed as Reset database.
    for (const id of defaultResetIds) {
      const control = screen.getByTestId(id);
      if (id === 'settings-postgres-reset-section') {
        expect(control).toHaveTextContent('Reset section to defaults');
        expect(control.textContent).not.toContain('Reset database');
      } else {
        const name = control.getAttribute('aria-label') ?? '';
        expect(name).toMatch(/^Reset .+ to default$/);
        expect(name).not.toMatch(/database/i);
      }
    }
    expect(screen.getByTestId('settings-postgres-reset')).toHaveTextContent('Reset database…');

    // Drive every default-reset control: per-field resets.
    await user.click(screen.getByTestId('settings-postgres-port-reset'));
    await user.click(screen.getByTestId('settings-postgres-port-mode-reset'));
    await user.click(screen.getByTestId('settings-postgres-verbosity-reset'));
    // Drive the section default-reset (open → confirm).
    await chooseFixedPort('5439');
    chooseVerbosity('debug1');
    await waitFor(() => expect(verbosityValue()).toBe('debug1'));
    await user.click(screen.getByTestId('settings-postgres-reset-section'));
    await user.click(await screen.findByTestId('settings-reset-confirm'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    // Zero database resets and zero writes outside the Apply batch.
    expect(resetPostgresDatabaseMock).not.toHaveBeenCalled();
    expect(applyPostgresConfigMock).not.toHaveBeenCalled();

    // Only the acknowledged Reset database confirm invokes resetPostgresDatabase.
    await user.click(screen.getByTestId('settings-postgres-reset'));
    const ack = await screen.findByTestId('settings-postgres-reset-ack');
    expect(screen.getByTestId('settings-postgres-reset-confirm')).toBeDisabled();
    fireEvent.click(ack);
    await waitFor(() => expect(screen.getByTestId('settings-postgres-reset-confirm')).not.toBeDisabled());
    await user.click(screen.getByTestId('settings-postgres-reset-confirm'));
    await waitFor(() => expect(resetPostgresDatabaseMock).toHaveBeenCalledTimes(1));
  });
});

// ── Explicit read states (Spec #3497 ST-3, REQ-3.7) ──────────────────────────

describe('#3497 ST-3 — Database explicit read states (REQ-3.7)', () => {
  it('a failed config read renders settings-postgres-load-error and does NOT present defaults as the stored config', async () => {
    getPostgresConfigMock.mockRejectedValueOnce(new Error('pg_config_get transport down'));

    renderWithChakra(<PostgresSettings />);

    const error = await screen.findByTestId('settings-postgres-load-error');
    expect(error).toHaveAttribute('role', 'alert');
    expect(error).toHaveTextContent('Could not load the database configuration.');
    expect(error).toHaveTextContent('Your stored settings are unchanged. Retry to read them again.');

    // The drafts are NOT rendered as if they held DEFAULT_PG_CONFIG.
    expect(screen.queryByTestId('settings-postgres-password')).toBeNull();
    expect(screen.queryByTestId('settings-postgres-apply')).toBeNull();
    expect(screen.queryByTestId('settings-postgres-empty')).toBeNull();

    // The always-mounted continuous-feedback strip stays present.
    expect(screen.getByTestId('settings-postgres-status')).toBeInTheDocument();
  });

  it('a not-ready supervisor AFTER a successful read renders the NEUTRAL settings-postgres-empty with the controls mounted and disabled', async () => {
    getPgSupervisorStatusMock.mockResolvedValueOnce({ state: 'disabled' });

    renderWithChakra(<PostgresSettings />);
    const empty = await screen.findByTestId('settings-postgres-empty');
    expect(empty).toHaveTextContent('Database is not ready.');

    // Neutral, never the error treatment; the failed-read arm is absent.
    expect(screen.queryByTestId('settings-postgres-load-error')).toBeNull();

    // Controls stay MOUNTED and disabled so the pane is never blank.
    expect(screen.getByTestId('settings-postgres-password')).toBeDisabled();
    expect(screen.getByTestId('settings-postgres-apply')).toBeDisabled();
    expect(screen.getByTestId('settings-postgres-reset')).toBeDisabled();
  });

  it('a ready supervisor renders NEITHER arm and enables the controls (green-green control)', async () => {
    await renderLoaded();

    expect(screen.queryByTestId('settings-postgres-empty')).toBeNull();
    expect(screen.queryByTestId('settings-postgres-load-error')).toBeNull();
    expect(screen.getByTestId('settings-postgres-password')).toBeEnabled();
  });
});

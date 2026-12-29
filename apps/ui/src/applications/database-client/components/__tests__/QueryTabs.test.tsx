/**
 * QueryTabs tests (Spec #2950, ST-5).
 *
 * Pins R-3.1 (independent per-tab SQL + results; tab strip scrolls and only the
 * label ellipsizes), R-3.2/R-3.6 (default Run is mode:single; Run all is
 * explicit), R-3.5 (error surface) and R-5.3 UI (destructive confirmation echoes
 * the statement hash only after an explicit confirm).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { QueryTabs } from '../QueryTabs';
import type { DbQueryOutcome, DbResultSet } from '../../lib/types';

vi.mock('../../lib/api', () => ({
  dbQueryExecute: vi.fn(),
  dbResultPage: vi.fn(),
  normalizeDbError: (error: unknown) =>
    Array.isArray(error)
      ? error.map((item) => String(item)).join('; ')
      : error instanceof Error
        ? error.message
        : String(error),
}));

import { dbQueryExecute } from '../../lib/api';

const dbQueryExecuteMock = vi.mocked(dbQueryExecute);

const set: DbResultSet = {
  resultSetId: 'rs-1',
  columns: [{ name: 'value', typeName: 'text' }],
  rows: [['one']],
  rowCountLoaded: 1,
  hasMore: false,
  truncated: false,
  durationMs: 2,
};

function outcome(overrides: Partial<DbQueryOutcome> = {}): DbQueryOutcome {
  return { resultSets: [], confirmationRequired: null, error: null, ...overrides };
}

const editor = (): HTMLTextAreaElement =>
  screen.getByTestId('db-query-editor') as HTMLTextAreaElement;

/**
 * Build a pointer event with clientX/clientY/pointerId explicitly defined. jsdom
 * does not propagate PointerEvent init props onto the created event, so a plain
 * bubbling Event with the properties defined is the reliable simulation.
 */
function makePointerEvent(
  type: string,
  init: { clientX?: number; clientY?: number; pointerId?: number },
): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true, composed: true });
  Object.defineProperty(ev, 'clientX', { value: init.clientX ?? 0, configurable: true });
  Object.defineProperty(ev, 'clientY', { value: init.clientY ?? 0, configurable: true });
  Object.defineProperty(ev, 'pointerId', { value: init.pointerId ?? 1, configurable: true });
  return ev;
}

/**
 * The editor-row Box the workspace sizes: `<Textarea data-testid="db-query-editor">`
 * → relative Box → SqlEditor root Flex → the height-bearing Box (QueryTabs.tsx:465).
 */
function editorRowBox(): HTMLElement {
  const textarea = screen.getByTestId('db-query-editor');
  const box = textarea.parentElement?.parentElement?.parentElement;
  if (!box) throw new Error('editor row box not found');
  return box;
}

beforeEach(() => {
  dbQueryExecuteMock.mockReset();
  dbQueryExecuteMock.mockResolvedValue(outcome());
});

afterEach(() => {
  cleanup();
  // Spec #3556 ST-5 round 3 — the exit-delay discriminator appends a stand-in
  // `[role="alertdialog"]` to `document.body` (GLOBAL state): sweep it in the
  // SHARED teardown so a leftover node can never redden a later pin (G-565).
  document
    .querySelectorAll(`[data-testid="${STAND_IN_DIALOG_TESTID}"]`)
    .forEach((node) => node.remove());
});

describe('QueryTabs — tab strip (R-3.1 / G-273 / G-274)', () => {
  it('scrolls horizontally and ellipsizes only the tab label (close + dirty exempt)', () => {
    renderWithChakra(<QueryTabs connectionId="c1" />);

    const strip = screen.getByTestId('db-query-tabs');
    expect(getComputedStyle(strip).overflowX).toBe('auto');
    expect(getComputedStyle(strip).overflowY).toBe('hidden');

    const tab = screen.getAllByTestId('db-query-tab')[0];
    const label = within(tab).getByTestId('db-query-tab-label');
    expect(getComputedStyle(label).textOverflow).toBe('ellipsis');
    expect(getComputedStyle(label).overflow).toBe('hidden');
    expect(getComputedStyle(label).whiteSpace).toBe('nowrap');

    const close = within(tab).getByTestId('db-query-tab-close');
    expect(getComputedStyle(close).flexShrink).toBe('0');
    expect(getComputedStyle(close).textOverflow).not.toBe('ellipsis');

    // Editing marks the tab dirty; the dirty indicator is exempt from the clamp.
    fireEvent.change(editor(), { target: { value: 'SELECT 1' } });
    const dirty = within(screen.getAllByTestId('db-query-tab')[0]).getByTestId('db-query-tab-dirty');
    expect(getComputedStyle(dirty).flexShrink).toBe('0');
    expect(getComputedStyle(dirty).textOverflow).not.toBe('ellipsis');
  });

  it('keeps SQL and results independent per tab', () => {
    renderWithChakra(<QueryTabs connectionId="c1" />);

    fireEvent.change(editor(), { target: { value: 'SELECT 1' } });
    expect(editor().value).toBe('SELECT 1');

    fireEvent.click(screen.getByTestId('db-query-tab-new'));
    expect(screen.getAllByTestId('db-query-tab')).toHaveLength(2);
    expect(editor().value).toBe('');

    fireEvent.change(editor(), { target: { value: 'SELECT 2' } });
    expect(editor().value).toBe('SELECT 2');

    fireEvent.click(screen.getAllByTestId('db-query-tab')[0]);
    expect(editor().value).toBe('SELECT 1');
  });

  it('adds and closes tabs, never closing the last one', () => {
    renderWithChakra(<QueryTabs connectionId="c1" />);

    fireEvent.click(screen.getByTestId('db-query-tab-new'));
    expect(screen.getAllByTestId('db-query-tab')).toHaveLength(2);

    fireEvent.click(within(screen.getAllByTestId('db-query-tab')[1]).getByTestId('db-query-tab-close'));
    expect(screen.getAllByTestId('db-query-tab')).toHaveLength(1);

    fireEvent.click(within(screen.getAllByTestId('db-query-tab')[0]).getByTestId('db-query-tab-close'));
    expect(screen.getAllByTestId('db-query-tab')).toHaveLength(1);
  });
});

describe('QueryTabs — run scope (R-3.2/R-3.6)', () => {
  it('defaults Run to mode:single with the caret statement scope', async () => {
    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'SELECT 1; SELECT 2;' } });

    fireEvent.click(screen.getByTestId('db-query-run'));

    await waitFor(() => expect(dbQueryExecuteMock).toHaveBeenCalledTimes(1));
    expect(dbQueryExecuteMock).toHaveBeenCalledWith({
      connectionId: 'c1',
      sql: 'SELECT 1; SELECT 2;',
      mode: 'single',
      selection: { start: 10, end: 18 },
      confirmedStatementHashes: [],
      limit: 100,
    });
  });

  it('sends mode:all only from the explicit Run all action', async () => {
    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'SELECT 1; SELECT 2;' } });

    fireEvent.click(screen.getByTestId('db-query-run-all'));

    await waitFor(() => expect(dbQueryExecuteMock).toHaveBeenCalledTimes(1));
    expect(dbQueryExecuteMock).toHaveBeenCalledWith({
      connectionId: 'c1',
      sql: 'SELECT 1; SELECT 2;',
      mode: 'all',
      selection: null,
      confirmedStatementHashes: [],
      limit: 100,
    });
  });

  it('forwards the stored default row limit as the first-page limit (QA-12)', async () => {
    renderWithChakra(<QueryTabs connectionId="c1" defaultRowLimit={150} />);
    fireEvent.change(editor(), { target: { value: 'SELECT * FROM qa_big' } });

    fireEvent.click(screen.getByTestId('db-query-run'));

    await waitFor(() => expect(dbQueryExecuteMock).toHaveBeenCalledTimes(1));
    expect(dbQueryExecuteMock.mock.calls[0][0].limit).toBe(150);
  });

  it('renders every result set from a Run all outcome in order', async () => {
    dbQueryExecuteMock.mockResolvedValue(
      outcome({
        resultSets: [
          { ...set, resultSetId: 'rs-1', rows: [['one']] },
          { ...set, resultSetId: 'rs-2', rows: [['two']] },
        ],
      }),
    );
    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'SELECT 1; SELECT 2;' } });

    fireEvent.click(screen.getByTestId('db-query-run-all'));

    await waitFor(() => expect(screen.getByTestId('db-resultsets')).toBeDefined());
    expect(screen.getAllByTestId('db-resultset-tab')).toHaveLength(2);
  });

  it('renders a typed query error with its position (R-3.5)', async () => {
    dbQueryExecuteMock.mockResolvedValue(
      outcome({ error: { kind: 'query', message: 'boom', line: 1, column: 3, position: 3 } }),
    );
    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'SELEC 1' } });

    fireEvent.click(screen.getByTestId('db-query-run'));

    await waitFor(() => expect(screen.getByTestId('db-query-error')).toBeDefined());
    expect(screen.getByTestId('db-query-error')).toHaveTextContent('boom');
    expect(screen.getByTestId('db-query-error-position')).toHaveTextContent('line 1, column 3');
  });
});

describe('QueryTabs — dropped connection (R-3.8)', () => {
  it('notifies the shell with the connection id when a query is typed connectionLost', async () => {
    dbQueryExecuteMock.mockResolvedValue(
      outcome({
        error: {
          kind: 'connectionLost',
          message: 'connection lost: the server is no longer reachable',
          line: null,
          column: null,
          position: null,
        },
      }),
    );
    const onConnectionLost = vi.fn();
    renderWithChakra(<QueryTabs connectionId="c1" onConnectionLost={onConnectionLost} />);
    fireEvent.change(editor(), { target: { value: 'SELECT 1' } });

    fireEvent.click(screen.getByTestId('db-query-run'));

    await waitFor(() => expect(onConnectionLost).toHaveBeenCalledWith('c1'));
    expect(onConnectionLost).toHaveBeenCalledTimes(1);
  });

  it('does not notify the shell for an ordinary typed error', async () => {
    dbQueryExecuteMock.mockResolvedValue(
      outcome({ error: { kind: 'query', message: 'boom', line: null, column: null, position: null } }),
    );
    const onConnectionLost = vi.fn();
    renderWithChakra(<QueryTabs connectionId="c1" onConnectionLost={onConnectionLost} />);
    fireEvent.change(editor(), { target: { value: 'SELEC 1' } });

    fireEvent.click(screen.getByTestId('db-query-run'));

    await waitFor(() => expect(screen.getByTestId('db-query-error')).toBeDefined());
    expect(onConnectionLost).not.toHaveBeenCalled();
  });
});

describe('QueryTabs — destructive confirmation (R-5.3 UI; #3556 ST-5 re-cut)', () => {
  const DESTRUCTIVE_ACK = 'I understand this statement changes data and cannot be undone';

  it('opens the shared alertdialog and echoes the hash only after ack + an explicit confirm', async () => {
    dbQueryExecuteMock
      .mockResolvedValueOnce(
        outcome({
          confirmationRequired: {
            statementClass: 'destructive',
            statementHash: 'h1',
            preview: 'DELETE FROM users',
          },
        }),
      )
      .mockResolvedValueOnce(outcome({ resultSets: [set] }));

    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DELETE FROM users' } });

    fireEvent.click(screen.getByTestId('db-query-run'));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'db-destructive-confirm');
    // ZERO role=dialog nodes: the migration replaced the bespoke dialog.
    expect(screen.queryAllByRole('dialog')).toHaveLength(0);

    // The ONE consequence string carries the class word AND the preview.
    const consequence = screen.getByTestId('db-destructive-consequence');
    expect(consequence).toHaveTextContent(
      'This statement is classified destructive. Running it can modify or delete data and cannot be undone. Nothing runs until you confirm.',
    );
    expect(consequence).toHaveTextContent('DELETE FROM users');

    // The retired bespoke hooks render ZERO nodes.
    expect(screen.queryByTestId('db-destructive-class')).toBeNull();
    expect(screen.queryByTestId('db-destructive-preview')).toBeNull();
    expect(screen.queryByTestId('db-destructive-backdrop')).toBeNull();

    // Nothing was executed on the first call beyond the refusal.
    expect(dbQueryExecuteMock).toHaveBeenCalledTimes(1);
    expect(dbQueryExecuteMock.mock.calls[0][0].confirmedStatementHashes).toEqual([]);

    // The acknowledgement gates Run statement.
    expect(screen.getByTestId('db-destructive-ack')).not.toBeChecked();
    expect(screen.getByTestId('db-destructive-run')).toBeDisabled();
    expect(screen.getByText(DESTRUCTIVE_ACK)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('db-destructive-run'));
    expect(dbQueryExecuteMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-run'));

    await waitFor(() => expect(dbQueryExecuteMock).toHaveBeenCalledTimes(2));
    expect(dbQueryExecuteMock.mock.calls[1][0].confirmedStatementHashes).toEqual(['h1']);
    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());
  });

  it('cancelling closes the dialog and executes nothing further', async () => {
    dbQueryExecuteMock.mockResolvedValue(
      outcome({
        confirmationRequired: {
          statementClass: 'unknown',
          statementHash: 'h2',
          preview: 'VACUUM',
        },
      }),
    );
    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'VACUUM' } });

    fireEvent.click(screen.getByTestId('db-query-run'));
    await screen.findByRole('alertdialog');
    expect(screen.getByTestId('db-destructive-consequence')).toHaveTextContent('VACUUM');

    fireEvent.click(screen.getByTestId('db-destructive-cancel'));
    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());
    expect(dbQueryExecuteMock).toHaveBeenCalledTimes(1);
    // `confirmedStatementHashes` is never extended by a cancel.
    expect(dbQueryExecuteMock.mock.calls[0][0].confirmedStatementHashes).toEqual([]);
  });

  it('Escape and overlay dismissal both CANCEL (deliberate change) and execute nothing', async () => {
    const user = userEvent.setup();
    dbQueryExecuteMock.mockResolvedValue(
      outcome({
        confirmationRequired: {
          statementClass: 'ddl',
          statementHash: 'h3',
          preview: 'DROP TABLE qa_3556',
        },
      }),
    );
    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DROP TABLE qa_3556' } });

    fireEvent.click(screen.getByTestId('db-query-run'));
    await screen.findByRole('alertdialog');
    // Even with the acknowledgement ticked, Escape performs nothing.
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    await waitFor(() => expect(screen.getByTestId('db-destructive-cancel')).toHaveFocus());
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(dbQueryExecuteMock).toHaveBeenCalledTimes(1);
  });

  it('captures the Run button as the trigger and returns focus to it on close (R-2.2)', async () => {
    dbQueryExecuteMock.mockResolvedValue(
      outcome({
        confirmationRequired: {
          statementClass: 'destructive',
          statementHash: 'h4',
          preview: 'DELETE FROM users',
        },
      }),
    );
    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DELETE FROM users' } });

    const run = screen.getByTestId('db-query-run');
    run.focus();
    fireEvent.click(run);

    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('db-destructive-cancel')).toHaveFocus());

    fireEvent.click(screen.getByTestId('db-destructive-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    // The primitive stayed mounted across open → closed, so focus returns to the
    // captured trigger — never document.body.
    await waitFor(() => expect(run).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
  });

  it('captures the editor as the trigger on the Ctrl+Enter path (R-2.2)', async () => {
    dbQueryExecuteMock.mockResolvedValue(
      outcome({
        confirmationRequired: {
          statementClass: 'write',
          statementHash: 'h5',
          preview: 'UPDATE users SET active = true',
        },
      }),
    );
    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'UPDATE users SET active = true' } });

    const textarea = editor();
    textarea.focus();
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });

    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('db-destructive-cancel')).toHaveFocus());

    fireEvent.click(screen.getByTestId('db-destructive-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(textarea).toHaveFocus());
  });

  it('a confirmed run echoes the exact statementHash and confirms at most once (R-2.3)', async () => {
    dbQueryExecuteMock
      .mockResolvedValueOnce(
        outcome({
          confirmationRequired: {
            statementClass: 'destructive',
            statementHash: 'h-exact',
            preview: 'DELETE FROM qa_3556',
          },
        }),
      )
      .mockResolvedValue(outcome({ resultSets: [set] }));

    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DELETE FROM qa_3556' } });
    fireEvent.click(screen.getByTestId('db-query-run'));
    await screen.findByRole('alertdialog');

    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    const confirm = screen.getByTestId('db-destructive-run');
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(dbQueryExecuteMock).toHaveBeenCalledTimes(2));
    expect(dbQueryExecuteMock.mock.calls[1][0].confirmedStatementHashes).toEqual(['h-exact']);
    // The dialog closed while the statement ran (the confirmation is nulled
    // BEFORE execute), so a second activation cannot re-run it.
    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());
    expect(dbQueryExecuteMock).toHaveBeenCalledTimes(2);
  });

  it('passes the captured triggerRef to the migrated adapter (source pin)', () => {
    const queryTabs = readFileSync(
      resolve(process.cwd(), 'src/applications/database-client/components/QueryTabs.tsx'),
      'utf8',
    );
    // The trigger is captured SYNCHRONOUSLY in handleRun, before execute.
    expect(queryTabs).toContain('captureDestructiveTrigger()');
    const handleRunStart = queryTabs.indexOf('const handleRun = useCallback');
    const handleRunBody = queryTabs.slice(handleRunStart, queryTabs.indexOf('const handleChangeSql'));
    expect(handleRunBody.indexOf('captureDestructiveTrigger()')).toBeGreaterThan(-1);
    expect(handleRunBody.indexOf('captureDestructiveTrigger()')).toBeLessThan(
      handleRunBody.indexOf('void execute('),
    );
    // …and the ref is wired into the adapter.
    expect(queryTabs).toContain('triggerRef={destructiveTriggerRef}');
  });
});

/* -------------------------------------------------------------------------- */
/* Spec #3556 ST-5 round 2 — focus returns to the trigger after a CONFIRMED    */
/* statement settles (Q-5 / RC3556-6, plan R-2.2)                             */
/*                                                                            */
/* THE DEFECT (round-1 FAIL, tested commit 535c2e4d): `handleConfirm` nulls    */
/* `confirmation` and `execute` sets `running: true` in ONE commit, so the     */
/* trigger is `disabled` at the exact commit where the shared primitive's      */
/* close-focus attempt (`SettingsSectionPrimitives.tsx:752-765`) focuses       */
/* `triggerRef.current`. `focus()` on a disabled button is a no-op, SQL Studio */
/* renders no `h2` fallback, and the dialog unmount leaves focus on            */
/* `document.body`. The fix: `pendingConfirmFocusRef` (set in `handleConfirm`) */
/* + ONE settle effect keyed on primitives (`activeTab?.running`,              */
/* `hasConfirmation`) that restores focus once the run re-enables the trigger  */
/* — and ONLY when focus was lost to `body` (never a focus steal).             */
/*                                                                            */
/* A test whose second `dbQueryExecute` resolves immediately CANNOT reproduce  */
/* this: the trigger must still be disabled in the close commit, which the     */
/* DEFERRED promise below pins.                                                */
/* -------------------------------------------------------------------------- */

/** A deferred `dbQueryExecute` promise — the controlled in-flight window. */
function deferredOutcome(): {
  promise: Promise<DbQueryOutcome>;
  resolve: (value: DbQueryOutcome) => void;
} {
  let resolve: (value: DbQueryOutcome) => void = () => {};
  const promise = new Promise<DbQueryOutcome>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** The `confirmationRequired` refusal the backend returns for a destructive statement. */
function confirmationOutcome(statementHash: string, preview: string): DbQueryOutcome {
  return outcome({
    confirmationRequired: { statementClass: 'destructive', statementHash, preview },
  });
}

describe('QueryTabs — confirm close path focus restore (Q-5 / RC3556-6)', () => {
  it('returns focus to the Run button AFTER the confirmed statement settles (deferred run)', async () => {
    const retry = deferredOutcome();
    dbQueryExecuteMock
      .mockResolvedValueOnce(confirmationOutcome('h-q5', 'DELETE FROM qa_3556'))
      .mockImplementationOnce(() => retry.promise);

    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DELETE FROM qa_3556' } });

    // The Run button is the opening trigger (a focused activation).
    const run = screen.getByTestId('db-query-run');
    run.focus();
    fireEvent.click(run);

    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-run'));

    // The dialog closes and the statement starts in the SAME commit…
    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());
    expect(dbQueryExecuteMock).toHaveBeenCalledTimes(2);
    expect(dbQueryExecuteMock.mock.calls[1][0].confirmedStatementHashes).toEqual(['h-q5']);

    // … so the trigger is DISABLED for the whole in-flight window: this is the
    // exact state in which the shared primitive's close-focus attempt cannot land.
    expect(run).toBeDisabled();
    // DEFECT WORLD, reproduced live: `focus()` on the disabled trigger is a
    // no-op and focus sits on `document.body` — the round-1 FAIL reading. The
    // settled assertion below therefore differs between the two worlds.
    expect(document.activeElement).toBe(document.body);
    run.focus();
    expect(document.activeElement).toBe(document.body);

    // Resolve the confirmed run → the settle render re-enables the trigger and
    // the settle effect hands focus back to it (never `document.body`).
    retry.resolve(outcome({ resultSets: [set] }));

    await waitFor(() => expect(screen.getByTestId('db-query-run')).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(run);
    expect(run).toBeEnabled();
    expect(screen.queryByTestId('db-destructive-confirm')).toBeNull();
  });

  it('returns focus to the Run-all button when THAT was the opening trigger', async () => {
    const retry = deferredOutcome();
    dbQueryExecuteMock
      .mockResolvedValueOnce(confirmationOutcome('h-q5-all', 'DROP TABLE qa_3556'))
      .mockImplementationOnce(() => retry.promise);

    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DROP TABLE qa_3556' } });

    const runAll = screen.getByTestId('db-query-run-all');
    runAll.focus();
    fireEvent.click(runAll);

    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-run'));

    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());
    expect(dbQueryExecuteMock).toHaveBeenCalledTimes(2);
    // Both run controls are disabled while the statement is in flight.
    expect(runAll).toBeDisabled();
    expect(screen.getByTestId('db-query-run')).toBeDisabled();
    expect(document.activeElement).toBe(document.body);

    retry.resolve(outcome({ resultSets: [set] }));

    await waitFor(() => expect(screen.getByTestId('db-query-run-all')).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
  });

  it('NEVER steals focus the user moved while the confirmed statement ran (no-steal leg)', async () => {
    const retry = deferredOutcome();
    dbQueryExecuteMock
      .mockResolvedValueOnce(confirmationOutcome('h-q5-nosteal', 'DELETE FROM qa_3556'))
      .mockImplementationOnce(() => retry.promise);

    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DELETE FROM qa_3556' } });

    const run = screen.getByTestId('db-query-run');
    run.focus();
    fireEvent.click(run);

    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-run'));
    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());

    // The user moves focus into the editor while the statement is in flight.
    const textarea = editor();
    textarea.focus();
    expect(textarea).toHaveFocus();

    retry.resolve(outcome({ resultSets: [set] }));

    // The statement settled (the trigger is enabled again) and focus STAYED put.
    await waitFor(() => expect(screen.getByTestId('db-query-run')).toBeEnabled());
    expect(textarea).toHaveFocus();
    expect(screen.getByTestId('db-query-run')).not.toHaveFocus();
  });

  it('keeps the settle restore OUT of the Cancel / Escape paths (the primitive already lands there)', async () => {
    // A cancel never sets the pending flag, so no later settle can pull focus.
    dbQueryExecuteMock.mockResolvedValue(
      confirmationOutcome('h-cancel', 'DELETE FROM users'),
    );
    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DELETE FROM users' } });

    const run = screen.getByTestId('db-query-run');
    run.focus();
    fireEvent.click(run);
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(run).toHaveFocus());

    // The user then moves on; nothing pending may yank focus back to the Run button.
    const textarea = editor();
    textarea.focus();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(textarea).toHaveFocus();
  });

  it('carries the DETACH-AWARE restore mechanism with planted-defect controls (source pin, round 3 rewrite)', () => {
    const queryTabs = readFileSync(
      resolve(process.cwd(), 'src/applications/database-client/components/QueryTabs.tsx'),
      'utf8',
    );

    /**
     * The restore effect's own block — delimited by its opening `useEffect(() => {`
     * (the first one after `handleCancelConfirm`) and its primitive deps line.
     * A file-wide `toContain` would be satisfied by any other edit in the module.
     */
    const EFFECT_DEPS = '}, [activeTab?.running, hasConfirmation]);';
    const effectBlockOf = (source: string): string => {
      const start = source.indexOf(
        'useEffect(() => {',
        source.indexOf('const handleCancelConfirm'),
      );
      if (start < 0) return '';
      const end = source.indexOf(EFFECT_DEPS, start);
      if (end < 0) return '';
      return source.slice(start, end + EFFECT_DEPS.length);
    };
    const handleConfirmBodyOf = (source: string): string =>
      source.slice(
        source.indexOf('const handleConfirm = useCallback'),
        source.indexOf('const handleCancelConfirm'),
      );

    /**
     * The round-3 load-bearing predicate. Every clause maps to a fact the Fix
     * Plan names; each planted-defect control below flips exactly one of them.
     */
    const mechanismHolds = (source: string): boolean => {
      const effect = effectBlockOf(source);
      if (effect.length === 0) return false;
      const handleConfirmBody = handleConfirmBodyOf(source);
      // (i) the pending intent is declared and set BEFORE `void execute(`.
      const flagSetBeforeRun =
        source.includes('const pendingConfirmFocusRef = useRef(false)') &&
        handleConfirmBody.includes('pendingConfirmFocusRef.current = true') &&
        handleConfirmBody.indexOf('pendingConfirmFocusRef.current = true') <
          handleConfirmBody.indexOf('void execute(');
      // (ii) deps stay PRIMITIVE-only (no array `.length`, no fresh object — #523).
      const primitiveDeps = effect.endsWith(EFFECT_DEPS);
      // (iii) the pending flag is NOT cleared before the restore decision in the
      // settled branch — it survives until `tryRestore` decides.
      const settledStart = effect.indexOf('if (activeTab?.running) return undefined;');
      const decisionAt = effect.indexOf('const focusLost');
      const flagClears = [...effect.matchAll(/pendingConfirmFocusRef\.current = false;/g)]
        .map((match) => match.index ?? -1);
      const noEarlyClear =
        settledStart >= 0 &&
        decisionAt > settledStart &&
        flagClears.length >= 3 &&
        !flagClears.some((at) => at > settledStart && at < decisionAt);
      // (iv) the detach wait: an alertdialog presence probe + a MutationObserver
      // on document.body, with the immediate `tryRestore()` arm for the already
      // detached (jsdom / pre-removed) case.
      const detachProbe = effect.includes("document.querySelector('[role=\"alertdialog\"]') !== null");
      const detachObserver =
        effect.includes('new MutationObserver(') &&
        effect.includes('.observe(document.body, { childList: true, subtree: true })');
      const immediateArm =
        effect.includes('if (!dialogPresent()) {') && effect.includes('tryRestore();');
      // (v) the restore is guarded: connected AND enabled trigger.
      const guardedRestore =
        effect.includes('trigger instanceof HTMLElement') &&
        effect.includes('trigger.isConnected') &&
        effect.includes('!(trigger as HTMLButtonElement).disabled') &&
        effect.includes('trigger.focus();');
      // (vi) the no-steal decision (focus lost = body / null / non-element / detached).
      const noSteal =
        effect.includes('const focusLost =') &&
        effect.includes('active === document.body') &&
        effect.includes('!active.isConnected') &&
        effect.includes('if (!focusLost)');
      // (vii) bounded wait + teardown.
      const bounded =
        effect.includes('window.setTimeout(') &&
        effect.includes('}, 2000);') &&
        effect.includes('window.clearTimeout(') &&
        effect.includes('observer?.disconnect();') &&
        effect.includes('cancelled = true;');
      return (
        flagSetBeforeRun &&
        primitiveDeps &&
        noEarlyClear &&
        detachProbe &&
        detachObserver &&
        immediateArm &&
        guardedRestore &&
        noSteal &&
        bounded
      );
    };

    const effect = effectBlockOf(queryTabs);
    expect(effect.length).toBeGreaterThan(0);
    expect(mechanismHolds(queryTabs)).toBe(true);

    // ── PLANTED-DEFECT CONTROLS (G-520 / G-673) ──────────────────────────────

    // A — the detach wait deleted (restore at the settle commit, the round-2 world).
    const observerAt = effect.indexOf('const created = new MutationObserver(');
    const observerBlock = observerAt >= 0 ? effect.slice(observerAt) : '';
    expect(observerBlock.length).toBeGreaterThan(0);
    const noDetachWait = queryTabs.replace(
      effect,
      effect.replace(observerBlock, '').replace('if (!dialogPresent()) {', 'if (true) {'),
    );
    expect(noDetachWait).not.toBe(queryTabs);
    expect(mechanismHolds(noDetachWait)).toBe(false);

    // B — the pending flag cleared BEFORE the restore decision (the round-2 defect:
    // cleared on an early return, so no later attempt can run).
    const earlyClear = queryTabs.replace(
      '    if (activeTab?.running) return undefined; // wait for the confirmed run to settle\n',
      '    if (activeTab?.running) return undefined; // wait for the confirmed run to settle\n' +
        '    pendingConfirmFocusRef.current = false;\n',
    );
    expect(earlyClear).not.toBe(queryTabs);
    expect(mechanismHolds(earlyClear)).toBe(false);

    // C — the no-steal guard deleted: the restore would steal focus the user moved.
    const noStealGuard = queryTabs.replace(
      '      if (!focusLost) {\n        pendingConfirmFocusRef.current = false;\n        stop();\n        return;\n      }\n',
      '',
    );
    expect(noStealGuard).not.toBe(queryTabs);
    expect(mechanismHolds(noStealGuard)).toBe(false);

    // D — the bounded timeout / teardown deleted: a stuck dialog would hold the
    // observer (and the pending intent) forever.
    const noTimeout = queryTabs.replace(
      '    timeoutId = window.setTimeout(() => {\n' +
        '      if (cancelled) return;\n' +
        '      pendingConfirmFocusRef.current = false;\n' +
        '      stop();\n' +
        '    }, 2000);\n',
      '',
    );
    expect(noTimeout).not.toBe(queryTabs);
    expect(mechanismHolds(noTimeout)).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Spec #3556 ST-5 round 3 — the restore waits for the exiting alertdialog to  */
/* DETACH (Q-5 / RC3556-6 live-reading correction, plan R-2.2)                */
/*                                                                            */
/* THE DEFECT (round-2 FAIL, tested commit 4fc39fd1): Ark's exit `Presence`    */
/* keeps `[role="alertdialog"]` mounted ~80-90 ms AFTER `running` flips false   */
/* (~37-44 ms live). At the settle commit `document.activeElement` is still the */
/* dialog's focused control (not `body`), so the round-2 guard returned early  */
/* AFTER clearing `pendingConfirmFocusRef`; the dialog then unmounted and       */
/* focus fell to `document.body`.                                               */
/*                                                                            */
/* jsdom unmounts the real dialog synchronously, so the pins below reproduce   */
/* the real-browser state explicitly: a stand-in `[role="alertdialog"]` is      */
/* appended to `document.body` across the settle commit with focus on its own   */
/* control, and only THEN removed. The restore must wait for that detach.       */
/* -------------------------------------------------------------------------- */

/** The stand-in exiting dialog's testid (swept in the shared `afterEach`, G-565). */
const STAND_IN_DIALOG_TESTID = 'q5-stand-in-dialog';

/**
 * Model the browser's exit-Presence window: a `[role="alertdialog"]` still in
 * the DOM with focus on one of its controls (the settle commit's live state).
 */
function mountStandInAlertDialog(): { dialog: HTMLElement; control: HTMLButtonElement } {
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('data-testid', STAND_IN_DIALOG_TESTID);
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = 'ack';
  dialog.appendChild(control);
  document.body.appendChild(dialog);
  control.focus();
  return { dialog, control };
}

/** A tick long enough for a MutationObserver microtask + its callback to run. */
async function settleMutations(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('QueryTabs — detach-aware confirm focus restore (Q-5 / RC3556-6, round 3)', () => {
  it('restores focus only AFTER the exiting alertdialog detaches (exit-delay discriminator, Run button)', async () => {
    const retry = deferredOutcome();
    dbQueryExecuteMock
      .mockResolvedValueOnce(confirmationOutcome('h-q5-exit', 'DELETE FROM qa_3556'))
      .mockImplementationOnce(() => retry.promise);

    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DELETE FROM qa_3556' } });

    const run = screen.getByTestId('db-query-run');
    run.focus();
    fireEvent.click(run);

    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-run'));

    // The real (jsdom) dialog unmounts synchronously at the close commit; the
    // browser's exit Presence would still hold it. Mount the stand-in now.
    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());
    const { dialog: standIn, control } = mountStandInAlertDialog();
    expect(control).toHaveFocus();

    // The confirmed run SETTLES while the alertdialog is still in the DOM.
    retry.resolve(outcome({ resultSets: [set] }));
    await waitFor(() => expect(run).toBeEnabled());

    // No premature restore: the trigger is enabled again, the dialog is still
    // present, and focus is still on the dialog's control (never pulled away).
    expect(document.querySelector('[role="alertdialog"]')).toBe(standIn);
    expect(document.activeElement).toBe(control);
    expect(run).not.toHaveFocus();

    // The exit Presence finally removes the dialog → focus drops to `body` →
    // the detach waiter restores it to the captured trigger (never `body`).
    standIn.remove();
    expect(document.activeElement).toBe(document.body);

    await waitFor(() => expect(run).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.queryByTestId(STAND_IN_DIALOG_TESTID)).toBeNull();
  });

  it('restores focus after detach for the db-query-run-all trigger too', async () => {
    const retry = deferredOutcome();
    dbQueryExecuteMock
      .mockResolvedValueOnce(confirmationOutcome('h-q5-exit-all', 'DROP TABLE qa_3556'))
      .mockImplementationOnce(() => retry.promise);

    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DROP TABLE qa_3556' } });

    const runAll = screen.getByTestId('db-query-run-all');
    runAll.focus();
    fireEvent.click(runAll);

    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-run'));

    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());
    const { dialog: standIn, control } = mountStandInAlertDialog();

    retry.resolve(outcome({ resultSets: [set] }));
    await waitFor(() => expect(runAll).toBeEnabled());

    // Still waiting on the detach: focus stays on the dialog's control.
    expect(document.activeElement).toBe(control);
    expect(runAll).not.toHaveFocus();

    standIn.remove();
    await waitFor(() => expect(runAll).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
  });

  it('does NOT steal focus the user moved while the exiting dialog was still mounted', async () => {
    const retry = deferredOutcome();
    dbQueryExecuteMock
      .mockResolvedValueOnce(confirmationOutcome('h-q5-exit-nosteal', 'DELETE FROM qa_3556'))
      .mockImplementationOnce(() => retry.promise);

    renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DELETE FROM qa_3556' } });

    const run = screen.getByTestId('db-query-run');
    run.focus();
    fireEvent.click(run);

    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-run'));

    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());
    const { dialog: standIn } = mountStandInAlertDialog();

    retry.resolve(outcome({ resultSets: [set] }));
    await waitFor(() => expect(run).toBeEnabled());

    // The user moves focus into the editor BEFORE the dialog detaches.
    const textarea = editor();
    textarea.focus();
    expect(textarea).toHaveFocus();

    standIn.remove();
    await settleMutations();

    // The waiter saw focus was NOT lost and left it alone.
    expect(textarea).toHaveFocus();
    expect(run).not.toHaveFocus();
  });

  it('disconnects the detach waiter on unmount while a stand-in alertdialog is still held', async () => {
    const retry = deferredOutcome();
    dbQueryExecuteMock
      .mockResolvedValueOnce(confirmationOutcome('h-q5-exit-unmount', 'DELETE FROM qa_3556'))
      .mockImplementationOnce(() => retry.promise);

    const { unmount } = renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'DELETE FROM qa_3556' } });

    const run = screen.getByTestId('db-query-run');
    run.focus();
    fireEvent.click(run);

    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-run'));

    await waitFor(() => expect(screen.queryByTestId('db-destructive-confirm')).toBeNull());
    const { dialog: standIn, control } = mountStandInAlertDialog();

    // Settle while the dialog is held → the waiter (observer + timeout) is armed.
    retry.resolve(outcome({ resultSets: [set] }));
    await waitFor(() => expect(run).toBeEnabled());

    const disconnectSpy = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');

    unmount();

    // The effect cleanup tore the waiter down: observer disconnected, timeout cleared.
    expect(disconnectSpy).toHaveBeenCalled();
    expect(clearTimeoutSpy).toHaveBeenCalled();
    disconnectSpy.mockRestore();
    clearTimeoutSpy.mockRestore();

    // Removing the held dialog afterwards attempts nothing: no throw, no focus move.
    control.focus();
    standIn.remove();
    await settleMutations();
    expect(document.activeElement).toBe(document.body);
  });
});

// ── Spec #3049 (ST-4): the editor ↔ results split (GA-3, GA-5, GA-7) ──────────
//
// The QueryTabs-internal split is threaded the committed height as a prop and
// reports changes once per drag-end / key step; a drag reflows the editor row
// live and clamps to the split's static bounds.

describe('QueryTabs — editor↔results split (Spec #3049, ST-4)', () => {
  it('renders the editor-results separator with the binding ARIA + default height', () => {
    renderWithChakra(<QueryTabs connectionId="c1" />);

    const handle = screen.getByTestId('db-resize-handle-editor-results');
    expect(handle.getAttribute('role')).toBe('separator');
    expect(handle.getAttribute('aria-orientation')).toBe('horizontal');
    expect(handle.getAttribute('aria-valuenow')).toBe('220');
    expect(handle.getAttribute('aria-valuemin')).toBe('120');
    expect(handle.getAttribute('aria-valuemax')).toBe('720');
    expect(handle.tabIndex).toBe(0);
  });

  it('the editor row reflects the editorHeight prop (the size drives the box)', () => {
    renderWithChakra(<QueryTabs connectionId="c1" editorHeight={333} />);

    expect(
      screen.getByTestId('db-resize-handle-editor-results').getAttribute('aria-valuenow'),
    ).toBe('333');
    expect(getComputedStyle(editorRowBox()).height).toBe('333px');
  });

  it('a drag reflows the editor live and commits once with the clamped height', () => {
    const onEditorHeightChange = vi.fn();
    renderWithChakra(<QueryTabs connectionId="c1" onEditorHeightChange={onEditorHeightChange} />);

    const handle = screen.getByTestId('db-resize-handle-editor-results');
    fireEvent(handle, makePointerEvent('pointerdown', { clientY: 300 }));
    expect(onEditorHeightChange).not.toHaveBeenCalled();

    fireEvent(handle, makePointerEvent('pointermove', { clientY: 360 })); // +60 → 280
    expect(handle.getAttribute('aria-valuenow')).toBe('280');
    expect(getComputedStyle(editorRowBox()).height).toBe('280px');
    expect(onEditorHeightChange).not.toHaveBeenCalled();

    fireEvent(handle, makePointerEvent('pointermove', { clientY: 9999 })); // clamp at max
    expect(handle.getAttribute('aria-valuenow')).toBe('720');

    fireEvent(handle, makePointerEvent('pointerup', { clientY: 9999 }));
    expect(onEditorHeightChange).toHaveBeenCalledTimes(1);
    expect(onEditorHeightChange).toHaveBeenCalledWith(720);
  });

  it('keyboard Home/End commit the min/max editor height', () => {
    const onEditorHeightChange = vi.fn();
    renderWithChakra(<QueryTabs connectionId="c1" onEditorHeightChange={onEditorHeightChange} />);

    const handle = screen.getByTestId('db-resize-handle-editor-results');
    fireEvent.keyDown(handle, { key: 'Home' });
    expect(onEditorHeightChange).toHaveBeenLastCalledWith(120);

    fireEvent.keyDown(handle, { key: 'End' });
    expect(onEditorHeightChange).toHaveBeenLastCalledWith(720);
  });
});

// ── Spec #3049 (round 2): the tier-2 clamp must bound the RENDERED height ─────
//
// Same class as the shell regression: a tall editor height committed at a tall
// window, then the workspace body shrinks with NO divider touched, must reflow
// the editor under the container-aware max so the results region keeps its
// `RESULTS_MIN` floor. A captured ResizeObserver drives the measured size (jsdom
// has no layout engine).

/** Capture the ResizeObserver callback so a test can drive a measured size. */
class ControlledResizeObserver {
  static instances: ControlledResizeObserver[] = [];
  private readonly callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    ControlledResizeObserver.instances.push(this);
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  emit(size: { width: number; height: number }): void {
    this.callback(
      [{ contentRect: size } as unknown as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    );
  }
}

function emitContainerSize(size: { width: number; height: number }): void {
  act(() => {
    for (const observer of ControlledResizeObserver.instances) observer.emit(size);
  });
}

describe('QueryTabs — tier-2 clamp on the render path (Spec #3049 round 2)', () => {
  beforeEach(() => {
    ControlledResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', ControlledResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('clamps the rendered editor height when the workspace body shrinks below the prop', async () => {
    renderWithChakra(<QueryTabs connectionId="c1" editorHeight={720} />);

    // Unmeasured → the rendered height equals the committed prop.
    expect(getComputedStyle(editorRowBox()).height).toBe('720px');

    emitContainerSize({ width: 900, height: 602 });

    // effectiveMax = max(120, min(720, 602 - 120 - 8)) = 474
    await waitFor(() => expect(getComputedStyle(editorRowBox()).height).toBe('474px'));
    expect(screen.getByTestId('db-resize-handle-editor-results').getAttribute('aria-valuenow')).toBe(
      '474',
    );
    // The results region keeps its floor: 602 - 474 - 8 = 120 ≥ RESULTS_MIN.
    expect(602 - 474 - 8).toBeGreaterThanOrEqual(120);
  });
});

// ── Spec #3050 (ST-C): the openRequest channel (new tab + optional auto-run) ──
//
// `openRequest` is the schema-explorer "Open table data" / "New query" seam.
// Distinct from `externalSql`: it ALWAYS appends a fresh tab (never loads the
// active one), activates it, and only runs it when `run && connectionId`. The
// auto-run uses the whole-buffer scope (`mode: 'all'`, `selection: null`,
// `confirmedStatementHashes: []`) with the stored default row limit.

describe('QueryTabs — openRequest channel (Spec #3050, ST-C)', () => {
  it('opens a NEW active tab with the SQL and runs it with the whole-buffer scope (R-2a/R-2c)', async () => {
    const sql = 'SELECT * FROM "public"."users" LIMIT 100';
    renderWithChakra(
      <QueryTabs
        connectionId="c1"
        defaultRowLimit={100}
        openRequest={{ sql, run: true, nonce: 1 }}
      />,
    );

    const tabs = screen.getAllByTestId('db-query-tab');
    expect(tabs).toHaveLength(2);
    // The NEW tab is active and carries the generated SQL (the first is untouched).
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(editor().value).toBe(sql);

    await waitFor(() => expect(dbQueryExecuteMock).toHaveBeenCalledTimes(1));
    expect(dbQueryExecuteMock).toHaveBeenCalledWith({
      connectionId: 'c1',
      sql,
      mode: 'all',
      selection: null,
      confirmedStatementHashes: [],
      limit: 100,
    });
  });

  it('opens a blank active tab and never executes for a run:false request (R-3 "New query")', () => {
    renderWithChakra(
      <QueryTabs connectionId="c1" openRequest={{ sql: '', run: false, nonce: 1 }} />,
    );

    const tabs = screen.getAllByTestId('db-query-tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(editor().value).toBe('');
    expect(dbQueryExecuteMock).not.toHaveBeenCalled();
  });

  it('never executes when no connection is active, but still opens the tab (R-4)', () => {
    const sql = 'SELECT * FROM "public"."users" LIMIT 100';
    renderWithChakra(
      <QueryTabs connectionId={null} openRequest={{ sql, run: true, nonce: 1 }} />,
    );

    expect(screen.getAllByTestId('db-query-tab')).toHaveLength(2);
    expect(editor().value).toBe(sql);
    expect(dbQueryExecuteMock).not.toHaveBeenCalled();
  });

  it('appends another tab when the nonce advances (two invocations → two tabs)', async () => {
    const first = 'SELECT * FROM "public"."a" LIMIT 100';
    const second = 'SELECT * FROM "public"."b" LIMIT 100';
    const { rerender } = renderWithChakra(
      <QueryTabs connectionId="c1" openRequest={{ sql: first, run: true, nonce: 1 }} />,
    );
    expect(screen.getAllByTestId('db-query-tab')).toHaveLength(2);

    rerender(<QueryTabs connectionId="c1" openRequest={{ sql: second, run: true, nonce: 2 }} />);

    const tabs = screen.getAllByTestId('db-query-tab');
    expect(tabs).toHaveLength(3);
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true');
    expect(editor().value).toBe(second);
    await waitFor(() => expect(dbQueryExecuteMock).toHaveBeenCalledTimes(2));
  });

  it('the existing externalSql channel still loads the ACTIVE tab and never runs (regression)', () => {
    const { rerender } = renderWithChakra(<QueryTabs connectionId="c1" />);
    fireEvent.change(editor(), { target: { value: 'SELECT 1' } });

    rerender(<QueryTabs connectionId="c1" externalSql={{ sql: 'SELECT 2', nonce: 1 }} />);

    // No new tab — the active tab's text is replaced and nothing executes.
    expect(screen.getAllByTestId('db-query-tab')).toHaveLength(1);
    expect(editor().value).toBe('SELECT 2');
    expect(dbQueryExecuteMock).not.toHaveBeenCalled();
  });
});


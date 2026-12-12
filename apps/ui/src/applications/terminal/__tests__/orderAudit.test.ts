/**
 * Spec #3295 ST-2 — the durable record adapter (AC5's seam), driven at the seam.
 *
 * Evidence class `seam`: production supplies the shipped application-store IPC
 * client (`shared/lib/applicationStore.ts`) and the table it declares; the suite
 * supplies the STORE'S ANSWERS — including the two that matter most, a count of
 * `0` and a count of `2`. The load-bearing rows:
 *
 *  - the verdict is the RETURNED COUNT, never the absence of a throw — the
 *    frontend wrapper swallows every error and returns `0`
 *    (`applicationStore.ts:86-89`), which is why a count of `0` and a THROWN
 *    invoke must read identically here;
 *  - the settle is an atomic UPDATE keyed on the run id — a delete+insert would
 *    open a window where a concurrent reader sees the run vanish;
 *  - the read is a STORE query ordered by `recorded_at`, so it answers with no
 *    window, no component and no in-memory copy;
 *  - a record that loses a field REDDENS the AC5 predicate, and an empty read is
 *    a FAILED read — never a pass.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  TERMINAL_ORDER_RUN_COLUMNS,
  TERMINAL_ORDER_RUN_TABLE,
  TERMINAL_ORDER_STORE,
  TerminalOrderSettleError,
  beginTerminalOrderRun,
  readTerminalOrderRecords,
  resetTerminalOrderAuditForTests,
  settleTerminalOrderRun,
  type TerminalOrderRecord,
} from '../orderAudit';
import { adapterBridge } from '../../../shared/utils/adapterBridge';

interface Call {
  readonly command: string;
  readonly args?: Record<string, unknown>;
}

let calls: Call[] = [];
let answer: (call: Call) => Promise<unknown>;

/** A run as the executor would mint it (payload + submit byte, already appended). */
function run(overrides: Partial<TerminalOrderRecord> = {}): TerminalOrderRecord {
  return {
    id: 'run-1',
    sessionId: 'sess-1',
    commandText: 'echo hi\r',
    actionId: 'terminal.run_command',
    outcome: 'pending',
    reason: '',
    hostingId: 'main',
    recordedAt: 1_700_000_000_000,
    ...overrides,
  };
}

/** The args the store client sent for `command`, in issue order. */
function argsOf(command: string): Array<Record<string, unknown> | undefined> {
  return calls.filter((call) => call.command === command).map((call) => call.args);
}

function commands(): string[] {
  return calls.map((call) => call.command);
}

beforeEach(() => {
  calls = [];
  answer = async () => undefined;
  adapterBridge.setInvoke(async (command, args) => {
    const call: Call = { command, args };
    calls.push(call);
    return answer(call);
  });
  resetTerminalOrderAuditForTests();
});

afterEach(() => {
  resetTerminalOrderAuditForTests();
  adapterBridge.setInvoke(async () => undefined);
});

describe('orderAudit — the table is ONE declared constant', () => {
  it('declares the eight published columns, keyed on the run id', () => {
    expect(TERMINAL_ORDER_RUN_COLUMNS.map((column) => [column.name, column.colType])).toEqual([
      ['id', 'TEXT'],
      ['session_id', 'TEXT'],
      ['command_text', 'TEXT'],
      ['action_id', 'TEXT'],
      ['outcome', 'TEXT'],
      ['reason', 'TEXT'],
      ['hosting_id', 'TEXT'],
      ['recorded_at', 'INTEGER'],
    ]);
    expect(
      TERMINAL_ORDER_RUN_COLUMNS.filter((column) => column.primaryKey === true).map((c) => c.name),
    ).toEqual(['id']);
  });

  it('names the store namespace and the physical table the SQL reader sees', () => {
    expect(TERMINAL_ORDER_STORE).toEqual({ applicationId: 'terminal', tableName: 'order_runs' });
    // LEGACY_TABLE_PREFIX = "feature" (application_store.rs:20), same convention
    // as the shipped `feature_terminal_sessions`.
    expect(TERMINAL_ORDER_RUN_TABLE).toBe('feature_terminal_order_runs');
  });
});

describe('orderAudit — begin: the returned COUNT is the fact', () => {
  it('inserts ONE pending row and reports ok on a count of exactly 1', async () => {
    answer = async (call) => (call.command === 'application_store_insert' ? 1 : undefined);

    const outcome = await beginTerminalOrderRun(run());
    expect(outcome).toEqual({ ok: true });

    const inserts = argsOf('application_store_insert');
    expect(inserts).toHaveLength(1);
    const row = (inserts[0]?.rows as Array<Record<string, unknown>>)[0];
    // snake_case on the wire, and the protocol's own `pending` stamp.
    expect(row).toEqual({
      id: 'run-1',
      session_id: 'sess-1',
      command_text: 'echo hi\r',
      action_id: 'terminal.run_command',
      outcome: 'pending',
      reason: '',
      hosting_id: 'main',
      recorded_at: 1_700_000_000_000,
    });
    // The write order: table first, then the row.
    expect(commands()).toEqual(['application_store_ensure_table', 'application_store_insert']);
    // The namespace travels with every call.
    expect(inserts[0]?.applicationId).toBe('terminal');
    expect(inserts[0]?.tableName).toBe('order_runs');
  });

  it('stamps `pending` even when the caller hands it an already-settled outcome', async () => {
    answer = async (call) => (call.command === 'application_store_insert' ? 1 : undefined);
    await beginTerminalOrderRun(run({ outcome: 'accepted' }));
    const row = (argsOf('application_store_insert')[0]?.rows as Array<Record<string, unknown>>)[0];
    expect(row.outcome).toBe('pending');
  });

  it('a count of 0 ⇒ audit-unavailable (no bytes may be written on a failed record)', async () => {
    answer = async (call) => (call.command === 'application_store_insert' ? 0 : undefined);
    expect(await beginTerminalOrderRun(run())).toEqual({
      ok: false,
      reason: 'audit-unavailable',
    });
  });

  it('a THROWN insert ⇒ the same refusal: the count is the fact, not the absence of a throw', async () => {
    // This is the shipped wrapper's swallow (applicationStore.ts:86-89) exercised
    // from the outside: the client catches and returns 0, so the adapter must not
    // read "it resolved" as success.
    answer = async (call) => {
      if (call.command === 'application_store_insert') throw new Error('pg is down');
      return undefined;
    };
    expect(await beginTerminalOrderRun(run())).toEqual({
      ok: false,
      reason: 'audit-unavailable',
    });
  });

  it('a count of 2 ⇒ the same refusal (the rule is EXACTLY one)', async () => {
    answer = async (call) => (call.command === 'application_store_insert' ? 2 : undefined);
    expect(await beginTerminalOrderRun(run())).toEqual({
      ok: false,
      reason: 'audit-unavailable',
    });
  });

  it('ensures the table ONCE across many runs (idempotent, memoised)', async () => {
    answer = async (call) => (call.command === 'application_store_insert' ? 1 : undefined);
    await beginTerminalOrderRun(run({ id: 'run-1' }));
    await beginTerminalOrderRun(run({ id: 'run-2' }));
    await beginTerminalOrderRun(run({ id: 'run-3' }));
    const ensures = commands().filter((command) => command === 'application_store_ensure_table');
    expect(ensures).toHaveLength(1);
    expect(commands().filter((c) => c === 'application_store_insert')).toHaveLength(3);
    // The declared column set is what the DDL was built from.
    expect((argsOf('application_store_ensure_table')[0]?.columns as unknown[]).length).toBe(8);
  });
});

describe('orderAudit — settle: an atomic UPDATE of that ONE row', () => {
  it('updates accepted with the run id as the key and never delete+inserts', async () => {
    answer = async (call) => (call.command === 'application_store_update' ? 1 : undefined);

    await settleTerminalOrderRun('run-1', 'accepted', '');

    expect(argsOf('application_store_update')).toEqual([
      {
        applicationId: 'terminal',
        tableName: 'order_runs',
        setCols: { outcome: 'accepted', reason: '' },
        whereCols: { id: 'run-1' },
      },
    ]);
    // The upsert rule (ENG "SQLite DynamicTableStore upserts"): a delete+insert
    // window is what lets a concurrent reader see the row vanish.
    expect(commands()).not.toContain('application_store_delete');
    expect(commands()).not.toContain('application_store_insert');
  });

  it('carries a refusal token in the reason column', async () => {
    answer = async (call) => (call.command === 'application_store_update' ? 1 : undefined);
    await settleTerminalOrderRun('run-1', 'refused', 'target-changed');
    expect(argsOf('application_store_update')[0]?.setCols).toEqual({
      outcome: 'refused',
      reason: 'target-changed',
    });
  });

  it('a count other than 1 THROWS: the row it must settle is gone', async () => {
    answer = async (call) => (call.command === 'application_store_update' ? 0 : undefined);
    await expect(settleTerminalOrderRun('run-1', 'accepted', '')).rejects.toBeInstanceOf(
      TerminalOrderSettleError,
    );
  });
});

describe('orderAudit — the read is a STORE query, not a window', () => {
  const STORED_ROW = {
    id: 'run-1',
    session_id: 'sess-1',
    command_text: 'echo hi\r',
    action_id: 'terminal.run_command',
    outcome: 'accepted',
    reason: '',
    hosting_id: 'main',
    recorded_at: 1_700_000_000_000,
  };

  it('queries by recorded_at and maps every field back', async () => {
    answer = async (call) => (call.command === 'application_store_query' ? [STORED_ROW] : undefined);

    const records = await readTerminalOrderRecords({ sessionId: 'sess-1' });

    expect(argsOf('application_store_query')).toEqual([
      {
        applicationId: 'terminal',
        tableName: 'order_runs',
        whereCols: { session_id: 'sess-1' },
        orderBy: 'recorded_at',
      },
    ]);
    expect(records).toEqual([
      {
        id: 'run-1',
        sessionId: 'sess-1',
        commandText: 'echo hi\r',
        actionId: 'terminal.run_command',
        outcome: 'accepted',
        reason: '',
        hostingId: 'main',
        recordedAt: 1_700_000_000_000,
      },
    ]);
  });

  it('with no session filter it reads the whole table (still ORDERED)', async () => {
    answer = async (call) => (call.command === 'application_store_query' ? [] : undefined);
    await readTerminalOrderRecords();
    const query = argsOf('application_store_query')[0];
    expect(query?.whereCols).toBeUndefined();
    expect(query?.orderBy).toBe('recorded_at');
  });

  it('an outcome outside the closed set reads `pending`, never `accepted`', async () => {
    answer = async (call) =>
      call.command === 'application_store_query' ? [{ ...STORED_ROW, outcome: 'exploded' }] : undefined;
    const [record] = await readTerminalOrderRecords();
    expect(record.outcome).toBe('pending');
  });

  it('reads back AFTER the terminal is gone — the row lives in the store, not the window', async () => {
    // Nothing in this module holds a cache: the second read is a second query, and
    // it returns the SAME fields. "After the close" is expressed by there being no
    // other state to fall back on.
    answer = async (call) => (call.command === 'application_store_query' ? [STORED_ROW] : undefined);
    const first = await readTerminalOrderRecords({ sessionId: 'sess-1' });
    const second = await readTerminalOrderRecords({ sessionId: 'sess-1' });
    expect(second).toEqual(first);
    expect(commands().filter((command) => command === 'application_store_query')).toHaveLength(2);
  });
});

describe('orderAudit — the AC5 predicate REDDENS on a lost field, and an empty read is a FAILURE', () => {
  /** The AC5 shape: an accepted run names its session and the bytes it wrote. */
  function assertComplete(record: TerminalOrderRecord): void {
    expect(record.id).not.toBe('');
    expect(record.actionId).toBe('terminal.run_command');
    expect(record.sessionId).not.toBe('');
    expect(record.commandText).not.toBe('');
    if (record.outcome === 'refused') expect(record.reason).not.toBe('');
    if (record.outcome === 'accepted') expect(record.reason).toBe('');
  }

  it('accepts a complete accepted record and REFUSES one whose text or session was lost', async () => {
    const good = [
      {
        id: 'run-1',
        session_id: 'sess-1',
        command_text: 'echo hi\r',
        action_id: 'terminal.run_command',
        outcome: 'accepted',
        reason: '',
        hosting_id: 'main',
        recorded_at: 1,
      },
    ];
    answer = async (call) => (call.command === 'application_store_query' ? good : undefined);
    const [record] = await readTerminalOrderRecords();
    expect(() => assertComplete(record)).not.toThrow();

    for (const lost of [
      { ...good[0], command_text: '' },
      { ...good[0], session_id: '' },
      { ...good[0], outcome: 'refused' },
    ]) {
      answer = async (call) => (call.command === 'application_store_query' ? [lost] : undefined);
      const [broken] = await readTerminalOrderRecords();
      expect(() => assertComplete(broken)).toThrow();
    }
  });

  it('an EMPTY read returns [] and the predicate FAILS on it (an absence is a failed read)', async () => {
    answer = async (call) => (call.command === 'application_store_query' ? [] : undefined);
    const records = await readTerminalOrderRecords({ sessionId: 'sess-gone' });
    expect(records).toEqual([]);
    // The row's own reading: zero records is a FAILED read, never a pass.
    expect(records).toHaveLength(0);
    expect(() => assertComplete(records[0] as TerminalOrderRecord)).toThrow();
  });
});

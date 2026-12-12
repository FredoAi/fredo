/**
 * Spec #3295 ST-2 — the durable record adapter (AC5's seam).
 *
 * Every `terminal.run_command` run — accepted or refused — leaves a record that
 * OUTLIVES the terminal window. The channel is the SHIPPED application store
 * (`application_store_ensure_table` / `_insert` / `_update` / `_query`: already
 * registered, already granted, PostgreSQL-backed), so this module adds NO
 * command, NO permission, NO capability, NO telemetry span and NO second store.
 *
 * ## Why the flight store cannot carry this
 *
 * `shared/order/orderFlight.ts` is placement-scoped and single: it holds the ONE
 * pending order the companion is showing. It cannot say "these five runs happened
 * in this session an hour ago". This table is the ONE durable subject for AC5.
 *
 * ## The returned COUNT is the fact — never the absence of a throw
 *
 * [`applicationStoreInsert`](../../shared/lib/applicationStore.ts) SWALLOWS every
 * error and returns `0` (`applicationStore.ts:86-89`), and the Rust insert is an
 * `INSERT … ON CONFLICT DO NOTHING` returning `rows_affected`
 * (`application_store.rs:400`, `:416-418`). So a "did the record land" verdict
 * read from a resolved promise is a verdict about nothing: `beginTerminalOrderRun`
 * returns `{ok:false, reason:'audit-unavailable'}` whenever the count is not
 * exactly 1 (0 from a swallowed error, 0 from a conflicting id, 2 from anything
 * stranger — the rule is *exactly one*).
 *
 * ## The ordered protocol, and why `pending` comes FIRST
 *
 * ```
 *   begin   → ensure-table (once) + insert(outcome:'pending')  → verdict is the COUNT
 *              ↓   the PTY write happens BETWEEN these two, in the executor
 *   settle  → atomic UPDATE of that id to 'accepted' | 'refused' + reason
 * ```
 *
 * The executor inserts `pending` BEFORE its target check and its payload check.
 * That ordering is what gives `target-changed`, `payload-rejected` and the
 * PTY-rejection arm a row to settle at all: a recorder that ran after the checks
 * would have nothing to write for exactly the refusals AC5 requires.
 *
 * A crash between the write and the settle leaves a truthful `pending` row —
 * never nothing. **The write and the record are NOT one transaction**; that limit
 * is disclosed here rather than asserted away.
 *
 * ## `audit-unavailable` is EXEMPT BY NAME
 *
 * That arm's definition IS "the insert did not report exactly one row", so the
 * record that would carry its fields is the record that failed and no row can
 * exist for it. Its trace is the flight's `refused` state, the ONE reply sentence
 * and the ABSENCE of a row. Nothing in this module tries to record it.
 *
 * ## The settle is an UPDATE, never a delete+insert
 *
 * `applicationStoreUpdate` is the atomic `UPDATE … WHERE id = …`. A
 * delete-then-insert would open a window in which a concurrent reader sees the
 * run vanish, and it would also re-run `ON CONFLICT DO NOTHING` against a row
 * that no longer exists. The one upsert-shaped path in this slice is this
 * bracket, and its second half is an update.
 *
 * ## Table shape — right at first landing, because `IF NOT EXISTS` does not reconcile
 *
 * `ensure_table` is idempotent (documented `application_store.rs:286`, `:302`; the
 * DDL is `CREATE TABLE IF NOT EXISTS`, `:334-339`). Its LIMIT is that an existing
 * table's CHANGED column list is silently ignored — so
 * [`TERMINAL_ORDER_RUN_COLUMNS`] must be right here, or a later column has to be
 * versioned as a new table. The physical name is
 * `feature_terminal_order_runs` (`LEGACY_TABLE_PREFIX = "feature"`,
 * `application_store.rs:20`; the same convention as `feature_terminal_sessions`).
 */

import {
  applicationStoreEnsureTable,
  applicationStoreInsert,
  applicationStoreQuery,
  applicationStoreUpdate,
  type ApplicationStoreColumnDef,
  type ApplicationStoreRow,
} from '../../shared/lib/applicationStore';

/* ------------------------------------------------------------------------- */
/* The table, as ONE declaration                                              */
/* ------------------------------------------------------------------------- */

/**
 * The store namespace + logical table. The physical table is
 * `feature_terminal_order_runs` — [`TERMINAL_ORDER_RUN_TABLE`].
 */
export const TERMINAL_ORDER_STORE = Object.freeze({
  applicationId: 'terminal',
  tableName: 'order_runs',
} as const);

/** The physical table a SQL reader sees (the store prefixes `feature_`). */
export const TERMINAL_ORDER_RUN_TABLE = 'feature_terminal_order_runs';

/**
 * The table's column set — ONE declared constant, imported by the QA pair rather
 * than re-typed. `INTEGER` maps to PostgreSQL `bigint`
 * (`ColumnType::as_pg_type`, `application_store.rs:54-61`), which is what an
 * epoch-milliseconds value needs.
 */
export const TERMINAL_ORDER_RUN_COLUMNS: readonly ApplicationStoreColumnDef[] = Object.freeze([
  Object.freeze({ name: 'id', colType: 'TEXT', primaryKey: true }),
  Object.freeze({ name: 'session_id', colType: 'TEXT', nullable: false }),
  Object.freeze({ name: 'command_text', colType: 'TEXT', nullable: false }),
  Object.freeze({ name: 'action_id', colType: 'TEXT', nullable: false }),
  Object.freeze({ name: 'outcome', colType: 'TEXT', nullable: false }),
  Object.freeze({ name: 'reason', colType: 'TEXT', nullable: false }),
  Object.freeze({ name: 'hosting_id', colType: 'TEXT', nullable: false }),
  Object.freeze({ name: 'recorded_at', colType: 'INTEGER', nullable: false }),
] as const);

/* ------------------------------------------------------------------------- */
/* The record                                                                 */
/* ------------------------------------------------------------------------- */

/** How a run ended. `pending` is the lawful crash residue, never a success. */
export type TerminalOrderOutcome = 'pending' | 'accepted' | 'refused';

/**
 * ONE run's durable record.
 *
 * The field set is the AC5 contract: the exact text, the session it was addressed
 * to, and the outcome. `commandText` is the text **as handed to
 * `write_pty_input`** — i.e. the payload plus [`TERMINAL_SUBMIT_SEQUENCE`] — so an
 * EMPTY payload's accepted run carries exactly `'\r'`, and only the
 * `payload-rejected` arm is `''` (no payload existed to hand over at all).
 */
export interface TerminalOrderRecord {
  /** `crypto.randomUUID()`, minted ONCE per run (the settle's WHERE key). */
  readonly id: string;
  /** The session the run was addressed to; `''` when none was ever resolved. */
  readonly sessionId: string;
  /** The exact bytes handed to the PTY, decoded as text; `''` on a payload refusal. */
  readonly commandText: string;
  /** `'terminal.run_command'` — the declared action id, supplied by the caller. */
  readonly actionId: string;
  readonly outcome: TerminalOrderOutcome;
  /** `''` unless refused — then ONE of the published refusal tokens. */
  readonly reason: string;
  /** The bound hosting the run was addressed to; `''` when unbound. */
  readonly hostingId: string;
  /** Epoch milliseconds. */
  readonly recordedAt: number;
}

/** The begin verdict — the COUNT, expressed as a typed answer. */
export type TerminalOrderBeginOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'audit-unavailable' };

/** Thrown by the settle when the row it must update is not there. */
export class TerminalOrderSettleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TerminalOrderSettleError';
  }
}

/* ------------------------------------------------------------------------- */
/* Row mapping                                                                */
/* ------------------------------------------------------------------------- */

function recordToRow(record: TerminalOrderRecord): Record<string, unknown> {
  return {
    id: record.id,
    session_id: record.sessionId,
    command_text: record.commandText,
    action_id: record.actionId,
    outcome: record.outcome,
    reason: record.reason,
    hosting_id: record.hostingId,
    recorded_at: record.recordedAt,
  };
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  return value === null || value === undefined ? '' : String(value);
}

/**
 * A stored row back as a record.
 *
 * The outcome is narrowed to the closed set; a value outside it is read as
 * `pending` — the truthful "not settled" reading, never `accepted`. That is a
 * disclosure, not a coercion to a success: an unreadable outcome is not evidence
 * that the run was recorded.
 */
function rowToRecord(row: ApplicationStoreRow): TerminalOrderRecord {
  const outcome = text(row.outcome);
  const recordedAt = Number(row.recorded_at);
  return {
    id: text(row.id),
    sessionId: text(row.session_id),
    commandText: text(row.command_text),
    actionId: text(row.action_id),
    outcome: outcome === 'accepted' || outcome === 'refused' ? outcome : 'pending',
    reason: text(row.reason),
    hostingId: text(row.hosting_id),
    recordedAt: Number.isFinite(recordedAt) ? recordedAt : 0,
  };
}

/* ------------------------------------------------------------------------- */
/* The protocol                                                               */
/* ------------------------------------------------------------------------- */

/**
 * The one-shot ensure-table. Memoised because `IF NOT EXISTS` makes it idempotent
 * and the table is a property of the INSTALL, not of a run — five runs must not
 * issue five DDL statements. (The wrapper swallows its own failure; a failed
 * ensure surfaces where it matters, as the insert's count.)
 */
let ensured: Promise<void> | null = null;

function ensureTerminalOrderTable(): Promise<void> {
  if (ensured === null) {
    ensured = applicationStoreEnsureTable({
      ...TERMINAL_ORDER_STORE,
      columns: [...TERMINAL_ORDER_RUN_COLUMNS],
    });
  }
  return ensured;
}

/** Test-only: forget the memoised ensure so a fixture starts from an empty store. */
export function resetTerminalOrderAuditForTests(): void {
  ensured = null;
}

/**
 * Step 1 of the ordered protocol: create the row `pending` and AWAIT its count.
 *
 * MUST be called before the executor's target/payload checks — it is what gives
 * every later refusal a row to settle. `outcome` is stamped `'pending'` here so
 * the first write cannot claim an outcome no run has produced yet.
 *
 * Never throws: the count IS the verdict, and the shipped wrapper cannot signal
 * failure any other way.
 */
export async function beginTerminalOrderRun(
  record: TerminalOrderRecord,
): Promise<TerminalOrderBeginOutcome> {
  await ensureTerminalOrderTable();
  const inserted = await applicationStoreInsert({
    ...TERMINAL_ORDER_STORE,
    rows: [recordToRow({ ...record, outcome: 'pending' })],
  });
  if (inserted !== 1) return { ok: false, reason: 'audit-unavailable' };
  return { ok: true };
}

/**
 * Step 3 of the ordered protocol: settle THAT row, atomically.
 *
 * An UPDATE keyed on the run's id (never a delete+insert). A count other than 1
 * means the row this run created is GONE, which the caller must hear about: the
 * pending row stays pending (the lawful crash residue) and the dispatcher speaks
 * the lost-track sentence instead of claiming the run was recorded. Throws
 * `TerminalOrderSettleError` in that case — the ONE arm in this module that is
 * allowed to throw.
 */
export async function settleTerminalOrderRun(
  id: string,
  outcome: Exclude<TerminalOrderOutcome, 'pending'>,
  reason: string,
): Promise<void> {
  await ensureTerminalOrderTable();
  const updated = await applicationStoreUpdate({
    ...TERMINAL_ORDER_STORE,
    setCols: { outcome, reason },
    whereCols: { id },
  });
  if (updated !== 1) {
    throw new TerminalOrderSettleError(
      `the run record "${id}" was not updated (rows affected: ${updated}) — ` +
        'the run stays pending rather than being reported as recorded',
    );
  }
}

/**
 * Read records back.
 *
 * `orderBy: 'recorded_at'` (ascending — the store's default direction) so two
 * runs in one session read in the order they happened. The query is scoped to the
 * STORE, not to any window or component: it answers after the terminal closed and
 * after a restart, because there is no in-memory copy to depend on.
 */
export async function readTerminalOrderRecords(
  query: { readonly sessionId?: string } = {},
): Promise<TerminalOrderRecord[]> {
  await ensureTerminalOrderTable();
  const sessionId = typeof query.sessionId === 'string' ? query.sessionId : '';
  const rows = await applicationStoreQuery({
    ...TERMINAL_ORDER_STORE,
    ...(sessionId === '' ? {} : { whereCols: { session_id: sessionId } }),
    orderBy: 'recorded_at',
  });
  return rows.map(rowToRecord);
}

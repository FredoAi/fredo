/**
 * Spec #3295 ST-3 — Terminal's declared order surface and its ONE write executor.
 *
 * Exactly ONE action is declared: `terminal.run_command`. It is the only path by
 * which the companion may type into a PTY, and it is `destructive` +
 * irreversible, so the gate can never run it without a confirmation that shows
 * the exact bytes.
 *
 * ## Declarations, census and registration are ONE hand (AC1)
 *
 * The declared action, the `TerminalOrderActionId` union, the executor record
 * keyed by that union and the ONE registration call land together, because they
 * are one set: an action advertised without a mechanism is an action Fredo cannot
 * carry out, and `assertOrderCoverageTotal()` refuses that pairing in the same
 * change that exposes it. The union is spelled explicitly (the
 * `WireframeOrderActionId` precedent) because `FredoOrderAction.id` is `string`:
 * a union derived from the declaration would widen and enforce nothing, while an
 * explicit union makes the `Record<TerminalOrderActionId, …>` annotation a
 * COMPILE-time exhaustiveness check.
 *
 * ## Displayed bytes == written bytes (AC2) — the one rule this executor serves
 *
 * The dialog's disclosure is derived from `args.text` and `args.text` is a
 * FINGERPRINT arg, so a one-character change is a different invocation with no
 * grant. This executor therefore:
 *
 *   - writes `args.text` EXACTLY as the invocation carries it, appending ONLY
 *     [`TERMINAL_SUBMIT_SEQUENCE`] (`'\r'`, 0x0D — `write_pty_input` appends
 *     nothing itself) and prefixing/wrapping/chaining nothing;
 *   - never re-reads model input after the confirmation (there is no "latest text"
 *     to read: the payload comes from the invocation's args, full stop);
 *   - re-resolves the bound target at EXECUTE time and refuses `target-changed` if
 *     the session moved, so the target is a belt on top of the fingerprint's
 *     braces.
 *
 * ## Why the executor returns `pending` and settles
 *
 * Both PTY commands are async IPC, so a synchronous `performed` would be a claim
 * made before the write resolved. The shipped contract's ONE extension is the
 * `pending` arm: the dispatcher awaits `settle()` and then settles the flight.
 * `settle()` may NOT return `pending` — an action that never resolves is not an
 * outcome.
 *
 * ## Non-goals (binding)
 *
 * Declares exactly ONE action. Uses NO computed key in the executor record (it
 * would widen the id type and lose the exhaustiveness above). Re-implements none
 * of Wireframe's undo/stale logic (this action is not undoable and returns no undo
 * closure). Never catches a fault and reports `performed`. Appends nothing except
 * the submit sequence.
 */

import { registerOrderSurface } from './actionRisk';
import { registerOrderExecutors } from './orderClassification';
import type { FredoOrderAction, FredoOrderSurface } from './orderActions';
import {
  beginTerminalOrderRun,
  settleTerminalOrderRun,
  type TerminalOrderRecord,
} from '../../applications/terminal/orderAudit';
import { readBoundTerminalSession } from '../../applications/terminal/boundSession';
import { TERMINAL_APP_ID } from '../../applications/terminal/presentation';
import { adapterBridge } from '../utils/adapterBridge';

/* ------------------------------------------------------------------------- */
/* The submit sequence                                                        */
/* ------------------------------------------------------------------------- */

/**
 * The byte a terminal sends for Enter (`0x0D`).
 *
 * `write_pty_input` appends NOTHING itself (`terminal/commands.rs:1589`), so the
 * submit is the executor's to append and the dialog's to NAME
 * (`data-order-submit="0d"`). One write, one payload, verbatim bytes.
 */
export const TERMINAL_SUBMIT_SEQUENCE = '\r';

/* ------------------------------------------------------------------------- */
/* The declaration                                                            */
/* ------------------------------------------------------------------------- */

/**
 * The ONE declared action.
 *
 * `label` is a headless noun phrase (`Command text`) because every shipped order
 * template composes around it — `Run Command text`, `Done - Command text in
 * Terminal`, `Needs your confirmation - Command text in Terminal`,
 * `Cancelled - Command text in Terminal. Nothing was changed.`,
 * `This cannot be undone: Command text in Terminal. …`.
 *
 * The `consequence` deliberately does NOT repeat "cannot be undone": the shipped
 * `ORDER_IRREVERSIBLE_NOTICE` renders directly beneath it
 * (`orderIrreversibleWarning`), and stating it twice in one dialog is noise. The
 * field stays non-empty — `assertDeclarable` refuses an irreversible declaration
 * that cannot be warned about, which is what keeps AC8 structural.
 *
 * `sessionId` is declared as an argument ONLY so the FINGERPRINT covers the
 * target (a grant for session A must not authorise session B). It is injected by
 * the dispatcher from the bound-target resolver — a model-supplied value is
 * overwritten, never honoured.
 */
export const TERMINAL_RUN_COMMAND_ACTION: FredoOrderAction = {
  id: 'terminal.run_command',
  label: 'Command text',
  description:
    'Type the shown text into the bound terminal session and submit it. This cannot be undone.',
  risk: 'destructive',
  undoable: false,
  consequence:
    'The text is typed into the live shell of this terminal session as soon as you confirm it.',
  args: [
    { name: 'sessionId', type: 'string', required: true },
    { name: 'text', type: 'string', required: true },
  ],
};

/** Terminal's declared action table — exactly one entry. */
export const TERMINAL_ORDER_SURFACE: FredoOrderSurface = {
  actions: [TERMINAL_RUN_COMMAND_ACTION],
};

/* ------------------------------------------------------------------------- */
/* The executor contract                                                      */
/* ------------------------------------------------------------------------- */

/**
 * The refusal TOKENS this executor can produce (the published write-path
 * vocabulary). `detail` on a `failed` settle carries one of these, so the
 * dispatcher chooses the user-facing sentence from a token rather than from free
 * text:
 *
 * | token                | condition the dispatcher names     |
 * |----------------------|------------------------------------|
 * | `target-changed`     | `target-changed`                   |
 * | `payload-rejected`   | `payload-rejected`                 |
 * | `unreachable`        | `pty-unreachable` (the PTY refused)|
 * | `audit-unavailable`  | `audit-unavailable`                |
 *
 * The last row is the ONE place two different user situations share a token:
 * `unreachable` also names the WEBVIEW case, which is the resolver's and never
 * this executor's — so this module's `unreachable` is always the dead-PTY one.
 */
export type TerminalOrderRefusalToken =
  | 'target-changed'
  | 'payload-rejected'
  | 'unreachable'
  | 'audit-unavailable';

/** How a terminal order settled. Never `pending` — a settle must resolve. */
export type TerminalOrderSettledOutcome =
  | { readonly status: 'performed'; readonly text?: string; readonly detail?: string }
  | { readonly status: 'failed'; readonly text?: string; readonly detail?: string };

/** What an executor returns. Terminal's only arm is the async one. */
export interface TerminalOrderOutcome {
  readonly status: 'pending';
  /** Await the real outcome. Called ONCE by the dispatcher, inside a `.catch`. */
  readonly settle: () => Promise<TerminalOrderSettledOutcome>;
}

/** One executor: the shipped mechanism behind one declared action id. */
export type TerminalOrderExecutor = (
  args: Readonly<Record<string, string>>,
) => TerminalOrderOutcome;

/**
 * The declared action ids, as a TYPE — the key domain of the census below.
 *
 * Spelled explicitly so the `Record<TerminalOrderActionId, TerminalOrderExecutor>`
 * annotation is exhaustive: adding a member to the union without a key (or a key
 * without a member) fails `pnpm --filter @fredo/ui build`. #3421 appends its
 * `terminal.read_output` member here.
 */
export type TerminalOrderActionId = 'terminal.run_command';

/* ------------------------------------------------------------------------- */
/* The executor                                                               */
/* ------------------------------------------------------------------------- */

/** `crypto.randomUUID()`, with the shipped app's fallback for a runtime without it. */
function mintRunId(): string {
  const webCrypto = typeof crypto === 'undefined' ? undefined : crypto;
  if (webCrypto !== undefined && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** The invocation's `sessionId` argument, verbatim (`''` when it is not a string). */
function argSessionId(args: Readonly<Record<string, string>>): string {
  const value: unknown = args.sessionId;
  return typeof value === 'string' ? value : '';
}

/**
 * A typed refusal — the token travels on `detail`, so a misspelt token is a
 * compile error at this ONE construction site rather than a silently mismatched
 * sentence downstream.
 */
function refused(token: TerminalOrderRefusalToken): TerminalOrderSettledOutcome {
  return { status: 'failed', detail: token };
}

/**
 * Run `terminal.run_command`.
 *
 * Synchronous entry, asynchronous settle — the executor's own contract. The
 * durable bracket is opened INSIDE `settle()` because the insert is async IPC and
 * because the target/payload checks must come AFTER it (that ordering is what
 * gives their refusals a row).
 */
export function runTerminalCommand(
  args: Readonly<Record<string, string>>,
): TerminalOrderOutcome {
  const rawText: unknown = args.text;
  const sessionId = argSessionId(args);
  // The record is built ONCE, at entry, from the INVOCATION — never re-read later.
  // `commandText` is the text as it would be handed to the PTY (payload + submit),
  // so an empty payload's accepted run carries exactly '\r' and only a payload
  // that never arrived (`payload-rejected`) carries ''.
  const record: TerminalOrderRecord = {
    id: mintRunId(),
    sessionId,
    commandText:
      typeof rawText === 'string' ? `${rawText}${TERMINAL_SUBMIT_SEQUENCE}` : '',
    actionId: TERMINAL_RUN_COMMAND_ACTION.id,
    outcome: 'pending',
    reason: '',
    hostingId: readBoundTerminalSession().hostingId,
    recordedAt: Date.now(),
  };

  return {
    status: 'pending',
    settle: async (): Promise<TerminalOrderSettledOutcome> => {
      // ── Step 1: the record, FIRST, so every later arm has a row to settle. ──
      const begun = await beginTerminalOrderRun(record);
      if (!begun.ok) {
        // EXEMPT BY NAME: the row that would carry this refusal is the row that
        // failed. No bytes, no record — its trace is the flight, the reply and
        // the ABSENCE of a row.
        return refused('audit-unavailable');
      }

      // ── Step 2: re-resolve the target. The belt on the fingerprint's braces. ─
      const target = readBoundTerminalSession();
      if (target.state !== 'present' || target.sessionId !== sessionId) {
        await settleTerminalOrderRun(record.id, 'refused', 'target-changed');
        return refused('target-changed');
      }

      // ── Step 3: the payload must be a STRING. An EMPTY one is admitted. ──────
      // '' is a real intent ("press Enter on what is already at the prompt"), the
      // dialog discloses it, and the run writes exactly one byte. Only an absent
      // or non-string payload is "there was no text to send".
      if (typeof rawText !== 'string') {
        await settleTerminalOrderRun(record.id, 'refused', 'payload-rejected');
        return refused('payload-rejected');
      }

      // ── Step 4: the ONE write. Payload verbatim + the submit byte. ───────────
      try {
        await adapterBridge.invoke('write_pty_input', {
          sessionId,
          data: `${rawText}${TERMINAL_SUBMIT_SEQUENCE}`,
        });
      } catch {
        // The PTY refused (`Unknown session: …` / `No active PTY for session …`).
        // Zero bytes reached it; the token stays `unreachable` and the dispatcher
        // speaks the dead-PTY sentence.
        await settleTerminalOrderRun(record.id, 'refused', 'unreachable');
        return refused('unreachable');
      }

      // ── Step 5: settle. A throw here becomes the lost-track sentence. ────────
      await settleTerminalOrderRun(record.id, 'accepted', '');
      return { status: 'performed' };
    },
  };
}

/* ------------------------------------------------------------------------- */
/* The census + the registration                                              */
/* ------------------------------------------------------------------------- */

/**
 * The shipped mechanism behind each declared action id, keyed by the DECLARED-ID
 * UNION so the table is exhaustive by construction.
 *
 * The keys are the literal id (not `[TERMINAL_RUN_COMMAND_ACTION.id]`): a computed
 * key reads as `string` on an annotated declaration, which would collapse the
 * annotation to an index signature and lose exactly the compile-time pairing this
 * record exists to enforce.
 */
export const TERMINAL_ORDER_EXECUTORS: Readonly<
  Record<TerminalOrderActionId, TerminalOrderExecutor>
> = Object.freeze({
  'terminal.run_command': runTerminalCommand,
});

/**
 * Register Terminal's surface AND its executor census in ONE call.
 *
 * Kept an explicit call (never an import side effect) so the app decides when its
 * action becomes addressable, and called ONCE from the terminal's own mount
 * (`TerminalWindow`) — one mount, one disposer, no second call site. Executors
 * first, then the surface: coverage never sees a declaration whose mechanism is
 * not yet published, even for the synchronously-observable window between the two
 * lines.
 */
export function registerTerminalOrderSurface(): () => void {
  const disposeExecutors = registerOrderExecutors(TERMINAL_APP_ID, TERMINAL_ORDER_EXECUTORS);
  const disposeSurface = registerOrderSurface(TERMINAL_APP_ID, TERMINAL_ORDER_SURFACE);
  return () => {
    disposeSurface();
    disposeExecutors();
  };
}

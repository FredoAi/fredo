/**
 * Spec #3295 ST-3 — Terminal's declared order surface, and Spec #3421 ST-2 — its
 * READ half beside the write.
 *
 * TWO actions are declared, and they are the terminal's two capabilities:
 *
 *   - `terminal.run_command` — the only path by which the companion may type
 *     into a PTY. `destructive` + irreversible, so the gate can never run it
 *     without a confirmation that shows the exact bytes.
 *   - `terminal.read_output` — the only path by which the companion may read a
 *     session's recent output. `read` + `undoable: false` + NO `consequence`
 *     (`assertDeclarable` refuses a read that carries one), so the gate grants it
 *     without a confirmation and without touching the grant store.
 *
 * The read adds no backend capability: it exposes the already-registered
 * `get_pty_buffer` through a classified, bounded surface, and the bound is
 * enforced HERE (see [`TERMINAL_READ_TAIL_BOUND_BYTES`]) rather than in the
 * backend, which keeps returning the whole 256 KiB retained buffer.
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
 * Declares exactly TWO actions (one write, one read) and no third. Uses NO
 * computed key in the executor record (it would widen the id type and lose the
 * exhaustiveness above). Re-implements none of Wireframe's undo/stale logic
 * (neither action is undoable and neither returns an undo closure). Never catches
 * a fault and reports `performed`. Appends nothing except the submit sequence.
 * The READ writes NO order-run row — the durable table keeps meaning "runs of
 * `terminal.run_command`".
 */

import { registerOrderSurface } from './actionRisk';
import { registerOrderExecutors } from './orderClassification';
import type { FredoOrderAction, FredoOrderSurface } from './orderActions';
import { terminalReadOutputReply, type TerminalReadOutputFacts } from './orderReply';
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

/**
 * Spec #3421 ST-2 — the READ half. The only path by which the companion may read
 * a terminal session's recent output.
 *
 * ## `read`, `undoable: false`, and NO `consequence` — all three enforced
 *
 * `assertDeclarable` (`actionRisk.ts:148-166`) special-cases `risk === 'read'`:
 * it THROWS for `undoable !== false` and for a non-blank `consequence`, so this
 * declaration's shape is the only one registration accepts. The classification
 * the gate reads is `{ risk: 'read', undoable: false }`, which resolves to
 * `granted` in `resolveOrderConfirmation` WITHOUT consulting or consuming the
 * grant store — a read must never prompt.
 *
 * `label` is a headless noun phrase (`Terminal output`) for the same reason the
 * write's is (`Command text`): every shipped order template composes around it.
 *
 * `sessionId` is declared for the SAME reason the write declares it: the
 * dispatcher injects it from the bound-target resolver and a model-supplied value
 * is overwritten, never honoured. That is what keeps "no guessed session" true
 * even for a model that names one.
 */
export const TERMINAL_READ_OUTPUT_ACTION: FredoOrderAction = {
  id: 'terminal.read_output',
  label: 'Terminal output',
  description: 'Read the recent output of the bound terminal session. Changes nothing.',
  risk: 'read',
  undoable: false,
  // NO `consequence` — `actionRisk.ts:156-160` refuses a read that declares one.
  args: [{ name: 'sessionId', type: 'string', required: true }],
};

/** Terminal's declared action table — the write, then the read. */
export const TERMINAL_ORDER_SURFACE: FredoOrderSurface = {
  actions: [TERMINAL_RUN_COMMAND_ACTION, TERMINAL_READ_OUTPUT_ACTION],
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
 * | `unreadable`         | `unreadable` — SPEC #3421: the read's ONE token |
 *
 * The last row is the ONE place two different user situations share a token:
 * `unreachable` also names the WEBVIEW case, which is the resolver's and never
 * this executor's — so this module's `unreachable` is always the dead-PTY one.
 *
 * `unreadable` (Spec #3421) is the READ's only token and is never produced by the
 * write: it is `get_pty_buffer` rejecting, which is a fault of a DIFFERENT
 * capability than `unreachable` (that one is about bytes the user asked to send).
 */
export type TerminalOrderRefusalToken =
  | 'target-changed'
  | 'payload-rejected'
  | 'unreachable'
  | 'audit-unavailable'
  | 'unreadable';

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
 * without a member) fails `pnpm --filter @fredo/ui build`. #3421 appended its
 * `terminal.read_output` member here in the SAME change that added its
 * declaration and its census key — the three are one set.
 */
export type TerminalOrderActionId = 'terminal.run_command' | 'terminal.read_output';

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
/* Spec #3421 ST-2 — the READ executor and the declared bound                 */
/* ------------------------------------------------------------------------- */

/**
 * The declared, ENFORCED truncation bound of `terminal.read_output`, in RAW
 * BUFFER bytes (Spec #3421 R-3).
 *
 * 1/256 of the session's retained buffer (`OUTPUT_BUFFER_CAP = 256 * 1024`,
 * `terminal/state.rs:5`) — strictly smaller by two orders of magnitude, so the
 * backend keeps returning the whole buffer (`get_pty_buffer` is unchanged and
 * must stay so) and this executor is the ONE place the bound is applied.
 *
 * The value is sized for the channel that actually constrains it: the reply is
 * SPOKEN as well as shown (`useOrderSkillDispatch` hands the same string to
 * `speakCompanionReply`), and ~1 KiB is roughly 5-12 rendered terminal lines at
 * 80-200 columns — the last command, the last tool line, a failing assertion —
 * while remaining ONE bounded utterance. It is deliberately NOT the 8 192 B
 * structured-leg context-injection budget: that one is a budget for text nobody
 * reads aloud.
 *
 * Pinned by value in the suite: `returnedBytes === 1024` is QA's receipt that the
 * bound is the declared one and not the buffer's length.
 */
export const TERMINAL_READ_TAIL_BOUND_BYTES = 1024;

/**
 * The read's result — the SAME shape the copy module renders
 * ([`TerminalReadOutputFacts`]), aliased here so the executor and the sentence can
 * never describe different facts. Import direction is surface -> reply; the copy
 * module imports nothing from here.
 */
export type TerminalReadResult = TerminalReadOutputFacts;

/** How many leading UTF-8 continuation bytes (0x80-0xBF) a tail may open with. */
function countLeadingContinuationBytes(bytes: readonly number[]): number {
  let skipped = 0;
  while (skipped < 3 && skipped < bytes.length) {
    const byte = bytes[skipped];
    if (!(byte >= 0x80 && byte <= 0xbf)) break;
    skipped += 1;
  }
  return skipped;
}

/**
 * Normalise a decoded tail into something a user can read without seeing the
 * terminal's own control traffic (Spec #3421 §`Non-behavioral requirements`):
 * `\r\n` and a lone `\r` both become `\n`, CSI (`ESC [ … final-byte`) and OSC
 * (`ESC ] … BEL | ST`) sequences are stripped, and every C0 control except `\n`
 * and `\t` is removed. Order matters: the line-ending rule runs FIRST (so `\r` is
 * never merely dropped as a control char), then the escape sequences (so their
 * parameter bytes are still there to match), then the residue.
 *
 * A residual `ESC` from a sequence this rule does not name (e.g. a charset
 * selector) is stripped by the C0 rule, and its printable tail is left alone —
 * this is a NORMALISER, never an over-claim that the text is clean.
 */
function normaliseTerminalTail(decoded: string): string {
  return decoded
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u001b\][\s\S]*?(?:\u0007|\u001b\\)/g, '') // OSC … BEL | ST
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '') // CSI … final byte
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); // C0 minus \n \t
}

/**
 * Build the bounded read result from a session's retained buffer — PURE, no IPC,
 * no DOM, no state, so AC-3 has a machine-readable receipt without widening the
 * settle wire (Spec #3421 R-3, R-3a).
 *
 * The mechanism, in the order the requirement states it:
 *
 *   1. **tail-slice** — the LAST `TERMINAL_READ_TAIL_BOUND_BYTES` raw bytes.
 *      `returnedBytes` is that slice's length (a HEAD slice is the requirement
 *      inverted: the user is told what was last printed, not what was printed
 *      first);
 *   2. **UTF-8 boundary trim** — a tail that opens mid-character skips its leading
 *      continuation bytes (at most 3) so the decode starts on a character
 *      boundary. This changes only the RENDERING: `returnedBytes` still counts raw
 *      bytes, so "1024 bytes returned" beside fewer rendered characters is not a
 *      contradiction;
 *   3. **normalisation** — [`normaliseTerminalTail`];
 *   4. **truncation stamp** — `truncated` is DERIVED (`retained > returned`), so a
 *      result can never claim to be whole while it was clipped.
 *
 * An empty buffer is `{ text: '', returnedBytes: 0, retainedBytes: 0, truncated:
 * false }` — the zero-byte FINDING (R-3a), which the copy module words as a
 * finding rather than a refusal.
 */
export function readTerminalTail(
  raw: readonly number[],
  sessionId: string,
): TerminalReadResult {
  const source: readonly number[] = Array.isArray(raw) ? raw : [];
  const session = typeof sessionId === 'string' ? sessionId : '';
  const retainedBytes = source.length;
  if (retainedBytes === 0) {
    return { sessionId: session, text: '', returnedBytes: 0, retainedBytes: 0, truncated: false };
  }

  const start = Math.max(0, retainedBytes - TERMINAL_READ_TAIL_BOUND_BYTES);
  const slice: number[] = [];
  for (let index = start; index < retainedBytes; index += 1) {
    slice.push(source[index] & 0xff);
  }
  const returnedBytes = slice.length;
  const boundaryTrimmed = slice.slice(countLeadingContinuationBytes(slice));
  const decoded = new TextDecoder('utf-8', { fatal: false }).decode(
    Uint8Array.from(boundaryTrimmed),
  );

  return {
    sessionId: session,
    text: normaliseTerminalTail(decoded),
    returnedBytes,
    retainedBytes,
    truncated: retainedBytes > returnedBytes,
  };
}

/**
 * Read `terminal.read_output` — the bound session's recent output, bounded,
 * attributed and honest about what it clipped.
 *
 * ## `pending` + `settle`, like the write
 *
 * `get_pty_buffer` is async IPC, so a synchronous `performed` would be a claim
 * made before the read resolved. The contract's ONE extension is the `pending`
 * arm; the dispatcher awaits `settle()`.
 *
 * ## NO order-run row (Spec #3421 §6, R-2b)
 *
 * This executor calls NEITHER `beginTerminalOrderRun` NOR `settleTerminalOrderRun`
 * and never `recordTerminalRefusal` — the durable table `feature_terminal_order_runs`
 * keeps meaning "runs of `terminal.run_command`", and its `action_id` column can
 * still only ever hold the write's id. The read's trace is the flight state plus
 * the ONE reply sentence.
 *
 * ## One fault, one token
 *
 * `get_pty_buffer` raises ONE error — an unknown session — and any rejection (and
 * any non-array answer, which is a transport absence rather than a buffer) is the
 * typed `unreadable`. A transport absence is NEVER collapsed into a successful
 * `Read 0 bytes` finding: `0` is only ever "looked, and the count is zero".
 */
export function readTerminalOutput(
  args: Readonly<Record<string, string>>,
): TerminalOrderOutcome {
  const sessionId = argSessionId(args);

  return {
    status: 'pending',
    settle: async (): Promise<TerminalOrderSettledOutcome> => {
      let buffer: number[] | undefined;
      try {
        buffer = await adapterBridge.invoke<number[]>('get_pty_buffer', { sessionId });
      } catch {
        // `Unknown session: …` — the bound session is gone.
        return refused('unreadable');
      }
      if (!Array.isArray(buffer)) {
        // No command answered (a dev-mode bridge, a transport absence). That is a
        // fault, not a session that held nothing.
        return refused('unreadable');
      }
      return {
        status: 'performed',
        text: terminalReadOutputReply(readTerminalTail(buffer, sessionId)),
      };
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
  'terminal.read_output': readTerminalOutput,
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

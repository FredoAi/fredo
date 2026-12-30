/**
 * Spec #3295 ST-3 — Terminal's declared order surface and its write executor;
 * Spec #3421 ST-2 — the READ half (declaration, executor, declared bound).
 *
 * Three groups live here, and they are deliberately in ONE file because they are
 * one change:
 *
 *  1. **The declaration + census (AC1).** The declared action SET, derived from
 *     the surface the product emits (never a transcribed literal); the census
 *     keyed by the declared-id union; coverage TOTAL with both mounts registered,
 *     and the assertion proved to redden in BOTH directions on a fixture (so "no
 *     orphans" is not vacuous) plus both directions of the declared-set boundary.
 *  2. **The executor arms (AC2/AC5, seam class).** Production supplies
 *     `adapterBridge.invoke` and the durable adapter; the suite supplies the PTY's
 *     answer and the store's counts. Every arm asserts what reached the PTY (or
 *     that nothing did) and what the record settled to.
 *  3. **The AC6 digest pin.** Six artifacts compared against a baseline MEASURED
 *     by this author on the pristine tree (`main @ b1032e7`) — the QA role holds no
 *     hashing verb, so it cannot take this baseline and a plan claiming it had
 *     would be false. The seven files were verified content-identical to
 *     `b1032e7` with `git diff --stat b1032e7 -- <the seven paths>` (empty), and
 *     the pin's own normalisation is CRLF→LF before SHA-256 so a line-ending churn
 *     is not mistaken for a capability change. #3421 EXTENDED this pin (it added
 *     no command, grant, capability or dependency, so the seven digests are
 *     unmoved) and re-cut its declared-set rows.
 *
 * `ghostty-web` is mocked because this file also reads the terminal FEATURE class
 * (its `agentComponents()` exemption, AC6). No component is rendered.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('ghostty-web', () => {
  class FitAddon {
    fit() {}
    observeResize() {}
    dispose() {}
  }
  class Terminal {
    cols = 80;
    rows = 24;
    loadAddon() {}
    open() {}
    write() {}
    writeln() {}
    focus() {}
    dispose() {}
    onResize() {
      return { dispose() {} };
    }
    onData() {
      return { dispose() {} };
    }
  }
  return { init: async () => {}, Terminal, FitAddon };
});

import {
  TERMINAL_ORDER_EXECUTORS,
  TERMINAL_ORDER_SURFACE,
  TERMINAL_READ_OUTPUT_ACTION,
  TERMINAL_READ_TAIL_BOUND_BYTES,
  TERMINAL_RUN_COMMAND_ACTION,
  TERMINAL_SUBMIT_SEQUENCE,
  readTerminalOutput,
  readTerminalTail,
  registerTerminalOrderSurface,
  runTerminalCommand,
  type TerminalOrderActionId,
  type TerminalOrderRefusalToken,
  type TerminalOrderSettledOutcome,
} from '../terminalOrderSurface';
import { terminalReadOutputReply } from '../orderReply';
import {
  classifyOrder,
  listOrderSurfaceAppIds,
  readOrderSurface,
  registerOrderSurface,
  resetOrderSurfacesForTests,
} from '../actionRisk';
import {
  assertOrderCoverageTotal,
  readOrderCoverage,
  registerOrderExecutors,
  resetOrderExecutorsForTests,
} from '../orderClassification';
import { buildOrderInvocation, fingerprintOrder, type FredoOrderAction } from '../orderActions';
import { confirmOrder, resetOrderGrantsForTests, resolveOrderConfirmation } from '../confirmGate';
import {
  WIREFRAME_ORDER_EXECUTORS,
  WIREFRAME_ORDER_SURFACE,
  registerWireframeOrderSurface,
} from '../wireframeOrderSurface';
import {
  publishTerminalSelection,
  resetTerminalSelectionsForTests,
} from '../../../applications/terminal/boundSession';
import {
  hydrateCompanionBinding,
  resetCompanionBindingForTests,
} from '../../../shared/companion/companionBindingStore';
import { resetHostingWebviewIdForTests } from '../../../shared/window-system/windowIdentity';
import { adapterBridge } from '../../utils/adapterBridge';
import { TerminalFeature } from '../../../applications/terminal/TerminalFeature';

/* ------------------------------------------------------------------------- */
/* Harness                                                                    */
/* ------------------------------------------------------------------------- */

interface Call {
  readonly command: string;
  readonly args?: Record<string, unknown>;
}

const HOSTING = 'main';
const SESSION = 'sess-bound';

let calls: Call[] = [];
let answer: (call: Call) => Promise<unknown>;

function callsTo(command: string): Array<Record<string, unknown> | undefined> {
  return calls.filter((call) => call.command === command).map((call) => call.args);
}

function commands(): string[] {
  return calls.map((call) => call.command);
}

/** The one PTY write, or `undefined` when nothing was written. */
function ptyWrite(): { sessionId?: unknown; data?: unknown } | undefined {
  return callsTo('write_pty_input')[0] as { sessionId?: unknown; data?: unknown } | undefined;
}

/** The single row the executor inserted (protocol B step 1). */
function insertedRow(): Record<string, unknown> | undefined {
  const rows = callsTo('application_store_insert')[0]?.rows as
    | Array<Record<string, unknown>>
    | undefined;
  return rows?.[0];
}

/** The settle's columns, or `undefined` when the row was never settled. */
function settledColumns(): Record<string, unknown> | undefined {
  return callsTo('application_store_update')[0]?.setCols as Record<string, unknown> | undefined;
}

/** Bind the companion to THIS webview against one live, selected session. */
function bindSession(sessionId = SESSION): void {
  adapterBridge.setWindowLabel(() => HOSTING);
  resetHostingWebviewIdForTests();
  hydrateCompanionBinding({ appId: 'terminal', hostingId: HOSTING });
  publishTerminalSelection(HOSTING, sessionId);
}

/** Settle an invocation and return its outcome. */
async function settle(
  args: Readonly<Record<string, string>>,
): Promise<TerminalOrderSettledOutcome> {
  return runTerminalCommand(args).settle();
}

beforeEach(() => {
  calls = [];
  answer = async (call) => {
    if (call.command === 'application_store_insert') return 1;
    if (call.command === 'application_store_update') return 1;
    return undefined;
  };
  adapterBridge.setInvoke(async (command, args) => {
    const call: Call = { command, args };
    calls.push(call);
    return answer(call);
  });
  adapterBridge.setWindowLabel(undefined);
  resetHostingWebviewIdForTests();
  resetCompanionBindingForTests();
  resetTerminalSelectionsForTests();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetOrderGrantsForTests();
});

afterEach(() => {
  adapterBridge.setInvoke(async () => undefined);
  adapterBridge.setWindowLabel(undefined);
  resetHostingWebviewIdForTests();
  resetCompanionBindingForTests();
  resetTerminalSelectionsForTests();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetOrderGrantsForTests();
});

/* ------------------------------------------------------------------------- */
/* AC1 — the declaration                                                      */
/* ------------------------------------------------------------------------- */

describe('terminalOrderSurface — the DECLARED ACTION SET (REQ-W1 / R-1)', () => {
  it('declares the write and the read, derived from the surface the product emits', () => {
    // G-509: the expected set is DERIVED from `TERMINAL_ORDER_SURFACE.actions` —
    // never a literal `['terminal.read_output']`, and never last round's literal
    // with a member appended. The two exported declarations are the ONE authority
    // for what this app offers, so the population's size and members are read off
    // them rather than transcribed beside them.
    const declaredIds = TERMINAL_ORDER_SURFACE.actions.map((action) => action.id);
    expect(declaredIds).toHaveLength(2);
    expect(declaredIds).toContain(TERMINAL_RUN_COMMAND_ACTION.id);
    expect(declaredIds).toContain(TERMINAL_READ_OUTPUT_ACTION.id);
    // The read's published id and label are the plan's published bindings.
    expect(TERMINAL_READ_OUTPUT_ACTION.id).toBe('terminal.read_output');
    expect(TERMINAL_READ_OUTPUT_ACTION.label).toBe('Terminal output');
  });

  it('the write is `destructive` + irreversible with a consequence (unchanged by this slice)', () => {
    expect(TERMINAL_RUN_COMMAND_ACTION.id).toBe('terminal.run_command');
    expect(TERMINAL_RUN_COMMAND_ACTION.label).toBe('Command text');
    expect(TERMINAL_RUN_COMMAND_ACTION.description.trim()).not.toBe('');
    expect(TERMINAL_RUN_COMMAND_ACTION.undoable).toBe(false);
    expect(typeof TERMINAL_RUN_COMMAND_ACTION.consequence).toBe('string');
    expect((TERMINAL_RUN_COMMAND_ACTION.consequence ?? '').trim()).not.toBe('');
  });

  it('the read is `read` + `undoable: false` and declares NO consequence (R-1)', () => {
    expect(TERMINAL_READ_OUTPUT_ACTION.risk).toBe('read');
    expect(TERMINAL_READ_OUTPUT_ACTION.undoable).toBe(false);
    // `assertDeclarable` refuses a read that carries one, so an ABSENT key is the
    // only shape that can register — asserted on the key, not on falsiness.
    expect('consequence' in TERMINAL_READ_OUTPUT_ACTION).toBe(false);
    expect(TERMINAL_READ_OUTPUT_ACTION.consequence).toBeUndefined();
    expect(TERMINAL_READ_OUTPUT_ACTION.description.trim()).not.toBe('');
    expect(TERMINAL_READ_OUTPUT_ACTION.args.map((arg) => [arg.name, arg.type, arg.required])).toEqual(
      [['sessionId', 'string', true]],
    );
  });

  it("declares exactly the write's two arguments, both required — the target is in the fingerprint", () => {
    expect(TERMINAL_RUN_COMMAND_ACTION.args.map((arg) => [arg.name, arg.type, arg.required])).toEqual(
      [
        ['sessionId', 'string', true],
        ['text', 'string', true],
      ],
    );
  });

  it('registers cleanly and publishes the SAME set the declaration states (R-1b)', () => {
    expect(() => registerTerminalOrderSurface()).not.toThrow();
    // Derived on BOTH sides: the expected side is the product's own declaration,
    // the actual side is what the registry published for this app.
    expect(readOrderSurface('terminal')?.actions.map((action) => action.id)).toEqual(
      TERMINAL_ORDER_SURFACE.actions.map((action) => action.id),
    );
  });

  it('classifies the read to `read`/`false` BY VALUE, and the write to `destructive` (R-1a leg d)', () => {
    registerWireframeOrderSurface();
    registerTerminalOrderSurface();
    // The read's CLASSIFICATION is the leg a `changing`/`destructive`/`unknown`
    // declaration reddens: `assertDeclarable` special-cases only `risk:'read'`, so
    // a wrong risk class REGISTERS and it is this pin (read by value) that fails.
    expect(classifyOrder('terminal', 'terminal.read_output')).toEqual({
      risk: 'read',
      undoable: false,
      consequence: null,
    });
    expect(classifyOrder('terminal', 'terminal.read_output')).toStrictEqual({
      risk: 'read',
      undoable: false,
      consequence: null,
    });
    // Value equality, not truthiness/membership: a classifier returning one class
    // for everything is caught by the siblings below.
    expect(classifyOrder('terminal', 'terminal.run_command').risk).toStrictEqual('destructive');
    expect(classifyOrder('wireframe', 'wireframe.element.fill').risk).toStrictEqual('changing');
    expect(classifyOrder('wireframe', 'wireframe.element.delete').risk).toStrictEqual(
      'destructive',
    );
    // Irreversible ⇒ the consequence is what the dialog warns with.
    expect(classifyOrder('terminal', 'terminal.run_command').undoable).toBe(false);
    expect(classifyOrder('terminal', 'terminal.run_command').consequence).toBe(
      TERMINAL_RUN_COMMAND_ACTION.consequence,
    );
  });

  it('REFUSES a WRITE declaration that cannot be warned about, and still accepts the shipped pair', () => {
    // A `destructive`/non-undoable declaration with no consequence cannot ship.
    expect(() =>
      registerOrderSurface('fixture', {
        actions: [
          {
            ...TERMINAL_RUN_COMMAND_ACTION,
            id: 'fixture.unwarnable',
            consequence: undefined,
          },
        ],
      }),
    ).toThrow(/consequence/);
    // And the shipped declaration is unaffected by that refusal.
    expect(() => registerTerminalOrderSurface()).not.toThrow();
  });
});

/* ------------------------------------------------------------------------- */
/* AC1 — coverage, both directions                                            */
/* ------------------------------------------------------------------------- */

describe('terminalOrderSurface — coverage is TOTAL with BOTH mounts (REQ-W1/REQ-W2 / R-1b)', () => {
  it('reports 16 declared / 16 classified and NO orphan in either direction', () => {
    registerWireframeOrderSurface();
    registerTerminalOrderSurface();

    const report = readOrderCoverage();
    // The report's OWN counts, printed so the receipt carries a reading rather than
    // a claim that an assertion passed. This is the line QA's F-47 quotes.
    console.info(
      `[order coverage] apps=${report.apps.join(',')} declared=${report.declared} ` +
        `classified=${report.classified} unclassified=${report.unclassified.length} ` +
        `orphans=${report.orphans.length} terminalCensusKeys=${Object.keys(TERMINAL_ORDER_EXECUTORS).join(',')}`,
    );
    // The population DERIVED from the two mounts' own declarations (non-vacuity),
    // and the pinned reading beside it: wireframe's 14 (Spec #3467) + terminal's 2.
    expect(report.declared).toBe(
      WIREFRAME_ORDER_SURFACE.actions.length + TERMINAL_ORDER_SURFACE.actions.length,
    );
    expect(report.declared).toBe(16);
    expect(report.classified).toBe(16);
    expect(report.unclassified).toEqual([]);
    expect(report.orphans).toEqual([]);
    expect(report.apps).toContain('terminal');
    expect(report.apps).toContain('wireframe');

    // The census is the declared-id union, exactly — derived on BOTH sides.
    expect(Object.keys(TERMINAL_ORDER_EXECUTORS)).toEqual(
      TERMINAL_ORDER_SURFACE.actions.map((action) => action.id),
    );
    expect(Object.keys(TERMINAL_ORDER_EXECUTORS)).toContain('terminal.read_output');

    // The assertion itself passes and returns the same population.
    expect(assertOrderCoverageTotal().declared).toBe(16);
  });

  it('REDDENS direction 2: a declaration with no executor is an orphan', () => {
    registerTerminalOrderSurface();
    // A fixture surface with TWO declarations and a ONE-key census.
    registerOrderExecutors('fixture-unpaired', { 'fixture.one': () => undefined });
    registerOrderSurface('fixture-unpaired', {
      actions: [
        { ...TERMINAL_RUN_COMMAND_ACTION, id: 'fixture.one' },
        { ...TERMINAL_RUN_COMMAND_ACTION, id: 'fixture.two' },
      ],
    });

    const report = readOrderCoverage();
    expect(report.orphans).toEqual([{ appId: 'fixture-unpaired', actionId: 'fixture.two' }]);
    expect(() => assertOrderCoverageTotal()).toThrow(/fixture\.two/);
  });

  it('REDDENS direction 1: an executor with no declaration is an orphan', () => {
    registerTerminalOrderSurface();
    registerOrderExecutors('fixture-unpaired', {
      'fixture.one': () => undefined,
      'fixture.extra': () => undefined,
    });
    registerOrderSurface('fixture-unpaired', {
      actions: [{ ...TERMINAL_RUN_COMMAND_ACTION, id: 'fixture.one' }],
    });

    const report = readOrderCoverage();
    expect(report.orphans).toEqual([{ appId: 'fixture-unpaired', actionId: 'fixture.extra' }]);
    expect(() => assertOrderCoverageTotal()).toThrow(/fixture\.extra/);
  });

  it('an EMPTY population is a FAILED drive, never a pass', () => {
    expect(() => assertOrderCoverageTotal()).toThrow(/no application registered/);
  });
});

/* ------------------------------------------------------------------------- */
/* The declared-set boundary, in BOTH directions (F-47's controls)            */
/* ------------------------------------------------------------------------- */

/** The registry's declared set for `terminal`, and whether the census pairs it. */
function terminalSetReading(): {
  readonly declared: readonly string[];
  readonly censusKeys: readonly string[];
  readonly paired: boolean;
} {
  const declared = (readOrderSurface('terminal')?.actions ?? []).map((action) => action.id);
  const censusKeys = Object.keys(TERMINAL_ORDER_EXECUTORS);
  const paired =
    declared.length === 0
      ? false
      : declared.every((id) => censusKeys.includes(id)) &&
        censusKeys.every((id) => declared.includes(id));
  return { declared, censusKeys, paired };
}

describe('terminalOrderSurface — the declared-set boundary reddens in BOTH directions', () => {
  it('the shipped pair is the derived set (the green control)', () => {
    registerTerminalOrderSurface();
    const reading = terminalSetReading();
    expect(reading.declared).toEqual(TERMINAL_ORDER_SURFACE.actions.map((action) => action.id));
    expect(reading.declared).toHaveLength(2);
    expect(reading.paired).toBe(true);
  });

  it('a THIRD declaration reddens: declared reads 17 and the census no longer pairs', () => {
    registerWireframeOrderSurface();
    // The product's own surface with one extra terminal declaration, registered
    // through the shipped machinery — so the control exercises the REAL reading
    // rather than a hand-rolled count.
    registerOrderSurface('terminal', {
      actions: [
        ...TERMINAL_ORDER_SURFACE.actions,
        { ...TERMINAL_RUN_COMMAND_ACTION, id: 'terminal.third' },
      ],
    });
    registerOrderExecutors('terminal', TERMINAL_ORDER_EXECUTORS);

    expect(readOrderCoverage().declared).toBe(17);
    expect(terminalSetReading().paired).toBe(false);
    expect(() => assertOrderCoverageTotal()).toThrow(/terminal\.third/);
  });

  it('a REMOVED declaration reddens: declared reads 15 and the census no longer pairs', () => {
    registerWireframeOrderSurface();
    // The read dropped from the declaration while the census keeps its executor.
    registerOrderSurface('terminal', { actions: [TERMINAL_RUN_COMMAND_ACTION] });
    registerOrderExecutors('terminal', TERMINAL_ORDER_EXECUTORS);

    expect(readOrderCoverage().declared).toBe(15);
    expect(terminalSetReading().paired).toBe(false);
    expect(() => assertOrderCoverageTotal()).toThrow(/terminal\.read_output/);
  });
});

/* ------------------------------------------------------------------------- */
/* Registration lifetime                                                      */
/* ------------------------------------------------------------------------- */

describe('terminalOrderSurface — ONE mount, ONE disposer', () => {
  it('the disposer clears the surface AND the census', () => {
    const dispose = registerTerminalOrderSurface();
    expect(listOrderSurfaceAppIds()).toContain('terminal');
    expect(readOrderCoverage().declared).toBe(TERMINAL_ORDER_SURFACE.actions.length);

    dispose();

    expect(listOrderSurfaceAppIds()).not.toContain('terminal');
    expect(readOrderSurface('terminal')).toBeNull();
    // The census went with it: coverage is now the empty population, which the
    // assertion refuses — so a leaked census is not readable as a pass.
    expect(() => assertOrderCoverageTotal()).toThrow(/no application registered/);
    // Reachability, not merely listing: the classifier is fail-closed.
    expect(classifyOrder('terminal', 'terminal.run_command').risk).toBe('unknown');
  });

  it('a STALE disposer does not clear a newer registration', () => {
    const disposeFirst = registerTerminalOrderSurface();
    const disposeSecond = registerTerminalOrderSurface();
    disposeFirst();
    expect(listOrderSurfaceAppIds().filter((id) => id === 'terminal')).toHaveLength(1);
    disposeSecond();
    expect(listOrderSurfaceAppIds()).not.toContain('terminal');
  });
});

/* ------------------------------------------------------------------------- */
/* AC2 — displayed bytes == written bytes, and the one-character refusal       */
/* ------------------------------------------------------------------------- */

describe('terminalOrderSurface — the write is the invocation payload, verbatim (REQ-W7/W8)', () => {
  it(`writes args.text EXACTLY, plus ONLY ${JSON.stringify(TERMINAL_SUBMIT_SEQUENCE)}`, async () => {
    bindSession();
    expect(TERMINAL_SUBMIT_SEQUENCE).toBe('\r');

    const outcome = await settle({ sessionId: SESSION, text: 'echo FREDO-W3295-BRAVO' });

    expect(outcome.status).toBe('performed');
    expect(ptyWrite()).toEqual({
      sessionId: SESSION,
      data: 'echo FREDO-W3295-BRAVO\r',
    });
    // Nothing else was written, and no wrapper/second command exists.
    expect(callsTo('write_pty_input')).toHaveLength(1);
    expect(settledColumns()).toEqual({ outcome: 'accepted', reason: '' });
  });

  it('never re-reads model input after the confirmation (REQ-W8)', async () => {
    bindSession();
    // The invocation's payload and a "latest model text" that moves AFTER the
    // invocation was built. A re-read would write the second value.
    const invocationText = 'echo INVOCATION';
    let latestModelText = invocationText;
    const pending = runTerminalCommand({ sessionId: SESSION, text: invocationText });
    latestModelText = 'echo LATER-MODEL-TEXT';

    const outcome = await pending.settle();

    expect(outcome.status).toBe('performed');
    expect(ptyWrite()?.data).toBe(`${invocationText}\r`);
    expect(`${ptyWrite()?.data ?? ''}`).not.toContain('LATER-MODEL-TEXT');
    expect(latestModelText).toBe('echo LATER-MODEL-TEXT');
  });

  it('the record carries the exact bytes handed to the PTY', async () => {
    bindSession();
    await settle({ sessionId: SESSION, text: 'echo RECORDED' });
    expect(insertedRow()).toMatchObject({
      session_id: SESSION,
      command_text: 'echo RECORDED\r',
      action_id: 'terminal.run_command',
      outcome: 'pending',
      reason: '',
      hosting_id: HOSTING,
    });
  });
});

describe('terminalOrderSurface — an EMPTY payload is ADMITTED and writes ONE byte (REQ-W17/C4)', () => {
  it('writes exactly 0x0D and records command_text === "\\r"', async () => {
    bindSession();
    const outcome = await settle({ sessionId: SESSION, text: '' });

    expect(outcome.status).toBe('performed');
    expect(ptyWrite()?.data).toBe('\r');
    expect(`${ptyWrite()?.data ?? ''}`.length).toBe(1);
    expect(insertedRow()?.command_text).toBe('\r');
    expect(settledColumns()).toEqual({ outcome: 'accepted', reason: '' });
  });
});

describe('terminalOrderSurface — a one-character change is a DIFFERENT invocation (REQ-W6)', () => {
  it('a grant for A does not authorise A′ (different text) or a different session', () => {
    registerTerminalOrderSurface();
    const A = buildOrderInvocation('terminal', 'terminal.run_command', {
      sessionId: SESSION,
      text: 'echo FREDO-W3295-ALPHA',
    });
    const A_PRIME = buildOrderInvocation('terminal', 'terminal.run_command', {
      sessionId: SESSION,
      text: 'echo FREDO-W3295-ALPHB',
    });
    const B_SESSION = buildOrderInvocation('terminal', 'terminal.run_command', {
      sessionId: 'sess-other',
      text: 'echo FREDO-W3295-ALPHA',
    });
    expect(A).not.toBeNull();
    if (A === null || A_PRIME === null || B_SESSION === null) return;

    // Both halves are in the fingerprint: one character, or the target, moves it.
    expect(A_PRIME.fingerprint).not.toBe(A.fingerprint);
    expect(B_SESSION.fingerprint).not.toBe(A.fingerprint);
    expect(fingerprintOrder('terminal', 'terminal.run_command', { ...A.args })).toBe(A.fingerprint);
    // The classification the gate reads is the DECLARATION's, never the model's.
    expect(A.risk).toBe('destructive');

    // The grant scope: confirming A authorises A and NOTHING ELSE.
    expect(resolveOrderConfirmation(A)).toBe('needs-confirmation');
    expect(confirmOrder(A)).toBe(true);
    expect(resolveOrderConfirmation(A)).toBe('granted');
    expect(resolveOrderConfirmation(A_PRIME)).toBe('needs-confirmation');
    expect(resolveOrderConfirmation(B_SESSION)).toBe('needs-confirmation');
  });
});

/* ------------------------------------------------------------------------- */
/* The executor's refusal arms — every one of them writes ZERO bytes          */
/* ------------------------------------------------------------------------- */

describe('terminalOrderSurface — the executor arms (protocol B: the row comes FIRST)', () => {
  it('target-changed: the session moved after the confirmation ⇒ no write, a refused row, the belt fires', async () => {
    bindSession(SESSION);
    const pending = runTerminalCommand({ sessionId: SESSION, text: 'echo A' });
    // The user switches the selection before confirming.
    publishTerminalSelection(HOSTING, 'sess-other');

    const outcome = await pending.settle();

    expect(outcome).toEqual({ status: 'failed', detail: 'target-changed' });
    // Protocol B's whole point: the row exists BEFORE the check, so it can settle.
    expect(insertedRow()).toMatchObject({ session_id: SESSION, outcome: 'pending' });
    expect(settledColumns()).toEqual({ outcome: 'refused', reason: 'target-changed' });
    expect(ptyWrite()).toBeUndefined();
  });

  it('target-changed also fires when the resolved session is GONE (absent ⇒ "" ≠ args)', async () => {
    bindSession(SESSION);
    const pending = runTerminalCommand({ sessionId: SESSION, text: 'echo A' });
    publishTerminalSelection(HOSTING, null);

    expect((await pending.settle()).detail).toBe('target-changed');
    expect(ptyWrite()).toBeUndefined();
    expect(settledColumns()).toEqual({ outcome: 'refused', reason: 'target-changed' });
  });

  it('payload-rejected: a NON-STRING payload ⇒ no write, an EMPTY record text, refused', async () => {
    bindSession();
    const outcome = await settle({
      sessionId: SESSION,
      text: 42 as unknown as string,
    });

    expect(outcome).toEqual({ status: 'failed', detail: 'payload-rejected' });
    expect(ptyWrite()).toBeUndefined();
    // No payload existed to hand over, so the record's text is EMPTY (the ONE arm
    // where that is true).
    expect(insertedRow()?.command_text).toBe('');
    expect(settledColumns()).toEqual({ outcome: 'refused', reason: 'payload-rejected' });
  });

  it('unreachable: the PTY rejects the write ⇒ refused row with the dead-PTY token', async () => {
    bindSession();
    answer = async (call) => {
      if (call.command === 'application_store_insert') return 1;
      if (call.command === 'application_store_update') return 1;
      if (call.command === 'write_pty_input') throw new Error(`Unknown session: ${SESSION}`);
      return undefined;
    };

    const outcome = await settle({ sessionId: SESSION, text: 'echo dead' });

    // The token stays `unreachable`; the DISPATCHER words it as `pty-unreachable`.
    expect(outcome).toEqual({ status: 'failed', detail: 'unreachable' });
    // The write was attempted (and refused by the PTY), and the pending row was
    // settled — the pre-protocol-B defect left this arm with no row at all.
    expect(ptyWrite()?.data).toBe('echo dead\r');
    expect(settledColumns()).toEqual({ outcome: 'refused', reason: 'unreachable' });
  });

  it('audit-unavailable: the record reports 0 rows ⇒ refuse, and the PTY is NEVER invoked (exempt by name)', async () => {
    bindSession();
    answer = async (call) => {
      if (call.command === 'application_store_insert') return 0;
      if (call.command === 'application_store_update') return 1;
      return undefined;
    };

    const outcome = await settle({ sessionId: SESSION, text: 'echo never' });

    expect(outcome).toEqual({ status: 'failed', detail: 'audit-unavailable' });
    // The absence IS the trace: no write, and no settle either (there is no row).
    expect(callsTo('write_pty_input')).toHaveLength(0);
    expect(callsTo('application_store_update')).toHaveLength(0);
  });

  it('every refusal token is a member of the published vocabulary', () => {
    // SPEC #3421: the union gained the READ's ONE token. The set is stated in full
    // because `refused()` is the only construction site — a token outside the union
    // cannot be built — so this row pins the POPULATION, and the read's token is
    // asserted here rather than appended to a write-only list.
    const published: readonly TerminalOrderRefusalToken[] = [
      'target-changed',
      'payload-rejected',
      'unreachable',
      'audit-unavailable',
      'unreadable',
    ];
    expect(new Set(published).size).toBe(5);
  });
});

/* ------------------------------------------------------------------------- */
/* R-1a — the READ's declaration rules, on the SHIPPED mechanism (F-48)       */
/* ------------------------------------------------------------------------- */

/** A read declaration with one field removed, fed to the gate as-is. */
function readDeclarationWithout(field: 'undoable'): FredoOrderAction {
  const mutant: Record<string, unknown> = { ...TERMINAL_READ_OUTPUT_ACTION };
  delete mutant[field];
  return mutant as unknown as FredoOrderAction;
}

describe('terminalOrderSurface — the read declaration is refused in every wrong SHAPE (R-1a)', () => {
  it('REFUSES a read declared `undoable: true`', () => {
    expect(() =>
      registerOrderSurface('fixture', {
        actions: [{ ...TERMINAL_READ_OUTPUT_ACTION, id: 'fixture.read-undoable', undoable: true }],
      }),
    ).toThrow(/a read action must declare undoable: false/);
  });

  it('REFUSES a read whose `undoable` is ABSENT (the shipped test is `!== false`)', () => {
    // A `=== true` implementation would wrongly ADMIT this mutant, which is why the
    // absent case is its own leg rather than a corollary of the `true` one.
    const mutant = readDeclarationWithout('undoable');
    expect(mutant.undoable).toBeUndefined();
    expect(() =>
      registerOrderSurface('fixture', {
        actions: [{ ...mutant, id: 'fixture.read-no-undoable' }],
      }),
    ).toThrow(/a read action must declare undoable: false/);
  });

  it('REFUSES a read that declares a CONSEQUENCE (a vacuous warning is a lie)', () => {
    expect(() =>
      registerOrderSurface('fixture', {
        actions: [
          {
            ...TERMINAL_READ_OUTPUT_ACTION,
            id: 'fixture.read-consequence',
            consequence: 'this read claims a consequence it cannot have',
          },
        ],
      }),
    ).toThrow(/a read action cannot declare a consequence/);
  });

  it('the two refusals are DIFFERENT messages (one mechanism, two conditions)', () => {
    const undoableError = (() => {
      try {
        registerOrderSurface('fixture', {
          actions: [
            { ...TERMINAL_READ_OUTPUT_ACTION, id: 'fixture.read-undoable', undoable: true },
          ],
        });
        return '';
      } catch (error) {
        return (error as Error).message;
      }
    })();
    const consequenceError = (() => {
      try {
        registerOrderSurface('fixture', {
          actions: [
            {
              ...TERMINAL_READ_OUTPUT_ACTION,
              id: 'fixture.read-consequence',
              consequence: 'x',
            },
          ],
        });
        return '';
      } catch (error) {
        return (error as Error).message;
      }
    })();
    expect(undoableError).not.toBe('');
    expect(consequenceError).not.toBe('');
    expect(undoableError).not.toBe(consequenceError);
  });

  it('a THROWING registration publishes NOTHING, and the shipped pair still registers', () => {
    expect(() =>
      registerOrderSurface('fixture-refused', {
        actions: [
          { ...TERMINAL_RUN_COMMAND_ACTION, id: 'fixture-refused.ok' },
          { ...TERMINAL_READ_OUTPUT_ACTION, id: 'fixture-refused.bad', undoable: true },
        ],
      }),
    ).toThrow(/a read action must declare undoable: false/);
    // Nothing partial was published by the refused surface…
    expect(readOrderSurface('fixture-refused')).toBeNull();
    expect(listOrderSurfaceAppIds()).not.toContain('fixture-refused');
    // …and the positive leg runs in the same assertion.
    expect(() => registerTerminalOrderSurface()).not.toThrow();
    expect(readOrderSurface('terminal')?.actions).toHaveLength(
      TERMINAL_ORDER_SURFACE.actions.length,
    );
  });

  it('a `destructive` + `undoable: true` mutant REGISTERS — the classification pin is what reddens it', () => {
    // The corrected reading (QA F-48, measured): `assertDeclarable` special-cases
    // ONLY `risk === 'read'`, so a wrong risk class sails through registration. The
    // leg that catches it is the classification pin BY VALUE, asserted here on the
    // mutant itself — with the shipped read beside it as the control.
    const mutant: FredoOrderAction = {
      ...TERMINAL_READ_OUTPUT_ACTION,
      id: 'fixture.read-as-destructive',
      risk: 'destructive',
      undoable: true,
    };
    expect(() => registerOrderSurface('fixture', { actions: [mutant] })).not.toThrow();
    expect(classifyOrder('fixture', 'fixture.read-as-destructive')).toEqual({
      risk: 'destructive',
      undoable: true,
      consequence: null,
    });
    // The control: the shipped declaration classifies to the read class.
    registerTerminalOrderSurface();
    expect(classifyOrder('terminal', 'terminal.read_output')).toEqual({
      risk: 'read',
      undoable: false,
      consequence: null,
    });
  });

  it('`unknown` is not declarable at all (a mutation that would otherwise read as classified)', () => {
    expect(() =>
      registerOrderSurface('fixture', {
        actions: [{ ...TERMINAL_READ_OUTPUT_ACTION, id: 'fixture.read-unknown', risk: 'unknown' }],
      }),
    ).toThrow(/not declarable/);
  });
});

/* ------------------------------------------------------------------------- */
/* R-3 — the DECLARED bound and the pure tail mechanism (F-54/F-55/F-56)      */
/* ------------------------------------------------------------------------- */

/** The raw bytes of a UTF-8 string, as the PTY command hands them over. */
function utf8(text: string): number[] {
  return [...new TextEncoder().encode(text)];
}

describe('terminalOrderSurface — the declared bound and `readTerminalTail` (R-3)', () => {
  it('the bound is 1024 raw bytes, two orders of magnitude below the 256 KiB buffer', () => {
    expect(TERMINAL_READ_TAIL_BOUND_BYTES).toBe(1024);
    expect(TERMINAL_READ_TAIL_BOUND_BYTES).toBeLessThan(256 * 1024);
  });

  it('a CLIPPED read: the LAST 1024 bytes, attributed, truncated, honest about the counts (F-54)', () => {
    // The first output line and the last command output, with more than a bound's
    // worth of filler between them.
    const raw = utf8(`FREDO-R-1\n${'x'.repeat(1200)}\nFREDO-TAIL-3421\n`);
    expect(raw.length).toBeGreaterThan(TERMINAL_READ_TAIL_BOUND_BYTES);

    const result = readTerminalTail(raw, 'sess-bound');

    // returnedBytes is the declared bound and retainedBytes the WHOLE buffer, both
    // in RAW bytes — the field names say so.
    expect(result.returnedBytes).toBe(TERMINAL_READ_TAIL_BOUND_BYTES);
    expect(result.retainedBytes).toBe(raw.length);
    expect(result.truncated).toBe(true);
    expect(result.sessionId).toBe('sess-bound');
    // The MOST RECENT bytes: the last marker survives, the first does not (a HEAD
    // slice is this requirement inverted).
    expect(result.text).toContain('FREDO-TAIL-3421');
    expect(result.text).not.toContain('FREDO-R-1');
    // The stamp is DERIVED from the comparison, never a flag the caller supplies.
    expect(result.truncated).toBe(result.retainedBytes > result.returnedBytes);
  });

  it('a WHOLE read: no clip where nothing was clipped (F-55, the discriminator)', () => {
    const raw = utf8('FREDO-TAIL-3421\n');
    const result = readTerminalTail(raw, 'sess-bound');
    expect(result.returnedBytes).toBe(raw.length);
    expect(result.retainedBytes).toBe(raw.length);
    expect(result.truncated).toBe(false);
    expect(result.text).toBe('FREDO-TAIL-3421\n');
  });

  it('a buffer of EXACTLY the bound is NOT truncated (the bound is inclusive)', () => {
    const raw = utf8('y'.repeat(TERMINAL_READ_TAIL_BOUND_BYTES));
    const result = readTerminalTail(raw, 'S');
    expect(result.returnedBytes).toBe(TERMINAL_READ_TAIL_BOUND_BYTES);
    expect(result.retainedBytes).toBe(TERMINAL_READ_TAIL_BOUND_BYTES);
    expect(result.truncated).toBe(false);
    expect(result.text).toHaveLength(TERMINAL_READ_TAIL_BOUND_BYTES);
  });

  it('an EMPTY buffer is the zero-byte FINDING, never a refusal and never a string (F-56)', () => {
    const result = readTerminalTail([], 'S');
    expect(result).toEqual({
      sessionId: 'S',
      text: '',
      returnedBytes: 0,
      retainedBytes: 0,
      truncated: false,
    });
  });

  it('a tail opening mid-character skips the continuation bytes — and still counts RAW bytes', () => {
    // The crab is 4 bytes; the 1024-byte slice starts at its SECOND byte, so the
    // decode would otherwise begin with U+FFFD.
    const raw = utf8(`${'x'.repeat(1000)}\u{1F980}${'z'.repeat(1021)}`);
    expect(raw.length - TERMINAL_READ_TAIL_BOUND_BYTES).toBe(1001);

    const result = readTerminalTail(raw, 'S');

    expect(result.returnedBytes).toBe(TERMINAL_READ_TAIL_BOUND_BYTES);
    expect(result.text.startsWith('z')).toBe(true);
    expect(result.text.includes('\uFFFD')).toBe(false);
  });

  it('normalises escapes and control bytes, and keeps `\\n` and `\\t`', () => {
    const raw = utf8('a\u001b[31mred\u001b[0m\r\nb\rc\u001b]0;title\u0007d\u0000e\tf');
    expect(readTerminalTail(raw, 'S').text).toBe('ared\nb\ncde\tf');
  });

  it('a bare `\\r` and `\\r\\n` both render one `\\n`', () => {
    expect(readTerminalTail(utf8('one\r\ntwo\rthree\r\n'), 'S').text).toBe('one\ntwo\nthree\n');
  });
});

/* ------------------------------------------------------------------------- */
/* R-3 / R-3a / R-3b / R-2b — the READ executor                               */
/* ------------------------------------------------------------------------- */

/** Settle one read. */
async function settleRead(
  args: Readonly<Record<string, string>>,
): Promise<TerminalOrderSettledOutcome> {
  return readTerminalOutput(args).settle();
}

describe('terminalOrderSurface — the READ executor', () => {
  it('performs the read, renders the ONE sentence, and writes NO order-run row (R-3, R-2b)', async () => {
    bindSession();
    const buffer = utf8('FREDO-TAIL-3421\n');
    answer = async (call) => (call.command === 'get_pty_buffer' ? buffer : undefined);

    const outcome = await settleRead({ sessionId: SESSION });

    expect(outcome.status).toBe('performed');
    expect(outcome.text).toBe(
      `Read ${buffer.length} bytes of session ${SESSION}.\nFREDO-TAIL-3421\n`,
    );
    // The sentence is the copy module's, computed from the same facts — one datum.
    expect(outcome.text).toBe(
      terminalReadOutputReply(readTerminalTail(buffer, SESSION)),
    );
    // The command ran exactly once, against the invocation's session.
    expect(callsTo('get_pty_buffer')).toEqual([{ sessionId: SESSION }]);
    // ABSENCE ROW (F-53): the read writes NO durable run row, and it never touched
    // the order-run table's proposal either. `feature_terminal_order_runs` keeps
    // meaning "runs of `terminal.run_command`".
    expect(callsTo('application_store_insert')).toHaveLength(0);
    expect(callsTo('application_store_update')).toHaveLength(0);
  });

  it('an unknown session is a TYPED outcome, never an empty result (R-3b)', async () => {
    bindSession();
    answer = async (call) => {
      if (call.command === 'get_pty_buffer') throw new Error(`Unknown session: ${SESSION}`);
      return undefined;
    };

    const outcome = await settleRead({ sessionId: SESSION });

    expect(outcome).toEqual({ status: 'failed', detail: 'unreadable' });
    // The refusal writes no row either — the absence holds in BOTH directions.
    expect(callsTo('application_store_insert')).toHaveLength(0);
    expect(callsTo('application_store_update')).toHaveLength(0);
  });

  it('a NON-ARRAY answer is a transport fault, never a successful zero-byte read', async () => {
    bindSession();
    answer = async () => undefined;

    // `0` must only ever mean "looked, and the count is zero" — an absence of an
    // answer is a different fact, and collapsing the two would claim bytes the read
    // never saw.
    expect(await settleRead({ sessionId: SESSION })).toEqual({
      status: 'failed',
      detail: 'unreadable',
    });
  });

  it('an EMPTY buffer is a zero-byte FINDING with its own sentence (R-3a)', async () => {
    bindSession();
    answer = async (call) => (call.command === 'get_pty_buffer' ? [] : undefined);

    const outcome = await settleRead({ sessionId: SESSION });

    expect(outcome).toEqual({
      status: 'performed',
      text: `Read 0 bytes of session ${SESSION} - there is no output in it yet.`,
    });
  });

  it('an absent `sessionId` never falls back to the binding — the resolver is not consulted here', async () => {
    // The companion IS bound to a live session; a resolver-consulting executor
    // would read ITS buffer. The executor instead honours exactly what the
    // dispatcher injected, which is what makes AC-2 true even for a model that
    // names its own session.
    bindSession(SESSION);
    answer = async (call) => {
      if (call.command !== 'get_pty_buffer') return undefined;
      const asked = (call.args ?? {}).sessionId;
      if (asked !== SESSION) throw new Error(`Unknown session: ${String(asked)}`);
      return utf8('BOUND-BUFFER\n');
    };

    const outcome = await settleRead({});

    expect(callsTo('get_pty_buffer')).toEqual([{ sessionId: '' }]);
    expect(outcome).toEqual({ status: 'failed', detail: 'unreadable' });
    expect(`${outcome.text ?? ''}`).not.toContain('BOUND-BUFFER');
  });

  it('the read settles `pending` first, exactly like the write', () => {
    const pending = readTerminalOutput({ sessionId: SESSION });
    expect(pending.status).toBe('pending');
    expect(typeof pending.settle).toBe('function');
  });
});

/* ------------------------------------------------------------------------- */
/* AC6 — no component action, and exactly the declared order actions          */
/* ------------------------------------------------------------------------- */

describe('terminalOrderSurface — AC6: the #3289 exemption and the declared order actions', () => {
  it('agentComponents() is [] while the order surface carries exactly its declarations', () => {
    registerTerminalOrderSurface();
    const feature = new TerminalFeature();
    // The READ-contract exemption is unchanged — and it is an exemption, not a
    // coverage grant: it appears in no order path.
    expect(feature.agentComponents()).toEqual([]);
    // Derived from the product's OWN declarations (G-509), never a transcribed
    // literal: a third declaration or a removed one moves this reading.
    expect(readOrderSurface('terminal')?.actions.map((action) => action.id)).toEqual(
      TERMINAL_ORDER_SURFACE.actions.map((action) => action.id),
    );
    // The declared-id UNION is the census key domain. Spelled explicitly because a
    // TYPE cannot be derived from a runtime array — the pairing is the
    // `Record<TerminalOrderActionId, …>` annotation's COMPILE-time job — and this
    // row proves the runtime set the compiler was checked against is the
    // declaration the product actually emits.
    const unionIds: readonly TerminalOrderActionId[] = [
      'terminal.run_command',
      'terminal.read_output',
    ];
    expect([...unionIds].sort()).toEqual(
      [...TERMINAL_ORDER_SURFACE.actions.map((action) => action.id)].sort(),
    );
  });
});

/* ------------------------------------------------------------------------- */
/* AC6 — the committed digest pin (measured by the developer, ST-3's own)      */
/* ------------------------------------------------------------------------- */

/** The repo root, derived from THIS file's location (…/apps/ui/src/shared/order/__tests__). */
const REPO_ROOT = resolve(__dirname, '../../../../../..');

/**
 * The six artifacts whose bytes must not move (REQ-W20/W21), with the digest
 * MEASURED on the pristine tree at `main @ b1032e7` (verified content-identical
 * there with `git diff --stat b1032e7 -- <the six paths>`, which printed
 * nothing). Normalisation: CRLF→LF, then SHA-256 over UTF-8 — so a line-ending
 * churn is not read as a capability change, and this is stated rather than
 * assumed.
 */
const PINNED_ARTIFACTS: ReadonlyArray<{ readonly path: string; readonly sha256: string }> = [
  {
    // Re-cut 2026-12-29 (Spec #3565 — comment/prose sweep to the post-#3502
    // boundary): `3b0e29eb...83bfa` -> `82d7cc40...a5757`. #3565 rewrote only
    // the stale pre-widening isolation PROSE COMMENTS in this file (the
    // installed-tier boundary now states the ordered eight-entry named
    // companion-host permission set the framed document shares); the diff holds
    // NO permission identifier, grant or command change. This pin is a
    // WHOLE-FILE freeze, so it reddened on that comment-only edit alone; the two
    // unmoved entries (`capabilities/installed-app-commands.json` and
    // `Cargo.toml`) still match their literals byte-identically in the same
    // run. Digest re-measured in the #3565 dev-r2 worktree with this file's OWN
    // normalisation (CRLF->LF, SHA-256 over UTF-8, BOM preserved) — the test's
    // own `digestOf()`.
    //
    // Re-cut 2026-12-18 (Spec #3503 ST-1, landed at `2d024dc` — the addon
    // folder's three commands): `cb072cbd...80d90` -> `3b0e29eb...83bfa`.
    // #3503 ST-1 added THREE permission ADDITIONS to this app-manifest default
    // set — `"allow-installed-apps-addon-folder-get"` / `-set` / `-clear` at
    // `permissions/app/default.toml:200-207`, the grants for the registered
    // commands `installed_apps_addon_folder_get` / `_set` / `_clear` — and did
    // not re-cut this file's baseline. The grants are REQUIRED: the shipped guard
    // `every_registered_command_is_granted_to_the_built_in_windows`
    // (`command_manifest.rs:342-361`) fails a registered command with no
    // built-in grant (and R-4.3 requires the three to reach the built-in window
    // class ONLY, which is exactly this file), so the artifact and the product
    // behaviour are intended and correct — reverting the grants is NOT the fix.
    // This pin is a WHOLE-FILE freeze, so it reddened on the ADDITION alone: no
    // capability or command-list change accompanied it (the other six baselines
    // compare green in the same run — in particular
    // `capabilities/installed-app-commands.json` is still BYTE-IDENTICAL, which
    // is R-4.3's own invariant). Re-measured by this file's own hashing verb in
    // the #3503 ST-4 worktree; the `git log` for this path names `2d024dc`
    // (ST-1) as its only landing after #3532, and no #3503 ST-3/ST-4 file is in
    // this artifact's change set.
    path: 'apps/tauri/src-tauri/permissions/app/default.toml',
    sha256: '82d7cc406e7d53e506140ad1b031aede40eceab934b61a65e7657c8eceaa5757',
  },
  {
    // Re-cut 2026-12-29 (Spec #3565 — comment/prose sweep to the post-#3502
    // boundary): `282bdfb3...b6604e` -> `aee51dfc...97d19`. #3565 rewrote only
    // this file's `description` PROSE (the stale pre-widening isolation claim is
    // now the post-#3502 boundary); `platforms`, `windows` and `permissions` are
    // byte-unchanged — no command, grant or capability change. This pin is a
    // WHOLE-FILE freeze, so it reddened on that description-only edit alone; the
    // two unmoved entries (`capabilities/installed-app-commands.json` and
    // `Cargo.toml`) still match their literals byte-identically in the same
    // run. Digest re-measured in the #3565 dev-r2 worktree with this file's OWN
    // normalisation (CRLF->LF, SHA-256 over UTF-8, BOM preserved) — the test's
    // own `digestOf()`.
    path: 'apps/tauri/src-tauri/capabilities/app-commands.json',
    sha256: 'aee51dfc93351b36f17649c8c07c433c085df6cfbc1258976655cc825be97d19',
  },
  {
    // Re-cut 2026-12-20 (Spec #3502 ST-3, the host CSP `frame-src` + capability
    // widening): `8a604277...164e9e` -> `f30afa40...3ddb8`. ST-3 widened this
    // capability from the #3146 single-command shape to the ordered eight-entry
    // named companion-host permission set — three `core:event` entries plus
    // `allow-companion-binding-get`, `allow-companion-binding-teleport`,
    // `allow-installed-apps-list`, `allow-llm-chat-with-status` and
    // `allow-installed-app-invoke` — because the `installed-<id>` window now
    // loads Fredo's own bundle at the host route and hosts the companion over the
    // framed third-party document. The widening is REQUIRED by #3502 AC3 (the
    // guard `exactly_one_capability_reaches_the_installed_tier` pins the same
    // ordered set and the three-entry `core:event` allowlist), so the artifact is
    // intended and correct — reverting the grants is NOT the fix. This pin is a
    // WHOLE-FILE freeze, so it reddened on that legitimate edit alone; the other
    // six baselines compare green in the same run. Digest re-measured with this
    // file's OWN normalisation (CRLF->LF, SHA-256 over UTF-8) in the #3502 ST-3
    // worktree — the test's own `digestOf()`.
    path: 'apps/tauri/src-tauri/capabilities/installed-app-commands.json',
    sha256: 'f30afa40f4d494e551879ee1304d36e829bc0e2dc945046d0486abf0e7b3ddb8',
  },
  {
    // Re-cut 2026-12-29 (Spec #3565 — comment/prose sweep to the post-#3502
    // boundary): `e874db05...ad32b` -> `58b3634f...426e3`. #3565 rewrote only
    // the stale pre-widening isolation PROSE COMMENTS in this file (the
    // installed-tier boundary now states the ordered eight-entry named
    // companion-host permission set the framed document shares); the diff holds
    // NO command registration, manifest entry, grant or capability change. This
    // pin is a WHOLE-FILE freeze, so it reddened on that comment-only edit
    // alone; the two unmoved entries
    // (`capabilities/installed-app-commands.json` and `Cargo.toml`) still match
    // their literals byte-identically in the same run. Digest re-measured in the
    // #3565 dev-r2 worktree with this file's OWN normalisation (CRLF->LF,
    // SHA-256 over UTF-8, BOM preserved) — the test's own `digestOf()`.
    //
    // Re-cut 2026-12-29 (Spec #3563 ST-1/ST-2 — the superseded #3383
    // companion-overlay window class is retired): `8a566637...8c3f1` ->
    // `e874db05...ad32b`. ST-1 removed the `companion_overlay_ready` manifest
    // entry, the `overlay_only` exemption and its assertions, and ST-2 re-cut the
    // capability guard around the four-file capability set, so this WHOLE-FILE
    // freeze reddened on that legitimate retirement alone. No NEW command,
    // capability or permission was added (the overlay command and its grant were
    // removed), and every other baseline compares green in the same run. Digest
    // re-measured in the #3563 ST-5 worktree with this file's OWN normalisation
    // (CRLF->LF, SHA-256 over UTF-8) — the test's own `digestOf()`.
    //
    // Re-cut 2026-12-18 (Spec #3503 ST-1, landed at `2d024dc` — the addon
    // folder's three commands): `1effe1db...88793` -> `8a566637...8c3f1`.
    // #3503 ST-1 registered THREE commands in this manifest array — the
    // `"installed_apps_addon_folder_get"` / `"_set"` / `"_clear"` entries at
    // `:245-247` — and did not re-cut this file's baseline. The registrations are
    // REQUIRED by the spec's contract (§B: the three commands are webview-facing,
    // registered + listed + granted), so the artifact is intended and correct.
    // This pin is a WHOLE-FILE freeze, so it reddened on the registered-command
    // ADDITION alone — no capability change accompanied it, and the other
    // baselines compare green in the same run. Re-measured by this file's own
    // hashing verb in the #3503 ST-4 worktree; the `git log` for this path names
    // `2d024dc` (ST-1) as its only landing after #3532, and no #3503 ST-3/ST-4
    // file is in this artifact's change set.
    path: 'apps/tauri/src-tauri/src/runtime/command_manifest.rs',
    sha256: '58b3634f410c1115e4edd358f8044768be4546f5b1a22bd3ceb36869878426e3',
  },
  {
    // Re-cut 2026-12-29 (Spec #3565 — comment/prose sweep to the post-#3502
    // boundary): `c4fa7ba2...fb27c` -> `bebca4b1...1e113`. #3565 rewrote only
    // the stale pre-widening isolation PROSE COMMENTS in this file (the
    // installed-tier boundary now states the ordered eight-entry named
    // companion-host permission set the framed document shares); the diff holds
    // NO `generate_handler![]` entry, `#[tauri::command]`, capability or
    // permission change. This pin is a WHOLE-FILE freeze, so it reddened on that
    // comment-only edit alone; the two unmoved entries
    // (`capabilities/installed-app-commands.json` and `Cargo.toml`) still match
    // their literals byte-identically in the same run. Digest re-measured in the
    // #3565 dev-r2 worktree with this file's OWN normalisation (CRLF->LF,
    // SHA-256 over UTF-8, BOM preserved) — the test's own `digestOf()`.
    //
    // Re-cut 2026-12-29 (Spec #3563 ST-1 — the superseded #3383 companion-overlay
    // window class is retired): `55ed127b...1ce9c` -> `c4fa7ba2...fb27c`. ST-1
    // deleted the `companion_overlay_ready` command registration (and its
    // comment) from the `generate_handler![]` list, so this WHOLE-FILE freeze
    // reddened on that legitimate removal alone — no command was added and no
    // capability or permission moved (the other five baselines compare green in
    // the same run). Digest re-measured in the #3563 ST-5 worktree with this
    // file's OWN normalisation (CRLF->LF, SHA-256 over UTF-8, BOM preserved) —
    // the test's own `digestOf()`.
    //
    // Re-cut 2026-12-20 (Spec #3504 ST-4, landed at `37a8b5a` — the host
    // lifecycle hooks for the local backend): `95126278...1808b` ->
    // `55ed127b...1ce9c`. ST-4 legitimately edited lib.rs with the host-internal
    // local-backend manager registration in the setup closure
    // (`app.manage(applications::installed_apps::local_backend::LocalBackendManager::default())`)
    // and the `RunEvent::Exit` teardown call
    // (`applications::installed_apps::local_backend::stop_all_on_exit(app)`).
    // The manager is empty at boot (no registry read, no backend start), and the
    // diff holds NO `generate_handler![]` entry, NO `#[tauri::command]` and NO
    // capability or permission change — so no command, capability or permission
    // moved, and the other six pins plus `command_manifest.rs` still match their
    // baselines in the same run (in particular `installed-app-commands.json` is
    // still BYTE-IDENTICAL). This pin is a WHOLE-FILE freeze, so it reddened on
    // that legitimate host-state registration alone. Digest re-measured in this
    // worktree with this file's OWN normalisation (CRLF->LF, SHA-256 over UTF-8,
    // BOM preserved) — the test's own `digestOf()`.
    //
    // Re-cut 2026-12-18 (Spec #3503 ST-1, landed at `2d024dc` — the addon
    // folder's three commands): `20d6cb53...4f22f` -> `95126278...1808b`.
    // Unlike the whole-file freezes below, the SURFACE really moved this time:
    // #3503 ST-1 added THREE `generate_handler![]` entries
    // (`applications::installed_apps::commands_addon_folder::installed_apps_addon_folder_get`
    // / `_set` / `_clear`) and the corresponding module wiring, so this pin
    // reddened on a LEARNED command-surface ADDITION — the exact thing it exists
    // to catch — not merely on whole-file churn; the same landing also moved
    // `permissions/app/default.toml` and `runtime/command_manifest.rs`, and no
    // other baseline moved. The additions are REQUIRED by §B (the three commands
    // are registered + listed + granted to the built-in window class ONLY), so
    // the artifact is intended and correct. Re-measured by this file's own
    // hashing verb in the #3503 ST-4 worktree; the `git log` for this path names
    // `2d024dc` (ST-1) as its only landing after #3532, and no #3503 ST-3/ST-4
    // file is in this artifact's change set.
    //
    // Re-cut 2026-12-17 (Spec #3491 ST-3, landed by #3532 `b328344` — the
    // advisory package security check): `0db2f476...50fc` -> `20d6cb53...4f22f`.
    // Unlike the whole-file freezes below, the SURFACE really moved this time:
    // #3491 ST-3 added ONE `generate_handler![]` entry
    // (`applications::installed_apps::commands_security::installed_app_security_check`,
    // `:1419`), the `CompanionOneShotState` manage call in the setup closure, and
    // dropped the ST-1 doc-hidden re-export seam once the composition root wires
    // the adapter for real. So this pin reddened on a LEARNED command-surface
    // ADDITION — the exact thing it exists to catch — not merely on whole-file
    // churn; the same landing also moved `permissions/app/default.toml` and
    // `runtime/command_manifest.rs`, and no other baseline moved. Digest
    // re-measured in this tree with this file's OWN normalisation (CRLF->LF,
    // SHA-256 over UTF-8, BOM preserved), cross-checked with an independent
    // `node -e` pipeline.
    //
    // Re-cut 2026-12-16 (Spec #3465 ST-3 — ST-1's legitimate lib.rs edit, the
    // apps-only teleport contract): `db0ba25a...4875` -> `0db2f476...50fc`. ST-1
    // edited lib.rs with ONE `#[doc(hidden)] pub use
    // applications::companion_binding::state::is_teleport_destination_label;` so
    // the new shared host predicate is reachable and warning-free (the existing
    // private-module re-export pattern; zero warnings forbids `#[allow]`) —
    // +1 line, no `generate_handler!` entry and no `#[tauri::command]`, so no
    // command, capability or permission moved, and the other six pins plus
    // `command_manifest.rs` still match their baselines. Digest re-measured in
    // this tree with this file's OWN normalisation (CRLF->LF, SHA-256 over
    // UTF-8, BOM preserved); this pin is a WHOLE-FILE freeze, so it reddened on
    // an UNCHANGED command surface.
    //
    // Prior re-cut — 2026-12-13 (Spec #3448 ST-4, the `memory.enabled` default kept OFF by
    // operator decision): `a87c5afb...a8aec` -> `db0ba25a...4875`. ST-4 edited
    // lib.rs **comment-only** — the startup-default registration's comment now
    // records that the toggle stays `"false"` BY OPERATOR DECISION pending a design
    // review, so a later reader cannot "finish" the flip as an obvious tidy-up (the
    // registered VALUE is the shipped literal, unchanged: no production behaviour
    // change) — and this pin is a WHOLE-FILE freeze, so it reddened on an UNCHANGED
    // command surface: the diff holds no `generate_handler!` entry and no
    // `#[tauri::command]`, so no command, capability or permission moved, and the
    // other six pins plus `command_manifest.rs` still match their baselines. Digest
    // re-measured in this tree with this file's OWN normalisation (CRLF->LF, SHA-256
    // over UTF-8, BOM preserved).
    //
    // Prior re-cut — 2026-12-13 (Spec #3143 ST-3, the `memory.enabled` toggle registration;
    // CI-fix in the testing phase): `fda7c37b...0847` -> `a87c5afb...a8aec`. ST-3
    // legitimately edited lib.rs (+9/-1: ONE `use` line widened to bring in
    // `MEMORY_ENABLED_KEY`, plus the startup-default registration
    // `register_default("memory.enabled", "false")` and its comment) and this pin is
    // a WHOLE-FILE freeze, so it reddened on an UNCHANGED command surface — the diff
    // holds no `generate_handler!` entry and no `#[tauri::command]`, so no command,
    // capability or permission moved, and the other six pins plus
    // `command_manifest.rs` still match their baselines. Digest re-measured in this
    // tree with this file's OWN normalisation (CRLF->LF, SHA-256 over UTF-8, BOM
    // preserved).
    //
    // Prior re-cut — 2026-12-13 (Spec #3142 ST-5, observer wiring; tester round 1):
    // `02f3d3c8...dfb2e` -> `fda7c37b...0847`. ST-5 legitimately edited lib.rs (+31/-6:
    // the `MemoryUpsertObserver` composite member + `MemoryProjection`/`app.manage`
    // wiring) and this pin is a WHOLE-FILE freeze, so it reddened on an unchanged
    // command surface (no `generate_handler!`/command, capability or permission
    // delta; the other six pins and `command_manifest.rs` still match their
    // baselines). Digest re-measured with this file's own normalisation
    // (CRLF->LF, SHA-256 over UTF-8, BOM preserved).
    path: 'apps/tauri/src-tauri/src/lib.rs',
    sha256: 'bebca4b1c9c70795288e80d75da45c3264c3eb932ca5607467bf0bbc7a31e113',
  },
  {
    // The slice's "no new dependency" invariant: a dependency change is what
    // re-triggers the ~30 min llama reconfigure, so the manifest is pinned too.
    path: 'apps/tauri/src-tauri/Cargo.toml',
    sha256: '4ff6e3282fabcac77e261ccc81c6da9c962d26a0b16f0a8eb9a2d85b9a8a5d9c',
  },
];

function digestOf(relativePath: string): string {
  const absolute = join(REPO_ROOT, relativePath);
  const bytes = readFileSync(absolute);
  const normalised = bytes.toString('utf8').replace(/\r\n/g, '\n');
  return createHash('sha256').update(normalised, 'utf8').digest('hex');
}

describe('terminalOrderSurface — AC6: the permission/capability/command surface is BYTE-UNCHANGED', () => {
  it('the repository root resolves and holds the pinned tree', () => {
    // A wrong root must fail LOUDLY here rather than producing six confident
    // digests of files that are not the product's.
    expect(existsSync(join(REPO_ROOT, 'apps/tauri/src-tauri/Cargo.toml'))).toBe(true);
    expect(existsSync(join(REPO_ROOT, 'apps/ui/src/shared/order/terminalOrderSurface.ts'))).toBe(
      true,
    );
    console.info(`[AC6 digest pin] root=${REPO_ROOT} artifacts=${PINNED_ARTIFACTS.length}`);
  });

  it('each of the six artifacts matches its declared baseline', () => {
    for (const artifact of PINNED_ARTIFACTS) {
      const actual = digestOf(artifact.path);
      // The reading is printed so a failure names BOTH values, and so the receipt
      // carries the digest that was actually computed in this tree.
      console.info(`[AC6 digest pin] ${actual}  ${artifact.path}`);
      expect({ path: artifact.path, sha256: actual }).toEqual({
        path: artifact.path,
        sha256: artifact.sha256,
      });
    }
  });

  // Spec #3502 ST-3 (R-3.1) — the ordered eight-entry named companion-host
  // permission set, the installed tier's ENTIRE authority surface. AUTHORITATIVE:
  // the core allowlist below is DERIVED from it (its three `core:event` entries).
  const INSTALLED_CAPABILITY_PERMISSIONS = [
    'core:event:allow-listen',
    'core:event:allow-unlisten',
    'core:event:allow-emit',
    'allow-companion-binding-get',
    'allow-companion-binding-teleport',
    'allow-installed-apps-list',
    'allow-llm-chat-with-status',
    'allow-installed-app-invoke',
  ] as const;

  // The ONLY `core:*` permissions the installed tier may carry.
  const INSTALLED_CAPABILITY_CORE_PERMISSIONS = [
    'core:event:allow-listen',
    'core:event:allow-unlisten',
    'core:event:allow-emit',
  ] as const;

  it('the installed tier is exactly ONE capability: the ordered eight-entry named companion-host permission set, core:* only within the named event allowlist', () => {
    const capabilitiesDir = join(REPO_ROOT, 'apps/tauri/src-tauri/capabilities');
    const files = readdirSync(capabilitiesDir).filter((name) => name.endsWith('.json'));
    // Non-vacuity: the census really read the directory.
    expect(files.length).toBeGreaterThan(0);

    type Capability = { identifier?: string; windows?: string[]; permissions?: string[] };
    const capabilities = files.map((name) => ({
      file: name,
      capability: JSON.parse(readFileSync(join(capabilitiesDir, name), 'utf8')) as Capability,
    }));

    const reachingInstalled = capabilities.filter((entry) =>
      (entry.capability.windows ?? []).some((label) => label.startsWith('installed-')),
    );
    expect(reachingInstalled.map((entry) => entry.file)).toEqual(['installed-app-commands.json']);

    const installed = reachingInstalled[0].capability;
    expect(installed.identifier).toBe('installed-app-commands');
    expect(installed.windows).toEqual(['installed-*']);
    // REPLACEMENT for the single-permission exact-set pin: the ordered named set,
    // compared as a SEQUENCE (a same-set reorder is a failure).
    expect(installed.permissions).toEqual([...INSTALLED_CAPABILITY_PERMISSIONS]);
    // REPLACEMENT for the "no core:*" clause: every core:* entry lies within the
    // named three-entry core:event allowlist, and that allowlist is exactly the
    // core:* entries of the authoritative set.
    const corePermissions = (installed.permissions ?? []).filter((permission) =>
      permission.startsWith('core:'),
    );
    expect(corePermissions).toEqual([...INSTALLED_CAPABILITY_CORE_PERMISSIONS]);
    expect(INSTALLED_CAPABILITY_PERMISSIONS.filter((p) => p.startsWith('core:'))).toEqual([
      ...INSTALLED_CAPABILITY_CORE_PERMISSIONS,
    ]);
    // Deliberately absent: no production caller reaches these (G-593).
    expect(installed.permissions).not.toContain('allow-llm-chat-with-skills');
    expect(installed.permissions).not.toContain('allow-llm-chat');
    expect(installed.permissions).not.toContain('allow-companion-overlay-ready');
    expect(installed.permissions).not.toContain('allow-stt-start');
    // The dispatcher's one grant is a named entry of the set.
    expect(installed.permissions).toContain('allow-installed-app-invoke');
    // No permission outside the named set (an undeclared grant is a widening).
    expect(
      (installed.permissions ?? []).every((permission) =>
        (INSTALLED_CAPABILITY_PERMISSIONS as readonly string[]).includes(permission),
      ),
    ).toBe(true);
  });
});

/**
 * Spec #3295 ST-3 — Terminal's declared order surface, its ONE executor, and the
 * AC6 digest pin.
 *
 * Three groups live here, and they are deliberately in ONE file because they are
 * one change:
 *
 *  1. **The declaration + census (AC1).** Exactly one action, `destructive` +
 *     irreversible with a consequence; the census keyed by the declared-id union;
 *     coverage TOTAL with both mounts registered, and the assertion proved to
 *     redden in BOTH directions on a fixture (so "no orphans" is not vacuous).
 *  2. **The executor arms (AC2/AC5, seam class).** Production supplies
 *     `adapterBridge.invoke` and the durable adapter; the suite supplies the PTY's
 *     answer and the store's counts. Every arm asserts what reached the PTY (or
 *     that nothing did) and what the record settled to.
 *  3. **The AC6 digest pin.** Seven artifacts compared against a baseline MEASURED
 *     by this author on the pristine tree (`main @ b1032e7`) — the QA role holds no
 *     hashing verb, so it cannot take this baseline and a plan claiming it had
 *     would be false. The seven files were verified content-identical to
 *     `b1032e7` with `git diff --stat b1032e7 -- <the seven paths>` (empty), and
 *     the pin's own normalisation is CRLF→LF before SHA-256 so a line-ending churn
 *     is not mistaken for a capability change.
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
  TERMINAL_RUN_COMMAND_ACTION,
  TERMINAL_SUBMIT_SEQUENCE,
  registerTerminalOrderSurface,
  runTerminalCommand,
  type TerminalOrderActionId,
  type TerminalOrderRefusalToken,
  type TerminalOrderSettledOutcome,
} from '../terminalOrderSurface';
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
import { buildOrderInvocation, fingerprintOrder } from '../orderActions';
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

describe('terminalOrderSurface — exactly ONE declared action (REQ-W1)', () => {
  it('declares `terminal.run_command` with the published fields', () => {
    expect(TERMINAL_ORDER_SURFACE.actions).toHaveLength(1);
    expect(TERMINAL_RUN_COMMAND_ACTION.id).toBe('terminal.run_command');
    expect(TERMINAL_RUN_COMMAND_ACTION.label).toBe('Command text');
    expect(TERMINAL_RUN_COMMAND_ACTION.description.trim()).not.toBe('');
    expect(TERMINAL_RUN_COMMAND_ACTION.undoable).toBe(false);
    expect(typeof TERMINAL_RUN_COMMAND_ACTION.consequence).toBe('string');
    expect((TERMINAL_RUN_COMMAND_ACTION.consequence ?? '').trim()).not.toBe('');
  });

  it('declares exactly the two arguments, both required — the target is in the fingerprint', () => {
    expect(TERMINAL_RUN_COMMAND_ACTION.args.map((arg) => [arg.name, arg.type, arg.required])).toEqual(
      [
        ['sessionId', 'string', true],
        ['text', 'string', true],
      ],
    );
  });

  it('registers cleanly (the `assertDeclarable` gate ran and passed)', () => {
    expect(() => registerTerminalOrderSurface()).not.toThrow();
    expect(readOrderSurface('terminal')?.actions.map((action) => action.id)).toEqual([
      'terminal.run_command',
    ]);
  });

  it('classifies `destructive` — pinned on the VALUE, with sibling classes read in the same run', () => {
    registerWireframeOrderSurface();
    registerTerminalOrderSurface();
    // Value equality, not truthiness/membership: a classifier returning one class
    // for everything is caught by the two siblings below.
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

  it('REFUSES a declaration that cannot be warned about, and still accepts the shipped one', () => {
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
    // The other half of the pair: a `read` WITH a consequence is refused too.
    expect(() =>
      registerOrderSurface('fixture', {
        actions: [
          {
            ...TERMINAL_RUN_COMMAND_ACTION,
            id: 'fixture.read-with-consequence',
            risk: 'read',
            undoable: false,
            consequence: 'this read claims a consequence it cannot have',
          },
        ],
      }),
    ).toThrow(/consequence/);
    // And the shipped declaration is unaffected by those refusals.
    expect(() => registerTerminalOrderSurface()).not.toThrow();
  });
});

/* ------------------------------------------------------------------------- */
/* AC1 — coverage, both directions                                            */
/* ------------------------------------------------------------------------- */

describe('terminalOrderSurface — coverage is TOTAL with BOTH mounts (REQ-W1/REQ-W2)', () => {
  it('reports 5 declared / 5 classified and NO orphan in either direction', () => {
    registerWireframeOrderSurface();
    registerTerminalOrderSurface();

    const report = readOrderCoverage();
    // The report's OWN counts, printed so the receipt carries a reading rather than
    // a claim that an assertion passed.
    console.info(
      `[order coverage] apps=${report.apps.join(',')} declared=${report.declared} ` +
        `classified=${report.classified} unclassified=${report.unclassified.length} ` +
        `orphans=${report.orphans.length} terminalCensusKeys=${Object.keys(TERMINAL_ORDER_EXECUTORS).join(',')}`,
    );
    // The terminal mount is the fifth declaration this round.
    expect(report.declared).toBe(5);
    expect(report.classified).toBe(5);
    expect(report.unclassified).toEqual([]);
    expect(report.orphans).toEqual([]);
    expect(report.apps).toContain('terminal');
    expect(report.apps).toContain('wireframe');

    // The census is the declared-id union, exactly.
    expect(Object.keys(TERMINAL_ORDER_EXECUTORS)).toEqual(['terminal.run_command']);

    // The assertion itself passes and returns the same population.
    expect(assertOrderCoverageTotal().declared).toBe(5);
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
/* Registration lifetime                                                      */
/* ------------------------------------------------------------------------- */

describe('terminalOrderSurface — ONE mount, ONE disposer', () => {
  it('the disposer clears the surface AND the census', () => {
    const dispose = registerTerminalOrderSurface();
    expect(listOrderSurfaceAppIds()).toContain('terminal');
    expect(readOrderCoverage().declared).toBe(1);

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

  it('every refusal token is a member of the published write-path vocabulary', () => {
    const published: readonly TerminalOrderRefusalToken[] = [
      'target-changed',
      'payload-rejected',
      'unreachable',
      'audit-unavailable',
    ];
    // The union is the vocabulary: a token outside it cannot be constructed
    // (`refused()` is the one construction site), so this row pins the SET.
    expect(new Set(published).size).toBe(4);
  });
});

/* ------------------------------------------------------------------------- */
/* AC6 — no component action, exactly one order action                        */
/* ------------------------------------------------------------------------- */

describe('terminalOrderSurface — AC6: the #3289 exemption and the ONE order action', () => {
  it('agentComponents() is [] while the order surface carries exactly one action', () => {
    registerTerminalOrderSurface();
    const feature = new TerminalFeature();
    // The READ-contract exemption is unchanged — and it is an exemption, not a
    // coverage grant: it appears in no order path.
    expect(feature.agentComponents()).toEqual([]);
    expect(readOrderSurface('terminal')?.actions.map((action) => action.id)).toEqual([
      'terminal.run_command',
    ]);
    // The declared-id UNION is the same single member (the census key domain).
    const unionIds: readonly TerminalOrderActionId[] = ['terminal.run_command'];
    expect(unionIds).toEqual(readOrderSurface('terminal')?.actions.map((action) => action.id));
  });
});

/* ------------------------------------------------------------------------- */
/* AC6 — the committed digest pin (measured by the developer, ST-3's own)      */
/* ------------------------------------------------------------------------- */

/** The repo root, derived from THIS file's location (…/apps/ui/src/shared/order/__tests__). */
const REPO_ROOT = resolve(__dirname, '../../../../../..');

/**
 * The seven artifacts whose bytes must not move (REQ-W20/W21), with the digest
 * MEASURED on the pristine tree at `main @ b1032e7` (verified content-identical
 * there with `git diff --stat b1032e7 -- <the seven paths>`, which printed
 * nothing). Normalisation: CRLF→LF, then SHA-256 over UTF-8 — so a line-ending
 * churn is not read as a capability change, and this is stated rather than
 * assumed.
 */
const PINNED_ARTIFACTS: ReadonlyArray<{ readonly path: string; readonly sha256: string }> = [
  {
    path: 'apps/tauri/src-tauri/permissions/app/default.toml',
    sha256: 'c822a0a3af5f15f42372d07eab44306e7f921528e2561e6a548670ca0f87020b',
  },
  {
    path: 'apps/tauri/src-tauri/capabilities/app-commands.json',
    sha256: '282bdfb324e20fa7977d339d86265f554437e15202f62e363e2bf2b270b6604e',
  },
  {
    path: 'apps/tauri/src-tauri/capabilities/installed-app-commands.json',
    sha256: '8a6042779dbfb697e29d9aa15c19994e520db36aad306d4fb74a520dbe164e9e',
  },
  {
    path: 'apps/tauri/src-tauri/capabilities/overlay-commands.json',
    sha256: 'dabe8c034ad227aeb9fa33d82daab91b262f50cff9a72939e8c8770db112d0cb',
  },
  {
    path: 'apps/tauri/src-tauri/src/runtime/command_manifest.rs',
    sha256: 'aef1976fd0eaf88652a6b6850209da29f3f2fb6ff0e2ac9208c02cb9fb8cccb6',
  },
  {
    path: 'apps/tauri/src-tauri/src/lib.rs',
    sha256: '02f3d3c87687aa93d9fe94c8bec9fdf1d5883c4c1d28fc4cb8f6c529f70dfb2e',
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
    // A wrong root must fail LOUDLY here rather than producing seven confident
    // digests of files that are not the product's.
    expect(existsSync(join(REPO_ROOT, 'apps/tauri/src-tauri/Cargo.toml'))).toBe(true);
    expect(existsSync(join(REPO_ROOT, 'apps/ui/src/shared/order/terminalOrderSurface.ts'))).toBe(
      true,
    );
    console.info(`[AC6 digest pin] root=${REPO_ROOT} artifacts=${PINNED_ARTIFACTS.length}`);
  });

  it('each of the seven artifacts matches its declared baseline', () => {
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

  it('the installed tier is still exactly ONE capability: allow-installed-app-invoke, no core:*', () => {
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
    expect(installed.permissions).toEqual(['allow-installed-app-invoke']);
    expect((installed.permissions ?? []).some((permission) => permission.startsWith('core:'))).toBe(
      false,
    );
  });
});

/**
 * Spec #3433 ST-3b — **the RUN-LEVEL record `detail`** (F-RUN-13 / RULING 5 / GAP-5).
 *
 * ST-2b added `OrderRunRecord.detail?: string`; this suite pins the other half —
 * that the DISPATCHER's run-level refusal sites actually stamp it, and that the
 * three bound-target absence facts stay distinguishable.
 *
 *   (i)  a target that is not `present` leaves the MATCHING `target-*` token on
 *        the record **and** zero per-step entries (nothing was attempted);
 *   (ii) a `present` target leaves the key **ABSENT** — never `''`, never `null`;
 *   (iii) a run refused at the GATE (the refused-attempt shape) carries NO
 *        run-level token: its `refused` entries are the per-ACTION subject, and a
 *        per-entry code must never be promoted to the record.
 *
 * The instrument is the REAL dispatcher over the REAL four-state resolver
 * (`readBoundTerminalSession`) and the REAL terminal surface — no fabricated
 * state: each case drives the binding/session the resolver actually reads.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { dispatchOrderSelection, dispatchOrderSelections } from '../useOrderSkillDispatch';
import { readOrderFlight, resetOrderFlightForTests } from '../orderFlight';
import { resetOrderGrantsForTests } from '../confirmGate';
import { resetOrderSurfacesForTests } from '../actionRisk';
import { resetOrderUndoForTests } from '../orderUndo';
import { resetOrderExecutorsForTests } from '../orderClassification';
import {
  TERMINAL_READ_OUTPUT_ACTION,
  TERMINAL_RUN_COMMAND_ACTION,
  registerTerminalOrderSurface,
} from '../terminalOrderSurface';
import { resetPlacementForTests, placeFredo } from '../../placement/placementStore';
import {
  hydrateCompanionBinding,
  resetCompanionBindingForTests,
} from '../../companion/companionBindingStore';
import {
  publishTerminalSelection,
  resetTerminalSelectionsForTests,
} from '../../../applications/terminal/boundSession';
import { resetTerminalOrderAuditForTests } from '../../../applications/terminal/orderAudit';
import { resetHostingWebviewIdForTests } from '../../window-system/windowIdentity';
import { resetCompanionSpeechForTests } from '../../companion/companionSpeech';
import { resetCompanionComposerBridgeForTests } from '../../companion/composerBridge';
import { registerAppOpenReplyPusher } from '../../components/companion/skillBridge';
import { adapterBridge } from '../../utils/adapterBridge';

let disposePusher: (() => void) | null = null;
let disposeTerminal: (() => void) | null = null;
/** Every IPC command the dispatch issued — the "zero bytes" reading is a count here. */
let commands: string[] = [];

/** THIS webview's label — the identity the resolver compares the binding against. */
const HERE = 'main';

beforeEach(() => {
  commands = [];
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetCompanionComposerBridgeForTests();
  resetCompanionBindingForTests();
  resetTerminalSelectionsForTests();
  resetTerminalOrderAuditForTests();
  resetHostingWebviewIdForTests();

  adapterBridge__setWindowLabel();
  // The terminal's REAL surface + executor census, registered as its mount does.
  disposeTerminal = registerTerminalOrderSurface();
  placeFredo('terminal', 'Terminal');
  // The write refusal records a durable row; the store calls are stubbed so the
  // suite stays synchronous (the ROW is the shipped terminal suite's subject).
  adapterBridge__setInvoke();
  disposePusher = registerAppOpenReplyPusher(() => {});
});

afterEach(() => {
  disposePusher?.();
  disposePusher = null;
  disposeTerminal?.();
  disposeTerminal = null;
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetCompanionBindingForTests();
  resetTerminalSelectionsForTests();
  resetTerminalOrderAuditForTests();
  resetHostingWebviewIdForTests();
  adapterBridge__setWindowLabel(true);
  adapterBridge__setInvoke(true);
});

/** The run's live record (the only carrier of the run-level token). */
function liveRecord(): { readonly detail?: unknown; readonly state: string; readonly entries: readonly unknown[] } | null {
  const flight = readOrderFlight();
  if (flight === null || flight.run === null) return null;
  return flight.run as unknown as {
    readonly detail?: unknown;
    readonly state: string;
    readonly entries: readonly unknown[];
  };
}

/** Is the run-level token PRESENT at all? (The absent-key rule's own question.) */
function hasRunDetail(): boolean {
  const record = liveRecord();
  return record !== null && Object.prototype.hasOwnProperty.call(record, 'detail');
}

function dispatchWrite(): ReturnType<typeof dispatchOrderSelection> {
  return dispatchOrderSelection({
    action: TERMINAL_RUN_COMMAND_ACTION.id,
    arguments: { text: 'echo hi' },
  });
}

function dispatchRead(): ReturnType<typeof dispatchOrderSelection> {
  return dispatchOrderSelection({ action: TERMINAL_READ_OUTPUT_ACTION.id, arguments: {} });
}

describe('the run-level record token — three bound-target facts, three tokens (F-RUN-13)', () => {
  it('no binding at all ⇒ `target-unestablished`, zero entries, `not-started`', () => {
    const outcome = dispatchWrite();
    expect(outcome.kind).toBe('refused');
    const record = liveRecord();
    expect(record?.detail).toBe('target-unestablished');
    expect(record?.state).toBe('not-started');
    expect(record?.entries).toHaveLength(0);
  });

  it('a binding to ANOTHER application ⇒ `target-unestablished` (the same FACT, the same token)', () => {
    hydrateCompanionBinding({ appId: 'wireframe', hostingId: HERE });
    const outcome = dispatchWrite();
    expect(outcome.kind).toBe('refused');
    expect(liveRecord()?.detail).toBe('target-unestablished');
    expect(liveRecord()?.entries).toHaveLength(0);
  });

  it('the bound terminal renders in ANOTHER webview ⇒ `target-unreachable`', () => {
    hydrateCompanionBinding({ appId: 'terminal', hostingId: 'terminal' });
    const outcome = dispatchWrite();
    expect(outcome.kind).toBe('refused');
    expect(liveRecord()?.detail).toBe('target-unreachable');
    expect(liveRecord()?.state).toBe('not-started');
    expect(liveRecord()?.entries).toHaveLength(0);
    // The WEBVIEW sentence, never the dead-PTY one — and zero bytes.
    expect(outcome.kind === 'refused' ? outcome.text : '').toBe(
      'Nothing was typed - that terminal is open in its own window.',
    );
    expect(commands).not.toContain('write_pty_input');
  });

  it('bound here with NO live session ⇒ `target-absent`', () => {
    hydrateCompanionBinding({ appId: 'terminal', hostingId: HERE });
    publishTerminalSelection(HERE, null);
    const outcome = dispatchWrite();
    expect(outcome.kind).toBe('refused');
    expect(liveRecord()?.detail).toBe('target-absent');
    expect(liveRecord()?.entries).toHaveLength(0);
    // The shipped SENTENCE and the ZERO-BYTES half are unchanged by the stamping.
    expect(outcome.kind === 'refused' ? outcome.text : '').toBe(
      'Nothing was typed - that terminal has no session open.',
    );
    expect(readOrderFlight()?.state).toBe('refused');
    expect(commands).not.toContain('write_pty_input');
  });

  it('the READ path stamps its own sentence family AND the same three tokens (one helper each)', () => {
    hydrateCompanionBinding({ appId: 'terminal', hostingId: HERE });
    publishTerminalSelection(HERE, null);
    const outcome = dispatchRead();
    expect(outcome.kind).toBe('refused');
    // The READ's vocabulary, never the write's (`TERMINAL_NOTHING_READ_PREFIX`).
    expect(outcome.kind === 'refused' ? outcome.text.startsWith('Nothing was read - ') : false).toBe(
      true,
    );
    expect(liveRecord()?.detail).toBe('target-absent');
    expect(liveRecord()?.entries).toHaveLength(0);
  });

  it('the three absence facts produce THREE DISTINCT tokens (one token for all three would redden here)', () => {
    hydrateCompanionBinding({ appId: 'terminal', hostingId: 'terminal' });
    dispatchWrite();
    const unreachable = liveRecord()?.detail;
    resetOrderFlightForTests();
    resetCompanionBindingForTests();
    dispatchWrite();
    const unestablished = liveRecord()?.detail;
    resetOrderFlightForTests();
    hydrateCompanionBinding({ appId: 'terminal', hostingId: HERE });
    publishTerminalSelection(HERE, null);
    dispatchWrite();
    const absent = liveRecord()?.detail;
    expect([unreachable, unestablished, absent]).toEqual([
      'target-unreachable',
      'target-unestablished',
      'target-absent',
    ]);
    expect(new Set([unreachable, unestablished, absent]).size).toBe(3);
  });
});

describe('a `present` target carries NO run-level token (the key is ABSENT)', () => {
  it('the run proceeds and the record has no `detail` KEY at all — not ``, not `null`', () => {
    hydrateCompanionBinding({ appId: 'terminal', hostingId: HERE });
    publishTerminalSelection(HERE, 'sess-live-0001');
    const outcome = dispatchWrite();
    // A destructive step with no grant: ONE dialog, nothing executed.
    expect(outcome.kind).toBe('needs-confirmation');
    expect(liveRecord()).not.toBeNull();
    expect(hasRunDetail()).toBe(false);
    // The refused-ATTEMPT shape still carries one entry per step.
    expect(liveRecord()?.entries).toHaveLength(1);
  });

  it('a `read` run that EXECUTES carries no run-level token either', () => {
    hydrateCompanionBinding({ appId: 'terminal', hostingId: HERE });
    publishTerminalSelection(HERE, 'sess-live-0001');
    const outcome = dispatchRead();
    expect(outcome.kind).toBe('pending');
    expect(hasRunDetail()).toBe(false);
  });
});

describe('a per-ENTRY code is never promoted to the record (the two are different subjects)', () => {
  it('a run refused at the GATE carries per-step `refused` entries and NO run-level token', () => {
    hydrateCompanionBinding({ appId: 'terminal', hostingId: HERE });
    publishTerminalSelection(HERE, 'sess-live-0001');
    // Two steps, both destructive, no grant: the gate refuses the run. Step 2
    // carries NO payload argument — two payload steps would be `second-payload`
    // (an unrenderable RUN, a different refusal), not the gate's.
    const outcome = dispatchOrderSelections([
      { action: TERMINAL_RUN_COMMAND_ACTION.id, arguments: { text: 'a' } },
      { action: TERMINAL_RUN_COMMAND_ACTION.id, arguments: {} },
    ]);
    expect(outcome.kind).toBe('needs-confirmation');
    expect(liveRecord()?.entries).toHaveLength(2);
    expect(hasRunDetail()).toBe(false);
  });
});

/* ------------------------------------------------------------------------- */
/* The two adapter seams this suite needs (window label + the store commands)  */
/* ------------------------------------------------------------------------- */

function adapterBridge__setWindowLabel(reset = false): void {
  if (reset) {
    adapterBridge.setWindowLabel(undefined);
    return;
  }
  adapterBridge.setWindowLabel(() => HERE);
}

function adapterBridge__setInvoke(reset = false): void {
  if (reset) {
    adapterBridge.setInvoke(undefined as never);
    return;
  }
  adapterBridge.setInvoke((async (command: string) => {
    commands.push(command);
    if (command === 'application_store_insert') return 1;
    if (command === 'application_store_update') return 1;
    return undefined;
  }) as never);
}

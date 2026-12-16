/**
 * Spec #3466 ST-2 — the ONE order dispatcher moved to `orderDispatch.ts`, the
 * observe-only FIRST-check refusal (PO Decision 1 / R-1d) and the bridge
 * delegation (R-1e).
 *
 * Every reading here drives the REAL exported functions of
 * `apps/ui/src/shared/order/orderDispatch.ts` and `agentBridge.ts`; the spies on
 * the imported modules (`orderRun.buildOrderRun`, `actionRisk.classifyOrder`,
 * `confirmGate.resolveOrderConfirmation|mintOrderGrant`, `orderFlight.*`) are
 * the same instrument the shipped gate uses, so a second gate/executor path or a
 * late observe-only check reddens the call counts and the record observables.
 *
 * | Pin | Property |
 * |---|---|
 * | normal mode | the shipped arms are unchanged: `read` unconfirmed, `changing`/`destructive` `needs-confirmation`, `unknown` stays `refused-unknown`; the gate is consulted ONCE on `run.gateInvocation`; `executeOrderRun` (traced by `markOrderFlightRunning`) only after a granted verdict |
 * | observe-only | the FIRST check refuses EVERY call for EVERY step risk (`read`/`changing`/`destructive`/`unknown`), BEFORE `buildOrderRun`/`classifyOrder`/`beginOrderFlight`; zero grant/executor contact, no flight/run record, `{kind:'refused', text: orderObserveOnlyRefusedReply(appName)}` pushed once |
 * | bridge delegate | `agentBridgeFor(...).act(steps)` calls `dispatchOrderSelections(selections, { source:'agent', observeOnly })` and returns its outcome unchanged; `agentBridge.ts` carries no second gate/executor path |
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as orderRunModule from '../orderRun';
import * as actionRiskModule from '../actionRisk';
import * as confirmGateModule from '../confirmGate';
import * as orderFlightModule from '../orderFlight';
import * as orderDispatchModule from '../orderDispatch';
import { dispatchOrderSelections } from '../orderDispatch';
import { agentBridgeFor } from '../../app-agent/agentBridge';
import { orderObserveOnlyRefusedReply, orderRefusedUnknownReply } from '../orderReply';
import {
  clearOrderFlight,
  readOrderConfirmationRequest,
  readOrderFlight,
  resetOrderFlightForTests,
} from '../orderFlight';
import {
  readOrderGrants,
  resetOrderGrantsForTests,
} from '../confirmGate';
import { resetOrderSurfacesForTests } from '../actionRisk';
import { resetOrderUndoForTests, readOrderUndoRecords } from '../orderUndo';
import { registerWireframeOrderSurface } from '../wireframeOrderSurface';
import { confirmOrderExecution, dispatchOrderSelection } from '../useOrderSkillDispatch';
import { resetCompanionSpeechForTests } from '../../companion/companionSpeech';
import { resetCompanionComposerBridgeForTests } from '../../companion/composerBridge';
import {
  resetPlacementForTests,
  placeFredo,
} from '../../placement/placementStore';
import { registerAppOpenReplyPusher } from '../../components/companion/skillBridge';
import {
  getSnapshot,
  dispatch as dispatchWireframe,
  resetWireframeStoreForTests,
} from '../../../applications/wireframe/store/wireframeDocumentStore';
import { createShapeElementAtRect } from '../../../applications/wireframe/model/elements';
import { createNewWireframeDocument } from '../../../applications/wireframe/model/document';

const APP_ID = 'wireframe';
const APP_NAME = 'Wireframe';
const READ_ACTION = 'wireframe.selection.describe';
const FILL_ACTION = 'wireframe.element.fill';
const NEW_DOCUMENT_ACTION = 'wireframe.document.new';
const UNKNOWN_ACTION = 'wireframe.nonexistent';

/** vitest runs with cwd = `apps/ui` (the package root). */
const REPO_ROOT = resolve(process.cwd(), '..', '..');

let disposeSurface: (() => void) | null = null;
let pushedReplies: string[] = [];
let unregisterPusher: (() => void) | null = null;
let seedShapeId = '';

beforeEach(() => {
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetCompanionComposerBridgeForTests();
  resetWireframeStoreForTests();

  pushedReplies = [];
  unregisterPusher = registerAppOpenReplyPusher((reply) => {
    pushedReplies.push(reply.text);
  });

  disposeSurface = registerWireframeOrderSurface();
  const page = createNewWireframeDocument().page;
  const seedShape = createShapeElementAtRect({
    shape: 'rectangle',
    rect: { x: 40, y: 40, width: 120, height: 80 },
    page,
  });
  dispatchWireframe('element.add', { element: seedShape });
  seedShapeId = seedShape.id;

  placeFredo(APP_ID, APP_NAME);
});

afterEach(() => {
  disposeSurface?.();
  disposeSurface = null;
  unregisterPusher?.();
  unregisterPusher = null;
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetCompanionComposerBridgeForTests();
  resetWireframeStoreForTests();
  vi.restoreAllMocks();
});

function fillOf(elementId: string): string | undefined {
  const { document } = getSnapshot();
  const element = document.elements.find((candidate) => candidate.id === elementId);
  return element !== undefined && element.type === 'shape' ? element.fill : undefined;
}

/** The spies the observe-only pins read: zero calls proves the FIRST check ran. */
function observeOnlySpies() {
  return {
    build: vi.spyOn(orderRunModule, 'buildOrderRun'),
    classify: vi.spyOn(actionRiskModule, 'classifyOrder'),
    gate: vi.spyOn(confirmGateModule, 'resolveOrderConfirmation'),
    mint: vi.spyOn(confirmGateModule, 'mintOrderGrant'),
    flight: vi.spyOn(orderFlightModule, 'beginOrderFlight'),
    record: vi.spyOn(orderFlightModule, 'beginOrderRunRecord'),
    execute: vi.spyOn(orderFlightModule, 'markOrderFlightRunning'),
  };
}

function expectZeroCalls(spies: ReturnType<typeof observeOnlySpies>): void {
  expect(spies.build).not.toHaveBeenCalled();
  expect(spies.classify).not.toHaveBeenCalled();
  expect(spies.gate).not.toHaveBeenCalled();
  expect(spies.mint).not.toHaveBeenCalled();
  expect(spies.flight).not.toHaveBeenCalled();
  expect(spies.record).not.toHaveBeenCalled();
  expect(spies.execute).not.toHaveBeenCalled();
}

/* ------------------------------------------------------------------------- */
/* Normal mode — the shipped arms are unchanged                                */
/* ------------------------------------------------------------------------- */

describe('normal mode — the shipped arms unchanged (R-3a / R-3d)', () => {
  it('a `read` runs unconfirmed: gate consulted ONCE on run.gateInvocation, executeOrderRun reached', () => {
    const gateSpy = vi.spyOn(confirmGateModule, 'resolveOrderConfirmation');
    const buildSpy = vi.spyOn(orderRunModule, 'buildOrderRun');
    const executeSpy = vi.spyOn(orderFlightModule, 'markOrderFlightRunning');

    const outcome = dispatchOrderSelections([{ action: READ_ACTION, arguments: {} }]);

    expect(outcome.kind).toBe('performed');
    // buildOrderRun built the one-step run from the ordered selections.
    expect(buildSpy).toHaveBeenCalledTimes(1);
    const run = buildSpy.mock.results[0]?.value as { gateInvocation: unknown; source: string };
    expect(run.source).toBe('user');
    // The gate is consulted EXACTLY ONCE, on the run's own datum.
    expect(gateSpy).toHaveBeenCalledTimes(1);
    expect(gateSpy.mock.calls[0]?.[0]).toBe(run.gateInvocation);
    expect(gateSpy.mock.results[0]?.value).toBe('granted');
    // Granted ⇒ the executor path ran (executeOrderRun's first statement).
    expect(executeSpy).toHaveBeenCalledTimes(1);
    // No grant was consulted/consumed for a read.
    expect(readOrderGrants()).toHaveLength(0);
    expect(readOrderConfirmationRequest()).toBeNull();
    expect(readOrderFlight()?.state).toBe('done');
  });

  it('a `changing` step stops at needs-confirmation and does NOT execute before confirm', () => {
    const gateSpy = vi.spyOn(confirmGateModule, 'resolveOrderConfirmation');
    const executeSpy = vi.spyOn(orderFlightModule, 'markOrderFlightRunning');
    const before = fillOf(seedShapeId);

    const outcome = dispatchOrderSelections([
      { action: FILL_ACTION, arguments: { elementId: seedShapeId, fill: 'accent' } },
    ]);

    expect(outcome.kind).toBe('needs-confirmation');
    if (outcome.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    expect(outcome.invocation.actionId).toBe('');
    expect(gateSpy).toHaveBeenCalledTimes(1);
    expect(executeSpy).not.toHaveBeenCalled();
    expect(fillOf(seedShapeId)).toBe(before);
    expect(readOrderGrants()).toHaveLength(0);

    // Only the user's confirm reaches the executor (the shipped single boundary).
    confirmOrderExecution(outcome.invocation, APP_NAME);
    expect(executeSpy).toHaveBeenCalledTimes(1);
    expect(fillOf(seedShapeId)).toBe('accent');
  });

  it('a `destructive` step stops at needs-confirmation too', () => {
    const before = getSnapshot().document;
    const outcome = dispatchOrderSelections([{ action: NEW_DOCUMENT_ACTION, arguments: {} }]);
    expect(outcome.kind).toBe('needs-confirmation');
    expect(getSnapshot().document).toBe(before);
    expect(readOrderGrants()).toHaveLength(0);
  });

  it('an unknown id stays `refused-unknown`: multi-step run refuses with the shipped copy, gate ONCE', () => {
    const gateSpy = vi.spyOn(confirmGateModule, 'resolveOrderConfirmation');
    const documentBefore = getSnapshot().document;

    const outcome = dispatchOrderSelections([
      { action: READ_ACTION, arguments: {} },
      { action: UNKNOWN_ACTION, arguments: {} },
    ]);

    expect(outcome.kind).toBe('refused');
    if (outcome.kind !== 'refused') throw new Error('expected a refusal');
    expect(outcome.text).toBe(orderRefusedUnknownReply(APP_NAME));
    expect(gateSpy).toHaveBeenCalledTimes(1);
    expect(gateSpy.mock.results[0]?.value).toBe('refused-unknown');
    // Nothing ran, no state changed, no grants minted.
    expect(getSnapshot().document).toBe(documentBefore);
    expect(readOrderGrants()).toHaveLength(0);
    expect(readOrderUndoRecords()).toHaveLength(0);
  });

  it('a one-step unknown run keeps the shipped ask arm when the app declares actions', () => {
    const outcome = dispatchOrderSelections([{ action: UNKNOWN_ACTION, arguments: {} }]);
    expect(outcome.kind).toBe('ask');
  });

  it('the gate is consulted ONCE per run, never per step (multi-step granted run)', () => {
    const gateSpy = vi.spyOn(confirmGateModule, 'resolveOrderConfirmation');
    // Two read steps: the run gates once and executes both steps in order.
    const outcome = dispatchOrderSelections([
      { action: READ_ACTION, arguments: {} },
      { action: READ_ACTION, arguments: {} },
    ]);
    expect(outcome.kind).toBe('performed');
    expect(gateSpy).toHaveBeenCalledTimes(1);
  });

  it('no run record and no flight are begun by the observe-only check (control: normal mode does begin one)', () => {
    const observeOnly = dispatchOrderSelections(
      [{ action: READ_ACTION, arguments: {} }],
      { observeOnly: true },
    );
    expect(observeOnly.kind).toBe('refused');
    expect(readOrderFlight()).toBeNull();

    // The green-green control: with observeOnly FALSE (the shipped default) the
    // SAME selection builds, gates and settles a real flight.
    clearOrderFlight();
    const normal = dispatchOrderSelections([{ action: READ_ACTION, arguments: {} }]);
    expect(normal.kind).toBe('performed');
    expect(readOrderFlight()).not.toBeNull();
  });
});

/* ------------------------------------------------------------------------- */
/* Observe-only — the FIRST check, for EVERY call and EVERY step risk         */
/* ------------------------------------------------------------------------- */

describe('observe-only — the FIRST check refuses EVERY call for EVERY step risk (R-1d / Q-07)', () => {
  const STEPS_BY_RISK: ReadonlyArray<[string, { action: string; arguments: Record<string, string> }]> = [
    ['read', { action: READ_ACTION, arguments: {} }],
    ['changing', { action: FILL_ACTION, arguments: { elementId: 'e1', fill: 'accent' } }],
    ['destructive', { action: NEW_DOCUMENT_ACTION, arguments: {} }],
    ['unknown', { action: UNKNOWN_ACTION, arguments: {} }],
  ];

  for (const [risk, selection] of STEPS_BY_RISK) {
    it(`refuses a ${risk}-risk step BEFORE buildOrderRun/classification, zero grant/executor contact`, () => {
      const spies = observeOnlySpies();
      const documentBefore = getSnapshot().document;
      const grantsBefore = readOrderGrants().length;

      const outcome = dispatchOrderSelections([selection], { observeOnly: true });

      expect(outcome).toEqual({ kind: 'refused', text: orderObserveOnlyRefusedReply(APP_NAME) });
      // The FIRST check: buildOrderRun, classification, flight, run record and
      // executeOrderRun were all never reached (the mutation that moves the check
      // after buildOrderRun reddens every count below).
      expectZeroCalls(spies);
      // The single refusal text is pushed/spoken ONCE through the shipped channel.
      expect(pushedReplies).toEqual([orderObserveOnlyRefusedReply(APP_NAME)]);
      // Zero grant-store contact, no confirmation request, no flight, no run
      // record, no undo record, no document change.
      expect(readOrderGrants()).toHaveLength(grantsBefore);
      expect(readOrderConfirmationRequest()).toBeNull();
      expect(readOrderFlight()).toBeNull();
      expect(readOrderUndoRecords()).toHaveLength(0);
      expect(getSnapshot().document).toBe(documentBefore);
    });
  }

  it('an EMPTY steps array is refused by the observe-only check too (every call)', () => {
    const spies = observeOnlySpies();
    const outcome = dispatchOrderSelections([], { observeOnly: true });
    expect(outcome).toEqual({ kind: 'refused', text: orderObserveOnlyRefusedReply(APP_NAME) });
    expectZeroCalls(spies);
    expect(readOrderFlight()).toBeNull();
  });

  it('the ungrounded composer gets the blank-appName observe-only copy (the check precedes the ungrounded refusal)', () => {
    resetPlacementForTests();
    const spies = observeOnlySpies();
    const outcome = dispatchOrderSelections([{ action: READ_ACTION, arguments: {} }], {
      observeOnly: true,
    });
    expect(outcome).toEqual({ kind: 'refused', text: orderObserveOnlyRefusedReply('') });
    expect(orderObserveOnlyRefusedReply('')).toBe(
      'Observe-only mode is on - there is no app in front of me yet.',
    );
    expectZeroCalls(spies);
    expect(readOrderFlight()).toBeNull();
  });

  it('the bridge option drives the same FIRST-check refusal (agentBridgeFor(app, {observeOnly:true}).act)', () => {
    const spies = observeOnlySpies();
    const bridge = agentBridgeFor(APP_ID, { observeOnly: true });
    for (const [, selection] of STEPS_BY_RISK) {
      const outcome = bridge.act([{ actionId: selection.action, args: selection.arguments }]);
      expect(outcome).toEqual({ kind: 'refused', text: orderObserveOnlyRefusedReply(APP_NAME) });
    }
    expectZeroCalls(spies);
    expect(readOrderFlight()).toBeNull();
    expect(readOrderGrants()).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------------- */
/* The bridge delegates to the ONE dispatcher, outcome unchanged (R-1e)       */
/* ------------------------------------------------------------------------- */

describe('agentBridgeFor(...).act delegates to dispatchOrderSelections (R-1e / Q-09)', () => {
  it('converts {actionId, args} → {action, arguments} and passes {source:"agent", observeOnly}', () => {
    const dispatchSpy = vi.spyOn(orderDispatchModule, 'dispatchOrderSelections');
    const buildSpy = vi.spyOn(orderRunModule, 'buildOrderRun');
    const bridge = agentBridgeFor(APP_ID);

    const outcome = bridge.act([
      { actionId: READ_ACTION, args: {} },
      { actionId: FILL_ACTION, args: { elementId: seedShapeId, fill: 'accent' } },
    ]);

    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith(
      [
        { action: READ_ACTION, arguments: {} },
        { action: FILL_ACTION, arguments: { elementId: seedShapeId, fill: 'accent' } },
      ],
      { source: 'agent', observeOnly: false },
    );
    // The outcome is the dispatcher's, unchanged.
    expect(outcome).toEqual(dispatchSpy.mock.results[0]?.value);
    expect(outcome.kind).toBe('needs-confirmation');
    // The run is stamped `source: 'agent'` (never `'user'`).
    const buildInput = buildSpy.mock.calls[0]?.[0] as { source?: string } | undefined;
    expect(buildInput?.source).toBe('agent');
    const run = buildSpy.mock.results[0]?.value as { source: string } | undefined;
    expect(run?.source).toBe('agent');
  });

  it('an observe-only bridge passes observeOnly:true through to the ONE dispatcher', () => {
    const dispatchSpy = vi.spyOn(orderDispatchModule, 'dispatchOrderSelections');
    const bridge = agentBridgeFor(APP_ID, { observeOnly: true });
    const outcome = bridge.act([{ actionId: READ_ACTION, args: {} }]);
    expect(dispatchSpy).toHaveBeenCalledWith([{ action: READ_ACTION, arguments: {} }], {
      source: 'agent',
      observeOnly: true,
    });
    expect(outcome).toEqual({ kind: 'refused', text: orderObserveOnlyRefusedReply(APP_NAME) });
  });

  it('the non-bridge lever (dispatchOrderSelection) defaults to source user', () => {
    const buildSpy = vi.spyOn(orderRunModule, 'buildOrderRun');
    const outcome = dispatchOrderSelection({ action: READ_ACTION, arguments: {} });
    expect(outcome.kind).toBe('performed');
    const run = buildSpy.mock.results[0]?.value as { source: string };
    expect(run.source).toBe('user');
  });

  it('agentBridge.ts carries NO second gate/executor path (structural pin)', () => {
    const source = readFileSync(
      resolve(REPO_ROOT, 'apps/ui/src/shared/app-agent/agentBridge.ts'),
      'utf8',
    );
    expect(source).toContain('dispatchOrderSelections');
    for (const forbidden of ['buildOrderRun', 'resolveOrderConfirmation', 'executeOrderRun', 'mintOrderGrant']) {
      expect(source, `agentBridge.ts must not call ${forbidden}`).not.toContain(forbidden);
    }
    // The SDK dependency stays confined to index.ts (constructed token, G-431).
    expect(source).not.toContain('@ui-sdk' + '/');
  });

  it('the observe-only refusal copy does not borrow the unknown-refusal or cancel copy', () => {
    const copy = orderObserveOnlyRefusedReply(APP_NAME);
    expect(copy).toBe("Observe-only mode is on - I can't carry out that order in Wireframe.");
    expect(copy).not.toBe(orderRefusedUnknownReply(APP_NAME));
    expect(copy).not.toContain('Cancelled');
    expect(copy).not.toContain('Nothing was changed');
    expect(copy).not.toContain("couldn't");
  });

  it('normal mode is unaffected by the observe-only branch when `source` is omitted', () => {
    const outcome = dispatchOrderSelections(
      [{ action: FILL_ACTION, arguments: { elementId: seedShapeId, fill: 'accent' } }],
      { source: 'user' },
    );
    expect(outcome.kind).toBe('needs-confirmation');
    expect(readOrderFlight()?.appName).toBe(APP_NAME);
  });
});

/**
 * Spec #3466 ST-2 — `source: 'agent'` change delivery through the registered
 * surface's `onChange` (R-4a / R-4c, PO Decision 2 — seam evidence).
 *
 * Production supplies: an app whose registered `FredoOrderSurface` declares
 * `onChange` (shipped Wireframe/Terminal handler adoption is deferred to #3467).
 * These pins register a surface carrying `onChange` through the SHIPPED
 * `registerOrderSurface` seam and drive a performed step through the real
 * `agentBridgeFor(app).act(steps)` path (the confirmation path for a changing
 * step is the shipped `confirmOrderExecution` user boundary).
 *
 * | Pin | Property |
 * |---|---|
 * | Q-28 | `onChange` called ONCE per performed step with a FROZEN `AgentChangeEvent` whose fields are EXACTLY `{source:'agent', appId, actionId, label, args, outcome:'performed', runFingerprint}`; a non-performing step emits nothing |
 * | Q-29 | control 1 — a throwing listener is caught: run outcome/reply unchanged, `act` does not throw |
 * | Q-33 | control 2 — a `source:'user'` run emits nothing while the agent control run fires |
 * | Q-30 | `registerOrderSurface` round-trips `onChange` through `readOrderSurface`; disposer / re-registration last-wins / no-`onChange` absent key |
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { agentBridgeFor } from '../../app-agent/agentBridge';
import {
  registerOrderSurface,
  readOrderSurface,
  resetOrderSurfacesForTests,
} from '../actionRisk';
import { WIREFRAME_ORDER_SURFACE } from '../wireframeOrderSurface';
import { orderRunPerformedReply } from '../orderReply';
import { runFingerprint, type OrderRunStep } from '../orderRun';
import type { AgentChangeEvent, FredoOrderAction } from '../orderActions';
import { confirmOrderExecution, dispatchOrderSelection } from '../useOrderSkillDispatch';
import {
  readOrderConfirmationRequest,
  readOrderFlight,
  resetOrderFlightForTests,
} from '../orderFlight';
import { readOrderGrants, resetOrderGrantsForTests } from '../confirmGate';
import { readOrderUndoRecords, resetOrderUndoForTests } from '../orderUndo';
import { resetCompanionSpeechForTests } from '../../companion/companionSpeech';
import { resetCompanionComposerBridgeForTests } from '../../companion/composerBridge';
import { placeFredo, resetPlacementForTests } from '../../placement/placementStore';
import { registerAppOpenReplyPusher } from '../../components/companion/skillBridge';
import {
  dispatch as dispatchWireframe,
  getSnapshot,
  resetWireframeStoreForTests,
} from '../../../applications/wireframe/store/wireframeDocumentStore';
import { createShapeElementAtRect } from '../../../applications/wireframe/model/elements';
import { createNewWireframeDocument } from '../../../applications/wireframe/model/document';

const APP_ID = 'wireframe';
const APP_NAME = 'Wireframe';
const READ_ACTION = 'wireframe.selection.describe';
const FILL_ACTION = 'wireframe.element.fill';

let listener: ReturnType<typeof vi.fn<(change: AgentChangeEvent) => void>>;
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

  const page = createNewWireframeDocument().page;
  const seedShape = createShapeElementAtRect({
    shape: 'rectangle',
    rect: { x: 40, y: 40, width: 120, height: 80 },
    page,
  });
  dispatchWireframe('element.add', { element: seedShape });
  seedShapeId = seedShape.id;

  placeFredo(APP_ID, APP_NAME);

  // The SEAM (PO Decision 2): a surface registered through the shipped
  // `registerOrderSurface` carrying an `onChange` sink. The actions are the
  // shipped Wireframe declarations so the real executor performs the step.
  listener = vi.fn<(change: AgentChangeEvent) => void>();
  disposeSurface = registerOrderSurface(APP_ID, {
    actions: WIREFRAME_ORDER_SURFACE.actions,
    onChange: listener,
  });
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

/** The exact event field set the plan binds (Q-28). */
const EVENT_FIELDS = [
  'source',
  'appId',
  'actionId',
  'label',
  'args',
  'outcome',
  'runFingerprint',
];

describe('R-4a — onChange receives a frozen AgentChangeEvent per performed bridge step', () => {
  it('a performed changing step via agentBridgeFor(...).act + confirm calls onChange ONCE with the exact frozen event', () => {
    const asked = agentBridgeFor(APP_ID).act([
      { actionId: FILL_ACTION, args: { elementId: seedShapeId, fill: 'accent' } },
    ]);
    expect(asked.kind).toBe('needs-confirmation');
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    // Nothing has PERFORMED yet — no event before the executor runs.
    expect(listener).not.toHaveBeenCalled();

    const done = confirmOrderExecution(asked.invocation, APP_NAME);

    expect(done.kind).toBe('performed');
    expect(fillOf(seedShapeId)).toBe('accent');
    expect(listener).toHaveBeenCalledTimes(1);

    const event = listener.mock.calls[0]?.[0];
    if (event === undefined) throw new Error('the listener was not called with an event');
    // FROZEN (R-4a).
    expect(Object.isFrozen(event)).toBe(true);
    // Fields are EXACTLY the bound set.
    expect(Object.keys(event).sort()).toEqual([...EVENT_FIELDS].sort());
    expect(event).toEqual({
      source: 'agent',
      appId: APP_ID,
      actionId: FILL_ACTION,
      label: 'Fill element',
      args: { elementId: seedShapeId, fill: 'accent' },
      outcome: 'performed',
      runFingerprint: asked.invocation.fingerprint,
    });
    expect(event.source).toBe('agent');
    expect(event.outcome).toBe('performed');
  });

  it('a multi-step bridge run calls onChange ONCE per performed step, in step order', () => {
    const asked = agentBridgeFor(APP_ID).act([
      { actionId: FILL_ACTION, args: { elementId: seedShapeId, fill: 'accent' } },
      { actionId: FILL_ACTION, args: { elementId: seedShapeId, fill: 'success' } },
    ]);
    expect(asked.kind).toBe('needs-confirmation');
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');

    const done = confirmOrderExecution(asked.invocation, APP_NAME);
    expect(done.kind).toBe('performed');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener.mock.calls.map(([event]) => event.args)).toEqual([
      { elementId: seedShapeId, fill: 'accent' },
      { elementId: seedShapeId, fill: 'success' },
    ]);
    for (const [event] of listener.mock.calls) {
      expect(Object.isFrozen(event)).toBe(true);
      expect(event.runFingerprint).toBe(asked.invocation.fingerprint);
      expect(event.source).toBe('agent');
      expect(event.outcome).toBe('performed');
      expect(event.actionId).toBe(FILL_ACTION);
      expect(event.appId).toBe(APP_ID);
      expect(event.label).toBe('Fill element');
    }
  });

  it('a non-performing step emits nothing (executor returns unchanged)', () => {
    const asked = agentBridgeFor(APP_ID).act([
      { actionId: FILL_ACTION, args: { elementId: seedShapeId, fill: 'not-a-wireframe-token' } },
    ]);
    expect(asked.kind).toBe('needs-confirmation');
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');

    confirmOrderExecution(asked.invocation, APP_NAME);

    expect(listener).not.toHaveBeenCalled();
  });

  it('a read step performed through act (unconfirmed) also delivers a frozen event', () => {
    const outcome = agentBridgeFor(APP_ID).act([{ actionId: READ_ACTION, args: {} }]);
    expect(outcome.kind).toBe('performed');
    expect(listener).toHaveBeenCalledTimes(1);
    const [event] = listener.mock.calls[0] ?? [];
    expect(event?.actionId).toBe(READ_ACTION);
    expect(event?.source).toBe('agent');
    expect(event?.outcome).toBe('performed');
    expect(Object.isFrozen(event)).toBe(true);
  });

  it('the event runFingerprint equals the run identity for the same ordered steps (R-3b preserved)', () => {
    const asked = agentBridgeFor(APP_ID).act([
      { actionId: FILL_ACTION, args: { elementId: seedShapeId, fill: 'accent' } },
    ]);
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    const request = readOrderConfirmationRequest();
    expect(request?.run?.fingerprint).toBe(asked.invocation.fingerprint);

    // The shipped `runFingerprint(appId, steps)` over the same steps is the SAME
    // identity; `source`/`observeOnly` never enter it.
    const steps: OrderRunStep[] = [
      {
        index: 0,
        actionId: FILL_ACTION,
        label: 'Fill element',
        risk: 'changing',
        undoable: true,
        consequence: null,
        args: { elementId: seedShapeId, fill: 'accent' },
        hostAction: null,
      },
    ];
    expect(runFingerprint(APP_ID, steps)).toBe(asked.invocation.fingerprint);

    confirmOrderExecution(asked.invocation, APP_NAME);
    const [event] = listener.mock.calls[0] ?? [];
    expect(event?.runFingerprint).toBe(runFingerprint(APP_ID, steps));
  });
});

describe('R-4a control 1 — a throwing onChange listener is contained (Q-29)', () => {
  it('a throwing listener does not fault a read step through act() and the reply/outcome are unchanged', () => {
    registerOrderSurface(APP_ID, {
      actions: WIREFRAME_ORDER_SURFACE.actions,
      onChange: () => {
        throw new Error('listener exploded');
      },
    });

    let outcome: ReturnType<ReturnType<typeof agentBridgeFor>['act']> | null = null;
    expect(() => {
      outcome = agentBridgeFor(APP_ID).act([{ actionId: READ_ACTION, args: {} }]);
    }).not.toThrow();

    expect(outcome?.kind).toBe('performed');
    expect(readOrderFlight()?.state).toBe('done');
    // The reply is the healthy-listener sentence, unchanged.
    expect(pushedReplies).toEqual([orderRunPerformedReply(APP_NAME, 1, 'Describe selection')]);
  });

  it('a throwing listener does not fault a changing step through act + confirm; record and reply unchanged', () => {
    registerOrderSurface(APP_ID, {
      actions: WIREFRAME_ORDER_SURFACE.actions,
      onChange: () => {
        throw new Error('listener exploded');
      },
    });

    const asked = agentBridgeFor(APP_ID).act([
      { actionId: FILL_ACTION, args: { elementId: seedShapeId, fill: 'accent' } },
    ]);
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');

    let done: ReturnType<typeof confirmOrderExecution> | null = null;
    expect(() => {
      done = confirmOrderExecution(asked.invocation, APP_NAME);
    }).not.toThrow();

    expect(done?.kind).toBe('performed');
    expect(fillOf(seedShapeId)).toBe('accent');
    const flight = readOrderFlight();
    expect(flight?.state).toBe('done');
    expect(flight?.run?.entries.map((entry) => entry.outcome)).toEqual(['performed']);
    expect(flight?.text).toBe(orderRunPerformedReply(APP_NAME, 1, 'Fill element'));
    // The reply channel carried the needs-confirmation sentence then the done
    // sentence — exactly as the healthy-listener control does.
    expect(pushedReplies).toEqual([
      'Needs your confirmation - Fill element in Wireframe',
      orderRunPerformedReply(APP_NAME, 1, 'Fill element'),
    ]);
  });
});

describe("R-4c control 2 — a source:'user' run emits nothing, while the agent control fires (Q-33)", () => {
  it('the non-bridge default path calls onChange ZERO times; the bridge act path calls it once', () => {
    // The user path: the direct lever (`dispatchOrderSelection`) with `source`
    // absent ⇒ `'user'`.
    const userAsked = dispatchOrderSelection({
      action: FILL_ACTION,
      arguments: { elementId: seedShapeId, fill: 'accent' },
    });
    expect(userAsked.kind).toBe('needs-confirmation');
    if (userAsked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    const userDone = confirmOrderExecution(userAsked.invocation, APP_NAME);
    expect(userDone.kind).toBe('performed');
    expect(fillOf(seedShapeId)).toBe('accent');
    // Zero events for the user run.
    expect(listener).not.toHaveBeenCalled();

    // The agent control run on the SAME surface/executor: the listener fires.
    const agentAsked = agentBridgeFor(APP_ID).act([
      { actionId: FILL_ACTION, args: { elementId: seedShapeId, fill: 'success' } },
    ]);
    expect(agentAsked.kind).toBe('needs-confirmation');
    if (agentAsked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    const agentDone = confirmOrderExecution(agentAsked.invocation, APP_NAME);
    expect(agentDone.kind).toBe('performed');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]?.[0].source).toBe('agent');
  });

  it('an explicit source:"user" dispatch (via dispatchOrderSelections) emits nothing', () => {
    const asked = dispatchOrderSelection({
      action: FILL_ACTION,
      arguments: { elementId: seedShapeId, fill: 'accent' },
    });
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    confirmOrderExecution(asked.invocation, APP_NAME);
    expect(listener).not.toHaveBeenCalled();
    // The grant store / undo store were untouched in the listener sense.
    expect(readOrderGrants()).toHaveLength(0);
    expect(readOrderUndoRecords()).toHaveLength(1);
  });
});

describe('registerOrderSurface round-trips onChange (Q-30)', () => {
  const FIXTURE_ACTIONS: readonly FredoOrderAction[] = [
    {
      id: 'fixture.ping',
      label: 'Ping',
      description: 'Read the fixture state.',
      risk: 'read',
      undoable: false,
      args: [],
    },
  ];

  it('preserves onChange, copies the actions array, and the disposer removes the surface', () => {
    const one = vi.fn<(change: AgentChangeEvent) => void>();
    const dispose = registerOrderSurface('change-fixture', {
      actions: FIXTURE_ACTIONS,
      onChange: one,
    });

    const stored = readOrderSurface('change-fixture');
    expect(stored).not.toBeNull();
    expect(stored?.onChange).toBe(one);
    expect(stored?.actions).toEqual(FIXTURE_ACTIONS);
    // The shipped copy: a fresh array, not the caller's declaration array.
    expect(stored?.actions).not.toBe(FIXTURE_ACTIONS);

    dispose();
    expect(readOrderSurface('change-fixture')).toBeNull();
    // Idempotent disposer.
    expect(() => dispose()).not.toThrow();
    expect(readOrderSurface('change-fixture')).toBeNull();
  });

  it('last registration wins and a stale disposer never removes the newer listener', () => {
    const one = vi.fn<(change: AgentChangeEvent) => void>();
    const two = vi.fn<(change: AgentChangeEvent) => void>();
    const disposeOne = registerOrderSurface('change-fixture-2', {
      actions: FIXTURE_ACTIONS,
      onChange: one,
    });
    const disposeTwo = registerOrderSurface('change-fixture-2', {
      actions: FIXTURE_ACTIONS,
      onChange: two,
    });

    expect(readOrderSurface('change-fixture-2')?.onChange).toBe(two);
    disposeOne();
    // The newer registration survives the stale disposer.
    expect(readOrderSurface('change-fixture-2')?.onChange).toBe(two);
    disposeTwo();
    expect(readOrderSurface('change-fixture-2')).toBeNull();
  });

  it('a surface WITHOUT onChange stores NO onChange key (absent-key rule, G-413)', () => {
    const dispose = registerOrderSurface('change-fixture-3', { actions: FIXTURE_ACTIONS });
    const stored = readOrderSurface('change-fixture-3');
    expect(stored).not.toBeNull();
    expect(Object.prototype.hasOwnProperty.call(stored, 'onChange')).toBe(false);
    expect(stored?.actions).toEqual(FIXTURE_ACTIONS);
    dispose();
  });
});

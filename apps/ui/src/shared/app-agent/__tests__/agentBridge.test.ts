/**
 * Spec #3466 ST-2 — the agent-bridge facade (`agentBridgeFor`): `snapshot()`,
 * `query()` and `act(steps)` (R-1a, R-1b, R-1d, R-1e).
 *
 * | Pin | Property |
 * |---|---|
 * | Q-01 | the facade surface (`appId`, `observeOnly`, `snapshot`, `query`, `act`); `snapshot()` null gap + exact field set `{appId, components, catalogue, observeOnly}` |
 * | Q-02 | `query` all four kinds + `not-bound` for blank/whitespace ids + `act-allowed` absent-key normal vs `reason:'observe-only'` observe-only |
 * | Q-06 | `observeOnly` from the explicit option and from `vi.stubEnv(AGENT_BRIDGE_OBSERVE_ONLY_FLAG, '1')`; `readAgentBridgeObserveOnly()` true ONLY for `'1'`; explicit option overrides the flag |
 * | Q-09 | `act` delegates to `dispatchOrderSelections(selections, { source:'agent', observeOnly })` and returns its outcome unchanged |
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AGENT_BRIDGE_OBSERVE_ONLY_FLAG,
  agentBridgeFor,
  readAgentBridgeObserveOnly,
} from '../agentBridge';
import { registerAppAgent, type AgentSurfaceComponent } from '../index';
import { registerAppAgents } from '../register';
import * as orderDispatchModule from '../../order/orderDispatch';
import { buildOrderCatalogue } from '../../order/orderCatalogue';
import { registerOrderSurface, resetOrderSurfacesForTests } from '../../order/actionRisk';
import { WIREFRAME_ORDER_SURFACE } from '../../order/wireframeOrderSurface';
import { orderObserveOnlyRefusedReply } from '../../order/orderReply';
import { readOrderGrants, resetOrderGrantsForTests } from '../../order/confirmGate';
import {
  readOrderConfirmationRequest,
  readOrderFlight,
  resetOrderFlightForTests,
} from '../../order/orderFlight';
import { readOrderUndoRecords, resetOrderUndoForTests } from '../../order/orderUndo';
import { resetPlacementForTests, placeFredo } from '../../placement/placementStore';
import { resetCompanionSpeechForTests } from '../../companion/companionSpeech';
import { resetCompanionComposerBridgeForTests } from '../../companion/composerBridge';
import {
  registerCompanionGrounding,
  resetCompanionGroundingForTests,
  type CompanionGrounding,
} from '../../companion/grounding';

const APP_ID = 'wireframe';
const APP_NAME = 'Wireframe';

/** The four query kinds, in the order the contract lists them. */
const QUERY_KINDS = ['catalogue', 'components', 'grounding', 'act-allowed'] as const;

/** Register an app source for the built-in Wireframe id (the snapshot fixture). */
function registerWireframeSource(): void {
  const components: readonly AgentSurfaceComponent[] = [
    { ref: 'wf-canvas', component: 'canvas', label: 'Canvas', value: '1 element', actions: [] },
  ];
  registerAppAgent(APP_ID, { components: () => components });
  registerOrderSurface(APP_ID, { actions: WIREFRAME_ORDER_SURFACE.actions });
}

beforeEach(() => {
  registerAppAgents();
  resetOrderSurfacesForTests();
  resetOrderGrantsForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetCompanionComposerBridgeForTests();
  resetCompanionGroundingForTests();
  registerWireframeSource();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetOrderSurfacesForTests();
  resetOrderGrantsForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetCompanionComposerBridgeForTests();
  resetCompanionGroundingForTests();
  vi.restoreAllMocks();
});

describe('observe-only lever and readAgentBridgeObserveOnly (R-1d / Q-06)', () => {
  it('the flag name is the contract literal', () => {
    expect(AGENT_BRIDGE_OBSERVE_ONLY_FLAG).toBe('VITE_FREDO_AGENT_BRIDGE_OBSERVE_ONLY');
  });

  it('readAgentBridgeObserveOnly() is true ONLY for the value "1"', () => {
    // Unset.
    expect(readAgentBridgeObserveOnly()).toBe(false);
    for (const value of ['0', 'true', 'yes', '']) {
      vi.stubEnv(AGENT_BRIDGE_OBSERVE_ONLY_FLAG, value);
      expect(readAgentBridgeObserveOnly(), `flag value ${JSON.stringify(value)}`).toBe(false);
    }
    vi.stubEnv(AGENT_BRIDGE_OBSERVE_ONLY_FLAG, '1');
    expect(readAgentBridgeObserveOnly()).toBe(true);
  });

  it('the flag enables observe-only on the bridge, snapshot and act-allowed answer', () => {
    vi.stubEnv(AGENT_BRIDGE_OBSERVE_ONLY_FLAG, '1');
    const bridge = agentBridgeFor(APP_ID);
    expect(bridge.observeOnly).toBe(true);
    expect(bridge.snapshot()?.observeOnly).toBe(true);
    expect(bridge.query({ kind: 'act-allowed' })).toEqual({
      ok: true,
      kind: 'act-allowed',
      allowed: false,
      reason: 'observe-only',
    });
  });

  it('the explicit option enables observe-only; an explicit false overrides the flag', () => {
    const byOption = agentBridgeFor(APP_ID, { observeOnly: true });
    expect(byOption.observeOnly).toBe(true);
    expect(byOption.query({ kind: 'act-allowed' })).toEqual({
      ok: true,
      kind: 'act-allowed',
      allowed: false,
      reason: 'observe-only',
    });

    vi.stubEnv(AGENT_BRIDGE_OBSERVE_ONLY_FLAG, '1');
    const overridden = agentBridgeFor(APP_ID, { observeOnly: false });
    expect(overridden.observeOnly).toBe(false);
    expect(overridden.snapshot()?.observeOnly).toBe(false);
    expect(overridden.query({ kind: 'act-allowed' })).toEqual({
      ok: true,
      kind: 'act-allowed',
      allowed: true,
    });
  });
});

describe('snapshot() — the null gap and the exact field set (R-1a / Q-01)', () => {
  it('returns null for an app with no registered source (the shipped typed gap)', () => {
    expect(agentBridgeFor('no-such-agent-source-fixture').snapshot()).toBeNull();
    expect(agentBridgeFor('').snapshot()).toBeNull();
  });

  it('is an object with EXACTLY appId, components, catalogue, observeOnly', () => {
    const snapshot = agentBridgeFor(APP_ID).snapshot();
    expect(snapshot).not.toBeNull();
    if (snapshot === null) throw new Error('expected a snapshot');
    expect(Object.keys(snapshot).sort()).toEqual(
      ['appId', 'components', 'catalogue', 'observeOnly'].sort(),
    );
    expect(snapshot.appId).toBe(APP_ID);
    expect(snapshot.observeOnly).toBe(false);
    expect(snapshot.components).toEqual([
      { ref: 'wf-canvas', component: 'canvas', label: 'Canvas', value: '1 element', actions: [] },
    ]);
    // The catalogue carries the app's display name from the description source.
    const catalogue = buildOrderCatalogue(APP_ID, APP_NAME);
    expect(snapshot.catalogue).toEqual(catalogue);
    expect(snapshot.catalogue.appName).toBe(APP_NAME);
    expect(snapshot.catalogue.actions.map((entry) => entry.id)).toEqual([
      'wireframe.selection.describe',
      'wireframe.document.describe',
      'wireframe.document.compose',
      'wireframe.element.add',
      'wireframe.element.update',
      'wireframe.element.fill',
      'wireframe.element.duplicate',
      'wireframe.element.delete',
      'wireframe.element.toggleLock',
      'wireframe.element.reorder',
      'wireframe.group.create',
      'wireframe.group.ungroup',
      'wireframe.page.setPreset',
      'wireframe.document.new',
    ]);
  });

  it('falls back to the app id as appName when no description source knows the id', () => {
    const id = 'bridge-name-fallback-fixture';
    registerAppAgent(id, { components: () => [] });
    const snapshot = agentBridgeFor(id).snapshot();
    expect(snapshot?.catalogue).toEqual(buildOrderCatalogue(id, id));
    expect(snapshot?.catalogue.appName).toBe(id);
  });
});

describe('query(request) — the four typed answers and the not-bound gap (R-1a / R-1b / Q-02)', () => {
  it('a blank or whitespace appId is not-bound for EVERY kind and never throws', () => {
    for (const appId of ['', '   ']) {
      const bridge = agentBridgeFor(appId);
      for (const kind of QUERY_KINDS) {
        expect(bridge.query({ kind })).toEqual({ ok: false, reason: 'not-bound' });
      }
    }
  });

  it('catalogue returns the OrderCatalogue', () => {
    const result = agentBridgeFor(APP_ID).query({ kind: 'catalogue' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.kind).toBe('catalogue');
    expect(result.catalogue).toEqual(buildOrderCatalogue(APP_ID, APP_NAME));
    expect(result.catalogue.actions).toHaveLength(14);
  });

  it('components returns the filtered components (and [] for an app with no source)', () => {
    const result = agentBridgeFor(APP_ID).query({ kind: 'components' });
    expect(result.ok).toBe(true);
    if (!result.ok || result.kind !== 'components') throw new Error('expected components');
    expect(result.components).toEqual(agentBridgeFor(APP_ID).snapshot()?.components ?? []);

    const unregistered = agentBridgeFor('no-source-components-fixture').query({
      kind: 'components',
    });
    expect(unregistered).toEqual({ ok: true, kind: 'components', components: [] });
  });

  it('grounding returns the registered grounding or null when none is registered', () => {
    const none = agentBridgeFor(APP_ID).query({ kind: 'grounding' });
    expect(none).toEqual({ ok: true, kind: 'grounding', appId: APP_ID, grounding: null });

    const payload: CompanionGrounding = {
      version: 1,
      appId: APP_ID,
      appName: APP_NAME,
      selection: { count: 1, kinds: ['shape'], label: 'Rectangle', ids: ['e1'] },
      dirty: false,
    };
    const dispose = registerCompanionGrounding(APP_ID, () => payload);
    try {
      expect(agentBridgeFor(APP_ID).query({ kind: 'grounding' })).toEqual({
        ok: true,
        kind: 'grounding',
        appId: APP_ID,
        grounding: payload,
      });
    } finally {
      dispose();
    }
    expect(agentBridgeFor(APP_ID).query({ kind: 'grounding' })).toEqual({
      ok: true,
      kind: 'grounding',
      appId: APP_ID,
      grounding: null,
    });
  });

  it('act-allowed in normal mode is { ok:true, allowed:true } with the reason key ABSENT', () => {
    const result = agentBridgeFor(APP_ID).query({ kind: 'act-allowed' });
    expect(result).toEqual({ ok: true, kind: 'act-allowed', allowed: true });
    expect(Object.prototype.hasOwnProperty.call(result, 'reason')).toBe(false);
    // The serialized form carries no `reason` key (G-413 absent-key rule).
    expect(JSON.stringify(result)).toBe('{"ok":true,"kind":"act-allowed","allowed":true}');
  });

  it('reads change nothing: no grants, no flight, no confirmation, no undo record', () => {
    const bridge = agentBridgeFor(APP_ID);
    bridge.snapshot();
    for (const kind of QUERY_KINDS) bridge.query({ kind });
    // The stores are untouched by every read.
    expect(readOrderGrants()).toHaveLength(0);
    expect(readOrderFlight()).toBeNull();
    expect(readOrderConfirmationRequest()).toBeNull();
    expect(readOrderUndoRecords()).toHaveLength(0);
  });
});

describe('act(steps) — delegates to the ONE dispatcher (R-1e / Q-09)', () => {
  it('converts each step and calls dispatchOrderSelections with {source:"agent", observeOnly}, outcome unchanged', () => {
    placeFredo(APP_ID, APP_NAME);
    const dispatchSpy = vi.spyOn(orderDispatchModule, 'dispatchOrderSelections');
    const bridge = agentBridgeFor(APP_ID);

    const outcome = bridge.act([
      { actionId: 'wireframe.selection.describe', args: {} },
      { actionId: 'wireframe.element.fill', args: { elementId: 'e1', fill: 'accent' } },
    ]);

    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith(
      [
        { action: 'wireframe.selection.describe', arguments: {} },
        { action: 'wireframe.element.fill', arguments: { elementId: 'e1', fill: 'accent' } },
      ],
      { source: 'agent', observeOnly: false },
    );
    expect(outcome).toEqual(dispatchSpy.mock.results[0]?.value);
    expect(outcome.kind).toBe('needs-confirmation');
  });

  it('an observe-only bridge refuses through the dispatcher with the observe-only copy', () => {
    placeFredo(APP_ID, APP_NAME);
    const dispatchSpy = vi.spyOn(orderDispatchModule, 'dispatchOrderSelections');
    const bridge = agentBridgeFor(APP_ID, { observeOnly: true });

    const outcome = bridge.act([{ actionId: 'wireframe.selection.describe', args: {} }]);

    expect(dispatchSpy).toHaveBeenCalledWith(
      [{ action: 'wireframe.selection.describe', arguments: {} }],
      { source: 'agent', observeOnly: true },
    );
    expect(outcome).toEqual({ kind: 'refused', text: orderObserveOnlyRefusedReply(APP_NAME) });
  });

  it('snapshot() and query() remain permitted while observe-only', () => {
    const bridge = agentBridgeFor(APP_ID, { observeOnly: true });
    expect(bridge.snapshot()).not.toBeNull();
    expect(bridge.query({ kind: 'catalogue' }).ok).toBe(true);
    expect(bridge.query({ kind: 'components' }).ok).toBe(true);
    expect(bridge.query({ kind: 'grounding' }).ok).toBe(true);
    expect(bridge.query({ kind: 'act-allowed' })).toEqual({
      ok: true,
      kind: 'act-allowed',
      allowed: false,
      reason: 'observe-only',
    });
  });
});

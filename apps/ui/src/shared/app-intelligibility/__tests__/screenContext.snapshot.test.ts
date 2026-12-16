/**
 * Spec #3466 ST-3 — the screen-context whole-app snapshot leg reads the agent
 * bridge's filtered observation and projects ONLY `{ appId, components }`.
 *
 * QA row Q-05 (R-1a / R-1c): the whole-app branch of `screenContext.ts`
 * `buildStructuredLeg` calls `agentBridgeFor(appId).snapshot()` and projects
 * `{ appId, components }`:
 *
 *   - an unflagged app's snapshot bytes are byte-identical to the pre-change
 *     projection (`{ appId, components }` with no `catalogue` / `observeOnly`
 *     bridge-protocol keys);
 *   - a hidden/secret entry is excluded from the screen-context snapshot;
 *   - the `null` gap is preserved (no app source keeps the same absent reading,
 *     never a new error); and
 *   - an empty component list is a real reading (the snapshot leg, not a
 *     fallback).
 *
 * The agent seam's registry is module-scoped and persists across a file's tests,
 * so each concern uses its OWN app id (G-222).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { LuAppWindow } from 'react-icons/lu';

import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import { FredoApplicationClass } from '@/shared/classes/FredoApplicationClass';
import { resetInstalledAppsStoreForTests } from '@/shared/installed-apps/store';
import { resetOrderSurfacesForTests } from '@/shared/order/actionRisk';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import {
  readAppSnapshot,
  registerAppAgent,
  type AgentComponent,
  type AgentSurfaceComponent,
} from '@/shared/app-agent';
import * as agentBridgeModule from '@/shared/app-agent/agentBridge';
import * as companionDispatchModule from '@/shared/components/companion/companionDispatch';
import { buildTurnScreenContext } from '../screenContext';
import { serializeSnapshot } from '../screenSnapshot';

class StubFeature extends FredoApplicationClass {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly icon = LuAppWindow;

  constructor(id: string, name: string, description: string) {
    super();
    this.id = id;
    this.name = name;
    this.description = description;
  }

  agentComponents(): readonly AgentComponent[] {
    return [];
  }

  render(): ReactElement {
    return null as unknown as ReactElement;
  }
}

/** Mount the app's frame so the shipped capture leg has a real in-window rect. */
function mountAppRoot(appId: string): void {
  document.body.innerHTML = `<div data-fredo-app-id="${appId}"></div>`;
}

function stubCapture(): void {
  adapterBridge.setInvoke(async (command) =>
    command === 'capture_target_region' ? 'iVBORw0KGgo=' : undefined,
  );
}

beforeEach(() => {
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  resetOrderSurfacesForTests();
  stubCapture();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  resetOrderSurfacesForTests();
  document.body.innerHTML = '';
});

describe('screenContext whole-app snapshot leg — the agent-bridge projection (Q-05)', () => {
  it('calls agentBridgeFor(appId).snapshot() and projects EXACTLY { appId, components } byte-identically', async () => {
    const APP = 'qa3466-st3-projection';
    const components: readonly AgentSurfaceComponent[] = [
      {
        ref: 'w-1',
        component: 'application',
        label: 'Left control',
        value: 'on',
        actions: ['wave'],
      },
      {
        ref: 'w-2',
        component: 'button',
        label: 'Corner control',
        value: 'off',
        actions: [],
      },
    ];
    registerApplication(new StubFeature(APP, 'Wireframe', 'Draw wireframes.'));
    registerAppAgent(APP, { components: () => components });
    mountAppRoot(APP);

    // The pre-change projection: the exact unflagged component shape (the
    // ST-2 filter left an unflagged entry byte-identical).
    const preChangeComponents: AgentComponent[] = [
      {
        ref: 'w-1',
        component: 'application',
        label: 'Left control',
        value: 'on',
        actions: ['wave'],
      },
      {
        ref: 'w-2',
        component: 'button',
        label: 'Corner control',
        value: 'off',
        actions: [],
      },
    ];

    const bridgeSpy = vi.spyOn(agentBridgeModule, 'agentBridgeFor');
    const fitSpy = vi.spyOn(companionDispatchModule, 'fitScreenContextStructuredLeg');
    const context = await buildTurnScreenContext(APP);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(context.pair.structured.leg).toBe('snapshot');
    if (context.pair.structured.leg !== 'snapshot') return;

    // The production leg really routes through the bridge facade.
    expect(bridgeSpy).toHaveBeenCalledWith(APP);

    // The leg handed to the fitter (the production projection boundary) carries
    // ONLY `{ appId, components }` — never the bridge's `catalogue` / `observeOnly`
    // protocol data.
    const fitLeg = fitSpy.mock.calls[0]?.[0];
    expect(fitLeg?.leg).toBe('snapshot');
    if (fitLeg === undefined || fitLeg.leg !== 'snapshot') return;
    expect(Object.keys(fitLeg.snapshot).sort()).toEqual(['appId', 'components']);
    expect(Object.prototype.hasOwnProperty.call(fitLeg.snapshot, 'catalogue')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(fitLeg.snapshot, 'observeOnly')).toBe(false);
    expect(JSON.stringify(fitLeg.snapshot)).toBe(
      JSON.stringify({ appId: APP, components: preChangeComponents }),
    );

    // The FINAL pair carries the same two members — never a catalogue/observeOnly key.
    const legSnapshot = context.pair.structured.snapshot;
    expect(Object.keys(legSnapshot).sort()).toEqual(['appId', 'components']);
    expect(Object.prototype.hasOwnProperty.call(legSnapshot, 'catalogue')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(legSnapshot, 'observeOnly')).toBe(false);

    expect(readAppSnapshot(APP)).toEqual({ appId: APP, components: preChangeComponents });
    expect(JSON.stringify(legSnapshot)).toBe(
      JSON.stringify({ appId: APP, components: preChangeComponents }),
    );

    // Byte-identical serialized snapshot against the pre-change projection.
    const serialized = serializeSnapshot(legSnapshot, context.pair.structured.truncated);
    expect(serialized).toBe(
      serializeSnapshot({ appId: APP, components: preChangeComponents }, false),
    );
    expect(serialized).not.toContain('catalogue');
    expect(serialized).not.toContain('observeOnly');
  });

  it('excludes a hidden/secret entry from the screen-context snapshot', async () => {
    const APP = 'qa3466-st3-hidden';
    const components: readonly AgentSurfaceComponent[] = [
      { ref: 'visible', component: 'application', label: 'Visible', value: 'shown', actions: [] },
      { ref: 'hidden', component: 'application', label: 'Hidden control', value: 'h-secret', hidden: true, actions: [] },
      { ref: 'secret', component: 'application', label: 'Secret control', value: 's-secret', secret: true, actions: [] },
      {
        ref: 'both',
        component: 'application',
        label: 'Both control',
        value: 'b-secret',
        hidden: true,
        secret: true,
        actions: [],
      },
    ];
    registerApplication(new StubFeature(APP, 'Wireframe', 'Draw wireframes.'));
    registerAppAgent(APP, { components: () => components });
    mountAppRoot(APP);

    const context = await buildTurnScreenContext(APP);
    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(context.pair.structured.leg).toBe('snapshot');
    if (context.pair.structured.leg !== 'snapshot') return;

    expect(context.pair.structured.snapshot.components).toEqual([
      { ref: 'visible', component: 'application', label: 'Visible', value: 'shown', actions: [] },
    ]);
    const serialized = serializeSnapshot(
      context.pair.structured.snapshot,
      context.pair.structured.truncated,
    );
    expect(serialized).not.toContain('Hidden control');
    expect(serialized).not.toContain('Secret control');
    expect(serialized).not.toContain('h-secret');
    expect(serialized).not.toContain('s-secret');
    expect(serialized).not.toContain('b-secret');
    // The bridge observation is the filtered source the projection carries.
    expect(agentBridgeModule.agentBridgeFor(APP).snapshot()?.components).toEqual(
      context.pair.structured.snapshot.components,
    );
  });

  it('preserves the null gap: no app source keeps the same absent reading, never an error', async () => {
    const APP = 'qa3466-st3-nosource';
    registerApplication(new StubFeature(APP, 'Wireframe', 'Draw wireframes.'));
    mountAppRoot(APP);
    // Deliberately NO registerAppAgent: the bridge snapshot is the shipped `null`.
    expect(agentBridgeModule.agentBridgeFor(APP).snapshot()).toBeNull();

    const context = await buildTurnScreenContext(APP);

    // Pre-change behaviour for a mounted app with no snapshot source: the
    // outline-projection fallback — a context, never a throw or a refusal.
    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(context.pair.structured.leg).toBe('outline-projection');
  });

  it('an EMPTY component list is a reading — the snapshot leg, not a fallback', async () => {
    const APP = 'qa3466-st3-empty';
    registerApplication(new StubFeature(APP, 'Wireframe', 'Draw wireframes.'));
    registerAppAgent(APP, { components: () => [] });
    mountAppRoot(APP);

    const context = await buildTurnScreenContext(APP);
    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(context.pair.structured.leg).toBe('snapshot');
    if (context.pair.structured.leg !== 'snapshot') return;
    expect(context.pair.structured.truncated).toBe(false);
    expect(context.pair.structured.snapshot.components).toEqual([]);
    expect(JSON.stringify(context.pair.structured.snapshot)).toBe(
      JSON.stringify({ appId: APP, components: [] }),
    );
  });
});

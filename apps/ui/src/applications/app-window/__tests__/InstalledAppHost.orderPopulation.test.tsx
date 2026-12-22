/**
 * Spec #3564 ST-8 — the installed host route registers the installed-order
 * population on mount (R-2.2, R-2.4, R-3.1, R-3.3; round 3).
 *
 * The installed host window (`?view=installed-app&id=<id>`, host identity
 * `installed-<id>`) is the ACTIVE order host while Fredo is hosted there, so
 * the per-webview order-classification registry it classifies a run against
 * must be populated from the ONE installed-order population wire
 * (`useInstalledOrderPopulation()` — mount hydration → `readInstalledOrderPopulation`
 * → `registerInstalledOrderSurface`). Before this pin the route only hydrated
 * the installed-apps store, so every installed-target run in the host window
 * classified `unknown` → `refused-unknown` and the shipped refusal rendered
 * instead of the confirmation dialog.
 *
 * | Reading | Pre-fix (inactive control) | Post-fix |
 * |---|---|---|
 * | `readOrderSurface('qa3564-relay')` | `null` | carries `relay.mark` |
 * | `classifyOrder(...,'relay.mark').risk` | `'unknown'` | `'changing'` |
 * | `readOrderCoverage().installedPopulation` | `'not-observed'` | `'observed'` |
 * | `dispatchOrderSelection(...)` | `{kind:'refused', text:"I can't carry out that order in QA3564 Relay yet."}` | `{kind:'needs-confirmation'}` with `readOrderConfirmationRequest()?.run?.appId === 'qa3564-relay'` |
 *
 * The pin drives the REAL route (`InstalledAppHost`), the REAL installed-apps
 * store/client, the REAL population hook and the REAL order dispatcher through
 * a stubbed `adapterBridge` whose `invoke` answers `installed_apps_list` and
 * records every other command, and whose `emit` on
 * `fredo:installed-agent:request` delivers the shipped reply shape
 * (`fredo:installed-agent:reply`) carrying the manifest's `relay.mark`
 * declaration. The recorded IPC is asserted against the installed 8-entry
 * capability set's command names (`installed_apps_list` only) and the two
 * installed-agent event names — the R-3.1 no-widening proof at the unit level:
 * zero `installed_app_screen_rect` / `capture_target_region` / order-action
 * invokes.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';

import { adapterBridge } from '@/shared/utils/adapterBridge';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import type { InstalledAppEntry } from '@/shared/installed-apps/types';
import { resetInstalledAppsStoreForTests } from '@/shared/installed-apps/store';
import {
  readHostingWebviewId,
  resetHostingWebviewIdForTests,
} from '@/shared/window-system/windowIdentity';
import {
  classifyOrder,
  readOrderCoverage,
  readOrderSurface,
  resetInstalledOrderPopulationForTests,
  resetOrderSurfacesForTests,
} from '@/shared/order';
import { resetOrderExecutorsForTests } from '@/shared/order/orderClassification';
import { readOrderConfirmationRequest, resetOrderFlightForTests } from '@/shared/order/orderFlight';
import { resetOrderGrantsForTests } from '@/shared/order/confirmGate';
import { resetOrderUndoForTests } from '@/shared/order/orderUndo';
import { resetPlacementForTests, placeFredo } from '@/shared/placement/placementStore';
import {
  dispatchOrderSelection,
  resetOrderRunSelectionsForTests,
} from '@/shared/order/useOrderSkillDispatch';
import { resetCompanionSpeechForTests } from '@/shared/companion/companionSpeech';
import { resetCompanionComposerBridgeForTests } from '@/shared/companion/composerBridge';
import {
  INSTALLED_APP_FRAME_TESTID,
  INSTALLED_APP_HOST_ROOT_TESTID,
  InstalledAppHost,
} from '../InstalledAppHost';

const APP_ID = 'qa3564-relay';
const APP_NAME = 'QA3564 Relay';
const ACTION_ID = 'relay.mark';
const ACTION_LABEL = 'Mark the document';
// The manifest declaration's model-facing sentence (`build-relay-fixture.mjs:113-120`):
// the shipped reply's `orders` record carries it, and the ONE declarability rule
// requires a non-blank `description` on every declared action (`actionRisk.ts`
// `assertDeclarable`) — the wire shape, not a shorthand.
const ACTION_DESCRIPTION =
  'Set a marker inside the framed document so the companion can prove the act ran there.';
const HOST_IDENTITY = 'installed-qa3564-relay';

/** The installed-agent request/reply pair (mirrors `beacon.rs`). */
const REQUEST_EVENT = 'fredo:installed-agent:request';
const REPLY_EVENT = 'fredo:installed-agent:reply';

/**
 * The installed 8-entry named companion-host set's COMMAND names — the five
 * `allow-*` entries of `INSTALLED_CAPABILITY_PERMISSIONS`
 * (`apps/tauri/src-tauri/src/runtime/capability_guard.rs`); the three
 * `core:event:*` entries grant events, not commands. An `installed-<id>`
 * window may invoke these five commands and nothing else (R-3.1).
 */
const INSTALLED_EIGHT_ENTRY_COMMANDS = [
  'companion_binding_get',
  'companion_binding_teleport',
  'installed_apps_list',
  'llm_chat_with_status',
  'installed_app_invoke',
] as const;

interface InvokeCall {
  readonly command: string;
  readonly args?: Record<string, unknown>;
}

interface StubTransport {
  readonly invokes: InvokeCall[];
  readonly emits: string[];
  readonly listens: string[];
}

function entry(id: string, displayName: string): InstalledAppEntry {
  return {
    id,
    displayName,
    version: '1.0.0',
    enginesFredo: '>=0.1.0',
    installedAt: '2026-12-20T00:00:00Z',
    windowLabel: `installed-${id}`,
    state: 'working',
    mode: 'released',
    capabilities: { appId: id, declared: [], highRisk: [], consented: [] },
  } as InstalledAppEntry;
}

/**
 * Stub the bridge for the host route:
 *   - `invoke` answers `installed_apps_list` with the `qa3564-relay` entry and
 *     records EVERY call (the no-widening reading);
 *   - `listen` records the event and registers the handler;
 *   - `emit` records the event and, on `fredo:installed-agent:request`, answers
 *     `fredo:installed-agent:reply` on the NEXT microtask (the seam registers
 *     its listener a microtask before it emits, so a synchronous answer would
 *     race its own registration) with the shipped reply shape carrying the
 *     manifest's `relay.mark` declaration.
 */
function stubTransport(): StubTransport {
  const handlers = new Map<string, (payload: unknown) => void>();
  const invokes: InvokeCall[] = [];
  const emits: string[] = [];
  const listens: string[] = [];

  adapterBridge.setInvoke(async (command: string, args?: Record<string, unknown>) => {
    invokes.push({ command, args });
    if (command === 'installed_apps_list') return [entry(APP_ID, APP_NAME)];
    return undefined;
  });

  adapterBridge.setListen(async <T,>(event: string, handler: (payload: T) => void) => {
    listens.push(event);
    handlers.set(event, handler as (payload: unknown) => void);
    return () => {
      handlers.delete(event);
    };
  });

  adapterBridge.setEmit(async (event: string, payload?: unknown) => {
    emits.push(event);
    if (event !== REQUEST_EVENT) return;
    const request = payload as { requestId: string; appId: string };
    const reply = {
      requestId: request.requestId,
      ok: true,
      snapshot: { appId: APP_ID, components: [] },
      orders: [
        {
          id: ACTION_ID,
          label: ACTION_LABEL,
          description: ACTION_DESCRIPTION,
          risk: 'changing',
          undoable: true,
          args: [{ name: 'note', type: 'string', required: true }],
        },
      ],
    };
    queueMicrotask(() => {
      handlers.get(REPLY_EVENT)?.(reply);
    });
  });

  return { invokes, emits, listens };
}

function setSearch(search: string): void {
  window.history.replaceState({}, '', `/${search}`);
}

/**
 * Bounded wait for the mount's ONE population read to settle: the marker flips
 * to `'observed'` when the enumeration ran and completed (post-fix). Pre-fix the
 * marker never leaves `'not-observed'` — the wait returns at its bound and the
 * readings below record the defect state. Bounded, never a synchronous read
 * (G-156).
 */
async function waitForPopulationSettled(timeoutMs = 2000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (readOrderCoverage().installedPopulation === 'observed') return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function resetOrderState(): void {
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetInstalledOrderPopulationForTests();
  resetOrderFlightForTests();
  resetOrderGrantsForTests();
  resetOrderUndoForTests();
  resetPlacementForTests();
  resetOrderRunSelectionsForTests();
  resetCompanionSpeechForTests();
  resetCompanionComposerBridgeForTests();
}

beforeEach(() => {
  setSearch(`?view=installed-app&id=${APP_ID}`);
  resetHostingWebviewIdForTests();
  resetInstalledAppsStoreForTests();
  resetOrderState();
});

afterEach(() => {
  cleanup();
  adapterBridge.setInvoke(undefined as never);
  adapterBridge.setListen(undefined as never);
  adapterBridge.setEmit(undefined);
  resetHostingWebviewIdForTests();
  resetInstalledAppsStoreForTests();
  resetOrderState();
  setSearch('');
  vi.restoreAllMocks();
});

describe('InstalledAppHost — the installed host route registers the installed-order population on mount (Spec #3564 ST-8)', () => {
  it('inactive control first: the host window classifies relay.mark changing -> needs-confirmation once the mount populated the registry, and the same reads read the defect state with the population absent', async () => {
    const transport = stubTransport();

    // The route IS the installed host window: `?view=installed-app&id=qa3564-relay`
    // resolves the host identity `installed-qa3564-relay`.
    expect(readHostingWebviewId()).toBe(HOST_IDENTITY);

    const view = renderWithChakra(<InstalledAppHost />);
    expect(screen.getByTestId(INSTALLED_APP_HOST_ROOT_TESTID).getAttribute('data-app-id')).toBe(
      APP_ID,
    );
    expect(screen.getByTestId(INSTALLED_APP_FRAME_TESTID)).toBeTruthy();

    await waitForPopulationSettled();

    // The readings the pin asserts, logged BEFORE the assertions so the pre-fix
    // (red) run records the defect state it observed.
    const surfaceBefore = readOrderSurface(APP_ID);
    const riskBefore = classifyOrder(APP_ID, ACTION_ID).risk;
    const populationBefore = readOrderCoverage().installedPopulation;

    placeFredo(APP_ID, APP_NAME);
    const outcome = dispatchOrderSelection({ action: ACTION_ID, arguments: { note: 'alpha' } });
    const request = readOrderConfirmationRequest();
    console.info(
      `[ST-8 order population] host=${readHostingWebviewId()} ` +
        `surface=${surfaceBefore === null ? 'null' : surfaceBefore.actions.map((action) => action.id).join(',')} ` +
        `risk=${riskBefore} installedPopulation=${populationBefore} ` +
        `outcome=${outcome.kind} requestAppId=${request?.run?.appId ?? ''} ` +
        `invokes=${transport.invokes.map((call) => call.command).join(',')} ` +
        `emits=${transport.emits.join(',')} listens=${transport.listens.join(',')}`,
    );

    // Post-fix readings — the surface the mount registered through the ONE
    // population wire, the `changing` classification, the observed marker, and
    // the confirmation request the ST-6 host-window dialog renders.
    expect(readOrderSurface(APP_ID)?.actions.map((action) => action.id)).toContain(ACTION_ID);
    expect(classifyOrder(APP_ID, ACTION_ID).risk).toBe('changing');
    expect(readOrderCoverage().installedPopulation).toBe('observed');
    expect(outcome.kind).toBe('needs-confirmation');
    expect(request?.run?.appId).toBe(APP_ID);

    // R-3.1 no-widening at the unit level: every recorded invoke is in the
    // installed 8-entry set's command names — `installed_apps_list` ONLY (the
    // mount's one store refresh + the one enumeration listing) — and the events
    // are only the installed-agent request/reply pair. Zero screen-rect,
    // capture, or order-action invokes.
    const commands = transport.invokes.map((call) => call.command);
    expect(commands).toContain('installed_apps_list');
    for (const command of commands) {
      expect(INSTALLED_EIGHT_ENTRY_COMMANDS).toContain(command);
    }
    expect(new Set(commands)).toEqual(new Set(['installed_apps_list']));
    for (const forbidden of [
      'installed_app_screen_rect',
      'capture_target_region',
      'installed_app_invoke',
    ]) {
      expect(commands).not.toContain(forbidden);
    }
    expect(transport.invokes).toHaveLength(2);
    expect(transport.emits).toEqual([REQUEST_EVENT]);
    expect(transport.listens).toEqual([REPLY_EVENT]);

    // Inactive control (G-529): drop the populated registry and population and
    // the SAME reads read the defect state — null surface, `unknown` risk,
    // `'not-observed'` marker, and the shipped refusal sentence naming the app.
    // The pin therefore discriminates the fixed world from the unfixed one.
    resetOrderSurfacesForTests();
    resetInstalledOrderPopulationForTests();
    resetOrderFlightForTests();
    expect(readOrderSurface(APP_ID)).toBeNull();
    expect(classifyOrder(APP_ID, ACTION_ID).risk).toBe('unknown');
    expect(readOrderCoverage().installedPopulation).toBe('not-observed');
    expect(dispatchOrderSelection({ action: ACTION_ID, arguments: { note: 'alpha' } })).toEqual({
      kind: 'refused',
      text: "I can't carry out that order in QA3564 Relay yet.",
    });

    view.unmount();
  });
});

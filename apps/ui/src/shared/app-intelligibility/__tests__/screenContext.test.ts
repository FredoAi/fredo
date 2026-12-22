/**
 * `buildTurnScreenContext(appId, region?)` pins.
 *
 * Spec #3246 C2 (R-1.1, R-1.2, R-1.4, R-3.1, R-3.2) — the region modality; and
 * Spec #3290 ST-1 (REQ-1, REQ-3, REQ-4, REQ-7) — the structured leg is the app's
 * OWN component snapshot for a WHOLE-APP turn, the retained DOM projection for a
 * REGION turn, and the projection with a named fallback marker when this webview
 * holds no snapshot source for a mounted app.
 *
 * What is asserted, and why each half matters:
 *
 *   1. a region REALLY scopes the turn — the projection is restricted to it, the
 *      capture is cropped to its PHYSICAL sub-rect, and the pair + the receipt say
 *      so (and the receipt does NOT call it a fallback);
 *   2. a whole-app turn reads the snapshot — the receipt's leg value is `snapshot`
 *      and its counts/bytes/digest come from the same serialization the message
 *      carries;
 *   3. a whole-app turn with no snapshot source falls back and NAMES its app — the
 *      removal gate's only population, distinguishable from case 1 by scope alone;
 *   4. an app that exposes NO components still ANSWERS (`terminal`'s rule): an
 *      empty component list is a reading, never a null and never a refusal; and
 *   5. the screenshot leg is untouched: ONE capture per turn, same rect, same
 *      required member, typed `captureUnavailable` on null; and
 *   6. an INSTALLED turn READS the app's OWN snapshot through the shipped
 *      capability-scoped channel (Spec #3350 ST-5) — the installed tier is read,
 *      not exempted, and the retired outline arm no longer answers it.
 *
 * The agent seam's registry is module-scoped and persists across a file's tests,
 * so each concern here uses its OWN app id: a shared id would make these pins
 * depend on execution order (G-222).
 *
 * Every refusal is a TYPED reason and happens BEFORE any capture (R-1.4 / R-3.2):
 * a blind capture at a rectangle the app does not own is exactly what AC3 forbids,
 * so "no invoke happened" is part of each refusal's assertion.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { LuAppWindow } from 'react-icons/lu';

import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import { FredoApplicationClass } from '@/shared/classes/FredoApplicationClass';
import {
  replaceInstalledApp,
  resetInstalledAppsStoreForTests,
} from '@/shared/installed-apps/store';
import type { InstalledAppEntry } from '@/shared/installed-apps/types';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import { resetPlacementForTests } from '@/shared/placement/placementStore';
import { resetOrderSurfacesForTests } from '@/shared/order/actionRisk';
import {
  INSTALLED_SNAPSHOT_REPLY_EVENT,
  INSTALLED_SNAPSHOT_REQUEST_EVENT,
  INSTALLED_SNAPSHOT_TIMEOUT_MS,
  registerAppAgent,
  type AgentComponent,
  type AppSnapshot,
} from '@/shared/app-agent';

import { buildBoundTurnScreenContext, buildTurnScreenContext } from '../screenContext';
import type { BoundHostingReader, CompanionBinding } from '../companionBinding';
import type { HostingSnapshot } from '@/shared/app-agent/hosting';
import type { ScreenRegion } from '../regionSelection';
import { buildCompanionInjectionFacts } from '../injection';
import { companionScreenContextContent } from '@/shared/components/companion/companionDispatch';
import { serializeSnapshot, serializeStructuredLeg } from '../screenSnapshot';
import type { ScreenSnapshotPair } from '../screenSnapshot';
import { contentDigest, utf8ByteLength } from '../screenOutline';

/**
 * The LIVE receipt derivation (one place — the caller's `screenTurnExtras` shape):
 * everything the facts need must be on the pair this capsule returns. `appId` is
 * the target the caller resolved, exactly as production passes it.
 */
function factsFromPair(pair: ScreenSnapshotPair, appId = 'wireframe') {
  return buildCompanionInjectionFacts({
    appId,
    structured: pair.structured,
    screenshotPngBase64: pair.screenshotPngBase64,
    ...(pair.regionCaptureRect === undefined ? {} : { regionRect: pair.regionCaptureRect }),
  });
}

/** A component in the committed `AgentComponent` shape. */
function component(ref: string, label: string, value = ''): AgentComponent {
  return { ref, component: 'application', label, value, actions: [] };
}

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

function installedEntry(id: string, displayName: string, description: string): InstalledAppEntry {
  return {
    id,
    displayName,
    description,
    version: '1.0.0',
    enginesFredo: '>=0.0.0',
    installedAt: '2026-01-01T00:00:00Z',
    windowLabel: `installed-${id}`,
    state: 'working',
    capabilities: { appId: id, declared: [], highRisk: [], consented: [] },
  };
}

interface Call {
  readonly command: string;
  readonly args?: Record<string, unknown>;
}

/** Register an invoke stub that records calls and answers per-command. */
function stubInvoke(answers: Record<string, unknown>): Call[] {
  const calls: Call[] = [];
  adapterBridge.setInvoke(async (command, args) => {
    calls.push({ command, args });
    return answers[command];
  });
  return calls;
}

/**
 * Spec #3564 ST-5 — set THIS test's window identity (`main`, `installed-<id>`,
 * `app-<id>`, …). The identity is resolved once into a module-scoped cache, so the
 * cache is dropped after installing the label; the shared teardown resets it again.
 */
function useWindowLabel(label: string): void {
  vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue(label);
  resetHostingWebviewIdForTests();
}

/**
 * Mount the placed app's frame (400 × 300 at the viewport origin) with two named
 * controls: one in the top-left quarter, one at the far corner.
 */
function mountApp(
  appId = 'wireframe',
  html = `
  <button data-box="10,10,40,20">Left control</button>
  <button data-box="330,260,40,20">Corner control</button>
`,
): HTMLElement {
  document.body.innerHTML = `<div data-fredo-app-id="${appId}">${html}</div>`;
  const root = document.querySelector<HTMLElement>(`[data-fredo-app-id="${appId}"]`)!;
  root.getBoundingClientRect = () => domRect(0, 0, 400, 300);
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('[data-box]'))) {
    const [left, top, width, height] = (element.getAttribute('data-box') ?? '0,0,0,0')
      .split(',')
      .map(Number) as [number, number, number, number];
    element.getBoundingClientRect = () => domRect(left, top, width, height);
  }
  return root;
}

function domRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

/** The shipped CSS→physical recipe, re-applied here as the expected value. */
function physical(left: number, top: number, width: number, height: number) {
  const dpr = window.devicePixelRatio || 1;
  return {
    x: Math.round((window.screenX + left) * dpr),
    y: Math.round((window.screenY + top) * dpr),
    width: Math.round(width * dpr),
    height: Math.round(height * dpr),
  };
}

/** A region over the top-left quarter of the app frame. */
const TOP_LEFT: ScreenRegion = { x: 0, y: 0, width: 120, height: 80 };

/**
 * The app ids this file uses. Each concern gets its OWN id because the agent seam's
 * registry is module-scoped: a shared id would make one pin's registration leak
 * into another's reading (G-222).
 */
const SNAPSHOT_APP = 'wireframe';
const EMPTY_SNAPSHOT_APP = 'wireframe-empty-snapshot';
const FALLBACK_APP = 'wireframe-no-source';
const REGION_APP = 'wireframe-region';
/** An INSTALLED app (Spec #3350 ST-5) — its own webview, never mounted here. */
const INSTALLED_SNAPSHOT_APP = 'qa3350-installed-snapshot';

beforeEach(() => {
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  resetPlacementForTests();
  resetOrderSurfacesForTests();
  // Spec #3564 ST-5 — every test starts from the shipped `main` identity.
  resetHostingWebviewIdForTests();
  for (const id of [SNAPSHOT_APP, EMPTY_SNAPSHOT_APP, FALLBACK_APP, REGION_APP]) {
    registerApplication(new StubFeature(id, 'Wireframe', 'Draw wireframes.'));
  }
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetHostingWebviewIdForTests();
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  document.body.innerHTML = '';
});

describe('buildTurnScreenContext — a whole-app turn reads the app snapshot (#3290 ST-1)', () => {
  it('carries the SNAPSHOT leg: no region keys, the live components, one capture', async () => {
    mountApp(SNAPSHOT_APP);
    registerAppAgent(SNAPSHOT_APP, {
      components: () => [component('w-1', 'Left control'), component('w-2', 'Corner control')],
    });
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext(SNAPSHOT_APP);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;

    // The pair: the snapshot arm, and NO region keys (G-413).
    expect(context.pair.structured.leg).toBe('snapshot');
    expect(Object.prototype.hasOwnProperty.call(context.pair, 'region')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(context.pair, 'regionCaptureRect')).toBe(false);

    // The receipt: the leg value, the count, the byte size and the digest all
    // derive from the SAME serialization the message carries.
    const facts = factsFromPair(context.pair);
    expect(facts.structuredLegSource).toBe('snapshot');
    expect(facts.snapshotComponentCount).toBe(2);
    const serialized =
      context.pair.structured.leg === 'snapshot'
        ? serializeSnapshot(context.pair.structured.snapshot, context.pair.structured.truncated)
        : '';
    expect(facts.snapshotBytes).toBe(utf8ByteLength(serialized));
    expect(facts.snapshotDigest).toBe(contentDigest(serialized));
    expect(facts.snapshotTruncated).toBe(false);
    // NOT a fallback turn, and a whole-app scope.
    expect(facts.fellBackForAppId).toBe('');
    expect(facts.regionScope).toBe('app');
    expect(Object.prototype.hasOwnProperty.call(facts, 'regionRect')).toBe(false);

    // One capture, at the app's own whole rect.
    expect(calls).toEqual([
      { command: 'capture_target_region', args: { rect: physical(0, 0, 400, 300) } },
    ]);

    // The ONE screen-context message carries the SNAPSHOT leg and no REGION line.
    const content = companionScreenContextContent({
      screen: context.pair,
      description: context.description,
    });
    expect(content).not.toBeNull();
    expect(content).not.toContain('REGION:');
    expect(content).toContain('SNAPSHOT: ');
    expect(content).toContain('Left control');
    expect(content).toContain('Corner control');
    expect(content).not.toContain('OUTLINE: ');
  });

  it('a changed component set moves the digest (freshness is observable)', async () => {
    mountApp(SNAPSHOT_APP);
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    registerAppAgent(SNAPSHOT_APP, { components: () => [component('w-1', 'Left control')] });
    const first = await buildTurnScreenContext(SNAPSHOT_APP);
    if (first.kind !== 'context') throw new Error('expected a context');

    registerAppAgent(SNAPSHOT_APP, {
      components: () => [component('w-1', 'Left control'), component('w-2', 'Inserted')],
    });
    const second = await buildTurnScreenContext(SNAPSHOT_APP);
    if (second.kind !== 'context') throw new Error('expected a context');

    const before = factsFromPair(first.pair);
    const after = factsFromPair(second.pair);
    expect(after.snapshotComponentCount).toBeGreaterThan(before.snapshotComponentCount);
    expect(after.snapshotDigest).not.toBe(before.snapshotDigest);
    // Every turn captures again — never a cached screenshot.
    expect(calls).toHaveLength(2);
  });

  it('ANSWERS with zero components — an empty list is a reading, never a refusal', async () => {
    // `terminal`'s rule (Q-17/F-48): `agentComponents() → []` is a REAL reading.
    // This is the regression that matters most: flipping it to `unavailable` would
    // convert a turn that works today into a user-visible refusal.
    mountApp(EMPTY_SNAPSHOT_APP);
    registerAppAgent(EMPTY_SNAPSHOT_APP, { components: () => [] });
    stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext(EMPTY_SNAPSHOT_APP);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(context.pair.structured.leg).toBe('snapshot');

    const facts = factsFromPair(context.pair);
    expect(facts.structuredLegSource).toBe('snapshot');
    expect(facts.snapshotComponentCount).toBe(0);
    expect(facts.snapshotTruncated).toBe(false);
    expect(facts.fellBackForAppId).toBe('');
  });

  it('does not consult the focus guard at all (a whole-app turn is the shipped read)', async () => {
    mountApp(SNAPSHOT_APP);
    registerAppAgent(SNAPSHOT_APP, { components: () => [component('w-1', 'Left control')] });
    vi.mocked(document.hasFocus).mockReturnValue(false);
    stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext(SNAPSHOT_APP);
    expect(context.kind).toBe('context');
  });
});

describe('buildTurnScreenContext — the FALLBACK arm is named (#3290 REQ-4)', () => {
  it('falls back to the projection and NAMES the app when no snapshot source exists', async () => {
    // Registered in the app registry (so a description resolves and the frame is
    // mounted) but NEVER registered with the agent seam — the only shape that falls
    // back on the main-webview leg.
    mountApp(FALLBACK_APP);
    stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext(FALLBACK_APP);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(context.pair.structured.leg).toBe('outline-projection');

    const facts = factsFromPair(context.pair, FALLBACK_APP);
    expect(facts.structuredLegSource).toBe('outline-projection');
    // The gate's population: a WHOLE-APP turn that fell back names its app.
    expect(facts.fellBackForAppId).toBe(FALLBACK_APP);
    expect(facts.regionScope).toBe('app');
    // The snapshot block reads its REAL zeroes — which is only readable beside the
    // leg value (a `0` without the leg says nothing).
    expect(facts.snapshotComponentCount).toBe(0);
    expect(facts.snapshotBytes).toBe(0);
    expect(facts.snapshotDigest).toBe('');
    expect(facts.snapshotTruncated).toBe(false);
  });
});

describe('buildTurnScreenContext — an installed turn READS the snapshot (#3350 ST-5)', () => {
  /** The installed app's HOST-resolved window rect (physical px). */
  const INSTALLED_RECT = { x: 120, y: 240, width: 640, height: 480 };

  /** The producer's shipped shape: identity + label, `value: ""` / `actions: []`. */
  function installedSnapshot(): AppSnapshot {
    return {
      appId: INSTALLED_SNAPSHOT_APP,
      components: [
        {
          ref: 'installed-canvas',
          component: 'application',
          label: 'Canvas',
          value: '',
          actions: [],
        },
      ],
    };
  }

  /**
   * The installed-agent transport: capture the reply handler and answer the
   * request with `reply` (or stay silent for `null` — the timeout path).
   */
  function stubInstalledTransport(reply: AppSnapshot | null): { readonly events: string[] } {
    const handlers = new Map<string, (payload: unknown) => void>();
    const events: string[] = [];
    vi.spyOn(adapterBridge, 'listen').mockImplementation(
      async (event: string, onEvent: (payload: unknown) => void) => {
        handlers.set(event, onEvent);
        return () => {};
      },
    );
    vi.spyOn(adapterBridge, 'emit').mockImplementation(async (event: string, payload?: unknown) => {
      events.push(event);
      if (event !== INSTALLED_SNAPSHOT_REQUEST_EVENT || reply === null) return;
      const request = payload as { requestId: string };
      handlers.get(INSTALLED_SNAPSHOT_REPLY_EVENT)?.({
        requestId: request.requestId,
        ok: true,
        snapshot: reply,
      });
    });
    return { events };
  }

  it('carries the SNAPSHOT leg read through the installed channel (A1)', async () => {
    replaceInstalledApp(
      installedEntry(INSTALLED_SNAPSHOT_APP, 'Installed Fixture', 'Runs in its own window.'),
    );
    const transport = stubInstalledTransport(installedSnapshot());
    const calls = stubInvoke({
      installed_app_screen_rect: INSTALLED_RECT,
      capture_target_region: 'PNG',
    });

    const context = await buildTurnScreenContext(INSTALLED_SNAPSHOT_APP);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;

    // REQ-1 — the app's OWN snapshot, never a projection of a DOM this webview
    // cannot see. A1's content assertion is identity + label (the producer ships
    // `value: ""` / `actions: []`).
    expect(context.pair.structured.leg).toBe('snapshot');
    if (context.pair.structured.leg !== 'snapshot') return;
    expect(context.pair.structured.snapshot.appId).toBe(INSTALLED_SNAPSHOT_APP);
    expect(
      context.pair.structured.snapshot.components.map((entry) => [entry.ref, entry.label]),
    ).toEqual([['installed-canvas', 'Canvas']]);

    // The serialized leg carries `components` and NO `nodes` — the shape the
    // retired outline arm produced (see the reddening control below).
    const serialized = serializeStructuredLeg(context.pair.structured);
    expect(serialized).toContain('"components"');
    expect(serialized).not.toContain('"nodes"');

    // REQ-2 — the receipt names the leg and its size/digest, untruncated.
    const facts = factsFromPair(context.pair, INSTALLED_SNAPSHOT_APP);
    expect(facts.structuredLegSource).toBe('snapshot');
    expect(facts.snapshotComponentCount).toBeGreaterThanOrEqual(1);
    expect(facts.snapshotBytes).toBeGreaterThan(0);
    expect(facts.snapshotDigest).not.toBe('');
    expect(facts.snapshotTruncated).toBe(false);
    // READ, not exempted: an installed turn did not fall back.
    expect(facts.fellBackForAppId).toBe('');
    expect(facts.regionScope).toBe('app');

    // The request really rode the capability-scoped channel.
    expect(transport.events).toContain(INSTALLED_SNAPSHOT_REQUEST_EVENT);

    // ONE capture, at the HOST-resolved installed window rect.
    expect(calls).toEqual([
      { command: 'installed_app_screen_rect', args: { appId: INSTALLED_SNAPSHOT_APP } },
      { command: 'capture_target_region', args: { rect: INSTALLED_RECT } },
    ]);

    // The ONE screen-context message carries the snapshot leg, not an outline.
    const content = companionScreenContextContent({
      screen: context.pair,
      description: context.description,
    });
    expect(content).toContain('SNAPSHOT: ');
    expect(content).toContain('Canvas');
    expect(content).not.toContain('OUTLINE: ');
  });

  it('REDDENING CONTROL — the retired outline arm has no seam to answer on', async () => {
    // The installed tier used to be read through a SECOND, parallel channel: a
    // request/reply event pair carrying a `{ nodes, truncated }` outline. Under
    // the pre-ST-5 implementation a reply on that channel produced a whole-app
    // `outline-projection` leg (serialized as `nodes`, with NO `components`).
    //
    // Spec #3350 ST-6 DELETED that pair (and its module), so this control cannot
    // name its events — naming them would be the retirement the absence check
    // forbids. It asserts the PROPERTY that makes the old arm unreachable
    // instead: the composition registers EXACTLY ONE listener and emits EXACTLY
    // ONE request, both on the surviving agent channel. A second read transport
    // would appear here as a second key or a second event.
    replaceInstalledApp(
      installedEntry(INSTALLED_SNAPSHOT_APP, 'Installed Fixture', 'Runs in its own window.'),
    );
    const calls = stubInvoke({
      installed_app_screen_rect: INSTALLED_RECT,
      capture_target_region: 'PNG',
    });

    const handlers = new Map<string, (payload: unknown) => void>();
    const events: string[] = [];
    vi.spyOn(adapterBridge, 'listen').mockImplementation(
      async (event: string, onEvent: (payload: unknown) => void) => {
        handlers.set(event, onEvent);
        return () => {};
      },
    );
    vi.spyOn(adapterBridge, 'emit').mockImplementation(async (event: string) => {
      events.push(event);
    });

    vi.useFakeTimers();
    const pending = buildTurnScreenContext(INSTALLED_SNAPSHOT_APP);
    // Let the installed read's reply window register, then let it elapse.
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(INSTALLED_SNAPSHOT_TIMEOUT_MS);
    const context = await pending;

    // EXACTLY ONE channel is listened on — the surviving agent reply — and
    // EXACTLY ONE request is emitted — the surviving agent request.
    expect([...handlers.keys()]).toEqual([INSTALLED_SNAPSHOT_REPLY_EVENT]);
    expect(events).toEqual([INSTALLED_SNAPSHOT_REQUEST_EVENT]);

    // Pre-ST-5 this was `{kind:'context'}` with an `outline-projection` leg whose
    // serialization carried `nodes` and no `components`. It is the typed gap now.
    expect(context).toEqual({
      kind: 'unavailable',
      appId: INSTALLED_SNAPSHOT_APP,
      reason: 'beaconUnavailable',
    });
    // Refused BEFORE any capture — never a blind turn against unread pixels.
    expect(calls).toEqual([]);
  });
});

describe('buildTurnScreenContext — a region scopes the turn (R-1.1)', () => {
  it('restricts the projection, crops the capture, and does NOT mark a fallback', async () => {
    mountApp(REGION_APP);
    // A snapshot source exists AND the turn is region-scoped: the projection still
    // wins, because a component snapshot cannot answer "inside the rectangle".
    registerAppAgent(REGION_APP, { components: () => [component('w-1', 'Left control')] });
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext(REGION_APP, TOP_LEFT);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;

    // The projection leg: only the control inside the region.
    expect(context.pair.structured.leg).toBe('outline-projection');
    if (context.pair.structured.leg !== 'outline-projection') return;
    expect(context.pair.structured.outline.nodes.map((node) => node.name)).toEqual([
      'Left control',
    ]);
    // The pair carries the region (CSS) and the PHYSICAL sub-rect it captured.
    expect(context.pair.region).toEqual(TOP_LEFT);
    expect(context.pair.regionCaptureRect).toEqual(physical(0, 0, 120, 80));

    // The receipt: scope + the physical rectangle, and — the load-bearing half — a
    // REGION turn did NOT fall back, so it can never inflate the removal gate.
    const facts = factsFromPair(context.pair);
    expect(facts.regionScope).toBe('region');
    expect(facts.regionRect).toEqual(physical(0, 0, 120, 80));
    expect(facts.structuredLegSource).toBe('outline-projection');
    expect(facts.fellBackForAppId).toBe('');

    // ONE capture, cropped to the region — never a whole-app read beside it.
    expect(calls).toEqual([
      { command: 'capture_target_region', args: { rect: physical(0, 0, 120, 80) } },
    ]);

    // The ONE screen-context message names the region before the projection.
    const content = companionScreenContextContent({
      screen: context.pair,
      description: context.description,
    });
    expect(content).not.toBeNull();
    expect(content).toContain('REGION: 0,0,120,80 (CSS px, viewport-relative;');
    expect(content?.indexOf('REGION:')).toBeLessThan(content?.indexOf('OUTLINE:') ?? -1);
    expect(content).toContain('Left control');
    expect(content).not.toContain('Corner control');
  });

  it('maps the region inside the app frame, not the viewport (R-3.1)', async () => {
    // A frame that is OFFSET inside the window: a viewport-anchored mapping would
    // land the rect outside the app's own physical rectangle.
    registerApplication(new StubFeature('wireframe-offset', 'Wireframe', 'Draw wireframes.'));
    document.body.innerHTML = `
      <div data-fredo-app-id="wireframe-offset">
        <button data-box="240,140,40,20">Left control</button>
      </div>
    `;
    const root = document.querySelector<HTMLElement>('[data-fredo-app-id="wireframe-offset"]')!;
    root.getBoundingClientRect = () => domRect(200, 100, 400, 300);
    const button = root.querySelector<HTMLElement>('[data-box]')!;
    button.getBoundingClientRect = () => domRect(240, 140, 40, 20);

    const calls = stubInvoke({ capture_target_region: 'PNG' });
    const region: ScreenRegion = { x: 200, y: 100, width: 120, height: 80 };

    const context = await buildTurnScreenContext('wireframe-offset', region);
    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;

    // Frame origin (200,100) CSS → the app's own physical origin; the region's
    // offset INSIDE that frame is what is added.
    const expected = physical(200, 100, 120, 80);
    expect(factsFromPair(context.pair).regionRect).toEqual(expected);
    expect(calls[0]?.args).toEqual({ rect: expected });
    expect(context.pair.structured.leg).toBe('outline-projection');
    if (context.pair.structured.leg !== 'outline-projection') return;
    expect(context.pair.structured.outline.nodes.map((node) => node.name)).toEqual([
      'Left control',
    ]);
  });
});

describe('buildTurnScreenContext — typed region refusals, before any capture (R-1.4 / R-3.2)', () => {
  it('refuses an installed app with `regionUnsupported` and captures nothing', async () => {
    replaceInstalledApp(
      installedEntry('qa3246-installed', 'Installed Fixture', 'Runs in its own window.'),
    );
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext('qa3246-installed', TOP_LEFT);
    expect(context).toEqual({
      kind: 'unavailable',
      appId: 'qa3246-installed',
      reason: 'regionUnsupported',
    });
    expect(calls).toEqual([]);
  });

  it('refuses an unmounted app with `regionUnavailable` and captures nothing', async () => {
    // The app is registered but its frame is NOT mounted in this webview.
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext(SNAPSHOT_APP, TOP_LEFT);
    expect(context).toEqual({
      kind: 'unavailable',
      appId: SNAPSHOT_APP,
      reason: 'regionUnavailable',
    });
    expect(calls).toEqual([]);
  });

  it('refuses an unfocused target with `regionUnavailable` and captures nothing', async () => {
    mountApp(REGION_APP);
    vi.mocked(document.hasFocus).mockReturnValue(false);
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext(REGION_APP, TOP_LEFT);
    expect(context).toEqual({
      kind: 'unavailable',
      appId: REGION_APP,
      reason: 'regionUnavailable',
    });
    expect(calls).toEqual([]);
  });

  it('refuses an unknown app with `unknownApp` (the shipped first check)', async () => {
    const calls = stubInvoke({ capture_target_region: 'PNG' });
    const context = await buildTurnScreenContext('ghost', TOP_LEFT);
    expect(context).toEqual({ kind: 'unavailable', appId: 'ghost', reason: 'unknownApp' });
    expect(calls).toEqual([]);
  });

  it('refuses (typed) when the host capture produced nothing — never a region without its rect', async () => {
    mountApp(REGION_APP);
    stubInvoke({ capture_target_region: undefined });

    const context = await buildTurnScreenContext(REGION_APP, TOP_LEFT);
    expect(context).toEqual({
      kind: 'unavailable',
      appId: REGION_APP,
      reason: 'captureUnavailable',
    });
  });

  it('refuses a SNAPSHOT turn whose capture produced nothing (the screenshot leg is required)', async () => {
    // REQ-7 / Q-13: a snapshot without a screenshot is unrepresentable — the typed
    // refusal at the composition seam is what enforces it.
    mountApp(SNAPSHOT_APP);
    registerAppAgent(SNAPSHOT_APP, { components: () => [component('w-1', 'Left control')] });
    stubInvoke({ capture_target_region: undefined });

    const context = await buildTurnScreenContext(SNAPSHOT_APP);
    expect(context).toEqual({
      kind: 'unavailable',
      appId: SNAPSHOT_APP,
      reason: 'captureUnavailable',
    });
  });
});

describe('buildBoundTurnScreenContext — the binding is read as a WHOLE (#3350 ST-7)', () => {
  const BOUND_APP = 'qa3350-bound';
  /** The bound window: this app's OWN installed webview. */
  const BOUND: CompanionBinding = { appId: BOUND_APP, hostingId: `installed-${BOUND_APP}` };
  /** A DIFFERENT window of the SAME app — the sibling a defective read would take. */
  const SIBLING: CompanionBinding = { appId: BOUND_APP, hostingId: 'main' };
  /** The host-resolved installed window rect (physical px). */
  const BOUND_RECT = { x: 200, y: 120, width: 500, height: 400 };

  function boundSnapshot(label: string): AppSnapshot {
    return {
      appId: BOUND_APP,
      components: [
        { ref: `bound-${label}`, component: 'application', label, value: '', actions: [] },
      ],
    };
  }

  /**
   * A reader over a fixed row set that selects by `hostingId` — the same selection
   * `PRODUCTION_BOUND_READER` performs — and records every binding it was asked
   * about. A bound row absent + a sibling row non-null is the vanished world.
   */
  function rowsReader(rows: readonly HostingSnapshot[]): {
    readonly reader: BoundHostingReader;
    readonly calls: CompanionBinding[];
  } {
    const calls: CompanionBinding[] = [];
    const reader: BoundHostingReader = {
      async read(binding) {
        calls.push(binding);
        return rows.find((row) => row.hostingId === binding.hostingId)?.snapshot ?? null;
      },
    };
    return { reader, calls };
  }

  beforeEach(() => {
    replaceInstalledApp(
      installedEntry(BOUND_APP, 'Bound Fixture', 'Runs in its own window.'),
    );
  });

  it('reads the BOUND hosting and captures fresh — the leg is the bound snapshot', async () => {
    const bound = boundSnapshot('Bound Canvas');
    const { reader, calls } = rowsReader([
      { hostingId: 'main', appId: BOUND_APP, snapshot: boundSnapshot('Sibling Canvas') },
      { hostingId: BOUND.hostingId, appId: BOUND_APP, snapshot: bound },
    ]);
    const invokes = stubInvoke({
      installed_app_screen_rect: BOUND_RECT,
      capture_target_region: 'PNG',
    });

    const context = await buildBoundTurnScreenContext(BOUND, undefined, reader);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;

    // REQ-3 — the leg is the BOUND hosting's snapshot, never a projection and
    // never the sibling's. (The fitter re-materializes the leg, so compare
    // STRUCTURALLY — the content must be the bound snapshot's, byte for byte.)
    expect(context.pair.structured.leg).toBe('snapshot');
    if (context.pair.structured.leg !== 'snapshot') return;
    expect(context.pair.structured.snapshot).toStrictEqual(bound);

    // The reader was asked EXACTLY once, with the whole binding verbatim.
    expect(calls).toEqual([BOUND]);

    // The screenshot leg is untouched: ONE fresh capture at the host-resolved rect.
    expect(invokes).toEqual([
      { command: 'installed_app_screen_rect', args: { appId: BOUND_APP } },
      { command: 'capture_target_region', args: { rect: BOUND_RECT } },
    ]);
  });

  it('a BOUND built-in app in its OWN window resolves the rect from the HOST by hostingId (Spec #3293 round 2, ITEM 2)', async () => {
    // A built-in app rendered in its own `app-<id>` window: this document holds NO
    // frame for it, so the DOM recipe cannot describe it. The binding's hostingId
    // is what makes the rect resolvable — the AC-4 gap this round closes.
    const APP = 'qa3293-bound-window';
    registerApplication(new StubFeature(APP, 'Bound Window', 'Renders in its own window.'));
    const binding: CompanionBinding = { appId: APP, hostingId: `app-${APP}` };
    const HOST_RECT = { x: 640, y: 80, width: 900, height: 600 };
    const bound: AppSnapshot = {
      appId: APP,
      components: [component('bound-canvas', 'Bound Canvas')],
    };
    const { reader, calls } = rowsReader([
      { hostingId: binding.hostingId, appId: APP, snapshot: bound },
    ]);
    const invokes = stubInvoke({
      hosting_screen_rect: HOST_RECT,
      capture_target_region: 'PNG',
    });

    const context = await buildBoundTurnScreenContext(binding, undefined, reader);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(calls).toEqual([binding]);
    // The BOUNDING's hostingId reaches the host geometry read, and the capture uses
    // exactly that rect — never a rect derived from THIS document.
    expect(invokes).toEqual([
      { command: 'hosting_screen_rect', args: { hostingId: `app-${APP}` } },
      { command: 'capture_target_region', args: { rect: HOST_RECT } },
    ]);
  });

  it('refuses a PARTIAL key with `boundTargetPartial` — ZERO reader calls, ZERO capture calls', async () => {
    const { reader, calls } = rowsReader([
      { hostingId: 'main', appId: BOUND_APP, snapshot: boundSnapshot('Sibling Canvas') },
    ]);
    const invokes = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildBoundTurnScreenContext(
      { appId: BOUND_APP, hostingId: '' } as CompanionBinding,
      undefined,
      reader,
    );

    // REQ-4 — the observable reason is `boundTargetPartial`, not the seam's
    // internal `partialBinding` kind.
    expect(context).toEqual({
      kind: 'unavailable',
      appId: BOUND_APP,
      reason: 'boundTargetPartial',
    });
    // Refused BEFORE any read and BEFORE any capture.
    expect(calls).toEqual([]);
    expect(invokes).toEqual([]);
  });

  it('refuses a VANISHED instance with `boundInstanceGone` — no sibling read, no capture', async () => {
    // The bound row is ABSENT; the sibling row IS non-null. A substitution would
    // produce a `context` — the two readings are distinguishable by construction.
    const { reader, calls } = rowsReader([
      { hostingId: 'main', appId: BOUND_APP, snapshot: boundSnapshot('Sibling Is Live') },
    ]);
    const invokes = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildBoundTurnScreenContext(BOUND, undefined, reader);

    // REQ-5 — the typed loss, naming the app.
    expect(context).toEqual({
      kind: 'unavailable',
      appId: BOUND_APP,
      reason: 'boundInstanceGone',
    });
    // The reader was asked about the BOUND hosting ONLY — never the live sibling.
    expect(calls).toEqual([BOUND]);
    expect(calls.some((call) => call.hostingId === SIBLING.hostingId)).toBe(false);
    // Nothing was captured against a target that could not be read.
    expect(invokes).toEqual([]);
  });

  // ── Spec #3564 ST-5 — the installed host window's snapshot-only turn ────────

  it('INACTIVE CONTROL → GREEN: in the installed host window the bound installed turn skips capture — snapshot leg + empty screenshot sentinel, ZERO capture invokes', async () => {
    // Pre-fix this world returned `{kind:'unavailable', reason:'captureUnavailable'}`
    // and invoked `installed_app_screen_rect` + `capture_target_region`; the
    // installed-* host window holds neither command (R-3.1 forbids widening its
    // eight-entry set). Post-fix the snapshot leg IS the pair, the screenshot leg
    // is the empty-string sentinel, and neither command is touched.
    useWindowLabel(BOUND.hostingId);
    const bound = boundSnapshot('Bound Canvas');
    const { reader, calls } = rowsReader([
      { hostingId: 'main', appId: BOUND_APP, snapshot: boundSnapshot('Sibling Canvas') },
      { hostingId: BOUND.hostingId, appId: BOUND_APP, snapshot: bound },
    ]);
    // The ACL-refusal world: both capture commands settle `null`/refused in the
    // installed host window, so a pre-fix turn returned `captureUnavailable`.
    const invokes = stubInvoke({});

    const context = await buildBoundTurnScreenContext(BOUND, undefined, reader);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;

    // The structured leg is unchanged: the BOUND hosting's snapshot (never the
    // sibling, never a projection).
    expect(context.pair.structured.leg).toBe('snapshot');
    if (context.pair.structured.leg !== 'snapshot') return;
    expect(context.pair.structured.snapshot).toStrictEqual(bound);
    expect(calls).toEqual([BOUND]);
    // The screenshot leg is the empty-string sentinel — NOT a capture result.
    expect(context.pair.screenshotPngBase64).toBe('');
    // ZERO capture invokes: neither the rect read nor the capture command ran.
    expect(invokes).toEqual([]);

    // The receipt the production `screenTurnExtras` derives from this pair.
    const facts = buildCompanionInjectionFacts({
      appId: BOUND_APP,
      structured: context.pair.structured,
      screenshotPngBase64: context.pair.screenshotPngBase64,
      boundHostingId: BOUND.hostingId,
    });
    expect(facts.screenshotBytes).toBe(0);
    expect(facts.screenshotDigest).toBe(contentDigest(''));
    expect(facts.structuredLegSource).toBe('snapshot');
    expect(facts.snapshotComponentCount).toBe(1);
    expect(facts.snapshotBytes).toBeGreaterThan(0);
    expect(facts.snapshotDigest).not.toBe('');
    expect(facts.fellBackForAppId).toBe('');
    expect(facts.boundHostingId).toBe(BOUND.hostingId);
  });

  it('GREEN-GREEN CONTROL: the same bound installed turn in `main` still invokes both capture commands and returns the PNG', async () => {
    // The skip predicate is scoped to the installed host window; the main-window
    // turn is the right-today behaviour and stays byte-identical.
    const bound = boundSnapshot('Bound Canvas');
    const { reader } = rowsReader([
      { hostingId: BOUND.hostingId, appId: BOUND_APP, snapshot: bound },
    ]);
    const invokes = stubInvoke({
      installed_app_screen_rect: BOUND_RECT,
      capture_target_region: 'PNG',
    });

    const context = await buildBoundTurnScreenContext(BOUND, undefined, reader);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(context.pair.screenshotPngBase64).toBe('PNG');
    expect(invokes).toEqual([
      { command: 'installed_app_screen_rect', args: { appId: BOUND_APP } },
      { command: 'capture_target_region', args: { rect: BOUND_RECT } },
    ]);
  });
});

describe('buildTurnScreenContext — the installed host window keeps the snapshot leg without capture (#3564 ST-5)', () => {
  const HOST_APP = 'qa3564-installed-host';
  const HOST_LABEL = `installed-${HOST_APP}`;
  const HOST_RECT = { x: 80, y: 160, width: 720, height: 540 };

  function hostSnapshot(): AppSnapshot {
    return {
      appId: HOST_APP,
      components: [component('host-canvas', 'Host Canvas')],
    };
  }

  /** The installed-agent transport: answer the request with `reply`. */
  function stubInstalledTransport(reply: AppSnapshot | null): { readonly events: string[] } {
    const handlers = new Map<string, (payload: unknown) => void>();
    const events: string[] = [];
    vi.spyOn(adapterBridge, 'listen').mockImplementation(
      async (event: string, onEvent: (payload: unknown) => void) => {
        handlers.set(event, onEvent);
        return () => {};
      },
    );
    vi.spyOn(adapterBridge, 'emit').mockImplementation(async (event: string, payload?: unknown) => {
      events.push(event);
      if (event !== INSTALLED_SNAPSHOT_REQUEST_EVENT || reply === null) return;
      const request = payload as { requestId: string };
      handlers.get(INSTALLED_SNAPSHOT_REPLY_EVENT)?.({
        requestId: request.requestId,
        ok: true,
        snapshot: reply,
      });
    });
    return { events };
  }

  it('INACTIVE CONTROL → GREEN: an unbound installed turn in the installed host window skips capture — snapshot leg + empty screenshot sentinel, ZERO capture invokes', async () => {
    replaceInstalledApp(
      installedEntry(HOST_APP, 'Installed Host Fixture', 'Runs in its own window.'),
    );
    useWindowLabel(HOST_LABEL);
    const transport = stubInstalledTransport(hostSnapshot());
    // The ACL-refusal world: both capture commands settle `null`/refused in the
    // installed host window, so a pre-fix turn returned `captureUnavailable`.
    const calls = stubInvoke({});

    const context = await buildTurnScreenContext(HOST_APP);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(context.pair.structured.leg).toBe('snapshot');
    if (context.pair.structured.leg !== 'snapshot') return;
    expect(context.pair.structured.snapshot.appId).toBe(HOST_APP);
    expect(context.pair.screenshotPngBase64).toBe('');
    // The snapshot was REALLY read (the capability-scoped channel ran) and the
    // capture seam was NEVER invoked.
    expect(transport.events).toContain(INSTALLED_SNAPSHOT_REQUEST_EVENT);
    expect(calls).toEqual([]);

    const facts = factsFromPair(context.pair, HOST_APP);
    expect(facts.screenshotBytes).toBe(0);
    expect(facts.screenshotDigest).toBe(contentDigest(''));
    expect(facts.structuredLegSource).toBe('snapshot');
    expect(facts.snapshotComponentCount).toBe(1);
    expect(facts.snapshotBytes).toBeGreaterThan(0);
    expect(facts.snapshotDigest).not.toBe('');
    expect(facts.fellBackForAppId).toBe('');
  });

  it('GREEN-GREEN CONTROL: a BUILT-IN target in the installed host window still captures (the skip needs installed origin)', async () => {
    // The predicate is not "any turn in the installed host window": a built-in
    // origin keeps the shipped capture leg.
    useWindowLabel(HOST_LABEL);
    mountApp(SNAPSHOT_APP);
    registerAppAgent(SNAPSHOT_APP, { components: () => [component('w-1', 'Left control')] });
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext(SNAPSHOT_APP);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;
    expect(context.pair.screenshotPngBase64).toBe('PNG');
    expect(calls).toEqual([
      { command: 'capture_target_region', args: { rect: physical(0, 0, 400, 300) } },
    ]);
  });

  it('GREEN-GREEN CONTROL: a REGION turn for an installed app in the installed host window still refuses `regionUnsupported` before any read or capture', async () => {
    replaceInstalledApp(
      installedEntry(HOST_APP, 'Installed Host Fixture', 'Runs in its own window.'),
    );
    useWindowLabel(HOST_LABEL);
    const calls = stubInvoke({
      installed_app_screen_rect: HOST_RECT,
      capture_target_region: 'PNG',
    });

    const context = await buildTurnScreenContext(HOST_APP, TOP_LEFT);

    expect(context).toEqual({
      kind: 'unavailable',
      appId: HOST_APP,
      reason: 'regionUnsupported',
    });
    expect(calls).toEqual([]);
  });
});

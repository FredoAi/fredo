/**
 * Spec #3246 C2 — `buildTurnScreenContext(appId, region?)` pins (R-1.1, R-1.2,
 * R-1.4, R-3.1, R-3.2).
 *
 * Two things are asserted, and they are the two halves the region modality rests
 * on:
 *
 *   1. a region REALLY scopes the turn — the outline is restricted to it, the
 *      capture is cropped to its PHYSICAL sub-rect, and the pair + the receipt say
 *      so; and
 *   2. the WHOLE-APP turn is untouched — no `region` key, no `regionRect` key, the
 *      same outline bytes and the same capture call as the shipped path (R-1.2).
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
import { resetPlacementForTests } from '@/shared/placement/placementStore';
import { resetOrderSurfacesForTests } from '@/shared/order/actionRisk';

import { buildTurnScreenContext } from '../screenContext';
import type { ScreenRegion } from '../regionSelection';
import { buildCompanionInjectionFacts } from '../injection';
import { companionScreenContextContent } from '@/shared/components/companion/companionDispatch';
import type { ScreenPair } from '../screenOutline';

/**
 * The LIVE receipt derivation (one place — the caller's `screenTurnExtras` shape):
 * everything the facts need must be on the pair this capsule returns.
 */
function factsFromPair(pair: ScreenPair) {
  return buildCompanionInjectionFacts({
    appId: 'wireframe',
    outline: pair.outline,
    screenshotPngBase64: pair.screenshotPngBase64,
    ...(pair.regionCaptureRect === undefined ? {} : { regionRect: pair.regionCaptureRect }),
  });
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
 * Mount the placed app's frame (400 × 300 at the viewport origin) with two named
 * controls: one in the top-left quarter, one at the far corner.
 */
function mountApp(html = `
  <button data-box="10,10,40,20">Left control</button>
  <button data-box="330,260,40,20">Corner control</button>
`): HTMLElement {
  document.body.innerHTML = `<div data-fredo-app-id="wireframe">${html}</div>`;
  const root = document.querySelector<HTMLElement>('[data-fredo-app-id="wireframe"]')!;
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

beforeEach(() => {
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  resetPlacementForTests();
  resetOrderSurfacesForTests();
  registerApplication(new StubFeature('wireframe', 'Wireframe', 'Draw wireframes.'));
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  document.body.innerHTML = '';
});

describe('buildTurnScreenContext — the whole-app turn is unchanged (R-1.2)', () => {
  it('has NO region key, NO regionRect key, and captures the whole app rect ONCE', async () => {
    mountApp();
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext('wireframe');

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;

    expect(Object.prototype.hasOwnProperty.call(context.pair, 'region')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(context.pair, 'regionCaptureRect')).toBe(false);
    expect(context.pair.outline.nodes.map((node) => node.name)).toEqual([
      'Left control',
      'Corner control',
    ]);

    // The facts: a real `app` scope, and the regionRect key ABSENT (G-413) —
    // derived from exactly the pair this capsule returned.
    const facts = factsFromPair(context.pair);
    expect(facts.regionScope).toBe('app');
    expect(Object.prototype.hasOwnProperty.call(facts, 'regionRect')).toBe(false);

    // One capture, at the app's own whole rect — the shipped path.
    expect(calls).toEqual([
      { command: 'capture_target_region', args: { rect: physical(0, 0, 400, 300) } },
    ]);

    // The ONE screen-context message carries no REGION line.
    const content = companionScreenContextContent({
      screen: context.pair,
      description: context.description,
    });
    expect(content).not.toBeNull();
    expect(content).not.toContain('REGION:');
    expect(content).toContain('Left control');
    expect(content).toContain('Corner control');
  });

  it('does not consult the focus guard at all (a whole-app turn is the shipped read)', async () => {
    mountApp();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext('wireframe');
    expect(context.kind).toBe('context');
  });
});

describe('buildTurnScreenContext — a region scopes the turn (R-1.1)', () => {
  it('restricts the outline, crops the capture, and reports the region on pair + receipt', async () => {
    mountApp();
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext('wireframe', TOP_LEFT);

    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;

    // The outline leg: only the control inside the region.
    expect(context.pair.outline.nodes.map((node) => node.name)).toEqual(['Left control']);
    // The pair carries the region (CSS) and the PHYSICAL sub-rect it captured.
    expect(context.pair.region).toEqual(TOP_LEFT);
    expect(context.pair.regionCaptureRect).toEqual(physical(0, 0, 120, 80));

    // The receipt: scope + the physical rectangle, derived from the pair alone.
    const facts = factsFromPair(context.pair);
    expect(facts.regionScope).toBe('region');
    expect(facts.regionRect).toEqual(physical(0, 0, 120, 80));

    // ONE capture, cropped to the region — never a whole-app read beside it.
    expect(calls).toEqual([
      { command: 'capture_target_region', args: { rect: physical(0, 0, 120, 80) } },
    ]);

    // The ONE screen-context message names the region before the outline.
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
    document.body.innerHTML = `
      <div data-fredo-app-id="wireframe">
        <button data-box="240,140,40,20">Left control</button>
      </div>
    `;
    const root = document.querySelector<HTMLElement>('[data-fredo-app-id="wireframe"]')!;
    root.getBoundingClientRect = () => domRect(200, 100, 400, 300);
    const button = root.querySelector<HTMLElement>('[data-box]')!;
    button.getBoundingClientRect = () => domRect(240, 140, 40, 20);

    const calls = stubInvoke({ capture_target_region: 'PNG' });
    const region: ScreenRegion = { x: 200, y: 100, width: 120, height: 80 };

    const context = await buildTurnScreenContext('wireframe', region);
    expect(context.kind).toBe('context');
    if (context.kind !== 'context') return;

    // Frame origin (200,100) CSS → the app's own physical origin; the region's
    // offset INSIDE that frame is what is added.
    const expected = physical(200, 100, 120, 80);
    expect(factsFromPair(context.pair).regionRect).toEqual(expected);
    expect(calls[0]?.args).toEqual({ rect: expected });
    expect(context.pair.outline.nodes.map((node) => node.name)).toEqual(['Left control']);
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

    const context = await buildTurnScreenContext('wireframe', TOP_LEFT);
    expect(context).toEqual({
      kind: 'unavailable',
      appId: 'wireframe',
      reason: 'regionUnavailable',
    });
    expect(calls).toEqual([]);
  });

  it('refuses an unfocused target with `regionUnavailable` and captures nothing', async () => {
    mountApp();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    const calls = stubInvoke({ capture_target_region: 'PNG' });

    const context = await buildTurnScreenContext('wireframe', TOP_LEFT);
    expect(context).toEqual({
      kind: 'unavailable',
      appId: 'wireframe',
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
    mountApp();
    stubInvoke({ capture_target_region: undefined });

    const context = await buildTurnScreenContext('wireframe', TOP_LEFT);
    expect(context).toEqual({
      kind: 'unavailable',
      appId: 'wireframe',
      reason: 'captureUnavailable',
    });
  });
});

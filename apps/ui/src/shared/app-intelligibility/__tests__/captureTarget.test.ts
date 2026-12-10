/**
 * Spec #3244 ST-3 — the frontend capture call (R-2b / R-3a).
 *
 * Pins the ONE capture seam's contract:
 *   - a built-in target's rect is derived from the DOM with the shipped recipe;
 *   - an installed target's rect comes from the HOST (`installed_app_screen_rect`);
 *   - both converge on `capture_target_region`, FRESH on every call; and
 *   - an unknown id / a not-open installed app is a typed `null`, never a wrong
 *     capture and never a throw.
 *
 * The branch is on the app's ORIGIN, never its id — a per-app branch would make
 * AC-2's "no per-app enablement" false.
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

import { CAPTURE_SEAM_TIMEOUT_MS, captureTargetRegion } from '../captureTarget';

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

/** Mount an in-window app root whose rect is `left/top/width/height` CSS px. */
function mountInWindowRoot(
  appId: string,
  geometry: { left: number; top: number; width: number; height: number },
): HTMLElement {
  const root = document.createElement('div');
  root.setAttribute('data-fredo-app-id', appId);
  root.getBoundingClientRect = () =>
    ({
      left: geometry.left,
      top: geometry.top,
      width: geometry.width,
      height: geometry.height,
      right: geometry.left + geometry.width,
      bottom: geometry.top + geometry.height,
      x: geometry.left,
      y: geometry.top,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(root);
  return root;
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

beforeEach(() => {
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
});

afterEach(() => {
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  document.body.innerHTML = '';
});

describe('captureTargetRegion — target rect resolution (R-2b)', () => {
  it('derives an in-window built-in rect from the DOM and captures it', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    mountInWindowRoot('terminal', { left: 10, top: 20, width: 200, height: 100 });
    const calls = stubInvoke({ capture_target_region: 'BASE64' });

    const result = await captureTargetRegion('terminal');

    expect(calls).toEqual([
      { command: 'capture_target_region', args: { rect: physical(10, 20, 200, 100) } },
    ]);
    expect(result).toEqual({ screenshotPngBase64: 'BASE64' });
  });

  it('resolves an installed-app rect from the HOST, then captures it', async () => {
    replaceInstalledApp(installedEntry('dev-example-tools', 'Example Tools', 'A helpful tool.'));
    const calls = stubInvoke({
      installed_app_screen_rect: { x: 100, y: 200, width: 900, height: 600 },
      capture_target_region: 'SHOT',
    });

    const result = await captureTargetRegion('dev-example-tools');

    expect(calls.map((call) => call.command)).toEqual([
      'installed_app_screen_rect',
      'capture_target_region',
    ]);
    expect(calls[0]!.args).toEqual({ appId: 'dev-example-tools' });
    expect(calls[1]!.args).toEqual({ rect: { x: 100, y: 200, width: 900, height: 600 } });
    expect(result).toEqual({ screenshotPngBase64: 'SHOT' });
  });
});

describe('captureTargetRegion — typed "nothing to capture" (R-2c)', () => {
  it('returns null for an unknown app id and never invokes a command', async () => {
    const calls = stubInvoke({});
    expect(await captureTargetRegion('ghost')).toBeNull();
    expect(calls).toEqual([]);
  });

  it('returns null when an installed app is not open (the host reports no rect)', async () => {
    replaceInstalledApp(installedEntry('dev-example-tools', 'Example Tools', 'A helpful tool.'));
    const calls = stubInvoke({ installed_app_screen_rect: null });

    expect(await captureTargetRegion('dev-example-tools')).toBeNull();
    expect(calls.map((call) => call.command)).toEqual(['installed_app_screen_rect']);
  });

  it('returns null when the in-window root is not mounted (e.g. own-window built-in)', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    const calls = stubInvoke({ capture_target_region: 'BASE64' });

    expect(await captureTargetRegion('terminal')).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe('captureTargetRegion — freshness (R-3a)', () => {
  it('captures FRESH on every call, reflecting the current rect — never a cache', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    const root = mountInWindowRoot('terminal', { left: 0, top: 0, width: 100, height: 50 });

    const rects: unknown[] = [];
    let shot = 0;
    adapterBridge.setInvoke(async (command, args) => {
      if (command === 'capture_target_region') {
        rects.push(args?.rect);
        return `SHOT${++shot}`;
      }
      return undefined;
    });

    const first = await captureTargetRegion('terminal');
    // A visible screen change moves the target between the two turns.
    root.getBoundingClientRect = () =>
      ({
        left: 40,
        top: 0,
        width: 100,
        height: 50,
        right: 140,
        bottom: 50,
        x: 40,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    const second = await captureTargetRegion('terminal');

    expect(rects).toEqual([physical(0, 0, 100, 50), physical(40, 0, 100, 50)]);
    expect(first).toEqual({ screenshotPngBase64: 'SHOT1' });
    expect(second).toEqual({ screenshotPngBase64: 'SHOT2' });
  });
});

describe("captureTargetRegion — the BOUND window's rect (Spec #3293 round 2, ITEM 2)", () => {
  const HOST_RECT = { x: 640, y: 80, width: 900, height: 600 };

  it('resolves a built-in app with NO in-window root from the HOST by hostingId', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    const calls = stubInvoke({ hosting_screen_rect: HOST_RECT, capture_target_region: 'SHOT' });

    const result = await captureTargetRegion('terminal', undefined, 'app-terminal');

    expect(calls.map((call) => call.command)).toEqual([
      'hosting_screen_rect',
      'capture_target_region',
    ]);
    expect(calls[0]!.args).toEqual({ hostingId: 'app-terminal' });
    expect(calls[1]!.args).toEqual({ rect: HOST_RECT });
    expect(result).toEqual({ screenshotPngBase64: 'SHOT' });
  });

  it('keeps the shipped DOM recipe FIRST: an in-window root wins over a supplied hostingId', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    mountInWindowRoot('terminal', { left: 10, top: 20, width: 200, height: 100 });
    const calls = stubInvoke({ hosting_screen_rect: HOST_RECT, capture_target_region: 'SHOT' });

    await captureTargetRegion('terminal', undefined, 'app-terminal');

    // Exactly ONE command: the shipped DOM-derived capture, no host geometry read.
    expect(calls).toEqual([
      { command: 'capture_target_region', args: { rect: physical(10, 20, 200, 100) } },
    ]);
  });

  it('stays a typed null when no hosting is supplied and no root is mounted', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    const calls = stubInvoke({ hosting_screen_rect: HOST_RECT, capture_target_region: 'SHOT' });

    expect(await captureTargetRegion('terminal')).toBeNull();
    expect(calls).toEqual([]);
  });

  it('a hosting window that is gone (host reports no rect) is a typed null, no capture', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    const calls = stubInvoke({ hosting_screen_rect: null, capture_target_region: 'SHOT' });

    expect(await captureTargetRegion('terminal', undefined, 'app-terminal')).toBeNull();
    expect(calls.map((call) => call.command)).toEqual(['hosting_screen_rect']);
  });
});

describe('captureTargetRegion — the BOUNDED await (Spec #3293 round 2, ITEM 1)', () => {
  let infoSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('a capture seam that NEVER settles is bounded to null — the submit path cannot park', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    mountInWindowRoot('terminal', { left: 0, top: 0, width: 100, height: 50 });
    adapterBridge.setInvoke(() => new Promise<never>(() => {}));

    vi.useFakeTimers();
    const pending = captureTargetRegion('terminal');
    await vi.advanceTimersByTimeAsync(CAPTURE_SEAM_TIMEOUT_MS);

    // The typed "nothing to capture" — NOT a promise left pending.
    expect(await pending).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
    // The before/after trace names the sub-mechanism (the round's instrument).
    expect(infoSpy).toHaveBeenCalledWith(
      expect.stringContaining('capture_target_region → awaiting'),
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('capture_target_region → PENDING'),
    );
  });

  it('a capture seam that REJECTS settles as null with the fault logged — never a throw', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    mountInWindowRoot('terminal', { left: 0, top: 0, width: 100, height: 50 });
    const fault = new Error('No monitor found containing (0, 0)');
    adapterBridge.setInvoke(async (command) => {
      if (command === 'capture_target_region') throw fault;
      return undefined;
    });

    await expect(captureTargetRegion('terminal')).resolves.toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('capture_target_region → REJECTED'),
      fault,
    );
  });

  it('a never-settling HOST geometry read is bounded too (installed + bound built-in)', async () => {
    replaceInstalledApp(installedEntry('dev-example-tools', 'Example Tools', 'A helpful tool.'));
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    adapterBridge.setInvoke(() => new Promise<never>(() => {}));

    vi.useFakeTimers();
    const installed = captureTargetRegion('dev-example-tools');
    const bound = captureTargetRegion('terminal', undefined, 'app-terminal');
    await vi.advanceTimersByTimeAsync(CAPTURE_SEAM_TIMEOUT_MS);

    expect(await installed).toBeNull();
    expect(await bound).toBeNull();
  });
});

describe('captureTargetRegion — a REGION crops the capture (Spec #3246 R-1.1 / R-3.1)', () => {
  it('captures the PHYSICAL sub-rect of the app frame and reports it back', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    mountInWindowRoot('terminal', { left: 10, top: 20, width: 200, height: 100 });
    const calls = stubInvoke({ capture_target_region: 'BASE64' });

    // A region INSIDE the app's CSS frame: (10,20) origin + (20,10) offset.
    const result = await captureTargetRegion('terminal', {
      x: 30,
      y: 30,
      width: 100,
      height: 50,
    });

    const expected = physical(30, 30, 100, 50);
    expect(calls).toEqual([{ command: 'capture_target_region', args: { rect: expected } }]);
    // The physical rect the capture used is REPORTED, not discarded (R-2.3 needs it).
    expect(result).toEqual({ screenshotPngBase64: 'BASE64', regionRect: expected });
  });

  it('never leaves the placed app frame — the clamped region cannot describe another window', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    mountInWindowRoot('terminal', { left: 100, top: 100, width: 200, height: 100 });
    const calls = stubInvoke({ capture_target_region: 'BASE64' });

    // A region the caller (wrongly) placed partly outside the frame: the physical
    // rect is still clamped inside the app's own rectangle by construction.
    const result = await captureTargetRegion('terminal', {
      x: 50,
      y: 50,
      width: 300,
      height: 300,
    });

    const captured = calls[0]?.args?.rect as { x: number; y: number; width: number; height: number };
    const frame = physical(100, 100, 200, 100);
    expect(captured.x).toBeGreaterThanOrEqual(frame.x);
    expect(captured.y).toBeGreaterThanOrEqual(frame.y);
    expect(captured.x + captured.width).toBeLessThanOrEqual(frame.x + frame.width);
    expect(captured.y + captured.height).toBeLessThanOrEqual(frame.y + frame.height);
    expect(result?.regionRect).toEqual(captured);
  });

  it('returns null (typed) for an INSTALLED app — no host-webview gesture can reach it', async () => {
    replaceInstalledApp(installedEntry('dev-example-tools', 'Example Tools', 'A helpful tool.'));
    const calls = stubInvoke({ capture_target_region: 'SHOT' });

    expect(
      await captureTargetRegion('dev-example-tools', { x: 0, y: 0, width: 100, height: 100 }),
    ).toBeNull();
    expect(calls).toEqual([]);
  });

  it('returns null (typed) when the app root is not mounted', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    const calls = stubInvoke({ capture_target_region: 'SHOT' });

    expect(await captureTargetRegion('terminal', { x: 0, y: 0, width: 100, height: 100 })).toBeNull();
    expect(calls).toEqual([]);
  });

  it('the whole-app call is unchanged: no regionRect key and the whole rect (R-1.2)', async () => {
    registerApplication(new StubFeature('terminal', 'Terminal', 'Run shell commands.'));
    mountInWindowRoot('terminal', { left: 10, top: 20, width: 200, height: 100 });
    const calls = stubInvoke({ capture_target_region: 'BASE64' });

    const result = await captureTargetRegion('terminal');

    expect(calls).toEqual([
      { command: 'capture_target_region', args: { rect: physical(10, 20, 200, 100) } },
    ]);
    expect(result).toEqual({ screenshotPngBase64: 'BASE64' });
    expect(Object.prototype.hasOwnProperty.call(result ?? {}, 'regionRect')).toBe(false);
  });
});

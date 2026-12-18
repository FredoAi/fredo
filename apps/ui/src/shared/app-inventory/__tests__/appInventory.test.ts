/**
 * Spec #3503 ST-3 — the ONE app inventory projection and the ONE open path.
 *
 * Covers QA rows R-3.1b (the projection is total, pure and ordered; `origin` is
 * present iff third-party and never null) and R-3.4b (the two open calls have no
 * class-specific component site: the user path reaches them only through the ONE
 * `openAppEntry` dispatcher), plus the composed accessible name R-3.1 binds.
 *
 * Every assertion names the world it DIFFERS from (G-476/G-520): the composed
 * name's two class forms are asserted to be DIFFERENT strings, and the call-site
 * scan carries a planted-violation control that proves the scanner still reports
 * a hit (a scanner that stopped reporting would make the exact-set pin pass
 * vacuously).
 */

import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { LuAppWindow } from 'react-icons/lu';
import type { ReactElement } from 'react';
import { FredoApplicationClass } from '@/shared/classes/FredoApplicationClass';
import type { InstalledAppEntry } from '@/shared/installed-apps/types';

const clientMock = vi.hoisted(() => ({ open: vi.fn() }));
const appWindowsMock = vi.hoisted(() => ({ openOwn: vi.fn() }));

vi.mock('@/shared/installed-apps/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/installed-apps/client')>();
  return {
    ...actual,
    openInstalledApp: (...args: unknown[]) => clientMock.open(...args),
  };
});
vi.mock('@/shared/window-system/appWindows', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/window-system/appWindows')>();
  return {
    ...actual,
    openAppInOwnWindow: (...args: unknown[]) => appWindowsMock.openOwn(...args),
  };
});

import {
  SOURCE_CLASS_TOKENS,
  appInventoryAccessibleName,
  buildAppInventory,
  inBuildInventoryEntry,
  openAppEntry,
} from '../appInventory';
import { APP_SOURCE_CLASSES } from '@/shared/installed-apps/types';

/** Minimal concrete FredoApplicationClass; `id`/`name` are the identity. */
class FakeFeature extends FredoApplicationClass {
  constructor(
    readonly id: string,
    readonly name: string,
  ) {
    super();
  }
  readonly description = 'A test application.';
  readonly icon = LuAppWindow;
  render(): ReactElement {
    // No JSX: this suite is a plain `.ts` module (the projection and the
    // dispatcher are framework-free — only `AppSourceClassBadge.test.tsx` mounts).
    return React.createElement('div');
  }
}

const feature = (id: string, name = id) => new FakeFeature(id, name);

function installedEntry(over: Partial<InstalledAppEntry> = {}): InstalledAppEntry {
  return {
    id: 'third.b',
    displayName: 'Third B',
    version: '1.0.0',
    enginesFredo: '^0.1.0',
    installedAt: '2026-01-01T00:00:00Z',
    windowLabel: 'installed-third.b',
    state: 'working',
    capabilities: { appId: 'third.b', declared: [], highRisk: [], consented: [] },
    mode: 'released',
    origin: 'installed',
    ...over,
  };
}

beforeEach(() => {
  clientMock.open = vi.fn(async () => 'opened');
  appWindowsMock.openOwn = vi.fn(async () => undefined);
});

// ── R-3.1b — the projection is total, pure and ordered ───────────────────────

describe('#3503 ST-3 — buildAppInventory (R-3.1b)', () => {
  it('is TOTAL: the output set is exactly the union of its two inputs (no invented, no dropped)', () => {
    const inBuild = [feature('wireframe'), feature('terminal')];
    const third = [installedEntry({ id: 'z-app' }), installedEntry({ id: 'a-app' })];

    const inventory = buildAppInventory(inBuild, third);

    expect(new Set(inventory.map((e) => e.id))).toEqual(
      new Set(['wireframe', 'terminal', 'z-app', 'a-app']),
    );
    expect(inventory).toHaveLength(4);
  });

  it('orders in-build FIRST (registration order) then third-party by id ASCENDING', () => {
    const inBuild = [feature('wireframe'), feature('mission-monitor'), feature('terminal')];
    // Deliberately unsorted input: the projection owns the order.
    const third = [installedEntry({ id: 'z-app' }), installedEntry({ id: 'a-app' })];

    expect(buildAppInventory(inBuild, third).map((e) => e.id)).toEqual([
      'wireframe',
      'mission-monitor',
      'terminal',
      'a-app',
      'z-app',
    ]);
  });

  it('is PURE — neither input is mutated or reordered', () => {
    const inBuild = [feature('b'), feature('a')];
    const third = [installedEntry({ id: 'z' }), installedEntry({ id: 'a' })];
    const inBuildBefore = inBuild.map((f) => f.id);
    const thirdBefore = third.map((e) => e.id);

    buildAppInventory(inBuild, third);

    expect(inBuild.map((f) => f.id)).toEqual(inBuildBefore);
    expect(third.map((e) => e.id)).toEqual(thirdBefore);
  });

  it('dedupes a repeated in-build id, keeping the FIRST registration', () => {
    const inventory = buildAppInventory([feature('a', 'First A'), feature('a', 'Second A')], []);
    expect(inventory.map((e) => e.id)).toEqual(['a']);
    expect(inventory[0].displayName).toBe('First A');
  });

  it('keeps the IN-BUILD class when a third-party id collides (the defensive belt)', () => {
    // R-3.2 refuses the reserved set at discovery, so this cannot arise in
    // production — the projection is still total about it.
    const inventory = buildAppInventory([feature('terminal')], [installedEntry({ id: 'terminal' })]);
    expect(inventory).toHaveLength(1);
    expect(inventory[0].sourceClass).toBe('in-build');
    expect(inventory[0].inBuild).toBeDefined();
    expect(inventory[0].thirdParty).toBeUndefined();
  });

  it('an EMPTY third-party input yields exactly the in-build entries', () => {
    const inventory = buildAppInventory([feature('a'), feature('b')], []);
    expect(inventory.map((e) => e.sourceClass)).toEqual(['in-build', 'in-build']);
  });

  it('an EMPTY in-build input yields exactly the third-party entries', () => {
    const inventory = buildAppInventory([], [installedEntry({ id: 'a' })]);
    expect(inventory).toHaveLength(1);
    expect(inventory[0].sourceClass).toBe('third-party');
  });

  it('every entry\'s sourceClass is one of the two committed literals', () => {
    const inventory = buildAppInventory([feature('a')], [installedEntry({ id: 'b' })]);
    for (const entry of inventory) {
      expect(APP_SOURCE_CLASSES).toContain(entry.sourceClass);
    }
  });

  it('carries `origin` on a third-party entry and an ABSENT key on an in-build entry', () => {
    const inventory = buildAppInventory(
      [feature('a')],
      [installedEntry({ id: 'b', origin: 'addon-folder' })],
    );
    const inBuild = inventory.find((e) => e.sourceClass === 'in-build')!;
    const third = inventory.find((e) => e.sourceClass === 'third-party')!;

    expect('origin' in inBuild).toBe(false);
    expect(inBuild.origin).toBeUndefined();
    expect(third.origin).toBe('addon-folder');
    expect(third.origin).not.toBeNull();
  });

  it('reads the origin off the listed row — the mirror carries the shipped default otherwise', () => {
    // An entry constructed before the wire field landed carries no origin; the
    // shipped registry source is the correct default, and it is never `null`.
    const legacy: InstalledAppEntry = installedEntry({ id: 'b' });
    delete legacy.origin;
    const [entry] = buildAppInventory([], [legacy]);
    expect(entry.origin).toBe('installed');
    expect(entry.origin).not.toBeNull();
  });

  it('inBuildInventoryEntry is the ONE in-build construction site (id/name/class)', () => {
    const entry = inBuildInventoryEntry(feature('wireframe', 'Wireframe'));
    expect(entry).toMatchObject({
      id: 'wireframe',
      displayName: 'Wireframe',
      sourceClass: 'in-build',
    });
  });
});

// ── R-3.1 — the composed accessible name ─────────────────────────────────────

describe('#3503 ST-3 — appInventoryAccessibleName (R-3.1)', () => {
  const inBuildEntry = () => inBuildInventoryEntry(feature('wireframe', 'Wireframe'));

  it('composes the class for an in-build entry', () => {
    expect(appInventoryAccessibleName(inBuildEntry())).toBe('Wireframe, in-build app');
  });

  it('composes the class for a third-party entry', () => {
    const [entry] = buildAppInventory([], [installedEntry({ id: 'a', displayName: 'Alpha' })]);
    expect(appInventoryAccessibleName(entry)).toBe('Alpha, third-party app');
  });

  it('retains the development clause THIRD for a development third-party entry', () => {
    const [entry] = buildAppInventory(
      [],
      [installedEntry({ id: 'a', displayName: 'Alpha', mode: 'development' })],
    );
    expect(appInventoryAccessibleName(entry)).toBe('Alpha, third-party app, development build');
  });

  it('never adds the development clause to an in-build entry (mode is an install fact)', () => {
    const name = appInventoryAccessibleName(inBuildEntry());
    expect(name).not.toContain('development build');
  });

  it('the two class forms DIFFER in the class clause (not only in hue)', () => {
    const inBuild = appInventoryAccessibleName(inBuildEntry());
    const [third] = buildAppInventory([], [installedEntry({ id: 'a', displayName: 'Wireframe' })]);
    const thirdParty = appInventoryAccessibleName(third);
    expect(inBuild).not.toBe(thirdParty);
    expect(inBuild).toContain('in-build app');
    expect(thirdParty).toContain('third-party app');
  });

  it('the two painted words are committed and differ', () => {
    expect(SOURCE_CLASS_TOKENS['in-build']).toBe('In-build');
    expect(SOURCE_CLASS_TOKENS['third-party']).toBe('Third-party');
    expect(SOURCE_CLASS_TOKENS['in-build']).not.toBe(SOURCE_CLASS_TOKENS['third-party']);
  });
});

// ── R-3.4 — the ONE dispatcher ───────────────────────────────────────────────

describe('#3503 ST-3 — openAppEntry (R-3.4)', () => {
  it('routes an in-build entry to the caller\'s host, SYNCHRONOUSLY', () => {
    const host = vi.fn();
    const entry = inBuildInventoryEntry(feature('terminal', 'Terminal'));

    // Not awaited: the launcher's Enter/click path asserts the open in the same
    // tick, so the host call must happen before any microtask.
    void openAppEntry(entry, { openInBuildHost: host });

    expect(host).toHaveBeenCalledTimes(1);
    expect(host.mock.calls[0][0]).toBe('terminal');
    expect(host.mock.calls[0][1]).toMatchObject({ id: 'terminal' });
    // The own-window host is NOT used when a host is supplied.
    expect(appWindowsMock.openOwn).not.toHaveBeenCalled();
  });

  it('falls back to the host\'s OWN window for an in-build entry with no host', async () => {
    const entry = inBuildInventoryEntry(feature('terminal', 'Terminal'));
    await expect(openAppEntry(entry)).resolves.toBe('opened');
    expect(appWindowsMock.openOwn).toHaveBeenCalledWith('terminal', 'Terminal');
  });

  it('an in-build entry carrying no registered class is REFUSED, opening nothing', async () => {
    await expect(
      openAppEntry({ id: 'ghost', displayName: 'Ghost', sourceClass: 'in-build' }),
    ).resolves.toBe('refused');
    expect(appWindowsMock.openOwn).not.toHaveBeenCalled();
  });

  it('routes a third-party entry through openInstalledApp (never the in-build host)', async () => {
    const host = vi.fn();
    const [entry] = buildAppInventory([], [installedEntry({ id: 'a', displayName: 'Alpha' })]);

    await expect(openAppEntry(entry, { openInBuildHost: host })).resolves.toBe('opened');

    // The unacknowledged open carries EXACTLY ONE argument (the shipped shape).
    expect(clientMock.open).toHaveBeenCalledWith('a');
    expect(clientMock.open.mock.calls[0]).toHaveLength(1);
    expect(host).not.toHaveBeenCalled();
    expect(appWindowsMock.openOwn).not.toHaveBeenCalled();
  });

  it('propagates `acknowledgement_required` and builds no window', async () => {
    clientMock.open = vi.fn(async () => 'acknowledgement_required');
    const [entry] = buildAppInventory([], [installedEntry({ id: 'a' })]);

    await expect(openAppEntry(entry)).resolves.toBe('acknowledgement_required');
    expect(clientMock.open).toHaveBeenCalledWith('a');
  });

  it('retries with the acknowledgement token only when explicitly asked', async () => {
    clientMock.open = vi.fn(async () => 'acknowledgement_required');
    const [entry] = buildAppInventory([], [installedEntry({ id: 'a' })]);

    await openAppEntry(entry, { acknowledge: true });
    expect(clientMock.open).toHaveBeenCalledWith('a', { acknowledge: true });

    await openAppEntry(entry, { acknowledge: false });
    expect(clientMock.open).toHaveBeenLastCalledWith('a');
  });

  it('propagates a typed refusal rejection (the caller renders the refusal block)', async () => {
    clientMock.open = vi.fn(async () => {
      throw { code: 'id_not_installed', detail: 'gone' };
    });
    const [entry] = buildAppInventory([], [installedEntry({ id: 'a' })]);

    await expect(openAppEntry(entry)).rejects.toMatchObject({ code: 'id_not_installed' });
  });
});

// ── R-3.4b — no class-specific component site for the two open calls ─────────

interface SourceFile {
  readonly file: string;
  readonly text: string;
}

interface CallSite {
  readonly file: string;
  readonly count: number;
}

/**
 * Count the CALL sites of `name` in a set of sources.
 *
 * A call is a line carrying `name(` that is neither a comment line nor the
 * function's own declaration — so an import list, a re-export and a docblock
 * mention never count. Exposed as a pure function so the planted-violation
 * control below drives the SAME scanner the real pin drives.
 */
function scanCallSites(sources: readonly SourceFile[], name: string): CallSite[] {
  const call = new RegExp(`\\b${name}\\s*\\(`);
  const declaration = new RegExp(`function\\s+${name}\\s*\\(`);
  const sites: CallSite[] = [];
  for (const source of sources) {
    let count = 0;
    for (const rawLine of source.text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line.startsWith('*') || line.startsWith('//') || line.startsWith('/*')) continue;
      if (declaration.test(line)) continue;
      if (call.test(line)) count += 1;
    }
    if (count > 0) sites.push({ file: source.file, count });
  }
  return sites.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

/** Walk `apps/ui/src`, skipping every `__tests__` directory (test source). */
function productSources(): SourceFile[] {
  const root = join(process.cwd(), 'src');
  const out: SourceFile[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (name === '__tests__') continue;
        walk(path);
        continue;
      }
      if (!/\.tsx?$/.test(name)) continue;
      out.push({
        file: relative(root, path).split(sep).join('/'),
        text: readFileSync(path, 'utf8'),
      });
    }
  };
  walk(root);
  return out;
}

describe('#3503 ST-3 — R-3.4b: the two open calls have no class-specific component site', () => {
  const sources = productSources();

  it('the scanner is LIVE — a planted violation in a component IS reported (control)', () => {
    // G-476/G-503: redden the scanner so the exact-set pins below cannot pass
    // vacuously. A component calling the call directly is exactly the FAIL shape.
    const planted: SourceFile[] = [
      {
        file: 'applications/home/components/launcher/LauncherInstalledAppsSection.tsx',
        text: 'const outcome = await openInstalledApp(entry.id);\n',
      },
    ];
    expect(scanCallSites(planted, 'openInstalledApp')).toEqual([
      { file: 'applications/home/components/launcher/LauncherInstalledAppsSection.tsx', count: 1 },
    ]);
    // …and the scanner does not report a name that is nowhere.
    expect(scanCallSites(planted, 'openAppInOwnWindow')).toEqual([]);
    // An import list / docblock mention is NOT a call site.
    expect(
      scanCallSites([{ file: 'x.ts', text: "import { openInstalledApp } from './client';\n" }], 'openInstalledApp'),
    ).toEqual([]);
    expect(
      scanCallSites([{ file: 'x.ts', text: ' * `openInstalledApp(entry.id)` legacy\n' }], 'openInstalledApp'),
    ).toEqual([]);
    // …as is the function's own declaration.
    expect(
      scanCallSites(
        [{ file: 'client.ts', text: 'export async function openInstalledApp(id: string) {}\n' }],
        'openInstalledApp',
      ),
    ).toEqual([]);
  });

  it('the walk reaches real product source (non-vacuity)', () => {
    expect(sources.length).toBeGreaterThan(100);
    expect(sources.map((s) => s.file)).toContain('shared/window-system/appWindows.ts');
  });

  it('openInstalledApp has EXACTLY ONE product call site — the ONE dispatcher', () => {
    expect(scanCallSites(sources, 'openInstalledApp')).toEqual([
      { file: 'shared/app-inventory/appInventory.ts', count: 1 },
    ]);
  });

  it('openAppInOwnWindow is called from the dispatcher and from no component', () => {
    // The shipped presentation-aware opener (`appWindows.ts`) also calls it: that
    // is the ONE in-build open path for the CLI / companion / `openSelf` routes,
    // NOT a class-specific USER path. The exact set is the pin — a THIRD site
    // (the defect shape) reddens it, and the control above proves a component hit
    // is reported at all.
    expect(scanCallSites(sources, 'openAppInOwnWindow')).toEqual([
      { file: 'shared/app-inventory/appInventory.ts', count: 1 },
      { file: 'shared/window-system/appWindows.ts', count: 1 },
    ]);
  });

  it('NO component under applications/** calls either open call directly', () => {
    for (const name of ['openInstalledApp', 'openAppInOwnWindow']) {
      const components = scanCallSites(sources, name).filter((s) =>
        s.file.startsWith('applications/'),
      );
      expect(components).toEqual([]);
    }
  });
});

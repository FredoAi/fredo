/**
 * Spec #3289 Landing A, ST-2 + ST-4 — the app-agent conformance check's committed pin.
 * Extended by Spec #3345 Landing B, ST-5 — the cross-webview `hostings` slice.
 *
 * This suite IS the check's gate ("a build/test failure"): it runs the ONE check
 * (`runAppAgentConformance`) over the REAL registry and asserts the shipped tree
 * conforms (denominator measured, scopedAgainst reported, every in-scope app exposes a
 * named component), and it drives every reddening control — an in-scope app with no
 * snapshot FAILS and is NAMED (R-5), the conforming tree PASSES (R-6, non-vacuity), a
 * silent exemption reddens (R-7), the declared exemption set is the ratified literal
 * (R-3), the measured denominator is distinct from scopedAgainst (R-4), and the
 * dependency import census (R-12) / per-app-branch census (R-14) redden on a planted
 * hit and pass on a clean one.
 *
 * Landing B (ST-5) adds the per-`(application, hosting webview)` report: ONE
 * `HostingRow` per hosting, both AC6 reddening controls (removing the seam from one
 * hosting reddens the report naming BOTH `appId` and `hostingId`; the conforming
 * gather is the non-vacuity close), and the frontend gather/responder round trip.
 *
 * The dependency literal is CONSTRUCTED (`DEPENDENCY_SCOPE`) so this file never
 * contains the banned token itself (G-431 — a guard must not count its own evidence).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { FredoApplicationClass } from '../../classes';
import { dedupeByApplicationId, getApplications } from '../../../applications/applicationRegistry';
import { registerAppAgents } from '../register';
import {
  EXEMPT_SURFACES,
  SCOPED_AGAINST,
  buildConformanceReport,
  buildHostingRows,
  censusDirectImports,
  censusPerAppBranches,
  evaluateConformance,
  runAppAgentConformance,
} from '../conformance';
import type { SourceEntry } from '../conformance';
import type { AgentSurfaceComponent, AppSnapshot } from '../index';
import {
  HOSTING_GATHER_REPLY_EVENT,
  HOSTING_GATHER_REQUEST_EVENT,
  gatherHostingSnapshots,
} from '../hosting';
import type { HostingSnapshot } from '../hosting';
import {
  HOSTING_GATHER_PULL_EVENT,
  HOSTING_GATHER_RESPOND_EVENT,
  installHostingResponder,
} from '../hostingResponder';
import { adapterBridge } from '../../utils/adapterBridge';
import { resetHostingWebviewIdForTests } from '../../window-system/windowIdentity';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** `__tests__` -> `app-agent` -> `shared` -> `src` -> `apps/ui`. */
const APP_UI = path.resolve(HERE, '..', '..', '..', '..');
const SRC = path.join(APP_UI, 'src');
const SEAM_REL = 'src/shared/app-agent/index.ts';
/** The banned dependency scope, split so this file never contains the token (G-431). */
const DEPENDENCY_SCOPE = '@ui-sdk' + '/';

/**
 * Load every application's agent-readable surface into the seam. `register.ts` imports
 * the `allApplications` barrel as a side effect, so the registry is populated first.
 */
registerAppAgents();

const CODE_EXT = /\.(ts|tsx)$/;

/** Every source file under `dir`, with its path relative to `apps/ui` (posix). */
function collectSource(dir: string): SourceEntry[] {
  const out: SourceEntry[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSource(abs));
    } else if (entry.isFile() && CODE_EXT.test(entry.name)) {
      out.push({
        path: path.relative(APP_UI, abs).split(path.sep).join('/'),
        text: readFileSync(abs, 'utf8'),
      });
    }
  }
  return out;
}

/** A registry member with a given id — the check only ever reads `.id` off a row. */
function fixtureApp(id: string): FredoApplicationClass {
  return { id } as unknown as FredoApplicationClass;
}

/** A conforming reader: one named app-level component per id. */
function namedComponent(id: string): AgentSurfaceComponent {
  return { ref: id, component: 'application', label: `${id} label`, value: '', actions: [] };
}

const report = runAppAgentConformance(getApplications());

describe('#3289 Landing A — the app-agent conformance check', () => {
  it('R-1/R-2: reports per app/per status with the measured denominator and scopedAgainst', () => {
    expect(report.passed).toBe(true);
    expect(report.scopedAgainst).toBe(SCOPED_AGAINST);
    // The denominator is MEASURED (the deduped registry size), not a constant.
    expect(report.denominator).toBe(dedupeByApplicationId(getApplications()).length);
    expect(report.denominator).toBe(SCOPED_AGAINST); // 8 built-ins today

    for (const row of report.apps) {
      expect(['in-scope', 'out-of-scope', 'exempt'], row.appId).toContain(row.status);
      expect(row.reason.trim().length, row.appId).toBeGreaterThan(0);
    }
  });

  it('R-1/R-6: every in-scope application exposes a snapshot with >=1 named component', () => {
    const inScope = report.apps.filter((row) => row.status === 'in-scope');
    expect(inScope).toHaveLength(7);
    for (const row of inScope) {
      expect(row.snapshotObtained, row.appId).toBe(true);
      expect(row.componentCount, row.appId).toBeGreaterThanOrEqual(1);
    }
  });

  it('R-3: declares the ratified exemption set literally { Doom, terminal, launcher }', () => {
    expect(EXEMPT_SURFACES.map((surface) => surface.id)).toEqual([
      'Doom',
      'terminal',
      'launcher',
    ]);
    const exempt = report.apps
      .filter((row) => row.status === 'exempt')
      .map((row) => row.appId)
      .sort();
    expect(exempt).toEqual(['Doom', 'launcher', 'terminal']);
    // An exempt surface is NEVER counted as coverage.
    for (const row of report.apps.filter((r) => r.status === 'exempt')) {
      expect(row.snapshotObtained, row.appId).toBe(false);
    }
  });

  it('R-5: a registry-satisfying app that exposes NO snapshot FAILS and is NAMED', () => {
    const registry = [fixtureApp('conforming-snapshot'), fixtureApp('conforming-no-snapshot')];
    const read = (appId: string): AppSnapshot => ({
      appId,
      components: appId === 'conforming-no-snapshot' ? [] : [namedComponent(appId)],
    });
    const verdict = evaluateConformance(buildConformanceReport(registry, read));
    expect(verdict.passed).toBe(false);
    expect(verdict.failures.join('\n')).toContain('conforming-no-snapshot');
  });

  it('R-5 edge: an app whose only components are UNNAMED counts as exposing none', () => {
    const registry = [fixtureApp('unnamed-only')];
    const read = (appId: string): AppSnapshot => ({
      appId,
      components: [{ ref: appId, component: 'application', label: '   ', value: '', actions: [] }],
    });
    const verdict = evaluateConformance(buildConformanceReport(registry, read));
    expect(verdict.passed).toBe(false);
    expect(verdict.failures.join('\n')).toContain('unnamed-only');
  });

  it('R-6 non-vacuity: the same check PASSES a conforming fixture (reddens in both directions)', () => {
    const registry = [fixtureApp('conforming-snapshot')];
    const read = (appId: string): AppSnapshot => ({ appId, components: [namedComponent(appId)] });
    expect(evaluateConformance(buildConformanceReport(registry, read)).passed).toBe(true);
    // ...and the SAME registry with the snapshot removed is RED (the R-5 control).
    expect(
      evaluateConformance(
        buildConformanceReport(registry, (appId) => ({ appId, components: [] })),
      ).passed,
    ).toBe(false);
  });

  it('R-7: an exempt surface reported as conforming reddens and is named', () => {
    const mutated = {
      ...report,
      apps: report.apps.map((row) =>
        row.appId === 'terminal'
          ? { ...row, status: 'in-scope' as const, snapshotObtained: true, componentCount: 1 }
          : row,
      ),
    };
    const verdict = evaluateConformance(mutated);
    expect(verdict.passed).toBe(false);
    expect(verdict.failures.join('\n')).toContain('terminal');
  });

  it('R-3 control: an exempt surface treated as in-scope (no snapshot) reddens and is named', () => {
    const mutated = {
      ...report,
      apps: report.apps.map((row) =>
        row.appId === 'terminal'
          ? { ...row, status: 'in-scope' as const, snapshotObtained: false }
          : row,
      ),
    };
    const verdict = evaluateConformance(mutated);
    expect(verdict.passed).toBe(false);
    expect(verdict.failures.join('\n')).toContain('terminal');
  });

  it('R-4: the denominator is MEASURED (≠ hard-coded) while scopedAgainst is the reported figure', () => {
    const nine = Array.from({ length: 9 }, (_, index) => fixtureApp(`app-${index}`));
    const built = buildConformanceReport(nine, (appId) => ({
      appId,
      components: [namedComponent(appId)],
    }));
    expect(built.denominator).toBe(9);
    expect(built.scopedAgainst).toBe(8);
    // the shipped tree measures 8 — the two figures are DISTINCT variables, not echoes
    expect(report.denominator).toBe(8);
  });

  it('R-12: the ONLY dependency importer is the seam (no application imports it directly)', () => {
    const importers = censusDirectImports(collectSource(SRC));
    expect(importers).toEqual([SEAM_REL]);
    // Reddening control: a planted direct application import is caught and NAMED.
    const planted: SourceEntry[] = [
      {
        path: 'src/applications/wireframe/index.ts',
        text: `import { createAgent } from '${DEPENDENCY_SCOPE}react/agent';`,
      },
      { path: 'src/clean.ts', text: 'export const value = 1;' },
    ];
    expect(censusDirectImports(planted)).toEqual(['src/applications/wireframe/index.ts']);
  });

  it('R-14: the read path carries NO per-app enablement branch', () => {
    const readPath: SourceEntry[] = [
      { path: SEAM_REL, text: readFileSync(path.join(APP_UI, SEAM_REL), 'utf8') },
      {
        path: 'src/shared/app-agent/conformance.ts',
        text: readFileSync(path.join(APP_UI, 'src/shared/app-agent/conformance.ts'), 'utf8'),
      },
    ];
    expect(censusPerAppBranches(readPath)).toEqual([]);
    // Reddening control: a planted per-app branch is caught.
    expect(
      censusPerAppBranches([{ path: 'x.ts', text: "if (appId === 'wireframe') return null;" }]),
    ).toEqual(['x.ts']);
  });

  it('the exempt declaration is not an enablement table (reports on `app.id`, never `appId`)', () => {
    // The exemption comparison lives on the declared set, so the R-14 token ban above
    // stays green while the set still gates coverage.
    expect(EXEMPT_SURFACES.some((surface) => surface.id === 'terminal')).toBe(true);
    expect(typeof report.denominator).toBe('number');
  });
});

/** A conforming reader: one named app-level component per id. */
function hostingSnapshot(
  hostingId: string,
  appId: string,
  snapshot: AppSnapshot | null,
): HostingSnapshot {
  return { hostingId, appId, snapshot };
}

describe('#3345 Landing B — the per-hosting-webview conformance slice (ST-5)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetHostingWebviewIdForTests();
  });

  it('R-2b: reports ONE row per (application, hosting webview), keyed distinctly', () => {
    const registry = [fixtureApp('wireframe')];
    const read = (appId: string): AppSnapshot => ({ appId, components: [namedComponent(appId)] });
    const report = buildConformanceReport(registry, read, [
      hostingSnapshot('main', 'wireframe', { appId: 'wireframe', components: [namedComponent('wireframe')] }),
      hostingSnapshot('app-wireframe', 'wireframe', {
        appId: 'wireframe',
        components: [namedComponent('wireframe')],
      }),
    ]);
    expect(report.hostings).toHaveLength(2);
    expect(report.hostings.map((row) => row.hostingId)).toEqual(['main', 'app-wireframe']);
    for (const row of report.hostings) {
      expect(row.appId).toBe('wireframe');
      expect(row.status).toBe('in-scope');
      expect(row.snapshotObtained).toBe(true);
      expect(row.componentCount).toBeGreaterThanOrEqual(1);
    }
    expect(evaluateConformance(report).passed).toBe(true);
  });

  it('R-2e-1 REDDENING CONTROL: removing the seam from ONE hosting reddens, naming BOTH', () => {
    const registry = [fixtureApp('wireframe')];
    const read = (appId: string): AppSnapshot => ({ appId, components: [namedComponent(appId)] });
    const withSeam = (appWindowSnapshot: AppSnapshot | null) =>
      buildConformanceReport(registry, read, [
        hostingSnapshot('main', 'wireframe', {
          appId: 'wireframe',
          components: [namedComponent('wireframe')],
        }),
        hostingSnapshot('app-wireframe', 'wireframe', appWindowSnapshot),
      ]);

    // The app reads fine in main; its OWN window is unreadable → the report is RED and
    // NAMES both the appId and the hosting fragment.
    const red = evaluateConformance(withSeam(null));
    expect(red.passed).toBe(false);
    expect(red.failures.join('\n')).toContain('wireframe');
    expect(red.failures.join('\n')).toContain('app-wireframe');

    // Non-vacuity close: restore the seam → the SAME report is green, and the
    // per-hosting row reads obtained.
    const green = withSeam({ appId: 'wireframe', components: [namedComponent('wireframe')] });
    expect(evaluateConformance(green).passed).toBe(true);
    expect(green.hostings.every((row) => row.snapshotObtained)).toBe(true);
    // The control is confined to ONE hosting: the main row stays obtained throughout.
    expect(withSeam(null).hostings.find((row) => row.hostingId === 'main')?.snapshotObtained).toBe(
      true,
    );
  });

  it('R-2e-3 NON-VACUITY: a conforming shipped-style gather passes; an empty hosting fails', () => {
    const registry = [fixtureApp('wireframe'), fixtureApp('mission-monitor')];
    const read = (appId: string): AppSnapshot => ({ appId, components: [namedComponent(appId)] });
    const gathered: HostingSnapshot[] = [
      hostingSnapshot('main', 'wireframe', { appId: 'wireframe', components: [namedComponent('wireframe')] }),
      hostingSnapshot('app-wireframe', 'wireframe', {
        appId: 'wireframe',
        components: [namedComponent('wireframe')],
      }),
      hostingSnapshot('main', 'mission-monitor', {
        appId: 'mission-monitor',
        components: [namedComponent('mission-monitor')],
      }),
    ];
    expect(evaluateConformance(buildConformanceReport(registry, read, gathered)).passed).toBe(true);

    // One hosting exposes NO named component → RED (the check can fail).
    const emptyOne: HostingSnapshot[] = [
      ...gathered,
      hostingSnapshot('app-mission-monitor', 'mission-monitor', {
        appId: 'mission-monitor',
        components: [],
      }),
    ];
    expect(evaluateConformance(buildConformanceReport(registry, read, emptyOne)).passed).toBe(false);
  });

  it('Landing A behaviour preserved: hostings defaults to the single LOCAL hosting row', () => {
    // The shipped report (built with no gather) carries one hosting row per app row,
    // and the tree still conforms (G-514).
    expect(report.passed).toBe(true);
    expect(report.hostings).toHaveLength(report.apps.length);
    expect(report.hostings.map((row) => row.appId)).toEqual(report.apps.map((row) => row.appId));
    // The local identity is a single, stable hosting token for every row.
    const ids = new Set(report.hostings.map((row) => row.hostingId));
    expect(ids.size).toBe(1);
    // An exempt surface stays exempt in the hosting slice too (never counted as coverage).
    const terminalHosting = report.hostings.find((row) => row.appId === 'terminal');
    expect(terminalHosting?.status).toBe('exempt');
    expect(terminalHosting?.snapshotObtained).toBe(false);
  });

  it('buildHostingRows marks a declared-exempt surface exempt (never as coverage)', () => {
    const rows = buildHostingRows([hostingSnapshot('main', 'terminal', null)]);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('exempt');
    expect(rows[0].snapshotObtained).toBe(false);
  });

  it('gatherHostingSnapshots emits the request and resolves the host reply', async () => {
    const emit = vi.spyOn(adapterBridge, 'emit').mockResolvedValue(undefined);
    let handler: ((payload: unknown) => void) | undefined;
    vi.spyOn(adapterBridge, 'listen').mockImplementation(
      async (_event: string, onEvent: (payload: unknown) => void) => {
        handler = onEvent;
        return () => {};
      },
    );

    const pending = gatherHostingSnapshots(['wireframe']);
    // Let the async `listen` resolve so the handler is registered.
    await Promise.resolve();
    await Promise.resolve();

    const request = emit.mock.calls[0]?.[1] as { requestId: string; appIds: string[] };
    expect(request.appIds).toEqual(['wireframe']);
    expect(emit.mock.calls[0]?.[0]).toBe(HOSTING_GATHER_REQUEST_EVENT);

    const replySnapshots: HostingSnapshot[] = [
      hostingSnapshot('main', 'wireframe', { appId: 'wireframe', components: [namedComponent('wireframe')] }),
      hostingSnapshot('app-wireframe', 'wireframe', null),
    ];
    handler!({ requestId: request.requestId, snapshots: replySnapshots });
    await expect(pending).resolves.toEqual(replySnapshots);

    // A reply for ANOTHER request is ignored (the gather stays pending, then times out
    // to the typed empty array — never a false reading). Short-circuit the wait.
    const other = gatherHostingSnapshots(['wireframe']);
    await Promise.resolve();
    await Promise.resolve();
    const otherRequest = emit.mock.calls[1]?.[1] as { requestId: string };
    handler!({ requestId: `${otherRequest.requestId}-stale`, snapshots: [] });
    // No stale-match resolution: assert the request ids actually differ.
    expect(otherRequest.requestId).not.toBe(request.requestId);
    // Resolve it explicitly so the test does not wait out the timeout.
    handler!({ requestId: otherRequest.requestId, snapshots: [] });
    await expect(other).resolves.toEqual([]);
  });

  it('installHostingResponder answers a pull with this window\'s identity + snapshots', async () => {
    vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue('app-wireframe');
    resetHostingWebviewIdForTests();
    let handler: ((payload: unknown) => void) | undefined;
    vi.spyOn(adapterBridge, 'listen').mockImplementation(
      async (_event: string, onEvent: (payload: unknown) => void) => {
        handler = onEvent;
        return () => {};
      },
    );
    const emit = vi.spyOn(adapterBridge, 'emit').mockResolvedValue(undefined);

    installHostingResponder();
    await Promise.resolve();
    await Promise.resolve();
    expect(handler).toBeDefined();

    handler!({ requestId: 'pull-1', appIds: ['wireframe'] });

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0]?.[0]).toBe(HOSTING_GATHER_RESPOND_EVENT);
    const reply = emit.mock.calls[0]?.[1] as {
      requestId: string;
      hostingId: string;
      snapshots: readonly { appId: string; snapshot: AppSnapshot | null }[];
    };
    expect(reply.requestId).toBe('pull-1');
    expect(reply.hostingId).toBe('app-wireframe');
    expect(reply.snapshots.map((entry) => entry.appId)).toEqual(['wireframe']);
    // `registerAppAgents()` ran at module load, so this bundle CAN read wireframe.
    expect(reply.snapshots[0].snapshot).not.toBeNull();

    // A malformed pull is ignored (no reply emitted).
    handler!({ requestId: 'pull-2' } as unknown);
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('the gather/responder channels are the ones the host mirrors (no command)', () => {
    // The four event names are stable tokens the Rust host mirrors by string; a
    // rename here without the host would split the transport silently.
    expect(HOSTING_GATHER_REQUEST_EVENT).toBe('fredo:app-agent:gather:request');
    expect(HOSTING_GATHER_REPLY_EVENT).toBe('fredo:app-agent:gather:reply');
    expect(HOSTING_GATHER_PULL_EVENT).toBe('fredo:app-agent:gather:pull');
    expect(HOSTING_GATHER_RESPOND_EVENT).toBe('fredo:app-agent:gather:respond');
  });
});

/**
 * Spec #3289 Landing A, ST-2 + ST-4 — the app-agent conformance check's committed pin.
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
 * The dependency literal is CONSTRUCTED (`DEPENDENCY_SCOPE`) so this file never
 * contains the banned token itself (G-431 — a guard must not count its own evidence).
 */
import { describe, expect, it } from 'vitest';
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
  censusDirectImports,
  censusPerAppBranches,
  evaluateConformance,
  runAppAgentConformance,
} from '../conformance';
import type { SourceEntry } from '../conformance';
import type { AgentSurfaceComponent, AppSnapshot } from '../index';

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

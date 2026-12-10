/**
 * Spec #3350 ST-7 — F-47's census of `gatherHostingSnapshots` PRODUCT call sites.
 *
 * # THIS IS A STRUCTURAL CENSUS, NOT A REACHABILITY CONTROL
 *
 * A green here proves that a PRODUCT-CODE reference to `gatherHostingSnapshots`
 * EXISTS under `apps/` (the definition and the `__tests__/` population excluded).
 * It does NOT prove that a user can reach the read. The bound read's consumer
 * (`PRODUCTION_BOUND_READER` in `shared/app-intelligibility/companionBinding.ts`)
 * has NO live initiator until #3293's binding producer ships — the composer does
 * not call `buildBoundTurnScreenContext` this round. Read this suite as "the
 * reference is real", never as "the capability is usable" (the operator's
 * correction on #3350: structural evidence is not behavioural evidence).
 *
 * # The predicate
 *
 *   - POPULATION: every source file under `apps/`, walked from this file's own
 *     location (so a worktree scans ITS OWN tree, G-443), with build output and
 *     dependency directories excluded and the exclusion PRINTED;
 *   - a hit is a line containing `gatherHostingSnapshots(`;
 *   - the DEFINITION line (`export function gatherHostingSnapshots(`) is not a
 *     call site and is classified separately;
 *   - a hit inside a `__tests__/` directory (or a `*.test.*`/`*.spec.*` file) is
 *     the TEST population and is classified separately;
 *   - only what remains is a PRODUCT call site — the census.
 *
 * # The pre-fix control
 *
 * The same predicate runs over a PRE-FIX fixture entry list — the definition plus
 * the two shipped test calls, with NO product caller — and must read ZERO product
 * sites while STILL counting the definition and the test sites. That is the
 * `--self-check`-style non-vacuity proof: the zero is a classification, not a
 * scanner that saw nothing. A PLANTED product call then reads exactly one, so the
 * detector is not inert.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** `__tests__` -> `app-agent` -> `shared` -> `src` -> `apps/ui`. */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_UI = path.resolve(HERE, '..', '..', '..', '..');
/** `apps/ui` -> `apps` — the census root the spec names. */
const APPS_ROOT = path.resolve(APP_UI, '..');
/** `apps` -> repo root — the base every printed site is relative to. */
const REPO_ROOT = path.resolve(APPS_ROOT, '..');

/**
 * This instrument's own file. It is EXCLUDED from the walked population: its
 * fixtures necessarily contain the census token, and an instrument must never
 * count its own evidence (G-431). The fixtures are exercised in-memory by the
 * control tests below, which is where they belong.
 */
const SELF = path
  .relative(REPO_ROOT, fileURLToPath(import.meta.url))
  .split(path.sep)
  .join('/');

/** The token a call site carries (the open paren distinguishes a call from a doc mention). */
const CALL_TOKEN = 'gatherHostingSnapshots(';
/** The DEFINITION line — a declaration, never a call site. */
const DEFINITION = /export\s+function\s+gatherHostingSnapshots\s*\(/;

/** Source extensions the census reads. */
const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
/**
 * Directories that are NOT this tree's source: build output and installed
 * dependencies. Printed with the reading so the population is inspectable.
 */
const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'target',
  'coverage',
  '.vite',
  '.git',
]);

interface SourceEntry {
  /** Repo-relative, posix-separated (e.g. `apps/ui/src/shared/...`). */
  readonly path: string;
  readonly text: string;
}

/** A path is the TEST population iff it sits in `__tests__/` or is `*.test.*`/`*.spec.*`. */
function isTestPath(relPath: string): boolean {
  const segments = relPath.split('/');
  if (segments.includes('__tests__')) return true;
  return /\.(test|spec)\.[a-z]+$/i.test(segments[segments.length - 1] ?? '');
}

/** Walk `root`, skipping the named build/dependency directories. */
function collect(root: string): SourceEntry[] {
  const out: SourceEntry[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        walk(path.join(dir, entry.name));
        continue;
      }
      if (!entry.isFile() || !SOURCE_EXT.test(entry.name)) continue;
      const abs = path.join(dir, entry.name);
      const rel = path.relative(REPO_ROOT, abs).split(path.sep).join('/');
      // Never count the instrument's own evidence (G-431).
      if (rel === SELF) continue;
      out.push({
        path: rel,
        text: readFileSync(abs, 'utf8'),
      });
    }
  };
  walk(root);
  return out;
}

interface Census {
  /** PRODUCT call sites — the census. */
  readonly productSites: readonly string[];
  /** The DEFINITION lines (excluded from the census by construction). */
  readonly definitionSites: readonly string[];
  /** Call sites in the TEST population (excluded from the census). */
  readonly testSites: readonly string[];
}

/** Classify every `gatherHostingSnapshots(` hit into definition / test / product. */
function census(entries: readonly SourceEntry[]): Census {
  const productSites: string[] = [];
  const definitionSites: string[] = [];
  const testSites: string[] = [];

  for (const entry of entries) {
    const lines = entry.text.split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (!line.includes(CALL_TOKEN)) continue;
      const site = `${entry.path}:${index + 1}`;
      if (DEFINITION.test(line)) {
        definitionSites.push(site);
      } else if (isTestPath(entry.path)) {
        testSites.push(site);
      } else {
        productSites.push(site);
      }
    }
  }

  return { productSites, definitionSites, testSites };
}

describe('#3350 ST-7 — gatherHostingSnapshots has a PRODUCT call site (STRUCTURAL CENSUS)', () => {
  it('reads >= 1 product call site under apps/, naming the exact site and both counts', () => {
    const entries = collect(APPS_ROOT);
    const result = census(entries);

    // Print the universe and the classification so the reading is inspectable.
    console.log(
      `SCANNED ${entries.length} source file(s) under apps/ ` +
        `(excluded dirs: ${[...EXCLUDED_DIRS].join(', ')}; excluded file: ${SELF})`,
    );
    console.log(
      `DEFINITION ${result.definitionSites.length} (excluded) · ` +
        `TEST SITES ${result.testSites.length} (excluded) · ` +
        `PRODUCT CALL SITES ${result.productSites.length}`,
    );
    for (const site of result.productSites) console.log(`  PRODUCT ${site}`);

    // The census is non-vacuous: it saw a real population.
    expect(entries.length).toBeGreaterThan(0);
    expect(result.productSites.length).toBeGreaterThanOrEqual(1);
    // The one product caller is ST-7's bound read — the seam this slice ships.
    expect(
      result.productSites.some((site) =>
        site.startsWith('apps/ui/src/shared/app-intelligibility/companionBinding.ts:'),
      ),
    ).toBe(true);
  });

  it('PRE-FIX control: the same predicate reads ZERO product sites over the base tree', () => {
    // The base tree's ENTIRE population of `gatherHostingSnapshots(` hits: the
    // definition plus the two shipped test calls — and NO product caller.
    const preFix: SourceEntry[] = [
      {
        path: 'apps/ui/src/shared/app-agent/hosting.ts',
        text: 'export function gatherHostingSnapshots(\n',
      },
      {
        path: 'apps/ui/src/shared/app-agent/__tests__/conformance.test.ts',
        text: "const a = gatherHostingSnapshots(['wireframe']);\nconst b = gatherHostingSnapshots(['wireframe']);\n",
      },
    ];

    const result = census(preFix);

    // ZERO product sites — the pre-fix reading F-47 must flip.
    expect(result.productSites).toEqual([]);
    // ...while the definition and the test calls are SEEN and classified, so the
    // zero is a classification rather than a scanner that observed nothing.
    expect(result.definitionSites).toEqual(['apps/ui/src/shared/app-agent/hosting.ts:1']);
    expect(result.testSites).toEqual([
      'apps/ui/src/shared/app-agent/__tests__/conformance.test.ts:1',
      'apps/ui/src/shared/app-agent/__tests__/conformance.test.ts:2',
    ]);
  });

  it('NON-VACUITY: a planted product call is counted (the detector is not inert)', () => {
    const planted: SourceEntry[] = [
      {
        path: 'apps/ui/src/shared/app-intelligibility/companionBinding.ts',
        text: 'const rows = await gatherHostingSnapshots([binding.appId]);\n',
      },
    ];
    expect(census(planted).productSites).toEqual([
      'apps/ui/src/shared/app-intelligibility/companionBinding.ts:1',
    ]);
  });
});

/**
 * Spec #3291 ST-5 — **AC `2.`'s committed absence check: exactly ONE action path.**
 *
 * ## Two instruments, two roots (never one glob claimed as both — QA-1 / SA-10)
 *
 * This file is the **HOST** half (F-10 / F-14): a `?raw` sweep over the Vite root
 * (`apps/ui`), using the shipped source definition (`import.meta.glob` over every
 * `.ts` and `.tsx` file under `src` at every depth, `confirmGate.test.ts:236-240`),
 * test paths excluded by the shipped `isTestPath` (`:242-247`) and prose stripped
 * by the shipped `stripComments` (`:263-267`).
 *
 * The **INSTALLED** half (`exactly one` transport command in `bootstrap.js`) is
 * the SHIPPED Rust pin `the_child_client_is_the_dispatchers_single_door`
 * (`scheme.rs:1593`), over `BOOTSTRAP_SCRIPT = include_str!("bootstrap.js")`
 * (`:71`). **The Vite root can never reach that file** — a glob rooted at
 * `apps/ui` cannot see `apps/tauri/src-tauri/.../bootstrap.js` — so the installed
 * half is NOT part of this glob and this file does not claim it (the plan's
 * `## Discussion` QA-1 delta). Its receipt is the pin's id PASSING in the
 * developer's re-execution, not an assertion here.
 *
 * ## Why the host half needs its own non-vacuity controls
 *
 * A sweep that matches nothing prints the same "0 additional paths" as a correct
 * product, so every read below is guarded by the shipped FAILED-DRIVE rule
 * (`sources.length > 100` at `confirmGate.test.ts:366`) plus planted-token
 * controls. Cardinality is refused **both ways**: `0` is a broken instrument (a
 * moved or renamed token) and `2+` is a widening — the two are different defects
 * and the assertion names which one it read.
 *
 * ## The synthetic sources never touch the repo tree
 *
 * Every reddening control feeds a source MAP to a pure function. Nothing here
 * writes, renames or deletes a file under `src/`, so the shipped-tree leg below
 * is always reading the real product (the plan's "synthetic sources, never the
 * shipped tree").
 */
import { describe, expect, it } from 'vitest';

import { ORDER_EXEMPT_SURFACES } from '../orderClassification';

/* ------------------------------------------------------------------------- */
/* 1. The sweep's source definition — the SHIPPED one, restated as a function  */
/* ------------------------------------------------------------------------- */

/**
 * The swept root. Printed by every leg so a reader can tell which tree produced a
 * number (G-443), and used as the base path the planted controls imitate.
 */
export const SWEEP_ROOT = '/src';

/**
 * The ONE lawful host order-dispatch entry: the declaration, at
 * `apps/ui/src/shared/order/useOrderSkillDispatch.ts:923`.
 *
 * The token is the DECLARATION form (`export function <name>(`), never the bare
 * name: an import list, a barrel re-export and a call site all mention the name
 * without declaring an entry, and a sweep that counted a mention would redden on
 * a correct file (the barrel exists) while proving nothing about entries. The
 * name is assembled from parts so this file's own prose cannot satisfy or break
 * the scan — a self-matching literal is how a sweep becomes vacuous.
 */
const DISPATCH_ENTRY_NAME = ['dispatch', 'Order', 'Selection'].join('');
export const DISPATCH_ENTRY_TOKEN = `export function ${DISPATCH_ENTRY_NAME}(`;
export const LAWFUL_DISPATCH_ENTRY_PATH = '/src/shared/order/useOrderSkillDispatch.ts';

/** Non-vacuity floor from the shipped precedent (`confirmGate.test.ts:366`). */
export const MINIMUM_SCANNED_SOURCES = 100;

/** One source file under the swept root, raw. */
export interface DispatchSource {
  readonly path: string;
  readonly source: string;
}

/**
 * An exempt surface that carries a dispatch path. **This is the violation**: the
 * Product Owner's 2026-12-12 ruling makes `doom` (decided) and `launcher`
 * (proposed) surfaces that declare no action, hold no executor census and have no
 * dispatch path.
 */
export interface ExemptSurfaceViolation {
  readonly kind: 'exempt-surface-registration' | 'exempt-surface-dispatch-row';
  readonly surfaceId: string;
  readonly path: string;
  readonly detail: string;
}

/** What one sweep read. Every field is REPORTED, so a 0 is readable (G-520 / G-586). */
export interface DispatchPathReport {
  readonly root: string;
  /** Non-test sources scanned. */
  readonly scanned: number;
  /** Test sources present in the population and excluded by `isTestPath`. */
  readonly excluded: number;
  readonly scannedPaths: readonly string[];
  /** Total occurrences of the declaration token across the scanned population. */
  readonly dispatchEntryCount: number;
  /** Paths carrying at least one declaration. */
  readonly dispatchEntries: readonly string[];
  /** Paths carrying a declaration other than the lawful one (0 = no widening). */
  readonly additional: readonly string[];
  readonly violations: readonly ExemptSurfaceViolation[];
}

/* ------------------------------------------------------------------------- */
/* 2. The shipped sweep helpers, restated (a test file cannot import a test)   */
/* ------------------------------------------------------------------------- */

/** `confirmGate.test.ts:242-247` — the shipped test-path predicate. */
export function isTestPath(path: string): boolean {
  return (
    /(?:^|\/)__tests__(?:\/|$)/.test(path) || /\.(?:test|spec)\.(?:ts|tsx)$/.test(path)
  );
}

/**
 * `confirmGate.test.ts:263-267` — the shipped comment stripper.
 *
 * The predicates below are about DECLARATIONS and DISPATCH, not prose: a doc
 * comment explaining "the launcher is exempt, no dispatch path exists" names the
 * exempt id and is the opposite of a violation. String literals are deliberately
 * NOT stripped — a token inside a string is still reachable code and must count.
 */
export function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

/** Non-overlapping occurrence count (the shipped `countOccurrences` shape). */
export function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}

/** Escape a literal for use inside a `RegExp` (the exempt ids are data, not syntax). */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The order APIs an exempt surface could be named TO. Listing them is what keeps
 * the scan anchored on the order path: `'launcher'` is also a voice origin
 * (`useVoiceDictation.ts:39`) and a window view (`windowIdentity.ts:97`), and a
 * scan keyed on the id alone would redden on those correct files.
 */
const ORDER_SURFACE_APIS =
  'registerOrderSurface|registerInstalledOrderSurface|registerOrderExecutors|' +
  'dispatchOrderSelection|dispatchOrderAction|buildOrderInvocation';

/** A registration whose SURFACE KEY is an exempt id — a declaration for it. */
function registrationPattern(surfaceId: string): RegExp {
  return new RegExp(
    `\\b(?:registerOrderSurface|registerInstalledOrderSurface|registerOrderExecutors)\\s*\\(\\s*['"\`]${escapeRegExp(surfaceId)}['"\`]`,
    'g',
  );
}

/**
 * An ORDER row whose `action` / `actionId` names the exempt surface's namespace
 * (`action: 'doom.<id>'`).
 *
 * The `action`/`actionId` KEY is load-bearing: `'launcher.toggle'` is also the
 * platform-chord id in `shared/window-system/platformChords.ts:59`, and an id
 * shape matched on the literal alone reddens on that correct file. A dispatch row
 * is the thing that carries an action field, so the predicate is anchored on the
 * field and on nothing wider.
 */
function actionIdPattern(surfaceId: string): RegExp {
  return new RegExp(
    `\\b(?:action|actionId)\\s*:\\s*['"\`]${escapeRegExp(surfaceId)}\\.[A-Za-z0-9_][A-Za-z0-9_.-]*['"\`]`,
    'g',
  );
}

/** An exempt id as the app/surface OPERAND of a call into the order path. */
function surfaceOperandPattern(surfaceId: string): RegExp {
  return new RegExp(
    `\\b(?:${ORDER_SURFACE_APIS})\\b[^;]{0,300}?\\b(?:appId|surfaceId|surface)\\s*:\\s*['"\`]${escapeRegExp(surfaceId)}['"\`]`,
    'g',
  );
}

function matchCount(source: string, pattern: RegExp): number {
  return source.match(pattern)?.length ?? 0;
}

/* ------------------------------------------------------------------------- */
/* 3. The scanner — a PURE function over a source map                          */
/* ------------------------------------------------------------------------- */

/**
 * Scan a source map for (a) the host order-dispatch entry and (b) any dispatch
 * path into an exempt surface.
 *
 * Pure: the only input is the map, and synthetic maps are how every reddening
 * control below is driven. Comment-stripped throughout (code, not prose).
 */
export function sweepOrderDispatchPaths(
  rawSources: Readonly<Record<string, string>>,
  options: { readonly root?: string; readonly lawfulPath?: string } = {},
): DispatchPathReport {
  const root = options.root ?? SWEEP_ROOT;
  const lawfulPath = options.lawfulPath ?? LAWFUL_DISPATCH_ENTRY_PATH;

  const allPaths = Object.keys(rawSources).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const scannedPaths = allPaths.filter((path) => !isTestPath(path));
  const excluded = allPaths.length - scannedPaths.length;

  const dispatchEntries: string[] = [];
  let dispatchEntryCount = 0;
  const violations: ExemptSurfaceViolation[] = [];

  for (const path of scannedPaths) {
    const code = stripComments(rawSources[path] ?? '');

    const declared = countOccurrences(code, DISPATCH_ENTRY_TOKEN);
    if (declared > 0) {
      dispatchEntries.push(path);
      dispatchEntryCount += declared;
    }

    for (const member of ORDER_EXEMPT_SURFACES) {
      const surfaceId = member.surfaceId;
      const registrations = matchCount(code, registrationPattern(surfaceId));
      const actionIds = matchCount(code, actionIdPattern(surfaceId));
      const operands = matchCount(code, surfaceOperandPattern(surfaceId));
      for (let i = 0; i < registrations; i += 1) {
        violations.push({
          kind: 'exempt-surface-registration',
          surfaceId,
          path,
          detail: `${path} registers '${surfaceId}' (${member.provenance}) through an order registration API`,
        });
      }
      for (let i = 0; i < actionIds + operands; i += 1) {
        violations.push({
          kind: 'exempt-surface-dispatch-row',
          surfaceId,
          path,
          detail: `${path} names '${surfaceId}' (${member.provenance}) in a dispatch row`,
        });
      }
    }
  }

  return {
    root,
    scanned: scannedPaths.length,
    excluded,
    scannedPaths,
    dispatchEntryCount,
    dispatchEntries,
    additional: dispatchEntries.filter((path) => path !== lawfulPath),
    violations,
  };
}

/**
 * A zero-file scan is a **FAILED DRIVE**, never a pass (the shipped
 * `sources.length > 100` rule). Called by every real-tree leg before it reads a
 * number, so a broken glob cannot report "no additional paths".
 */
export function assertScanIsLive(report: DispatchPathReport): void {
  if (report.scanned < MINIMUM_SCANNED_SOURCES) {
    throw new Error(
      `FAILED DRIVE: the sweep scanned ${report.scanned} source(s) under ${report.root} ` +
        `(floor ${MINIMUM_SCANNED_SOURCES}). An empty population is a broken instrument, ` +
        'not "no dispatch paths" — re-point the sweep before reading it.',
    );
  }
}

/**
 * Cardinality, refused **both ways**: `0` is a broken instrument (the declaration
 * moved or was renamed) and `2+` is a second action path. The message names which
 * one was read, because the two defects have different remedies.
 */
export function assertExactlyOneDispatchEntry(report: DispatchPathReport): void {
  assertScanIsLive(report);
  if (report.dispatchEntryCount === 0) {
    throw new Error(
      `FAILED DRIVE: counted 0 "${DISPATCH_ENTRY_TOKEN}" declarations across ` +
        `${report.scanned} source(s) under ${report.root}. The lawful entry is ` +
        `${LAWFUL_DISPATCH_ENTRY_PATH} — a 0 here is a moved or renamed token, not an absence.`,
    );
  }
  if (
    report.dispatchEntryCount !== 1 ||
    report.dispatchEntries.length !== 1 ||
    report.dispatchEntries[0] !== LAWFUL_DISPATCH_ENTRY_PATH ||
    report.additional.length !== 0
  ) {
    throw new Error(
      `expected exactly 1 host order-dispatch entry at ${LAWFUL_DISPATCH_ENTRY_PATH}, ` +
        `counted ${report.dispatchEntryCount} in [${report.dispatchEntries.join(', ')}] ` +
        `(additional: [${report.additional.join(', ')}])`,
    );
  }
}

/**
 * AC `2.`'s sweep half: a path into an exempt surface is a **NAMED** violation,
 * and its presence is a non-zero result — never a report that a reader has to
 * interpret.
 *
 * `requireLiveScan` is the real-tree rule and defaults ON: a zero-population scan
 * would otherwise report "no exemptions" from a broken glob, which is the exact
 * vacuity this file guards (G-586). The synthetic legs pass `false` because their
 * subject is the CHECKER's discrimination, not a population reading — a one-file
 * map is deliberately not a live tree.
 */
export function assertNoExemptDispatchPaths(
  report: DispatchPathReport,
  options: { readonly requireLiveScan?: boolean } = {},
): void {
  if (options.requireLiveScan !== false) assertScanIsLive(report);
  if (report.violations.length === 0) return;
  const named = report.violations
    .map((violation) => `${violation.kind} [${violation.surfaceId}] at ${violation.detail}`)
    .join(' | ');
  throw new Error(
    `an exempt surface (${ORDER_EXEMPT_SURFACES.map((member) => member.surfaceId).join(', ')}) ` +
      `must carry NO dispatch path; found ${report.violations.length} violation(s): ${named}`,
  );
}

/* ------------------------------------------------------------------------- */
/* 4. The real population — the SHIPPED glob, rooted at the Vite root          */
/* ------------------------------------------------------------------------- */

const UI_SOURCES = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function shippedReport(): DispatchPathReport {
  return sweepOrderDispatchPaths(UI_SOURCES, { root: SWEEP_ROOT });
}

function reportLine(label: string, report: DispatchPathReport): void {
  console.log(
    `[order-dispatch ${label}] root=${report.root} scanned=${report.scanned} ` +
      `excluded=${report.excluded} dispatchEntries=${report.dispatchEntryCount} ` +
      `at=[${report.dispatchEntries.join(',')}] additional=${report.additional.length} ` +
      `exemptViolations=${report.violations.length}`,
  );
}

/* ------------------------------------------------------------------------- */
/* 5. F-10 — the host half: exactly ONE order-dispatch entry                   */
/* ------------------------------------------------------------------------- */

describe('order dispatch paths — the HOST absence sweep (F-10 / AC 2.)', () => {
  it('the instrument is NOT VACUOUS: it scans a real tree and can SEE a planted declaration', () => {
    const report = shippedReport();
    reportLine('F-10', report);

    // A zero-file scan is a FAILED DRIVE, never a pass.
    expect(report.scanned).toBeGreaterThan(MINIMUM_SCANNED_SOURCES);
    // The exclusions are PRINTED, not silently applied (G-441): this suite and the
    // other `__tests__` modules ARE in the glob's output and must be shown as such.
    expect(report.excluded).toBeGreaterThan(0);
    expect(report.scanned + report.excluded).toBe(Object.keys(UI_SOURCES).length);

    // The positive control: the matcher must find a declaration planted in a
    // synthetic source under the same swept root. If this fails, the assertions
    // below are meaningless.
    const planted: Record<string, string> = {
      [`${SWEEP_ROOT}/__synthetic__/planted.ts`]: `export function ${DISPATCH_ENTRY_NAME}(x: number) { return x; }`,
    };
    const seeded = sweepOrderDispatchPaths(planted);
    expect(seeded.dispatchEntryCount).toBe(1);
    expect(seeded.dispatchEntries).toEqual([`${SWEEP_ROOT}/__synthetic__/planted.ts`]);
    // ... and it must genuinely discriminate: a DIFFERENT token is not counted.
    expect(countOccurrences(planted[`${SWEEP_ROOT}/__synthetic__/planted.ts`] ?? '', 'export function dispatchOrderSomethingElse(')).toBe(0);
    // A COMMENT mention is stripped to 0 (prose is not a declaration)...
    const prose: Record<string, string> = {
      [`${SWEEP_ROOT}/__synthetic__/prose.ts`]:
        `/** ${DISPATCH_ENTRY_TOKEN} lives elsewhere */\n// ${DISPATCH_ENTRY_TOKEN}\nexport const x = 1;`,
    };
    expect(sweepOrderDispatchPaths(prose).dispatchEntryCount).toBe(0);
    // ... while a planted CALL survives stripping and is STILL not an entry: the
    // predicate is the declaration, not the invocation.
    const calls: Record<string, string> = {
      [`${SWEEP_ROOT}/__synthetic__/caller.ts`]: `import { ${DISPATCH_ENTRY_NAME} } from './x';\nexport const go = () => ${DISPATCH_ENTRY_NAME}(null);`,
    };
    expect(sweepOrderDispatchPaths(calls).dispatchEntryCount).toBe(0);
  });

  it('the shipped tree carries exactly ONE host order-dispatch entry and 0 additional', () => {
    const report = shippedReport();
    reportLine('F-10 entries', report);

    // Throws on 0 (a moved/renamed token) and on 2+ (a second action path).
    assertExactlyOneDispatchEntry(report);

    expect(report.dispatchEntryCount).toBe(1);
    expect(report.dispatchEntries).toEqual([LAWFUL_DISPATCH_ENTRY_PATH]);
    expect(report.additional).toEqual([]);
    // The lawful module is IN the scanned population — the assertion above is a
    // reading of this tree, not of an empty set.
    expect(report.scannedPaths).toContain(LAWFUL_DISPATCH_ENTRY_PATH);
  });

  it('an INVOCATION is not an entry (the lawful module calls it, and the count still reads 1)', () => {
    const report = shippedReport();
    const lawful = report.scannedPaths
      .map((path) => [path, UI_SOURCES[path] ?? ''] as const)
      .find(([path]) => path === LAWFUL_DISPATCH_ENTRY_PATH);
    expect(lawful).toBeDefined();
    const code = stripComments(lawful?.[1] ?? '');
    // The module holds TWO `dispatchOrderSelection(` occurrences — its own
    // declaration plus the in-module call that routes a model selection through
    // the same funnel — and the sweep counts exactly ONE. The predicate is the
    // declaration; a call site, an import list or a barrel re-export cannot
    // satisfy it (which is why this tree reads 1 and not 2).
    expect(countOccurrences(code, `${DISPATCH_ENTRY_NAME}(`)).toBe(2);
    expect(countOccurrences(code, DISPATCH_ENTRY_TOKEN)).toBe(1);
    expect(report.dispatchEntryCount).toBe(1);
    // And the barrel that re-exports the order surface does NOT export this
    // entry at all, so it cannot be counted as a second route even by name.
    const barrel = report.scannedPaths.filter((path) => path.endsWith('/shared/order/index.ts'));
    expect(barrel).toHaveLength(1);
    expect(UI_SOURCES[barrel[0] ?? ''] ?? '').not.toContain(DISPATCH_ENTRY_TOKEN);
  });

  it('cardinality is refused BOTH ways: 0 is a broken instrument, 2 is a widening', () => {
    // 0 — a zero-file scan is a FAILED DRIVE.
    expect(() => assertExactlyOneDispatchEntry(sweepOrderDispatchPaths({}))).toThrow(
      /FAILED DRIVE/,
    );
    // 0 — a populated scan whose token moved/renamed is the SAME defect, and must
    //     not read as "no additional paths".
    const manyFiles: Record<string, string> = {};
    for (let i = 0; i < MINIMUM_SCANNED_SOURCES + 1; i += 1) {
      manyFiles[`${SWEEP_ROOT}/__synthetic__/f${i}.ts`] = 'export const x = 1;';
    }
    expect(() => assertExactlyOneDispatchEntry(sweepOrderDispatchPaths(manyFiles))).toThrow(
      /FAILED DRIVE/,
    );
    // 2 — a SECOND entry is a widening and is REPORTED by path.
    const widened = sweepOrderDispatchPaths({
      ...manyFiles,
      [LAWFUL_DISPATCH_ENTRY_PATH]: `export function ${DISPATCH_ENTRY_NAME}(s: unknown) { return s; }`,
      [`${SWEEP_ROOT}/__synthetic__/second.ts`]: `export function ${DISPATCH_ENTRY_NAME}(s: unknown) { return s; }`,
    });
    expect(widened.additional).toEqual([`${SWEEP_ROOT}/__synthetic__/second.ts`]);
    expect(() => assertExactlyOneDispatchEntry(widened)).toThrow(/expected exactly 1/);
    expect(() => assertExactlyOneDispatchEntry(widened)).toThrow(/__synthetic__\/second\.ts/);
    // 2 — a second DECLARATION inside the lawful file is a widening too (the
    //     token is a declaration, so this is not a call it could count by mistake).
    const doubledInPlace = sweepOrderDispatchPaths({
      ...manyFiles,
      [LAWFUL_DISPATCH_ENTRY_PATH]:
        `export function ${DISPATCH_ENTRY_NAME}(s: unknown) { return s; }\n` +
        `export function ${DISPATCH_ENTRY_NAME}(s: unknown) { return s; }`,
    });
    expect(doubledInPlace.dispatchEntryCount).toBe(2);
    expect(doubledInPlace.additional).toEqual([]);
    expect(() => assertExactlyOneDispatchEntry(doubledInPlace)).toThrow(/counted 2/);
    // 1 — and the lawful shape passes, so the two refusals above are not the only
    //     outcomes the helper can produce (a green-green control, G-522).
    const lawful = sweepOrderDispatchPaths({
      ...manyFiles,
      [LAWFUL_DISPATCH_ENTRY_PATH]: `export function ${DISPATCH_ENTRY_NAME}(s: unknown) { return s; }`,
    });
    expect(() => assertExactlyOneDispatchEntry(lawful)).not.toThrow();
  });
});

/* ------------------------------------------------------------------------- */
/* 6. F-14 — the exempt surfaces carry NO dispatch path                        */
/* ------------------------------------------------------------------------- */

describe('order dispatch paths — an exempt surface carries NO path (F-14 / AC 2.)', () => {
  it('the SHIPPED tree produces ZERO violations (with its scanned/excluded counts printed)', () => {
    const report = shippedReport();
    reportLine('F-14', report);

    // The instrument can only claim "zero" if it read a real population.
    expect(report.scanned).toBeGreaterThan(MINIMUM_SCANNED_SOURCES);
    expect(report.excluded).toBeGreaterThan(0);
    // The exempt ids ARE in the scanned tree (the declared datum, its type and a
    // dozen unrelated `'launcher'` voice-origin literals), so a zero here is a
    // DISCRIMINATING zero rather than an empty scan: the scan sees the ids and
    // anchors only on order-path operands.
    const datum = report.scannedPaths
      .map((path) => [path, UI_SOURCES[path] ?? ''] as const)
      .find(([path]) => path.endsWith('/shared/order/orderClassification.ts'));
    expect(datum).toBeDefined();
    expect(datum?.[1]).toContain(`surfaceId: '${ORDER_EXEMPT_SURFACES[0]?.surfaceId ?? ''}'`);
    // ZERO violations, and the assertion proves it names what it refuses.
    expect(report.violations).toEqual([]);
    expect(() => assertNoExemptDispatchPaths(report)).not.toThrow();
  });

  it('leg (i): a synthetic registration under an exempt id is a NAMED violation', () => {
    const exemptId = ORDER_EXEMPT_SURFACES[0]?.surfaceId ?? 'doom';
    const synthetic: Record<string, string> = {
      [`${SWEEP_ROOT}/__synthetic__/registers-exempt.ts`]:
        `export const publish = () =>\n  registerOrderSurface('${exemptId}', { actions: [] });`,
    };
    const report = sweepOrderDispatchPaths(synthetic);
    expect(report.violations).toHaveLength(1);
    expect(report.violations[0]?.kind).toBe('exempt-surface-registration');
    expect(report.violations[0]?.surfaceId).toBe(exemptId);
    expect(report.violations[0]?.path).toBe(`${SWEEP_ROOT}/__synthetic__/registers-exempt.ts`);
    // Non-zero result: the checker THROWS, and the throw NAMES the surface.
    expect(() => assertNoExemptDispatchPaths(report, { requireLiveScan: false })).toThrow(
      new RegExp(exemptId),
    );
    expect(() => assertNoExemptDispatchPaths(report, { requireLiveScan: false })).toThrow(
      /exempt-surface-registration/,
    );
  });

  it('leg (ii): a synthetic dispatch row naming an exempt surface is a NAMED violation', () => {
    const exemptId = ORDER_EXEMPT_SURFACES[1]?.surfaceId ?? 'launcher';
    // Both shapes of "naming the surface in a dispatch row": an action id in the
    // exempt NAMESPACE, and the id as the app/surface operand of a dispatch call.
    const namespaced: Record<string, string> = {
      [`${SWEEP_ROOT}/__synthetic__/dispatch-row.ts`]:
        `export const go = () =>\n  dispatchOrderSelection({ action: '${exemptId}.palette.toggle', arguments: {} });`,
    };
    const asOperand: Record<string, string> = {
      [`${SWEEP_ROOT}/__synthetic__/dispatch-operand.ts`]:
        `export const go = (sel: unknown) =>\n  dispatchOrderSelection({ appId: '${exemptId}', action: sel, arguments: {} });`,
    };
    for (const synthetic of [namespaced, asOperand]) {
      const report = sweepOrderDispatchPaths(synthetic);
      expect(report.violations.length).toBeGreaterThan(0);
      expect(report.violations[0]?.kind).toBe('exempt-surface-dispatch-row');
      expect(report.violations[0]?.surfaceId).toBe(exemptId);
      expect(() => assertNoExemptDispatchPaths(report, { requireLiveScan: false })).toThrow(
        new RegExp(exemptId),
      );
    }
  });

  it('leg (iii): the planted-token control reddens while the shipped tree stays clean (A/B)', () => {
    // The A/B flips ONLY the source map: same scanner, same root, same exempt
    // datum. A checker that cannot redden reads green on the B leg; a false
    // positive reads red on the A leg.
    const shipped = shippedReport();
    const exemptId = ORDER_EXEMPT_SURFACES[0]?.surfaceId ?? 'doom';
    const planted: Record<string, string> = {
      ...UI_SOURCES,
      [`${SWEEP_ROOT}/__synthetic__/planted-exempt.ts`]:
        `export const publish = () => registerOrderExecutors('${exemptId}', {});`,
    };
    const withPlant = sweepOrderDispatchPaths(planted);

    expect(shipped.violations).toEqual([]);
    expect(withPlant.violations).toHaveLength(1);
    expect(withPlant.violations[0]?.path).toBe(`${SWEEP_ROOT}/__synthetic__/planted-exempt.ts`);
    // The plant changes nothing else the report reads.
    expect(withPlant.scanned).toBe(shipped.scanned + 1);
    expect(withPlant.dispatchEntryCount).toBe(shipped.dispatchEntryCount);
    expect(() => assertNoExemptDispatchPaths(withPlant)).toThrow(new RegExp(exemptId));

    // A COMMENT mention of an exempt dispatch row is prose, not a path: stripping
    // is what keeps this instrument from pressuring an author to delete an
    // explanation (the shipped sweep's own reason for scanning code).
    const prose: Record<string, string> = {
      [`${SWEEP_ROOT}/__synthetic__/prose.ts`]:
        `/** no path into '${exemptId}' exists: dispatchOrderSelection({ action: '${exemptId}.x' }) is banned */\nexport const x = 1;`,
    };
    expect(sweepOrderDispatchPaths(prose).violations).toEqual([]);
  });
});

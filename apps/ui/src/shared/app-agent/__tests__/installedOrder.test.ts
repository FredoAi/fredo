/**
 * Spec #3291 ST-3 — the installed ORDER declaration read and the population
 * enumerator (QA rows F-5, F-6, F-7, F-8).
 *
 * The declaration lives in the package MANIFEST and is read by the HOST, so it
 * reaches this webview on the reply that already carries the snapshot leg
 * (`orders` on the SAME pair). This suite drives that seam with the REAL wire
 * shapes — an ABSENT key for "declares nothing", a present array for a declaration
 * — through a stubbed `adapterBridge` (the shipped spy pattern,
 * `installedSnapshot.test.ts:47-62`), and never with an authoring type.
 *
 * The rows, and the defect world each one rejects:
 *
 *  - **F-5a** a present record set registers through the SHIPPED registry (one
 *    surface, one executor census keyed by the declared ids, value the REAL route
 *    descriptor `installedOrderExecutorFor(record)`). Defect: a consumer that registers nothing,
 *    or a different executor value, or a PARALLEL registry the census cannot read.
 *  - **F-5b** the ABSENT key registers NOTHING — `listOrderSurfaceAppIds()` and the
 *    declared count are unchanged. Defect: an empty surface registered for an app
 *    that declares nothing (every count moves for nothing).
 *  - **F-6** a row the declarability rule refuses is registered NOWHERE and is
 *    REPORTED as a population failure. Defect: the refusal is silently dropped.
 *  - **F-7** the enumerator reports ONE observation: an installed `0` is READABLE
 *    (`installedPopulation === 'observed'`), and the counts are PRINTED.
 *  - **F-8** a failed read is a FAILURE, never a zero: the marker is not
 *    `'observed'`, the failure names the app, and BOTH assertions throw.
 *
 * The DESCRIPTOR (`installedOrderExecutorFor(record)`) is asserted ONLY as the pairing
 * value (D-13): no row here invokes it, reads it as behaviour, or is credited as an
 * acted outcome — its production consumer is #3433's dispatcher.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { adapterBridge } from '../../utils/adapterBridge';
import {
  INSTALLED_ORDER_REPLY_UNAVAILABLE,
  INSTALLED_SNAPSHOT_REPLY_EVENT,
  INSTALLED_SNAPSHOT_REQUEST_EVENT,
  INSTALLED_SNAPSHOT_TIMEOUT_MS,
  readInstalledOrderDeclarations,
  readInstalledOrderPopulation,
} from '../index';
import type { InstalledSnapshotReply } from '../index';
import {
  WIREFRAME_ORDER_SURFACE,
  assertInstalledPopulationObserved,
  assertOrderCoverageTotal,
  listOrderSurfaceAppIds,
  readOrderCoverage,
  readOrderSurface,
  recordInstalledOrderPopulation,
  registerWireframeOrderSurface,
  resetInstalledOrderPopulationForTests,
  type InstalledOrderActionRecord,
} from '../../order';
import {
  installedOrderExecutorFor,
  readOrderExecutorsForTests,
  resetOrderExecutorsForTests,
} from '../../order/orderClassification';
import { resetOrderSurfacesForTests } from '../../order/actionRisk';
import type { InstalledAppEntry } from '../../installed-apps/types';

/** One declaration record in the host's camelCase wire projection. */
function record(
  id: string,
  overrides: Partial<InstalledOrderActionRecord> = {},
): InstalledOrderActionRecord {
  return {
    id,
    label: 'Create note',
    description: 'Create a note with the given text.',
    risk: 'changing',
    undoable: true,
    args: [],
    ...overrides,
  };
}

/** One installed listing entry (the shape `listInstalledApps()` resolves). */
function entry(id: string): InstalledAppEntry {
  return {
    id,
    displayName: id,
    version: '1.0.0',
    enginesFredo: '^1',
    installedAt: '2026-12-12T00:00:00.000Z',
    windowLabel: `installed-${id}`,
    state: 'working',
  };
}

/**
 * What the host answers for one installed app:
 *   - an array → a reply carrying `orders` with that set;
 *   - `'absent'` → a reply with NO `orders` key (the wire's "declares nothing");
 *   - `'no-reply'` → the host never answers (the timeout leg).
 */
type ReplyPlanEntry = 'absent' | 'no-reply' | readonly InstalledOrderActionRecord[];

interface Transport {
  readonly requests: { readonly requestId: string; readonly appId: string }[];
}

/**
 * Stub the bridge: `listen` registers the handler, `emit` records the request and
 * answers it on the NEXT microtask (the seam registers its listener a microtask
 * before it emits, so a synchronous answer would race its own registration), and
 * `invoke` answers the installed listing.
 */
function stubBridge(
  plan: Readonly<Record<string, ReplyPlanEntry>>,
  listed: readonly InstalledAppEntry[] | Error,
): Transport {
  const handlers = new Map<string, (payload: unknown) => void>();
  const requests: { requestId: string; appId: string }[] = [];

  vi.spyOn(adapterBridge, 'listen').mockImplementation(
    async (event: string, onEvent: (payload: unknown) => void) => {
      handlers.set(event, onEvent);
      return () => {
        handlers.delete(event);
      };
    },
  );

  vi.spyOn(adapterBridge, 'emit').mockImplementation(
    async (event: string, payload?: unknown) => {
      if (event !== INSTALLED_SNAPSHOT_REQUEST_EVENT) return;
      const request = payload as { requestId: string; appId: string };
      requests.push(request);
      const planned = plan[request.appId];
      if (planned === undefined || planned === 'no-reply') return;
      const reply: InstalledSnapshotReply =
        planned === 'absent'
          ? { requestId: request.requestId, ok: false, reason: 'closed' }
          : { requestId: request.requestId, ok: false, reason: 'closed', orders: planned };
      queueMicrotask(() => {
        handlers.get(INSTALLED_SNAPSHOT_REPLY_EVENT)?.(reply);
      });
    },
  );

  if (listed instanceof Error) {
    vi.spyOn(adapterBridge, 'invoke').mockRejectedValue(listed);
  } else {
    vi.spyOn(adapterBridge, 'invoke').mockResolvedValue(listed);
  }

  return { requests };
}

beforeEach(() => {
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetInstalledOrderPopulationForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetInstalledOrderPopulationForTests();
});

/* ------------------------------------------------------------------------- */
/* F-5 — the consumer leg: the real wire shape registers through the pair      */
/* ------------------------------------------------------------------------- */

describe('Spec #3291 F-5 — the reply registers through the SHIPPED registry', () => {
  it('(a) a present record set registers ONE surface and its executor census', async () => {
    const notesCreate = record('notes.create');
    stubBridge({ 'notes-app': [notesCreate] }, []);

    const read = await readInstalledOrderDeclarations('notes-app');
    expect(read.failure).toBe('');
    expect(read.records).toHaveLength(1);

    // The SHIPPED declaration registry (not a second map) carries it…
    expect(listOrderSurfaceAppIds()).toContain('notes-app');
    expect(readOrderSurface('notes-app')?.actions.map((action) => action.id)).toEqual([
      'notes.create',
    ]);
    // …and the census is the declared-id union, paired with the REAL route descriptor.
    const census = readOrderExecutorsForTests('notes-app');
    expect(Object.keys(census ?? {})).toEqual(['notes.create']);
    expect(census?.['notes.create']).toEqual(installedOrderExecutorFor(notesCreate));
    // The SAME report reads the population — there is no second registry.
    expect(readOrderCoverage().declared).toBe(1);
    console.info(
      `[installed-order F-5a] declared=${readOrderCoverage().declared} ` +
        `censusKeys=${Object.keys(census ?? {}).join(',')} executor=${JSON.stringify(
          census?.['notes.create'],
        )}`,
    );
  });

  it('(b) the ABSENT key registers NOTHING (no empty surface, no count change)', async () => {
    stubBridge({ 'notes-app': 'absent' }, []);
    const before = listOrderSurfaceAppIds().length;
    const declaredBefore = readOrderCoverage().declared;

    const read = await readInstalledOrderDeclarations('notes-app');
    expect(read.records).toBeNull();
    expect(read.failure).toBe('');
    expect(listOrderSurfaceAppIds()).toHaveLength(before);
    expect(listOrderSurfaceAppIds()).not.toContain('notes-app');
    expect(readOrderCoverage().declared).toBe(declaredBefore);
  });

  it('(c) is registered by NO-ONE else: the census reads the shipped surface, last wins', async () => {
    stubBridge({ 'notes-app': [record('notes.create')] }, []);
    await readInstalledOrderDeclarations('notes-app');
    expect(readOrderCoverage().declared).toBe(1);

    // A second registration REPLACES (the shipped registrars' contract) rather
    // than adding a second population — which is what a parallel map would do.
    stubBridge({ 'notes-app': [record('notes.create'), record('notes.purge')] }, []);
    await readInstalledOrderDeclarations('notes-app');
    expect(readOrderSurface('notes-app')?.actions).toHaveLength(2);
    expect(readOrderCoverage().declared).toBe(2);
  });
});

/* ------------------------------------------------------------------------- */
/* F-6 — the registrar is fail-closed and REPORTS the refusal                  */
/* ------------------------------------------------------------------------- */

describe('Spec #3291 F-6 — a record the rule refuses is unregistered AND reported', () => {
  it('refuses `risk: "unknown"` (a verdict, never a declaration) and names it', async () => {
    stubBridge({ 'notes-app': [record('notes.bad', { risk: 'unknown' as never })] }, []);

    const read = await readInstalledOrderDeclarations('notes-app');
    expect(read.failure).toBe('');
    // Registered NOWHERE…
    expect(readOrderSurface('notes-app')).toBeNull();
    expect(listOrderSurfaceAppIds()).not.toContain('notes-app');

    // …and REPORTED by the registrar on the next observation (never dropped).
    recordInstalledOrderPopulation({ complete: true, observed: true });
    const report = readOrderCoverage();
    expect(report.installedFailures).toHaveLength(1);
    expect(report.installedFailures[0]?.appId).toBe('notes-app');
    expect(report.installedFailures[0]?.reason).toMatch(/unknown/);
    expect(report.installedPopulation).toBe('not-observed');
  });

  it('refuses a `read` that declares `undoable: true` and names the field', async () => {
    stubBridge({ 'notes-app': [record('notes.read', { risk: 'read', undoable: true })] }, []);

    await readInstalledOrderDeclarations('notes-app');
    expect(readOrderSurface('notes-app')).toBeNull();

    recordInstalledOrderPopulation({ complete: true, observed: true });
    const report = readOrderCoverage();
    expect(report.installedFailures).toHaveLength(1);
    expect(report.installedFailures[0]?.reason).toMatch(/undoable/);
  });
});

/* ------------------------------------------------------------------------- */
/* F-7 — the enumerator reports ONE observation, and a `0` is READABLE         */
/* ------------------------------------------------------------------------- */

describe('Spec #3291 F-7 — the enumerator counts the installed population', () => {
  it('counts one installed app declaring 2, beside the shipped built-ins', async () => {
    registerWireframeOrderSurface();
    const baseline = readOrderCoverage().declared;
    const transport = stubBridge(
      {
        'notes-app': [
          record('notes.create'),
          record('notes.purge', {
            risk: 'destructive',
            undoable: false,
            consequence: 'Every note is deleted as soon as you confirm; this cannot be undone.',
          }),
        ],
        'empty-app': 'absent',
      },
      [entry('notes-app'), entry('empty-app')],
    );

    const report = await readInstalledOrderPopulation();
    console.info(
      `[installed-order F-7] apps=${report.apps.join(',')} declared=${report.declared} ` +
        `classified=${report.classified} unclassified=${report.unclassified.length} ` +
        `orphans=${report.orphans.length} installedPopulation=${report.installedPopulation} ` +
        `installedFailures=${report.installedFailures.length} requests=${transport.requests.length}`,
    );

    expect(transport.requests).toHaveLength(2);
    expect(report.declared).toBe(baseline + 2);
    expect(report.declared).toBe(WIREFRAME_ORDER_SURFACE.actions.length + 2);
    expect(report.classified).toBe(report.declared);
    expect(report.unclassified).toEqual([]);
    expect(report.orphans).toEqual([]);
    expect(report.apps).toContain('notes-app');
    // "declares nothing" is not a registered empty surface.
    expect(report.apps).not.toContain('empty-app');
    expect(report.installedPopulation).toBe('observed');
    expect(report.installedFailures).toEqual([]);
    expect(assertInstalledPopulationObserved(report)).toBe(report);
  });

  it('marks a ZERO installed population OBSERVED (a reading, not a silence)', async () => {
    registerWireframeOrderSurface();
    const before = readOrderCoverage();
    expect(before.installedPopulation).toBe('not-observed');
    stubBridge({}, []);

    const report = await readInstalledOrderPopulation();
    console.info(
      `[installed-order F-7 zero] declared=${report.declared} ` +
        `installedPopulation=${report.installedPopulation} ` +
        `installedFailures=${report.installedFailures.length}`,
    );

    // The SAME count as the unobserved read — only the MARKER discriminates, which
    // is exactly why it is asserted and never inferred (G-520).
    expect(report.declared).toBe(WIREFRAME_ORDER_SURFACE.actions.length);
    expect(report.installedPopulation).toBe('observed');
    expect(() => assertInstalledPopulationObserved(report)).not.toThrow();
  });
});

/* ------------------------------------------------------------------------- */
/* F-8 — a failed read is a FAILURE, never a zero                              */
/* ------------------------------------------------------------------------- */

describe('Spec #3291 F-8 — an unobserved or failed population fails closed', () => {
  it('a reply that never arrives names the app and fails BOTH assertions', async () => {
    vi.useFakeTimers();
    registerWireframeOrderSurface();
    stubBridge({ 'gone-app': 'no-reply' }, [entry('gone-app')]);

    const pending = readInstalledOrderPopulation();
    await vi.advanceTimersByTimeAsync(INSTALLED_SNAPSHOT_TIMEOUT_MS);
    const report = await pending;

    console.info(
      `[installed-order F-8] installedPopulation=${report.installedPopulation} ` +
        `installedFailures=${JSON.stringify(report.installedFailures)}`,
    );

    expect(report.installedFailures).toEqual([
      { appId: 'gone-app', reason: INSTALLED_ORDER_REPLY_UNAVAILABLE },
    ]);
    expect(report.installedPopulation).toBe('not-observed');
    // The count is a ZERO for that app — and the failure beside it is what keeps
    // "declares nothing" distinguishable from "could not be read".
    expect(report.declared).toBe(WIREFRAME_ORDER_SURFACE.actions.length);
    expect(() => assertOrderCoverageTotal()).toThrow(/gone-app/);
    expect(() => assertInstalledPopulationObserved(report)).toThrow(/gone-app/);
  });

  it('a refused LISTING is observed: false, and is still a named failure', async () => {
    registerWireframeOrderSurface();
    stubBridge({}, new Error('the listing was not a list'));

    const report = await readInstalledOrderPopulation();
    expect(report.installedPopulation).toBe('not-observed');
    expect(report.installedFailures).toHaveLength(1);
    expect(report.installedFailures[0]?.appId).toBe('');
    expect(report.installedFailures[0]?.reason.trim()).not.toBe('');
    expect(() => assertInstalledPopulationObserved(report)).toThrow(/not observed/);
  });

  it('a MALFORMED entry is a failure, not a silently skipped app', async () => {
    registerWireframeOrderSurface();
    stubBridge({}, [{ ...entry('broken-app'), id: '' }]);

    const report = await readInstalledOrderPopulation();
    expect(report.installedFailures).toEqual([
      { appId: '', reason: 'malformed-installed-app-entry' },
    ]);
    expect(report.installedPopulation).toBe('not-observed');
  });
});

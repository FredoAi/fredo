/**
 * Spec #3245 ST-1 — the classification model AS DATA, and the totality assertion
 * that reddens when the shipped population is not covered (AC1 / AC4).
 *
 * The rows this suite carries (QA F-C1, F-C2, F-C5, F-C17), and the defect world
 * each one rejects:
 *
 *  - the MODEL is total over the closed vocabulary and binds `read` to AC1's
 *    word "benign" — a fifth class added with no row reddens the array equality,
 *    so "one vocabulary, one model" is a reading, not an intention;
 *  - the per-action TABLE is DERIVED through `classifyOrderAction`: the flip
 *    control below moves a row when a supplied declaration's `risk` moves, which
 *    a hand-written table could not do;
 *  - COVERAGE is total: 14 of 14 declared (the Spec #3467 Wireframe surface),
 *    14 of 14 executors, 1 app — and the assertion throws for an executor with
 *    no declaration, a declaration with no executor, an unclassified
 *    declaration, and an EMPTY registry (a zero population is a failed drive,
 *    never a pass);
 *  - `unknown` is a verdict: the negative leg proves the classifier still speaks
 *    it, so "no row reads unknown" cannot be satisfied by a classifier that
 *    never produces it.
 *
 * Registration honesty (G-525): this suite SUPPLIES the registration it measures
 * (`registerWireframeOrderSurface()`), which is exactly what the product's mount
 * does; the production call site is pinned independently by
 * `applications/wireframe/__tests__/orderSurfaceRegistration.test.tsx`. With
 * nothing registered the report reads `declared: 0` and the assertion THROWS.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ORDER_CLASSIFICATION_MODEL,
  OrderCoverageError,
  assertInstalledPopulationObserved,
  assertOrderCoverageTotal,
  installedOrderExecutorFor,
  orderClassificationTable,
  readOrderCoverage,
  readOrderExecutorsForTests,
  recordInstalledOrderPopulation,
  registerInstalledOrderSurface,
  registerOrderExecutors,
  resetInstalledOrderPopulationForTests,
  resetOrderExecutorsForTests,
  type InstalledOrderActionRecord,
  type OrderClassificationRow,
} from '../orderClassification';
import {
  ORDER_RISK_CLASSES,
  classifyOrder,
  classifyOrderAction,
  listOrderSurfaceAppIds,
  readOrderSurface,
  registerOrderSurface,
  resetOrderSurfacesForTests,
  unknownOrderClassification,
} from '../actionRisk';
import {
  WIREFRAME_DELETE_ACTION,
  WIREFRAME_FILL_ACTION,
  WIREFRAME_ORDER_EXECUTORS,
  WIREFRAME_ORDER_SURFACE,
  registerWireframeOrderSurface,
} from '../wireframeOrderSurface';
import {
  TERMINAL_ORDER_SURFACE,
  registerTerminalOrderSurface,
} from '../terminalOrderSurface';
import { WIREFRAME_APP_ID } from '../../../applications/wireframe/model/document';
import type { FredoOrderAction, FredoOrderSurface } from '../orderActions';

/** A legal fixture declaration (registration refuses anything else). */
function action(overrides: Partial<FredoOrderAction> = {}): FredoOrderAction {
  return {
    id: 'fixture.action',
    label: 'Fixture action',
    description: 'A fixture action.',
    risk: 'changing',
    undoable: true,
    args: [],
    ...overrides,
  };
}

function executor(): () => void {
  return () => undefined;
}

beforeEach(() => {
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetInstalledOrderPopulationForTests();
});

afterEach(() => {
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetInstalledOrderPopulationForTests();
});

/* ------------------------------------------------------------------------- */
/* F-C5 — the model is data: one row per closed class, `read` = "benign"      */
/* ------------------------------------------------------------------------- */

describe('orderClassification — the model is one row per class, `read` bound to "benign"', () => {
  it('has EXACTLY four rows, one per member of the closed vocabulary, in ITS order', () => {
    // The control: a FIFTH vocabulary member (or a deleted one) breaks this
    // equality — the model cannot silently stop being total over the classes.
    expect(ORDER_CLASSIFICATION_MODEL).toHaveLength(4);
    expect(ORDER_CLASSIFICATION_MODEL.map((row) => row.risk)).toEqual([...ORDER_RISK_CLASSES]);
    expect(new Set(ORDER_CLASSIFICATION_MODEL.map((row) => row.risk)).size).toBe(
      ORDER_RISK_CLASSES.length,
    );
  });

  it('binds `read` to the acceptance term "benign" (AC1\'s middle word, in one place)', () => {
    expect(ORDER_CLASSIFICATION_MODEL.map((row) => row.term)).toEqual([
      'benign',
      'changing',
      'destructive',
      'unresolved',
    ]);
  });

  it('states each class\'s effect and the gate\'s treatment of it', () => {
    const byRisk = new Map(ORDER_CLASSIFICATION_MODEL.map((row) => [row.risk, row]));
    expect(byRisk.get('read')).toEqual({
      risk: 'read',
      term: 'benign',
      mutates: false,
      resolution: 'run',
    });
    expect(byRisk.get('changing')).toEqual({
      risk: 'changing',
      term: 'changing',
      mutates: true,
      resolution: 'confirm',
    });
    expect(byRisk.get('destructive')).toEqual({
      risk: 'destructive',
      term: 'destructive',
      mutates: true,
      resolution: 'confirm',
    });
    expect(byRisk.get('unknown')).toEqual({
      risk: 'unknown',
      term: 'unresolved',
      mutates: false,
      resolution: 'ask-or-refuse',
    });
  });

  it('carries NO per-action datum (the model is not a second risk authority)', () => {
    // G-494: per-action risk stays the DECLARATION's (`orderActions.ts`). A row
    // that grew an `actionId`/`id`/`risk` pair per action would be a second
    // table the gate could disagree with — the defect the flip control in the
    // next block exists to detect.
    for (const row of ORDER_CLASSIFICATION_MODEL) {
      expect(Object.keys(row).sort()).toEqual(['mutates', 'resolution', 'risk', 'term']);
    }
  });
});

/* ------------------------------------------------------------------------- */
/* F-C1 — the per-action table is DERIVED, never transcribed                 */
/* ------------------------------------------------------------------------- */

describe('orderClassification — the per-action table is DERIVED from the declarations', () => {
  it('yields the shipped FOURTEEN rows in declaration order, with the bound classes', () => {
    const rows = orderClassificationTable(WIREFRAME_APP_ID, WIREFRAME_ORDER_SURFACE);
    expect(rows).toHaveLength(14);
    expect(rows.map((row) => [row.actionId, row.risk, row.undoable])).toEqual([
      ['wireframe.selection.describe', 'read', false],
      ['wireframe.document.describe', 'read', false],
      ['wireframe.document.compose', 'changing', true],
      ['wireframe.element.add', 'changing', true],
      ['wireframe.element.update', 'changing', true],
      ['wireframe.element.fill', 'changing', true],
      ['wireframe.element.duplicate', 'changing', true],
      ['wireframe.element.delete', 'destructive', true],
      ['wireframe.element.toggleLock', 'changing', true],
      ['wireframe.element.reorder', 'changing', true],
      ['wireframe.group.create', 'changing', true],
      ['wireframe.group.ungroup', 'changing', true],
      ['wireframe.page.setPreset', 'changing', true],
      ['wireframe.document.new', 'destructive', false],
    ]);
    expect(rows.map((row) => row.label)).toEqual([
      'Describe selection',
      'Read document',
      'Compose layout',
      'Add element',
      'Update element',
      'Fill element',
      'Duplicate element',
      'Delete element',
      'Toggle element lock',
      'Reorder elements',
      'Group elements',
      'Ungroup elements',
      'Set page preset',
      'Create a new document',
    ]);
    for (const row of rows) {
      expect(row.appId).toBe(WIREFRAME_APP_ID);
    }
  });

  it('each row EQUALS the declaration it came from (not a transcription)', () => {
    const rows = orderClassificationTable(WIREFRAME_APP_ID, WIREFRAME_ORDER_SURFACE);
    WIREFRAME_ORDER_SURFACE.actions.forEach((declaration, index) => {
      const row: OrderClassificationRow = rows[index];
      expect(row.actionId).toBe(declaration.id);
      expect(row.label).toBe(declaration.label);
      expect(row.risk).toBe(declaration.risk);
      expect(row.undoable).toBe(declaration.undoable);
      expect(row.consequence).toBe(declaration.consequence ?? null);
    });
  });

  it('DISCRIMINATING CONTROL: flipping a supplied declaration\'s risk moves the row (G-509)', () => {
    // Defect world: a table transcribed from the shipped literals reads the same
    // four rows here AND on the broken tree. Only a DERIVED row follows a moved
    // declaration — which is what this control asserts.
    const flipped: FredoOrderSurface = {
      actions: WIREFRAME_ORDER_SURFACE.actions.map((declaration) =>
        declaration.id === WIREFRAME_FILL_ACTION.id
          ? { ...declaration, risk: 'destructive' as const }
          : declaration,
      ),
    };
    const flippedRows = orderClassificationTable('fixture', flipped);
    const fill = flippedRows.find((row) => row.actionId === WIREFRAME_FILL_ACTION.id);
    expect(fill?.risk).toBe('destructive');
    // …and the shipped surface still reads the declared class, so the control
    // proves the DERIVATION rather than a global misread.
    const shipped = orderClassificationTable(WIREFRAME_APP_ID, WIREFRAME_ORDER_SURFACE);
    expect(shipped.find((row) => row.actionId === WIREFRAME_FILL_ACTION.id)?.risk).toBe('changing');
  });

  it('handles the one-action and zero-action edges (no phantom row, no crash)', () => {
    expect(orderClassificationTable('fixture', { actions: [action()] })).toHaveLength(1);
    expect(orderClassificationTable('fixture', { actions: [] })).toEqual([]);
  });
});

/* ------------------------------------------------------------------------- */
/* F-C1 / F-C2 — totality over the registry, and `unknown` still exists       */
/* ------------------------------------------------------------------------- */

describe('orderClassification — coverage is TOTAL over the shipped population', () => {
  beforeEach(() => {
    registerWireframeOrderSurface();
  });

  it('reports 14 of 14 declared, 14 of 14 executors, 1 app (the executed count)', () => {
    const report = assertOrderCoverageTotal();
    // Spec #3291 ST-4 — the WHOLE report, re-cut to the extended field list (the
    // ordered field list IS the contract). Deliberately `toEqual`, never
    // `toMatchObject`: this row is the installed population's only regression
    // invariant, and a matcher that ignored a new field would delete it.
    expect(report).toEqual({
      apps: [WIREFRAME_APP_ID],
      declared: 14,
      classified: 14,
      unclassified: [],
      orphans: [],
      exempt: [
        { surfaceId: 'doom', provenance: 'decided', declared: 0 },
        { surfaceId: 'launcher', provenance: 'proposed', declared: 0 },
      ],
      // No enumeration ran in this suite: the honest default, never a guessed zero.
      installedPopulation: 'not-observed',
      installedFailures: [],
    });
    // "14 of 14 executors" — the census half of the report, stated explicitly
    // because the report itself carries orphans rather than a count.
    expect(Object.keys(WIREFRAME_ORDER_EXECUTORS)).toHaveLength(14);
  });

  it('readOrderCoverage() returns the SAME report without throwing (diagnosable)', () => {
    expect(readOrderCoverage()).toEqual(assertOrderCoverageTotal());
  });

  it('every declared action has exactly ONE class, and none of them is unknown', () => {
    const rows = orderClassificationTable(WIREFRAME_APP_ID, WIREFRAME_ORDER_SURFACE);
    expect(new Set(rows.map((row) => row.actionId)).size).toBe(14);
    for (const row of rows) {
      expect(ORDER_RISK_CLASSES as readonly string[]).toContain(row.risk);
      expect(row.risk).not.toBe('unknown');
    }
  });

  it('NEGATIVE LEG: an id no app declares still classifies the FROZEN unknown', () => {
    // So "no row reads unknown" cannot be satisfied by a classifier that never
    // produces unknown at all.
    expect(classifyOrder(WIREFRAME_APP_ID, 'wireframe.no.such.action')).toBe(
      unknownOrderClassification(),
    );
    // And a declaration whose risk was deleted (a bypassed registration)
    // classifies unknown BY IDENTITY — never a class that reports undoable.
    const bypassed = { ...WIREFRAME_FILL_ACTION, risk: undefined } as unknown as FredoOrderAction;
    expect(classifyOrderAction(bypassed)).toBe(unknownOrderClassification());
  });

  it('MUTATION CONTROL: dropping a declaration reads declared:13 and a non-empty orphans', () => {
    const three: FredoOrderSurface = {
      actions: WIREFRAME_ORDER_SURFACE.actions.filter(
        (declaration) => declaration.id !== WIREFRAME_DELETE_ACTION.id,
      ),
    };
    // The executor census from the mount is unchanged, so one mechanism is now
    // unpaired — the half a declaration-only count cannot see.
    registerOrderSurface(WIREFRAME_APP_ID, three);
    const report = readOrderCoverage();
    expect(report.declared).toBe(13);
    expect(report.classified).toBe(13);
    expect(report.orphans).toEqual([{ appId: WIREFRAME_APP_ID, actionId: WIREFRAME_DELETE_ACTION.id }]);
    expect(() => assertOrderCoverageTotal()).toThrow(OrderCoverageError);
  });
});

/* ------------------------------------------------------------------------- */
/* F-C17 — the assertion REDDENS in every direction (R-4b / R-4c)             */
/* ------------------------------------------------------------------------- */

describe('orderClassification — the totality assertion fails closed', () => {
  it('throws for an EXECUTOR with no declaration (direction 1)', () => {
    registerOrderSurface('fixture', { actions: [action()] });
    registerOrderExecutors('fixture', {
      'fixture.action': executor(),
      'fixture.orphan': executor(),
    });
    // readOrderCoverage() still SPEAKS the report (that is its job)…
    expect(readOrderCoverage().orphans).toEqual([
      { appId: 'fixture', actionId: 'fixture.orphan' },
    ]);
    // …and the assertion refuses it.
    expect(() => assertOrderCoverageTotal()).toThrow(OrderCoverageError);
    expect(() => assertOrderCoverageTotal()).toThrow(/unpaired/);
  });

  it('throws for a DECLARATION with no executor (direction 2)', () => {
    registerOrderSurface('fixture', {
      actions: [action({ id: 'fixture.first' }), action({ id: 'fixture.second' })],
    });
    registerOrderExecutors('fixture', { 'fixture.first': executor() });
    expect(readOrderCoverage().orphans).toEqual([
      { appId: 'fixture', actionId: 'fixture.second' },
    ]);
    expect(() => assertOrderCoverageTotal()).toThrow(/fixture\.second/);
  });

  it('throws for a surface registered with NO executor census at all', () => {
    // Fail closed: "no executor declared" is not "no executor needed".
    registerOrderSurface('fixture', { actions: [action()] });
    expect(() => assertOrderCoverageTotal()).toThrow(OrderCoverageError);
  });

  it('throws on an EMPTY registry (a zero population is a failed drive)', () => {
    expect(() => assertOrderCoverageTotal()).toThrow(/zero population/);
    // Spec #3291 ST-4 — the second whole-report row, re-cut for the same reason.
    expect(readOrderCoverage()).toEqual({
      apps: [],
      declared: 0,
      classified: 0,
      unclassified: [],
      orphans: [],
      exempt: [
        { surfaceId: 'doom', provenance: 'decided', declared: 0 },
        { surfaceId: 'launcher', provenance: 'proposed', declared: 0 },
      ],
      installedPopulation: 'not-observed',
      installedFailures: [],
    });
  });

  it('NON-VACUITY for the unclassified column: an unreadable declaration reads unknown', () => {
    // The registry-scope list can only be asserted EMPTY on the shipped tree
    // (registration now refuses a declarable unknown), so the column's reddening
    // is proven at the supplied-surface seam — a pure call, no registration.
    const unreadable = { ...action(), risk: undefined } as unknown as FredoOrderAction;
    const rows = orderClassificationTable('bogus', { actions: [unreadable] });
    expect(rows).toHaveLength(1);
    expect(rows[0].risk).toBe('unknown');
    expect(rows[0].undoable).toBe(false);
    expect(rows[0].consequence).toBeNull();
  });
});

/* ------------------------------------------------------------------------- */
/* Spec #3291 ST-4 — the installed population, the exemption datum and the     */
/* reddening control on BOTH tiers                                            */
/* ------------------------------------------------------------------------- */

/** One installed declaration record (the host's camelCase wire projection). */
function installedRecord(
  overrides: Partial<InstalledOrderActionRecord> = {},
): InstalledOrderActionRecord {
  return {
    id: 'installed.note.create',
    label: 'Create note',
    description: 'Create a note with the given text.',
    risk: 'changing',
    undoable: true,
    args: [],
    ...overrides,
  };
}

/* ------------------------------------------------------------------------- */
/* F-12 — the exemption datum is REPORTED, and the terminal is not a member    */
/* ------------------------------------------------------------------------- */

describe('Spec #3291 F-12 — the exemption datum is DECLARED, and the terminal is inside the census', () => {
  it('reports doom (decided) then launcher (proposed), each declaring NOTHING', () => {
    registerWireframeOrderSurface();
    registerTerminalOrderSurface();

    const report = readOrderCoverage();
    // The counts are PRINTED: this row's claim is a set and a count, so a green
    // exit over an empty population would be a failed drive (G-524/G-586).
    console.info(
      `[order coverage #3291] apps=${report.apps.join(',')} declared=${report.declared} ` +
        `classified=${report.classified} unclassified=${report.unclassified.length} ` +
        `orphans=${report.orphans.length} ` +
        `exempt=${report.exempt.map((member) => `${member.surfaceId}:${member.declared}`).join(',')} ` +
        `installedPopulation=${report.installedPopulation} ` +
        `installedFailures=${report.installedFailures.length}`,
    );

    // EXACT and IN ORDER — the datum, not a derivation of it.
    expect(report.exempt).toEqual([
      { surfaceId: 'doom', provenance: 'decided', declared: 0 },
      { surfaceId: 'launcher', provenance: 'proposed', declared: 0 },
    ]);

    // The terminal is NOT exempt: its shipped actions are INSIDE the count.
    expect(report.exempt.map((member) => member.surfaceId)).not.toContain('terminal');
    expect(report.apps).toContain('terminal');
    expect(report.declared).toBe(
      WIREFRAME_ORDER_SURFACE.actions.length + TERMINAL_ORDER_SURFACE.actions.length,
    );
    // The pinned reading, beside the derived one. Spec #3467 extended Wireframe
    // from 4 to 14 actions, so with the terminal's TWO actions the shipped
    // built-in population is 16 (14 + 2). The PROPERTY this pin protects is
    // unchanged: the installed population must never leak into the built-in
    // count (Assertion: installed population is added only by
    // `registerInstalledOrderSurface`).
    expect(report.declared).toBe(16);
    expect(report.classified).toBe(16);
    expect(report.unclassified).toEqual([]);
    expect(report.orphans).toEqual([]);
    expect(() => assertOrderCoverageTotal()).not.toThrow();
  });

  it('does not INFER exemption: an unregistered `doom` is still a DECLARED member', () => {
    // Today `doom` registers no order surface, so an INFERRED set ("not
    // registered, therefore exempt") reads identically here — which is why the
    // datum is a const and the discriminating control is F-13's probe below.
    registerWireframeOrderSurface();
    expect(readOrderCoverage().apps).not.toContain('doom');
    expect(readOrderCoverage().exempt[0]).toEqual({
      surfaceId: 'doom',
      provenance: 'decided',
      declared: 0,
    });
  });
});

/* ------------------------------------------------------------------------- */
/* F-13 — an added path into an exempt surface REDDENS the census             */
/* ------------------------------------------------------------------------- */

describe('Spec #3291 F-13 — a declaration on an exempt surface THROWS, naming the surface', () => {
  it('reddens for `doom`, and the zero reading returns once the probe is disposed', () => {
    registerWireframeOrderSurface();
    const dispose = registerOrderSurface('doom', { actions: [action({ id: 'doom.run' })] });

    expect(readOrderCoverage().exempt[0]).toEqual({
      surfaceId: 'doom',
      provenance: 'decided',
      declared: 1,
    });
    // A REPORT is not a gate: the assertion must refuse it too.
    expect(() => assertOrderCoverageTotal()).toThrow(OrderCoverageError);
    expect(() => assertOrderCoverageTotal()).toThrow(/doom/);

    dispose();
    // The zero reading is RE-TAKEN, so the throw is attributable to the probe.
    expect(readOrderCoverage().exempt[0]?.declared).toBe(0);
    expect(() => assertOrderCoverageTotal()).not.toThrow();
  });

  it('reddens for `launcher` (the proposed member) on the same terms', () => {
    registerWireframeOrderSurface();
    const dispose = registerOrderSurface('launcher', { actions: [action({ id: 'launcher.focus' })] });

    expect(readOrderCoverage().exempt[1]).toEqual({
      surfaceId: 'launcher',
      provenance: 'proposed',
      declared: 1,
    });
    expect(() => assertOrderCoverageTotal()).toThrow(/launcher/);

    dispose();
    expect(readOrderCoverage().exempt[1]?.declared).toBe(0);
  });

  it('reddens on an EXECUTOR census alone (no declaration needed)', () => {
    registerWireframeOrderSurface();
    const dispose = registerOrderExecutors('doom', { 'doom.run': executor() });
    expect(readOrderCoverage().exempt[0]?.declared).toBe(0);
    expect(() => assertOrderCoverageTotal()).toThrow(/doom/);
    dispose();
  });
});

/* ------------------------------------------------------------------------- */
/* F-7 / F-8 — the census reports the installed population on the same terms   */
/* ------------------------------------------------------------------------- */

describe('Spec #3291 F-7/F-8 — the installed population and the failure that is never a zero', () => {
  it('counts an installed app declaring 2 beside the shipped built-ins', () => {
    registerWireframeOrderSurface();
    const baseline = readOrderCoverage().declared;
    const notesCreateRecord = installedRecord({ id: 'notes.create' });
    const dispose = registerInstalledOrderSurface('notes-app', [
      notesCreateRecord,
      installedRecord({
        id: 'notes.purge',
        risk: 'destructive',
        undoable: false,
        consequence: 'Every note is deleted as soon as you confirm; this cannot be undone.',
      }),
    ]);
    recordInstalledOrderPopulation({ complete: true, observed: true });

    const report = assertOrderCoverageTotal();
    console.info(
      `[installed-order census] apps=${report.apps.join(',')} declared=${report.declared} ` +
        `classified=${report.classified} unclassified=${report.unclassified.length} ` +
        `orphans=${report.orphans.length} installedPopulation=${report.installedPopulation} ` +
        `installedFailures=${report.installedFailures.length}`,
    );

    expect(report.declared).toBe(baseline + 2);
    expect(report.classified).toBe(report.declared);
    expect(report.unclassified).toEqual([]);
    expect(report.orphans).toEqual([]);
    expect(report.apps).toContain('notes-app');
    expect(report.installedPopulation).toBe('observed');
    expect(report.installedFailures).toEqual([]);
    // The pairing VALUE is the REAL route descriptor — never invoked, never read as behaviour.
    const census = readOrderExecutorsForTests('notes-app');
    expect(Object.keys(census ?? {})).toEqual(['notes.create', 'notes.purge']);
    expect(census?.['notes.create']).toEqual(installedOrderExecutorFor(notesCreateRecord));
    expect(assertInstalledPopulationObserved(report)).toBe(report);

    dispose();
    resetInstalledOrderPopulationForTests();
    expect(readOrderCoverage().declared).toBe(baseline);
  });

  it('an unobserved census FAILS CLOSED (it is not a zero)', () => {
    registerWireframeOrderSurface();
    const report = readOrderCoverage();
    expect(report.installedPopulation).toBe('not-observed');
    expect(report.installedFailures).toEqual([]);
    // The count reads exactly like an observed zero population; only the MARKER
    // tells them apart, so the two-tier receipt refuses this one.
    expect(() => assertInstalledPopulationObserved(report)).toThrow(/not observed/);
    // …and the declared-population assertion still holds: they are different claims.
    expect(() => assertOrderCoverageTotal()).not.toThrow();
  });

  it('a FAILED read is a failure: named, not observed, and BOTH assertions throw', () => {
    registerWireframeOrderSurface();
    recordInstalledOrderPopulation({
      complete: false,
      observed: true,
      failures: [{ appId: 'notes-app', reason: 'reply-unavailable' }],
    });

    const report = readOrderCoverage();
    expect(report.installedFailures).toEqual([
      { appId: 'notes-app', reason: 'reply-unavailable' },
    ]);
    expect(report.installedPopulation).toBe('not-observed');
    expect(() => assertOrderCoverageTotal()).toThrow(/notes-app/);
    expect(() => assertInstalledPopulationObserved(report)).toThrow(/notes-app/);
  });

  it('an EMPTY declaration set registers NOTHING (an empty surface is not a declaration)', () => {
    registerWireframeOrderSurface();
    const before = listOrderSurfaceAppIds().length;
    const dispose = registerInstalledOrderSurface('notes-app', []);
    expect(listOrderSurfaceAppIds()).toHaveLength(before);
    expect(readOrderSurface('notes-app')).toBeNull();
    expect(readOrderCoverage().installedFailures).toEqual([]);
    dispose();
  });

  it('a registrar refusal is REPORTED on the next observation, never dropped', () => {
    registerWireframeOrderSurface();
    registerInstalledOrderSurface('notes-app', [
      installedRecord({ id: 'notes.bad', risk: 'unknown' as never }),
    ]);
    expect(readOrderSurface('notes-app')).toBeNull();

    recordInstalledOrderPopulation({ complete: true, observed: true });
    const report = readOrderCoverage();
    expect(report.installedFailures).toHaveLength(1);
    expect(report.installedFailures[0]?.appId).toBe('notes-app');
    expect(report.installedFailures[0]?.reason).toMatch(/unknown/);
    expect(report.installedPopulation).toBe('not-observed');
  });
});

/* ------------------------------------------------------------------------- */
/* F-9 — the reddening control: an `unknown` verdict THROWS on BOTH tiers      */
/* ------------------------------------------------------------------------- */

describe('Spec #3291 F-9 — the reddening control, with an unreddened pass case beside it', () => {
  it('(a) PASS: a valid declaration plus its executor returns with unclassified === []', () => {
    registerOrderSurface('probe-app', { actions: [action({ id: 'probe.valid' })] });
    registerOrderExecutors('probe-app', { 'probe.valid': executor() });
    expect(assertOrderCoverageTotal().unclassified).toEqual([]);
  });

  it('(b) RED, built-in: a risk mutated PAST registration is unclassified and throws', () => {
    const probe = action({ id: 'probe.mutated' });
    registerOrderSurface('probe-app', { actions: [probe] });
    registerOrderExecutors('probe-app', { 'probe.mutated': executor() });

    // Registration REFUSES `unknown`, so the probe mutates PAST it — and the
    // LANDING assertion runs FIRST: a registration that silently ignored the probe
    // would otherwise read identically to a correct one (the non-vacuity guard).
    (probe as unknown as { risk: string }).risk = 'unknown';
    expect(readOrderSurface('probe-app')?.actions[0]?.risk).toBe('unknown');

    expect(readOrderCoverage().unclassified).toEqual([
      { appId: 'probe-app', actionId: 'probe.mutated' },
    ]);
    expect(() => assertOrderCoverageTotal()).toThrow(OrderCoverageError);
    expect(() => assertOrderCoverageTotal()).toThrow(/probe-app\/probe\.mutated/);
  });

  it('(c) RED, installed: the same probe through the registrar throws the same', () => {
    const probe = installedRecord({ id: 'notes.mutated' });
    registerInstalledOrderSurface('notes-app', [probe]);
    recordInstalledOrderPopulation({ complete: true, observed: true });

    (probe as unknown as { risk: string }).risk = 'unknown';
    expect(readOrderSurface('notes-app')?.actions[0]?.risk).toBe('unknown');

    expect(readOrderCoverage().unclassified).toEqual([
      { appId: 'notes-app', actionId: 'notes.mutated' },
    ]);
    expect(() => assertOrderCoverageTotal()).toThrow(/notes-app\/notes\.mutated/);
  });

  it('(d) after the probe is disposed the pass case reads again', () => {
    const probe = installedRecord({ id: 'notes.probe' });
    const dispose = registerInstalledOrderSurface('notes-app', [probe]);
    recordInstalledOrderPopulation({ complete: true, observed: true });
    expect(() => assertOrderCoverageTotal()).not.toThrow();

    (probe as unknown as { risk: string }).risk = 'unknown';
    expect(() => assertOrderCoverageTotal()).toThrow(OrderCoverageError);

    dispose();
    resetInstalledOrderPopulationForTests();
    // Nothing of the probe survives — the registry is empty, so the assertion's
    // failure would be the ZERO population, not the probe.
    expect(readOrderCoverage().apps).toEqual([]);
    expect(() => assertOrderCoverageTotal()).toThrow(/zero population/);
  });
});

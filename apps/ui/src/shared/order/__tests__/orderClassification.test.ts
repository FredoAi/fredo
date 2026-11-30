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
 *  - COVERAGE is total: 4 of 4 declared, 4 of 4 executors, 1 app — and the
 *    assertion throws for an executor with no declaration, a declaration with no
 *    executor, an unclassified declaration, and an EMPTY registry (a zero
 *    population is a failed drive, never a pass);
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
  assertOrderCoverageTotal,
  orderClassificationTable,
  readOrderCoverage,
  registerOrderExecutors,
  resetOrderExecutorsForTests,
  type OrderClassificationRow,
} from '../orderClassification';
import {
  ORDER_RISK_CLASSES,
  classifyOrder,
  classifyOrderAction,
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
});

afterEach(() => {
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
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
  it('yields the shipped FOUR rows in declaration order, with the bound classes', () => {
    const rows = orderClassificationTable(WIREFRAME_APP_ID, WIREFRAME_ORDER_SURFACE);
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => [row.actionId, row.risk, row.undoable])).toEqual([
      ['wireframe.selection.describe', 'read', false],
      ['wireframe.element.fill', 'changing', true],
      ['wireframe.element.delete', 'destructive', true],
      ['wireframe.document.new', 'destructive', false],
    ]);
    expect(rows.map((row) => row.label)).toEqual([
      'Describe selection',
      'Fill element',
      'Delete element',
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

  it('reports 4 of 4 declared, 4 of 4 executors, 1 app (the executed count)', () => {
    const report = assertOrderCoverageTotal();
    expect(report).toEqual({
      apps: [WIREFRAME_APP_ID],
      declared: 4,
      classified: 4,
      unclassified: [],
      orphans: [],
    });
    // "4 of 4 executors" — the census half of the report, stated explicitly
    // because the report itself carries orphans rather than a count.
    expect(Object.keys(WIREFRAME_ORDER_EXECUTORS)).toHaveLength(4);
  });

  it('readOrderCoverage() returns the SAME report without throwing (diagnosable)', () => {
    expect(readOrderCoverage()).toEqual(assertOrderCoverageTotal());
  });

  it('every declared action has exactly ONE class, and none of them is unknown', () => {
    const rows = orderClassificationTable(WIREFRAME_APP_ID, WIREFRAME_ORDER_SURFACE);
    expect(new Set(rows.map((row) => row.actionId)).size).toBe(4);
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

  it('MUTATION CONTROL: dropping a declaration reads declared:3 and a non-empty orphans', () => {
    const three: FredoOrderSurface = {
      actions: WIREFRAME_ORDER_SURFACE.actions.filter(
        (declaration) => declaration.id !== WIREFRAME_DELETE_ACTION.id,
      ),
    };
    // The executor census from the mount is unchanged, so one mechanism is now
    // unpaired — the half a declaration-only count cannot see.
    registerOrderSurface(WIREFRAME_APP_ID, three);
    const report = readOrderCoverage();
    expect(report.declared).toBe(3);
    expect(report.classified).toBe(3);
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
    expect(readOrderCoverage()).toEqual({
      apps: [],
      declared: 0,
      classified: 0,
      unclassified: [],
      orphans: [],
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

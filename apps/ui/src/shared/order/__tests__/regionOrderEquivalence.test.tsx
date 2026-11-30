/**
 * Spec #3246 C4 — the product-level AC2 equivalence pin (developer-authored).
 *
 * AC2 claims that "the same order given by typing the equivalent target reaches
 * the same outcome". The structural reason it CAN is R-2.1: the region is not an
 * order argument, so `buildOrderInvocation(appId, actionId, args)` — the shipped
 * fingerprint recipe — produces the SAME invocation for a region turn and wiring
 * that never mentions the region at all.
 *
 * This pin drives the REAL recipe (`buildOrderInvocation` from
 * `shared/order/orderActions.ts`, untouched by #3246) for both turns and then
 * feeds the two readings through the AC2 record builder. It is the counterpart of
 * the committed writer's `--self-check`: the writer proves the FORMAT, this proves
 * the PRODUCT produces equal identity for the two scopes — with a corrupted leg
 * (G-520) so a comparator that always answers "equal" cannot pass.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import {
  buildOrderInvocation,
  type OrderInvocation,
} from '@/shared/order/orderActions';
import {
  registerOrderSurface,
  resetOrderSurfacesForTests,
} from '@/shared/order/actionRisk';
import type { FredoOrderSurface } from '@/shared/order/orderActions';
import {
  regionOrderEquivalence,
  serializeRegionOrderEquivalence,
  type RegionOrderTurnReading,
} from '@/shared/app-intelligibility/regionMeasurement';

const APP_ID = 'wireframe';
const COMMIT = '84db9ccb583dc02d01c4e4b80752a63a3e7986dd';

/** The two actions this pin drives (fill is the region turn's target). */
const SURFACE: FredoOrderSurface = {
  actions: [
    {
      id: 'wireframe.element.fill',
      label: 'Fill element',
      description: 'Set the fill colour of one shape element.',
      risk: 'changing',
      undoable: true,
      args: [
        { name: 'elementId', type: 'string', required: true },
        { name: 'fill', type: 'string', required: true },
      ],
    },
    {
      id: 'wireframe.element.delete',
      label: 'Delete element',
      description: 'Delete one element from the wireframe.',
      risk: 'destructive',
      undoable: true,
      args: [{ name: 'elementId', type: 'string', required: true }],
    },
  ],
};

const ARGS = { elementId: 'e1', fill: '#ff0000' } as const;

/** The reading a live turn's span + dispatch record yield for one invocation. */
function reading(
  invocation: OrderInvocation,
  regionScope: RegionOrderTurnReading['regionScope'],
  outcome: RegionOrderTurnReading['outcome'] = 'performed',
): RegionOrderTurnReading {
  return {
    actionId: invocation.actionId,
    args: invocation.args,
    fingerprint: invocation.fingerprint,
    outcome,
    regionScope,
    ...(regionScope === 'region'
      ? { regionRect: { x: 120, y: 80, width: 640, height: 360 } }
      : {}),
  };
}

function runIdentity(over: Partial<{ commit: string; capturedAt: string; appId: string }> = {}) {
  return {
    commit: COMMIT,
    capturedAt: '2026-11-30T12:00:00.000Z',
    appId: APP_ID,
    ...over,
  };
}

/** `null` from the shipped recipe is a bug in this pin, never a silent skip. */
function invocation(actionId: string, args: Readonly<Record<string, string>> = ARGS): OrderInvocation {
  const built = buildOrderInvocation(APP_ID, actionId, args);
  if (built === null) throw new Error(`the shipped recipe refused a real invocation: ${actionId}`);
  return built;
}

beforeEach(() => {
  resetOrderSurfacesForTests();
  registerOrderSurface(APP_ID, SURFACE);
});

describe('#3246 AC2 — the region is not an argument, so the two turns share ONE identity (R-2.1)', () => {
  it('builds the IDENTICAL invocation for a region turn and its typed equivalent', () => {
    // The recipe has no region parameter at all: the two "turns" differ only in
    // what the composer sent alongside, never in what reaches the gate.
    const regionTurnInvocation = invocation('wireframe.element.fill');
    const typedTurnInvocation = invocation('wireframe.element.fill');

    expect(typedTurnInvocation).toEqual(regionTurnInvocation);
    expect(typedTurnInvocation.fingerprint).toBe(regionTurnInvocation.fingerprint);
    expect(typedTurnInvocation.risk).toBe('changing');
    expect(typedTurnInvocation.undoable).toBe(true);
  });

  it('the measured record reads ALL FOUR flags true for that pair', () => {
    const record = regionOrderEquivalence({
      runIdentity: runIdentity(),
      regionTurn: reading(invocation('wireframe.element.fill'), 'region'),
      typedTurn: reading(invocation('wireframe.element.fill'), 'app'),
    });

    expect(record.equivalent).toEqual({
      sameActionId: true,
      sameArgs: true,
      sameFingerprint: true,
      sameOutcome: true,
    });
    // The record still distinguishes the two turns by scope (R-2.3).
    expect(record.regionTurn.regionScope).toBe('region');
    expect(record.regionTurn.regionRect).toEqual({ x: 120, y: 80, width: 640, height: 360 });
    expect(record.typedTurn.regionScope).toBe('app');
  });

  it('serializes to the committed writer\'s exact byte shape', () => {
    const record = regionOrderEquivalence({
      runIdentity: runIdentity(),
      regionTurn: reading(invocation('wireframe.element.fill'), 'region'),
      typedTurn: reading(invocation('wireframe.element.fill'), 'app'),
    });
    expect(serializeRegionOrderEquivalence(record)).toBe(`${JSON.stringify(record, null, 2)}\n`);
  });
});

describe('#3246 AC2 — the comparator can say NO (corrupted-leg controls, G-520)', () => {
  it('a genuinely DIFFERENT action reads sameActionId AND sameFingerprint false', () => {
    const record = regionOrderEquivalence({
      runIdentity: runIdentity(),
      regionTurn: reading(invocation('wireframe.element.fill'), 'region'),
      typedTurn: reading(invocation('wireframe.element.delete', { elementId: 'e1' }), 'app'),
    });

    expect(record.equivalent.sameActionId).toBe(false);
    expect(record.equivalent.sameFingerprint).toBe(false);
    // The same document element and the same outcome — only the ACTION differs,
    // so a comparator that masked the difference behind one flag would be caught.
    expect(record.equivalent.sameOutcome).toBe(true);
  });

  it('a different argument VALUE reads sameArgs AND sameFingerprint false', () => {
    const record = regionOrderEquivalence({
      runIdentity: runIdentity(),
      regionTurn: reading(invocation('wireframe.element.fill'), 'region'),
      typedTurn: reading(invocation('wireframe.element.fill', { elementId: 'e1', fill: '#00ff00' }), 'app'),
    });

    expect(record.equivalent.sameArgs).toBe(false);
    expect(record.equivalent.sameFingerprint).toBe(false);
    expect(record.equivalent.sameActionId).toBe(true);
  });

  it('a different outcome reads sameOutcome false while the identity stays equal', () => {
    const record = regionOrderEquivalence({
      runIdentity: runIdentity(),
      regionTurn: reading(invocation('wireframe.element.fill'), 'region'),
      typedTurn: reading(invocation('wireframe.element.fill'), 'app', 'refused'),
    });

    expect(record.equivalent.sameOutcome).toBe(false);
    expect(record.equivalent.sameFingerprint).toBe(true);
  });

  it('refuses a record that cannot name its measured commit (the run-identity guard)', () => {
    expect(() =>
      regionOrderEquivalence({
        runIdentity: runIdentity({ commit: '' }),
        regionTurn: reading(invocation('wireframe.element.fill'), 'region'),
        typedTurn: reading(invocation('wireframe.element.fill'), 'app'),
      }),
    ).toThrow(/runIdentity\.commit/);
  });
});

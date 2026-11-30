/**
 * Spec #3246 C4 — the AC2 region-order equivalence record pins.
 *
 * The record is the SUCCESS METRIC's artifact, so the pins are about two things:
 *
 *   1. it is DERIVED — every reading is validated, the run identity must name its
 *      commit, and an absent field / ill scope / wrong-side region rect THROWS
 *      rather than defaulting (G-511: a placeholder is not a measurement); and
 *   2. it can say NO — each equality flag has a CORRUPTED-leg control (G-520): a
 *      comparator that always answers "equal" passes the matched case and must
 *      fail these.
 *
 * The predicates are the committed writer's
 * (`.opencode/tests/region-order/build-equivalence-record.mjs`), so the product
 * builder and the record's writer agree field-for-field (G-466).
 */

import { describe, expect, it } from 'vitest';

import {
  REGION_ORDER_OUTCOMES,
  REGION_ORDER_RECORD_AC,
  REGION_ORDER_RECORD_SCHEMA_VERSION,
  regionOrderEquivalence,
  serializeRegionOrderEquivalence,
  type RegionOrderEquivalenceInput,
} from '../regionMeasurement';

const COMMIT = '84db9ccb583dc02d01c4e4b80752a63a3e7986dd';

/** A loose, mutable view of the input — a capture as the live leg reads it. */
interface LooseCapture {
  runIdentity: Record<string, unknown>;
  regionTurn: Record<string, unknown>;
  typedTurn: Record<string, unknown>;
}

function validCapture(): LooseCapture {
  return {
    runIdentity: {
      commit: COMMIT,
      capturedAt: '2026-11-30T12:00:00.000Z',
      appId: 'wireframe',
    },
    regionTurn: {
      actionId: 'wireframe.element.fill',
      args: { elementId: 'e1', fill: '#ff0000' },
      fingerprint: 'fingerprint-e1-fill-ff0000',
      outcome: 'performed',
      regionScope: 'region',
      regionRect: { x: 120, y: 80, width: 640, height: 360 },
    },
    typedTurn: {
      actionId: 'wireframe.element.fill',
      args: { elementId: 'e1', fill: '#ff0000' },
      fingerprint: 'fingerprint-e1-fill-ff0000',
      outcome: 'performed',
      regionScope: 'app',
    },
  };
}

function capture(mutate: (draft: LooseCapture) => void = () => undefined): LooseCapture {
  const draft = JSON.parse(JSON.stringify(validCapture())) as LooseCapture;
  mutate(draft);
  return draft;
}

/** The builder validates at runtime, so a deliberately-broken capture is passed as-is. */
function build(draft: LooseCapture) {
  return regionOrderEquivalence(draft as unknown as RegionOrderEquivalenceInput);
}

describe('regionOrderEquivalence — the derived record (AC2)', () => {
  it('records the schema, the AC and the run identity verbatim', () => {
    const record = build(capture());

    expect(record.schemaVersion).toBe(REGION_ORDER_RECORD_SCHEMA_VERSION);
    expect(record.schemaVersion).toBe(1);
    expect(record.ac).toBe(REGION_ORDER_RECORD_AC);
    expect(record.ac).toBe('AC2');
    expect(record.runIdentity).toEqual({
      commit: COMMIT,
      capturedAt: '2026-11-30T12:00:00.000Z',
      appId: 'wireframe',
    });
  });

  it('a matched region/typed pair reads all four flags TRUE', () => {
    const record = build(capture());

    expect(record.equivalent).toEqual({
      sameActionId: true,
      sameArgs: true,
      sameFingerprint: true,
      sameOutcome: true,
    });
    // The turns keep their own scopes — the record distinguishes them while the
    // invocation identity stays equal (R-2.3).
    expect(record.regionTurn.regionScope).toBe('region');
    expect(record.regionTurn.regionRect).toEqual({ x: 120, y: 80, width: 640, height: 360 });
    expect(record.typedTurn.regionScope).toBe('app');
    expect(Object.prototype.hasOwnProperty.call(record.typedTurn, 'regionRect')).toBe(false);
  });

  it('compares args CANONICALLY — key order cannot make equal maps differ', () => {
    const record = build(
      capture((draft) => {
        draft.regionTurn.args = { fill: '#ff0000', elementId: 'e1' };
      }),
    );
    expect(record.equivalent.sameArgs).toBe(true);
  });

  describe('the corrupted-leg controls (G-520) — each flag can say NO', () => {
    it('a different actionId reads sameActionId false', () => {
      const record = build(
        capture((draft) => {
          draft.typedTurn.actionId = 'wireframe.element.delete';
        }),
      );
      expect(record.equivalent.sameActionId).toBe(false);
      // The fingerprint field was untouched, so ONLY the action-id flag moved —
      // the four flags are independent readings, not one masked comparison.
      expect(record.equivalent.sameFingerprint).toBe(true);
    });

    it('a different fingerprint reads sameFingerprint false', () => {
      const record = build(
        capture((draft) => {
          draft.typedTurn.fingerprint = 'fingerprint-different';
        }),
      );
      expect(record.equivalent.sameFingerprint).toBe(false);
      expect(record.equivalent.sameActionId).toBe(true);
    });

    it('a different argument VALUE reads sameArgs false', () => {
      const record = build(
        capture((draft) => {
          draft.typedTurn.args = { elementId: 'e1', fill: '#00ff00' };
        }),
      );
      expect(record.equivalent.sameArgs).toBe(false);
    });

    it('a different argument NAME reads sameArgs false', () => {
      const record = build(
        capture((draft) => {
          draft.typedTurn.args = { elementId: 'e1', colour: '#ff0000' };
        }),
      );
      expect(record.equivalent.sameArgs).toBe(false);
    });

    it('a different outcome reads sameOutcome false', () => {
      const record = build(
        capture((draft) => {
          draft.typedTurn.outcome = 'refused';
        }),
      );
      expect(record.equivalent.sameOutcome).toBe(false);
      expect(record.equivalent.sameFingerprint).toBe(true);
    });
  });
});

describe('regionOrderEquivalence — refused, never defaulted (G-511 / G-466)', () => {
  it('refuses an EMPTY runIdentity.commit — a record must name its measured run', () => {
    expect(() =>
      build(
        capture((draft) => {
          draft.runIdentity.commit = '';
        }),
      ),
    ).toThrow(/runIdentity\.commit/);
  });

  it('refuses a WHITESPACE commit and an absent one', () => {
    expect(() =>
      build(
        capture((draft) => {
          draft.runIdentity.commit = '   ';
        }),
      ),
    ).toThrow(/runIdentity\.commit/);
    expect(() =>
      build(
        capture((draft) => {
          delete draft.runIdentity.commit;
        }),
      ),
    ).toThrow(/runIdentity\.commit is missing/);
  });

  it('refuses an empty capturedAt / appId', () => {
    for (const key of ['capturedAt', 'appId']) {
      expect(() =>
        build(
          capture((draft) => {
            draft.runIdentity[key] = '';
          }),
        ),
      ).toThrow(new RegExp(`runIdentity\\.${key}`));
    }
  });

  it('refuses a reading that is MISSING a field', () => {
    for (const key of ['actionId', 'args', 'fingerprint', 'outcome', 'regionScope']) {
      expect(() =>
        build(
          capture((draft) => {
            delete draft.regionTurn[key];
          }),
        ),
      ).toThrow(new RegExp(`regionTurn\\.${key} is missing`));
    }
  });

  it('refuses a missing/absent TURN', () => {
    expect(() =>
      build(
        capture((draft) => {
          delete (draft as Partial<LooseCapture>).typedTurn;
        }),
      ),
    ).toThrow(/typedTurn is missing/);
  });

  it('refuses an ILL-SCOPED turn — the region turn must read `region`, the typed one `app`', () => {
    expect(() =>
      build(
        capture((draft) => {
          draft.regionTurn.regionScope = 'app';
        }),
      ),
    ).toThrow(/regionTurn\.regionScope must be "region"/);
    expect(() =>
      build(
        capture((draft) => {
          draft.typedTurn.regionScope = 'region';
        }),
      ),
    ).toThrow(/typedTurn\.regionScope must be "app"/);
  });

  it('refuses an empty action id or fingerprint, and an outcome/scope outside the closed sets', () => {
    expect(() =>
      build(
        capture((draft) => {
          draft.regionTurn.actionId = '  ';
        }),
      ),
    ).toThrow(/regionTurn\.actionId is empty/);
    expect(() =>
      build(
        capture((draft) => {
          draft.typedTurn.fingerprint = '';
        }),
      ),
    ).toThrow(/typedTurn\.fingerprint is empty/);
    expect(() =>
      build(
        capture((draft) => {
          draft.typedTurn.outcome = 'succeeded';
        }),
      ),
    ).toThrow(/typedTurn\.outcome/);
    expect(() =>
      build(
        capture((draft) => {
          draft.typedTurn.regionScope = 'window';
        }),
      ),
    ).toThrow(/typedTurn\.regionScope/);
  });

  it('refuses a region turn WITHOUT its rect and a typed turn CARRYING one (G-413)', () => {
    expect(() =>
      build(
        capture((draft) => {
          delete draft.regionTurn.regionRect;
        }),
      ),
    ).toThrow(/regionTurn\.regionRect must be PRESENT/);
    expect(() =>
      build(
        capture((draft) => {
          draft.typedTurn.regionRect = { x: 0, y: 0, width: 1, height: 1 };
        }),
      ),
    ).toThrow(/typedTurn\.regionRect must be ABSENT/);
  });

  it('refuses a non-object args reading', () => {
    expect(() =>
      build(
        capture((draft) => {
          draft.regionTurn.args = ['elementId', 'e1'];
        }),
      ),
    ).toThrow(/regionTurn\.args is not an object/);
  });

  it('declares exactly the four shipped outcomes', () => {
    expect([...REGION_ORDER_OUTCOMES]).toEqual([
      'performed',
      'needs-confirmation',
      'refused',
      'failed',
    ]);
  });
});

describe('serializeRegionOrderEquivalence — the record\'s canonical bytes', () => {
  it('is 2-space indented with a trailing newline, and parses back to the same record', () => {
    const record = build(capture());
    const text = serializeRegionOrderEquivalence(record);

    expect(text).toBe(`${JSON.stringify(record, null, 2)}\n`);
    expect(text.endsWith('\n')).toBe(true);
    expect(text).toContain('\n  "schemaVersion": 1,');
    expect(JSON.parse(text)).toEqual(record);
  });

  it('carries no regionRect key for the typed turn in the serialized text', () => {
    const text = serializeRegionOrderEquivalence(build(capture()));
    const parsed = JSON.parse(text) as {
      regionTurn: Record<string, unknown>;
      typedTurn: Record<string, unknown>;
    };
    expect(Object.prototype.hasOwnProperty.call(parsed.regionTurn, 'regionRect')).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(parsed.typedTurn, 'regionRect')).toBe(false);
  });
});

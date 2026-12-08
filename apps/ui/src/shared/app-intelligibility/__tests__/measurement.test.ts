/**
 * Spec #3244 ST-6 — the screen-read MEASUREMENT surface pins (AC-4).
 * Re-cut by Spec #3290 ST-2 for schema v3: the recorded subject is the STRUCTURED
 * LEG, which may be a component snapshot or a projection, and the record NAMES
 * which one it measured.
 *
 * AC-4's record must be DERIVED FROM A RUN (G-511), and the recorded NUMBER must be
 * one that can express a screen-read limit. These pins drive the REAL
 * `screenReadRecord`:
 *   1. the AC-4 number is the leg's `utf8Bytes` — derived from the leg the run
 *      produced — carried with its entity count, `truncated`, `bytesHeadroom` and
 *      the DERIVED `bindingCap`, and the caps in force come from the ONE constants
 *      for THAT leg;
 *   2. `screenshot.encodedImageTokens` is retained as RIG CONTEXT (NFR-1), never
 *      the limit — a constant across differently-sized screens must not change the
 *      AC-4 number;
 *   3. it REFUSES a run with no engine image-token readout (no fabricated number)
 *      and REFUSES a leg that claims to exceed its caps;
 *   4. a record round-trips through `serialize`/`parse`; a placeholder stub, an
 *      over-cap record, a self-inconsistent one, and a **v1/v2** record all FAIL.
 */

import { describe, expect, it } from 'vitest';

import {
  SCREEN_READ_RECORD_AC,
  SCREEN_READ_RECORD_SCHEMA_VERSION,
  deriveBindingCap,
  legCaps,
  legEntityCount,
  parseScreenReadRecord,
  screenReadRecord,
  serializeScreenReadRecord,
  type ScreenReadRunIdentity,
} from '@/shared/app-intelligibility/measurement';
import {
  SCREEN_OUTLINE_MAX_BYTES,
  SCREEN_OUTLINE_MAX_NODES,
  type ScreenOutline,
} from '@/shared/app-intelligibility/screenOutline';
import {
  SCREEN_SNAPSHOT_MAX_BYTES,
  SCREEN_SNAPSHOT_MAX_COMPONENTS,
  structuredLegBytes,
  type StructuredLeg,
} from '@/shared/app-intelligibility/screenSnapshot';

const RUN: ScreenReadRunIdentity = {
  commit: '8f7173829e3f341e3fc4bde68af3dd5b7c191d6f',
  capturedAt: '2026-11-26T12:00:00.000Z',
  appId: 'mission-monitor',
  injectionSpanId: '11111111-2222-3333-4444-555555555555',
};

const OUTLINE: ScreenOutline = {
  nodes: [
    { role: 'heading', name: 'Mission Monitor', tag: 'h1', bbox: [0, 0, 200, 24] },
    { role: 'button', name: 'Start run', tag: 'button', bbox: [0, 40, 80, 24] },
  ],
  truncated: false,
};

const PROJECTION_LEG: StructuredLeg = { leg: 'outline-projection', outline: OUTLINE };

const SNAPSHOT_LEG: StructuredLeg = {
  leg: 'snapshot',
  snapshot: {
    appId: 'mission-monitor',
    components: [
      { ref: 'm-1', component: 'heading', label: 'Mission Monitor', value: '', actions: [] },
      { ref: 'm-2', component: 'button', label: 'Start run', value: '', actions: ['start'] },
    ],
  },
  truncated: false,
};

describe('screenReadRecord — derived from a run, never hand-authored (G-511)', () => {
  it('records the SNAPSHOT leg’s bytes as the AC-4 number, with that leg’s caps', () => {
    const record = screenReadRecord({
      runIdentity: RUN,
      structured: SNAPSHOT_LEG,
      encodedImageTokens: 1120,
    });
    expect(record.schemaVersion).toBe(3);
    expect(record.schemaVersion).toBe(SCREEN_READ_RECORD_SCHEMA_VERSION);
    expect(record.ac).toBe(SCREEN_READ_RECORD_AC);
    expect(record.runIdentity).toEqual(RUN);
    // THE NUMBER, and WHICH LEG it belongs to.
    expect(record.structured.leg).toBe('snapshot');
    expect(record.structured.utf8Bytes).toBe(structuredLegBytes(SNAPSHOT_LEG));
    expect(record.structured.entityCount).toBe(2);
    expect(record.structured.truncated).toBe(false);
    expect(record.structured.bytesHeadroom).toBe(
      SCREEN_SNAPSHOT_MAX_BYTES - structuredLegBytes(SNAPSHOT_LEG),
    );
    expect(record.structured.bindingCap).toBe('none');
    // The screenshot leg's number is the value READ BACK from the run, retained as
    // rig-cost context — explicitly not the limit.
    expect(record.screenshot.encodedImageTokens).toBe(1120);
    // The caps are that LEG's ONE constants — never a second copy.
    expect(record.capsInForce).toEqual({
      maxEntities: SCREEN_SNAPSHOT_MAX_COMPONENTS,
      maxBytes: SCREEN_SNAPSHOT_MAX_BYTES,
    });
  });

  it('records a PROJECTION leg with the RETAINED projector’s caps (the region subject)', () => {
    // A region turn's leg is the projection forever, so the record must be able to
    // name and measure it — with the projector's own caps, not the snapshot's.
    const record = screenReadRecord({
      runIdentity: RUN,
      structured: PROJECTION_LEG,
      encodedImageTokens: 1120,
    });
    expect(record.structured.leg).toBe('outline-projection');
    expect(record.structured.utf8Bytes).toBe(structuredLegBytes(PROJECTION_LEG));
    expect(record.structured.entityCount).toBe(2);
    expect(record.capsInForce).toEqual({
      maxEntities: SCREEN_OUTLINE_MAX_NODES,
      maxBytes: SCREEN_OUTLINE_MAX_BYTES,
    });
  });

  it('REFUSES a run with no engine image-token readout — no fabricated number', () => {
    expect(() =>
      screenReadRecord({
        runIdentity: RUN,
        structured: SNAPSHOT_LEG,
        encodedImageTokens: null,
      }),
    ).toThrow(/image-token count/);
  });

  it('re-derives the byte count when the leg changes (freshness is observable)', () => {
    const before = screenReadRecord({
      runIdentity: RUN,
      structured: SNAPSHOT_LEG,
      encodedImageTokens: 3,
    });
    const smaller: StructuredLeg = {
      leg: 'snapshot',
      snapshot: {
        appId: 'mission-monitor',
        components:
          SNAPSHOT_LEG.leg === 'snapshot' ? [SNAPSHOT_LEG.snapshot.components[0]!] : [],
      },
      truncated: true,
    };
    const after = screenReadRecord({
      runIdentity: RUN,
      structured: smaller,
      encodedImageTokens: 3,
    });
    expect(after.structured.utf8Bytes).not.toBe(before.structured.utf8Bytes);
    expect(after.structured.entityCount).toBe(1);
    expect(after.structured.truncated).toBe(true);
  });
});

describe('the AC-4 number discriminates a screen, the image-token count does not', () => {
  // Two rungs of the same live ladder: identical encoded image tokens (the engine's
  // fixed cost for one window capture), very different leg sizes. This is the
  // discriminator the schema exists for — and it is proven with NO live app.
  const small: StructuredLeg = {
    leg: 'snapshot',
    snapshot: {
      appId: 'mission-monitor',
      components: Array.from({ length: 11 }, (_unused, index) => ({
        ref: `s-${index}`,
        component: 'button',
        label: `small control ${index}`,
        value: '',
        actions: [],
      })),
    },
    truncated: false,
  };
  const dense: StructuredLeg = {
    leg: 'snapshot',
    snapshot: {
      appId: 'mission-monitor',
      components: Array.from({ length: 68 }, (_unused, index) => ({
        ref: `d-${index}`,
        component: 'button',
        label: `dense control ${index}`,
        value: '',
        actions: [],
      })),
    },
    truncated: true,
  };

  it('differs by utf8Bytes while encodedImageTokens is identical', () => {
    const smallRecord = screenReadRecord({
      runIdentity: RUN,
      structured: small,
      encodedImageTokens: 840,
    });
    const denseRecord = screenReadRecord({
      runIdentity: RUN,
      structured: dense,
      encodedImageTokens: 840,
    });
    // The rig constant is EXPECTED to be identical — never a FAIL.
    expect(denseRecord.screenshot.encodedImageTokens).toBe(
      smallRecord.screenshot.encodedImageTokens,
    );
    // ...and the AC-4 number still discriminates.
    expect(denseRecord.structured.utf8Bytes).toBeGreaterThan(smallRecord.structured.utf8Bytes);
    expect(denseRecord.structured.entityCount).toBeGreaterThan(smallRecord.structured.entityCount);
    expect(denseRecord.structured.bytesHeadroom).toBeLessThan(
      smallRecord.structured.bytesHeadroom,
    );
  });

  it('derives all three bindingCap branches by ONE rule', () => {
    expect(deriveBindingCap(false, 10, SCREEN_SNAPSHOT_MAX_COMPONENTS)).toBe('none');
    // truncated with the entity count AT the cap: the entity cap bound.
    expect(
      deriveBindingCap(true, SCREEN_SNAPSHOT_MAX_COMPONENTS, SCREEN_SNAPSHOT_MAX_COMPONENTS),
    ).toBe('entities');
    // truncated with the entity count under the cap: the byte fitter trimmed, so
    // the byte budget was the last binder.
    expect(deriveBindingCap(true, 68, SCREEN_SNAPSHOT_MAX_COMPONENTS)).toBe('bytes');
  });
});

describe('the record refuses a leg that could not have crossed', () => {
  it('REFUSES an over-cap byte leg (snapshot arm)', () => {
    const huge: StructuredLeg = {
      leg: 'snapshot',
      snapshot: {
        appId: 'mission-monitor',
        components: [
          {
            ref: 'huge',
            component: 'button',
            label: 'x'.repeat(SCREEN_SNAPSHOT_MAX_BYTES + 16),
            value: '',
            actions: [],
          },
        ],
      },
      truncated: true,
    };
    expect(() =>
      screenReadRecord({ runIdentity: RUN, structured: huge, encodedImageTokens: 840 }),
    ).toThrow(/over the \d+-byte cap/);
  });

  it('REFUSES an over-cap entity count (snapshot arm)', () => {
    const tooMany: StructuredLeg = {
      leg: 'snapshot',
      snapshot: {
        appId: 'mission-monitor',
        components: Array.from({ length: SCREEN_SNAPSHOT_MAX_COMPONENTS + 1 }, (_unused, index) => ({
          ref: `${index}`,
          component: 'b',
          label: 'x',
          value: '',
          actions: [],
        })),
      },
      truncated: true,
    };
    expect(() =>
      screenReadRecord({ runIdentity: RUN, structured: tooMany, encodedImageTokens: 840 }),
    ).toThrow(/over the \d+-entity cap/);
  });

  it('the caps and the entity count come from the LEG, never from one shared constant', () => {
    // The control that makes the two-cap design meaningful: the two arms read
    // DIFFERENT caps, so a snapshot can never be judged against the projector's.
    expect(legCaps(SNAPSHOT_LEG)).toEqual({
      maxEntities: SCREEN_SNAPSHOT_MAX_COMPONENTS,
      maxBytes: SCREEN_SNAPSHOT_MAX_BYTES,
    });
    expect(legCaps(PROJECTION_LEG)).toEqual({
      maxEntities: SCREEN_OUTLINE_MAX_NODES,
      maxBytes: SCREEN_OUTLINE_MAX_BYTES,
    });
    expect(legEntityCount(SNAPSHOT_LEG)).toBe(2);
    expect(legEntityCount(PROJECTION_LEG)).toBe(2);
  });
});

describe('the committed record round-trips and refuses everything that is not a measurement', () => {
  it('serialize then parse returns the same record', () => {
    const record = screenReadRecord({
      runIdentity: RUN,
      structured: SNAPSHOT_LEG,
      encodedImageTokens: 640,
    });
    const text = serializeScreenReadRecord(record);
    expect(parseScreenReadRecord(text)).toEqual(record);
  });

  it('REFUSES a hand-authored stub with no measured numbers', () => {
    const stub = JSON.stringify({
      schemaVersion: SCREEN_READ_RECORD_SCHEMA_VERSION,
      ac: SCREEN_READ_RECORD_AC,
      runIdentity: RUN,
      structured: {
        leg: 'snapshot',
        utf8Bytes: 'PENDING',
        entityCount: null,
        truncated: false,
        bytesHeadroom: null,
        bindingCap: 'none',
      },
      screenshot: { encodedImageTokens: 'PENDING' },
      capsInForce: {
        maxEntities: SCREEN_SNAPSHOT_MAX_COMPONENTS,
        maxBytes: SCREEN_SNAPSHOT_MAX_BYTES,
      },
    });
    expect(() => parseScreenReadRecord(stub)).toThrow(/no measured number/);
  });

  it('REFUSES a v1 record — the retired premise must not be re-blessable', () => {
    const v1 = JSON.stringify({
      schemaVersion: 1,
      ac: SCREEN_READ_RECORD_AC,
      runIdentity: RUN,
      outline: { utf8Bytes: 1049, nodeCount: 11, truncated: false },
      screenshot: { encodedImageTokens: 840 },
      capsInForce: { maxNodes: SCREEN_OUTLINE_MAX_NODES, maxBytes: SCREEN_OUTLINE_MAX_BYTES },
    });
    expect(() => parseScreenReadRecord(v1)).toThrow(/AC-4 schema/);
  });

  it('REFUSES a v2 record — the outline-only premise is retired too', () => {
    const v2 = JSON.stringify({
      schemaVersion: 2,
      ac: SCREEN_READ_RECORD_AC,
      runIdentity: RUN,
      outline: {
        utf8Bytes: 1049,
        nodeCount: 11,
        truncated: false,
        bytesHeadroom: SCREEN_OUTLINE_MAX_BYTES - 1049,
        bindingCap: 'none',
      },
      screenshot: { encodedImageTokens: 840 },
      capsInForce: { maxNodes: SCREEN_OUTLINE_MAX_NODES, maxBytes: SCREEN_OUTLINE_MAX_BYTES },
    });
    expect(() => parseScreenReadRecord(v2)).toThrow(/AC-4 schema/);
  });

  it('REFUSES a record whose leg is not in the closed vocabulary', () => {
    const record = screenReadRecord({
      runIdentity: RUN,
      structured: SNAPSHOT_LEG,
      encodedImageTokens: 640,
    });
    const badLeg = { ...record, structured: { ...record.structured, leg: 'a-third-leg' } };
    expect(() => parseScreenReadRecord(JSON.stringify(badLeg))).toThrow(/no measured number/);
  });

  it('REFUSES a record that is not the AC-4 schema', () => {
    expect(() => parseScreenReadRecord('{"hello":"world"}')).toThrow(/AC-4 schema/);
    expect(() => parseScreenReadRecord('not json')).toThrow(/not valid JSON/);
  });

  it('REFUSES a record whose derived fields contradict its own numbers', () => {
    const record = screenReadRecord({
      runIdentity: RUN,
      structured: SNAPSHOT_LEG,
      encodedImageTokens: 640,
    });
    // A self-consistent-but-wrong headroom (the class the schema bump retires).
    const wrongHeadroom = {
      ...record,
      structured: { ...record.structured, bytesHeadroom: 1 },
    };
    expect(() => parseScreenReadRecord(JSON.stringify(wrongHeadroom))).toThrow(/bytesHeadroom/);
    // A binding cap that contradicts (truncated, entityCount, maxEntities).
    const wrongBinding = {
      ...record,
      structured: { ...record.structured, truncated: true, bindingCap: 'none' },
    };
    expect(() => parseScreenReadRecord(JSON.stringify(wrongBinding))).toThrow(/bindingCap/);
  });

  it('REFUSES a record that claims an over-cap leg crossed', () => {
    const record = screenReadRecord({
      runIdentity: RUN,
      structured: SNAPSHOT_LEG,
      encodedImageTokens: 640,
    });
    const overCap = {
      ...record,
      structured: {
        ...record.structured,
        utf8Bytes: SCREEN_SNAPSHOT_MAX_BYTES + 1,
        bytesHeadroom: 0,
      },
    };
    expect(() => parseScreenReadRecord(JSON.stringify(overCap))).toThrow(/over-cap/);
  });
});

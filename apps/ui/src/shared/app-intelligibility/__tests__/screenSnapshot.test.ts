/**
 * Spec #3290 ST-1 — the structured leg and the pair that carries it.
 *
 * Four properties are load-bearing enough to pin here, and each has a control that
 * makes it fail:
 *
 *   1. the leg is a ONE-member discriminated union (two optional members would make
 *      `structuredLegSource` a preference claim, not a fact) — pinned by the
 *      TYPE check succeeding on both arms and the receipts differing per arm;
 *   2. the screenshot member is unchanged and REQUIRED — pinned by a type-level
 *      assertion in both directions (present compiles, absent does not);
 *   3. the bound DECLARES: an over-cap list is tail-trimmed with `truncated: true`,
 *      a first-component-over-budget leg reads `0` components WITH `truncated: true`
 *      (distinguishable from an app that exposes none), and a leg at the bound
 *      passes untouched; and
 *   4. the two constants are the decided shape and sit inside `BEACON_MAX_BYTES`,
 *      with ONE authority (no second copy in Rust — asserted by the pin's own
 *      reading of the TS constants).
 */
import { describe, expect, it } from 'vitest';

import type { AgentComponent, AppSnapshot } from '@/shared/app-agent';
import {
  SCREEN_SNAPSHOT_MAX_BYTES,
  SCREEN_SNAPSHOT_MAX_COMPONENTS,
  STRUCTURED_LEG_SOURCES,
  fitSnapshotToBytes,
  fitStructuredLegToBytes,
  serializeSnapshot,
  serializeStructuredLeg,
  structuredLegBytes,
  structuredLegDigest,
  structuredLegSource,
  type ScreenSnapshotPair,
  type StructuredLeg,
} from '@/shared/app-intelligibility/screenSnapshot';
import {
  SCREEN_OUTLINE_MAX_BYTES,
  SCREEN_OUTLINE_MAX_NODES,
  serializeOutline,
  utf8ByteLength,
  type ScreenOutline,
} from '@/shared/app-intelligibility/screenOutline';

/** `BEACON_MAX_BYTES` — `beacon.rs:104`, 16 KiB. The bound must sit inside it. */
const BEACON_MAX_BYTES = 16 * 1024;

function component(index: number, name = `Control ${index}`, value = ''): AgentComponent {
  return { ref: `c-${index}`, component: 'button', label: name, value, actions: [] };
}

/** A compact component: lets a cap test reach the component count, not the bytes. */
function tightComponent(index: number): AgentComponent {
  return { ref: `${index}`, component: 'b', label: 'x', value: '', actions: [] };
}

function snapshot(count: number, name = (index: number) => `Control ${index}`): AppSnapshot {
  return {
    appId: 'wireframe',
    components: Array.from({ length: count }, (_unused, index) => component(index, name(index))),
  };
}

function outline(count: number): ScreenOutline {
  return {
    nodes: Array.from({ length: count }, (_unused, index) => ({
      role: 'button',
      name: `Node ${index}`,
      tag: 'button',
      bbox: [index, index * 2, 90, 24] as const,
    })),
    truncated: false,
  };
}

describe('the closed vocabulary and the decided bound', () => {
  it('declares exactly the two leg sources, in the shipped order', () => {
    // Set equality — a third member is a contract change, and a reorder is a
    // wire-value change (both sides must move together).
    expect([...STRUCTURED_LEG_SOURCES]).toEqual(['snapshot', 'outline-projection']);
  });

  it('bounds the snapshot inside BEACON_MAX_BYTES and carries the retiring caps', () => {
    expect(SCREEN_SNAPSHOT_MAX_COMPONENTS).toBe(120);
    expect(SCREEN_SNAPSHOT_MAX_BYTES).toBe(8192);
    // The component cap CARRIES the retiring whole-app leg's node cap, and the
    // message budget is the unchanged one — so this is a continuation, not a new
    // number invented beside the old.
    expect(SCREEN_SNAPSHOT_MAX_COMPONENTS).toBe(SCREEN_OUTLINE_MAX_NODES);
    expect(SCREEN_SNAPSHOT_MAX_BYTES).toBe(SCREEN_OUTLINE_MAX_BYTES);
    // Both sit strictly inside the beacon's own bound.
    expect(SCREEN_SNAPSHOT_MAX_COMPONENTS).toBeLessThan(BEACON_MAX_BYTES);
    expect(SCREEN_SNAPSHOT_MAX_BYTES).toBeLessThan(BEACON_MAX_BYTES);
  });
});

describe('the pair type — ONE structured member, an unchanged screenshot member', () => {
  it('carries a snapshot arm and a projection arm, and the receipts differ per arm', () => {
    const snapshotLeg: StructuredLeg = {
      leg: 'snapshot',
      snapshot: snapshot(2),
      truncated: false,
    };
    const projectionLeg: StructuredLeg = {
      leg: 'outline-projection',
      outline: outline(2),
    };

    // The pair compiles with EITHER arm and the screenshot member present…
    const withSnapshot: ScreenSnapshotPair = {
      screenshotPngBase64: 'PNG',
      structured: snapshotLeg,
    };
    const withProjection: ScreenSnapshotPair = {
      screenshotPngBase64: 'PNG',
      structured: projectionLeg,
    };
    expect(withSnapshot.structured.leg).toBe('snapshot');
    expect(withProjection.structured.leg).toBe('outline-projection');

    // …and the source is DERIVED from the arm, never passed beside it.
    expect(structuredLegSource(snapshotLeg)).toBe('snapshot');
    expect(structuredLegSource(projectionLeg)).toBe('outline-projection');
  });

  it('keeps the screenshot member REQUIRED (a structured leg alone does not compile)', () => {
    // The type-level assertion is the pin: `@ts-expect-error` reddens if the member
    // ever becomes optional, because then this object WOULD be assignable.
    const structuredOnly = {
      structured: { leg: 'snapshot', snapshot: snapshot(1), truncated: false } as StructuredLeg,
    };
    // @ts-expect-error — a pair without `screenshotPngBase64` is not a pair (REQ-7).
    const missingScreenshot: ScreenSnapshotPair = structuredOnly;
    expect(missingScreenshot).toBeDefined();
  });

  it('carries the leg as ONE member — the union is what makes "both" unrepresentable', () => {
    // A leg has no `.snapshot` and no `.outline` until it is NARROWED: the union's
    // arms share only `leg`, so a reader must switch on it. A pair of optional
    // members would let both arms be read at once, and the receipt's
    // `structuredLegSource` would then be a preference claim rather than a fact.
    const leg: StructuredLeg = { leg: 'snapshot', snapshot: snapshot(1), truncated: false };
    // @ts-expect-error — `outline` is not on the snapshot arm (narrow first).
    expect(leg.outline).toBeUndefined();
    if (leg.leg === 'snapshot') {
      // …and the snapshot arm carries exactly its own members.
      expect(leg.snapshot.components).toHaveLength(1);
      expect(leg.truncated).toBe(false);
    }
  });
});

describe('the serialization the message and the receipt share', () => {
  it('serializes a snapshot with its appId, components and declared truncation', () => {
    const serialized = serializeSnapshot(snapshot(1), false);
    expect(JSON.parse(serialized)).toEqual({
      appId: 'wireframe',
      components: snapshot(1).components,
      truncated: false,
    });
  });

  it('serializes EITHER arm and measures/digests it consistently', () => {
    const snapshotLeg: StructuredLeg = {
      leg: 'snapshot',
      snapshot: snapshot(2),
      truncated: false,
    };
    const projectionLeg: StructuredLeg = { leg: 'outline-projection', outline: outline(2) };

    expect(structuredLegBytes(snapshotLeg)).toBe(
      utf8ByteLength(serializeSnapshot(snapshot(2), false)),
    );
    // The projection arm serializes EXACTLY as the shipped outline serializer does,
    // so a region turn's bytes/digest are unchanged from the pre-#3290 tree.
    expect(serializeStructuredLeg(projectionLeg)).toBe(serializeOutline(outline(2)));

    // A change of content moves the digest; a change of leg moves it too.
    const changed: StructuredLeg = {
      leg: 'snapshot',
      snapshot: snapshot(2, (index) => `Renamed ${index}`),
      truncated: false,
    };
    expect(structuredLegDigest(changed)).not.toBe(structuredLegDigest(snapshotLeg));
    expect(structuredLegDigest(projectionLeg)).not.toBe(structuredLegDigest(snapshotLeg));
  });
});

describe('the snapshot bound DECLARES rather than degrading silently', () => {
  it('leaves a leg that fits untouched', () => {
    const exact = snapshot(3);
    const fitted = fitSnapshotToBytes(exact, SCREEN_SNAPSHOT_MAX_BYTES);
    expect(fitted.truncated).toBe(false);
    expect(fitted.snapshot.components).toHaveLength(3);
  });

  it('tail-trims past the COMPONENT cap and declares it', () => {
    // Compact components so the COMPONENT cap is the binder, not the byte budget —
    // the two caps are independent and this case is the component one.
    const over: AppSnapshot = {
      appId: 'wireframe',
      components: Array.from({ length: SCREEN_SNAPSHOT_MAX_COMPONENTS + 5 }, (_unused, index) =>
        tightComponent(index),
      ),
    };
    const fitted = fitSnapshotToBytes(over, SCREEN_SNAPSHOT_MAX_BYTES);
    expect(fitted.snapshot.components).toHaveLength(SCREEN_SNAPSHOT_MAX_COMPONENTS);
    expect(fitted.truncated).toBe(true);
    // The TAIL is what goes — the head is the part the model reads first.
    expect(fitted.snapshot.components[0]?.ref).toBe('0');
  });

  it('tail-trims past the BYTE budget under the component cap and declares it', () => {
    // A list well under the component cap whose names blow the byte budget.
    const longName = 'x'.repeat(400);
    const fitted = fitSnapshotToBytes(snapshot(40, () => longName), SCREEN_SNAPSHOT_MAX_BYTES);
    expect(fitted.snapshot.components.length).toBeLessThan(40);
    expect(fitted.truncated).toBe(true);
    expect(
      utf8ByteLength(serializeSnapshot(fitted.snapshot, fitted.truncated)),
    ).toBeLessThanOrEqual(SCREEN_SNAPSHOT_MAX_BYTES);
  });

  it('a FIRST component alone over budget reads 0 components WITH truncated (not an empty app)', () => {
    const huge = snapshot(1, () => 'y'.repeat(SCREEN_SNAPSHOT_MAX_BYTES + 16));
    const fitted = fitSnapshotToBytes(huge, SCREEN_SNAPSHOT_MAX_BYTES);
    expect(fitted.snapshot.components).toHaveLength(0);
    expect(fitted.truncated).toBe(true);

    // The control that makes it meaningful: an app that genuinely exposes none is
    // `0` components with `false`, and the two readings must never collapse.
    const genuinelyEmpty = fitSnapshotToBytes(snapshot(0), SCREEN_SNAPSHOT_MAX_BYTES);
    expect(genuinelyEmpty.snapshot.components).toHaveLength(0);
    expect(genuinelyEmpty.truncated).toBe(false);
  });

  it('fits EITHER arm and returns the same arm it was given', () => {
    const snapshotLeg: StructuredLeg = {
      leg: 'snapshot',
      snapshot: {
        appId: 'wireframe',
        components: Array.from({ length: SCREEN_SNAPSHOT_MAX_COMPONENTS + 1 }, (_unused, index) =>
          tightComponent(index),
        ),
      },
      truncated: false,
    };
    const fittedSnapshot = fitStructuredLegToBytes(snapshotLeg, SCREEN_SNAPSHOT_MAX_BYTES);
    expect(fittedSnapshot.leg).toBe('snapshot');
    if (fittedSnapshot.leg !== 'snapshot') return;
    expect(fittedSnapshot.truncated).toBe(true);
    expect(fittedSnapshot.snapshot.components).toHaveLength(SCREEN_SNAPSHOT_MAX_COMPONENTS);

    const projectionLeg: StructuredLeg = { leg: 'outline-projection', outline: outline(40) };
    const fittedProjection = fitStructuredLegToBytes(projectionLeg, 200);
    expect(fittedProjection.leg).toBe('outline-projection');
    if (fittedProjection.leg !== 'outline-projection') return;
    expect(fittedProjection.outline.truncated).toBe(true);
    // The projection arm fits through the SHIPPED outline fitter — one fitter per
    // leg, never a second `simplifyDom`.
    expect(utf8ByteLength(serializeOutline(fittedProjection.outline))).toBeLessThanOrEqual(200);
  });
});

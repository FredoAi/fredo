/**
 * Spec #3243 ST-3 — the extended per-turn receipt (R-1a / R-3c / R-4a).
 * Extended by Spec #3246 C2 with the region scope (R-2.3) and the order-surface
 * scope (R-2.4, FINDING #3245-1).
 *
 * The fields that matter are REQUIRED on the wire, and the tests that matter are
 * the BOUNDARY ones (G-413): assert the SERIALIZED payload carries every required
 * key in BOTH polarities, that the ABSENT KEY really is absent (never `null`,
 * never `0`), and that the facts DERIVE from the run — the placement store's live
 * identity, the app's declared action table read from the registry, and the app's
 * REGISTRY PRESENCE (origin only as the unregistered fallback, Spec #3572 ST-4) —
 * never from a constant or a call-site argument.
 *
 * The consuming side of the boundary lives in the Rust module's own tests
 * (`applications/llm_server/injection.rs`): the real wire shape is fed to the
 * deserializer and a payload missing a required field is REFUSED. A test built
 * from the authoring type alone would prove only that the authoring type is happy.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { LuAppWindow } from 'react-icons/lu';

import {
  EMPTY_ORDER_SURFACE_DIGEST,
  ORDER_SURFACE_SCOPES,
  buildCompanionInjectionFacts,
  type CompanionInjectionFacts,
  type InjectionRegionRect,
} from '../injection';
import {
  registerAppMode,
  readAppModeTurnData,
  resetAppModeForTests,
  type AppModeContext,
  type AppModeDeclaration,
} from '../../app-agent/appMode';
import { REGION_SCOPES } from '../regionSelection';
import {
  STRUCTURED_LEG_SOURCES,
  serializeStructuredLeg,
  structuredLegDigest,
  type StructuredLeg,
} from '../screenSnapshot';
import { contentDigest, utf8ByteLength } from '../screenOutline';
import {
  registerOrderSurface,
  resetOrderSurfacesForTests,
} from '../../order/actionRisk';
import { registerWireframeOrderSurface } from '../../order/wireframeOrderSurface';
import { buildOrderCatalogue } from '../../order/orderCatalogue';
import type { FredoOrderAction, FredoOrderSurface } from '../../order/orderActions';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import { FredoApplicationClass } from '@/shared/classes/FredoApplicationClass';
import {
  replaceInstalledApp,
  resetInstalledAppsStoreForTests,
} from '@/shared/installed-apps/store';
import type { InstalledAppEntry } from '@/shared/installed-apps/types';
import { clearPlacement, placeFredo, resetPlacementForTests } from '../../placement/placementStore';

const OUTLINE_LEG: StructuredLeg = {
  leg: 'outline-projection',
  outline: {
    nodes: [{ role: 'button', name: 'Save', tag: 'button', bbox: [1, 2, 3, 4] }],
    truncated: false,
  },
};

const SNAPSHOT_LEG: StructuredLeg = {
  leg: 'snapshot',
  snapshot: {
    appId: 'wireframe',
    components: [
      { ref: 'w-1', component: 'button', label: 'Save', value: '', actions: [] },
      { ref: 'w-2', component: 'textbox', label: 'Name', value: 'draft', actions: [] },
    ],
  },
  truncated: false,
};

/** The four-action surface the Wireframe app declares (the same shape/shots). */
function fourActionSurface(): FredoOrderSurface {
  return {
    actions: [
      action({ id: 'wireframe.selection.describe', risk: 'read', undoable: false }),
      action({ id: 'wireframe.element.fill', risk: 'changing', undoable: true }),
      action({ id: 'wireframe.element.delete', risk: 'destructive', undoable: true }),
      action({
        id: 'wireframe.document.new',
        risk: 'destructive',
        undoable: false,
        consequence: 'The current unsaved wireframe is discarded.',
      }),
    ],
  };
}

function action(overrides: Partial<FredoOrderAction> = {}): FredoOrderAction {
  return {
    id: 'demo.action',
    label: 'Do it',
    description: 'Does a thing.',
    risk: 'changing',
    undoable: true,
    args: [],
    ...overrides,
  };
}

/** The canonical digest input: one `[id, risk, undoable]` triple per action, in order. */
function canonical(surface: FredoOrderSurface): string {
  return JSON.stringify(surface.actions.map((entry) => [entry.id, entry.risk, entry.undoable]));
}

/** A built-in app: the tier whose declarations the HOST webview can see. */
class StubFeature extends FredoApplicationClass {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly icon = LuAppWindow;

  constructor(id: string, name: string, description: string) {
    super();
    this.id = id;
    this.name = name;
    this.description = description;
  }

  render(): ReactElement {
    return null as unknown as ReactElement;
  }
}

function installedEntry(id: string, displayName: string, description: string): InstalledAppEntry {
  return {
    id,
    displayName,
    description,
    version: '1.0.0',
    enginesFredo: '>=0.0.0',
    installedAt: '2026-01-01T00:00:00Z',
    windowLabel: `installed-${id}`,
    state: 'working',
    capabilities: { appId: id, declared: [], highRisk: [], consented: [] },
  };
}

/** What actually crosses the IPC boundary: the facts as JSON. */
function serialize(facts: CompanionInjectionFacts): Record<string, unknown> {
  return JSON.parse(JSON.stringify(facts)) as Record<string, unknown>;
}

function factsFor(over: Partial<Parameters<typeof buildCompanionInjectionFacts>[0]> = {}) {
  return buildCompanionInjectionFacts({
    appId: 'wireframe',
    structured: SNAPSHOT_LEG,
    screenshotPngBase64: 'iVBORw0KGgo=',
    ...over,
  });
}

beforeEach(() => {
  resetPlacementForTests();
  resetOrderSurfacesForTests();
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  resetAppModeForTests();
  // The Wireframe app is a BUILT-IN in production; registering a built-in of the
  // same id is what makes the receipt's `orderSurfaceScope` a `'host'` reading.
  registerApplication(new StubFeature('wireframe', 'Wireframe', 'Draw wireframes.'));
});

afterEach(() => {
  resetAppModeForTests();
});

describe('#3243 ST-3 — the extended per-turn receipt', () => {
  describe('placementId (R-4a)', () => {
    it('is the EMPTY string when Fredo is not placed — a real value, never an absent key', () => {
      const facts = factsFor();
      expect(facts.placementId).toBe('');

      const wire = serialize(facts);
      expect(Object.prototype.hasOwnProperty.call(wire, 'placementId')).toBe(true);
      expect(wire.placementId).toBe('');
      expect(wire.placementId).not.toBeNull();
    });

    it('carries the LIVE placement identity when Fredo is placed', () => {
      const placement = placeFredo('wireframe', 'Wireframe')!;
      const facts = factsFor();
      expect(facts.placementId).toBe(placement.placementId);
      expect(facts.placementId).not.toBe('');

      const wire = serialize(facts);
      expect(wire.placementId).toBe(placement.placementId);
    });

    it('two placements of the SAME app produce two DISTINCT receipt values', () => {
      // The AC-4 receipt: two placements must never share an identity.
      const first = placeFredo('wireframe', 'Wireframe')!;
      const firstFacts = factsFor();
      clearPlacement();
      const second = placeFredo('wireframe', 'Wireframe')!;
      const secondFacts = factsFor();

      expect(first.placementId).not.toBe(second.placementId);
      expect(firstFacts.placementId).not.toBe(secondFacts.placementId);
      expect(firstFacts.placementId).toBe(first.placementId);
      expect(secondFacts.placementId).toBe(second.placementId);
    });

    it('after leaving, the receipt is empty again (nothing is recalled across placements)', () => {
      placeFredo('wireframe', 'Wireframe');
      expect(factsFor().placementId).not.toBe('');
      clearPlacement();
      expect(factsFor().placementId).toBe('');
    });
  });

  describe('orderActionCount / orderSurfaceDigest (R-1a)', () => {
    it('reports 0 actions and the EMPTY-table digest when the app declares none', () => {
      const facts = factsFor();
      expect(facts.orderActionCount).toBe(0);
      expect(facts.orderSurfaceDigest).toBe(EMPTY_ORDER_SURFACE_DIGEST);

      const wire = serialize(facts);
      expect(wire.orderActionCount).toBe(0);
      expect(wire.orderSurfaceDigest).toBe(EMPTY_ORDER_SURFACE_DIGEST);
      // Present, never absent and never null (the required-field contract).
      for (const key of ['orderActionCount', 'orderSurfaceDigest']) {
        expect(Object.prototype.hasOwnProperty.call(wire, key)).toBe(true);
        expect(wire[key]).not.toBeNull();
      }
    });

    it('reads the DECLARED table from the registry — no call site passes it', () => {
      const surface = fourActionSurface();
      registerOrderSurface('wireframe', surface);

      const facts = factsFor();
      expect(facts.orderActionCount).toBe(4);
      // The digest is of the canonical table (id, risk, undoable per action, in
      // declaration order) — recomputable from this test, not a magic literal.
      expect(facts.orderSurfaceDigest).toBe(contentDigest(canonical(surface)));
      expect(facts.orderSurfaceDigest).not.toBe(EMPTY_ORDER_SURFACE_DIGEST);
    });

    it('the empty digest is DERIVED from the canonical empty table (recomputable)', () => {
      expect(EMPTY_ORDER_SURFACE_DIGEST).toBe(contentDigest(JSON.stringify([])));
      expect(EMPTY_ORDER_SURFACE_DIGEST).toMatch(/^[0-9a-f]+$/);
    });

    it('a DIFFERENT declared table yields a DIFFERENT digest (the field is content-derived)', () => {
      const surface = fourActionSurface();
      registerOrderSurface('wireframe', surface);
      const full = factsFor();

      registerOrderSurface('wireframe', { actions: surface.actions.slice(0, 2) });
      const fewer = factsFor();

      expect(fewer.orderActionCount).toBe(2);
      expect(fewer.orderSurfaceDigest).not.toBe(full.orderSurfaceDigest);
    });

    it('a changed RISK changes the digest even at the same action count', () => {
      // The digest covers the classification, not just the ids: an app that
      // reclassifies an action has a different surface.
      const surface = fourActionSurface();
      registerOrderSurface('wireframe', surface);
      const original = factsFor();

      registerOrderSurface('wireframe', {
        actions: surface.actions.map((entry, index) =>
          index === 1 ? { ...entry, risk: 'destructive' } : entry,
        ),
      });
      const reclassified = factsFor();

      expect(reclassified.orderActionCount).toBe(original.orderActionCount);
      expect(reclassified.orderSurfaceDigest).not.toBe(original.orderSurfaceDigest);
    });

    it('declaration ORDER is part of the digest (the offer order the model sees)', () => {
      const surface = fourActionSurface();
      registerOrderSurface('wireframe', surface);
      const original = factsFor();

      registerOrderSurface('wireframe', { actions: [...surface.actions].reverse() });
      const reordered = factsFor();

      expect(reordered.orderActionCount).toBe(original.orderActionCount);
      expect(reordered.orderSurfaceDigest).not.toBe(original.orderSurfaceDigest);
    });
  });

  describe('the shipped order-loop fields are present in both polarities', () => {
    it('a placed, action-declaring turn carries all three non-default values', () => {
      placeFredo('wireframe', 'Wireframe');
      registerOrderSurface('wireframe', fourActionSurface());
      const wire = serialize(factsFor());
      expect(wire.placementId).not.toBe('');
      expect(wire.orderActionCount).toBe(4);
      expect(wire.orderSurfaceDigest).not.toBe(EMPTY_ORDER_SURFACE_DIGEST);
    });

    it('an unplaced, action-free turn carries all three as present real values', () => {
      const wire = serialize(factsFor());
      expect(wire.placementId).toBe('');
      expect(wire.orderActionCount).toBe(0);
      expect(wire.orderSurfaceDigest).toBe(EMPTY_ORDER_SURFACE_DIGEST);
    });

    it('the shipped #3244/#3243 receipt facts are unchanged by the #3290 reshape', () => {
      // G-522: the reshape must not disturb what the receipt already carried.
      const facts = factsFor({ description: 'A sample app.' });
      expect(facts.appId).toBe('wireframe');
      expect(facts.taught).toBe(false);
      expect(facts.perAppEntries).toBe(0);
      expect(facts.descriptionBytes).toBe(utf8ByteLength('A sample app.'));
      expect(facts.screenshotBytes).toBe(utf8ByteLength('iVBORw0KGgo='));
      expect(facts.screenshotDigest).toBe(contentDigest('iVBORw0KGgo='));
    });
  });
});

describe('#3290 ST-2 — the receipt states which leg it read (REQ-1 / REQ-3 / REQ-4)', () => {
  it('declares exactly the two leg sources', () => {
    // Closed set: a third member is a contract change on BOTH sides of the wire.
    expect([...STRUCTURED_LEG_SOURCES]).toEqual(['snapshot', 'outline-projection']);
  });

  it('a snapshot turn carries the leg, its POST-fit count, bytes, digest and truncation', () => {
    const facts = factsFor({ structured: SNAPSHOT_LEG });
    expect(facts.structuredLegSource).toBe('snapshot');
    expect(facts.snapshotComponentCount).toBe(2);

    // The bytes/digest are of the SAME serialization the message carries, so a
    // reader can recompute both from what crossed.
    const serialized = serializeStructuredLeg(SNAPSHOT_LEG);
    expect(facts.snapshotBytes).toBe(utf8ByteLength(serialized));
    expect(facts.snapshotDigest).toBe(structuredLegDigest(SNAPSHOT_LEG));
    expect(facts.snapshotTruncated).toBe(false);

    // Present on the wire in both polarities, never absent and never null.
    const wire = serialize(facts);
    for (const key of [
      'structuredLegSource',
      'snapshotComponentCount',
      'snapshotBytes',
      'snapshotDigest',
      'snapshotTruncated',
      'fellBackForAppId',
      'boundHostingId',
    ]) {
      expect(Object.prototype.hasOwnProperty.call(wire, key)).toBe(true);
      expect(wire[key]).not.toBeNull();
    }
  });

  it('a zero-component snapshot reads 0 WITH the snapshot leg — a real reading', () => {
    // `terminal`'s rule: an empty list is a reading, and a `0` is only readable
    // beside the leg value that qualifies it.
    const facts = factsFor({
      structured: { leg: 'snapshot', snapshot: { appId: 'terminal', components: [] }, truncated: false },
    });
    expect(facts.structuredLegSource).toBe('snapshot');
    expect(facts.snapshotComponentCount).toBe(0);
    expect(facts.snapshotTruncated).toBe(false);
    expect(facts.fellBackForAppId).toBe('');
  });

  it('a truncated snapshot declares it — a shortened list can never read false', () => {
    const components = SNAPSHOT_LEG.leg === 'snapshot' ? SNAPSHOT_LEG.snapshot.components : [];
    const truncated = factsFor({
      structured: {
        leg: 'snapshot',
        snapshot: { appId: 'wireframe', components: [...components] },
        truncated: true,
      },
    });
    expect(truncated.snapshotTruncated).toBe(true);
    // …and the flag RIDES the serialization, so the bytes/digest move with it.
    expect(truncated.snapshotDigest).not.toBe(factsFor().snapshotDigest);
  });

  it('an outline-projection turn reads the snapshot block’s REAL zeroes', () => {
    const facts = factsFor({ structured: OUTLINE_LEG });
    expect(facts.structuredLegSource).toBe('outline-projection');
    expect(facts.snapshotComponentCount).toBe(0);
    expect(facts.snapshotBytes).toBe(0);
    expect(facts.snapshotDigest).toBe('');
    expect(facts.snapshotTruncated).toBe(false);
  });

  it('a WHOLE-APP fallback turn names its app; a snapshot turn and a region turn do not', () => {
    // The removal gate's only population (REQ-4). The three readings differ in the
    // FACTS, not in a call-site flag: leg + scope together separate them.
    const fallback = factsFor({ structured: OUTLINE_LEG });
    expect(fallback.fellBackForAppId).toBe('wireframe');
    expect(fallback.regionScope).toBe('app');

    const snapshot = factsFor({ structured: SNAPSHOT_LEG });
    expect(snapshot.fellBackForAppId).toBe('');
    expect(snapshot.regionScope).toBe('app');

    const region = factsFor({
      structured: OUTLINE_LEG,
      regionRect: { x: 120, y: 80, width: 640, height: 360 },
    });
    expect(region.structuredLegSource).toBe('outline-projection');
    expect(region.regionScope).toBe('region');
    // A region turn takes the projection as its OWN subject — it did NOT fall back,
    // and counting it would make the gate unreachable while the modality exists.
    expect(region.fellBackForAppId).toBe('');
  });

  it('the fallback marker is an EMPTY STRING when it did not fire, never absent/null', () => {
    const wire = serialize(factsFor({ structured: SNAPSHOT_LEG }));
    expect(wire.fellBackForAppId).toBe('');
    expect(wire.fellBackForAppId).not.toBeNull();
    expect(wire.fellBackForAppId).not.toBeUndefined();
  });

  it('boundHostingId names the bound hosting, and lands at "" on an unbound turn', () => {
    // Two-sided contract (Spec #3293 ST-3 round 3, P-5). #3290 shipped the field so
    // the wire changes ONCE; slice 1 IS #3350's producer. A BOUND turn carries the
    // hosting it grounded in; an unbound / mention / geometry turn lands the wire's
    // real "not bound" value, `''` — never an absent key or a null.
    for (const facts of [factsFor(), factsFor({ structured: OUTLINE_LEG })]) {
      expect(facts.boundHostingId).toBe('');
      expect(serialize(facts).boundHostingId).toBe('');
    }
    const bound = factsFor({ boundHostingId: 'installed-wireframe' });
    expect(bound.boundHostingId).toBe('installed-wireframe');
    expect(serialize(bound).boundHostingId).toBe('installed-wireframe');
  });

  it('the retired simplifiedHtml* keys are GONE from the wire, not merely unused', () => {
    const wire = serialize(factsFor());
    for (const retired of [
      'simplifiedHtmlBytes',
      'simplifiedHtmlNodes',
      'simplifiedHtmlTruncated',
      'simplifiedHtmlDigest',
    ]) {
      expect(Object.prototype.hasOwnProperty.call(wire, retired)).toBe(false);
    }
  });
});

describe('#3246 C2 — the region scope on the receipt (R-2.3)', () => {
  it('declares exactly the two scopes and exactly the two order-surface scopes', () => {
    // Closed sets: a third member is a contract change, so this is set equality.
    expect([...REGION_SCOPES]).toEqual(['app', 'region']);
    expect([...ORDER_SURFACE_SCOPES]).toEqual(['host', 'otherWebview']);
  });

  it('a whole-app turn reports scope `app` and carries NO regionRect key (G-413)', () => {
    const facts = factsFor();
    expect(facts.regionScope).toBe('app');

    const wire = serialize(facts);
    expect(wire.regionScope).toBe('app');
    expect(Object.prototype.hasOwnProperty.call(wire, 'regionRect')).toBe(false);
    expect(wire.regionRect).toBeUndefined();
  });

  it('a region turn reports scope `region` and the PHYSICAL rect verbatim', () => {
    const regionRect: InjectionRegionRect = { x: 120, y: 80, width: 640, height: 360 };
    const facts = factsFor({ regionRect });
    expect(facts.regionScope).toBe('region');
    expect(facts.regionRect).toEqual(regionRect);

    const wire = serialize(facts);
    expect(wire.regionScope).toBe('region');
    expect(wire.regionRect).toEqual(regionRect);
  });

  it('the scope DERIVES from the rectangle — a region turn cannot lose its rect', () => {
    // Both sides of the boundary in one assertion: present ⇒ 'region' + key,
    // absent ⇒ 'app' + no key. There is no input that can produce a mismatch.
    const withRect = factsFor({ regionRect: { x: 1, y: 2, width: 3, height: 4 } });
    const withoutRect = factsFor();
    expect(withRect.regionScope).toBe('region');
    expect(withoutRect.regionScope).toBe('app');
    expect(Object.prototype.hasOwnProperty.call(serialize(withRect), 'regionRect')).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(serialize(withoutRect), 'regionRect')).toBe(false);
  });
});

describe('#3245-1 — orderSurfaceScope qualifies the count (R-2.4)', () => {
  // The inactive control FIRST (G-529): the pre-fix world — an app that declares
  // nothing, on the host tier — is the baseline every other case differs from.
  it('(a) no registered surface + built-in origin: 0 actions, empty digest, scope host', () => {
    const facts = factsFor({ appId: 'wireframe' });
    expect(facts.orderActionCount).toBe(0);
    expect(facts.orderSurfaceDigest).toBe(EMPTY_ORDER_SURFACE_DIGEST);
    expect(facts.orderSurfaceScope).toBe('host');
  });

  it('(b) the SAME app after its production registration: 14 actions, non-empty digest, host', () => {
    const factsBefore = factsFor({ appId: 'wireframe' });
    expect(factsBefore.orderActionCount).toBe(0);

    const dispose = registerWireframeOrderSurface();
    try {
      const factsAfter = factsFor({ appId: 'wireframe' });
      // Spec #3467: the Wireframe surface declares fourteen actions.
      expect(factsAfter.orderActionCount).toBe(14);
      expect(factsAfter.orderSurfaceDigest).not.toBe(EMPTY_ORDER_SURFACE_DIGEST);
      expect(factsAfter.orderSurfaceScope).toBe('host');
    } finally {
      dispose();
    }
  });

  it('(c) an installed-registry-only id: 0 actions, empty digest, scope otherWebview', () => {
    replaceInstalledApp(
      installedEntry('qa3246-installed', 'Installed Fixture', 'Runs in its own window.'),
    );
    const facts = factsFor({ appId: 'qa3246-installed' });
    expect(facts.orderActionCount).toBe(0);
    expect(facts.orderSurfaceDigest).toBe(EMPTY_ORDER_SURFACE_DIGEST);
    expect(facts.orderSurfaceScope).toBe('otherWebview');
  });

  it('(a) and (c) share a count and differ in scope; (b) differs from (a) in every field', () => {
    const declaresNone = factsFor({ appId: 'wireframe' });
    replaceInstalledApp(
      installedEntry('qa3246-installed', 'Installed Fixture', 'Runs in its own window.'),
    );
    const notVisibleFromHost = factsFor({ appId: 'qa3246-installed' });

    // The row this finding exists for: the count alone CANNOT tell these apart.
    expect(declaresNone.orderActionCount).toBe(notVisibleFromHost.orderActionCount);
    expect(declaresNone.orderSurfaceScope).not.toBe(notVisibleFromHost.orderSurfaceScope);

    const dispose = registerWireframeOrderSurface();
    try {
      const declaresFourteen = factsFor({ appId: 'wireframe' });
      // Spec #3467: the Wireframe surface declares fourteen actions.
      expect(declaresFourteen.orderActionCount).toBe(14);
      expect(declaresFourteen.orderActionCount).not.toBe(declaresNone.orderActionCount);
      expect(declaresFourteen.orderSurfaceDigest).not.toBe(declaresNone.orderSurfaceDigest);
      expect(declaresFourteen.orderSurfaceScope).toBe(declaresNone.orderSurfaceScope);
    } finally {
      dispose();
    }
  });

  it('the scope derives from REGISTRY PRESENCE with origin only as the unregistered fallback', () => {
    // Installed-origin, NO registered surface in this webview → otherWebview with
    // 0 actions and the empty-table digest (the declarations live in its own window).
    replaceInstalledApp(
      installedEntry('qa3246-installed', 'Installed Fixture', 'Runs in its own window.'),
    );
    const unregistered = factsFor({ appId: 'qa3246-installed' });
    expect(unregistered.orderSurfaceScope).toBe('otherWebview');
    expect(unregistered.orderActionCount).toBe(0);
    expect(unregistered.orderSurfaceDigest).toBe(EMPTY_ORDER_SURFACE_DIGEST);

    // The SAME installed-origin app once its surface is registered in THIS webview:
    // host scope with the declared count and the digest of that table (R-3a).
    registerOrderSurface('qa3246-installed', { actions: [action()] });
    const registered = factsFor({ appId: 'qa3246-installed' });
    expect(registered.orderSurfaceScope).toBe('host');
    expect(registered.orderActionCount).toBe(1);
    expect(registered.orderSurfaceDigest).toBe(
      contentDigest(canonical({ actions: [action()] })),
    );
    expect(registered.orderSurfaceDigest).not.toBe(EMPTY_ORDER_SURFACE_DIGEST);
  });

  it('the receipt scope/count/digest AGREE with buildOrderCatalogue for the same registry state (Q-18)', () => {
    replaceInstalledApp(
      installedEntry('qa3564-relay', 'Relay Fixture', 'Runs in its own window.'),
    );
    registerApplication(
      new StubFeature('mission-monitor', 'Mission Monitor', 'Watch running agents.'),
    );

    const agree = (appId: string, appName: string) => {
      const facts = factsFor({ appId });
      const catalogue = buildOrderCatalogue(appId, appName);
      expect(facts.orderSurfaceScope).toBe(catalogue.scope);
      expect(facts.orderActionCount).toBe(catalogue.actions.length);
      const expectedDigest =
        catalogue.actions.length === 0
          ? EMPTY_ORDER_SURFACE_DIGEST
          : contentDigest(
              JSON.stringify(
                catalogue.actions.map((entry) => [entry.id, entry.risk, entry.undoable]),
              ),
            );
      expect(facts.orderSurfaceDigest).toBe(expectedDigest);
      return facts;
    };

    // Unregistered installed-origin: both read otherWebview, 0, empty digest.
    const unregistered = agree('qa3564-relay', 'Relay Fixture');
    expect(unregistered.orderSurfaceScope).toBe('otherWebview');
    expect(unregistered.orderActionCount).toBe(0);

    // Built-in zero-actions control (mission-monitor) and an unknown id: both read
    // host, 0, empty digest — the origin fallback keeps the zero-actions control (D-3).
    const builtInZero = agree('mission-monitor', 'Mission Monitor');
    expect(builtInZero.orderSurfaceScope).toBe('host');
    expect(builtInZero.orderActionCount).toBe(0);
    const unknown = agree('no-such-app', 'No Such App');
    expect(unknown.orderSurfaceScope).toBe('host');
    expect(unknown.orderActionCount).toBe(0);

    // Registered installed surface: both read host with the declared count/digest.
    registerOrderSurface('qa3564-relay', { actions: [action({ id: 'relay.mark' })] });
    const registered = agree('qa3564-relay', 'Relay Fixture');
    expect(registered.orderSurfaceScope).toBe('host');
    expect(registered.orderActionCount).toBe(1);
    expect(registered.orderSurfaceDigest).not.toBe(EMPTY_ORDER_SURFACE_DIGEST);

    // Registered built-in surface (Wireframe's fourteen declarations): both agree too.
    const dispose = registerWireframeOrderSurface();
    try {
      const wireframe = agree('wireframe', 'Wireframe');
      expect(wireframe.orderSurfaceScope).toBe('host');
      expect(wireframe.orderActionCount).toBe(14);
    } finally {
      dispose();
    }
  });

  it('a built-in app with fourteen actions reads host with the declared count (the wiring leg)', () => {
    const dispose = registerWireframeOrderSurface();
    try {
      const facts = factsFor({ appId: 'wireframe' });
      expect(facts.orderSurfaceScope).toBe('host');
      expect(facts.orderActionCount).toBe(14);
    } finally {
      dispose();
    }
  });
});

// ── Spec #3508 ST-3 — the four app-mode receipt facts (Q-19, Q-21) ────────────
//
// The app-mode facts derive from the turn's OWN `appMode` option (the resolved
// `AppModeTurnData`), never from a registry read inside the builder: each pin
// resolves the data through the shipped `registerAppMode` / `readAppModeTurnData`
// seam and hands that value to `buildCompanionInjectionFacts`. `0` / `0` / `''` /
// `false` are the real "no app mode" values beside `appId` / `boundHostingId`.

const APP_MODE_PROMPT = 'Control the Wireframe canvas.';

/**
 * A context entry VALUE whose serialized filtered context measures EXACTLY
 * `target` UTF-8 bytes — built from multi-byte characters so a UTF-16-length
 * implementation lands on a different byte count (the Q-19 multi-byte control).
 */
function valueOfSerializedBytes(target: number): string {
  const overhead = utf8ByteLength(
    JSON.stringify({ version: 1, appId: 'wireframe', entries: [{ key: 'k', value: '' }] }),
  );
  let remaining = target - overhead;
  let value = '';
  while (remaining >= 2) {
    value += 'é'; // 2 UTF-8 bytes, 1 UTF-16 code unit
    remaining -= 2;
  }
  if (remaining === 1) value += 'a';
  return value;
}

describe('#3508 ST-3 — the app-mode receipt facts (Q-19, Q-21)', () => {
  it('a turn with NO appMode option lands the four facts at their real zero values, present on the wire', () => {
    const facts = factsFor();
    expect(facts.appModePromptBytes).toBe(0);
    expect(facts.appModeContextBytes).toBe(0);
    expect(facts.appModeContextDigest).toBe('');
    expect(facts.appModeContextOmitted).toBe(false);

    const wire = serialize(facts);
    for (const key of [
      'appModePromptBytes',
      'appModeContextBytes',
      'appModeContextDigest',
      'appModeContextOmitted',
    ]) {
      expect(Object.prototype.hasOwnProperty.call(wire, key)).toBe(true);
      expect(wire[key]).not.toBeNull();
      expect(wire[key]).not.toBeUndefined();
    }
    expect(wire.appModePromptBytes).toBe(0);
    expect(wire.appModeContextBytes).toBe(0);
    expect(wire.appModeContextDigest).toBe('');
    expect(wire.appModeContextOmitted).toBe(false);
  });

  it('a context-bearing app-mode turn stamps prompt bytes, context bytes and the digest of the SAME bytes', () => {
    registerAppMode('wireframe', {
      prompt: APP_MODE_PROMPT,
      context: () => ({
        version: 1,
        appId: 'wireframe',
        entries: [{ key: 'selection', value: 'Rectangle' }],
      }),
    });
    const appMode = readAppModeTurnData('wireframe');
    expect(appMode).not.toBeNull();
    const context = appMode?.context ?? null;
    expect(context).not.toBeNull();

    const facts = factsFor({ appMode: appMode! });
    expect(facts.appModePromptBytes).toBe(utf8ByteLength(APP_MODE_PROMPT));
    expect(facts.appModeContextBytes).toBe(utf8ByteLength(context!));
    expect(facts.appModeContextDigest).toBe(contentDigest(context!));
    expect(facts.appModeContextOmitted).toBe(false);

    const wire = serialize(facts);
    expect(wire.appModePromptBytes).toBe(utf8ByteLength(APP_MODE_PROMPT));
    expect(wire.appModeContextBytes).toBe(utf8ByteLength(context!));
    expect(wire.appModeContextDigest).toBe(contentDigest(context!));
    expect(wire.appModeContextOmitted).toBe(false);
  });

  it('Q-19: 8192-byte context crosses; 8193 bytes is OMITTED — omitted true, context bytes 0, digest "", prompt bytes > 0', () => {
    // At the cap: the full context crosses and the facts measure it.
    const disposeAtCap = registerAppMode('wireframe', {
      prompt: APP_MODE_PROMPT,
      context: () => ({
        version: 1,
        appId: 'wireframe',
        entries: [{ key: 'k', value: valueOfSerializedBytes(8192) }],
      }),
    });
    const atCapData = readAppModeTurnData('wireframe');
    expect(atCapData?.contextOmitted).toBe(false);
    const atCapContext = atCapData?.context ?? null;
    expect(atCapContext).not.toBeNull();
    // The multi-byte value really measures 8192 UTF-8 bytes (never char count).
    expect(utf8ByteLength(atCapContext!)).toBe(8192);

    const atCapFacts = factsFor({ appMode: atCapData! });
    expect(atCapFacts.appModeContextBytes).toBe(8192);
    expect(atCapFacts.appModeContextDigest).toBe(contentDigest(atCapContext!));
    expect(atCapFacts.appModeContextOmitted).toBe(false);
    expect(atCapFacts.appModePromptBytes).toBe(utf8ByteLength(APP_MODE_PROMPT));
    disposeAtCap();

    // One byte over (8193): omitted — no context text crosses, the marker does.
    registerAppMode('wireframe', {
      prompt: APP_MODE_PROMPT,
      context: () => ({
        version: 1,
        appId: 'wireframe',
        entries: [{ key: 'k', value: valueOfSerializedBytes(8193) }],
      }),
    });
    const overCapData = readAppModeTurnData('wireframe');
    expect(overCapData).not.toBeNull();
    expect(overCapData?.context).toBeNull();
    expect(overCapData?.contextOmitted).toBe(true);

    const overCapFacts = factsFor({ appMode: overCapData! });
    expect(overCapFacts.appModeContextOmitted).toBe(true);
    expect(overCapFacts.appModeContextBytes).toBe(0);
    expect(overCapFacts.appModeContextDigest).toBe('');
    expect(overCapFacts.appModePromptBytes).toBe(utf8ByteLength(APP_MODE_PROMPT));
    expect(overCapFacts.appModePromptBytes).toBeGreaterThan(0);

    // The stored wire carries the omitted polarity true and the real zeroes.
    const wire = serialize(overCapFacts);
    expect(wire.appModeContextOmitted).toBe(true);
    expect(wire.appModeContextBytes).toBe(0);
    expect(wire.appModeContextDigest).toBe('');
    expect(wire.appModePromptBytes).toBeGreaterThan(0);
  });

  it('Q-21: all five degraded provider shapes yield the prompt-only facts (no throw, omitted false)', () => {
    const shapes: Array<{ readonly label: string; readonly declaration: AppModeDeclaration }> = [
      { label: 'context key absent', declaration: { prompt: APP_MODE_PROMPT } },
      {
        label: 'provider returns null',
        declaration: { prompt: APP_MODE_PROMPT, context: () => null },
      },
      {
        label: 'provider returns { entries: [] }',
        declaration: {
          prompt: APP_MODE_PROMPT,
          context: () => ({ version: 1, appId: 'wireframe', entries: [] }),
        },
      },
      {
        label: 'malformed: version not 1',
        declaration: {
          prompt: APP_MODE_PROMPT,
          context: () =>
            ({
              version: 2,
              appId: 'wireframe',
              entries: [{ key: 'k', value: 'v' }],
            }) as unknown as AppModeContext,
        },
      },
      {
        label: 'malformed: entries not an array',
        declaration: {
          prompt: APP_MODE_PROMPT,
          context: () =>
            ({
              version: 1,
              appId: 'wireframe',
              entries: 'not-an-array',
            }) as unknown as AppModeContext,
        },
      },
      {
        label: 'malformed: an entry with a non-string value',
        declaration: {
          prompt: APP_MODE_PROMPT,
          context: () =>
            ({
              version: 1,
              appId: 'wireframe',
              entries: [{ key: 'k', value: 7 }],
            }) as unknown as AppModeContext,
        },
      },
      {
        label: 'provider throws',
        declaration: {
          prompt: APP_MODE_PROMPT,
          context: () => {
            throw new Error('provider boom');
          },
        },
      },
    ];

    for (const { label, declaration } of shapes) {
      registerAppMode('wireframe', declaration);
      // readAppModeTurnData NEVER throws — a degraded shape resolves to the
      // prompt-only data.
      const appMode = readAppModeTurnData('wireframe');
      expect(appMode, label).not.toBeNull();
      expect(appMode?.context, label).toBeNull();
      expect(appMode?.contextOmitted, label).toBe(false);

      const facts = factsFor({ appMode: appMode! });
      expect(facts.appModePromptBytes, label).toBe(utf8ByteLength(APP_MODE_PROMPT));
      expect(facts.appModePromptBytes, label).toBeGreaterThan(0);
      expect(facts.appModeContextBytes, label).toBe(0);
      expect(facts.appModeContextDigest, label).toBe('');
      expect(facts.appModeContextOmitted, label).toBe(false);
    }
  });

  it('freshness: a changed provider value yields a DIFFERENT context digest across turns', () => {
    // Two equal-LENGTH values: the byte count cannot tell them apart — the digest
    // is content-addressed, so it must move with the content.
    let value = 'Rectangle';
    registerAppMode('wireframe', {
      prompt: APP_MODE_PROMPT,
      context: () => ({ version: 1, appId: 'wireframe', entries: [{ key: 'selection', value }] }),
    });
    const first = factsFor({ appMode: readAppModeTurnData('wireframe')! });
    value = 'Selection';
    const second = factsFor({ appMode: readAppModeTurnData('wireframe')! });

    expect(first.appModeContextDigest).not.toBe('');
    expect(second.appModeContextDigest).not.toBe(first.appModeContextDigest);
    expect(second.appModeContextBytes).toBe(first.appModeContextBytes);
  });
});

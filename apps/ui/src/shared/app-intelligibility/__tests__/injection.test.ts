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
 * ORIGIN — never from a constant or a call-site argument.
 *
 * The consuming side of the boundary lives in the Rust module's own tests
 * (`applications/llm_server/injection.rs`): the real wire shape is fed to the
 * deserializer and a payload missing a required field is REFUSED. A test built
 * from the authoring type alone would prove only that the authoring type is happy.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { LuAppWindow } from 'react-icons/lu';

import {
  EMPTY_ORDER_SURFACE_DIGEST,
  ORDER_SURFACE_SCOPES,
  buildCompanionInjectionFacts,
  type CompanionInjectionFacts,
  type InjectionRegionRect,
} from '../injection';
import { REGION_SCOPES } from '../regionSelection';
import { contentDigest, serializeOutline } from '../screenOutline';
import type { ScreenOutline } from '../screenOutline';
import {
  registerOrderSurface,
  resetOrderSurfacesForTests,
} from '../../order/actionRisk';
import { registerWireframeOrderSurface } from '../../order/wireframeOrderSurface';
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

const OUTLINE: ScreenOutline = {
  nodes: [{ role: 'button', name: 'Save', tag: 'button', bbox: [1, 2, 3, 4] }],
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
    outline: OUTLINE,
    screenshotPngBase64: 'iVBORw0KGgo=',
    ...over,
  });
}

beforeEach(() => {
  resetPlacementForTests();
  resetOrderSurfacesForTests();
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  // The Wireframe app is a BUILT-IN in production; registering a built-in of the
  // same id is what makes the receipt's `orderSurfaceScope` a `'host'` reading.
  registerApplication(new StubFeature('wireframe', 'Wireframe', 'Draw wireframes.'));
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

    it('the shipped #3244 facts are unchanged by the extension', () => {
      // G-522: the widening must not disturb what the receipt already carried.
      const facts = factsFor({ description: 'A sample app.' });
      expect(facts.appId).toBe('wireframe');
      expect(facts.taught).toBe(false);
      expect(facts.perAppEntries).toBe(0);
      expect(facts.simplifiedHtmlNodes).toBe(1);
      expect(facts.simplifiedHtmlTruncated).toBe(false);
      expect(facts.simplifiedHtmlDigest).toBe(contentDigest(serializeOutline(OUTLINE)));
    });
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

  it('(b) the SAME app after its production registration: 4 actions, non-empty digest, host', () => {
    const factsBefore = factsFor({ appId: 'wireframe' });
    expect(factsBefore.orderActionCount).toBe(0);

    const dispose = registerWireframeOrderSurface();
    try {
      const factsAfter = factsFor({ appId: 'wireframe' });
      expect(factsAfter.orderActionCount).toBe(4);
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
      const declaresFour = factsFor({ appId: 'wireframe' });
      expect(declaresFour.orderActionCount).toBe(4);
      expect(declaresFour.orderActionCount).not.toBe(declaresNone.orderActionCount);
      expect(declaresFour.orderSurfaceDigest).not.toBe(declaresNone.orderSurfaceDigest);
      expect(declaresFour.orderSurfaceScope).toBe(declaresNone.orderSurfaceScope);
    } finally {
      dispose();
    }
  });

  it('the scope is a fact of the app ORIGIN, never a function of the count', () => {
    // An installed app that — hypothetically — had a host-visible registration
    // still reads `otherWebview`: the declarations of a separate webview are not
    // visible from here, whatever the registry says.
    replaceInstalledApp(
      installedEntry('qa3246-installed', 'Installed Fixture', 'Runs in its own window.'),
    );
    registerOrderSurface('qa3246-installed', { actions: [action()] });
    const facts = factsFor({ appId: 'qa3246-installed' });
    expect(facts.orderSurfaceScope).toBe('otherWebview');
    // ... and the count is NOT borrowed from that host-side table.
    expect(facts.orderActionCount).toBe(0);
    expect(facts.orderSurfaceDigest).toBe(EMPTY_ORDER_SURFACE_DIGEST);
  });

  it('a built-in app with four actions reads host with the declared count (the wiring leg)', () => {
    const dispose = registerWireframeOrderSurface();
    try {
      const facts = factsFor({ appId: 'wireframe' });
      expect(facts.orderSurfaceScope).toBe('host');
      expect(facts.orderActionCount).toBe(4);
    } finally {
      dispose();
    }
  });
});

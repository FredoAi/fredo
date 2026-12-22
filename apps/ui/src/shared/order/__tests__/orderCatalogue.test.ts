/**
 * Spec #3466 ST-1 — committed Vitest pins for the catalogue projection.
 *
 * Covers the binding-names block rows owned by ST-1:
 *   - exact marker constants and the 8192-byte bound boundary;
 *   - the `OrderCatalogue` / `OrderCatalogueEntry` model, declaration order,
 *     derived parameter schema, and the registry-presence scope with origin as
 *     the unregistered fallback (Spec #3572 ST-4 — `orderSurfaceScopeFor`);
 *   - `orderCatalogueToolDefinitions` (one definition per action, `name === id`);
 *   - the rendered catalogue message: header, per-action lines in declaration
 *     order, RULE line, zero-actions and other-webview markers (never conflated),
 *     and the explicit truncation marker with true counts.
 *
 * Pure unit pins — no React harness, no network, no IPC.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { LuAppWindow } from 'react-icons/lu';

import {
  ORDER_CATALOGUE_EMPTY_MARKER,
  ORDER_CATALOGUE_HEADER,
  ORDER_CATALOGUE_MAX_BYTES,
  ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER,
  ORDER_CATALOGUE_TRUNCATED_PREFIX,
  buildOrderCatalogue,
  buildOrderCatalogueContext,
  orderCatalogueToolDefinitions,
  orderSurfaceScopeFor,
} from '../orderCatalogue';
import type {
  AgentOrderActionParameters,
  AgentOrderToolDefinition,
  OrderCatalogue,
  OrderCatalogueEntry,
} from '../orderCatalogue';
import {
  ORDER_CATALOGUE_EMPTY_MARKER as BARREL_EMPTY_MARKER,
  ORDER_CATALOGUE_HEADER as BARREL_HEADER,
  ORDER_CATALOGUE_MAX_BYTES as BARREL_MAX_BYTES,
  ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER as BARREL_OTHER_WEBVIEW_MARKER,
  ORDER_CATALOGUE_TRUNCATED_PREFIX as BARREL_TRUNCATED_PREFIX,
  buildOrderCatalogue as barrelBuildOrderCatalogue,
  buildOrderCatalogueContext as barrelBuildOrderCatalogueContext,
  orderCatalogueToolDefinitions as barrelToolDefinitions,
  orderSurfaceScopeFor as barrelOrderSurfaceScopeFor,
} from '../index';
import type { OrderCatalogue as BarrelOrderCatalogue } from '../index';
import { registerOrderSurface, resetOrderSurfacesForTests } from '../actionRisk';
import { WIREFRAME_ORDER_SURFACE } from '../wireframeOrderSurface';
import { TERMINAL_ORDER_SURFACE } from '../terminalOrderSurface';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '../../../applications/applicationRegistry';
import { FredoApplicationClass } from '../../classes/FredoApplicationClass';
import {
  replaceInstalledApp,
  resetInstalledAppsStoreForTests,
} from '../../installed-apps/store';
import type { InstalledAppEntry } from '../../installed-apps/types';
import { utf8ByteLength } from '../../app-intelligibility/screenOutline';

/** A built-in app stub so `locateAppDescriptionSource` resolves a host origin. */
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

function makeEntry(overrides: Partial<OrderCatalogueEntry> & { id: string }): OrderCatalogueEntry {
  const args = overrides.args ?? [];
  const parameters: AgentOrderActionParameters = overrides.parameters ?? {
    type: 'object',
    properties: {},
    required: [],
  };
  return {
    id: overrides.id,
    label: overrides.label ?? 'Fixture action',
    description: overrides.description ?? 'Does a fixture thing.',
    risk: overrides.risk ?? 'changing',
    undoable: overrides.undoable ?? true,
    consequence: overrides.consequence === undefined ? null : overrides.consequence,
    args,
    parameters,
  };
}

/** A synthetic 3-action host catalogue whose LAST description is the padding knob. */
function fixtureCatalogue(lastDescription: string): OrderCatalogue {
  return {
    appId: 'fixture',
    appName: 'Catalogue Fixture',
    scope: 'host',
    actions: [
      makeEntry({ id: 'fixture.first', description: 'First action.' }),
      makeEntry({ id: 'fixture.second', description: 'Second action.' }),
      makeEntry({ id: 'fixture.third', description: lastDescription }),
    ],
  };
}

beforeEach(() => {
  resetOrderSurfacesForTests();
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
  registerApplication(
    new StubFeature('wireframe', 'Wireframe', 'Draw and edit a wireframe document.'),
  );
  registerApplication(new StubFeature('terminal', 'Terminal', 'A terminal session.'));
  registerApplication(
    new StubFeature('mission-monitor', 'Mission Monitor', 'Watch running agents.'),
  );
  registerOrderSurface('wireframe', WIREFRAME_ORDER_SURFACE);
  registerOrderSurface('terminal', TERMINAL_ORDER_SURFACE);
});

afterEach(() => {
  resetOrderSurfacesForTests();
  resetApplicationRegistryForTests();
  resetInstalledAppsStoreForTests();
});

describe('ST-1 — exact catalogue constants (binding names)', () => {
  it('pins the five constants verbatim', () => {
    expect(ORDER_CATALOGUE_MAX_BYTES).toBe(8192);
    expect(ORDER_CATALOGUE_HEADER).toBe('APP ACTION CATALOGUE');
    expect(ORDER_CATALOGUE_EMPTY_MARKER).toBe('DECLARED ACTIONS: none');
    expect(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER).toBe(
      'DECLARED ACTIONS: not visible from this webview',
    );
    expect(ORDER_CATALOGUE_TRUNCATED_PREFIX).toBe('CATALOGUE TRUNCATED:');
  });

  it('re-exports every catalogue name from the shared/order barrel', () => {
    expect(BARREL_MAX_BYTES).toBe(ORDER_CATALOGUE_MAX_BYTES);
    expect(BARREL_HEADER).toBe(ORDER_CATALOGUE_HEADER);
    expect(BARREL_EMPTY_MARKER).toBe(ORDER_CATALOGUE_EMPTY_MARKER);
    expect(BARREL_OTHER_WEBVIEW_MARKER).toBe(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);
    expect(BARREL_TRUNCATED_PREFIX).toBe(ORDER_CATALOGUE_TRUNCATED_PREFIX);
    expect(barrelBuildOrderCatalogue).toBe(buildOrderCatalogue);
    expect(barrelBuildOrderCatalogueContext).toBe(buildOrderCatalogueContext);
    expect(barrelToolDefinitions).toBe(orderCatalogueToolDefinitions);
    expect(barrelOrderSurfaceScopeFor).toBe(orderSurfaceScopeFor);
    expect(barrelOrderSurfaceScopeFor('wireframe')).toBe('host');

    // The TYPE exports resolve through the barrel too (compile-time proof).
    const viaBarrel: BarrelOrderCatalogue = barrelBuildOrderCatalogue('wireframe', 'Wireframe');
    expect(viaBarrel).toEqual(buildOrderCatalogue('wireframe', 'Wireframe'));
  });
});

describe('ST-1 — buildOrderCatalogue model (Q-11)', () => {
  it('projects Wireframe: host scope, 14 entries in declaration order, complete field set', () => {
    const catalogue = buildOrderCatalogue('wireframe', 'Wireframe');

    expect(catalogue.appId).toBe('wireframe');
    expect(catalogue.appName).toBe('Wireframe');
    expect(catalogue.scope).toBe('host');
    expect(catalogue.actions.map((entry) => entry.id)).toEqual([
      'wireframe.selection.describe',
      'wireframe.document.describe',
      'wireframe.document.compose',
      'wireframe.element.add',
      'wireframe.element.update',
      'wireframe.element.fill',
      'wireframe.element.duplicate',
      'wireframe.element.delete',
      'wireframe.element.toggleLock',
      'wireframe.element.reorder',
      'wireframe.group.create',
      'wireframe.group.ungroup',
      'wireframe.page.setPreset',
      'wireframe.document.new',
    ]);

    for (const entry of catalogue.actions) {
      expect(Object.keys(entry).sort()).toEqual([
        'args',
        'consequence',
        'description',
        'id',
        'label',
        'parameters',
        'risk',
        'undoable',
      ]);
    }

    const byId = new Map(catalogue.actions.map((entry) => [entry.id, entry]));
    const describeAction = byId.get('wireframe.selection.describe');
    const fill = byId.get('wireframe.element.fill');
    const del = byId.get('wireframe.element.delete');
    const newDocument = byId.get('wireframe.document.new');
    if (!describeAction || !fill || !del || !newDocument) {
      throw new Error('expected the four preserved declarations in the catalogue');
    }

    expect(describeAction.risk).toBe('read');
    expect(describeAction.undoable).toBe(false);
    expect(describeAction.consequence).toBeNull();
    expect(describeAction.args).toEqual([]);
    expect(describeAction.parameters).toEqual({ type: 'object', properties: {}, required: [] });

    expect(fill.risk).toBe('changing');
    expect(fill.undoable).toBe(true);
    expect(fill.consequence).toBeNull();
    const fillDeclaration = WIREFRAME_ORDER_SURFACE.actions.find(
      (action) => action.id === 'wireframe.element.fill',
    );
    expect(fill.args).toEqual(fillDeclaration?.args);
    expect(fill.parameters).toEqual({
      type: 'object',
      properties: { elementId: { type: 'string' }, fill: { type: 'string' } },
      required: ['elementId', 'fill'],
    });

    expect(del.risk).toBe('destructive');
    expect(del.undoable).toBe(true);
    expect(del.consequence).toBeNull();
    expect(del.parameters).toEqual({
      type: 'object',
      properties: { elementId: { type: 'string' } },
      required: ['elementId'],
    });

    expect(newDocument.risk).toBe('destructive');
    expect(newDocument.undoable).toBe(false);
    expect(newDocument.consequence).toBe(
      'The current unsaved wireframe is discarded and cannot be recovered with undo.',
    );
    expect(newDocument.args).toEqual([
      { name: 'preset', type: 'string', required: false },
    ]);
    expect(newDocument.parameters).toEqual({
      type: 'object',
      properties: { preset: { type: 'string' } },
      required: [],
    });

    // The new compose declaration (Spec #3467) projects with its derived schema.
    const compose = byId.get('wireframe.document.compose');
    expect(compose?.label).toBe('Compose layout');
    expect(compose?.risk).toBe('changing');
    expect(compose?.undoable).toBe(true);
    expect(compose?.parameters).toEqual({
      type: 'object',
      properties: { spec: { type: 'string' } },
      required: ['spec'],
    });
  });

  it('projects terminal: host scope and exactly TWO entries in declaration order', () => {
    const catalogue = buildOrderCatalogue('terminal', 'Terminal');

    expect(catalogue.scope).toBe('host');
    expect(catalogue.actions.map((entry) => entry.id)).toEqual([
      'terminal.run_command',
      'terminal.read_output',
    ]);

    const [runCommand, readOutput] = catalogue.actions;
    expect(runCommand.risk).toBe('destructive');
    expect(runCommand.undoable).toBe(false);
    expect(runCommand.consequence).toBe(
      'The text is typed into the live shell of this terminal session as soon as you confirm it.',
    );
    expect(runCommand.args).toEqual(TERMINAL_ORDER_SURFACE.actions[0].args);
    expect(runCommand.parameters).toEqual({
      type: 'object',
      properties: { sessionId: { type: 'string' }, text: { type: 'string' } },
      required: ['sessionId', 'text'],
    });

    expect(readOutput.risk).toBe('read');
    expect(readOutput.undoable).toBe(false);
    expect(readOutput.consequence).toBeNull();
    expect(readOutput.parameters).toEqual({
      type: 'object',
      properties: { sessionId: { type: 'string' } },
      required: ['sessionId'],
    });
  });

  it('a REGISTERED installed surface gives host scope WITH its declared actions (never otherWebview)', () => {
    replaceInstalledApp(
      installedEntry('qa3564-relay', 'Relay Fixture', 'Runs in its own window.'),
    );
    registerOrderSurface('qa3564-relay', {
      actions: [
        {
          id: 'relay.mark',
          label: 'Mark the document',
          description: 'Mark the document.',
          risk: 'changing',
          undoable: true,
          args: [],
        },
      ],
    });

    expect(orderSurfaceScopeFor('qa3564-relay')).toBe('host');

    const catalogue = buildOrderCatalogue('qa3564-relay', 'Relay Fixture');
    expect(catalogue.scope).toBe('host');
    expect(catalogue.actions.map((entry) => entry.id)).toEqual(['relay.mark']);
    expect(catalogue.actions[0]?.risk).toBe('changing');

    // The rendered message carries the declared action line + RULE and NEVER
    // the other-webview marker (R-3a).
    const text = buildOrderCatalogueContext(catalogue);
    expect(text).toContain('APP ACTION CATALOGUE (Relay Fixture / qa3564-relay):');
    expect(text).toContain('- relay.mark |');
    expect(text).toContain('RULE: Select ONLY an action id listed above in the order skill.');
    expect(text).not.toContain(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);
    expect(text).not.toContain(ORDER_CATALOGUE_EMPTY_MARKER);
  });

  it('an UNREGISTERED installed-origin app gives scope otherWebview with NO actions (never borrows a table)', () => {
    replaceInstalledApp(
      installedEntry('fixture-installed', 'Installed Fixture', 'Runs in its own window.'),
    );

    // No registration for this app in this webview: the declarations live in its
    // own window, so the honest reading is `otherWebview` with zero actions.
    expect(orderSurfaceScopeFor('fixture-installed')).toBe('otherWebview');

    const catalogue = buildOrderCatalogue('fixture-installed', 'Installed Fixture');
    expect(catalogue.scope).toBe('otherWebview');
    expect(catalogue.actions).toEqual([]);
  });

  it('an unknown app and a zero-actions built-in both give host scope with no actions', () => {
    const unknown = buildOrderCatalogue('no-such-app', 'No Such App');
    expect(unknown.scope).toBe('host');
    expect(unknown.actions).toEqual([]);
    expect(orderSurfaceScopeFor('no-such-app')).toBe('host');

    const zero = buildOrderCatalogue('mission-monitor', 'Mission Monitor');
    expect(zero.scope).toBe('host');
    expect(zero.actions).toEqual([]);
    expect(orderSurfaceScopeFor('mission-monitor')).toBe('host');
  });
});

describe('ST-1 — orderCatalogueToolDefinitions (Q-11)', () => {
  it('returns one definition per declared action with name === id and the derived schema', () => {
    const catalogue = buildOrderCatalogue('wireframe', 'Wireframe');
    const definitions: readonly AgentOrderToolDefinition[] =
      orderCatalogueToolDefinitions(catalogue);

    expect(definitions).toHaveLength(14);
    expect(definitions.map((definition) => definition.name)).toEqual(
      catalogue.actions.map((entry) => entry.id),
    );

    for (let index = 0; index < catalogue.actions.length; index += 1) {
      const entry = catalogue.actions[index];
      const definition = definitions[index];
      expect(definition.name).toBe(entry.id);
      expect(definition.label).toBe(entry.label);
      expect(definition.description).toBe(entry.description);
      expect(definition.parameters).toEqual(entry.parameters);
    }
  });

  it('returns 2 terminal definitions, none for zero-actions / an UNREGISTERED installed app, and one for a REGISTERED installed surface', () => {
    expect(orderCatalogueToolDefinitions(buildOrderCatalogue('terminal', 'Terminal'))).toHaveLength(
      2,
    );
    expect(
      orderCatalogueToolDefinitions(buildOrderCatalogue('mission-monitor', 'Mission Monitor')),
    ).toHaveLength(0);

    // Installed-origin, NO registered surface in this webview → otherWebview, 0 definitions.
    replaceInstalledApp(
      installedEntry('fixture-installed', 'Installed Fixture', 'Runs in its own window.'),
    );
    expect(
      orderCatalogueToolDefinitions(
        buildOrderCatalogue('fixture-installed', 'Installed Fixture'),
      ),
    ).toHaveLength(0);

    // The SAME installed-origin app after its surface is registered here → host
    // scope, one tool definition (R-3a).
    registerOrderSurface('fixture-installed', {
      actions: [
        {
          id: 'fixture.installed.action',
          label: 'Installed action',
          description: 'A declaration registered in this webview.',
          risk: 'changing',
          undoable: true,
          args: [],
        },
      ],
    });
    const registered = buildOrderCatalogue('fixture-installed', 'Installed Fixture');
    expect(registered.scope).toBe('host');
    expect(orderCatalogueToolDefinitions(registered).map((definition) => definition.name)).toEqual([
      'fixture.installed.action',
    ]);
  });
});

describe('ST-1 — buildOrderCatalogueContext: header, action lines, RULE (Q-10, Q-37)', () => {
  it('renders the Wireframe header, fourteen complete action lines in declaration order and the RULE', () => {
    const text = buildOrderCatalogueContext(buildOrderCatalogue('wireframe', 'Wireframe'));
    const lines = text.split('\n');

    expect(lines[0]).toBe('APP ACTION CATALOGUE (Wireframe / wireframe):');
    expect(lines).toEqual([
      'APP ACTION CATALOGUE (Wireframe / wireframe):',
      '- wireframe.selection.describe | label=Describe selection | risk=read | undoable=false | consequence=none | args=none | description=Read what is currently selected in the wireframe. Changes nothing.',
      '- wireframe.document.describe | label=Read document | risk=read | undoable=false | consequence=none | args=none | description=Read the wireframe document: page preset and size, element count, every element id and type in document order, and every group id with its members. Changes nothing.',
      '- wireframe.document.compose | label=Compose layout | risk=changing | undoable=true | consequence=none | args=spec:string(required) | description=Add a layout of elements in one step from a compact spec of semicolon-separated type or type:content items, e.g. "section:header;text:Shop;button:Buy". Undoable with the wireframe history.',
      '- wireframe.element.add | label=Add element | risk=changing | undoable=true | consequence=none | args=type:string(required), content:string(optional), label:string(optional), placeholder:string(optional), preset:string(optional), shape:string(optional), iconId:string(optional), fill:string(optional), x:string(optional), y:string(optional), width:string(optional), height:string(optional), textStyle:string(optional), size:string(optional), align:string(optional), appearance:string(optional), border:string(optional), radius:string(optional), visible:string(optional) | description=Add one element of the given type to the wireframe with optional type-appropriate content, style and geometry. Undoable with the wireframe history.',
      "- wireframe.element.update | label=Update element | risk=changing | undoable=true | consequence=none | args=elementId:string(required), content:string(optional), label:string(optional), placeholder:string(optional), x:string(optional), y:string(optional), width:string(optional), height:string(optional), visible:string(optional), textStyle:string(optional), size:string(optional), align:string(optional), appearance:string(optional), preset:string(optional), shape:string(optional), iconId:string(optional), fill:string(optional), border:string(optional), radius:string(optional) | description=Update one element's content, style, visibility or geometry; only fields valid for the element's type are accepted. Undoable with the wireframe history.",
      '- wireframe.element.fill | label=Fill element | risk=changing | undoable=true | consequence=none | args=elementId:string(required), fill:string(required) | description=Set the fill colour of one shape element. Undoable with the wireframe history.',
      '- wireframe.element.duplicate | label=Duplicate element | risk=changing | undoable=true | consequence=none | args=elementId:string(required) | description=Duplicate one element beside the original and select the copy. Undoable with the wireframe history.',
      '- wireframe.element.delete | label=Delete element | risk=destructive | undoable=true | consequence=none | args=elementId:string(required) | description=Delete one element from the wireframe. Undoable with the wireframe history.',
      '- wireframe.element.toggleLock | label=Toggle element lock | risk=changing | undoable=true | consequence=none | args=elementIds:string(required) | description=Flip the lock on the named elements (comma-separated ids). Undoable with the wireframe history.',
      '- wireframe.element.reorder | label=Reorder elements | risk=changing | undoable=true | consequence=none | args=elementIds:string(required), direction:string(required) | description=Move the named elements (comma-separated ids) one step forward or backward in stacking order. Undoable with the wireframe history.',
      '- wireframe.group.create | label=Group elements | risk=changing | undoable=true | consequence=none | args=elementIds:string(required) | description=Group two or more named elements (comma-separated ids) into one group. Undoable with the wireframe history.',
      '- wireframe.group.ungroup | label=Ungroup elements | risk=changing | undoable=true | consequence=none | args=groupIds:string(required) | description=Ungroup the named groups (comma-separated ids), keeping their members in place. Undoable with the wireframe history.',
      '- wireframe.page.setPreset | label=Set page preset | risk=changing | undoable=true | consequence=none | args=preset:string(required) | description=Set the page to a named preset (desktop, tablet or phone) with its exact dimensions. Undoable with the wireframe history.',
      '- wireframe.document.new | label=Create a new document | risk=destructive | undoable=false | consequence=The current unsaved wireframe is discarded and cannot be recovered with undo. | args=preset:string(optional) | description=Replace the whole wireframe with an empty new document. This cannot be undone.',
      'RULE: Select ONLY an action id listed above in the order skill. If no listed action can carry out the request, say plainly that Wireframe cannot do that and call the order skill for nothing.',
    ]);

    // Declaration order is the rendered order (ids appear in increasing index).
    const indexes = [
      'wireframe.selection.describe',
      'wireframe.document.describe',
      'wireframe.document.compose',
      'wireframe.element.add',
      'wireframe.element.update',
      'wireframe.element.fill',
      'wireframe.element.duplicate',
      'wireframe.element.delete',
      'wireframe.element.toggleLock',
      'wireframe.element.reorder',
      'wireframe.group.create',
      'wireframe.group.ungroup',
      'wireframe.page.setPreset',
      'wireframe.document.new',
    ].map((id) => text.indexOf(`- ${id} |`));
    expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
    expect(indexes.every((value) => value >= 0)).toBe(true);
  });

  it('R-2h: the Wireframe catalogue renders all 14 declared ids with NO truncation marker within 8192 bytes', () => {
    const catalogue = buildOrderCatalogue('wireframe', 'Wireframe');
    const text = buildOrderCatalogueContext(catalogue);
    const bytes = utf8ByteLength(text);

    // The budget is a real bound: measure the rendered bytes and print them.
    console.info(`[catalogue bytes #3467] wireframe=${bytes} max=${ORDER_CATALOGUE_MAX_BYTES}`);
    expect(bytes).toBeLessThanOrEqual(ORDER_CATALOGUE_MAX_BYTES);
    expect(text).not.toContain(ORDER_CATALOGUE_TRUNCATED_PREFIX);

    const declaredIds = WIREFRAME_ORDER_SURFACE.actions.map((action) => action.id);
    expect(declaredIds).toHaveLength(14);
    for (const id of declaredIds) expect(text).toContain(`- ${id} |`);
    // Each id appears exactly once (no repeat, no omission).
    const shown = text.split('\n').filter((line) => line.startsWith('- '));
    expect(shown).toHaveLength(14);
    expect(shown.map((line) => line.slice(2, line.indexOf(' |')))).toEqual(declaredIds);

    // Tool definitions: one per declared action, name === id.
    const definitions = orderCatalogueToolDefinitions(catalogue);
    expect(definitions).toHaveLength(14);
    expect(definitions.map((definition) => definition.name)).toEqual(declaredIds);
  });

  it('renders the terminal message with its own app name and TWO action lines', () => {
    const text = buildOrderCatalogueContext(buildOrderCatalogue('terminal', 'Terminal'));
    const lines = text.split('\n');

    expect(lines[0]).toBe('APP ACTION CATALOGUE (Terminal / terminal):');
    expect(lines.filter((line) => line.startsWith('- '))).toHaveLength(2);
    expect(lines[1]).toContain('- terminal.run_command |');
    expect(lines[2]).toContain('- terminal.read_output |');
    expect(lines[2]).toContain('args=sessionId:string(required)');
    expect(lines[lines.length - 1]).toBe(
      'RULE: Select ONLY an action id listed above in the order skill. If no listed action can carry out the request, say plainly that Terminal cannot do that and call the order skill for nothing.',
    );

    // A control: the action-bearing message carries NEITHER honesty marker.
    expect(text).not.toContain(ORDER_CATALOGUE_EMPTY_MARKER);
    expect(text).not.toContain(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);
    expect(text).not.toContain(ORDER_CATALOGUE_TRUNCATED_PREFIX);
  });
});

describe('ST-1 — zero-actions and otherWebview markers, never conflated (Q-34)', () => {
  it('a zero-actions host app renders the empty marker and the plain statement', () => {
    const text = buildOrderCatalogueContext(
      buildOrderCatalogue('mission-monitor', 'Mission Monitor'),
    );

    expect(text.split('\n')).toEqual([
      'APP ACTION CATALOGUE (Mission Monitor / mission-monitor):',
      'DECLARED ACTIONS: none',
      'Mission Monitor declares no actions; say plainly it cannot do that and call the order skill for nothing.',
    ]);
    expect(text).not.toContain(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);
    expect(text).not.toContain(ORDER_CATALOGUE_TRUNCATED_PREFIX);

    // An UNKNOWN unregistered id is also a host reading with the zero-actions
    // marker — never the other-webview one (R-3b, Q-17).
    expect(orderSurfaceScopeFor('no-such-app')).toBe('host');
    const unknown = buildOrderCatalogueContext(
      buildOrderCatalogue('no-such-app', 'No Such App'),
    );
    expect(unknown.split('\n')[0]).toBe('APP ACTION CATALOGUE (No Such App / no-such-app):');
    expect(unknown.split('\n')[1]).toBe(ORDER_CATALOGUE_EMPTY_MARKER);
    expect(unknown).not.toContain(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);
  });

  it('an UNREGISTERED installed-origin app renders the other-webview marker and NEVER the zero-actions marker', () => {
    replaceInstalledApp(
      installedEntry('fixture-installed', 'Installed Fixture', 'Runs in its own window.'),
    );
    expect(orderSurfaceScopeFor('fixture-installed')).toBe('otherWebview');
    const text = buildOrderCatalogueContext(
      buildOrderCatalogue('fixture-installed', 'Installed Fixture'),
    );
    const lines = text.split('\n');

    expect(lines[0]).toBe('APP ACTION CATALOGUE (Installed Fixture / fixture-installed):');
    expect(lines[1]).toBe(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);
    expect(text).toContain('cannot read');
    expect(text).toContain('must not claim');
    expect(text).not.toContain(ORDER_CATALOGUE_EMPTY_MARKER);
    expect(text).not.toContain('declares no actions');
  });

  it('a REGISTERED installed surface renders its action lines and RULE, and NEVER the other-webview marker', () => {
    replaceInstalledApp(
      installedEntry('qa3564-relay', 'Relay Fixture', 'Runs in its own window.'),
    );
    registerOrderSurface('qa3564-relay', {
      actions: [
        {
          id: 'relay.mark',
          label: 'Mark the document',
          description: 'Mark the document.',
          risk: 'changing',
          undoable: true,
          args: [],
        },
      ],
    });
    expect(orderSurfaceScopeFor('qa3564-relay')).toBe('host');
    const text = buildOrderCatalogueContext(
      buildOrderCatalogue('qa3564-relay', 'Relay Fixture'),
    );
    const lines = text.split('\n');

    expect(lines[0]).toBe('APP ACTION CATALOGUE (Relay Fixture / qa3564-relay):');
    expect(lines[1]).toContain('- relay.mark |');
    expect(lines[lines.length - 1]).toContain('RULE: Select ONLY an action id listed above');
    expect(text).not.toContain(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);
    expect(text).not.toContain(ORDER_CATALOGUE_EMPTY_MARKER);
  });

  it('a synthetic otherWebview catalogue with non-empty actions still renders the marker, not action lines', () => {
    const synthetic: OrderCatalogue = {
      appId: 'fixture-installed',
      appName: 'Installed Fixture',
      scope: 'otherWebview',
      actions: [
        makeEntry({
          id: 'fixture.hidden-action',
          parameters: {
            type: 'object',
            properties: {},
            required: [],
          },
        }),
      ],
    };

    const text = buildOrderCatalogueContext(synthetic);
    expect(text).toContain(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);
    expect(text).not.toContain('fixture.hidden-action');
    expect(text).not.toContain(ORDER_CATALOGUE_EMPTY_MARKER);
  });
});

describe('ST-1 — the 8192-byte bound and explicit truncation marker (Q-19)', () => {
  it('renders the full catalogue with NO marker at exactly ORDER_CATALOGUE_MAX_BYTES', () => {
    const base = buildOrderCatalogueContext(fixtureCatalogue(''));
    const padLength = ORDER_CATALOGUE_MAX_BYTES - utf8ByteLength(base);
    expect(padLength).toBeGreaterThan(0);

    const atBound = buildOrderCatalogueContext(fixtureCatalogue('x'.repeat(padLength)));
    expect(utf8ByteLength(atBound)).toBe(ORDER_CATALOGUE_MAX_BYTES);
    expect(atBound).not.toContain(ORDER_CATALOGUE_TRUNCATED_PREFIX);
    expect(atBound).toContain('fixture.first');
    expect(atBound).toContain('fixture.second');
    expect(atBound).toContain('fixture.third');
  });

  it('one byte over drops whole action lines from the tail in declaration order with true counts', () => {
    const base = buildOrderCatalogueContext(fixtureCatalogue(''));
    const padLength = ORDER_CATALOGUE_MAX_BYTES - utf8ByteLength(base);

    const over = buildOrderCatalogueContext(fixtureCatalogue('x'.repeat(padLength + 1)));

    expect(utf8ByteLength(over)).toBeLessThanOrEqual(ORDER_CATALOGUE_MAX_BYTES);
    expect(over.split('\n')[0]).toBe('APP ACTION CATALOGUE (Catalogue Fixture / fixture):');
    expect(over).toContain('CATALOGUE TRUNCATED: 2 of 3 actions shown');
    expect(over).toContain('- fixture.first |');
    expect(over).toContain('- fixture.second |');
    expect(over).not.toContain('fixture.third');
    expect(over).toContain(
      'RULE: Select ONLY an action id listed above in the order skill. If no listed action can carry out the request, say plainly that Catalogue Fixture cannot do that and call the order skill for nothing.',
    );

    // No action line is clipped mid-line: each is a complete contract line.
    const actionLines = over.split('\n').filter((line) => line.startsWith('- '));
    expect(actionLines).toHaveLength(2);
    for (const line of actionLines) {
      expect(line).toContain(' | label=');
      expect(line).toContain(' | risk=');
      expect(line).toContain(' | undoable=');
      expect(line).toContain(' | consequence=');
      expect(line).toContain(' | args=');
      expect(line).toContain(' | description=');
    }
    expect(actionLines[1]).toBe(
      '- fixture.second | label=Fixture action | risk=changing | undoable=true | consequence=none | args=none | description=Second action.',
    );
  });

  it('measures the bound in UTF-8 BYTES, not JS characters (multi-byte control)', () => {
    // 5,000 'é' code points = 10,000 UTF-8 bytes but only 5,000 UTF-16 units:
    // a character-sliced bound would keep this intact and fail to mark it.
    const text = buildOrderCatalogueContext(fixtureCatalogue('é'.repeat(5_000)));
    expect(utf8ByteLength(text)).toBeLessThanOrEqual(ORDER_CATALOGUE_MAX_BYTES);
    expect(text).toContain(ORDER_CATALOGUE_TRUNCATED_PREFIX);
    expect(text).not.toContain('fixture.third');
  });

  it('hits the exact multi-byte boundary without a marker and truncates one byte over', () => {
    const baseBytes = utf8ByteLength(buildOrderCatalogueContext(fixtureCatalogue('')));
    const padBytes = ORDER_CATALOGUE_MAX_BYTES - baseBytes;
    const padded = 'é'.repeat(Math.floor(padBytes / 2)) + 'x'.repeat(padBytes % 2);

    const atBound = buildOrderCatalogueContext(fixtureCatalogue(padded));
    expect(utf8ByteLength(atBound)).toBe(ORDER_CATALOGUE_MAX_BYTES);
    expect(atBound).not.toContain(ORDER_CATALOGUE_TRUNCATED_PREFIX);

    const over = buildOrderCatalogueContext(fixtureCatalogue(`${padded}x`));
    expect(utf8ByteLength(over)).toBeLessThanOrEqual(ORDER_CATALOGUE_MAX_BYTES);
    expect(over).toContain(ORDER_CATALOGUE_TRUNCATED_PREFIX);
    expect(over).toContain('2 of 3 actions shown');
  });

  it('a single oversized action yields an explicit 0-of-1 marker (never a silent clip)', () => {
    const single: OrderCatalogue = {
      appId: 'fixture',
      appName: 'One Action Fixture',
      scope: 'host',
      actions: [makeEntry({ id: 'fixture.only', description: 'x'.repeat(9_000) })],
    };

    const text = buildOrderCatalogueContext(single);
    expect(utf8ByteLength(text)).toBeLessThanOrEqual(ORDER_CATALOGUE_MAX_BYTES);
    expect(text).toContain('CATALOGUE TRUNCATED: 0 of 1 actions shown');
    expect(text).not.toContain('fixture.only');
    expect(text.split('\n')[0]).toBe('APP ACTION CATALOGUE (One Action Fixture / fixture):');
  });
});

/**
 * Spec #3345 Landing B, ST-3 — the live wireframe agent surface (AC2: R-1a, R-1b).
 *
 * The sampled application `wireframe` must expose a LIVE `agentComponents()` derived
 * from its module-scoped document store — not a build-time constant (Landing A's
 * `[this.agentSurfaceComponent()]`). This suite pins:
 *
 *   - **R-1b**: a freshly opened wireframe is populated on the FIRST read with no
 *     React commit (the module-scoped store is the source), plus a REDDENING CONTROL
 *     showing a post-commit source reads EMPTY on that first read;
 *   - **R-1a**: a visible change (insert / select) is reflected on the NEXT read, in
 *     both the component SET and a component VALUE;
 *   - the `AgentComponent` field set is unchanged, and the projection carries no
 *     per-app enablement branch.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AgentSurfaceComponent } from '../../../shared/app-agent';
import { WIREFRAME_APP_ID } from '../model/document';
import { createDefaultElement } from '../model/elements';
import {
  clearSelection,
  dispatch,
  getSnapshot,
  resetWireframeStoreForTests,
  select,
  type WireframeEditorSnapshot,
} from '../store/wireframeDocumentStore';
import { wireframeAgentComponents } from '../agentSurface';

/** The application's own app-level component (identity/label/description unchanged). */
const APP_COMPONENT: AgentSurfaceComponent = {
  ref: WIREFRAME_APP_ID,
  component: 'application',
  label: 'Wireframe',
  value: 'Draw and edit UI wireframes on a canvas.',
  actions: [],
};

/** A component is "named" (counts for conformance) iff its label is non-blank. */
function namedComponents(
  components: readonly AgentSurfaceComponent[],
): readonly AgentSurfaceComponent[] {
  return components.filter((component) => (component.label ?? '').trim().length > 0);
}

function canvasOf(components: readonly AgentSurfaceComponent[]): AgentSurfaceComponent | undefined {
  return components.find((component) => component.ref === `${WIREFRAME_APP_ID}:canvas`);
}

describe('#3345 ST-3 — live wireframe agent surface (AC2)', () => {
  beforeEach(() => {
    resetWireframeStoreForTests();
  });

  it('R-1b: a freshly opened wireframe is populated on the FIRST read (no React)', () => {
    // No render, no effect has run — the module-scoped store is the ONLY source.
    const components = wireframeAgentComponents(APP_COMPONENT);

    expect(namedComponents(components).length).toBeGreaterThanOrEqual(1);
    // The app-level component is preserved exactly (identity/label/description), and the
    // live canvas component is present on the very first read.
    expect(components[0]).toEqual(APP_COMPONENT);
    expect(components.map((component) => component.label)).toContain('Canvas');
  });

  it('R-1a: inserting an element changes the NEXT read (component set + canvas value)', () => {
    const before = wireframeAgentComponents(APP_COMPONENT);
    const page = getSnapshot().document.page;

    expect(dispatch('element.add', { element: createDefaultElement('button', { page, id: 'probe-button' }) })).toBe(true);
    const after = wireframeAgentComponents(APP_COMPONENT);

    // The component SET grew by exactly the inserted element...
    expect(after).toHaveLength(before.length + 1);
    expect(after.some((component) => component.ref === 'probe-button')).toBe(true);
    // ...and a component VALUE changed (the canvas summary).
    expect(canvasOf(after)?.value).not.toBe(canvasOf(before)?.value);
  });

  it('R-1a: selecting an element changes the NEXT read (element value + canvas value)', () => {
    const page = getSnapshot().document.page;
    dispatch('element.add', { element: createDefaultElement('text', { page, id: 'probe-text' }) });

    clearSelection();
    const before = wireframeAgentComponents(APP_COMPONENT);
    select('probe-text');
    const after = wireframeAgentComponents(APP_COMPONENT);

    const elementBefore = before.find((component) => component.ref === 'probe-text');
    const elementAfter = after.find((component) => component.ref === 'probe-text');
    expect(elementAfter?.value).not.toBe(elementBefore?.value);
    expect(elementAfter?.value).toContain('selected');

    expect(canvasOf(after)?.value).not.toBe(canvasOf(before)?.value);
  });

  it('R-1b REDDENING CONTROL: a post-commit source reads EMPTY on the first read', () => {
    // Model the DEFECT: derive from a ref that is populated only AFTER a render. On the
    // first read (before any commit) the source is null, so the projection yields no
    // named component — RED under R-1b.
    let postCommitRef: WireframeEditorSnapshot | null = null;
    const defectiveFirstRead = (): AgentSurfaceComponent[] =>
      postCommitRef ? wireframeAgentComponents(APP_COMPONENT, postCommitRef) : [];
    expect(namedComponents(defectiveFirstRead())).toHaveLength(0);

    // The SHIPPED module-scoped source needs no commit and is already populated.
    expect(namedComponents(wireframeAgentComponents(APP_COMPONENT)).length).toBeGreaterThanOrEqual(1);
  });

  it('keeps the unchanged AgentComponent field set on every entry', () => {
    const page = getSnapshot().document.page;
    dispatch('element.add', { element: createDefaultElement('button', { page, id: 'b1' }) });

    for (const component of wireframeAgentComponents(APP_COMPONENT)) {
      expect(Object.keys(component).sort()).toEqual(['actions', 'component', 'label', 'ref', 'value']);
    }
  });

  it('carries no per-app enablement branch (censusPerAppBranches stays empty)', () => {
    const HERE = path.dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(path.resolve(HERE, '..', 'agentSurface.ts'), 'utf8');
    // Built from parts so this pin never plants the bare token it scans for.
    const PER_APP_BRANCH = new RegExp("\\bappId\\s*(===|!==|==|!=)\\s*['\"]");
    expect(source).not.toMatch(PER_APP_BRANCH);
    expect("if (appId === 'wireframe') return null;").toMatch(PER_APP_BRANCH);
  });
});

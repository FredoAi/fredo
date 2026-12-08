/**
 * Spec #3244 ST-4 — the screen-outline projector pins.
 *
 * The plan's committed pin for the projector is: "bounded node count; names +
 * bbox present", and the cap is enforced with `truncated` set. This suite drives
 * the REAL `simplifyDom` over a jsdom document:
 *   1. every emitted node carries a NON-EMPTY `name` and a 4-tuple `bbox`;
 *   2. `SCREEN_OUTLINE_MAX_NODES` is enforced and `truncated` is set when it bites;
 *   3. hidden subtrees contribute nothing, roles are derived, `testid` is an
 *      absent key when absent (G-413);
 *   4. the byte cap TRIMS (never silently over-sends) and re-declares `truncated`;
 *   5. the projection leg's receipt facts are derived from the turn's own inputs
 *      (R-4b), and the AC-5 witness is `taught:false` / `perAppEntries:0`.
 */

import { describe, expect, it } from 'vitest';

import {
  SCREEN_OUTLINE_MAX_BYTES,
  SCREEN_OUTLINE_MAX_NODES,
  contentDigest,
  fitOutlineToBytes,
  outlineBytes,
  projectOutlineInRegion,
  serializeOutline,
  simplifyDom,
  utf8ByteLength,
  type ScreenOutline,
} from '@/shared/app-intelligibility/screenOutline';
import type { ScreenRegion } from '@/shared/app-intelligibility/regionSelection';
import type { StructuredLeg } from '@/shared/app-intelligibility/screenSnapshot';
import { buildCompanionInjectionFacts, pairPathTaught } from '@/shared/app-intelligibility/injection';

function render(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body;
}

/**
 * Give every `[data-box]` element the rectangle named by its attribute, as
 * `left,top,width,height` in viewport CSS px. jsdom reports a zero rect for every
 * element, so a box must be supplied for the intersection math to mean anything.
 */
function stubBoxes(container: HTMLElement): void {
  for (const element of Array.from(container.querySelectorAll<HTMLElement>('[data-box]'))) {
    const [left, top, width, height] = (element.getAttribute('data-box') ?? '0,0,0,0')
      .split(',')
      .map(Number) as [number, number, number, number];
    element.getBoundingClientRect = () =>
      ({
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
  }
}

/** A three-control screen: one control left, one centre, one far right. */
function threeControlScreen(): HTMLElement {
  const root = render(`
    <div data-fredo-app-id="wireframe">
      <button data-box="10,10,40,20">Left control</button>
      <button data-box="180,120,60,30">Centre control</button>
      <button data-box="360,240,30,30">Right control</button>
    </div>
  `);
  stubBoxes(root);
  return root;
}

describe('the declared caps', () => {
  it('are the plan values (120 nodes, 8192 UTF-8 bytes)', () => {
    expect(SCREEN_OUTLINE_MAX_NODES).toBe(120);
    expect(SCREEN_OUTLINE_MAX_BYTES).toBe(8192);
  });
});

describe('simplifyDom — a bounded, named projection', () => {
  it('emits a named node with a role and a 4-tuple bbox for every element', () => {
    const root = render(`
      <div data-fredo-app-id="wireframe">
        <button data-testid="wf-add">Add rectangle</button>
        <a href="#">Open the manual</a>
        <input type="checkbox" aria-label="Snap to grid" />
        <p>Just some prose</p>
      </div>
    `);

    const outline = simplifyDom(root, SCREEN_OUTLINE_MAX_NODES);
    expect(outline.truncated).toBe(false);
    expect(outline.nodes.length).toBeGreaterThan(0);

    for (const node of outline.nodes) {
      expect(typeof node.name).toBe('string');
      expect(node.name.length).toBeGreaterThan(0);
      expect(node.bbox).toHaveLength(4);
      for (const component of node.bbox) expect(Number.isInteger(component)).toBe(true);
    }

    const byName = new Map(outline.nodes.map((node) => [node.name, node]));
    expect(byName.get('Add rectangle')?.role).toBe('button');
    expect(byName.get('Add rectangle')?.testid).toBe('wf-add');
    expect(byName.get('Open the manual')?.role).toBe('link');
    expect(byName.get('Snap to grid')?.role).toBe('checkbox');
    // An element with no explicit role gets a tag-derived one, never a missing key.
    expect(byName.get('Just some prose')?.role).toBe('paragraph');
  });

  it('omits the `testid` key entirely when the element has none (G-413)', () => {
    const root = render('<button>No testid here</button>');
    const outline = simplifyDom(root, SCREEN_OUTLINE_MAX_NODES);
    const node = outline.nodes.find((candidate) => candidate.name === 'No testid here');
    expect(node).toBeDefined();
    expect('testid' in (node as object)).toBe(false);
  });

  it('skips an element with no accessible name and a hidden subtree', () => {
    const root = render(`
      <div>
        <button aria-hidden="true">Secret control</button>
        <span hidden>Hidden text</span>
        <button>Visible control</button>
      </div>
    `);
    const names = simplifyDom(root, SCREEN_OUTLINE_MAX_NODES).nodes.map((node) => node.name);
    expect(names).toContain('Visible control');
    expect(names).not.toContain('Secret control');
    expect(names).not.toContain('Hidden text');
  });

  it('enforces SCREEN_OUTLINE_MAX_NODES and sets `truncated`', () => {
    const buttons = Array.from(
      { length: SCREEN_OUTLINE_MAX_NODES + 25 },
      (_unused, index) => `<button>Control ${index}</button>`,
    ).join('');
    const root = render(`<div>${buttons}</div>`);

    const outline = simplifyDom(root, SCREEN_OUTLINE_MAX_NODES);
    expect(outline.nodes).toHaveLength(SCREEN_OUTLINE_MAX_NODES);
    expect(outline.truncated).toBe(true);
    // Exactly the first N in document order — the cap drops the TAIL.
    expect(outline.nodes[0]?.name).toBe('Control 0');
    expect(outline.nodes[SCREEN_OUTLINE_MAX_NODES - 1]?.name).toBe(
      `Control ${SCREEN_OUTLINE_MAX_NODES - 1}`,
    );
  });

  it('a zero cap yields no nodes and declares the truncation', () => {
    const root = render('<button>Only control</button>');
    const outline = simplifyDom(root, 0);
    expect(outline.nodes).toHaveLength(0);
    expect(outline.truncated).toBe(true);
  });
});

describe('projectOutlineInRegion — the region-scoped outline (Spec #3246 R-1.1)', () => {
  /** A region over the top-left quarter of the screen. */
  const TOP_LEFT: ScreenRegion = { x: 0, y: 0, width: 120, height: 80 };

  it('emits ONLY the nodes whose box intersects the region — a strict subset', () => {
    const root = threeControlScreen();

    // The fail control (G-520): the whole-app projection, at the same cap, sees
    // all three. A region projection that sees them too is the defect world.
    const wholeApp = simplifyDom(root, SCREEN_OUTLINE_MAX_NODES);
    expect(wholeApp.nodes.map((node) => node.name)).toEqual([
      'Left control',
      'Centre control',
      'Right control',
    ]);

    const region = projectOutlineInRegion(root, TOP_LEFT, SCREEN_OUTLINE_MAX_NODES);
    expect(region.nodes.map((node) => node.name)).toEqual(['Left control']);
    expect(region.truncated).toBe(false);

    // Every emitted bbox really intersects the region (the row's assertion).
    for (const node of region.nodes) {
      const [x, y, width, height] = node.bbox;
      expect(x < TOP_LEFT.x + TOP_LEFT.width).toBe(true);
      expect(x + width > TOP_LEFT.x).toBe(true);
      expect(y < TOP_LEFT.y + TOP_LEFT.height).toBe(true);
      expect(y + height > TOP_LEFT.y).toBe(true);
    }
  });

  it('a region with no named control yields an EMPTY outline, not a whole-app one', () => {
    const root = threeControlScreen();
    const empty: ScreenRegion = { x: 200, y: 0, width: 100, height: 40 };
    const region = projectOutlineInRegion(root, empty, SCREEN_OUTLINE_MAX_NODES);
    expect(region.nodes).toHaveLength(0);
    expect(region.truncated).toBe(false);
  });

  it('the cap counts only ACCEPTED nodes — a rejected node never consumes it', () => {
    const root = threeControlScreen();
    // Two accepted nodes (left + centre) under a cap of 1, plus one rejected
    // node to the right: the rejected node must not spend the budget.
    const leftHalf: ScreenRegion = { x: 0, y: 0, width: 300, height: 300 };
    const capped = projectOutlineInRegion(root, leftHalf, 1);
    expect(capped.nodes).toHaveLength(1);
    expect(capped.nodes[0]?.name).toBe('Left control');
    expect(capped.truncated).toBe(true);
  });

  it('a zero-area node is never part of the subject (no surface to be inside one)', () => {
    const root = render(`
      <div data-fredo-app-id="wireframe">
        <button data-box="10,10,0,0">Zero area</button>
        <button data-box="10,10,40,20">Real button</button>
      </div>
    `);
    stubBoxes(root);
    const region = projectOutlineInRegion(root, TOP_LEFT, SCREEN_OUTLINE_MAX_NODES);
    expect(region.nodes.map((node) => node.name)).toEqual(['Real button']);
  });

  it('shares every rule with simplifyDom (hidden subtrees, roles, testid absence)', () => {
    const root = render(`
      <div data-fredo-app-id="wireframe">
        <button data-box="10,10,40,20" data-testid="wf-add">Add rectangle</button>
        <button data-box="12,12,40,20" aria-hidden="true">Secret control</button>
        <span data-box="14,14,40,20" hidden>Hidden text</span>
        <p data-box="16,16,40,20">Prose in the region</p>
      </div>
    `);
    stubBoxes(root);
    const region = projectOutlineInRegion(root, TOP_LEFT, SCREEN_OUTLINE_MAX_NODES);
    const byName = new Map(region.nodes.map((node) => [node.name, node]));
    expect(byName.has('Secret control')).toBe(false);
    expect(byName.has('Hidden text')).toBe(false);
    expect(byName.get('Add rectangle')?.testid).toBe('wf-add');
    expect(byName.get('Prose in the region')?.role).toBe('paragraph');
  });
});

describe('serialization and the byte cap', () => {
  function wideOutline(count: number): ScreenOutline {
    return {
      nodes: Array.from({ length: count }, (_unused, index) => ({
        role: 'button',
        name: `A reasonably long control name number ${index} for the byte test`,
        tag: 'button',
        bbox: [10, 20, 120, 32] as const,
      })),
      truncated: false,
    };
  }

  it('serializes exactly {nodes, truncated} and reports its UTF-8 size', () => {
    const outline = wideOutline(3);
    const json = serializeOutline(outline);
    const parsed = JSON.parse(json) as { nodes: unknown[]; truncated: boolean };
    expect(parsed.nodes).toHaveLength(3);
    expect(parsed.truncated).toBe(false);
    expect(outlineBytes(outline)).toBe(utf8ByteLength(json));
  });

  it('fitOutlineToBytes trims to the budget and re-declares `truncated`', () => {
    const outline = wideOutline(80);
    const budget = 600;
    expect(outlineBytes(outline)).toBeGreaterThan(budget);

    const fitted = fitOutlineToBytes(outline, budget);
    expect(fitted.truncated).toBe(true);
    expect(fitted.nodes.length).toBeLessThan(outline.nodes.length);
    expect(outlineBytes(fitted)).toBeLessThanOrEqual(budget);
  });

  it('fitOutlineToBytes is a no-op on an outline that already fits', () => {
    const outline = wideOutline(2);
    const fitted = fitOutlineToBytes(outline, SCREEN_OUTLINE_MAX_BYTES);
    expect(fitted).toEqual(outline);
  });

  it('contentDigest is deterministic and change-sensitive', () => {
    expect(contentDigest('aaa')).toBe(contentDigest('aaa'));
    expect(contentDigest('aaa')).not.toBe(contentDigest('aab'));
    expect(contentDigest('aaa')).toMatch(/^[0-9a-f]+$/);
  });
});

describe('the injection facts (the live receipt)', () => {
  const outline: ScreenOutline = {
    nodes: [
      { role: 'button', name: 'Save', tag: 'button', bbox: [1, 2, 3, 4] },
    ],
    truncated: false,
  };

  /** The projection arm — the leg these pins exercise (a region or fallback turn). */
  const projectionLeg: StructuredLeg = { leg: 'outline-projection', outline };

  it('derives its numbers from the turn inputs, never a constant (R-4b)', () => {
    const facts = buildCompanionInjectionFacts({
      appId: 'qa3244-untaught',
      description: 'A sample reader app.',
      structured: projectionLeg,
      screenshotPngBase64: 'iVBORw0KGgo=',
    });
    expect(facts.appId).toBe('qa3244-untaught');
    expect(facts.descriptionBytes).toBe(utf8ByteLength('A sample reader app.'));
    expect(facts.screenshotBytes).toBe(utf8ByteLength('iVBORw0KGgo='));
    expect(facts.screenshotDigest).toBe(contentDigest('iVBORw0KGgo='));
    // Spec #3290 ST-2 — the projection leg reads `outline-projection` and its
    // snapshot block is the REAL zeroes (a `0` is readable only beside the leg).
    expect(facts.structuredLegSource).toBe('outline-projection');
    expect(facts.snapshotBytes).toBe(0);
    expect(facts.snapshotComponentCount).toBe(0);
    expect(facts.snapshotDigest).toBe('');
    expect(facts.snapshotTruncated).toBe(false);
  });

  it('carries the SNAPSHOT leg’s own bytes and digest for a snapshot turn', () => {
    // The #3290 replacement for the retired `simplifiedHtml*` block: the numbers
    // describe the snapshot leg, and the truncation flag is the leg's OWN flag in
    // both polarities, never a constant.
    const snapshotLeg: StructuredLeg = {
      leg: 'snapshot',
      snapshot: {
        appId: 'wireframe',
        components: [{ ref: 'w-1', component: 'button', label: 'Save', value: '', actions: [] }],
      },
      truncated: false,
    };
    const facts = buildCompanionInjectionFacts({
      appId: 'wireframe',
      structured: snapshotLeg,
      screenshotPngBase64: 'iVBORw0KGgo=',
    });
    expect(facts.structuredLegSource).toBe('snapshot');
    expect(facts.snapshotComponentCount).toBe(1);
    expect(facts.snapshotBytes).toBeGreaterThan(0);
    expect(facts.snapshotDigest).toMatch(/^[0-9a-f]+$/);
    expect(facts.snapshotTruncated).toBe(false);

    const truncated = buildCompanionInjectionFacts({
      appId: 'wireframe',
      structured: { ...snapshotLeg, truncated: true },
      screenshotPngBase64: 'iVBORw0KGgo=',
    });
    expect(truncated.snapshotTruncated).toBe(true);
    // The flag RIDES the serialization, so the digest moves with it.
    expect(truncated.snapshotDigest).not.toBe(facts.snapshotDigest);
  });

  it('carries the AC-5 negative witness (taught:false / perAppEntries:0)', () => {
    expect(pairPathTaught()).toBe(false);
    const facts = buildCompanionInjectionFacts({
      appId: 'mission-monitor',
      structured: projectionLeg,
      screenshotPngBase64: 'AAAA',
    });
    expect(facts.taught).toBe(false);
    expect(facts.perAppEntries).toBe(0);
  });

  it('changes the screenshot digest when the screen changes (freshness is observable)', () => {
    const before = buildCompanionInjectionFacts({
      appId: 'a',
      structured: projectionLeg,
      screenshotPngBase64: 'screen-one',
    });
    const after = buildCompanionInjectionFacts({
      appId: 'a',
      structured: {
        leg: 'outline-projection',
        outline: {
          nodes: [...outline.nodes, { role: 'textbox', name: 'Table name', tag: 'input', bbox: [5, 6, 7, 8] }],
          truncated: false,
        },
      },
      screenshotPngBase64: 'screen-two',
    });
    expect(after.screenshotDigest).not.toBe(before.screenshotDigest);
    // The projection arm carries no snapshot identity to move — its zeroes are
    // stable BY DESIGN, which is why a zero here is readable only beside the leg.
    expect(after.snapshotBytes).toBe(before.snapshotBytes);
    expect(after.structuredLegSource).toBe(before.structuredLegSource);
  });
});

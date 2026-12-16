/**
 * Spec #3467 ST-2 — Wireframe's 14-action declared order surface and its
 * executors, proved through the DOCUMENT and the HISTORY (never through the
 * registry's own report).
 *
 * The load-bearing properties:
 *  - every new action delegates to a shipped store reducer / the shipped
 *    `applyDocumentPatch` delta seam in exactly ONE history entry, and its
 *    stale-safe undo closure reverts through the app's own history;
 *  - the type-scoped validate-and-patch family is fail-closed: a missing,
 *    malformed, unknown, out-of-vocabulary, type-inapplicable or unresolved
 *    argument returns `failed` with a detail naming the cause, dispatches
 *    NOTHING (document byte-identical, history length unchanged) and offers NO
 *    undo closure;
 *  - a shipped reducer no-op (value-equal patch, clamped reorder end, fewer than
 *    two group members, whole-group selection, page already at the preset)
 *    returns `unchanged` with no history entry and no undo closure;
 *  - `wireframe.document.compose` adds a whole >8-element layout in ONE step and
 *    ONE history entry, whose one undo call reverts the whole composed set;
 *  - stale-safe undo (F-34): a later user edit makes the order's undo return
 *    `false` and the user's state STANDS.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  WIREFRAME_ORDER_EXECUTORS,
  WIREFRAME_ORDER_SURFACE,
  runWireframeOrder,
  type WireframeOrderOutcome,
} from '../wireframeOrderSurface';
import { resetOrderSurfacesForTests } from '../actionRisk';
import {
  WIREFRAME_ELEMENT_TYPES,
  createDefaultElement,
  type WireframeElement,
  type WireframeElementType,
} from '../../../applications/wireframe/model/elements';
import { ELEMENT_MIN_SIZE } from '../../../applications/wireframe/model/geometry';
import { PAGE_PRESETS } from '../../../applications/wireframe/model/pagePresets';
import {
  dispatch,
  getSnapshot,
  getWireframeHistory,
  resetWireframeStoreForTests,
  undo as undoWireframeStore,
} from '../../../applications/wireframe/store/wireframeDocumentStore';

const ESHOP_SPEC =
  'section:header;text:Shop;text:Deals;image;text:Featured;card:Product;card:Product;input:Search;button:Buy;text:Footer;section:footer;line';

const EXPECTED_IDS = [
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
] as const;

beforeEach(() => {
  resetWireframeStoreForTests();
  resetOrderSurfacesForTests();
});

afterEach(() => {
  resetOrderSurfacesForTests();
  resetWireframeStoreForTests();
});

/* ───────────────────────────── helpers ───────────────────────────── */

let seedCounter = 0;

/** Seed one element through the shipped store (records one history entry). */
function seed(type: WireframeElementType, id?: string): string {
  seedCounter += 1;
  const elementId = id ?? `seed-${seedCounter}`;
  const document = getSnapshot().document;
  const element = createDefaultElement(type, { page: document.page, id: elementId });
  dispatch('element.add', { element });
  return elementId;
}

function historyLength(): number {
  return getWireframeHistory().entries().length;
}

function documentJson(): string {
  return JSON.stringify(getSnapshot().document);
}

function elementById(id: string): WireframeElement | undefined {
  return getSnapshot().document.elements.find((element) => element.id === id);
}

function elementIds(): string[] {
  return getSnapshot().document.elements.map((element) => element.id);
}

function expectFailed(
  outcome: WireframeOrderOutcome,
  beforeDocument: string,
  beforeHistory: number,
  ...fragments: string[]
): void {
  expect(outcome.status).toBe('failed');
  expect(outcome.undo).toBeUndefined();
  expect((outcome.detail ?? '').trim().length).toBeGreaterThan(0);
  for (const fragment of fragments) expect(outcome.detail).toContain(fragment);
  // Fail-closed: NOTHING was dispatched — no document change, no history entry.
  expect(documentJson()).toBe(beforeDocument);
  expect(historyLength()).toBe(beforeHistory);
}

function expectUnchanged(
  outcome: WireframeOrderOutcome,
  beforeDocument: string,
  beforeHistory: number,
): void {
  expect(outcome.status).toBe('unchanged');
  expect(outcome.undo).toBeUndefined();
  expect(documentJson()).toBe(beforeDocument);
  expect(historyLength()).toBe(beforeHistory);
}

/* ───────────────────────────── declarations ───────────────────────────── */

describe('wireframeOrderExpanded — the 14 declarations (binding table)', () => {
  it('declares exactly the 14 bound ids, in the binding declaration order', () => {
    expect(WIREFRAME_ORDER_SURFACE.actions.map((action) => action.id)).toEqual([...EXPECTED_IDS]);
    expect(WIREFRAME_ORDER_SURFACE.actions).toHaveLength(14);
    expect(Object.keys(WIREFRAME_ORDER_EXECUTORS)).toHaveLength(14);
  });

  it('the ordered [id, risk, undoable] triples match the binding table', () => {
    expect(
      WIREFRAME_ORDER_SURFACE.actions.map((action) => [action.id, action.risk, action.undoable]),
    ).toEqual([
      ['wireframe.selection.describe', 'read', false],
      ['wireframe.document.describe', 'read', false],
      ['wireframe.document.compose', 'changing', true],
      ['wireframe.element.add', 'changing', true],
      ['wireframe.element.update', 'changing', true],
      ['wireframe.element.fill', 'changing', true],
      ['wireframe.element.duplicate', 'changing', true],
      ['wireframe.element.delete', 'destructive', true],
      ['wireframe.element.toggleLock', 'changing', true],
      ['wireframe.element.reorder', 'changing', true],
      ['wireframe.group.create', 'changing', true],
      ['wireframe.group.ungroup', 'changing', true],
      ['wireframe.page.setPreset', 'changing', true],
      ['wireframe.document.new', 'destructive', false],
    ]);
  });

  it('exactly ONE declaration carries a consequence (document.new); the other 13 declare none', () => {
    const withConsequence = WIREFRAME_ORDER_SURFACE.actions.filter(
      (action) => action.consequence !== undefined,
    );
    expect(withConsequence.map((action) => action.id)).toEqual(['wireframe.document.new']);
    expect(withConsequence[0]?.undoable).toBe(false);
    expect(withConsequence[0]?.risk).toBe('destructive');
    expect(withConsequence[0]?.consequence).toBe(
      'The current unsaved wireframe is discarded and cannot be recovered with undo.',
    );
    for (const action of WIREFRAME_ORDER_SURFACE.actions) {
      if (action.id === 'wireframe.document.new') continue;
      expect(action.consequence, `${action.id} must declare no consequence`).toBeUndefined();
    }
    // Exactly the two read actions plus document.new are non-undoable.
    const nonUndoable = WIREFRAME_ORDER_SURFACE.actions
      .filter((action) => !action.undoable)
      .map((action) => action.id);
    expect(nonUndoable).toEqual([
      'wireframe.selection.describe',
      'wireframe.document.describe',
      'wireframe.document.new',
    ]);
    // The other eleven are all undoable with no consequence.
    const undoable = WIREFRAME_ORDER_SURFACE.actions.filter((action) => action.undoable);
    expect(undoable).toHaveLength(11);
  });

  it('no declared argument is named "text" or "sessionId"; every argument is string-typed', () => {
    for (const action of WIREFRAME_ORDER_SURFACE.actions) {
      for (const argument of action.args) {
        expect(argument.name, `${action.id} reserved arg`).not.toBe('text');
        expect(argument.name, `${action.id} reserved arg`).not.toBe('sessionId');
        expect(argument.type).toBe('string');
      }
    }
  });

  it('declared ids and executor keys are set-EQUAL in both directions', () => {
    const declared = WIREFRAME_ORDER_SURFACE.actions.map((action) => action.id);
    const executors = Object.keys(WIREFRAME_ORDER_EXECUTORS);
    expect(declared.filter((id) => !executors.includes(id))).toEqual([]);
    expect(executors.filter((id) => !declared.includes(id))).toEqual([]);
  });
});

/* ───────────────────────────── read actions ───────────────────────────── */

describe('wireframeOrderExpanded — the two read actions', () => {
  it('document.describe summarises page, count, every element id/type in order and every group', () => {
    const textId = seed('text', 'text-1');
    const shapeId = seed('shape', 'shape-1');
    const grouped = runWireframeOrder('wireframe.group.create', {
      elementIds: `${textId},${shapeId}`,
    });
    expect(grouped.status).toBe('performed');
    const group = getSnapshot().document.groups[0];
    expect(group).toBeDefined();

    const beforeDocument = getSnapshot().document;
    const beforeHistory = historyLength();
    const beforeSelection = [...getSnapshot().selectedIds];

    const outcome = runWireframeOrder('wireframe.document.describe', {});
    expect(outcome.status).toBe('performed');
    const detail = outcome.detail ?? '';
    expect(detail).toContain('desktop 1280x800');
    expect(detail).toContain('2 element(s)');
    expect(detail).toContain('text-1:text');
    expect(detail).toContain('shape-1:shape');
    expect(detail.indexOf('text-1:text')).toBeLessThan(detail.indexOf('shape-1:shape'));
    expect(detail).toContain(`${group?.id}:[text-1, shape-1]`);

    // Read changes NOTHING: same document object, same history, same selection.
    expect(getSnapshot().document).toBe(beforeDocument);
    expect(historyLength()).toBe(beforeHistory);
    expect(getSnapshot().selectedIds).toEqual(beforeSelection);
  });

  it('document.describe handles an EMPTY document without crashing', () => {
    const outcome = runWireframeOrder('wireframe.document.describe', {});
    expect(outcome.status).toBe('performed');
    expect(outcome.detail).toContain('0 element(s): none');
    expect(outcome.detail).toContain('0 group(s): none');
    expect(outcome.detail).toContain('desktop 1280x800');
  });

  it('selection.describe keeps the shipped describeSelection() text and changes nothing', () => {
    const empty = runWireframeOrder('wireframe.selection.describe', {});
    expect(empty.status).toBe('performed');
    expect(empty.detail).toBe('Nothing is selected.');

    const shapeId = seed('shape', 'shape-1');
    const beforeDocument = getSnapshot().document;
    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.selection.describe', {});
    expect(outcome.status).toBe('performed');
    expect(outcome.detail).toBe('shape selected.');
    expect(getSnapshot().document).toBe(beforeDocument);
    expect(historyLength()).toBe(beforeHistory);
    // The seed selected the shape; the read leaves that selection alone.
    expect(getSnapshot().selectedIds).toEqual([shapeId]);
  });
});

/* ───────────────────────────── element.add ───────────────────────────── */

describe('wireframeOrderExpanded — wireframe.element.add', () => {
  it('adds one element of EVERY one of the nine types, one history entry, undoable', () => {
    for (const type of WIREFRAME_ELEMENT_TYPES) {
      resetWireframeStoreForTests();
      const beforeHistory = historyLength();
      const outcome = runWireframeOrder('wireframe.element.add', { type });
      expect(outcome.status, type).toBe('performed');
      expect(typeof outcome.undo, type).toBe('function');
      expect(getSnapshot().document.elements).toHaveLength(1);
      const added = getSnapshot().document.elements[0];
      expect(added?.type).toBe(type);
      expect(added?.locked).toBe(false);
      expect(added?.visible).toBe(true);
      expect(historyLength()).toBe(beforeHistory + 1);

      expect(outcome.undo?.()).toBe(true);
      expect(getSnapshot().document.elements).toHaveLength(0);
    }
  });

  it('applies the type-scoped content/style props to the matching element types', () => {
    const cases: Array<{ args: Record<string, string>; assert: (element: WireframeElement) => void }> = [
      {
        args: { type: 'text', content: 'Hero', textStyle: 'heading', size: 'l', align: 'center' },
        assert: (element) => {
          expect(element.type).toBe('text');
          if (element.type === 'text') {
            expect(element.text).toBe('Hero');
            expect(element.textStyle).toBe('heading');
            expect(element.size).toBe('l');
            expect(element.align).toBe('center');
          }
        },
      },
      {
        args: { type: 'button', label: 'Buy', appearance: 'secondary' },
        assert: (element) => {
          if (element.type === 'button') {
            expect(element.label).toBe('Buy');
            expect(element.appearance).toBe('secondary');
          } else {
            throw new Error('expected a button');
          }
        },
      },
      {
        args: { type: 'card', label: 'Product' },
        assert: (element) => {
          if (element.type === 'card') expect(element.label).toBe('Product');
          else throw new Error('expected a card');
        },
      },
      {
        args: { type: 'input', placeholder: 'Search' },
        assert: (element) => {
          if (element.type === 'input') expect(element.placeholder).toBe('Search');
          else throw new Error('expected an input');
        },
      },
      {
        args: { type: 'section', preset: 'footer' },
        assert: (element) => {
          if (element.type === 'section') {
            expect(element.preset).toBe('footer');
            expect(element.y).toBe(PAGE_PRESETS.desktop.height - 96);
          } else {
            throw new Error('expected a section');
          }
        },
      },
      {
        args: { type: 'shape', shape: 'ellipse', fill: 'accent', border: 'thick', radius: 'l' },
        assert: (element) => {
          if (element.type === 'shape') {
            expect(element.shape).toBe('ellipse');
            expect(element.fill).toBe('accent');
            expect(element.border).toBe('thick');
            expect(element.radius).toBe('l');
          } else {
            throw new Error('expected a shape');
          }
        },
      },
      {
        args: { type: 'icon', iconId: 'search' },
        assert: (element) => {
          if (element.type === 'icon') expect(element.iconId).toBe('search');
          else throw new Error('expected an icon');
        },
      },
      {
        args: { type: 'image', visible: 'false' },
        assert: (element) => {
          expect(element.type).toBe('image');
          expect(element.visible).toBe(false);
        },
      },
      {
        args: { type: 'line', x: '40', y: '50', width: '200', height: '24' },
        assert: (element) => {
          expect(element.type).toBe('line');
          expect(element.x).toBe(40);
          expect(element.y).toBe(50);
          expect(element.width).toBe(200);
          expect(element.height).toBe(24);
        },
      },
    ];

    for (const testCase of cases) {
      resetWireframeStoreForTests();
      const outcome = runWireframeOrder('wireframe.element.add', testCase.args);
      expect(outcome.status, JSON.stringify(testCase.args)).toBe('performed');
      const added = getSnapshot().document.elements[0];
      if (added === undefined) throw new Error('no element was added');
      testCase.assert(added);
    }
  });

  it('clamps geometry to the page and rounds to 1dp', () => {
    let outcome = runWireframeOrder('wireframe.element.add', {
      type: 'text',
      x: '-50',
      y: '-20',
      width: '300.26',
      height: '60.04',
    });
    expect(outcome.status).toBe('performed');
    let added = getSnapshot().document.elements[0];
    expect(added?.x).toBe(0);
    expect(added?.y).toBe(0);
    expect(added?.width).toBe(300.3);
    expect(added?.height).toBe(60);

    resetWireframeStoreForTests();
    outcome = runWireframeOrder('wireframe.element.add', {
      type: 'text',
      x: '99999',
      width: '320',
    });
    expect(outcome.status).toBe('performed');
    added = getSnapshot().document.elements[0];
    expect(added?.x).toBe(PAGE_PRESETS.desktop.width - 320);
    expect(added?.x).toBe(960);
    expect(added?.width).toBe(320);
  });

  it('adds with the shipped defaults when only the type is supplied', () => {
    const outcome = runWireframeOrder('wireframe.element.add', { type: 'text' });
    expect(outcome.status).toBe('performed');
    const added = getSnapshot().document.elements[0];
    expect(added?.type).toBe('text');
    if (added?.type === 'text') {
      expect(added.text).toBe('Text');
      expect(added.textStyle).toBe('body');
      expect(added.size).toBe('m');
      expect(added.align).toBe('left');
    } else {
      throw new Error('expected a text element');
    }
  });

  it('FAIL-CLOSED matrix: missing/unknown/malformed/type-inapplicable/out-of-vocabulary args dispatch nothing', () => {
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    const cases: Array<{ args: Record<string, string>; fragments: string[] }> = [
      { args: {}, fragments: ['type'] },
      { args: { type: 'video' }, fragments: ['video', 'element type'] },
      { args: { type: 'button', content: 'Hi' }, fragments: ['content', 'button'] },
      { args: { type: 'text', label: 'x' }, fragments: ['label', 'text'] },
      { args: { type: 'shape', placeholder: 'x' }, fragments: ['placeholder', 'shape'] },
      { args: { type: 'shape', fill: '#ff0000' }, fragments: ['fill', '#ff0000'] },
      { args: { type: 'section', preset: 'hero' }, fragments: ['preset', 'hero'] },
      { args: { type: 'text', size: 'xxl' }, fragments: ['size', 'xxl'] },
      { args: { type: 'button', appearance: 'weird' }, fragments: ['appearance', 'weird'] },
      { args: { type: 'shape', border: 'double' }, fragments: ['border', 'double'] },
      { args: { type: 'icon', iconId: 'nope' }, fragments: ['iconId', 'nope'] },
      { args: { type: 'text', x: 'abc' }, fragments: ['x', 'finite number'] },
      { args: { type: 'text', width: '' }, fragments: ['width', 'finite number'] },
      { args: { type: 'text', height: 'Infinity' }, fragments: ['height', 'finite number'] },
      { args: { type: 'text', width: String(ELEMENT_MIN_SIZE - 1) }, fragments: ['width', 'minimum'] },
      { args: { type: 'text', visible: 'yes' }, fragments: ['visible', 'true'] },
      { args: { type: 'text', foo: 'bar' }, fragments: ['foo'] },
      { args: { type: 'text', elementId: 'x' }, fragments: ['elementId'] },
      { args: { type: 'text', locked: 'true' }, fragments: ['locked'] },
    ];
    for (const testCase of cases) {
      const outcome = runWireframeOrder('wireframe.element.add', testCase.args);
      expectFailed(outcome, beforeDocument, beforeHistory, ...testCase.fragments);
    }
    expect(getSnapshot().document.elements).toHaveLength(0);
  });
});

/* ───────────────────────────── element.update ───────────────────────────── */

describe('wireframeOrderExpanded — wireframe.element.update', () => {
  it('applies ONLY the supplied fields in ONE history entry; one undo restores pre-update exactly', () => {
    const id = seed('text', 'text-1');
    const beforeElement = JSON.parse(JSON.stringify(elementById(id))) as WireframeElement;
    const beforeHistory = historyLength();
    const beforeCount = getSnapshot().document.elements.length;

    const outcome = runWireframeOrder('wireframe.element.update', {
      elementId: id,
      content: 'Updated',
      x: '200',
    });
    expect(outcome.status).toBe('performed');
    expect(typeof outcome.undo).toBe('function');
    const updated = elementById(id);
    expect(updated?.type).toBe('text');
    expect(updated?.id).toBe(id);
    if (updated?.type === 'text') {
      expect(updated.text).toBe('Updated');
    }
    expect(updated?.x).toBe(200);
    // Unsupplied fields stay byte-identical.
    expect(updated?.y).toBe(beforeElement.y);
    expect(updated?.width).toBe(beforeElement.width);
    expect(updated?.height).toBe(beforeElement.height);
    expect(getSnapshot().document.elements).toHaveLength(beforeCount);
    expect(historyLength()).toBe(beforeHistory + 1);

    expect(outcome.undo?.()).toBe(true);
    expect(elementById(id)).toEqual(beforeElement);
  });

  it('updates a locked element (the shipped reducer owns that rule)', () => {
    const id = seed('shape', 'shape-1');
    const locked = runWireframeOrder('wireframe.element.toggleLock', { elementIds: id });
    expect(locked.status).toBe('performed');
    const outcome = runWireframeOrder('wireframe.element.update', {
      elementId: id,
      fill: 'accent',
    });
    expect(outcome.status).toBe('performed');
    const updated = elementById(id);
    if (updated?.type === 'shape') expect(updated.fill).toBe('accent');
    else throw new Error('expected a shape');
  });

  it('clamps an updated geometry field to the page', () => {
    const id = seed('text', 'text-1');
    const first = runWireframeOrder('wireframe.element.update', { elementId: id, x: '99999' });
    expect(first.status).toBe('performed');
    expect(elementById(id)?.x).toBe(PAGE_PRESETS.desktop.width - 320);
    const resized = runWireframeOrder('wireframe.element.update', {
      elementId: id,
      width: '400',
    });
    expect(resized.status).toBe('performed');
    expect(elementById(id)?.width).toBe(400);
    expect(elementById(id)?.x).toBe(PAGE_PRESETS.desktop.width - 400);
  });

  it('a value-equal update is a true no-op (unchanged, no history entry, no undo closure)', () => {
    const id = seed('shape', 'shape-1');
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    // The default shape fill is `muted`; re-setting it changes nothing.
    const outcome = runWireframeOrder('wireframe.element.update', {
      elementId: id,
      fill: 'muted',
    });
    expectUnchanged(outcome, beforeDocument, beforeHistory);
  });

  it('FAIL-CLOSED matrix: empty patch, unresolved id, type-inapplicable and invalid args', () => {
    const id = seed('text', 'text-1');
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    const cases: Array<{ args: Record<string, string>; fragments: string[] }> = [
      { args: { elementId: id }, fragments: ['no field'] },
      { args: { content: 'x' }, fragments: ['elementId'] },
      { args: { elementId: 'nope', content: 'x' }, fragments: ['no element', 'nope'] },
      { args: { elementId: id, label: 'x' }, fragments: ['label', 'text'] },
      { args: { elementId: id, size: 'xxl' }, fragments: ['size', 'xxl'] },
      { args: { elementId: id, width: '2' }, fragments: ['width', 'minimum'] },
      { args: { elementId: id, x: 'abc' }, fragments: ['x', 'finite number'] },
      { args: { elementId: id, foo: '1' }, fragments: ['foo'] },
      { args: { elementId: id, locked: 'true' }, fragments: ['locked'] },
    ];
    for (const testCase of cases) {
      const outcome = runWireframeOrder('wireframe.element.update', testCase.args);
      expectFailed(outcome, beforeDocument, beforeHistory, ...testCase.fragments);
    }
  });
});

/* ───────────────────────────── duplicate ───────────────────────────── */

describe('wireframeOrderExpanded — wireframe.element.duplicate', () => {
  it('duplicates beside the original, selects the copy, ONE history entry, undoable', () => {
    const id = seed('text', 'text-1');
    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.element.duplicate', { elementId: id });
    expect(outcome.status).toBe('performed');
    expect(getSnapshot().document.elements).toHaveLength(2);
    const copy = getSnapshot().document.elements.find((element) => element.id !== id);
    expect(copy).toBeDefined();
    expect(copy?.id).not.toBe(id);
    expect(copy?.type).toBe('text');
    expect(getSnapshot().selectedIds).toEqual([copy?.id]);
    expect(historyLength()).toBe(beforeHistory + 1);

    expect(outcome.undo?.()).toBe(true);
    expect(getSnapshot().document.elements).toHaveLength(1);
  });

  it('fails closed on a missing/unresolved id or an unknown arg', () => {
    const id = seed('text', 'text-1');
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    expectFailed(runWireframeOrder('wireframe.element.duplicate', {}), beforeDocument, beforeHistory, 'elementId');
    expectFailed(
      runWireframeOrder('wireframe.element.duplicate', { elementId: 'nope' }),
      beforeDocument,
      beforeHistory,
      'no element',
      'nope',
    );
    expectFailed(
      runWireframeOrder('wireframe.element.duplicate', { elementId: id, extra: '1' }),
      beforeDocument,
      beforeHistory,
      'extra',
    );
  });
});

/* ───────────────────────────── toggleLock ───────────────────────────── */

describe('wireframeOrderExpanded — wireframe.element.toggleLock', () => {
  it('flips each named element lock (comma list trimmed + de-duplicated), ONE entry, undoable', () => {
    seed('shape', 'shape-1');
    seed('shape', 'shape-2');
    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.element.toggleLock', {
      elementIds: ' shape-1 , , shape-2, shape-1 ',
    });
    expect(outcome.status).toBe('performed');
    expect(elementById('shape-1')?.locked).toBe(true);
    expect(elementById('shape-2')?.locked).toBe(true);
    expect(historyLength()).toBe(beforeHistory + 1);
    expect(outcome.undo?.()).toBe(true);
    expect(elementById('shape-1')?.locked).toBe(false);
    expect(elementById('shape-2')?.locked).toBe(false);
  });

  it('fails closed on an empty list, an unresolved id or an unknown arg', () => {
    seed('shape', 'shape-1');
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    expectFailed(
      runWireframeOrder('wireframe.element.toggleLock', { elementIds: ' , , ' }),
      beforeDocument,
      beforeHistory,
      'no element ids',
    );
    expectFailed(runWireframeOrder('wireframe.element.toggleLock', {}), beforeDocument, beforeHistory, 'element ids');
    expectFailed(
      runWireframeOrder('wireframe.element.toggleLock', { elementIds: 'shape-1, nope' }),
      beforeDocument,
      beforeHistory,
      'nope',
    );
    expectFailed(
      runWireframeOrder('wireframe.element.toggleLock', { elementIds: 'shape-1', foo: '1' }),
      beforeDocument,
      beforeHistory,
      'foo',
    );
  });
});

/* ───────────────────────────── reorder ───────────────────────────── */

describe('wireframeOrderExpanded — wireframe.element.reorder', () => {
  it('moves forward/backward in document order, ONE entry, undoable', () => {
    seed('shape', 'shape-1');
    seed('shape', 'shape-2');
    seed('shape', 'shape-3');
    expect(elementIds()).toEqual(['shape-1', 'shape-2', 'shape-3']);

    const beforeHistory = historyLength();
    const forward = runWireframeOrder('wireframe.element.reorder', {
      elementIds: 'shape-1',
      direction: 'forward',
    });
    expect(forward.status).toBe('performed');
    expect(elementIds()).toEqual(['shape-2', 'shape-1', 'shape-3']);
    expect(historyLength()).toBe(beforeHistory + 1);
    expect(forward.undo?.()).toBe(true);
    expect(elementIds()).toEqual(['shape-1', 'shape-2', 'shape-3']);

    const backward = runWireframeOrder('wireframe.element.reorder', {
      elementIds: 'shape-3',
      direction: 'backward',
    });
    expect(backward.status).toBe('performed');
    expect(elementIds()).toEqual(['shape-1', 'shape-3', 'shape-2']);
    expect(backward.undo?.()).toBe(true);
    expect(elementIds()).toEqual(['shape-1', 'shape-2', 'shape-3']);
  });

  it('a clamped end is a true no-op (unchanged, no entry)', () => {
    seed('shape', 'shape-1');
    seed('shape', 'shape-2');
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.element.reorder', {
      elementIds: 'shape-2',
      direction: 'forward',
    });
    expectUnchanged(outcome, beforeDocument, beforeHistory);
  });

  it('fails closed on a missing/invalid direction, an unresolved id or an empty list', () => {
    seed('shape', 'shape-1');
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    expectFailed(
      runWireframeOrder('wireframe.element.reorder', { elementIds: 'shape-1' }),
      beforeDocument,
      beforeHistory,
      'direction',
    );
    expectFailed(
      runWireframeOrder('wireframe.element.reorder', { elementIds: 'shape-1', direction: 'up' }),
      beforeDocument,
      beforeHistory,
      'up',
      'forward',
    );
    expectFailed(
      runWireframeOrder('wireframe.element.reorder', { elementIds: 'nope', direction: 'forward' }),
      beforeDocument,
      beforeHistory,
      'nope',
    );
    expectFailed(
      runWireframeOrder('wireframe.element.reorder', { elementIds: '', direction: 'forward' }),
      beforeDocument,
      beforeHistory,
      'no element ids',
    );
  });
});

/* ───────────────────────────── group create/ungroup ───────────────────────────── */

describe('wireframeOrderExpanded — wireframe.group.create / wireframe.group.ungroup', () => {
  it('groups two or more elements in ONE history entry, undoable', () => {
    seed('shape', 'shape-1');
    seed('shape', 'shape-2');
    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.group.create', {
      elementIds: 'shape-1, shape-2',
    });
    expect(outcome.status).toBe('performed');
    expect(getSnapshot().document.groups).toHaveLength(1);
    expect(getSnapshot().document.groups[0]?.memberIds).toEqual(['shape-1', 'shape-2']);
    expect(historyLength()).toBe(beforeHistory + 1);
    expect(outcome.undo?.()).toBe(true);
    expect(getSnapshot().document.groups).toHaveLength(0);
  });

  it('fewer than two ids and a whole-group selection are true no-ops (unchanged, no entry)', () => {
    seed('shape', 'shape-1');
    seed('shape', 'shape-2');
    let beforeDocument = documentJson();
    let beforeHistory = historyLength();
    const single = runWireframeOrder('wireframe.group.create', { elementIds: 'shape-1' });
    expectUnchanged(single, beforeDocument, beforeHistory);

    const grouped = runWireframeOrder('wireframe.group.create', {
      elementIds: 'shape-1,shape-2',
    });
    expect(grouped.status).toBe('performed');
    beforeDocument = documentJson();
    beforeHistory = historyLength();
    const wholeGroup = runWireframeOrder('wireframe.group.create', {
      elementIds: 'shape-1,shape-2',
    });
    expectUnchanged(wholeGroup, beforeDocument, beforeHistory);
  });

  it('group.create fails closed on an unresolved id, an empty list or an unknown arg', () => {
    seed('shape', 'shape-1');
    seed('shape', 'shape-2');
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    expectFailed(
      runWireframeOrder('wireframe.group.create', { elementIds: 'shape-1, nope' }),
      beforeDocument,
      beforeHistory,
      'nope',
    );
    expectFailed(
      runWireframeOrder('wireframe.group.create', { elementIds: ' , ' }),
      beforeDocument,
      beforeHistory,
      'no element ids',
    );
    expectFailed(
      runWireframeOrder('wireframe.group.create', { elementIds: 'shape-1,shape-2', foo: '1' }),
      beforeDocument,
      beforeHistory,
      'foo',
    );
  });

  it('ungroups a resolving group id in ONE entry, undoable; unresolved/empty/unknown fail closed', () => {
    seed('shape', 'shape-1');
    seed('shape', 'shape-2');
    const grouped = runWireframeOrder('wireframe.group.create', {
      elementIds: 'shape-1,shape-2',
    });
    expect(grouped.status).toBe('performed');
    const groupId = getSnapshot().document.groups[0]?.id;
    if (groupId === undefined) throw new Error('expected a group');

    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.group.ungroup', { groupIds: groupId });
    expect(outcome.status).toBe('performed');
    expect(getSnapshot().document.groups).toHaveLength(0);
    expect(historyLength()).toBe(beforeHistory + 1);
    expect(outcome.undo?.()).toBe(true);
    expect(getSnapshot().document.groups).toHaveLength(1);
    expect(getSnapshot().document.groups[0]?.id).toBe(groupId);

    const beforeDocument = documentJson();
    const historyBeforeFailures = historyLength();
    expectFailed(
      runWireframeOrder('wireframe.group.ungroup', { groupIds: 'nope' }),
      beforeDocument,
      historyBeforeFailures,
      'no group',
      'nope',
    );
    expectFailed(
      runWireframeOrder('wireframe.group.ungroup', { groupIds: ' , ' }),
      beforeDocument,
      historyBeforeFailures,
      'no group ids',
    );
    expectFailed(
      runWireframeOrder('wireframe.group.ungroup', { groupIds: groupId, foo: '1' }),
      beforeDocument,
      historyBeforeFailures,
      'foo',
    );
  });
});

/* ───────────────────────────── page.setPreset ───────────────────────────── */

describe('wireframeOrderExpanded — wireframe.page.setPreset', () => {
  it('writes the exact preset dimensions in ONE entry, undoable', () => {
    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.page.setPreset', { preset: 'tablet' });
    expect(outcome.status).toBe('performed');
    expect(getSnapshot().document.page).toEqual({
      preset: 'tablet',
      width: PAGE_PRESETS.tablet.width,
      height: PAGE_PRESETS.tablet.height,
    });
    expect(historyLength()).toBe(beforeHistory + 1);
    expect(outcome.undo?.()).toBe(true);
    expect(getSnapshot().document.page).toEqual({
      preset: 'desktop',
      width: PAGE_PRESETS.desktop.width,
      height: PAGE_PRESETS.desktop.height,
    });

    const phone = runWireframeOrder('wireframe.page.setPreset', { preset: 'phone' });
    expect(phone.status).toBe('performed');
    expect(getSnapshot().document.page.width).toBe(390);
    expect(getSnapshot().document.page.height).toBe(844);
  });

  it('the current preset is a true no-op (unchanged, no entry)', () => {
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.page.setPreset', { preset: 'desktop' });
    expectUnchanged(outcome, beforeDocument, beforeHistory);
  });

  it('fails closed on a missing/unknown preset or an unknown arg', () => {
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    expectFailed(runWireframeOrder('wireframe.page.setPreset', {}), beforeDocument, beforeHistory, 'preset');
    expectFailed(
      runWireframeOrder('wireframe.page.setPreset', { preset: 'watch' }),
      beforeDocument,
      beforeHistory,
      'watch',
    );
    expectFailed(
      runWireframeOrder('wireframe.page.setPreset', { preset: 'tablet', foo: '1' }),
      beforeDocument,
      beforeHistory,
      'foo',
    );
  });
});

/* ───────────────────────────── document.compose ───────────────────────────── */

describe('wireframeOrderExpanded — wireframe.document.compose (the >8-element path)', () => {
  it('adds the 12-item e-shop layout in ONE history entry; ONE undo reverts the whole set', () => {
    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.document.compose', { spec: ESHOP_SPEC });
    expect(outcome.status).toBe('performed');
    expect(typeof outcome.undo).toBe('function');
    const elements = getSnapshot().document.elements;
    expect(elements).toHaveLength(12);
    expect(elements.map((element) => element.type)).toEqual([
      'section',
      'text',
      'text',
      'image',
      'text',
      'card',
      'card',
      'input',
      'button',
      'text',
      'section',
      'line',
    ]);
    // ONE mutation = ONE history entry (>8 elements do NOT need 12 steps).
    expect(historyLength()).toBe(beforeHistory + 1);
    // Selection names the added ids.
    expect(getSnapshot().selectedIds).toHaveLength(12);
    expect([...getSnapshot().selectedIds].sort()).toEqual(elements.map((element) => element.id).sort());

    // The mapped content landed on each element.
    expect(elements[0]?.type === 'section' && elements[0].preset).toBe('header');
    const shop = elements[1];
    expect(shop?.type === 'text' && shop.text).toBe('Shop');
    const firstCard = elements[5];
    expect(firstCard?.type === 'card' && firstCard.label).toBe('Product');
    const search = elements[7];
    expect(search?.type === 'input' && search.placeholder).toBe('Search');
    const buy = elements[8];
    expect(buy?.type === 'button' && buy.label).toBe('Buy');
    const footer = elements[10];
    expect(footer?.type === 'section' && footer.preset).toBe('footer');

    // ONE undo call reverts the whole composed set.
    expect(outcome.undo?.()).toBe(true);
    expect(getSnapshot().document.elements).toHaveLength(0);
    expect(getSnapshot().selectedIds).toEqual([]);
    // The history entry is retained (undo moves the cursor, it never drops).
    expect(historyLength()).toBe(beforeHistory + 1);
  });

  it('adds 9 elements (lower bound of the >8 path) in one step and one entry', () => {
    const spec = Array.from({ length: 9 }, (_unused, index) => `text:Item${index}`).join(';');
    expect(spec.length).toBeLessThanOrEqual(186);
    const beforeHistory = historyLength();
    const outcome = runWireframeOrder('wireframe.document.compose', { spec });
    expect(outcome.status).toBe('performed');
    expect(getSnapshot().document.elements).toHaveLength(9);
    expect(historyLength()).toBe(beforeHistory + 1);
    expect(outcome.undo?.()).toBe(true);
    expect(getSnapshot().document.elements).toHaveLength(0);
  });

  it('adds the 24-item maximum in one step and one entry', () => {
    const spec = Array.from({ length: 24 }, () => 'line').join(';');
    const outcome = runWireframeOrder('wireframe.document.compose', { spec });
    expect(outcome.status).toBe('performed');
    expect(getSnapshot().document.elements).toHaveLength(24);
    expect(historyLength()).toBe(1); // one seedless compose = exactly one entry
  });

  it('applies iconId inside a composed icon item (the post-construction application)', () => {
    const outcome = runWireframeOrder('wireframe.document.compose', {
      spec: 'icon:search;shape:ellipse',
    });
    expect(outcome.status).toBe('performed');
    const [icon, shape] = getSnapshot().document.elements;
    expect(icon?.type === 'icon' && icon.iconId).toBe('search');
    expect(shape?.type === 'shape' && shape.shape).toBe('ellipse');
  });

  it('FAIL-CLOSED: an invalid spec adds NOTHING and records NO history entry', () => {
    const beforeDocument = documentJson();
    const beforeHistory = historyLength();
    const cases: Array<{ args: Record<string, string>; fragments: string[] }> = [
      { args: {}, fragments: ['spec'] },
      { args: { spec: '' }, fragments: ['blank'] },
      { args: { spec: '   ' }, fragments: ['blank'] },
      { args: { spec: 'text;;button:Buy' }, fragments: ['item 2', 'empty'] },
      { args: { spec: 'text;' }, fragments: ['item 2', 'empty'] },
      { args: { spec: 'video' }, fragments: ['item 1', 'video'] },
      { args: { spec: 'text:' }, fragments: ['item 1', 'no content'] },
      { args: { spec: 'image:pic' }, fragments: ['item 1', 'image', 'takes no content'] },
      { args: { spec: 'icon:nope' }, fragments: ['item 1', 'nope'] },
      { args: { spec: 'section:hero' }, fragments: ['item 1', 'hero'] },
      { args: { spec: Array.from({ length: 25 }, () => 'line').join(';') }, fragments: ['item 25', '24-item limit'] },
      { args: { spec: `text:${'a'.repeat(182)}` }, fragments: ['187', '186-char limit'] },
      { args: { spec: 'line', extra: '1' }, fragments: ['extra'] },
    ];
    for (const testCase of cases) {
      const outcome = runWireframeOrder('wireframe.document.compose', testCase.args);
      expectFailed(outcome, beforeDocument, beforeHistory, ...testCase.fragments);
    }
    expect(getSnapshot().document.elements).toHaveLength(0);
  });

  it('the 186-char boundary spec is accepted (control beside the 187-char refusal)', () => {
    const boundary = `text:${'a'.repeat(181)}`;
    expect(boundary.length).toBe(186);
    const outcome = runWireframeOrder('wireframe.document.compose', { spec: boundary });
    expect(outcome.status).toBe('performed');
    expect(getSnapshot().document.elements).toHaveLength(1);
  });
});

/* ───────────────────────────── stale-safe undo ───────────────────────────── */

describe('wireframeOrderExpanded — stale-safe undo for every new undoable executor (F-34)', () => {
  /** A later USER edit through the app's own funnel: adds one text element. */
  function userEdit(): string {
    const id = 'user-edit-1';
    const document = getSnapshot().document;
    dispatch('element.add', {
      element: createDefaultElement('text', { page: document.page, id }),
    });
    return id;
  }

  interface UndoCase {
    readonly name: string;
    readonly setup: () => void;
    readonly perform: () => WireframeOrderOutcome;
    readonly assertOrderEffectStands: () => void;
  }

  const cases: UndoCase[] = [
    {
      name: 'element.add',
      setup: () => {
        seed('shape', 'shape-seed');
      },
      perform: () => runWireframeOrder('wireframe.element.add', { type: 'text', content: 'Hero' }),
      assertOrderEffectStands: () => {
        expect(
          getSnapshot().document.elements.some(
            (element) =>
              element.id !== 'user-edit-1' &&
              element.type === 'text' &&
              element.text === 'Hero',
          ),
        ).toBe(true);
      },
    },
    {
      name: 'element.update',
      setup: () => {
        seed('text', 'text-1');
      },
      perform: () => runWireframeOrder('wireframe.element.update', { elementId: 'text-1', content: 'Changed' }),
      assertOrderEffectStands: () => {
        const element = elementById('text-1');
        expect(element?.type === 'text' && element.text).toBe('Changed');
      },
    },
    {
      name: 'element.duplicate',
      setup: () => {
        seed('shape', 'shape-1');
      },
      perform: () => runWireframeOrder('wireframe.element.duplicate', { elementId: 'shape-1' }),
      assertOrderEffectStands: () => {
        expect(getSnapshot().document.elements.filter((element) => element.type === 'shape')).toHaveLength(2);
      },
    },
    {
      name: 'element.toggleLock',
      setup: () => {
        seed('shape', 'shape-1');
      },
      perform: () => runWireframeOrder('wireframe.element.toggleLock', { elementIds: 'shape-1' }),
      assertOrderEffectStands: () => {
        expect(elementById('shape-1')?.locked).toBe(true);
      },
    },
    {
      name: 'element.reorder',
      setup: () => {
        seed('shape', 'shape-1');
        seed('shape', 'shape-2');
      },
      perform: () => runWireframeOrder('wireframe.element.reorder', { elementIds: 'shape-1', direction: 'forward' }),
      assertOrderEffectStands: () => {
        expect(elementIds().slice(0, 2)).toEqual(['shape-2', 'shape-1']);
      },
    },
    {
      name: 'group.create',
      setup: () => {
        seed('shape', 'shape-1');
        seed('shape', 'shape-2');
      },
      perform: () => runWireframeOrder('wireframe.group.create', { elementIds: 'shape-1,shape-2' }),
      assertOrderEffectStands: () => {
        expect(getSnapshot().document.groups).toHaveLength(1);
      },
    },
    {
      name: 'group.ungroup',
      setup: () => {
        seed('shape', 'shape-1');
        seed('shape', 'shape-2');
        runWireframeOrder('wireframe.group.create', { elementIds: 'shape-1,shape-2' });
      },
      perform: () => {
        const groupId = getSnapshot().document.groups[0]?.id ?? '';
        return runWireframeOrder('wireframe.group.ungroup', { groupIds: groupId });
      },
      assertOrderEffectStands: () => {
        expect(getSnapshot().document.groups).toHaveLength(0);
      },
    },
    {
      name: 'page.setPreset',
      setup: () => {
        seed('shape', 'shape-1');
      },
      perform: () => runWireframeOrder('wireframe.page.setPreset', { preset: 'tablet' }),
      assertOrderEffectStands: () => {
        expect(getSnapshot().document.page.preset).toBe('tablet');
      },
    },
    {
      name: 'document.compose',
      setup: () => {
        seed('shape', 'shape-1');
      },
      perform: () => runWireframeOrder('wireframe.document.compose', { spec: 'text:A;text:B;line' }),
      assertOrderEffectStands: () => {
        const texts = getSnapshot().document.elements.filter(
          (element) => element.type === 'text' && element.id !== 'user-edit-1',
        );
        expect(texts.map((element) => (element.type === 'text' ? element.text : ''))).toEqual([
          'A',
          'B',
        ]);
      },
    },
  ];

  for (const testCase of cases) {
    it(`${testCase.name}: a later USER edit makes the order undo return false and the user's edit STANDS`, () => {
      testCase.setup();
      const outcome = testCase.perform();
      expect(outcome.status).toBe('performed');
      expect(typeof outcome.undo).toBe('function');

      const userId = userEdit();
      expect(outcome.undo?.()).toBe(false);
      // The user's own work stands.
      expect(elementById(userId)).toBeDefined();
      // …and so does the order's effect (no blind "one step back").
      testCase.assertOrderEffectStands();
    });
  }

  it('add: pressing the app own Undo first makes the order undo refuse a second claim', () => {
    const outcome = runWireframeOrder('wireframe.element.add', { type: 'text' });
    expect(outcome.status).toBe('performed');
    undoWireframeStore();
    expect(getSnapshot().document.elements).toHaveLength(0);
    expect(outcome.undo?.()).toBe(false);
  });

  it('add: a second press of the order undo does not claim the same undo twice', () => {
    const outcome = runWireframeOrder('wireframe.element.add', { type: 'text' });
    expect(outcome.undo?.()).toBe(true);
    expect(outcome.undo?.()).toBe(false);
  });

  it('compose: a second press of the order undo does not revert twice or claim twice', () => {
    const outcome = runWireframeOrder('wireframe.document.compose', { spec: ESHOP_SPEC });
    expect(outcome.undo?.()).toBe(true);
    expect(getSnapshot().document.elements).toHaveLength(0);
    expect(outcome.undo?.()).toBe(false);
  });
});

/* ───────────────────────────── barrel (Spec #3467 ST-3) ───────────────────────────── */

describe('wireframeOrderExpanded — shared/order/index.ts publishes the new names (ST-3)', () => {
  it('re-exports the ten new action constants and the compose grammar; never the writers', async () => {
    const barrel = (await import('../index')) as Record<string, unknown>;
    const required = [
      'WIREFRAME_DOCUMENT_DESCRIBE_ACTION',
      'WIREFRAME_DOCUMENT_COMPOSE_ACTION',
      'WIREFRAME_ELEMENT_ADD_ACTION',
      'WIREFRAME_ELEMENT_UPDATE_ACTION',
      'WIREFRAME_ELEMENT_DUPLICATE_ACTION',
      'WIREFRAME_ELEMENT_TOGGLE_LOCK_ACTION',
      'WIREFRAME_ELEMENT_REORDER_ACTION',
      'WIREFRAME_GROUP_CREATE_ACTION',
      'WIREFRAME_GROUP_UNGROUP_ACTION',
      'WIREFRAME_PAGE_SET_PRESET_ACTION',
      'WIREFRAME_COMPOSE_MAX_ITEMS',
      'WIREFRAME_COMPOSE_MAX_SPEC_CHARS',
      'parseWireframeComposeItems',
    ];
    for (const name of required) {
      expect(barrel[name], `${name} must be published from the barrel`).toBeDefined();
    }
    // The two writers stay un-exported (shipped rule).
    expect('registerOrderExecutors' in barrel).toBe(false);
    expect('mintOrderGrant' in barrel).toBe(false);
  });
});

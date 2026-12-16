/**
 * Spec #3467 ST-1 — the compose-spec grammar's committed unit pins.
 *
 * The grammar is fail-closed and total: a valid spec yields its items in
 * order, and EVERY invalid input returns `{ ok: false, detail }` naming the
 * 1-based item index and the reason (or the bound that was exceeded). The two
 * bounds are the binding constants: 24 items and 186 chars
 * (`ORDER_RUN_MAX_STEP_TEXT` 192 − the rendered `spec: ` prefix 6).
 */
import { describe, expect, it } from 'vitest';

import {
  WIREFRAME_COMPOSE_ICON_IDS,
  WIREFRAME_COMPOSE_MAX_ITEMS,
  WIREFRAME_COMPOSE_MAX_SPEC_CHARS,
  WIREFRAME_COMPOSE_SECTION_PRESETS,
  WIREFRAME_COMPOSE_SHAPE_KINDS,
  WIREFRAME_COMPOSE_TYPES,
  parseWireframeComposeItems,
  type WireframeComposeItem,
} from '../wireframeComposeSpec';

/** The QA-bound 12-item e-shop spec (137 chars). */
const ESHOP_SPEC =
  'section:header;text:Shop;text:Deals;image;text:Featured;card:Product;card:Product;input:Search;button:Buy;text:Footer;section:footer;line';

/** A spec of exactly `length` chars: `text:` (5) + `length - 5` content chars. */
function specOfLength(length: number): string {
  return `${'text:'}${'a'.repeat(length - 'text:'.length)}`;
}

describe('wireframeComposeSpec — the binding bounds', () => {
  it('pins the constants verbatim: 24 items and 186 chars (= 192 - len("spec: "))', () => {
    expect(WIREFRAME_COMPOSE_MAX_ITEMS).toBe(24);
    expect(WIREFRAME_COMPOSE_MAX_SPEC_CHARS).toBe(186);
    expect(WIREFRAME_COMPOSE_MAX_SPEC_CHARS).toBe(192 - 'spec: '.length);
  });

  it('names the nine element types and the closed content vocabularies', () => {
    expect([...WIREFRAME_COMPOSE_TYPES]).toEqual([
      'text',
      'button',
      'input',
      'image',
      'icon',
      'card',
      'section',
      'shape',
      'line',
    ]);
    expect([...WIREFRAME_COMPOSE_SECTION_PRESETS]).toEqual([
      'header',
      'navbar',
      'sidebar',
      'footer',
    ]);
    expect([...WIREFRAME_COMPOSE_SHAPE_KINDS]).toEqual(['rect', 'ellipse', 'triangle']);
    expect([...WIREFRAME_COMPOSE_ICON_IDS]).toEqual([
      'user',
      'chart',
      'settings',
      'search',
      'home',
      'bell',
      'calendar',
      'folder',
      'mail',
      'star',
      'check',
      'arrowRight',
    ]);
  });
});

describe('wireframeComposeSpec — valid specs parse to their items in order', () => {
  it('parses the 12-item e-shop spec (137 chars)', () => {
    expect(ESHOP_SPEC.length).toBe(137);
    const parsed = parseWireframeComposeItems(ESHOP_SPEC);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.detail);
    expect(parsed.items).toEqual<WireframeComposeItem[]>([
      { type: 'section', content: 'header' },
      { type: 'text', content: 'Shop' },
      { type: 'text', content: 'Deals' },
      { type: 'image', content: null },
      { type: 'text', content: 'Featured' },
      { type: 'card', content: 'Product' },
      { type: 'card', content: 'Product' },
      { type: 'input', content: 'Search' },
      { type: 'button', content: 'Buy' },
      { type: 'text', content: 'Footer' },
      { type: 'section', content: 'footer' },
      { type: 'line', content: null },
    ]);
    expect(parsed.items).toHaveLength(12);
  });

  it('accepts every one of the nine types (omitted content = null)', () => {
    const parsed = parseWireframeComposeItems(WIREFRAME_COMPOSE_TYPES.join(';'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.detail);
    expect(parsed.items.map((item) => item.type)).toEqual([...WIREFRAME_COMPOSE_TYPES]);
    for (const item of parsed.items) expect(item.content).toBeNull();
  });

  it('trims the whole spec, every item, the type token and the content', () => {
    const parsed = parseWireframeComposeItems('  text :  Hero  ;  button: Buy  ');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.detail);
    expect(parsed.items).toEqual([
      { type: 'text', content: 'Hero' },
      { type: 'button', content: 'Buy' },
    ]);
  });

  it('keeps everything after the FIRST colon — "text:a:b" keeps "a:b"', () => {
    const parsed = parseWireframeComposeItems('text:a:b');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.detail);
    expect(parsed.items).toEqual([{ type: 'text', content: 'a:b' }]);
  });

  it('accepts the 24-item maximum and the 186-char boundary', () => {
    const maxItems = Array.from({ length: WIREFRAME_COMPOSE_MAX_ITEMS }, () => 'line').join(';');
    expect(maxItems.length).toBeLessThanOrEqual(WIREFRAME_COMPOSE_MAX_SPEC_CHARS);
    const parsedItems = parseWireframeComposeItems(maxItems);
    expect(parsedItems.ok).toBe(true);
    if (!parsedItems.ok) throw new Error(parsedItems.detail);
    expect(parsedItems.items).toHaveLength(24);

    const boundary = specOfLength(WIREFRAME_COMPOSE_MAX_SPEC_CHARS);
    expect(boundary.length).toBe(186);
    const parsedBoundary = parseWireframeComposeItems(boundary);
    expect(parsedBoundary.ok).toBe(true);
    if (!parsedBoundary.ok) throw new Error(parsedBoundary.detail);
    expect(parsedBoundary.items).toHaveLength(1);
    expect(parsedBoundary.items[0]?.content).toHaveLength(181);
  });
});

describe('wireframeComposeSpec — every invalid spec fails closed, naming the index/reason/limit', () => {
  function expectFailure(spec: string, ...fragments: string[]): string {
    const parsed = parseWireframeComposeItems(spec);
    expect(parsed.ok, `expected "${spec}" to fail`).toBe(false);
    if (parsed.ok) throw new Error(`unexpectedly parsed "${spec}"`);
    expect(parsed.detail.trim().length).toBeGreaterThan(0);
    for (const fragment of fragments) expect(parsed.detail).toContain(fragment);
    return parsed.detail;
  }

  it('refuses a blank spec (empty or whitespace-only)', () => {
    expectFailure('', 'blank');
    expectFailure('   \t ', 'blank');
  });

  it('refuses an empty item — ";;" or a trailing ";" — naming the item index', () => {
    expectFailure('text;;button:Buy', 'item 2', 'empty');
    expectFailure('text;', 'item 2', 'empty');
    expectFailure(';text', 'item 1', 'empty');
  });

  it('refuses an unknown type, naming the item index and the token', () => {
    expectFailure('video', 'item 1', 'video');
    expectFailure('text;video', 'item 2', 'video');
    expectFailure(':Hero', 'item 1', 'no element type');
  });

  it('refuses "type:" with empty content, naming the item index', () => {
    expectFailure('text:', 'item 1', 'no content');
    expectFailure('text;button:   ', 'item 2', 'no content');
  });

  it('refuses content on image and line', () => {
    expectFailure('image:pic', 'item 1', 'image', 'takes no content');
    expectFailure('line;line:rule', 'item 2', 'line', 'takes no content');
  });

  it('refuses an out-of-vocabulary section preset / shape kind / icon id', () => {
    expectFailure('section:hero', 'item 1', 'hero', 'section preset');
    expectFailure('shape:star', 'item 1', 'star', 'shape kind');
    expectFailure('icon:nope', 'item 1', 'nope', 'icon id');
    // The closed vocabularies really are closed.
    expect(
      (WIREFRAME_COMPOSE_SECTION_PRESETS as readonly string[]).includes('hero'),
    ).toBe(false);
  });

  it('refuses more than 24 items, naming the item index and the limit', () => {
    const twentyFive = Array.from({ length: 25 }, () => 'line').join(';');
    expectFailure(twentyFive, 'item 25', '25', '24-item limit');
  });

  it('refuses a spec longer than 186 chars, naming the length and the limit', () => {
    const over = specOfLength(187);
    expect(over.length).toBe(187);
    expectFailure(over, '187', '186-char limit');
  });

  it('accepts every valid content token for section/shape/icon', () => {
    // Each vocabulary is driven in its own spec so the 186-char bound stays a
    // real constraint on what is parsed (all three together exceed it).
    const sections = WIREFRAME_COMPOSE_SECTION_PRESETS.map((value) => `section:${value}`).join(';');
    const shapes = WIREFRAME_COMPOSE_SHAPE_KINDS.map((value) => `shape:${value}`).join(';');
    const icons = WIREFRAME_COMPOSE_ICON_IDS.map((value) => `icon:${value}`).join(';');
    for (const spec of [sections, shapes, icons]) {
      expect(spec.length).toBeLessThanOrEqual(WIREFRAME_COMPOSE_MAX_SPEC_CHARS);
    }
    const parsedSections = parseWireframeComposeItems(sections);
    expect(parsedSections.ok).toBe(true);
    if (!parsedSections.ok) throw new Error(parsedSections.detail);
    expect(parsedSections.items.map((item) => item.content)).toEqual([
      ...WIREFRAME_COMPOSE_SECTION_PRESETS,
    ]);

    const parsedShapes = parseWireframeComposeItems(shapes);
    expect(parsedShapes.ok).toBe(true);
    if (!parsedShapes.ok) throw new Error(parsedShapes.detail);
    expect(parsedShapes.items.map((item) => item.content)).toEqual([
      ...WIREFRAME_COMPOSE_SHAPE_KINDS,
    ]);

    const parsedIcons = parseWireframeComposeItems(icons);
    expect(parsedIcons.ok).toBe(true);
    if (!parsedIcons.ok) throw new Error(parsedIcons.detail);
    expect(parsedIcons.items).toHaveLength(WIREFRAME_COMPOSE_ICON_IDS.length);
    expect(parsedIcons.items.map((item) => item.content)).toEqual([
      ...WIREFRAME_COMPOSE_ICON_IDS,
    ]);
  });
});

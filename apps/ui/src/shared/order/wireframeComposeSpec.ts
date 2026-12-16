/**
 * Spec #3467 ST-1 — the compact compose-spec grammar for
 * `wireframe.document.compose`: ONE fail-closed parser shared by the executor
 * and its unit pins.
 *
 * A compose spec is a semicolon-separated list of `type` or `type:content`
 * items:
 *
 *   spec    := item ( ';' item )*        ; whole spec trimmed; every item trimmed
 *   item    := type [ ':' content ]      ; content = everything after the FIRST ':'
 *   type    := text | button | input | image | icon | card | section | shape | line
 *
 * Content maps to the shipped element defaults: `text` → text content;
 * `button`/`card` → label; `input` → placeholder; `section` → preset (validated
 * `header|navbar|sidebar|footer`); `shape` → shape (validated
 * `rect|ellipse|triangle`); `icon` → iconId (validated against the 12 curated
 * ids); `image`/`line` take NO content. Omitting the content uses the shipped
 * `createDefaultElement` default.
 *
 * ## Bounds (binding, Spec #3467)
 *
 * - `WIREFRAME_COMPOSE_MAX_ITEMS = 24` items.
 * - `WIREFRAME_COMPOSE_MAX_SPEC_CHARS = 186` characters — the shipped
 *   `ORDER_RUN_MAX_STEP_TEXT` (192) minus the rendered `spec: ` prefix (6), so a
 *   compose step's rendered args stay within the per-step budget.
 *
 * ## Fail-closed
 *
 * A parse failure is TOTAL: it returns `{ ok: false, detail }` naming the item
 * index (1-based) and the reason, or the limit that was exceeded. An unknown
 * type, an empty item, an empty content, content on `image`/`line` and an
 * out-of-vocabulary content value are never defaulted — never a silent success.
 *
 * Pure data + one pure parser: no React, no store, no DOM. The only element
 * module import is TYPE-ONLY.
 */

import type {
  WireframeElementType,
  WireframeIconId,
  WireframeSectionPreset,
  WireframeShapeKind,
} from '../../applications/wireframe/model/elements';

/** The maximum number of items one compose spec may name. */
export const WIREFRAME_COMPOSE_MAX_ITEMS = 24;

/** The maximum raw spec length: `ORDER_RUN_MAX_STEP_TEXT` (192) − `'spec: '` (6). */
export const WIREFRAME_COMPOSE_MAX_SPEC_CHARS = 186;

/** One parsed compose item: its element type and optional content token. */
export interface WireframeComposeItem {
  readonly type: WireframeElementType;
  /** `null` = the shipped `createDefaultElement` default. */
  readonly content: string | null;
}

/** The total parse result: the items, or a detail naming the item index/reason. */
export type WireframeComposeParseResult =
  | { readonly ok: true; readonly items: readonly WireframeComposeItem[] }
  | { readonly ok: false; readonly detail: string };

/** The nine element types the grammar names (the closed `type` production). */
export const WIREFRAME_COMPOSE_TYPES: readonly WireframeElementType[] = [
  'text',
  'button',
  'input',
  'image',
  'icon',
  'card',
  'section',
  'shape',
  'line',
];

/** Closed `section` content vocabulary (the shipped `WireframeSectionPreset`). */
export const WIREFRAME_COMPOSE_SECTION_PRESETS: readonly WireframeSectionPreset[] = [
  'header',
  'navbar',
  'sidebar',
  'footer',
];

/** Closed `shape` content vocabulary (the shipped `WireframeShapeKind`). */
export const WIREFRAME_COMPOSE_SHAPE_KINDS: readonly WireframeShapeKind[] = [
  'rect',
  'ellipse',
  'triangle',
];

/** Closed `icon` content vocabulary (the 12 curated `WireframeIconId`s). */
export const WIREFRAME_COMPOSE_ICON_IDS: readonly WireframeIconId[] = [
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
];

function isComposeType(value: string): value is WireframeElementType {
  return (WIREFRAME_COMPOSE_TYPES as readonly string[]).includes(value);
}

function failure(detail: string): WireframeComposeParseResult {
  return { ok: false, detail };
}

/**
 * Parse one compose spec. Names the failing item's 1-based index and the reason
 * (or the bound that was exceeded); a valid spec returns its items in order.
 */
export function parseWireframeComposeItems(spec: string): WireframeComposeParseResult {
  if (typeof spec !== 'string') return failure('the compose spec is blank');
  if (spec.length > WIREFRAME_COMPOSE_MAX_SPEC_CHARS) {
    return failure(
      `the compose spec is ${spec.length} chars, over the ${WIREFRAME_COMPOSE_MAX_SPEC_CHARS}-char limit`,
    );
  }
  const trimmed = spec.trim();
  if (trimmed === '') return failure('the compose spec is blank');

  const rawItems = trimmed.split(';');
  if (rawItems.length > WIREFRAME_COMPOSE_MAX_ITEMS) {
    return failure(
      `item ${WIREFRAME_COMPOSE_MAX_ITEMS + 1}: the compose spec names ${rawItems.length} items, ` +
        `over the ${WIREFRAME_COMPOSE_MAX_ITEMS}-item limit`,
    );
  }

  const items: WireframeComposeItem[] = [];
  for (let index = 0; index < rawItems.length; index += 1) {
    const position = index + 1;
    const item = rawItems[index].trim();
    if (item === '') return failure(`item ${position}: the item is empty`);

    const colon = item.indexOf(':');
    const typeToken = (colon === -1 ? item : item.slice(0, colon)).trim();
    if (typeToken === '') return failure(`item ${position}: the item names no element type`);
    if (!isComposeType(typeToken)) {
      return failure(`item ${position}: unknown element type "${typeToken}"`);
    }

    if (colon === -1) {
      items.push({ type: typeToken, content: null });
      continue;
    }

    const content = item.slice(colon + 1).trim();
    if (content === '') {
      return failure(`item ${position}: "${typeToken}:" has no content`);
    }
    if (typeToken === 'image' || typeToken === 'line') {
      return failure(`item ${position}: element type "${typeToken}" takes no content`);
    }
    if (
      typeToken === 'section' &&
      !(WIREFRAME_COMPOSE_SECTION_PRESETS as readonly string[]).includes(content)
    ) {
      return failure(
        `item ${position}: "${content}" is not a section preset ` +
          `(${WIREFRAME_COMPOSE_SECTION_PRESETS.join('|')})`,
      );
    }
    if (
      typeToken === 'shape' &&
      !(WIREFRAME_COMPOSE_SHAPE_KINDS as readonly string[]).includes(content)
    ) {
      return failure(
        `item ${position}: "${content}" is not a shape kind ` +
          `(${WIREFRAME_COMPOSE_SHAPE_KINDS.join('|')})`,
      );
    }
    if (
      typeToken === 'icon' &&
      !(WIREFRAME_COMPOSE_ICON_IDS as readonly string[]).includes(content)
    ) {
      return failure(
        `item ${position}: "${content}" is not an icon id ` +
          `(${WIREFRAME_COMPOSE_ICON_IDS.join('|')})`,
      );
    }
    items.push({ type: typeToken, content });
  }
  return { ok: true, items };
}

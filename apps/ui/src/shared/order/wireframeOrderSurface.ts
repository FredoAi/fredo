/**
 * Spec #3243 ST-4 — Wireframe's declared order surface: the ONE shipped instance.
 * Spec #3467 ST-2 — extended from the four-action demo to the app's real editing
 * capabilities: 14 classified, executor-paired actions.
 *
 * Every declared action DELEGATES to a mechanism the Wireframe app already
 * ships — no new store action, no second history, no re-implemented inverse:
 *
 *   | order action                       | risk        | undoable | shipped mechanism                                   |
 *   |------------------------------------|-------------|----------|-----------------------------------------------------|
 *   | `wireframe.selection.describe`     | `read`      | false    | `getSnapshot()`                                      |
 *   | `wireframe.document.describe`      | `read`      | false    | `getSnapshot()`                                      |
 *   | `wireframe.document.compose`       | `changing`  | true     | `applyDocumentPatch({ delta: { elementAdds } })`     |
 *   | `wireframe.element.add`            | `changing`  | true     | `dispatch('element.add', …)`                         |
 *   | `wireframe.element.update`         | `changing`  | true     | `dispatch('element.update', …)`                      |
 *   | `wireframe.element.fill`           | `changing`  | true     | `dispatch('elements.update', …)`                     |
 *   | `wireframe.element.duplicate`      | `changing`  | true     | `dispatch('element.duplicate', …)`                   |
 *   | `wireframe.element.delete`         | `destructive` | true   | `dispatch('elements.delete', …)`                     |
 *   | `wireframe.element.toggleLock`     | `changing`  | true     | `dispatch('element.toggleLock', …)`                  |
 *   | `wireframe.element.reorder`        | `changing`  | true     | `dispatch('element.reorder', …)`                     |
 *   | `wireframe.group.create`           | `changing`  | true     | `dispatch('group.create', …)`                        |
 *   | `wireframe.group.ungroup`          | `changing`  | true     | `dispatch('group.ungroup', …)`                       |
 *   | `wireframe.page.setPreset`         | `changing`  | true     | `dispatch('page.update', …)`                         |
 *   | `wireframe.document.new`           | `destructive` | **false** | `resetForNewDocument()`                           |
 *
 * ## The over-eight-element path (Spec #3467 AC3)
 *
 * `ORDER_RUN_MAX_STEPS` stays 8 (unchanged): `wireframe.document.compose` is the
 * sanctioned path for a build that produces more than eight elements — ONE
 * `changing` step over the compact `;`-separated `type[:content]` spec parsed by
 * `wireframeComposeSpec.ts` (≤ 24 items, ≤ 186 chars so the rendered `spec: `
 * arg stays within `ORDER_RUN_MAX_STEP_TEXT` = 192), committing ONE
 * `applyDocumentPatch` (one wireframe-history entry) whose stale-safe undo
 * reverts the whole composed set in one call. The run stays under the same
 * one-gate confirmation as every changing step.
 *
 * ## Non-goals (BINDING, G-522)
 *
 * `WIREFRAME_ACTIONS` gains NO row and NO id — this table is a separate
 * declaration surface, so the app's own 35-action catalog, its toolbar and its
 * keys are untouched. `wireframeDocumentStore.ts` / `wireframeHistory.ts` are
 * NOT edited and `WIREFRAME_HISTORY_LIMIT` (100) is untouched: every executor
 * below calls the SHIPPED function, and every undo closure verifies entry
 * identity on the SHIPPED history rather than re-implementing an inverse.
 *
 * ## Type-scoped validation (fail-closed)
 *
 * The store spreads any patch field onto any element, so every add/update
 * argument is validated against the element's TYPE and the closed vocabularies
 * of `model/elements.ts` / `model/pagePresets.ts` BEFORE any patch is built. An
 * invalid, out-of-vocabulary, type-inapplicable or unresolved argument returns
 * `failed` with a detail naming the cause and dispatches NOTHING (no document
 * change, no history entry, no undo closure).
 *
 * ## Why `document.new` is the irreversible one
 *
 * New is *"deliberately NOT undoable"*: it records NO history entry, so AC-8's
 * *"explicitly warned, before it ran"* branch is the ONLY lawful path for it.
 * Its declared `consequence` is what the confirmation renders pre-run.
 *
 * ## Stale-safe undo (the single worst outcome this slice can produce)
 *
 * Wireframe's own Undo control sits on the SAME history. If the user confirms
 * an order (entry 1) and then makes their own edit (entry 2), a blind
 * "one step back" would revert ENTRY 2 — the user's own work. So every undo
 * closure here captures the history revision + its own entry `seq` at commit
 * time and re-verifies, at undo time, that its own entry is STILL the newest
 * APPLIED one (`canRedo()` false and the last retained entry is ours). Anything
 * else returns `false`, which the registry reports as `nothing`/`failed` — never
 * a silent revert.
 *
 * Pure data + thin delegations: no React, no state of its own.
 */

import {
  applyDocumentPatch,
  getSnapshot,
  getWireframeHistory,
  dispatch,
  resetForNewDocument,
  undo as undoWireframe,
} from '../../applications/wireframe/store/wireframeDocumentStore';
import {
  WIREFRAME_COLOR_TOKENS,
  createDefaultElement,
  isWireframeColorToken,
  type CreateElementOptions,
  type WireframeAlign,
  type WireframeBorderWidth,
  type WireframeButtonAppearance,
  type WireframeColorToken,
  type WireframeElement,
  type WireframeElementPatch,
  type WireframeElementType,
  type WireframeIconId,
  type WireframeRadius,
  type WireframeSectionPreset,
  type WireframeShapeKind,
  type WireframeTextSize,
  type WireframeTextStyle,
} from '../../applications/wireframe/model/elements';
import {
  ELEMENT_MIN_SIZE,
  clampRectToPage,
  roundTo1dp,
  type WireframeRect,
} from '../../applications/wireframe/model/geometry';
import { WIREFRAME_APP_ID, type WireframePage } from '../../applications/wireframe/model/document';
import { registerOrderSurface } from './actionRisk';
import { registerOrderExecutors } from './orderClassification';
import type { FredoOrderAction, FredoOrderSurface } from './orderActions';
import {
  WIREFRAME_COMPOSE_ICON_IDS,
  WIREFRAME_COMPOSE_SECTION_PRESETS,
  WIREFRAME_COMPOSE_SHAPE_KINDS,
  WIREFRAME_COMPOSE_TYPES,
  parseWireframeComposeItems,
  type WireframeComposeItem,
} from './wireframeComposeSpec';

/* ------------------------------------------------------------------------- */
/* The fourteen declarations                                                   */
/* ------------------------------------------------------------------------- */

/**
 * `read` — the app's current selection snapshot. Mutates nothing, so AC-8's
 * pre-warning requirement is vacuous here and `undoable`/`consequence` are
 * `false`/absent by the classifier's own invariant.
 *
 * Its existence is what makes AC-5's allowed lookup-then-act shape expressible
 * at all (a `read` followed by a `changing`/`destructive` step).
 */
export const WIREFRAME_DESCRIBE_ACTION: FredoOrderAction = {
  id: 'wireframe.selection.describe',
  label: 'Describe selection',
  description:
    'Read what is currently selected in the wireframe. Changes nothing.',
  risk: 'read',
  undoable: false,
  args: [],
};

/** `read` — the document summary: page, element count, element ids/types, groups. */
export const WIREFRAME_DOCUMENT_DESCRIBE_ACTION: FredoOrderAction = {
  id: 'wireframe.document.describe',
  label: 'Read document',
  description:
    'Read the wireframe document: page preset and size, element count, every element id and type in document order, and every group id with its members. Changes nothing.',
  risk: 'read',
  undoable: false,
  args: [],
};

/** `changing` + undoable — add a whole composed layout in ONE history entry. */
export const WIREFRAME_DOCUMENT_COMPOSE_ACTION: FredoOrderAction = {
  id: 'wireframe.document.compose',
  label: 'Compose layout',
  description:
    'Add a layout of elements in one step from a compact spec of semicolon-separated type or type:content items, e.g. "section:header;text:Shop;button:Buy". Undoable with the wireframe history.',
  risk: 'changing',
  undoable: true,
  args: [{ name: 'spec', type: 'string', required: true }],
};

/** `changing` + undoable — add one element of any type (type-scoped props). */
export const WIREFRAME_ELEMENT_ADD_ACTION: FredoOrderAction = {
  id: 'wireframe.element.add',
  label: 'Add element',
  description:
    'Add one element of the given type to the wireframe with optional type-appropriate content, style and geometry. Undoable with the wireframe history.',
  risk: 'changing',
  undoable: true,
  args: [
    { name: 'type', type: 'string', required: true },
    { name: 'content', type: 'string', required: false },
    { name: 'label', type: 'string', required: false },
    { name: 'placeholder', type: 'string', required: false },
    { name: 'preset', type: 'string', required: false },
    { name: 'shape', type: 'string', required: false },
    { name: 'iconId', type: 'string', required: false },
    { name: 'fill', type: 'string', required: false },
    { name: 'x', type: 'string', required: false },
    { name: 'y', type: 'string', required: false },
    { name: 'width', type: 'string', required: false },
    { name: 'height', type: 'string', required: false },
    { name: 'textStyle', type: 'string', required: false },
    { name: 'size', type: 'string', required: false },
    { name: 'align', type: 'string', required: false },
    { name: 'appearance', type: 'string', required: false },
    { name: 'border', type: 'string', required: false },
    { name: 'radius', type: 'string', required: false },
    { name: 'visible', type: 'string', required: false },
  ],
};

/** `changing` + undoable — update one element's type-applicable fields. */
export const WIREFRAME_ELEMENT_UPDATE_ACTION: FredoOrderAction = {
  id: 'wireframe.element.update',
  label: 'Update element',
  description:
    "Update one element's content, style, visibility or geometry; only fields valid for the element's type are accepted. Undoable with the wireframe history.",
  risk: 'changing',
  undoable: true,
  args: [
    { name: 'elementId', type: 'string', required: true },
    { name: 'content', type: 'string', required: false },
    { name: 'label', type: 'string', required: false },
    { name: 'placeholder', type: 'string', required: false },
    { name: 'x', type: 'string', required: false },
    { name: 'y', type: 'string', required: false },
    { name: 'width', type: 'string', required: false },
    { name: 'height', type: 'string', required: false },
    { name: 'visible', type: 'string', required: false },
    { name: 'textStyle', type: 'string', required: false },
    { name: 'size', type: 'string', required: false },
    { name: 'align', type: 'string', required: false },
    { name: 'appearance', type: 'string', required: false },
    { name: 'preset', type: 'string', required: false },
    { name: 'shape', type: 'string', required: false },
    { name: 'iconId', type: 'string', required: false },
    { name: 'fill', type: 'string', required: false },
    { name: 'border', type: 'string', required: false },
    { name: 'radius', type: 'string', required: false },
  ],
};

/** `changing` + undoable — set one shape's fill token (ONE history entry). */
export const WIREFRAME_FILL_ACTION: FredoOrderAction = {
  id: 'wireframe.element.fill',
  label: 'Fill element',
  description:
    'Set the fill colour of one shape element. Undoable with the wireframe history.',
  risk: 'changing',
  undoable: true,
  args: [
    { name: 'elementId', type: 'string', required: true },
    { name: 'fill', type: 'string', required: true },
  ],
};

/** `changing` + undoable — duplicate one element beside the original. */
export const WIREFRAME_ELEMENT_DUPLICATE_ACTION: FredoOrderAction = {
  id: 'wireframe.element.duplicate',
  label: 'Duplicate element',
  description:
    'Duplicate one element beside the original and select the copy. Undoable with the wireframe history.',
  risk: 'changing',
  undoable: true,
  args: [{ name: 'elementId', type: 'string', required: true }],
};

/** `destructive` + undoable — delete elements (ONE history entry). */
export const WIREFRAME_DELETE_ACTION: FredoOrderAction = {
  id: 'wireframe.element.delete',
  label: 'Delete element',
  description: 'Delete one element from the wireframe. Undoable with the wireframe history.',
  risk: 'destructive',
  undoable: true,
  args: [{ name: 'elementId', type: 'string', required: true }],
};

/** `changing` + undoable — flip the lock on a set of elements. */
export const WIREFRAME_ELEMENT_TOGGLE_LOCK_ACTION: FredoOrderAction = {
  id: 'wireframe.element.toggleLock',
  label: 'Toggle element lock',
  description:
    'Flip the lock on the named elements (comma-separated ids). Undoable with the wireframe history.',
  risk: 'changing',
  undoable: true,
  args: [{ name: 'elementIds', type: 'string', required: true }],
};

/** `changing` + undoable — move elements one step in stacking order. */
export const WIREFRAME_ELEMENT_REORDER_ACTION: FredoOrderAction = {
  id: 'wireframe.element.reorder',
  label: 'Reorder elements',
  description:
    'Move the named elements (comma-separated ids) one step forward or backward in stacking order. Undoable with the wireframe history.',
  risk: 'changing',
  undoable: true,
  args: [
    { name: 'elementIds', type: 'string', required: true },
    { name: 'direction', type: 'string', required: true },
  ],
};

/** `changing` + undoable — group two or more elements. */
export const WIREFRAME_GROUP_CREATE_ACTION: FredoOrderAction = {
  id: 'wireframe.group.create',
  label: 'Group elements',
  description:
    'Group two or more named elements (comma-separated ids) into one group. Undoable with the wireframe history.',
  risk: 'changing',
  undoable: true,
  args: [{ name: 'elementIds', type: 'string', required: true }],
};

/** `changing` + undoable — ungroup the named groups. */
export const WIREFRAME_GROUP_UNGROUP_ACTION: FredoOrderAction = {
  id: 'wireframe.group.ungroup',
  label: 'Ungroup elements',
  description:
    'Ungroup the named groups (comma-separated ids), keeping their members in place. Undoable with the wireframe history.',
  risk: 'changing',
  undoable: true,
  args: [{ name: 'groupIds', type: 'string', required: true }],
};

/** `changing` + undoable — set the page to a named preset. */
export const WIREFRAME_PAGE_SET_PRESET_ACTION: FredoOrderAction = {
  id: 'wireframe.page.setPreset',
  label: 'Set page preset',
  description:
    'Set the page to a named preset (desktop, tablet or phone) with its exact dimensions. Undoable with the wireframe history.',
  risk: 'changing',
  undoable: true,
  args: [{ name: 'preset', type: 'string', required: true }],
};

/**
 * `destructive` + NOT undoable — start a brand-new document. Records no history
 * entry, so the declared `consequence` MUST be shown before it runs (AC-8).
 */
export const WIREFRAME_NEW_DOCUMENT_ACTION: FredoOrderAction = {
  id: 'wireframe.document.new',
  label: 'Create a new document',
  description:
    'Replace the whole wireframe with an empty new document. This cannot be undone.',
  risk: 'destructive',
  undoable: false,
  consequence:
    'The current unsaved wireframe is discarded and cannot be recovered with undo.',
  args: [{ name: 'preset', type: 'string', required: false }],
};

/** Wireframe's declared action table — exactly fourteen entries, in this order. */
export const WIREFRAME_ORDER_SURFACE: FredoOrderSurface = {
  actions: [
    WIREFRAME_DESCRIBE_ACTION,
    WIREFRAME_DOCUMENT_DESCRIBE_ACTION,
    WIREFRAME_DOCUMENT_COMPOSE_ACTION,
    WIREFRAME_ELEMENT_ADD_ACTION,
    WIREFRAME_ELEMENT_UPDATE_ACTION,
    WIREFRAME_FILL_ACTION,
    WIREFRAME_ELEMENT_DUPLICATE_ACTION,
    WIREFRAME_DELETE_ACTION,
    WIREFRAME_ELEMENT_TOGGLE_LOCK_ACTION,
    WIREFRAME_ELEMENT_REORDER_ACTION,
    WIREFRAME_GROUP_CREATE_ACTION,
    WIREFRAME_GROUP_UNGROUP_ACTION,
    WIREFRAME_PAGE_SET_PRESET_ACTION,
    WIREFRAME_NEW_DOCUMENT_ACTION,
  ],
};

/**
 * Register Wireframe's surface — and its executor census — in ONE call. Kept as
 * an explicit call (never an import side effect) so a consumer decides when the
 * app's actions become addressable. Idempotent: the returned disposer is a no-op
 * after a newer registration, and re-registering replaces the entry.
 *
 * The executor census is registered HERE (Spec #3245 AC4) so the declared
 * <-> executor pairing that coverage proves has the same lifetime as the
 * declarations it pairs with: one mount, one disposer, no second call site.
 */
export function registerWireframeOrderSurface(): () => void {
  const disposeExecutors = registerOrderExecutors(WIREFRAME_APP_ID, WIREFRAME_ORDER_EXECUTORS);
  const disposeSurface = registerOrderSurface(WIREFRAME_APP_ID, WIREFRAME_ORDER_SURFACE);
  return () => {
    disposeSurface();
    disposeExecutors();
  };
}

/* ------------------------------------------------------------------------- */
/* The executors (the shipped mechanism behind each declaration)               */
/* ------------------------------------------------------------------------- */

/**
 * What an executor did. `performed` may carry an `undo` closure (only for an
 * `undoable` declaration); `unchanged` is a true no-op (a value-equal fill, a
 * missing element, a clamped action) and must NEVER be reported as
 * `performed` — a settle that claims work it did not do is the "UI is lying"
 * defect. `failed` is a refused order (invalid/inapplicable/unresolved arg):
 * nothing was dispatched, so it carries NO undo closure.
 */
export interface WireframeOrderOutcome {
  readonly status: 'performed' | 'unchanged' | 'failed';
  /** Present iff the action ran AND is undoable — the ST-6 registry's record body. */
  readonly undo?: () => boolean;
  /** Structured detail for diagnostics (never the user-visible reply). */
  readonly detail?: string;
}

const PERFECT: Readonly<Record<string, never>> = Object.freeze({});

/** A human reading of the current selection, for the `read` action. */
function describeSelection(): string {
  const snapshot = getSnapshot();
  const count = snapshot.selectedIds.length;
  if (count === 0) return 'Nothing is selected.';
  const kinds = snapshot.document.elements
    .filter((element) => snapshot.selectedIds.includes(element.id))
    .map((element) => element.type);
  const label = kinds.length === 1 ? kinds[0] : `${count} elements`;
  return `${label} selected.`;
}

/**
 * A human/structured reading of the whole document, for
 * `wireframe.document.describe`: page preset + dimensions, element count,
 * every element's id and type in document order, and every group's id with its
 * member ids. Mutates nothing.
 */
function describeDocument(): string {
  const { document } = getSnapshot();
  const { page } = document;
  const elements =
    document.elements.length === 0
      ? 'none'
      : document.elements
          .map((element) => `${element.id}:${element.type}`)
          .join(', ');
  const groups =
    document.groups.length === 0
      ? 'none'
      : document.groups
          .map((group) => `${group.id}:[${group.memberIds.join(', ')}]`)
          .join(', ');
  return (
    `page ${page.preset} ${page.width}x${page.height}; ` +
    `${document.elements.length} element(s): ${elements}; ` +
    `${document.groups.length} group(s): ${groups}`
  );
}

/**
 * Capture the history state that makes an undo closure stale-safe, or `null`
 * when the shipped dispatch recorded no entry (a true no-op).
 *
 * The captured facts are the entry's `seq` AND the history revision: `seq` says
 * "this is my entry"; the revision says "nothing else has happened since". Both
 * are re-checked at undo time.
 */
function captureEntry(): { seq: number; revision: number } | null {
  const history = getWireframeHistory();
  const entries = history.entries();
  if (entries.length === 0) return null;
  const newest = entries[entries.length - 1];
  return { seq: newest.seq, revision: history.revision() };
}

/**
 * True iff OUR entry is still the newest APPLIED one on the shipped history.
 *
 * `canRedo()` false ⇒ nothing has been undone since (the cursor is at the end);
 * the last RETAINED entry being ours ⇒ our change is the newest applied one, so
 * "one step back" would revert OUR change and nobody else's. A newer edit by
 * the user moves the last entry off ours; the user pressing the app's own Undo
 * turns `canRedo()` true. Both cases are a refusal, never a revert.
 */
function isStillNewestApplied(entry: { seq: number }): boolean {
  const history = getWireframeHistory();
  if (history.canRedo()) return false;
  const entries = history.entries();
  if (entries.length === 0) return false;
  return entries[entries.length - 1].seq === entry.seq;
}

/**
 * Apply the app's own inverse for OUR entry, or report `false` without touching
 * the document when the entry is gone/superseded.
 */
function undoIfSafe(entry: { seq: number; revision: number }): boolean {
  if (!isStillNewestApplied(entry)) return false;
  // The shipped undo applies `entries[cursor - 1]` — ours, verified above.
  undoWireframe();
  const history = getWireframeHistory();
  // The undo MOVED the cursor: a second press must not claim it again. Proven by
  // `canRedo()` now being true (our entry sits in the redo tail).
  return history.canRedo() && history.revision() !== entry.revision;
}

/**
 * The outcome of a shipped dispatch that reported `applied`: `performed` with
 * the stale-safe undo closure when a history entry was recorded, `unchanged`
 * otherwise. A `failed` step never reaches here (it dispatches nothing).
 */
function settleApplied(
  applied: boolean,
  unchangedDetail: string,
): WireframeOrderOutcome {
  if (!applied) return { status: 'unchanged', detail: unchangedDetail };
  const entry = captureEntry();
  if (entry === null) return { status: 'unchanged', detail: 'no history entry was recorded' };
  return { status: 'performed', undo: () => undoIfSafe(entry) };
}

/* ------------------------------------------------------------------------- */
/* Type-scoped validate-and-patch family (add/update share it)                 */
/* ------------------------------------------------------------------------- */

type GeometryKey = 'x' | 'y' | 'width' | 'height';

const GEOMETRY_KEYS: readonly GeometryKey[] = ['x', 'y', 'width', 'height'];

function isGeometryKey(key: string): key is GeometryKey {
  return key === 'x' || key === 'y' || key === 'width' || key === 'height';
}

type FieldKind = 'string' | 'enum' | 'boolean' | 'coordinate' | 'dimension';

interface FieldRule {
  /** The declared argument name. */
  readonly arg: string;
  /** The `WireframeElementPatch` key the argument writes (never `id`/`type`/`locked`). */
  readonly patchKey: keyof WireframeElementPatch;
  /** `'all'` = every element type; otherwise the exact allowed types. */
  readonly allowedTypes: 'all' | readonly WireframeElementType[];
  readonly kind: FieldKind;
  readonly values?: readonly string[];
}

const TEXT_STYLES: readonly WireframeTextStyle[] = ['body', 'heading'];
const TEXT_SIZES: readonly WireframeTextSize[] = ['s', 'm', 'l', 'xl'];
const ALIGNS: readonly WireframeAlign[] = ['left', 'center', 'right'];
const BUTTON_APPEARANCES: readonly WireframeButtonAppearance[] = ['primary', 'secondary', 'ghost'];
const BORDER_WIDTHS: readonly WireframeBorderWidth[] = ['none', 'thin', 'thick'];
const RADII: readonly WireframeRadius[] = ['none', 's', 'm', 'l'];

/**
 * The closed field table: each declared arg, the patch key it writes, the
 * element type(s) it applies to, and its value rule. `id`, `type` and `locked`
 * are deliberately ABSENT — `id`/`type` are immutable and locking has ONE path
 * (`wireframe.element.toggleLock`).
 */
const FIELD_RULES: readonly FieldRule[] = [
  { arg: 'content', patchKey: 'text', allowedTypes: ['text'], kind: 'string' },
  { arg: 'label', patchKey: 'label', allowedTypes: ['button', 'card'], kind: 'string' },
  { arg: 'placeholder', patchKey: 'placeholder', allowedTypes: ['input'], kind: 'string' },
  {
    arg: 'preset',
    patchKey: 'preset',
    allowedTypes: ['section'],
    kind: 'enum',
    values: WIREFRAME_COMPOSE_SECTION_PRESETS,
  },
  {
    arg: 'shape',
    patchKey: 'shape',
    allowedTypes: ['shape'],
    kind: 'enum',
    values: WIREFRAME_COMPOSE_SHAPE_KINDS,
  },
  {
    arg: 'iconId',
    patchKey: 'iconId',
    allowedTypes: ['icon'],
    kind: 'enum',
    values: WIREFRAME_COMPOSE_ICON_IDS,
  },
  {
    arg: 'fill',
    patchKey: 'fill',
    allowedTypes: ['shape'],
    kind: 'enum',
    values: WIREFRAME_COLOR_TOKENS,
  },
  {
    arg: 'textStyle',
    patchKey: 'textStyle',
    allowedTypes: ['text'],
    kind: 'enum',
    values: TEXT_STYLES,
  },
  { arg: 'size', patchKey: 'size', allowedTypes: ['text'], kind: 'enum', values: TEXT_SIZES },
  { arg: 'align', patchKey: 'align', allowedTypes: ['text'], kind: 'enum', values: ALIGNS },
  {
    arg: 'appearance',
    patchKey: 'appearance',
    allowedTypes: ['button'],
    kind: 'enum',
    values: BUTTON_APPEARANCES,
  },
  {
    arg: 'border',
    patchKey: 'border',
    allowedTypes: ['shape'],
    kind: 'enum',
    values: BORDER_WIDTHS,
  },
  { arg: 'radius', patchKey: 'radius', allowedTypes: ['shape'], kind: 'enum', values: RADII },
  { arg: 'visible', patchKey: 'visible', allowedTypes: 'all', kind: 'boolean' },
  { arg: 'x', patchKey: 'x', allowedTypes: 'all', kind: 'coordinate' },
  { arg: 'y', patchKey: 'y', allowedTypes: 'all', kind: 'coordinate' },
  { arg: 'width', patchKey: 'width', allowedTypes: 'all', kind: 'dimension' },
  { arg: 'height', patchKey: 'height', allowedTypes: 'all', kind: 'dimension' },
];

const FIELD_RULE_BY_ARG: ReadonlyMap<string, FieldRule> = new Map(
  FIELD_RULES.map((rule) => [rule.arg, rule] as const),
);

const ADD_FIELD_ARG_NAMES: readonly string[] = FIELD_RULES.map((rule) => rule.arg);

const UPDATE_FIELD_ARG_NAMES: readonly string[] = [
  'content',
  'label',
  'placeholder',
  'x',
  'y',
  'width',
  'height',
  'visible',
  'textStyle',
  'size',
  'align',
  'appearance',
  'preset',
  'shape',
  'iconId',
  'fill',
  'border',
  'radius',
];

/** A decimal number literal (rejects empty, hex, `NaN`, `Infinity`, exponents). */
const NUMERIC_LITERAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

type FieldValidation =
  | { readonly ok: true; readonly patchKey: keyof WireframeElementPatch; readonly value: string | number | boolean }
  | { readonly ok: false; readonly detail: string };

function validateField(
  rule: FieldRule,
  raw: unknown,
  elementType: WireframeElementType,
): FieldValidation {
  if (rule.allowedTypes !== 'all' && !rule.allowedTypes.includes(elementType)) {
    return {
      ok: false,
      detail: `argument "${rule.arg}" does not apply to a ${elementType} element`,
    };
  }
  if (typeof raw !== 'string') {
    return { ok: false, detail: `argument "${rule.arg}" must be a string value` };
  }
  switch (rule.kind) {
    case 'string':
      return { ok: true, patchKey: rule.patchKey, value: raw };
    case 'enum': {
      const value = raw.trim();
      if (!(rule.values ?? []).includes(value)) {
        return {
          ok: false,
          detail: `argument "${rule.arg}" value "${raw}" is not valid for a ${elementType} element`,
        };
      }
      return { ok: true, patchKey: rule.patchKey, value };
    }
    case 'boolean': {
      const value = raw.trim();
      if (value !== 'true' && value !== 'false') {
        return { ok: false, detail: `argument "${rule.arg}" must be "true" or "false"` };
      }
      return { ok: true, patchKey: rule.patchKey, value: value === 'true' };
    }
    case 'coordinate':
    case 'dimension': {
      const text = raw.trim();
      const parsed = NUMERIC_LITERAL.test(text) ? Number(text) : Number.NaN;
      if (!Number.isFinite(parsed)) {
        return {
          ok: false,
          detail: `argument "${rule.arg}" value "${raw}" is not a finite number`,
        };
      }
      if (rule.kind === 'dimension' && parsed < ELEMENT_MIN_SIZE) {
        return {
          ok: false,
          detail: `argument "${rule.arg}" value ${parsed} is below the minimum element size ${ELEMENT_MIN_SIZE}`,
        };
      }
      return { ok: true, patchKey: rule.patchKey, value: roundTo1dp(parsed) };
    }
  }
}

interface ValidatedFields {
  readonly patch: WireframeElementPatch;
  readonly geometry: Partial<Record<GeometryKey, number>>;
}

type ValidateOutcome =
  | { readonly ok: true; readonly fields: ValidatedFields }
  | { readonly ok: false; readonly detail: string };

/**
 * Validate EVERY supplied field against the element type and closed
 * vocabularies. Fails closed on an undeclared argument, a type-inapplicable
 * argument, an out-of-vocabulary value, a malformed number and a size below
 * `ELEMENT_MIN_SIZE`. Nothing is dispatched when this fails.
 */
function validateTypeScopedArgs(
  args: Readonly<Record<string, string>>,
  excludedKeys: readonly string[],
  allowedArgNames: readonly string[],
  elementType: WireframeElementType,
): ValidateOutcome {
  const patch: Record<string, unknown> = {};
  const geometry: Partial<Record<GeometryKey, number>> = {};
  for (const key of Object.keys(args)) {
    if (excludedKeys.includes(key)) continue;
    if (!allowedArgNames.includes(key)) {
      return { ok: false, detail: `argument "${key}" is not supported by this action` };
    }
    const rule = FIELD_RULE_BY_ARG.get(key);
    if (rule === undefined) {
      return { ok: false, detail: `argument "${key}" is not supported by this action` };
    }
    const validated = validateField(rule, args[key], elementType);
    if (!validated.ok) return validated;
    if (isGeometryKey(key)) {
      geometry[key] = validated.value as number;
    } else {
      patch[rule.patchKey] = validated.value;
    }
  }
  return { ok: true, fields: { patch: patch as WireframeElementPatch, geometry } };
}

/** Resolve the add geometry: defaults overridden by supplied values, clamped + rounded. */
function resolveAddGeometry(
  base: WireframeRect,
  supplied: Partial<Record<GeometryKey, number>>,
  page: WireframePage,
): WireframeRect {
  const candidate: WireframeRect = {
    x: supplied.x ?? base.x,
    y: supplied.y ?? base.y,
    width: supplied.width ?? base.width,
    height: supplied.height ?? base.height,
  };
  const clamped = clampRectToPage(
    {
      x: roundTo1dp(candidate.x),
      y: roundTo1dp(candidate.y),
      width: roundTo1dp(candidate.width),
      height: roundTo1dp(candidate.height),
    },
    page,
  );
  return { x: clamped.x, y: clamped.y, width: clamped.width, height: clamped.height };
}

/**
 * Resolve the update geometry: ONLY the supplied fields (plus any field the
 * page clamp moves) enter the patch — untouched fields stay byte-identical, so
 * an `update` of `content` never rewrites `x`/`y`.
 */
function resolveUpdateGeometry(
  base: WireframeRect,
  supplied: Partial<Record<GeometryKey, number>>,
  page: WireframePage,
): Partial<WireframeRect> {
  const candidate: WireframeRect = {
    x: supplied.x ?? base.x,
    y: supplied.y ?? base.y,
    width: supplied.width ?? base.width,
    height: supplied.height ?? base.height,
  };
  const clamped = clampRectToPage(candidate, page);
  const patch: Partial<WireframeRect> = {};
  for (const key of GEOMETRY_KEYS) {
    if (supplied[key] !== undefined || clamped[key] !== base[key]) {
      patch[key] = roundTo1dp(clamped[key]);
    }
  }
  return patch;
}

/* ------------------------------------------------------------------------- */
/* Argument readers (strings, id lists, unknown-arg refusal)                   */
/* ------------------------------------------------------------------------- */

/** Read a required single string arg (trimmed); `null` when absent/blank. */
function readArgString(args: Readonly<Record<string, string>>, name: string): string | null {
  const raw = args[name];
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return value === '' ? null : value;
}

/** Refuse any argument the action does not declare (fail-closed). */
function unknownArgDetail(
  args: Readonly<Record<string, string>>,
  declared: readonly string[],
): string | null {
  for (const key of Object.keys(args)) {
    if (!declared.includes(key)) {
      return `argument "${key}" is not declared by this action`;
    }
  }
  return null;
}

/** Parse a comma-separated id list: trim each token, drop empty, de-duplicate. */
function parseIdList(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const token of raw.split(',')) {
    const id = token.trim();
    if (id === '' || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

type IdListOutcome =
  | { readonly ok: true; readonly ids: readonly string[] }
  | { readonly ok: false; readonly detail: string };

/** Parse an element-id list; every token must resolve (else `failed`). */
function resolveElementIds(raw: unknown): IdListOutcome {
  const ids = parseIdList(raw);
  if (ids.length === 0) return { ok: false, detail: 'the order named no element ids' };
  const { document } = getSnapshot();
  const missing = ids.find((id) => !document.elements.some((element) => element.id === id));
  if (missing !== undefined) return { ok: false, detail: `no element "${missing}"` };
  return { ok: true, ids };
}

/** Parse a group-id list; every token must resolve (else `failed`). */
function resolveGroupIds(raw: unknown): IdListOutcome {
  const ids = parseIdList(raw);
  if (ids.length === 0) return { ok: false, detail: 'the order named no group ids' };
  const { document } = getSnapshot();
  const missing = ids.find((id) => !document.groups.some((group) => group.id === id));
  if (missing !== undefined) return { ok: false, detail: `no group "${missing}"` };
  return { ok: true, ids };
}

/* ------------------------------------------------------------------------- */
/* The executors                                                               */
/* ------------------------------------------------------------------------- */

function runDescribe(): WireframeOrderOutcome {
  return { status: 'performed', detail: describeSelection() };
}

function runDocumentDescribe(): WireframeOrderOutcome {
  return { status: 'performed', detail: describeDocument() };
}

/** Build one composed element through the shipped defaults + cascade placement. */
function buildComposedElement(
  item: WireframeComposeItem,
  page: WireframePage,
  built: readonly WireframeElement[],
): WireframeElement {
  const options: CreateElementOptions = { page, elements: built };
  if (item.type === 'text' && item.content !== null) options.text = item.content;
  if (item.type === 'section' && item.content !== null) {
    options.preset = item.content as WireframeSectionPreset;
  }
  if (item.type === 'shape' && item.content !== null) {
    options.shape = item.content as WireframeShapeKind;
  }
  const element = createDefaultElement(item.type, options);
  if (item.content === null) return element;
  // The content mappings the default builder has no option for (the same
  // post-construction `iconId` application `wireframeActions.ts` performs).
  if (element.type === 'button' || element.type === 'card') {
    return { ...element, label: item.content };
  }
  if (element.type === 'input') return { ...element, placeholder: item.content };
  if (element.type === 'icon') return { ...element, iconId: item.content as WireframeIconId };
  return element;
}

/**
 * `wireframe.document.compose` — the over-eight-element path. Parses the spec,
 * builds the items in order (growing cascade placement), then commits ONE
 * `applyDocumentPatch` (`elementAdds` + selection) — one history entry whose
 * stale-safe undo reverts the whole composed set in one call.
 */
function runCompose(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const unknown = unknownArgDetail(args, ['spec']);
  if (unknown !== null) return { status: 'failed', detail: unknown };
  const rawSpec = args.spec;
  if (typeof rawSpec !== 'string') {
    return { status: 'failed', detail: 'the order named no compose spec' };
  }
  const parsed = parseWireframeComposeItems(rawSpec);
  if (!parsed.ok) return { status: 'failed', detail: parsed.detail };
  const { document } = getSnapshot();
  const built: WireframeElement[] = [];
  for (const item of parsed.items) {
    built.push(buildComposedElement(item, document.page, built));
  }
  const ids = built.map((element) => element.id);
  const priorRevision = getWireframeHistory().revision();
  applyDocumentPatch({
    delta: { elementAdds: built },
    selection: ids,
    verbId: 'wireframe.document.compose',
    label: 'Compose layout',
  });
  const entry = captureEntry();
  if (entry === null || entry.revision === priorRevision) {
    return { status: 'unchanged', detail: 'no history entry was recorded' };
  }
  return { status: 'performed', undo: () => undoIfSafe(entry) };
}

/** `wireframe.element.add` — build one element then dispatch ONE `element.add`. */
function runAddElement(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const typeRaw = readArgString(args, 'type');
  if (typeRaw === null) {
    return { status: 'failed', detail: 'the order named no element type' };
  }
  if (!(WIREFRAME_COMPOSE_TYPES as readonly string[]).includes(typeRaw)) {
    return {
      status: 'failed',
      detail: `"${typeRaw}" is not an element type (${WIREFRAME_COMPOSE_TYPES.join('|')})`,
    };
  }
  const type = typeRaw as WireframeElementType;
  const validated = validateTypeScopedArgs(args, ['type'], ADD_FIELD_ARG_NAMES, type);
  if (!validated.ok) return { status: 'failed', detail: validated.detail };

  const { document } = getSnapshot();
  const patch = validated.fields.patch;
  const element = createDefaultElement(type, {
    page: document.page,
    elements: document.elements,
    preset: patch.preset,
    shape: patch.shape,
    text: typeof patch.text === 'string' ? patch.text : undefined,
  });
  const rect = resolveAddGeometry(element, validated.fields.geometry, document.page);
  const next = { ...element, ...patch, ...rect } as WireframeElement;
  return settleApplied(
    dispatch('element.add', { element: next }),
    'the element could not be added',
  );
}

/** `wireframe.element.update` — validate type-applicable fields, ONE `element.update`. */
function runUpdateElement(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const elementId = readArgString(args, 'elementId');
  if (elementId === null) {
    return { status: 'failed', detail: 'the order named no elementId' };
  }
  const { document } = getSnapshot();
  const target = document.elements.find((element) => element.id === elementId);
  if (target === undefined) {
    return { status: 'failed', detail: `no element "${elementId}"` };
  }
  if (Object.keys(args).every((key) => key === 'elementId')) {
    return { status: 'failed', detail: 'the order named no field to update' };
  }
  const validated = validateTypeScopedArgs(
    args,
    ['elementId'],
    UPDATE_FIELD_ARG_NAMES,
    target.type,
  );
  if (!validated.ok) return { status: 'failed', detail: validated.detail };
  const geometry = resolveUpdateGeometry(target, validated.fields.geometry, document.page);
  const patch: WireframeElementPatch = { ...validated.fields.patch, ...geometry };
  if (Object.keys(patch).length === 0) {
    return { status: 'failed', detail: 'the order named no field to update' };
  }
  return settleApplied(
    dispatch('element.update', { id: elementId, patch }),
    'the element already had those values',
  );
}

function runFill(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const elementId = (args.elementId ?? '').trim();
  const fill = (args.fill ?? '').trim();
  if (elementId === '' || fill === '') {
    return { status: 'unchanged', detail: 'the order named no element or no fill' };
  }
  if (!isWireframeColorToken(fill)) {
    return { status: 'unchanged', detail: `"${fill}" is not a wireframe fill token` };
  }
  const { document } = getSnapshot();
  const target = document.elements.find((element) => element.id === elementId);
  if (target === undefined) {
    return { status: 'unchanged', detail: `no element "${elementId}"` };
  }
  if (target.type !== 'shape') {
    return { status: 'unchanged', detail: `element "${elementId}" is not a shape` };
  }
  const token: WireframeColorToken = fill;
  // The SHIPPED reducer: ONE history entry, and a value-equal fill is a true
  // no-op (`reduceDocument` returns null), so `false` means nothing changed.
  const applied = dispatch('elements.update', { patches: { [elementId]: { fill: token } } });
  return settleApplied(applied, 'the fill was already in place');
}

/** `wireframe.element.duplicate` — ONE `element.duplicate` for a resolving id. */
function runDuplicateElement(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const unknown = unknownArgDetail(args, ['elementId']);
  if (unknown !== null) return { status: 'failed', detail: unknown };
  const elementId = readArgString(args, 'elementId');
  if (elementId === null) {
    return { status: 'failed', detail: 'the order named no elementId' };
  }
  const { document } = getSnapshot();
  if (!document.elements.some((element) => element.id === elementId)) {
    return { status: 'failed', detail: `no element "${elementId}"` };
  }
  return settleApplied(
    dispatch('element.duplicate', { id: elementId }),
    'the element could not be duplicated',
  );
}

function runDelete(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const elementId = (args.elementId ?? '').trim();
  if (elementId === '') {
    return { status: 'unchanged', detail: 'the order named no element' };
  }
  const { document } = getSnapshot();
  if (!document.elements.some((element) => element.id === elementId)) {
    return { status: 'unchanged', detail: `no element "${elementId}"` };
  }
  const applied = dispatch('elements.delete', { ids: [elementId] });
  return settleApplied(applied, 'the element could not be deleted');
}

/** `wireframe.element.toggleLock` — flip the lock on every resolving id, ONE entry. */
function runToggleLock(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const unknown = unknownArgDetail(args, ['elementIds']);
  if (unknown !== null) return { status: 'failed', detail: unknown };
  const resolved = resolveElementIds(args.elementIds);
  if (!resolved.ok) return { status: 'failed', detail: resolved.detail };
  return settleApplied(
    dispatch('element.toggleLock', { ids: resolved.ids }),
    'the elements could not be toggled',
  );
}

/** `wireframe.element.reorder` — ONE `element.reorder` for the given direction. */
function runReorderElements(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const unknown = unknownArgDetail(args, ['elementIds', 'direction']);
  if (unknown !== null) return { status: 'failed', detail: unknown };
  const resolved = resolveElementIds(args.elementIds);
  if (!resolved.ok) return { status: 'failed', detail: resolved.detail };
  const directionRaw = readArgString(args, 'direction');
  if (directionRaw === null) {
    return { status: 'failed', detail: 'the order named no reorder direction' };
  }
  if (directionRaw !== 'forward' && directionRaw !== 'backward') {
    return {
      status: 'failed',
      detail: `direction "${directionRaw}" must be "forward" or "backward"`,
    };
  }
  return settleApplied(
    dispatch('element.reorder', { ids: resolved.ids, direction: directionRaw }),
    'the elements could not move further in that direction',
  );
}

/** `wireframe.group.create` — ONE `group.create`; the reducer owns the no-op rules. */
function runGroupCreate(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const unknown = unknownArgDetail(args, ['elementIds']);
  if (unknown !== null) return { status: 'failed', detail: unknown };
  const resolved = resolveElementIds(args.elementIds);
  if (!resolved.ok) return { status: 'failed', detail: resolved.detail };
  return settleApplied(
    dispatch('group.create', { ids: resolved.ids }),
    'the elements could not be grouped',
  );
}

/** `wireframe.group.ungroup` — ONE `group.ungroup` for the resolving group ids. */
function runGroupUngroup(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const unknown = unknownArgDetail(args, ['groupIds']);
  if (unknown !== null) return { status: 'failed', detail: unknown };
  const resolved = resolveGroupIds(args.groupIds);
  if (!resolved.ok) return { status: 'failed', detail: resolved.detail };
  return settleApplied(
    dispatch('group.ungroup', { groupIds: resolved.ids }),
    'the groups could not be ungrouped',
  );
}

/** `wireframe.page.setPreset` — ONE `page.update` with a named preset. */
function runSetPagePreset(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const unknown = unknownArgDetail(args, ['preset']);
  if (unknown !== null) return { status: 'failed', detail: unknown };
  const preset = readArgString(args, 'preset');
  if (preset === null) {
    return { status: 'failed', detail: 'the order named no page preset' };
  }
  if (preset !== 'desktop' && preset !== 'tablet' && preset !== 'phone') {
    return {
      status: 'failed',
      detail: `"${preset}" is not a page preset (desktop|tablet|phone)`,
    };
  }
  return settleApplied(
    dispatch('page.update', { page: { preset } }),
    'the page is already at that preset',
  );
}

function runNewDocument(args: Readonly<Record<string, string>>): WireframeOrderOutcome {
  const raw = (args.preset ?? '').trim();
  const preset = raw === 'desktop' || raw === 'tablet' || raw === 'phone' ? raw : 'desktop';
  // Non-undoable by the app's own contract: records NO history entry, so this
  // executor deliberately returns NO undo closure.
  resetForNewDocument(preset);
  return { status: 'performed' };
}

/** The shipped mechanism behind each declared action id. */
export type WireframeOrderExecutor = (
  args: Readonly<Record<string, string>>,
) => WireframeOrderOutcome;

/**
 * The declared action ids, as a TYPE — the key domain of the executor record
 * below (Spec #3245 R-4a).
 *
 * Spelled explicitly because the declarations are annotated `FredoOrderAction`,
 * whose `id` is `string`, so `typeof WIREFRAME_DESCRIBE_ACTION.id` would widen
 * to `string` and enforce nothing. The runtime set-equality pin in
 * `__tests__/wireframeOrderSurface.test.ts` holds this union and the fourteen
 * declarations equal in BOTH directions, and the `Record<WireframeOrderActionId,
 * …>` annotation is what makes a declaration without its executor a COMPILE
 * error rather than a dispatch-time failure.
 */
export type WireframeOrderActionId =
  | 'wireframe.selection.describe'
  | 'wireframe.document.describe'
  | 'wireframe.document.compose'
  | 'wireframe.element.add'
  | 'wireframe.element.update'
  | 'wireframe.element.fill'
  | 'wireframe.element.duplicate'
  | 'wireframe.element.delete'
  | 'wireframe.element.toggleLock'
  | 'wireframe.element.reorder'
  | 'wireframe.group.create'
  | 'wireframe.group.ungroup'
  | 'wireframe.page.setPreset'
  | 'wireframe.document.new';

/**
 * The shipped mechanism behind each declared action id, keyed by the DECLARED-ID
 * UNION so the table is exhaustive: adding a member to `WireframeOrderActionId`
 * (or dropping a key) fails to typecheck, and adding a declaration without its
 * executor is refused in the same change that exposes it.
 *
 * The keys are the literal ids (not `[WIREFRAME_DELETE_ACTION.id]`): a computed
 * key reads as `string` on an annotated declaration, which would collapse the
 * annotation to an index signature and lose the exhaustiveness this record
 * exists to enforce. Drift between these keys and the declarations is caught by
 * the committed set-equality pin, not by intent.
 */
export const WIREFRAME_ORDER_EXECUTORS: Readonly<
  Record<WireframeOrderActionId, WireframeOrderExecutor>
> = Object.freeze({
  'wireframe.selection.describe': runDescribe,
  'wireframe.document.describe': runDocumentDescribe,
  'wireframe.document.compose': runCompose,
  'wireframe.element.add': runAddElement,
  'wireframe.element.update': runUpdateElement,
  'wireframe.element.fill': runFill,
  'wireframe.element.duplicate': runDuplicateElement,
  'wireframe.element.delete': runDelete,
  'wireframe.element.toggleLock': runToggleLock,
  'wireframe.element.reorder': runReorderElements,
  'wireframe.group.create': runGroupCreate,
  'wireframe.group.ungroup': runGroupUngroup,
  'wireframe.page.setPreset': runSetPagePreset,
  'wireframe.document.new': runNewDocument,
});

/** True iff `value` is one of the declared action ids (a narrowing guard). */
function isWireframeOrderActionId(value: string): value is WireframeOrderActionId {
  return Object.prototype.hasOwnProperty.call(WIREFRAME_ORDER_EXECUTORS, value);
}

/**
 * Run one of Wireframe's declared actions. An id this app does not declare is a
 * TYPED failure, never a default (the same fail-closed direction the classifier
 * takes for an unknown action).
 */
export function runWireframeOrder(
  actionId: string,
  args: Readonly<Record<string, string>> = PERFECT,
): WireframeOrderOutcome {
  const executor = isWireframeOrderActionId(actionId)
    ? WIREFRAME_ORDER_EXECUTORS[actionId]
    : undefined;
  if (executor === undefined) {
    return { status: 'failed', detail: `wireframe declares no order action "${actionId}"` };
  }
  try {
    return executor(args);
  } catch (error) {
    // Fail closed: an executor fault is a typed failure, never a thrown turn.
    const detail = error instanceof Error ? error.message : String(error);
    return { status: 'failed', detail };
  }
}

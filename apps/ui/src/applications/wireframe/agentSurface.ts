/**
 * Wireframe agent-surface projection (Spec #3345, Landing B, ST-3).
 *
 * AC2 (liveness) requires the sampled application's agent-readable snapshot to
 * reflect LIVE state — not a build-time constant. Landing A's `wireframe`
 * `agentComponents()` returned the static `[this.agentSurfaceComponent()]`; this
 * module replaces that with a projection of the app's LIVE, MODULE-SCOPED document
 * store (`store/wireframeDocumentStore`).
 *
 * # Why this satisfies R-1a and R-1b
 *
 * - **R-1b (freshly opened → populated on the FIRST read).** The store is
 *   module-scoped: `getSnapshot()` returns a valid snapshot the moment the module is
 *   imported, BEFORE any React commit. The projection is called synchronously from
 *   `agentComponents()` (which `registerAppAgents` invokes on every read), so a
 *   freshly opened `wireframe` is already populated on the first read — no
 *   "wait one render". A post-commit source (`useEffect`/`useRef`) would be empty on
 *   that first read.
 * - **R-1a (a visible change is reflected on the NEXT read).** Every visible edit
 *   (insert/select/…) flows through the SAME store's control plane; the projection
 *   re-reads `getSnapshot()` on every call, so the next read reports the changed
 *   component set (an inserted element) and/or a changed component value (the canvas
 *   summary and the affected element's selected marker).
 *
 * # Constraints honoured
 *
 * - The `AgentComponent`/`AppSnapshot` SHAPE is unchanged: every entry carries the
 *   same field set (`ref`, `component`, `label`, `value`, `actions`).
 * - NO per-app enablement branch: the projection is generic over the store's own
 *   state (it never branches on the application id, so `censusPerAppBranches` stays
 *   empty).
 * - Pure of React: it reads the store synchronously and renders nothing on screen —
 *   liveness is observed through the snapshot VALUE, never a UI badge/overlay.
 */
import type { AgentSurfaceComponent } from '../../shared/app-agent';
import { WIREFRAME_APP_ID } from './model/document';
import { WIREFRAME_ELEMENT_LABELS, type WireframeElement } from './model/elements';
import { getSnapshot, type WireframeEditorSnapshot } from './store/wireframeDocumentStore';

/** The live canvas component ref — stable while the canvas is open. */
const CANVAS_REF = `${WIREFRAME_APP_ID}:canvas`;

/**
 * Project the wireframe's live state into agent-readable components.
 *
 * `appComponent` is the application's own app-level component (from
 * `agentSurfaceComponent()` — identity/label/description unchanged) and stays FIRST;
 * the live canvas + per-element components follow. `snapshot` is injectable so a
 * test can drive the projection from a controlled source; production calls it
 * through `agentComponents()` with the module-scoped store.
 */
export function wireframeAgentComponents(
  appComponent: AgentSurfaceComponent,
  snapshot: WireframeEditorSnapshot = getSnapshot(),
): AgentSurfaceComponent[] {
  const { document, selectedIds } = snapshot;
  const selected = new Set(selectedIds);

  const canvas: AgentSurfaceComponent = {
    ref: CANVAS_REF,
    component: 'canvas',
    label: 'Canvas',
    value: canvasSummary(document.elements.length, selectedIds.length, document.page.preset),
    actions: [],
  };

  const elementComponents: AgentSurfaceComponent[] = document.elements.map((element) => ({
    ref: element.id,
    component: element.type,
    label: elementTitle(element),
    value: elementSummary(element, selected.has(element.id)),
    actions: [],
  }));

  return [appComponent, canvas, ...elementComponents];
}

/** The canvas component's live value — element + selection counts and the page preset. */
function canvasSummary(elementCount: number, selectedCount: number, preset: string): string {
  return `${elementCount} element(s) on a ${preset} page; ${selectedCount} selected`;
}

/**
 * A wireframe element's accessible name. Text/button/card/input carry their own
 * user-visible string; every other type falls back to its canonical label — never
 * empty, so an element is always a NAMED component.
 */
function elementTitle(element: WireframeElement): string {
  switch (element.type) {
    case 'text':
      return element.text.trim() || WIREFRAME_ELEMENT_LABELS.text;
    case 'button':
      return element.label.trim() || WIREFRAME_ELEMENT_LABELS.button;
    case 'card':
      return element.label.trim() || WIREFRAME_ELEMENT_LABELS.card;
    case 'input':
      return element.placeholder.trim() || WIREFRAME_ELEMENT_LABELS.input;
    default:
      return WIREFRAME_ELEMENT_LABELS[element.type];
  }
}

/**
 * An element's live value: its rounded geometry, plus a `(selected)` marker when it
 * is in the current selection — so a selection change alters the value on the NEXT
 * read, not only an insert.
 */
function elementSummary(element: WireframeElement, selected: boolean): string {
  const geometry = `${round(element.width)}x${round(element.height)} at ${round(element.x)},${round(element.y)}`;
  return selected ? `${geometry} (selected)` : geometry;
}

function round(value: number): number {
  return Math.round(value);
}

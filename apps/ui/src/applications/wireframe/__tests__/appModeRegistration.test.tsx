/**
 * Spec #3508 ST-5 — the FIRST production caller of the app-mode seam
 * (`WireframeEditor.tsx` registers `WIREFRAME_APP_MODE_PROMPT` and a live
 * Wireframe context provider on mount and disposes it on unmount) — QA row Q-14.
 *
 * ## Why this suite supplies NOTHING but the mount
 *
 * Like `orderSurfaceRegistration.test.tsx` (the #3243 D1 shape), this suite
 * NEVER calls `registerAppMode` itself: the only thing that can put `wireframe`
 * in the app-mode registry here is the shipped editor's own mount path. Deleting
 * the mount effect (or its disposer) reddens these rows — and the live Q-01
 * `companion.injection` span's `appModePromptBytes` would fall to 0.
 *
 * | property | assertion |
 * |---|---|
 * | prompt export | `WIREFRAME_APP_MODE_PROMPT` is non-blank, bounded, and generic (no `tscircuit` token, no declared action id) |
 * | production mount | rendering `WireframeEditor` registers `wireframe` with prompt === `WIREFRAME_APP_MODE_PROMPT` and a non-null context (`version: 1`, `appId: 'wireframe'`) |
 * | live context | the provider reads LIVE store state (a mutation between two reads changes the serialized context) |
 * | disposer | unmount removes the registration; a stale mount's disposer never clears a newer mount's; StrictMode double mount leaves exactly ONE entry |
 * | untouched neighbours | the grounding and order-surface registrations in the same component still mount and dispose |
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  APP_MODE_PROMPT_MAX_BYTES,
  listAppModeAppIds,
  readAppModeTurnData,
  resetAppModeForTests,
} from '@/shared/app-agent/appMode';
import {
  listCompanionGroundingAppIds,
  readCompanionGrounding,
  resetCompanionGroundingForTests,
} from '@/shared/companion/grounding';
import {
  listOrderSurfaceAppIds,
  readOrderSurface,
  resetOrderSurfacesForTests,
} from '@/shared/order/actionRisk';
import { WIREFRAME_ORDER_SURFACE } from '@/shared/order/wireframeOrderSurface';
import { WIREFRAME_APP_MODE_PROMPT, WireframeEditor } from '../components/WireframeEditor';
import { WIREFRAME_APP_ID } from '../model/document';
import { createDefaultElement } from '../model/elements';
import {
  dispatch,
  getSnapshot,
  markSaved,
  resetWireframeStoreForTests,
  select,
} from '../store/wireframeDocumentStore';
// Side effect: the application must be registered (exactly as the eager
// `allApplications` barrel does in the app), so the description source resolves
// the Wireframe display name.
import '../index';

/**
 * The Konva canvas cannot mount under jsdom (no `canvas` module) and is not the
 * subject here: the shell + its effects are. Stubbed with an inert marker div,
 * the same seam `orderSurfaceRegistration.test.tsx` uses, so the REAL shell runs.
 */
vi.mock('../components/WireframeCanvas', () => ({
  WireframeCanvas: () => <div data-testid="wireframe-canvas-stub" />,
}));

/** Every live app-mode registration of the app under test (never other apps). */
function wireframeAppModeRegistrations(): readonly string[] {
  return listAppModeAppIds().filter((appId) => appId === WIREFRAME_APP_ID);
}

/** Parse the serialized context and read one entry's value by key. */
function contextEntryValue(context: string | null, key: string): string | undefined {
  if (context === null) return undefined;
  const parsed = JSON.parse(context) as { entries: { key: string; value: string }[] };
  return parsed.entries.find((entry) => entry.key === key)?.value;
}

beforeEach(() => {
  resetWireframeStoreForTests();
  // Clearing the registries is the OPPOSITE of supplying the wiring: it removes
  // anything a previous row left, so only the mount path under test can add it.
  resetAppModeForTests();
  resetOrderSurfacesForTests();
  resetCompanionGroundingForTests();
});

afterEach(() => {
  // Unmount FIRST: the shell's cleanup is the disposer under test, so the
  // registries must be observed empty by the product's own path, not by a reset.
  cleanup();
  resetAppModeForTests();
  resetOrderSurfacesForTests();
  resetCompanionGroundingForTests();
  resetWireframeStoreForTests();
});

describe('#3508 ST-5 / Q-14 — Wireframe registers its app-mode prompt and live context on mount', () => {
  it('exports a non-blank, bounded, generic WIREFRAME_APP_MODE_PROMPT (no tscircuit token, no action id)', () => {
    expect(typeof WIREFRAME_APP_MODE_PROMPT).toBe('string');
    expect(WIREFRAME_APP_MODE_PROMPT.trim().length).toBeGreaterThan(0);
    expect(new TextEncoder().encode(WIREFRAME_APP_MODE_PROMPT).length).toBeLessThanOrEqual(
      APP_MODE_PROMPT_MAX_BYTES,
    );
    // Generic Wireframe control content: no third-party/engine token …
    expect(WIREFRAME_APP_MODE_PROMPT).not.toMatch(/tscircuit/i);
    // … and no individual declared action id.
    for (const action of WIREFRAME_ORDER_SURFACE.actions) {
      expect(WIREFRAME_APP_MODE_PROMPT).not.toContain(action.id);
    }
  });

  it('mounting the shipped editor registers wireframe with the exported prompt and a non-null context', async () => {
    // NOTHING in this suite registers app-mode: with no production wiring the
    // registry is empty here, which is exactly the shipped defect this row catches.
    expect(listAppModeAppIds()).not.toContain(WIREFRAME_APP_ID);

    renderWithChakra(<WireframeEditor />);

    await waitFor(() => expect(listAppModeAppIds()).toContain(WIREFRAME_APP_ID));
    expect(wireframeAppModeRegistrations()).toHaveLength(1);

    const data = readAppModeTurnData(WIREFRAME_APP_ID);
    expect(data).not.toBeNull();
    if (data === null) throw new Error('expected app-mode data for wireframe');
    expect(data.appId).toBe(WIREFRAME_APP_ID);
    expect(data.appName).toBe('Wireframe');
    expect(data.prompt).toBe(WIREFRAME_APP_MODE_PROMPT);
    // The rendered prompt carries no tscircuit token either.
    expect(data.prompt).not.toMatch(/tscircuit/i);
    expect(data.contextOmitted).toBe(false);
    expect(data.context).not.toBeNull();

    const parsed = JSON.parse(data.context ?? '') as {
      version: number;
      appId: string;
      entries: { key: string; value: string }[];
    };
    expect(parsed.version).toBe(1);
    expect(parsed.appId).toBe(WIREFRAME_APP_ID);
    // A fresh, empty Wireframe document: zero elements, zero selection.
    expect(contextEntryValue(data.context, 'elements.count')).toBe('0');
    expect(contextEntryValue(data.context, 'selection.count')).toBe('0');
  });

  it('the context provider reads LIVE Wireframe state on every read (fresh, never a render snapshot)', async () => {
    const view = renderWithChakra(<WireframeEditor />);
    await waitFor(() => expect(listAppModeAppIds()).toContain(WIREFRAME_APP_ID));

    const empty = readAppModeTurnData(WIREFRAME_APP_ID);
    expect(contextEntryValue(empty?.context ?? null, 'elements.count')).toBe('0');
    expect(contextEntryValue(empty?.context ?? null, 'selection.count')).toBe('0');
    expect(contextEntryValue(empty?.context ?? null, 'document.dirty')).toBe(
      String(getSnapshot().dirty),
    );

    // Mutate the store with NO re-render of the provider: the next read sees it.
    const snapshot = getSnapshot();
    const element = createDefaultElement('text', {
      page: snapshot.document.page,
      elements: snapshot.document.elements,
      id: 'element-1',
    });
    act(() => {
      dispatch('element.add', { element });
      select('element-1');
    });

    const afterAdd = readAppModeTurnData(WIREFRAME_APP_ID);
    expect(contextEntryValue(afterAdd?.context ?? null, 'elements.count')).toBe('1');
    expect(contextEntryValue(afterAdd?.context ?? null, 'selection.count')).toBe('1');
    expect(contextEntryValue(afterAdd?.context ?? null, 'selection.ids')).toBe('element-1');
    expect(contextEntryValue(afterAdd?.context ?? null, 'document.dirty')).toBe('true');
    // Two reads produced DIFFERENT serialized contexts — never cached.
    expect(afterAdd?.context).not.toBe(empty?.context);

    act(() => {
      markSaved('C:\\docs\\a.wireframe.json');
    });
    expect(contextEntryValue(readAppModeTurnData(WIREFRAME_APP_ID)?.context ?? null, 'document.dirty')).toBe(
      'false',
    );

    view.unmount();
  });

  it('unmounting removes the app-mode registration (the disposer is the cleanup)', async () => {
    const { unmount } = renderWithChakra(<WireframeEditor />);
    await waitFor(() => expect(listAppModeAppIds()).toContain(WIREFRAME_APP_ID));

    unmount();

    expect(listAppModeAppIds()).not.toContain(WIREFRAME_APP_ID);
    expect(readAppModeTurnData(WIREFRAME_APP_ID)).toBeNull();
  });

  it('registers under React.StrictMode with exactly ONE live entry, and unmount removes it', async () => {
    // `main.tsx` renders the whole app inside `<React.StrictMode>`, so every mount
    // effect runs register → dispose → register. An unconditional cleanup would
    // leave ZERO entries here while every non-StrictMode row stayed green.
    const view = renderWithChakra(
      <React.StrictMode>
        <WireframeEditor />
      </React.StrictMode>,
    );

    await waitFor(() => expect(wireframeAppModeRegistrations()).toHaveLength(1));
    expect(readAppModeTurnData(WIREFRAME_APP_ID)?.prompt).toBe(WIREFRAME_APP_MODE_PROMPT);

    view.unmount();
    expect(listAppModeAppIds()).not.toContain(WIREFRAME_APP_ID);
  });

  it('an earlier mount’s disposer never clears the live registration a later mount owns', async () => {
    const earlier = renderWithChakra(<WireframeEditor />);
    await waitFor(() => expect(listAppModeAppIds()).toContain(WIREFRAME_APP_ID));

    const later = renderWithChakra(<WireframeEditor />);
    await waitFor(() => expect(wireframeAppModeRegistrations()).toHaveLength(1));

    earlier.unmount();

    // The stale disposer is inert: the later mount's registration is still live.
    expect(listAppModeAppIds()).toContain(WIREFRAME_APP_ID);
    expect(readAppModeTurnData(WIREFRAME_APP_ID)?.prompt).toBe(WIREFRAME_APP_MODE_PROMPT);

    later.unmount();
    expect(listAppModeAppIds()).not.toContain(WIREFRAME_APP_ID);
  });

  it('the existing grounding and order-surface registrations in the same component are untouched', async () => {
    const { unmount } = renderWithChakra(<WireframeEditor />);
    await waitFor(() => expect(listAppModeAppIds()).toContain(WIREFRAME_APP_ID));

    expect(listCompanionGroundingAppIds()).toContain(WIREFRAME_APP_ID);
    expect(readCompanionGrounding(WIREFRAME_APP_ID)?.appId).toBe(WIREFRAME_APP_ID);
    expect(listOrderSurfaceAppIds()).toContain(WIREFRAME_APP_ID);
    expect(readOrderSurface(WIREFRAME_APP_ID)?.actions).toHaveLength(14);

    unmount();

    expect(listCompanionGroundingAppIds()).not.toContain(WIREFRAME_APP_ID);
    expect(listOrderSurfaceAppIds()).not.toContain(WIREFRAME_APP_ID);
  });
});

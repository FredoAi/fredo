/**
 * Spec #3383 ST-3R-4 — the overlay surface report (`companion_overlay_ready`).
 *
 * The overlay holds no `core:window:*` grant, so it reports FACTS (painted box +
 * presence) and the host decides visibility. These rows pin the ONE production
 * call site in `FredoCompanion`:
 *   (a) the overlay route's `generation` is reported AFTER the teleport listener
 *       resolves — exactly one report, carrying that generation;
 *   (b) an absent/invalid generation fails CLOSED (no report at all);
 *   (c) the `auto-hidden` transition reports `present: false`;
 *   (d) a NON-overlay window never reports.
 *
 * The Tauri branch is forced with a functional `__TAURI_INTERNALS__` stub before
 * the companion modules are evaluated (the same contract
 * `FredoCompanion.crossWindow.test.tsx` carries), because the companion plumbing
 * fires-and-forgets dynamic `@tauri-apps/api` imports whose continuations must
 * resolve harmlessly rather than reject.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { FredoCompanion } from '@/shared/components/companion';
import {
  COMPANION_OVERLAY_READY_COMMAND,
  overlayGenerationFromSearch,
} from '@/applications/companion-overlay/overlaySurfaceReport';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import { adapterBridge } from '@/shared/utils/adapterBridge';

vi.hoisted(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    invoke: async () => undefined,
    transformCallback: (cb: unknown, once = false) => {
      const id = Math.floor(Math.random() * 1_000_000_000);
      const key = `_${id}`;
      (window as unknown as Record<string, unknown>)[key] = (payload: unknown) => {
        if (once) delete (window as unknown as Record<string, unknown>)[key];
        (cb as (p: unknown) => void)(payload);
      };
      return id;
    },
    convertFileSrc: (filePath: string) => filePath,
    metadata: {},
  };
  (window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: () => {},
  };
});

const tauri = vi.hoisted(() => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
  emit: vi.fn(() => Promise.resolve()),
}));

vi.mock('@tauri-apps/api/event', () => ({ listen: tauri.listen, emit: tauri.emit }));

const motionMock = vi.hoisted(() => {
  let react: { createElement: (tag: string, props: unknown, ...children: unknown[]) => unknown } | null = null;
  const cache = new Map<string, (props: Record<string, unknown>) => unknown>();
  const motion = new Proxy(
    {},
    {
      get: (_target, tag: string) => {
        let comp = cache.get(tag);
        if (!comp) {
          comp = (props: Record<string, unknown>) => {
            if (!react) throw new Error('framer-motion mock: React not set yet');
            const { initial: _i, animate: _a, exit: _e, transition: _t, ...rest } = props ?? {};
            const children = (props as { children?: unknown }).children;
            if (children !== undefined) return react.createElement(tag, { ...rest }, children);
            return react.createElement(tag, { ...rest });
          };
          cache.set(tag, comp);
        }
        return comp;
      },
    },
  );
  return {
    setReact(r: typeof react) { react = r; },
    motion,
    AnimatePresence: ({ children }: { children?: unknown }) => children ?? null,
  };
});

vi.mock('framer-motion', () => ({
  AnimatePresence: motionMock.AnimatePresence,
  motion: motionMock.motion,
  useReducedMotion: () => false,
}));

motionMock.setReact(React);

type CompanionApi = ReturnType<typeof useCompanion>;
let api: CompanionApi;

function ApiProbe() {
  api = useCompanion();
  return null;
}

/** The floor box the overlay window is created at (96 × 116 logical px). */
const FLOOR_WIDTH = 96;
const FLOOR_HEIGHT = 116;

/** Point the dev-server identity derivation at a route (the shipped build reads the real label). */
function setRoute(view: string, extra = ''): void {
  window.history.replaceState(null, '', `/?view=${view}${extra}`);
  resetHostingWebviewIdForTests();
}

let invoke: ReturnType<typeof vi.fn>;

function renderCompanion() {
  localStorage.setItem('Fredo_companion_visible', 'true');
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
  return renderWithChakra(
    <CompanionProvider>
      <FredoCompanion />
      <ApiProbe />
    </CompanionProvider>,
  );
}

const overlayReports = () =>
  invoke.mock.calls.filter(([command]) => command === COMPANION_OVERLAY_READY_COMMAND);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  tauri.listen.mockClear();
  tauri.emit.mockClear();
  localStorage.clear();

  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: FLOOR_WIDTH });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: FLOOR_HEIGHT });

  invoke = vi.fn(async () => undefined);
  adapterBridge.setInvoke(invoke as unknown as (command: string, args?: Record<string, unknown>) => Promise<unknown>);
  adapterBridge.setListen(() => Promise.resolve(() => {}));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  resetHostingWebviewIdForTests();
});

describe('overlay surface report (Spec #3383 ST-3R-4)', () => {
  it('(a) the overlay reports exactly once, with the route generation, AFTER the teleport listener resolves', async () => {
    setRoute('overlay', '&generation=3');
    renderCompanion();

    await waitFor(() => expect(overlayReports()).toHaveLength(1));
    // The listener registration resolved BEFORE the report was sent.
    expect(tauri.listen.mock.calls.some(([event]) => event === 'companion-teleport')).toBe(true);
    expect(overlayReports()[0][1]).toEqual({
      generation: 3,
      width: FLOOR_WIDTH,
      height: FLOOR_HEIGHT,
      present: true,
    });
  });

  it('(b) an absent generation fails CLOSED — no report at all', async () => {
    setRoute('overlay');
    renderCompanion();

    // Let the listener registration settle, then prove no report followed.
    await waitFor(() => expect(tauri.listen.mock.calls.some(([event]) => event === 'companion-teleport')).toBe(true));
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    });
    expect(overlayReports()).toHaveLength(0);
  });

  it('(c) the auto-hidden transition reports present:false', async () => {
    setRoute('overlay', '&generation=5');
    renderCompanion();
    await waitFor(() => expect(overlayReports()).toHaveLength(1));
    expect(overlayReports()[0][1]).toMatchObject({ generation: 5, present: true });

    act(() => {
      api.confirmAutoReturn();
    });

    await waitFor(() =>
      expect(
        overlayReports().some(
          ([, args]) => (args as { present?: boolean }).present === false,
        ),
      ).toBe(true),
    );
    const last = overlayReports().at(-1)?.[1] as { generation: number; present: boolean };
    expect(last.generation).toBe(5);
    expect(last.present).toBe(false);
  });

  it('(d) a NON-overlay window never reports', async () => {
    setRoute('terminal');
    renderCompanion();

    await waitFor(() => expect(tauri.listen.mock.calls.some(([event]) => event === 'companion-teleport')).toBe(true));
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    });
    expect(overlayReports()).toHaveLength(0);
  });
});

describe('overlayGenerationFromSearch (pure)', () => {
  it('reads a positive integer generation and fails closed on anything else', () => {
    expect(overlayGenerationFromSearch('?view=overlay&generation=3')).toBe(3);
    expect(overlayGenerationFromSearch('?view=overlay&generation=17')).toBe(17);
    expect(overlayGenerationFromSearch('?view=overlay')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=0')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=-2')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=abc')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=1.5')).toBeNull();
  });
});

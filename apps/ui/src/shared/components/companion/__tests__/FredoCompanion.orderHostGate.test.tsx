/**
 * Spec #3465 ST-4 — the `order` skill listener lives in the ACTIVE companion host
 * window, so an in-flight order reaches the AWAY composer's ticker.
 *
 * Round 1 (F-4 / Q-7): `useOrderSkillDispatch` was mounted only in Home.tsx (the
 * `main` window), while the away composer lives in the hosting `app-*` window.
 * `orderFlight` is module-scoped per webview, so the away window had no listener
 * and no writer — the ticker could never render.
 *
 * What this suite pins:
 *   1. the active-host predicate truth table — exactly ONE webview true at a time
 *      (`main` when Fredo is home; the hosting destination when he is away);
 *   2. RED-THEN-GREEN — the hosting app window receives
 *      `llm-skill-call {skill:'order', …}` + `llm-done` → a flight exists in that
 *      webview and the away composer renders `[data-testid="fredo-order-ticker"]`
 *      with `data-composer-box="400x92"`;
 *   3. GREEN-GREEN — `main` at home still dispatches the grounded order and still
 *      refuses an ungrounded turn (`readPlacement() === null`);
 *   4. GREEN-GREEN — two-window drive: `main` away holds NO listener, the hosting
 *      destination holds exactly ONE, and one selection yields exactly ONE flight
 *      and ONE reply (no double dispatch);
 *   5. the single production mount site is `FredoCompanion.tsx` — `Home.tsx`
 *      mounts no order listener any more.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider } from '@/shared/contexts/CompanionContext';
import { FredoCompanion } from '@/shared/components/companion';
import { isActiveCompanionHost } from '@/shared/components/companion/FredoCompanion';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import type { FredoApplicationClass } from '@/shared/classes';
import {
  placeFredo,
  readPlacement,
  resetPlacementForTests,
} from '@/shared/placement/placementStore';
import {
  readOrderFlight,
  resetOrderFlightForTests,
} from '@/shared/order/orderFlight';
import { resetOrderGrantsForTests } from '@/shared/order/confirmGate';
import { resetOrderSurfacesForTests } from '@/shared/order/actionRisk';
import { resetOrderUndoForTests } from '@/shared/order/orderUndo';
import { resetOrderRunSelectionsForTests } from '@/shared/order/useOrderSkillDispatch';
import {
  registerWireframeOrderSurface,
} from '@/shared/order/wireframeOrderSurface';
import { resetOrderExecutorsForTests } from '@/shared/order/orderClassification';
import { registerAppOpenReplyPusher } from '@/shared/components/companion/skillBridge';
import type { AppOpenReply } from '@/shared/components/companion/appOpenReply';
import { resetWireframeStoreForTests } from '@/applications/wireframe/store/wireframeDocumentStore';
import { ORDER_TICKER_STATE_ATTR, ORDER_TICKER_TESTID } from '@/shared/components/companion/CompanionComposer';
import { COMPANION_COMPOSER_TESTID } from '@/shared/components/companion/CompanionComposer';

// ── Tauri harness (non-StrictMode: the mock `@tauri-apps/api/event` is used) ──
const harness = vi.hoisted(() => {
  const listeners = new Map<string, Set<(ev: { payload: unknown }) => void>>();
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    invoke: async () => undefined,
    transformCallback: (cb: unknown) => {
      const id = Math.floor(Math.random() * 1_000_000_000);
      (window as unknown as Record<string, unknown>)[`_${id}`] = (payload: unknown) => {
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
  return {
    listeners,
    listen: vi.fn((event: string, cb: (ev: { payload: unknown }) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
      return Promise.resolve(() => {
        listeners.get(event)!.delete(cb);
      });
    }),
    emit: vi.fn((..._args: unknown[]) => Promise.resolve()),
  };
});

vi.mock('@tauri-apps/api/event', () => ({ listen: harness.listen, emit: harness.emit }));

// ── framer-motion mock ────────────────────────────────────────────────────────
motionMock.setReact(React);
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
            const { initial: _initial, animate: _animate, exit: _exit, transition: _transition, ...rest } = props ?? {};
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

Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
  configurable: true,
  get: () => 80,
});
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
  configurable: true,
  get: () => 80,
});
Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 });

// ── Harness ───────────────────────────────────────────────────────────────────
type Handler = (payload: never) => void;
/** The active `adapterBridge.listen` handlers per event (unlisten removes). */
const adapterHandlers = new Map<string, Set<Handler>>();

function adapterListenerCount(event: string): number {
  return adapterHandlers.get(event)?.size ?? 0;
}

function emitAdapter(event: string, payload: unknown): void {
  for (const handler of [...(adapterHandlers.get(event) ?? [])]) {
    (handler as (p: unknown) => void)(payload);
  }
}

function emitTeleport(payload: { toWindow: string; x: number; y: number }): void {
  for (const cb of [...(harness.listeners.get('companion-teleport') ?? [])]) {
    cb({ payload });
  }
}

function setIdentity(label: string | undefined): void {
  adapterBridge.setWindowLabel(label === undefined ? undefined : () => label);
  resetHostingWebviewIdForTests();
}

/** An app-window URL: `readWindowAppId()` reads `?view=app&id=<appId>`. */
function setAppSearch(appId: string | null): void {
  window.history.replaceState({}, '', appId === null ? '/' : `/?view=app&id=${appId}`);
}

function WireframeApp(): FredoApplicationClass {
  return {
    id: 'wireframe',
    name: 'Wireframe',
    description: 'Wireframe is a test application.',
    showable: true,
    icon: () => null,
    render: () => null,
  } as unknown as FredoApplicationClass;
}

let pushed: AppOpenReply[] = [];
let unregisterPusher: (() => void) | null = null;
let disposeSurface: (() => void) | null = null;
let consoleError: ReturnType<typeof vi.spyOn>;

const READ_SELECTION = {
  skill: 'order',
  arguments: { action: 'wireframe.selection.describe', arguments: {} },
};

const avatarStates = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('.fredo-companion-avatar'));

function renderHost(): ReturnType<typeof renderWithChakra> {
  localStorage.setItem('Fredo_companion_visible', 'true');
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
  return renderWithChakra(
    <CompanionProvider>
      <FredoCompanion />
    </CompanionProvider>,
  );
}

async function waitForTeleportListener(): Promise<void> {
  await waitFor(() =>
    expect(harness.listen.mock.calls.some(([event]) => event === 'companion-teleport')).toBe(true),
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  harness.listen.mockClear();
  harness.emit.mockClear();
  harness.listeners.clear();
  adapterHandlers.clear();
  localStorage.clear();
  setAppSearch(null);
  resetHostingWebviewIdForTests();
  setIdentity('main');
  resetApplicationRegistryForTests();
  registerApplication(WireframeApp());
  resetPlacementForTests();
  resetOrderFlightForTests();
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderUndoForTests();
  resetOrderRunSelectionsForTests();
  resetOrderExecutorsForTests();
  resetWireframeStoreForTests();
  disposeSurface = registerWireframeOrderSurface();
  pushed = [];
  unregisterPusher = registerAppOpenReplyPusher((reply) => pushed.push(reply));

  adapterBridge.setInvoke(async (command: string) => {
    if (command === 'companion_binding_get') return { binding: null };
    return undefined;
  });
  adapterBridge.setListen(async (event: string, handler: Handler) => {
    if (!adapterHandlers.has(event)) adapterHandlers.set(event, new Set());
    const set = adapterHandlers.get(event)!;
    set.add(handler);
    return () => {
      set.delete(handler);
    };
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  disposeSurface?.();
  disposeSurface = null;
  unregisterPusher?.();
  unregisterPusher = null;
  adapterBridge.setListen(undefined as never);
  adapterBridge.setInvoke(undefined as never);
  adapterBridge.setWindowLabel(undefined);
  setAppSearch(null);
  resetHostingWebviewIdForTests();
  resetApplicationRegistryForTests();
  resetPlacementForTests();
  resetOrderFlightForTests();
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderUndoForTests();
  resetOrderRunSelectionsForTests();
  resetOrderExecutorsForTests();
  resetWireframeStoreForTests();
  localStorage.clear();
});

/* ------------------------------------------------------------------------- */
/* 1. The active-host predicate — exactly one webview true at a time         */
/* ------------------------------------------------------------------------- */

describe('Spec #3465 ST-4 — isActiveCompanionHost (one owner per webview)', () => {
  it('main hosts while Fredo is home; an app window hosts only while Fredo is hosted THERE', () => {
    // main at home → the host.
    expect(
      isActiveCompanionHost({ windowLabel: 'main', isAway: false, isInThisWindow: true, isAutoHidden: false }),
    ).toBe(true);
    // main while Fredo is away elsewhere → NOT a host.
    expect(
      isActiveCompanionHost({ windowLabel: 'main', isAway: true, isInThisWindow: false, isAutoHidden: false }),
    ).toBe(false);
    // main while away but (impossible) still flagged in-window → still NOT a host.
    expect(
      isActiveCompanionHost({ windowLabel: 'main', isAway: true, isInThisWindow: true, isAutoHidden: false }),
    ).toBe(false);

    // The destination app window while hosted → the host.
    expect(
      isActiveCompanionHost({ windowLabel: 'app-wireframe', isAway: true, isInThisWindow: true, isAutoHidden: false }),
    ).toBe(true);
    // An app window at home (not hosting) → NOT a host.
    expect(
      isActiveCompanionHost({ windowLabel: 'app-wireframe', isAway: false, isInThisWindow: false, isAutoHidden: false }),
    ).toBe(false);
    // Another app window while Fredo is hosted elsewhere → NOT a host.
    expect(
      isActiveCompanionHost({ windowLabel: 'app-terminal', isAway: true, isInThisWindow: false, isAutoHidden: false }),
    ).toBe(false);
    // Hosting but auto-hidden → NOT a host.
    expect(
      isActiveCompanionHost({ windowLabel: 'app-wireframe', isAway: true, isInThisWindow: true, isAutoHidden: true }),
    ).toBe(false);
    // Non-main destination labels behave like app windows (terminal hosted here).
    expect(
      isActiveCompanionHost({ windowLabel: 'terminal', isAway: true, isInThisWindow: true, isAutoHidden: false }),
    ).toBe(true);
  });

  it('a two-window configuration (main away + destination hosted) has EXACTLY ONE host', () => {
    const hosts = [
      isActiveCompanionHost({ windowLabel: 'main', isAway: true, isInThisWindow: false, isAutoHidden: false }),
      isActiveCompanionHost({ windowLabel: 'app-wireframe', isAway: true, isInThisWindow: true, isAutoHidden: false }),
    ];
    expect(hosts.filter(Boolean)).toHaveLength(1);
    const home = [
      isActiveCompanionHost({ windowLabel: 'main', isAway: false, isInThisWindow: true, isAutoHidden: false }),
      isActiveCompanionHost({ windowLabel: 'app-wireframe', isAway: false, isInThisWindow: false, isAutoHidden: false }),
    ];
    expect(home.filter(Boolean)).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------------- */
/* 2. RED-THEN-GREEN — the away composer's ticker renders on an in-flight    */
/*    order in the HOSTING app window                                        */
/* ------------------------------------------------------------------------- */

describe('Spec #3465 ST-4 — the hosting app window dispatches orders and its away composer shows the ticker', () => {
  it('receives llm-skill-call {skill:order} + llm-done → a flight exists, ticker renders, box is 400x92', async () => {
    setAppSearch('wireframe');
    setIdentity('app-wireframe');
    const { container } = renderHost();
    await waitForTeleportListener();
    await waitFor(() => expect(adapterListenerCount('companion-binding:lost')).toBe(1));
    // Before the arrival this window is NOT the host: no order listener.
    expect(adapterListenerCount('llm-skill-call')).toBe(0);
    expect(adapterListenerCount('llm-done')).toBe(0);

    vi.useFakeTimers();
    // An allowed cross-window arrival into this application window.
    act(() => {
      emitTeleport({ toWindow: 'app-wireframe', x: 260, y: 150 });
    });
    // Let the teleport-in settle AND the composer settle-open both fire.
    act(() => {
      vi.advanceTimersByTime(850);
    });

    // The away composer is open and the window minted ITS OWN placement.
    expect(container.querySelector(`[data-testid="${COMPANION_COMPOSER_TESTID}"]`)).not.toBeNull();
    expect(readPlacement()?.appId).toBe('wireframe');
    // The order listener is now armed in THIS webview — exactly one.
    expect(adapterListenerCount('llm-skill-call')).toBe(1);
    expect(adapterListenerCount('llm-done')).toBe(1);

    // The mounted overlay entity registers its own reply pusher; re-register the
    // suite's pusher AFTER it so this row can count the dispatcher's replies
    // (the flight/ticker below are the user-visible deliverable).
    unregisterPusher?.();
    unregisterPusher = registerAppOpenReplyPusher((reply) => pushed.push(reply));
    pushed = [];

    // The model turn's selection + terminal event, delivered on the shared channel.
    act(() => {
      emitAdapter('llm-skill-call', READ_SELECTION);
      emitAdapter('llm-done', undefined);
    });

    const flight = readOrderFlight();
    expect(flight).not.toBeNull();
    expect(flight?.appId).toBe('wireframe');
    expect(flight?.state).toBe('done');
    expect(pushed).toHaveLength(1);
    expect(pushed[0].kind).toBe('success');

    // The away composer renders the conditional order ticker row and grows to 92 px.
    await act(async () => {});
    const ticker = container.querySelector<HTMLElement>(`[data-testid="${ORDER_TICKER_TESTID}"]`);
    expect(ticker).not.toBeNull();
    expect(ticker?.getAttribute(ORDER_TICKER_STATE_ATTR)).toBe('done');
    const composer = container.querySelector<HTMLElement>(`[data-testid="${COMPANION_COMPOSER_TESTID}"]`);
    expect(composer?.getAttribute('data-composer-box')).toBe('400x92');
    expect(consoleError).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------------- */
/* 3. GREEN-GREEN — main at home behaves as today                            */
/* ------------------------------------------------------------------------- */

describe('Spec #3465 ST-4 — main at home keeps its grounded dispatch and ungrounded refusal', () => {
  it('dispatches a grounded read order through the one listener', async () => {
    placeFredo('wireframe', 'Wireframe');
    const { container } = renderHost();
    await waitFor(() => expect(adapterListenerCount('llm-skill-call')).toBe(1));
    expect(adapterListenerCount('llm-done')).toBe(1);

    await act(async () => {
      emitAdapter('llm-skill-call', READ_SELECTION);
      emitAdapter('llm-done', undefined);
    });

    const flight = readOrderFlight();
    expect(flight).not.toBeNull();
    expect(flight?.state).toBe('done');
    expect(flight?.appId).toBe('wireframe');
    expect(pushed).toHaveLength(1);
    expect(pushed[0].kind).toBe('success');
    // No away overlay / composer in main at home from the order path.
    expect(container.querySelector(`[data-testid="${COMPANION_COMPOSER_TESTID}"]`)).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('still REFUSES an ungrounded turn (readPlacement() === null)', async () => {
    resetPlacementForTests();
    const { container } = renderHost();
    await waitFor(() => expect(adapterListenerCount('llm-skill-call')).toBe(1));

    await act(async () => {
      emitAdapter('llm-skill-call', {
        skill: 'order',
        arguments: { action: 'wireframe.element.fill', arguments: { elementId: 'x', fill: 'accent' } },
      });
      emitAdapter('llm-done', undefined);
    });

    const flight = readOrderFlight();
    expect(flight).not.toBeNull();
    expect(flight?.state).toBe('refused');
    expect(pushed).toHaveLength(1);
    // The shipped refusal path pushes its one sentence (`settleReply`'s success
    // channel is the unchanged wire shape — the WORDING is the refusal's).
    expect(pushed[0].text).toBe(flight?.text);
    expect(pushed[0].text).not.toBe('');
    expect(container.querySelector(`[data-testid="${COMPANION_COMPOSER_TESTID}"]`)).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------------- */
/* 4. GREEN-GREEN — two-window drive: no double dispatch                     */
/* ------------------------------------------------------------------------- */

describe('Spec #3465 ST-4 — two-window drive: main away holds NO listener, the host holds ONE', () => {
  it('one selection yields exactly ONE flight and ONE reply', async () => {
    // ── Window 1: main, while Fredo is home → the host (one listener).
    const main = renderHost();
    await waitFor(() => expect(adapterListenerCount('llm-skill-call')).toBe(1));
    await waitForTeleportListener();

    // Fredo leaves main for an application window: main is away → its order
    // listener unregisters (no lingering second listener in `main`).
    await act(async () => {
      emitTeleport({ toWindow: 'app-wireframe', x: 420, y: 310 });
    });
    await waitFor(() => expect(adapterListenerCount('llm-skill-call')).toBe(0));
    expect(adapterListenerCount('llm-done')).toBe(0);
    main.unmount();
    harness.listen.mockClear();
    harness.listeners.clear();
    adapterHandlers.clear();

    // ── Window 2: app-wireframe, now hosting Fredo → the ONE host.
    setAppSearch('wireframe');
    setIdentity('app-wireframe');
    const app = renderHost();
    await waitForTeleportListener();
    await waitFor(() => expect(adapterListenerCount('companion-binding:lost')).toBe(1));
    expect(adapterListenerCount('llm-skill-call')).toBe(0);

    vi.useFakeTimers();
    act(() => {
      emitTeleport({ toWindow: 'app-wireframe', x: 260, y: 150 });
    });
    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(adapterListenerCount('llm-skill-call')).toBe(1);
    expect(adapterListenerCount('llm-done')).toBe(1);

    // Re-register the suite's pusher after the overlay entity mounted (see test 2).
    unregisterPusher?.();
    unregisterPusher = registerAppOpenReplyPusher((reply) => pushed.push(reply));
    pushed = [];

    act(() => {
      emitAdapter('llm-skill-call', READ_SELECTION);
      emitAdapter('llm-done', undefined);
    });
    // Exactly ONE flight and ONE reply for ONE selection.
    expect(readOrderFlight()?.state).toBe('done');
    expect(pushed).toHaveLength(1);
    expect(app.container.querySelectorAll(`[data-testid="${ORDER_TICKER_TESTID}"]`)).toHaveLength(1);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------------- */
/* 5. One production mount site — Home.tsx no longer mounts the listener     */
/* ------------------------------------------------------------------------- */

const UI_SOURCES = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function isTestPath(path: string): boolean {
  return (
    /(?:^|\/)__tests__(?:\/|$)/.test(path) || /\.(?:test|spec)\.(?:ts|tsx)$/.test(path)
  );
}

describe('Spec #3465 ST-4 — the single production mount site', () => {
  it('useOrderSkillDispatch( appears only at its declaration and FredoCompanion; never in Home.tsx', () => {
    const token = ['useOrderSkillDispatch', '('].join('');
    const sources = Object.entries(UI_SOURCES).filter(([path]) => !isTestPath(path));
    // Non-vacuity: the shipped source universe is scanned.
    expect(sources.length).toBeGreaterThan(100);

    const callSites = sources
      .filter(([, source]) => source.includes(token))
      .map(([path]) => path)
      .sort();
    expect(callSites).toEqual([
      '/src/shared/components/companion/FredoCompanion.tsx',
      '/src/shared/order/useOrderSkillDispatch.ts',
    ]);

    const home = UI_SOURCES['/src/applications/home/components/Home.tsx'];
    expect(home).toBeDefined();
    expect(home).not.toContain(token);
    // The component's own declaration is not a call site: exactly ONE call.
    const fredo = UI_SOURCES['/src/shared/components/companion/FredoCompanion.tsx'];
    expect(fredo.split(token).length - 1).toBe(1);
  });
});

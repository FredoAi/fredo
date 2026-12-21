/**
 * #2870 ST-2c — Tauri cross-window `companion-teleport` listener coverage.
 *
 * The dev-branch seat test (`FredoCompanion.seatTeleport.test.tsx`) covers the
 * in-window dispatch with `IS_TAURI === false`. This file forces the Tauri branch
 * (`__TAURI_INTERNALS__` present at module load via `vi.hoisted`) and captures
 * the host's single `companion-teleport` listener so the cross-window branches can
 * be driven deterministically in jsdom:
 *   - same-window (`toWindow === readHostingWebviewId()`) → the ACTIVE entity (the
 *     home seat) plays the preserved out→in and Fredo ends up away over the seat;
 *   - leaving (`toWindow !== readHostingWebviewId()`) → the home seat drops
 *     immediately and this window settles hosting (no stuck
 *     `isAway && isInThisWindow`);
 *   - arrival (`toWindow === readHostingWebviewId()`, not yet hosting) → the away
 *     overlay mounts at the destination and plays the in motion.
 *
 * Spec #3293 ST-1 — the membership reads the SHIPPED hosting identity
 * (`window-system/windowIdentity.ts`), not the retired two-value `?view=`
 * derivation. In jsdom the identity resolves to `main` (no Tauri label, no
 * `?view=`), which is the label every row below addresses.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { CompanionEntity, FredoCompanion } from '@/shared/components/companion';
import { ANIM_DURATION, computeTeleportTarget } from '@/shared/components/companion/CompanionEntity';
import { getActiveCompanionEntity } from '@/shared/components/companion/CompanionEntity';
import {
  COMPANION_COMPOSER_INPUT_TESTID,
  COMPANION_COMPOSER_TESTID,
} from '@/shared/components/companion/CompanionComposer';
import { DevAdapter } from '@/app/adapters/DevAdapter';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { AVATAR_HOME_SEAT, AVATAR_SM } from '@/shared/components/fredo-avatar/fredoAvatarSizes';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';

// Force the Tauri branch BEFORE the companion modules are evaluated — with a
// FUNCTIONAL internals stub, the same contract `CompanionContext.test.tsx:55-72`
// carries. The companion plumbing fires-and-forgets its `@tauri-apps/api` dynamic
// imports (`CompanionContext.tsx:360-365` emitPresence, `:418-431` the presence
// listener; `FredoCompanion.tsx:61/:149` and `CompanionEntity.tsx:478` likewise),
// so a continuation can outlive this file's `vi.mock('@tauri-apps/api/event')`
// registry and the file teardown and then resolve to the REAL module. An EMPTY `{}`
// stub turns that escaped call into an unhandled rejection —
// `TypeError: window.__TAURI_INTERNALS__.invoke is not a function`
// (core.js:202 invoke ← event.js:129 emit ← `CompanionContext.tsx:363`, exactly the
// `ui-validate` CI annotation) — which vitest reports for this file and exits 1
// although every test passed. A functional stub makes any escaped real call (emit,
// listen, its unmount unlisten) resolve harmlessly instead of rejecting.
// #3120 (rework) ST-2-R5b — the React.StrictMode replay's SECOND async
// `import('@tauri-apps/api/event')` continuation can escape this file's
// `vi.mock` registry and resolve the REAL module (exactly the class the header
// documents, and the escaped-real path the last test pins). To count EVERY live
// `companion-teleport` subscription no matter which module instance a
// continuation reached, the real path is mirrored too: a real `listen` registers
// through `invoke('plugin:event|listen')` and its unlisten releases it (via
// `__TAURI_EVENT_PLUGIN_INTERNALS__.unregisterListener` + `invoke(...unlisten)`).
// `realBus` tracks those real handlers so the test can both count them and
// simulate an emit across BOTH registries.
const realBus = vi.hoisted(() => {
  const handlers = new Map<string, Set<(ev: { payload: unknown }) => void>>();
  const add = (event: string, handler: (ev: { payload: unknown }) => void) => {
    if (!handlers.has(event)) handlers.set(event, new Set());
    handlers.get(event)!.add(handler);
  };
  const release = (event: string) => {
    handlers.get(event)?.clear();
  };
  return { handlers, add, release };
});

vi.hoisted(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    invoke: async (cmd: string, args?: { event?: string; handler?: number }) => {
      if (args?.event === 'companion-teleport') {
        if (cmd === 'plugin:event|listen' && typeof args.handler === 'number') {
          const wrapper = (window as unknown as Record<string, unknown>)[`_${args.handler}`];
          if (typeof wrapper === 'function') {
            realBus.add('companion-teleport', wrapper as (ev: { payload: unknown }) => void);
          }
        }
      }
      return undefined;
    },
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
  // The real `listen()`'s returned unlisten touches this plugin-internals global on
  // teardown — present it so an escaped real `listen` cannot reject on unmount and
  // so the mirror releases the real handler for this event.
  (window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (event: string) => realBus.release(event),
  };
});

type TeleportPayload = { toWindow: string; x: number; y: number };
type Listener = (ev: { payload: TeleportPayload }) => void;

const tauri = vi.hoisted(() => {
  const listeners = new Map<string, Set<(ev: { payload: unknown }) => void>>();
  return {
    listeners,
    listen: vi.fn((event: string, cb: (ev: { payload: unknown }) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
      return Promise.resolve(() => { listeners.get(event)!.delete(cb); });
    }),
    emit: vi.fn(() => Promise.resolve()),
  };
});

vi.mock('@tauri-apps/api/event', () => ({ listen: tauri.listen, emit: tauri.emit }));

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

// The entity measures the avatar wrapper's box: the fixture mounts the SEAT, so the
// pin is the seat's declared 160×160 (spec #3284). The away overlay keeps its own
// 80×80 (1:1) box from the same table (Spec #3465).
Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
  configurable: true,
  get: () => AVATAR_HOME_SEAT.width,
});
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
  configurable: true,
  get: () => AVATAR_HOME_SEAT.height,
});
Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 });

/** Mirrors LauncherShell's seat predicate: interactive seat while ON and home. */
function SeatSlot() {
  const { state } = useCompanion();
  if (!state.isVisible || state.isAway) return null;
  return <CompanionEntity surface="seat" />;
}

function HostingProbe() {
  const { state } = useCompanion();
  return <div data-testid="hosting-probe" data-hosting={String(state.isHosting)} data-away={String(state.isAway)} />;
}

type CompanionApi = ReturnType<typeof useCompanion>;
let api: CompanionApi;

/** Captures the live context API so a test can drive lifecycle transitions directly. */
function ApiProbe() {
  api = useCompanion();
  return null;
}

const avatar = (c: HTMLElement): HTMLElement => {
  const el = c.querySelector<HTMLElement>('.fredo-companion-avatar');
  expect(el).not.toBeNull();
  return el as HTMLElement;
};

/** Waits until the host has registered its `companion-teleport` listener. */
/**
 * Waits until the host's `companion-teleport` listener is registered in EITHER
 * registry (the StrictMode replay's second dynamic `import('@tauri-apps/api/event')`
 * continuation can resolve the REAL module — the harness documents this escape,
 * so the StrictMode row reads both registries and delivers through both).
 */
async function waitForAnyTeleportListener(): Promise<Listener> {
  let found: Listener | undefined;
  await waitFor(() => {
    const all = [
      ...((tauri.listeners.get('companion-teleport') ?? []) as Set<Listener>),
      ...((realBus.handlers.get('companion-teleport') ?? []) as Set<Listener>),
    ];
    expect(all.length).toBeGreaterThan(0);
    found = all[0];
  });
  return found as Listener;
}

async function teleportListener(): Promise<Listener> {
  await waitFor(() => expect(tauri.listen.mock.calls.some(([e]) => e === 'companion-teleport')).toBe(true));
  const set = tauri.listeners.get('companion-teleport');
  expect(set && set.size).toBeGreaterThan(0);
  return [...(set as Set<Listener>)][0];
}

async function renderCompanion() {
  localStorage.setItem('Fredo_companion_visible', 'true');
  // #3287 — suppress the first-run welcome (a returning user); these rows assert
  // cross-window teleport presence, not the welcome moment.
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
  const view = renderWithChakra(
    <CompanionProvider>
      <SeatSlot />
      <HostingProbe />
      <FredoCompanion />
      <ApiProbe />
    </CompanionProvider>,
  );
  await waitFor(() => expect(view.container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1));
  return view;
}

/**
 * Render in the shipped OVERLAY route's shape: there is no launcher / seat slot
 * in the `companion-overlay` window (main.tsx mounts only `<FredoCompanion />`
 * around the router), so the only surface that can mount here is the away
 * overlay mounted by the listener's own-window arrival.
 */
async function renderOverlayWindow() {
  localStorage.setItem('Fredo_companion_visible', 'true');
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
  return renderWithChakra(
    <CompanionProvider>
      <HostingProbe />
      <FredoCompanion />
      <ApiProbe />
    </CompanionProvider>,
  );
}

/** Point the window identity at a label (the shipped build reads the Tauri label). */
function setIdentity(label: string | undefined): void {
  adapterBridge.setWindowLabel(label === undefined ? undefined : () => label);
  resetHostingWebviewIdForTests();
}

/** Deliver a `companion-teleport` payload through BOTH listener registries. */
function emitTeleport(payload: TeleportPayload): void {
  const mockSet = tauri.listeners.get('companion-teleport');
  for (const cb of [...((mockSet ?? []) as Set<Listener>)]) cb({ payload });
  const realSet = realBus.handlers.get('companion-teleport');
  for (const cb of [...(realSet ?? [])]) cb({ payload });
}

/**
 * #3120 (rework) ST-2-R5b — the window-level `companion-teleport` subscription must
 * survive React.StrictMode's mount replay with EXACTLY ONE live listener. The async
 * `import('@tauri-apps/api/event')` continuation resolves AFTER the synchronous
 * StrictMode cleanup, so without a `cancelled` gate BOTH runs register (two
 * subscriptions → two `teleportTo` calls per emit). The count spans BOTH registries
 * (the mock AND an escaped real import) so it cannot be fooled by the harness's
 * documented mock-registry escape. The same body runs without StrictMode as the
 * non-vacuity control (proves the assertion is not over-strict).
 */
function liveTeleportSubscriptions(): number {
  const mockSet = tauri.listeners.get('companion-teleport');
  const realSet = realBus.handlers.get('companion-teleport');
  return (mockSet?.size ?? 0) + (realSet?.size ?? 0);
}

async function assertSingleTeleportListener(wrapStrictMode: boolean) {
  // Spec #3465 ST-3 — the one-emit check runs on an ALLOWED application-window
  // identity (`main` is not a teleport destination): the arrival leg mounts the
  // overlay, then a same-window event reaches `teleportTo` once per live listener.
  setIdentity('app-wireframe');
  localStorage.setItem('Fredo_companion_visible', 'true');
  // #3287 — suppress the first-run welcome (a returning user); these rows assert
  // cross-window teleport presence, not the welcome moment.
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
  // #3470 round 2 ST-5 — wait DETERMINISTICALLY for the async
  // `import('@tauri-apps/api/event')` + `listen(...)` continuations instead of a
  // fixed 50 ms drain: under full-suite parallel load the module resolution can
  // exceed 50 ms and the old fixed drain observed a still-pending 0 (Q-39).
  const settle = () =>
    act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    });
  const tree = (
    <CompanionProvider>
      <SeatSlot />
      <HostingProbe />
      <FredoCompanion />
      <ApiProbe />
    </CompanionProvider>
  );
  const view = renderWithChakra(
    wrapStrictMode ? <React.StrictMode>{tree}</React.StrictMode> : tree,
  );
  await waitFor(() => expect(view.container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1));
  await waitFor(() => expect(liveTeleportSubscriptions()).toBe(1), { timeout: 5000 });
  // Bounded settle AFTER the listener is observed: a duplicate StrictMode
  // registration would land in this window, so the re-assert proves exactly one.
  await settle();
  expect(liveTeleportSubscriptions()).toBe(1);

  // An allowed-window arrival mounts the overlay (the active entity).
  act(() => {
    emitTeleport({ toWindow: 'app-wireframe', x: 460, y: 350 });
  });
  await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));
  const entity = getActiveCompanionEntity();
  expect(entity).not.toBeNull();
  const teleportToSpy = vi.spyOn(entity!, 'teleportTo').mockImplementation(() => {});
  act(() => {
    emitTeleport({ toWindow: 'app-wireframe', x: 460, y: 350 });
  });
  expect(teleportToSpy).toHaveBeenCalledTimes(1);

  view.unmount();
  await waitFor(() => expect(liveTeleportSubscriptions()).toBe(0), { timeout: 5000 });
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.restoreAllMocks();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  tauri.listen.mockClear();
  tauri.emit.mockClear();
  tauri.listeners.clear();
  realBus.handlers.clear();
  localStorage.clear();

  const devAdapter = new DevAdapter();
  adapterBridge.setInvoke(devAdapter.invoke.bind(devAdapter));
  adapterBridge.setLlmChat(devAdapter.llmChat.bind(devAdapter));
  adapterBridge.setLlmChatWithImage(devAdapter.llmChatWithImage.bind(devAdapter));
  // #2918 ST-5 — the structured-status transport is now the entity's ONE route.
  adapterBridge.setLlmChatWithStatus(devAdapter.llmChatWithStatus.bind(devAdapter));
  adapterBridge.setListen(() => Promise.resolve(() => {}));
  setIdentity(undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  setIdentity(undefined);
  localStorage.clear();
});

describe('FredoCompanion cross-window companion-teleport listener (#2870 ST-2c, #3465 ST-3 apps-only)', () => {
  it('Tauri Ctrl+right-click at the home seat is INERT — home is not a teleport destination (no emit, no binding record, no motion)', async () => {
    const { container } = await renderCompanion();
    await teleportListener();
    const invokeSpy = vi.spyOn(adapterBridge, 'invoke');

    await act(async () => {
      window.dispatchEvent(
        new MouseEvent('mousedown', { button: 2, ctrlKey: true, clientX: 500, clientY: 400 }),
      );
    });
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    });

    expect(tauri.emit).not.toHaveBeenCalled();
    expect(invokeSpy.mock.calls.some(([command]) => command === 'companion_binding_teleport')).toBe(false);
    // Fredo stays home: the seat is still the one avatar, idle and in-flow.
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1);
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(avatar(container).style.position).toBe('relative');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('a `toWindow: "main"` event is INERT — no teleport, no away, no hosting change (Fredo stays home)', async () => {
    const { container, getByTestId } = await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    act(() => {
      cb({ payload: { toWindow: 'main', x: 420, y: 320 } });
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(avatar(container).style.position).toBe('relative');

    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1);
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(getByTestId('hosting-probe').getAttribute('data-away')).toBe('false');
    expect(getByTestId('hosting-probe').getAttribute('data-hosting')).toBe('false');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('an allowed event addressed to another window makes the home seat leave (markAway, hosting settles)', async () => {
    const { container, getByTestId } = await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    act(() => {
      cb({ payload: { toWindow: 'terminal', x: 460, y: 350 } });
    });
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(0);
    expect(getByTestId('hosting-probe').getAttribute('data-away')).toBe('true');
    // The seat leave must settle hosting synchronously (no stuck isAway && hosting).
    expect(getByTestId('hosting-probe').getAttribute('data-hosting')).toBe('false');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('in an ALLOWED application window: arrival mounts the overlay and plays in; same-window and leave legs use the label', async () => {
    setIdentity('app-wireframe');
    const { container, getByTestId, queryAllByTestId } = await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    // A `main` destination is ignored even here (Fredo stays put).
    act(() => {
      cb({ payload: { toWindow: 'main', x: 10, y: 10 } });
    });
    expect(avatar(container).style.position).toBe('relative');

    // Arrival leg: the payload names THIS (allowed) application window.
    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: 260, y: 150 } });
    });
    const overlay = avatar(container);
    expect(overlay.style.position).toBe('fixed');
    expect(overlay.style.left).toBe('260px');
    expect(overlay.style.top).toBe('150px');
    // The in motion plays (child handle registered before the host's arrive effect).
    expect(overlay.getAttribute('data-state')).toBe('teleport-in');

    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(getByTestId('hosting-probe').getAttribute('data-hosting')).toBe('true');
    // #3120 (rework) ST-2-R4 (R-3.1) — the DESTINATION overlay owns the settle-open:
    // one composer, on the overlay surface, with its input focused.
    expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(1);
    expect(getByTestId(COMPANION_COMPOSER_TESTID).getAttribute('data-composer-surface')).toBe('overlay');
    expect(document.activeElement).toBe(getByTestId(COMPANION_COMPOSER_INPUT_TESTID));

    // Same-window leg: toWindow === this allowed window while hosting → out → in.
    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: 420, y: 320 } });
    });
    expect(avatar(container).getAttribute('data-state')).toBe('teleport-out');
    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(avatar(container).getAttribute('data-state')).toBe('teleport-in');
    expect(avatar(container).style.left).toBe('420px');
    expect(avatar(container).style.top).toBe('320px');
    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');

    // Leave leg: an allowed destination that is NOT this window makes the overlay
    // leave — the host stops rendering it here (no ghost overlay in the leaving
    // window). The home-seat leave path's synchronous hosting settle is pinned in
    // the seat test above; here the overlay's own `leaveWindow` timer is the
    // settle owner and the entity unmounts with the surface.
    act(() => {
      cb({ payload: { toWindow: 'terminal', x: 40, y: 40 } });
    });
    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(0);
    expect(getByTestId('hosting-probe').getAttribute('data-away')).toBe('true');
    expect(consoleError).not.toHaveBeenCalled();
  });

  // #3120 (rework) ST-2-R5b — StrictMode-safe window listener: exactly ONE
  // `companion-teleport` listener while mounted, NONE after unmount, and a single
  // emit calls `teleportTo` once (never twice from a leaked duplicate listener).
  it('registers exactly ONE companion-teleport listener under React.StrictMode (no duplicate on replay)', async () => {
    await assertSingleTeleportListener(true);
  });

  it('registers exactly ONE companion-teleport listener without StrictMode (control)', async () => {
    await assertSingleTeleportListener(false);
  });

  // Spec #3465 ST-3-R1 — the arrival settle must survive React.StrictMode's
  // mount replay. The dev root (main.tsx:69) runs under StrictMode; a newly
  // mounted overlay's effects are cleaned up and re-run, so a settle timer armed
  // imperatively by the arrival callback was CANCELLED by the simulated unmount
  // and never re-armed. Discriminating row (RED on 30bbf7d2): render under
  // `<React.StrictMode>` FIRST, drive an allowed arrival, and assert the state
  // chain `teleport-in → idle` at `ANIM_DURATION['teleport-in'] + 50`.
  // The non-StrictMode arrival row above is the green-green control (the
  // ordinary path must not shift).
  it('StrictMode: an allowed arrival settles teleport-in → idle at ANIM_DURATION[teleport-in] + 50', async () => {
    setIdentity('app-wireframe');
    localStorage.setItem('Fredo_companion_visible', 'true');
    localStorage.setItem('Fredo_companion_welcome_seen', 'true');
    const view = renderWithChakra(
      <React.StrictMode>
        <CompanionProvider>
          <SeatSlot />
          <HostingProbe />
          <FredoCompanion />
          <ApiProbe />
        </CompanionProvider>
      </React.StrictMode>,
    );
    await waitFor(() =>
      expect(view.container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1),
    );
    // Drain the async `import(...)` + `listen(...)` continuations under the
    // StrictMode mount replay (the same real-macrotask drain `assertSingleTeleportListener`
    // uses) before reading the listener registry.
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    });
    const cb = await waitForAnyTeleportListener();

    vi.useFakeTimers();
    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: 260, y: 150 } });
    });
    const overlay = avatar(view.container);
    expect(overlay.style.position).toBe('fixed');
    expect(overlay.getAttribute('data-state')).toBe('teleport-in');

    act(() => {
      vi.advanceTimersByTime(ANIM_DURATION['teleport-in'] + 50);
    });
    expect(avatar(view.container).getAttribute('data-state')).toBe('idle');
    expect(consoleError).not.toHaveBeenCalled();
  });

  // Spec #3465 ST-3-R5 (Q-17 / F-51 / AC4) — the host's own internal overlay-arrival
  // token (`companion_overlay.rs::announce_arrival` emits
  // `{toWindow:'companion-overlay', x:seatX, y:seatY}` globally) must mount the
  // away overlay in the overlay window. The apps-only ST-3 guard returned BEFORE
  // the `toWindow === readHostingWebviewId()` arrival branch here, leaving the
  // installed overlay blank. RED on 9aa4f17e: no entity mounts.
  it('the host overlay-arrival token mounts the overlay and plays teleport-in → idle in the overlay window (Q-17 / F-51)', async () => {
    setIdentity('companion-overlay');
    const { container, getByTestId } = await renderOverlayWindow();
    const cb = await teleportListener();

    vi.useFakeTimers();
    act(() => {
      cb({ payload: { toWindow: 'companion-overlay', x: 8, y: 8 } });
    });
    expect(getActiveCompanionEntity()?.surface).toBe('overlay');
    const overlay = avatar(container);
    expect(overlay.style.position).toBe('fixed');
    expect(overlay.style.left).toBe('8px');
    expect(overlay.style.top).toBe('8px');
    expect(overlay.getAttribute('data-state')).toBe('teleport-in');
    expect(getByTestId('hosting-probe').getAttribute('data-away')).toBe('true');

    act(() => {
      vi.advanceTimersByTime(ANIM_DURATION['teleport-in'] + 50);
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(getByTestId('hosting-probe').getAttribute('data-hosting')).toBe('true');
    expect(consoleError).not.toHaveBeenCalled();
  });

  // Spec #3465 ST-3-R5 — the host's `announce_arrival` comment states the event
  // is GLOBAL deliberately: a window that is not the overlay observes the
  // non-matching `companion-overlay` token and runs its LEAVE branch, so two
  // companions never render during the arrival. The widened listener admission
  // must preserve that for a hosting application window.
  it('a HOSTING application window receiving the overlay-arrival token takes the existing leaving branch (no second companion)', async () => {
    setIdentity('app-wireframe');
    const { container, getByTestId } = await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: 260, y: 150 } });
    });
    expect(avatar(container).style.position).toBe('fixed');
    act(() => {
      vi.advanceTimersByTime(ANIM_DURATION['teleport-in'] + 50);
    });
    expect(getByTestId('hosting-probe').getAttribute('data-hosting')).toBe('true');
    expect(getActiveCompanionEntity()?.surface).toBe('overlay');

    // The host emits the overlay arrival globally: this window is not the
    // overlay, so the leaving branch runs and the surface unmounts (no second
    // companion). Same shipped branch shape as the `toWindow:'terminal'` leave
    // leg above; the entity's own out-motion cannot outlive the parent's
    // synchronous-ref gate, so only the unmount + away state are pinned here.
    act(() => {
      cb({ payload: { toWindow: 'companion-overlay', x: 8, y: 8 } });
    });
    act(() => {
      vi.advanceTimersByTime(ANIM_DURATION['teleport-out'] + 50);
    });
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(0);
    expect(getByTestId('hosting-probe').getAttribute('data-away')).toBe('true');
    expect(consoleError).not.toHaveBeenCalled();
  });

  // Spec #3465 ST-3-R5 — the home window (`main`) also sees the host's global
  // overlay-arrival token; the home seat is not the overlay, so the existing
  // seat-leave branch runs (`markAway`, hosting settles), the same as the
  // `toWindow:'terminal'` leave row above.
  it('the HOME window receiving the overlay-arrival token takes the existing seat-leave branch (away, no seat)', async () => {
    const { container, getByTestId } = await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    act(() => {
      cb({ payload: { toWindow: 'companion-overlay', x: 8, y: 8 } });
    });
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(0);
    expect(getByTestId('hosting-probe').getAttribute('data-away')).toBe('true');
    expect(getByTestId('hosting-probe').getAttribute('data-hosting')).toBe('false');
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(0);
    expect(consoleError).not.toHaveBeenCalled();
  });

  // Green-green control (G-509) — the widened admission is NOT match-all: an
  // explicit home (`main`) payload is still inert inside the overlay window (no
  // teleport, no away, no mounting); the predicate itself still refuses
  // `companion-overlay` and `main` (`windowIdentity.test.ts`).
  it('in the overlay window, a `toWindow: "main"` event is INERT — admission is not match-all', async () => {
    setIdentity('companion-overlay');
    const { container, getByTestId } = await renderOverlayWindow();
    const cb = await teleportListener();

    vi.useFakeTimers();
    act(() => {
      cb({ payload: { toWindow: 'main', x: 420, y: 320 } });
    });
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(0);
    expect(getActiveCompanionEntity()).toBeNull();
    expect(getByTestId('hosting-probe').getAttribute('data-away')).toBe('false');
    expect(getByTestId('hosting-probe').getAttribute('data-hosting')).toBe('false');
    expect(consoleError).not.toHaveBeenCalled();
  });

  // Spec #3465 ST-3-R1(b) — destination ownership clears on every away→false.
  // After the shipped return-home settle (`confirmAutoReturn`) the next
  // `companion-teleport` naming this window must take the CROSS-WINDOW ARRIVAL
  // branch again (`pendingTeleportInRef` + `arrivalSeq` → `arrive` → teleport-in),
  // never the stale same-window `teleportTo` branch. RED on 30bbf7d2: the stale
  // `isInThisWindowRef` routed the second arrival through the same-window branch.
  it('after an auto-return, a second arrival to this window plays teleport-in again (ownership reset)', async () => {
    setIdentity('app-wireframe');
    const { container, getByTestId } = await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: 260, y: 150 } });
    });
    expect(avatar(container).getAttribute('data-state')).toBe('teleport-in');
    act(() => {
      vi.advanceTimersByTime(ANIM_DURATION['teleport-in'] + 50);
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');

    // The shipped return-home settle (the idle auto-return's own call).
    act(() => {
      api.confirmAutoReturn();
    });
    expect(getByTestId('hosting-probe').getAttribute('data-away')).toBe('false');

    // Second arrival to the SAME window: arrives fresh (fixed overlay, in motion).
    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: 300, y: 180 } });
    });
    const overlay = avatar(container);
    expect(overlay.style.position).toBe('fixed');
    expect(overlay.getAttribute('data-state')).toBe('teleport-in');
    act(() => {
      vi.advanceTimersByTime(ANIM_DURATION['teleport-in'] + 50);
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(consoleError).not.toHaveBeenCalled();
  });

  // #2870 F-68: an idle auto-return followed by a teleport must leave exactly ONE
  // Fredo (the away overlay). A stale `isAutoHidden` previously gated the overlay
  // off while the seat was already gone — zero Fredos until an OFF/ON toggle.
  it('auto-return settle → teleport leaves exactly ONE Fredo (the overlay) (F-68)', async () => {
    const { container } = await renderCompanion();

    // Settle an idle auto-return: Fredo returns home (the seat) while auto-hidden.
    act(() => { api.confirmAutoReturn(); });
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1);

    // The next relocation must clear that stale hide state and mount the overlay.
    act(() => { api.teleport(320, 240); });

    const avatars = container.querySelectorAll('.fredo-companion-avatar');
    expect(avatars).toHaveLength(1);
    expect(avatars[0].style.position).toBe('fixed');
    expect(avatars[0].style.left).toBe('320px');
    expect(avatars[0].style.top).toBe('240px');
    expect(consoleError).not.toHaveBeenCalled();
  });

  // G-156 / #2883 — HONEST REGRESSION PIN for the harness contract above. The CI
  // `ui-validate` annotation was an unhandled rejection from the REAL
  // `@tauri-apps/api` `emit` escaping this file's `vi.mock`; `vi.importActual`
  // deliberately bypasses the mock to exercise that exact escaped-real-module path.
  // With an EMPTY internals stub this test fails with the annotation's
  // `TypeError: window.__TAURI_INTERNALS__.invoke is not a function`; with the
  // functional stub the escaped real emit/listen (and its unlisten) must resolve.
  it('harness contract — an escaped REAL @tauri-apps/api emit/listen resolves without rejecting (CI unhandled-rejection guard)', async () => {
    const realEvent = await vi.importActual<typeof import('@tauri-apps/api/event')>('@tauri-apps/api/event');

    await expect(realEvent.emit('companion-presence', { from: 'main', reason: 'show' })).resolves.toBeUndefined();

    const unlisten = await realEvent.listen('companion-presence', () => {});
    await expect(unlisten()).resolves.toBeUndefined();
  });
});

describe('FredoCompanion cross-window arrival — destination-side clamp (Spec #3502 ST-2-FIX-1 / F-6 / S-4)', () => {
  // The harness viewport (module-scope pins above): 1024×768; AVATAR_SM is 80×80.
  it('clamps an off-window cross-window arrival fully inside the destination viewport (80x80 box)', async () => {
    // The destination is the installed-app host window (an allowed destination).
    setIdentity('installed-qa3147-valid');
    const { container } = await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    // The F-6 repro payload: the launcher's landing computed from a 1920×1017
    // `main` window — far outside this 1024×768 destination.
    act(() => {
      cb({ payload: { toWindow: 'installed-qa3147-valid', x: 1896, y: 993 } });
    });

    const overlay = avatar(container);
    expect(overlay.style.position).toBe('fixed');
    // computeTeleportTarget(1896 + 40, 993 + 40, AVATAR_SM) → (944, 688) =
    // (innerWidth - 80, innerHeight - 80): the avatar box sits flush in-viewport.
    expect(overlay.style.left).toBe('944px');
    expect(overlay.style.top).toBe('688px');
    expect(overlay.getAttribute('data-state')).toBe('teleport-in');

    const left = Number.parseFloat(overlay.style.left);
    const top = Number.parseFloat(overlay.style.top);
    expect(left).toBe(window.innerWidth - AVATAR_SM.width);
    expect(top).toBe(window.innerHeight - AVATAR_SM.height);
    // The FULL 80×80 box lies inside the destination viewport (offscreen=0).
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(left + AVATAR_SM.width).toBeLessThanOrEqual(window.innerWidth);
    expect(top + AVATAR_SM.height).toBeLessThanOrEqual(window.innerHeight);

    act(() => {
      vi.advanceTimersByTime(ANIM_DURATION['teleport-in'] + 50);
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('clamps a negative / off-top-left arrival to the viewport origin', async () => {
    setIdentity('app-wireframe');
    const { container } = await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: -500, y: -300 } });
    });

    const overlay = avatar(container);
    expect(overlay.style.position).toBe('fixed');
    // computeTeleportTarget(-460, -260, AVATAR_SM) → (0, 0).
    expect(overlay.style.left).toBe('0px');
    expect(overlay.style.top).toBe('0px');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('green-green control: an already-clamped gesture point arrives byte-identical (idempotent)', async () => {
    setIdentity('app-wireframe');
    const { container } = await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    // The Ctrl+right-click emitter's payload: computeTeleportTarget(300, 250) =
    // top-left (260, 210) — already clamped with AVATAR_SM by the emitter.
    const gesturePoint = computeTeleportTarget(300, 250, AVATAR_SM);
    expect(gesturePoint).toEqual({ x: 260, y: 210 });
    // The ONE clamp re-applied to an already-clamped top-left is a no-op — the
    // destination-side clamp cannot move a gesture landing.
    expect(
      computeTeleportTarget(
        gesturePoint.x + AVATAR_SM.width / 2,
        gesturePoint.y + AVATAR_SM.height / 2,
        AVATAR_SM,
      ),
    ).toEqual(gesturePoint);

    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: gesturePoint.x, y: gesturePoint.y } });
    });
    const overlay = avatar(container);
    expect(overlay.style.position).toBe('fixed');
    expect(overlay.style.left).toBe('260px');
    expect(overlay.style.top).toBe('210px');
    expect(overlay.getAttribute('data-state')).toBe('teleport-in');
    act(() => {
      vi.advanceTimersByTime(ANIM_DURATION['teleport-in'] + 50);
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('the same-window branch is untouched: a same-window teleport passes the payload VERBATIM to the active entity (no clamp)', async () => {
    setIdentity('app-wireframe');
    await renderCompanion();
    const cb = await teleportListener();

    vi.useFakeTimers();
    // First arrival takes the cross-window branch (this window becomes the host).
    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: 260, y: 150 } });
    });
    act(() => {
      vi.advanceTimersByTime(ANIM_DURATION['teleport-in'] + 50);
    });
    const entity = getActiveCompanionEntity();
    expect(entity?.surface).toBe('overlay');
    const teleportToSpy = vi.spyOn(entity!, 'teleportTo').mockImplementation(() => {});

    // A same-window payload (isInThisWindowRef true) reaches `teleportTo` with the
    // payload coordinates UNCHANGED — the destination clamp lives ONLY in the
    // cross-window arrival branch.
    act(() => {
      cb({ payload: { toWindow: 'app-wireframe', x: 1896, y: 993 } });
    });
    expect(teleportToSpy).toHaveBeenCalledTimes(1);
    expect(teleportToSpy).toHaveBeenCalledWith({ x: 1896, y: 993 });
    expect(consoleError).not.toHaveBeenCalled();
  });
});

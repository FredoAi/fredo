/**
 * Spec #3465 ST-3-R2 — closing the BOUND hosting window while Fredo is hosted
 * there returns him to the home seat with ONE loss notice.
 *
 * Round 1 (F-1 / Q-4(c)): the closing webview was the only `companion-presence`
 * emitter, so `main` (away, showing `EmptySeat`) never learned Fredo was back,
 * and the loss notice was dropped because `getActiveCompanionEntity()` is null
 * while the seat is unmounted.
 *
 * What this suite pins:
 *   1. RED-THEN-GREEN — `companion-binding:lost` in `main` while `isAway`:
 *      `isAway` returns false (the shipped `confirmAutoReturn` settle, broadcast
 *      as `companion-presence {reason:'idle-settle', autoHidden:true,
 *      away:false}`), the seat entity mounts (no `EmptySeat`), ONE
 *      `boundInstanceGoneReply('Wireframe')` notice renders on its reply surface
 *      (naming no raw window label), and NO `companion-teleport` is emitted.
 *   2. GREEN-GREEN — the F-9 already-home ordering still delivers the notice
 *      immediately and drives no return-home settle.
 *   3. GREEN-GREEN — the shipped idle auto-return settle (Q-4(b)) is unchanged:
 *      by itself it mints no loss notice.
 *   4. StrictMode — the queued notice is drained exactly once across the mount
 *      replay (one notice delivery, observable as exactly one `ERROR_HOLD_MS`
 *      reply hold armed by `surfaceNotice`).
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { CompanionEntity, FredoCompanion } from '@/shared/components/companion';
import { getActiveCompanionEntity } from '@/shared/components/companion/CompanionEntity';
import { boundInstanceGoneReply } from '@/shared/app-intelligibility/boundTargetCopy';
import { REPLY_SURFACE_TESTID } from '@/shared/components/companion/SpeechBubble';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { AVATAR_HOME_SEAT } from '@/shared/components/fredo-avatar/fredoAvatarSizes';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import type { FredoApplicationClass } from '@/shared/classes';
import { resetPlacementForTests } from '@/shared/placement/placementStore';
import { resetOrderFlightForTests } from '@/shared/order/orderFlight';

// ── Tauri harness (functional internals stub — same shape as crossWindow) ─────
// Two registries: the mock `@tauri-apps/api/event` listeners and the REAL module's
// `plugin:event|listen` handlers (a StrictMode mount-replay continuation can
// resolve the real module, as the crossWindow harness documents). `driveAway`
// reads both; both use the {payload} event shape the user handlers expect.
const harness = vi.hoisted(() => {
  const mockListeners = new Map<string, Set<(ev: { payload: unknown }) => void>>();
  const realHandlers = new Map<string, Set<(ev: { payload: unknown }) => void>>();
  const addReal = (event: string, handlerId: number) => {
    const wrapper = (window as unknown as Record<string, unknown>)[`_${handlerId}`];
    if (typeof wrapper === 'function') {
      if (!realHandlers.has(event)) realHandlers.set(event, new Set());
      realHandlers.get(event)!.add(wrapper as (ev: { payload: unknown }) => void);
    }
  };
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    invoke: async (cmd: string, args?: { event?: string; handler?: number }) => {
      if (cmd === 'plugin:event|listen' && args?.event && typeof args.handler === 'number') {
        addReal(args.event, args.handler);
        return args.handler;
      }
      return undefined;
    },
    transformCallback: (cb: unknown, once = false) => {
      const id = Math.floor(Math.random() * 1_000_000_000);
      (window as unknown as Record<string, unknown>)[`_${id}`] = (payload: unknown) => {
        if (once) delete (window as unknown as Record<string, unknown>)[`_${id}`];
        (cb as (p: unknown) => void)(payload);
      };
      return id;
    },
    convertFileSrc: (filePath: string) => filePath,
    metadata: {},
  };
  (window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (event: string) => {
      realHandlers.get(event)?.clear();
    },
  };
  const listen = vi.fn((event: string, cb: (ev: { payload: unknown }) => void) => {
    if (!mockListeners.has(event)) mockListeners.set(event, new Set());
    mockListeners.get(event)!.add(cb);
    return Promise.resolve(() => {
      mockListeners.get(event)!.delete(cb);
    });
  });
  const emit = vi.fn((..._args: unknown[]) => Promise.resolve());
  return { mockListeners, realHandlers, listen, emit };
});

vi.mock('@tauri-apps/api/event', () => ({ listen: harness.listen, emit: harness.emit }));

// ── framer-motion mock (same shape as crossWindow) ────────────────────────────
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
  get: () => AVATAR_HOME_SEAT.width,
});
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
  configurable: true,
  get: () => AVATAR_HOME_SEAT.height,
});
Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 });

// ── Harness ───────────────────────────────────────────────────────────────────
type Handler = (payload: never) => void;
/** The active `adapterBridge.listen` handlers per event (unlisten removes). */
const adapterHandlers = new Map<string, Set<Handler>>();

function emitAdapter(event: string, payload: unknown): void {
  for (const handler of [...(adapterHandlers.get(event) ?? [])]) {
    (handler as (p: unknown) => void)(payload);
  }
}

/** The notice-hold timer armed by `surfaceNotice` (`ERROR_HOLD_MS` in CompanionEntity). */
const NOTICE_HOLD_MS = 8000;

/** Mirrors LauncherShell's seat predicate: the interactive seat while ON and home. */
function SeatSlot() {
  const { state } = useCompanion();
  if (!state.isVisible || state.isAway) return null;
  return <CompanionEntity surface="seat" />;
}

/** Mirrors the launcher's EmptySeat: the away placeholder occupies the home seat. */
function LauncherProbe() {
  const { state } = useCompanion();
  return (
    <>
      <div data-testid="away-probe" data-away={String(state.isAway)} />
      {state.isAway ? <div data-testid="empty-seat-probe" aria-label="Fredo is away" /> : null}
    </>
  );
}

type CompanionApi = ReturnType<typeof useCompanion>;
let api: CompanionApi;

function ApiProbe() {
  api = useCompanion();
  return null;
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

const LOST = {
  binding: { appId: 'wireframe', hostingId: 'app-wireframe' },
  reason: 'windowClosed',
} as const;

const NOTICE = boundInstanceGoneReply('Wireframe');

function renderTree(strictMode = false) {
  localStorage.setItem('Fredo_companion_visible', 'true');
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
  const tree = (
    <CompanionProvider>
      <SeatSlot />
      <LauncherProbe />
      <FredoCompanion />
      <ApiProbe />
    </CompanionProvider>
  );
  return renderWithChakra(strictMode ? <React.StrictMode>{tree}</React.StrictMode> : tree);
}

/** Wait until the host's binding-loss listener is live on the adapter bridge. */
async function waitForLossListener(): Promise<void> {
  await waitFor(() => expect(adapterHandlers.get('companion-binding:lost')?.size ?? 0).toBe(1));
}

/**
 * Drive the REAL leaving path in `main`: an allowed `companion-teleport` to another
 * window runs the host's leaving branch — clears this window's ownership, calls
 * `markAway()` and unmounts the seat (the launcher then shows EmptySeat).
 */
async function driveAwayFromMain(): Promise<void> {
  const count = () =>
    (harness.mockListeners.get('companion-teleport')?.size ?? 0) +
    (harness.realHandlers.get('companion-teleport')?.size ?? 0);
  await waitFor(() => expect(count()).toBeGreaterThan(0));
  const handlers = [
    ...(harness.mockListeners.get('companion-teleport') ?? []),
    ...(harness.realHandlers.get('companion-teleport') ?? []),
  ];
  await act(async () => {
    for (const cb of handlers) {
      cb({ payload: { toWindow: 'app-wireframe', x: 420, y: 310 } });
    }
  });
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.restoreAllMocks();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  harness.listen.mockClear();
  harness.emit.mockClear();
  harness.mockListeners.clear();
  harness.realHandlers.clear();
  adapterHandlers.clear();
  localStorage.clear();
  resetApplicationRegistryForTests();
  registerApplication(WireframeApp());
  resetPlacementForTests();
  resetOrderFlightForTests();
  resetHostingWebviewIdForTests();
  adapterBridge.setWindowLabel(() => 'main');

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
  adapterBridge.setListen(undefined as never);
  adapterBridge.setInvoke(undefined as never);
  adapterBridge.setWindowLabel(undefined);
  resetHostingWebviewIdForTests();
  resetApplicationRegistryForTests();
  resetPlacementForTests();
  resetOrderFlightForTests();
  localStorage.clear();
});

describe('Spec #3465 ST-3-R2 — bound-window loss while Fredo is hosted in main', () => {
  it('returns him home via the shipped settle, mounts the seat, renders ONE notice, emits no teleport', async () => {
    const { container } = renderTree();
    await waitFor(() => expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1));
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('seat'));
    await waitFor(() => expect(api.visibleLoaded).toBe(true));
    await waitForLossListener();
    await act(async () => {});

    // Fredo is hosted in the bound app window: `main` is away (presence away:true
    // is the same state the destination's teleport broadcast sets).
    await driveAwayFromMain();
    expect(api.state.isAway).toBe(true);
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(0);
    expect(container.querySelector('[data-testid="empty-seat-probe"]')).not.toBeNull();
    expect(getActiveCompanionEntity()).toBeNull();

    // Count notice deliveries: `surfaceNotice` arms ONE 8000 ms reply hold per call.
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const noticeTimers = () =>
      setTimeoutSpy.mock.calls.filter((call) => (call as unknown[])[1] === NOTICE_HOLD_MS).length;

    await act(async () => {
      emitAdapter('companion-binding:lost', LOST);
    });

    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('seat'));
    // Returned home: no EmptySeat, seat entity mounted.
    expect(container.querySelector('[data-testid="away-probe"]')?.getAttribute('data-away')).toBe('false');
    expect(container.querySelector('[data-testid="empty-seat-probe"]')).toBeNull();
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1);

    // ONE notice, the shipped boundInstanceGoneReply copy, naming no raw label.
    await waitFor(() => {
      const surface = container.querySelector(`[data-testid="${REPLY_SURFACE_TESTID}"]`);
      expect(surface?.textContent ?? '').toContain(NOTICE);
    });
    expect(NOTICE).not.toContain('app-wireframe');
    expect(noticeTimers()).toBe(1);

    // The shipped return-home settle broadcast its presence (`idle-settle`,
    // `away:false`, `autoHidden:true`) and NEVER emitted a teleport.
    await waitFor(() => {
      const emitted = harness.emit.mock.calls.filter(([event]) => event === 'companion-presence');
      expect(emitted.length).toBeGreaterThan(0);
    });
    const emitted = harness.emit.mock.calls.filter(([event]) => event === 'companion-presence');
    expect(emitted[emitted.length - 1]).toEqual([
      'companion-presence',
      { from: 'main', reason: 'idle-settle', autoHidden: true, away: false },
    ]);
    expect(harness.emit.mock.calls.some(([event]) => event === 'companion-teleport')).toBe(false);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('GREEN-GREEN (F-9): already home — the notice is delivered immediately and no return-home settle fires', async () => {
    const { container } = renderTree();
    await waitFor(() => expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1));
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('seat'));
    await waitFor(() => expect(api.visibleLoaded).toBe(true));
    await waitForLossListener();
    await act(async () => {});

    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const noticeTimers = () =>
      setTimeoutSpy.mock.calls.filter((call) => (call as unknown[])[1] === NOTICE_HOLD_MS).length;

    await act(async () => {
      emitAdapter('companion-binding:lost', LOST);
    });

    // Immediate on the already-mounted seat entity (no queued drain needed).
    expect(noticeTimers()).toBe(1);
    expect(container.querySelector(`[data-testid="${REPLY_SURFACE_TESTID}"]`)?.textContent ?? '').toContain(
      NOTICE,
    );
    // The already-home path drives no state churn and broadcasts no idle-settle.
    expect(api.state.isAway).toBe(false);
    expect(
      harness.emit.mock.calls.some(
        ([event, payload]) =>
          event === 'companion-presence' &&
          (payload as { reason?: string }).reason === 'idle-settle',
      ),
    ).toBe(false);
    expect(harness.emit.mock.calls.some(([event]) => event === 'companion-teleport')).toBe(false);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('GREEN-GREEN (Q-4(b)): the shipped idle auto-return settle is unchanged and mints no loss notice', async () => {
    const { container } = renderTree();
    await waitFor(() => expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1));
    await waitFor(() => expect(api.visibleLoaded).toBe(true));
    await waitForLossListener();
    await act(async () => {});

    await driveAwayFromMain();
    expect(api.state.isAway).toBe(true);

    await act(async () => {
      api.confirmAutoReturn();
    });
    // Shipped settle: home, auto-hidden, ONE idle-settle presence broadcast.
    expect(api.state.isAway).toBe(false);
    expect(api.state.isAutoHidden).toBe(true);
    await waitFor(() => {
      const settles = harness.emit.mock.calls.filter(
        ([event, payload]) =>
          event === 'companion-presence' &&
          (payload as { reason?: string }).reason === 'idle-settle',
      );
      expect(settles).toHaveLength(1);
    });
    // The settle ALONE renders no loss notice (the loss is what queues it).
    expect(container.querySelector(`[data-testid="${REPLY_SURFACE_TESTID}"]`)).toBeNull();
    expect(container.textContent ?? '').not.toContain(NOTICE);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('StrictMode: the queued notice is delivered exactly ONCE across the mount replay', async () => {
    const { container } = renderTree(true);
    await waitFor(() => expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1));
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('seat'));
    await waitFor(() => expect(api.visibleLoaded).toBe(true));
    await waitForLossListener();
    await act(async () => {});

    await driveAwayFromMain();
    expect(container.querySelector('[data-testid="empty-seat-probe"]')).not.toBeNull();

    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const noticeTimers = () =>
      setTimeoutSpy.mock.calls.filter((call) => (call as unknown[])[1] === NOTICE_HOLD_MS).length;

    await act(async () => {
      emitAdapter('companion-binding:lost', LOST);
    });

    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('seat'));
    await waitFor(() => {
      const surface = container.querySelector(`[data-testid="${REPLY_SURFACE_TESTID}"]`);
      expect(surface?.textContent ?? '').toContain(NOTICE);
    });
    expect(container.querySelector('[data-testid="empty-seat-probe"]')).toBeNull();
    // Exactly ONE delivery: no StrictMode replay duplicate.
    expect(noticeTimers()).toBe(1);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

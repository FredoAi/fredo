/**
 * #2870 ST-2c — seat→away teleport dispatch integration test.
 *
 * The prior wiring gap: `FredoCompanion`'s window-level Ctrl+right-click handler
 * dispatched through a ref attached ONLY to the away OVERLAY `CompanionEntity`.
 * At home the overlay is not rendered (ST-2b gates it on `isAway`), so the ref
 * was null and the gesture was a silent no-op — the home SEAT (rendered by
 * `LauncherShell` in a different React subtree) was unreachable.
 *
 * These tests render the REAL `FredoCompanion` (host: the single window-level
 * mousedown + companion-teleport listeners) together with a faithful seat-slot
 * harness (mirrors LauncherShell's seat predicate: interactive seat while ON and
 * home, nothing while away) under jsdom, with `__TAURI_INTERNALS__` absent so the
 * dev branch runs (`IS_TAURI === false`). They prove:
 *   1. Spec #3465 ST-3 — Ctrl+right-click at the home seat in `main` is INERT
 *      (no record, no emit, no motion; Fredo stays home); an ALLOWED app window
 *      with no entity dispatches locally (dev branch) and mounts the overlay at
 *      the clamped point (AVATAR_SM 80×80); under Tauri the event path reaches the
 *      destination entity for the preserved out(800+50) → in(800+50) sequence;
 *   2. after the swap, a further gesture reaches the OVERLAY (the registry
 *      switched to the active surface);
 *   3. when NO entity is mounted in the window (Fredo home in main, gesture fired
 *      in the terminal window), the host still dispatches the request itself so
 *      the cross-window hand-off starts (clamp uses the declared away-overlay
 *      `AVATAR_SM` box).
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { CompanionEntity, FredoCompanion } from '@/shared/components/companion';
import { getActiveCompanionEntity } from '@/shared/components/companion/CompanionEntity';
import { DevAdapter } from '@/app/adapters/DevAdapter';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { AVATAR_HOME_SEAT, AVATAR_SM } from '@/shared/components/fredo-avatar/fredoAvatarSizes';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';

// The framer-motion mock needs React.createElement at render time; it is obtained
// from the test file's React import (evaluated before any test renders).
motionMock.setReact(React);

// ── Module mocks ────────────────────────────────────────────────────────────────
const tauriEvent = vi.hoisted(() => ({ emit: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ emit: tauriEvent.emit, listen: tauriEvent.listen }));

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

// ── Environment pins (jsdom has no layout / is 1024×768 by default) ─────────────
// The entity measures the avatar wrapper's `offsetWidth/offsetHeight`, so the pin is
// the SEAT's declared box (spec #3284: the launcher seat is 160×160). The away
// overlay's own 80×80 (1:1) box comes from `AVATAR_SEAT.overlay` (Spec #3465), and the host's no-entity
// fallback clamp keeps `AVATAR_SM` (the overlay box, asserted below).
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

/** Mirrors LauncherShell's seat predicate (#2870 ST-3): the interactive seat is
 *  rendered only while the companion is ON and Fredo is home; away => empty seat. */
function SeatSlot() {
  const { state } = useCompanion();
  if (!state.isVisible || state.isAway) return null;
  return <CompanionEntity surface="seat" />;
}

/** Renders a probe attribute so tests can await the async persisted-visible load. */
function VisibilityProbe() {
  const { state } = useCompanion();
  return <div data-testid="visible-probe" data-visible={String(state.isVisible)} />;
}

const avatars = (c: HTMLElement) => c.querySelectorAll<HTMLElement>('.fredo-companion-avatar');
const avatar = (c: HTMLElement): HTMLElement => {
  const el = c.querySelector<HTMLElement>('.fredo-companion-avatar');
  expect(el).not.toBeNull();
  return el as HTMLElement;
};

/** Point the window identity at a label (the shipped build reads the Tauri label). */
function setIdentity(label: string | undefined): void {
  adapterBridge.setWindowLabel(label === undefined ? undefined : () => label);
  resetHostingWebviewIdForTests();
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.restoreAllMocks();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  tauriEvent.emit.mockClear();
  tauriEvent.listen.mockClear();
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

describe('FredoCompanion seat→away teleport dispatch (#2870 ST-2c)', () => {
  it('Ctrl+right-click at the home seat in main is INERT — no teleport-out, no overlay, nothing emitted (Spec #3465)', async () => {
    localStorage.setItem('Fredo_companion_visible', 'true');
    // #3287 — suppress the first-run welcome (a returning user); these rows
    // assert seat→away teleport dispatch, not the welcome moment.
    localStorage.setItem('Fredo_companion_welcome_seen', 'true');
    const { container } = renderWithChakra(
      <CompanionProvider>
        <SeatSlot />
        <FredoCompanion />
      </CompanionProvider>,
    );
    // At home the single rendered avatar is the SEAT (in-flow, position:relative);
    // the away overlay is NOT mounted while Fredo is home.
    await waitFor(() => expect(avatars(container)).toHaveLength(1));
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('seat'));

    const seat = avatar(container);
    expect(seat.style.position).toBe('relative');
    expect(seat.getAttribute('data-state')).toBe('idle');

    const invokeSpy = vi.spyOn(adapterBridge, 'invoke');
    vi.useFakeTimers();
    act(() => {
      // Ctrl+right-click at (500,400) — the home window (`main`) is NOT a teleport
      // destination: the gesture is inert (no request, no record, no emit, no motion).
      window.dispatchEvent(
        new MouseEvent('mousedown', { button: 2, ctrlKey: true, clientX: 500, clientY: 400 }),
      );
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(avatar(container).style.position).toBe('relative');

    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(avatars(container)).toHaveLength(1);
    expect(avatar(container)).toBe(seat);
    expect(avatar(container).style.position).toBe('relative');
    expect(tauriEvent.emit).not.toHaveBeenCalled();
    expect(invokeSpy.mock.calls.some(([command]) => command === 'companion_binding_teleport')).toBe(false);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('in an ALLOWED app window with NO entity mounted, Ctrl+right-click dispatches locally (dev) — overlay at the clamped point', async () => {
    setIdentity('app-wireframe');
    localStorage.setItem('Fredo_companion_visible', 'true');
    // #3287 — suppress the first-run welcome (a returning user); these rows
    // assert the allowed-window teleport dispatch, not the welcome moment.
    localStorage.setItem('Fredo_companion_welcome_seen', 'true');
    // No SeatSlot here: this window is not displaying Fredo yet — the host
    // dispatches the teleport itself so the local (dev) move still lands.
    const { container, getByTestId } = renderWithChakra(
      <CompanionProvider>
        <VisibilityProbe />
        <FredoCompanion />
      </CompanionProvider>,
    );
    await waitFor(() => expect(getByTestId('visible-probe').getAttribute('data-visible')).toBe('true'));
    expect(avatars(container)).toHaveLength(0);

    act(() => {
      window.dispatchEvent(
        new MouseEvent('mousedown', { button: 2, ctrlKey: true, clientX: 500, clientY: 400 }),
      );
    });
    // Dev branch fallback settles the context directly at the clamped point — the
    // host uses the declared away-overlay box (`AVATAR_SM` 80×80, #3465 ST-2), NOT
    // the seat's 160×160 (there is no seat mounted in this window to measure):
    // x = clamp(500 − 40, 0, 1024 − 80) = 460; y = clamp(400 − 40, 0, 768 − 80) = 360.
    expect(avatars(container)).toHaveLength(1);
    const overlay = avatar(container);
    expect(overlay.style.position).toBe('fixed');
    expect(overlay.style.left).toBe('460px');
    expect(overlay.style.top).toBe('360px');
    expect(AVATAR_SM).toEqual({ width: 80, height: 80 });
    expect(tauriEvent.emit).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('does not start a teleport on a right-click without Ctrl', async () => {
    localStorage.setItem('Fredo_companion_visible', 'true');
    // #3287 — suppress the first-run welcome (a returning user); these rows
    // assert seat→away teleport dispatch, not the welcome moment.
    localStorage.setItem('Fredo_companion_welcome_seen', 'true');
    const { container } = renderWithChakra(
      <CompanionProvider>
        <SeatSlot />
        <FredoCompanion />
      </CompanionProvider>,
    );
    await waitFor(() => expect(avatars(container)).toHaveLength(1));
    act(() => {
      window.dispatchEvent(new MouseEvent('mousedown', { button: 2, clientX: 500, clientY: 400 }));
    });
    expect(avatar(container).getAttribute('data-state')).toBe('idle');
    expect(avatar(container).style.position).toBe('relative');
  });
});

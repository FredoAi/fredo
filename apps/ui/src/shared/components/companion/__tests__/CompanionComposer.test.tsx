/**
 * Spec #3120 (rework) ST-2 — the teleport-attached instruction composer (DOM).
 * Spec #3151 (ST-2) — re-pointed off the retired `NavigationHost` registry: the
 * grounding source is now the application-level `registerCompanionGrounding`
 * (no engine import anywhere in this file).
 * Spec #3465 ST-3 — re-cut to the CLEAN teleported composer: the context row
 * (target chip, bound-scope badge, region toggle/badge/clear), its constants
 * and its hooks are retired. The rows below assert the retained surface (input,
 * Send, Close, conditional ticker), the submit/grounding path, and the ABSENCE
 * of the removed controls/copy.
 *
 * Work bullet (c): open ⇒ the input is focused within one settle; Esc ⇒ the
 * composer is gone and focus lands on the app root (never `body`); submit ⇒ the
 * existing `ask` is called once with the resolved grounding payload; an empty
 * submit is a no-op.
 */

import React, { useEffect } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';

// ── framer-motion (SpeechBubble) mock — same shape the shipped companion suites use.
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

motionMock.setReact(React);

// Spec #3293 ST-3 — the BOUND leg reads through the host gather
// (`PRODUCTION_BOUND_READER`). jsdom has no host, so the gather is driven with an
// injected row set: the fixture SUPPLIES what production must supply (the host's
// merged reply), which is exactly the seam contract (G-525). The rows are mutable
// so one test can be the "bound hosting answers" world and another the "it is gone"
// world. Every other export stays REAL.
const gatherRows = vi.hoisted(() => ({ rows: [] as ReadonlyArray<unknown> }));

vi.mock('@/shared/app-agent/hosting', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/app-agent/hosting')>();
  return {
    ...actual,
    gatherHostingSnapshots: vi.fn(async () => gatherRows.rows),
  };
});

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { CompanionEntity, FredoCompanion } from '@/shared/components/companion';
import { getActiveCompanionEntity } from '@/shared/components/companion/CompanionEntity';
import {
  COMPANION_COMPOSER_DISMISS_TESTID,
  COMPANION_COMPOSER_INPUT_TESTID,
  COMPANION_COMPOSER_SUBMIT_TESTID,
  COMPANION_COMPOSER_TESTID,
  resolveComposerAddressee,
  CompanionComposer,
} from '@/shared/components/companion/CompanionComposer';
import type { CompanionComposerProps } from '@/shared/components/companion/CompanionComposer';
import {
  hydrateCompanionBinding,
  readCompanionBinding,
  resetCompanionBindingForTests,
} from '@/shared/companion/companionBindingStore';
import { COMPANION_GROUNDED_APP_ATTR } from '@/shared/components/companion/CompanionEntity';
import { boundTargetPartialReply } from '@/shared/app-intelligibility/boundTargetCopy';
import type { CompanionTurnTarget } from '@/shared/companion/composerTarget';
import {
  requestCompanionComposerOpen,
  resetCompanionComposerBridgeForTests,
} from '@/shared/companion/composerBridge';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import type { FredoApplicationClass } from '@/shared/classes';
import {
  COMPANION_GROUNDING_VERSION,
  registerCompanionGrounding,
  resetCompanionGroundingForTests,
} from '@/shared/companion/grounding';
import type { CompanionGrounding } from '@/shared/companion/grounding';
import {
  openWindow,
  resetWindowStoreForTests,
} from '@/shared/window-system/windowStore';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import { contentDigest } from '@/shared/app-intelligibility/screenOutline';
import { DevAdapter } from '@/app/adapters/DevAdapter';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { AVATAR_SM } from '@/shared/components/fredo-avatar/fredoAvatarSizes';
// Spec #3293 ST-3 round 3 (T-6 / F-17) — the installed registry is the display-name
// source; the product-half pin populates it via the SAME writer the settings pane uses.
import { recordInstalledApp, resetInstalledAppsStoreForTests } from '@/shared/installed-apps/store';
import type { InstalledAppEntry } from '@/shared/installed-apps/types';
// Spec #3572 ST-3 — the installed-origin bound turn awaits the host's app-mode
// reply on the shipped installed-agent request/reply pair; these tests answer it.
import {
  INSTALLED_SNAPSHOT_REPLY_EVENT,
  INSTALLED_SNAPSHOT_REQUEST_EVENT,
} from '@/shared/app-agent';

// ── environment pins (jsdom has no layout) ───────────────────────────────────

Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
  configurable: true,
  get: () => AVATAR_SM.width,
});
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
  configurable: true,
  get: () => AVATAR_SM.height,
});
Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 });

function groundingFor(appId: string, appName: string): CompanionGrounding {
  return {
    version: COMPANION_GROUNDING_VERSION,
    appId,
    appName,
    selection: { count: 1, kinds: ['card'], label: 'Card', ids: ['el-1'] },
    dirty: false,
  };
}

const WIREFRAME_GROUNDING = groundingFor('wireframe', 'Wireframe');
const MISSION_GROUNDING = groundingFor('mission-monitor', 'Mission Monitor');

function fakeApp(id: string, name: string, showable = true): FredoApplicationClass {
  return {
    id,
    name,
    // Spec #3244 ST-1: a built-in declares its OWN description (required).
    description: `${name} is a test application.`,
    showable,
    icon: (() => null),
    render: () => null,
  } as unknown as FredoApplicationClass;
}

let disposeGrounding: Array<() => void> = [];

function registerGrounding(appId: string, grounding: CompanionGrounding): void {
  disposeGrounding.push(registerCompanionGrounding(appId, () => grounding));
}

/** Every `data-testid` in the composer subtree (root excluded). */
function composerTestIds(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-testid]'))
    .map((el) => el.getAttribute('data-testid') ?? '')
    .sort();
}

const CLEAN_TESTIDS = [
  COMPANION_COMPOSER_DISMISS_TESTID,
  COMPANION_COMPOSER_INPUT_TESTID,
  COMPANION_COMPOSER_SUBMIT_TESTID,
].sort();

/** Assert the clean away composer: retained hooks only and no removed claim text. */
function expectCleanComposer(root: HTMLElement): void {
  expect(composerTestIds(root)).toEqual(CLEAN_TESTIDS);
  const text = root.textContent ?? '';
  expect(text).not.toMatch(/\bfor /);
  expect(text).not.toMatch(/bound to /i);
  expect(text).not.toContain('No app in front of Fredo');
  expect(text).not.toContain('Point at an area');
  const attributes = Array.from(root.attributes).map((attr) => attr.name);
  expect(attributes.some((name) => name.startsWith('data-region'))).toBe(false);
  expect(attributes.some((name) => name.startsWith('data-companion-bound'))).toBe(false);
  expect(root.querySelector('[data-companion-bound], [data-region-scope], [data-region-rect]')).toBeNull();
}

// ── harnesses ────────────────────────────────────────────────────────────────

function AppRoot() {
  return (
    <>
      <div data-testid="app-root" data-fredo-app-id="wireframe" tabIndex={-1} />
      {/* Spec #3244 ST-4 — a companion turn reads the TARGET's screen, so a named
          override (`mission-monitor`) must be MOUNTED here to be readable. */}
      <div data-testid="mission-root" data-fredo-app-id="mission-monitor" tabIndex={-1} />
    </>
  );
}

/** The home seat predicate (mirrors LauncherShell): interactive seat while ON + home. */
function SeatSlot() {
  const { state } = useCompanion();
  if (!state.isVisible || state.isAway) return null;
  return <CompanionEntity surface="seat" />;
}

/** A provider already hosting the away overlay (no teleport choreography). */
function OverlayHarness() {
  const { state, setHosting, teleport, visibleLoaded } = useCompanion();
  useEffect(() => {
    // #3287 — `state.isVisible` is true on the FIRST paint (the new default seed);
    // a real teleport follows the settings load. Gate on `visibleLoaded`.
    if (!visibleLoaded || !state.isVisible || state.isAway) return;
    setHosting(true);
    teleport(500, 400);
  }, [visibleLoaded, state.isVisible, state.isAway, setHosting, teleport]);
  if (!state.isVisible || !state.isAway || !state.isHosting || state.isAutoHidden) return null;
  return <CompanionEntity surface="overlay" />;
}

function VisibilityProbe() {
  const { state } = useCompanion();
  return <div data-testid="visible-probe" data-visible={String(state.isVisible)} />;
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.restoreAllMocks();
  // Spec #3564 ST-5 — every test starts from the shipped `main` identity.
  resetHostingWebviewIdForTests();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  localStorage.clear();
  localStorage.setItem('Fredo_companion_visible', 'true');
  // #3287 — seed the "already greeted" flag so the first-run welcome does not
  // fire; these rows assert unrelated composer/overlay behaviour with the
  // companion visible (a returning user's state).
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');

  resetApplicationRegistryForTests();
  resetCompanionComposerBridgeForTests();
  resetCompanionGroundingForTests();
  resetWindowStoreForTests();
  resetCompanionBindingForTests();
  // Spec #3293 ST-3 round 3 (F-17) — the installed registry is module-scoped; sweep
  // it in SHARED teardown so a fixture that records an entry cannot leak into a
  // later pin (G-565).
  resetInstalledAppsStoreForTests();
  gatherRows.rows = [];
  disposeGrounding = [];

  registerApplication(fakeApp('wireframe', 'Wireframe'));
  registerApplication(fakeApp('mission-monitor', 'Mission Monitor'));
  registerApplication(fakeApp('hidden-lab', 'Hidden Lab', false));
  registerGrounding('wireframe', WIREFRAME_GROUNDING);
  registerGrounding('mission-monitor', MISSION_GROUNDING);
  openWindow({ id: 'wireframe', title: 'Wireframe', icon: null, component: null });

  const devAdapter = new DevAdapter();
  adapterBridge.setInvoke(devAdapter.invoke.bind(devAdapter));
  adapterBridge.setLlmChat(devAdapter.llmChat.bind(devAdapter));
  adapterBridge.setLlmChatWithImage(devAdapter.llmChatWithImage.bind(devAdapter));
  adapterBridge.setLlmChatWithStatus(devAdapter.llmChatWithStatus.bind(devAdapter));
  adapterBridge.setListen(() => Promise.resolve(() => {}));
  // Spec #3572 ST-3 — no test inherits an installed-agent responder from another.
  adapterBridge.setEmit(undefined);
  // Spec #3244 ST-4 — a composer submit now reads the target's screen (the
  // injected pair). jsdom has no capture backend, so the host capture call is
  // stubbed with a tiny base64 PNG; every other command stays a no-op.
  vi.spyOn(adapterBridge, 'invoke').mockImplementation(async (command: string) => {
    if (command === 'capture_target_region') return 'iVBORw0KGgo=';
    return undefined;
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetHostingWebviewIdForTests();
  resetApplicationRegistryForTests();
  resetCompanionComposerBridgeForTests();
  resetCompanionGroundingForTests();
  resetWindowStoreForTests();
  resetCompanionBindingForTests();
  resetInstalledAppsStoreForTests();
  gatherRows.rows = [];
  for (const dispose of disposeGrounding) dispose();
  disposeGrounding = [];
  localStorage.clear();
});

describe('CompanionComposer — teleport-attached instruction box', () => {
  it('opens from a bridge request and focuses the input (no click)', async () => {
    const { getByTestId, queryAllByTestId, container } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(container.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));

    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true });
    });

    await waitFor(() => expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(1));
    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(input);

    const root = getByTestId(COMPANION_COMPOSER_TESTID);
    // Spec #3465 ST-3 — the clean composer: retained controls only, no chip/badge/toggle.
    expectCleanComposer(root);
    expect(root.getAttribute('data-composer-box')).toBe('400x64');
    // #3465 ST-2 — the composer rank allows `below` (the stacked column). This row
    // asserts the measured decision is one of the legal placements with the bound
    // clearance (the live 'below' pin is the tester's F-166/F-382).
    expect(['below', 'above', 'right', 'left']).toContain(
      root.getAttribute('data-composer-placement'),
    );
    const clearance = Number(root.getAttribute('data-composer-clearance'));
    expect(Number.isInteger(clearance)).toBe(true);
    expect(clearance).toBeGreaterThanOrEqual(14);
    expect(consoleError).not.toHaveBeenCalled();
  });

  /**
   * #3120 (rework) ST-2-R4/R5 (R-3.1) — the shared FIRST seat→overlay body. The
   * out and in timers are advanced in SEPARATE `act` flushes so React COMMITS
   * the `TELEPORT` that unmounts the seat (and clears its timer) between them.
   * #3465 ST-3 — the relocation is driven through the active entity's teleport
   * (the home-window Ctrl+right-click gesture is inert now; the timer lengths
   * are ST-2's 800 ms + 50 ms settle = 850 ms). ST-2-R5 (G-409): the same body
   * runs under React.StrictMode (the live dev root) and WITHOUT it (the
   * non-vacuity control) so the pin proves the double-invoke defect.
   */
  async function assertFirstSeatToOverlayOpensOneFocusedComposer(wrapStrictMode: boolean) {
    const tree = (
      <CompanionProvider>
        <AppRoot />
        <SeatSlot />
        <FredoCompanion />
      </CompanionProvider>
    );
    const { container, getByTestId, queryAllByTestId } = renderWithChakra(
      wrapStrictMode ? <React.StrictMode>{tree}</React.StrictMode> : tree,
    );
    await waitFor(() => expect(container.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('seat'));
    expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(0);

    vi.useFakeTimers();
    // 1) the teleport starts the out motion on the SEAT.
    act(() => {
      getActiveCompanionEntity()?.teleportTo({ x: 520, y: 420 });
    });
    // 2) the out settle → the seat plays teleport-in → TELEPORT → the seat unmounts
    //    in THIS commit and the overlay mounts (the surviving settle-open owner).
    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(1);
    expect(getActiveCompanionEntity()?.surface).toBe('overlay');
    expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(0);
    // 3) the overlay's teleport-in settle → the ONE open.
    act(() => {
      vi.advanceTimersByTime(850);
    });

    expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(1);
    expect(getByTestId(COMPANION_COMPOSER_TESTID).getAttribute('data-composer-surface')).toBe('overlay');
    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(input);
  }

  it('the FIRST seat→overlay teleport opens exactly one focused overlay composer (React.StrictMode — the live dev root)', async () => {
    await assertFirstSeatToOverlayOpensOneFocusedComposer(true);
  });

  it('the FIRST seat→overlay teleport opens exactly one focused overlay composer (non-StrictMode control)', async () => {
    await assertFirstSeatToOverlayOpensOneFocusedComposer(false);
  });

  /**
   * #3120 (rework) ST-2-R4 — the away→away leg (the overlay survives the whole
   * sequence) still opens exactly one focused composer at the settle, with the
   * same phased flush shape as the seat→overlay pin above.
   */
  it('an away→away teleport opens exactly one focused composer at the settle (phased flush)', async () => {
    const { container, getByTestId, queryAllByTestId } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(container.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));
    // The harness's own teleport settles open; close it so the second leg is unambiguous.
    await waitFor(() => expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(1));
    fireEvent.click(getByTestId(COMPANION_COMPOSER_DISMISS_TESTID));
    await waitFor(() => expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(0));

    vi.useFakeTimers();
    // Same-window teleport driven through the host's own entity handle (the
    // `FredoCompanion` window listener is not mounted in this harness).
    act(() => {
      getActiveCompanionEntity()?.teleportTo({ x: 480, y: 380 });
    });
    expect(container.querySelector('.fredo-companion-avatar')?.getAttribute('data-state')).toBe('teleport-out');
    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(container.querySelector('.fredo-companion-avatar')?.getAttribute('data-state')).toBe('teleport-in');
    // The overlay survives the TELEPORT; this commit only re-arms the settle.
    expect(getActiveCompanionEntity()?.surface).toBe('overlay');
    expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(850);
    });

    expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(1);
    expect(getByTestId(COMPANION_COMPOSER_TESTID).getAttribute('data-composer-surface')).toBe('overlay');
    expect(document.activeElement).toBe(getByTestId(COMPANION_COMPOSER_INPUT_TESTID));
  });

  /**
   * #3120 (rework) ST-2-R4 (R-1.8) — a REPEAT open request while the box is
   * already open must re-focus the input (the old boolean latch produced no
   * state change → no render → no focus), and must never mount a second box.
   */
  it('a repeated open request re-focuses the input and keeps exactly one composer', async () => {
    const { getByTestId, queryAllByTestId } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));

    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true });
    });
    await waitFor(() => expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(1));
    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(input);

    // Move focus away (as a pointer activation of the command bar does), then ask again.
    act(() => {
      getByTestId('app-root').focus();
    });
    expect(document.activeElement).toBe(getByTestId('app-root'));

    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true });
    });

    expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(1);
    expect(document.activeElement).toBe(input);
    expectCleanComposer(getByTestId(COMPANION_COMPOSER_TESTID));
  });

  it('Escape closes the box and returns focus to the app root, never body', async () => {
    const { getByTestId, queryByTestId } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));

    act(() => {
      requestCompanionComposerOpen({ source: 'keyboard', appId: 'wireframe', focus: true });
    });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID);
    fireEvent.keyDown(input, { key: 'Escape' });

    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).toBeNull());
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(getByTestId('app-root'));
  });

  it('submit calls ask ONCE with the resolved grounding payload', async () => {
    const statusSpy = vi
      .spyOn(adapterBridge, 'llmChatWithStatus')
      .mockImplementation(() => Promise.resolve());
    const { getByTestId, queryByTestId } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));

    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true });
    });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'change the card label' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(statusSpy).toHaveBeenCalledTimes(1));
    const [messages] = statusSpy.mock.calls[0];
    expect(messages[0]).toEqual({ role: 'system', content: JSON.stringify(WIREFRAME_GROUNDING) });
    expect(messages[messages.length - 1]).toEqual({ role: 'user', content: 'change the card label' });
    // The box stays open for the next turn (no transcript/history surface).
    expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull();
    expect(input.value).toBe('');
  });

  it('an explicitly named showable app overrides the default target (the turn grounds there, no chip)', async () => {
    const statusSpy = vi
      .spyOn(adapterBridge, 'llmChatWithStatus')
      .mockImplementation(() => Promise.resolve());
    const { getByTestId, queryByTestId } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));

    act(() => { requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true }); });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'open Mission Monitor' } });
    // Spec #3465 ST-3 — the chip is retired: the mention is visible only in the turn's grounding.
    expectCleanComposer(getByTestId(COMPANION_COMPOSER_TESTID));
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(statusSpy).toHaveBeenCalledTimes(1));
    const [messages] = statusSpy.mock.calls[0];
    expect(messages[0]).toEqual({ role: 'system', content: JSON.stringify(MISSION_GROUNDING) });
  });

  // ── Spec #3244 ST-4 — the per-turn injected pair + the typed R-2c signal ────

  it('#3244 ST-4 — a submit attaches the FRESH pair (image attachment + injection facts)', async () => {
    const statusSpy = vi
      .spyOn(adapterBridge, 'llmChatWithStatus')
      .mockImplementation(() => Promise.resolve());
    const { getByTestId, queryByTestId } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));

    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true });
    });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'new button' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(statusSpy).toHaveBeenCalledTimes(1));
    const [messages, options] = statusSpy.mock.calls[0];
    // The screenshot leg rides as the turn's single image attachment.
    expect(options.imageBase64).toBe('iVBORw0KGgo=');
    // The live receipt names the target and carries the AC-5 negative witness.
    expect(options.injection).toMatchObject({
      appId: 'wireframe',
      taught: false,
      perAppEntries: 0,
    });
    expect(options.injection.screenshotBytes).toBeGreaterThan(0);
    // The outline leg is ONE extra system message carrying the description.
    expect(messages.some((m: { content: string }) => m.content.includes('OUTLINE:'))).toBe(true);
    expect(
      messages.some((m: { content: string }) =>
        m.content.includes('DESCRIPTION: Wireframe is a test application.'),
      ),
    ).toBe(true);
  });

  it('#3244 ST-4 (R-2c) — an unproducible pair is a typed signal, never a blind turn', async () => {
    const statusSpy = vi
      .spyOn(adapterBridge, 'llmChatWithStatus')
      .mockImplementation(() => Promise.resolve());
    // The host capture yields nothing: the pair cannot be produced.
    vi.spyOn(adapterBridge, 'invoke').mockImplementation(async () => undefined);
    const { getByTestId, queryByTestId, container } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));

    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true });
    });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'new button' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() =>
      expect(container.textContent).toContain("I can't read Wireframe's screen right now"),
    );
    expect(statusSpy).not.toHaveBeenCalled();
  });

  // ── Spec #3564 ST-5 — the installed host window's snapshot-only turn ────────

  it('#3564 ST-5 — an installed-host-window turn carries the snapshot leg with NO image part (ABSENT key) and a screenshotBytes: 0 receipt', async () => {
    // The installed host window grants neither `installed_app_screen_rect` nor
    // `capture_target_region` (R-3.1). The bound installed turn's pair is the
    // snapshot leg with the empty-string screenshot sentinel, and
    // `screenTurnExtras` OMITS `imageBase64` (never an empty image part, G-413).
    vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue('installed-qa3564-relay');
    resetHostingWebviewIdForTests();
    recordInstalledApp({
      id: 'qa3564-relay',
      displayName: 'QA3564 Relay',
      description: 'Runs in its own window.',
      version: '1.0.0',
      enginesFredo: '>=0.0.0',
      installedAt: '2026-01-01T00:00:00Z',
      windowLabel: 'installed-qa3564-relay',
      state: 'working',
      capabilities: { appId: 'qa3564-relay', declared: [], highRisk: [], consented: [] },
    });
    const binding = { appId: 'qa3564-relay', hostingId: 'installed-qa3564-relay' } as const;
    gatherRows.rows = [
      {
        hostingId: binding.hostingId,
        appId: binding.appId,
        snapshot: {
          appId: binding.appId,
          components: [
            { ref: 'relay-note', component: 'application', label: 'Note', value: 'alpha', actions: [] },
          ],
        },
      },
    ];
    const invoked: string[] = [];
    vi.spyOn(adapterBridge, 'invoke').mockImplementation(async (command: string) => {
      invoked.push(command);
      if (command === 'capture_target_region') return 'iVBORw0KGgo=';
      return undefined;
    });
    const statusSpy = vi
      .spyOn(adapterBridge, 'llmChatWithStatus')
      .mockImplementation(() => Promise.resolve());

    // Spec #3572 ST-3 — the installed-origin bound turn awaits the bounded
    // installed app-mode read (`readInstalledAppMode`, 4000 ms backstop) BEFORE the
    // app-mode query. jsdom has no host, so answer the shipped installed-agent
    // request with a synthetic reply carrying NO `appMode` key (the honest-absent
    // declaration): the read settles at once as "no app mode" and the ST-5 turn
    // proceeds on its existing wire.
    const installedRequests: Array<{ requestId: string; appId: string }> = [];
    const replyHandlers = new Map<string, (payload: unknown) => void>();
    adapterBridge.setListen(async <T,>(event: string, handler: (payload: T) => void) => {
      replyHandlers.set(event, handler as (payload: unknown) => void);
      return () => {
        replyHandlers.delete(event);
      };
    });
    adapterBridge.setEmit(async (event: string, payload?: unknown) => {
      if (event !== INSTALLED_SNAPSHOT_REQUEST_EVENT) return;
      const request = payload as { requestId: string; appId: string };
      installedRequests.push(request);
      // Answer on the next microtask: the read registers its reply listener a
      // microtask after `listen()` resolves, before it emits the request.
      queueMicrotask(() => {
        replyHandlers.get(INSTALLED_SNAPSHOT_REPLY_EVENT)?.({
          requestId: request.requestId,
          ok: true,
        });
      });
    });

    const { getByTestId, queryByTestId } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));

    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'qa3564-relay', focus: true });
    });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());
    act(() => {
      hydrateCompanionBinding(binding);
    });

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'what is on screen' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(statusSpy).toHaveBeenCalledTimes(1));
    const [, options] = statusSpy.mock.calls[0];
    // The ABSENT-key rule: no image part at all (not even an empty string).
    expect(Object.prototype.hasOwnProperty.call(options, 'imageBase64')).toBe(false);
    // The receipt carries the snapshot leg and the zero-byte screenshot facts.
    expect(options.injection).toMatchObject({
      appId: 'qa3564-relay',
      structuredLegSource: 'snapshot',
      snapshotComponentCount: 1,
      fellBackForAppId: '',
      boundHostingId: 'installed-qa3564-relay',
    });
    expect(options.injection?.screenshotBytes).toBe(0);
    expect(options.injection?.screenshotDigest).toBe(contentDigest(''));
    expect(options.injection?.snapshotBytes).toBeGreaterThan(0);
    expect(options.injection?.snapshotDigest).not.toBe('');
    // Spec #3572 ST-3 — the awaited installed app-mode read WAS requested for the
    // bound app, and its honest-absent reply (no `appMode` key) still yields the
    // no-app-mode turn: no `appMode` key on the ask options (G-413).
    expect(installedRequests).toEqual([
      { requestId: expect.any(String), appId: 'qa3564-relay' },
    ]);
    expect(Object.prototype.hasOwnProperty.call(options, 'appMode')).toBe(false);
    // ZERO capture invokes: the two capture commands were never called (other
    // boot-time commands on the same invoke stub are irrelevant to this claim).
    expect(
      invoked.filter(
        (command) => command === 'installed_app_screen_rect' || command === 'capture_target_region',
      ),
    ).toEqual([]);
  });

  it('an empty submit is a no-op and keeps focus in the input', async () => {
    const statusSpy = vi
      .spyOn(adapterBridge, 'llmChatWithStatus')
      .mockImplementation(() => Promise.resolve());
    const { getByTestId, queryByTestId } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));
    act(() => { requestCompanionComposerOpen({ source: 'keyboard', appId: 'wireframe', focus: true }); });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });

    expect(statusSpy).not.toHaveBeenCalled();
    expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('renders the clean composer (no removed claim text) when no app is in front of Fredo', async () => {
    resetWindowStoreForTests();
    const { getByTestId, queryByTestId } = renderWithChakra(
      <CompanionProvider>
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));
    act(() => { requestCompanionComposerOpen({ source: 'teleport', focus: true }); });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());
    const root = getByTestId(COMPANION_COMPOSER_TESTID);
    expectCleanComposer(root);
    expect(root.textContent ?? '').not.toContain('No app in front of Fredo');
    expect(root.getAttribute('data-composer-box')).toBe('400x64');
  });
});

describe('the clean composer structure (spec #3465 ST-3, revising #3285)', () => {
  it('keeps only the field + Send + Close in the input row (no context row, no chip)', async () => {
    const { getByTestId, queryByTestId } = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));
    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true });
    });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());

    const root = getByTestId(COMPANION_COMPOSER_TESTID);
    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID);
    const send = getByTestId(COMPANION_COMPOSER_SUBMIT_TESTID);
    const close = getByTestId(COMPANION_COMPOSER_DISMISS_TESTID);

    // One child: the input row, holding ONLY the field + the two 28 px controls.
    expect(root.children).toHaveLength(1);
    const inputRow = root.firstElementChild as HTMLElement;
    expect(inputRow).toContainElement(input);
    expect(inputRow).toContainElement(send);
    expect(inputRow).toContainElement(close);
    expect(Array.from(inputRow.querySelectorAll<HTMLElement>('textarea, button'))).toEqual([
      input,
      send,
      close,
    ]);
    expectCleanComposer(root);
  });
});

// ── Spec #3465 ST-3-R3 (round 2) — the card elevation uses the semantic token ──
//
// F-3 / Q-20: the card passed `boxShadow="dialog"`, which Chakra emits as the
// invalid declaration `box-shadow: dialog` (dropped by the browser → computed
// `none` in both themes). The theme registers the semantic token under the key
// `shadow.dialog` (`app/theme/system.ts` → `var(--shadow-dialog)`), the same key
// the shipped dialog surfaces use. jsdom does not evaluate the app system's
// semantic tokens (renderWithChakra mounts the base test system), so this pin
// asserts the two halves of the resolution over the source: the card's emitted
// prop is the token key, and the token key resolves to the CSS variable.

const COMPOSER_SOURCE_PATH = 'src/shared/components/companion/CompanionComposer.tsx';
const THEME_SYSTEM_SOURCE_PATH = 'src/app/theme/system.ts';

/** vitest runs with cwd = apps/ui (the package root) — same pattern as the shipped source pins. */
function readComposerSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

describe('#3465 ST-3-R3 (F-3 / Q-20) — the composer card elevation is the shadow.dialog token', () => {
  it('the card Box emits boxShadow="shadow.dialog" — never the bare literal "dialog"', () => {
    const source = readComposerSource(COMPOSER_SOURCE_PATH);
    // Non-vacuity: locate the ONE card root Box (`role="group"` + `bg="bg.surface"`).
    const cardOpens = source.match(/<Box\b[^>]*\brole="group"[^>]*\bbg="bg\.surface"[^>]*>/g) ?? [];
    expect(cardOpens).toHaveLength(1);
    const card = cardOpens[0];
    expect(card).toContain('data-testid={COMPANION_COMPOSER_TESTID}');
    expect(card).toContain('boxShadow="shadow.dialog"');
    // The defect's bare literal must not satisfy the pin, in string or expression form.
    expect(card).not.toMatch(/boxShadow=["']dialog["']/);
    expect(card).not.toMatch(/boxShadow=\{\s*["']dialog["']\s*\}/);
  });

  it('the shadow.dialog semantic token resolves to var(--shadow-dialog) in the app theme', () => {
    const systemSource = readComposerSource(THEME_SYSTEM_SOURCE_PATH);
    expect(systemSource).toMatch(
      /['"]shadow\.dialog['"]\s*:\s*\{\s*value:\s*['"]var\(--shadow-dialog\)['"]\s*\}/,
    );
  });
});

// ── Spec #3293 ST-3 — the ONE precedence (the resolver the submit path uses) ──

const GEOMETRY_TARGET: CompanionTurnTarget = {
  appId: 'wireframe',
  appName: 'Wireframe',
  grounding: WIREFRAME_GROUNDING,
  explicit: false,
};

const WHOLE_MONITOR = { appId: 'mission-monitor', hostingId: 'app-mission-monitor' } as const;
const PARTIAL_MONITOR = { appId: 'mission-monitor', hostingId: '' } as const;

function boundSnapshot(appId: string) {
  return {
    hostingId: `app-${appId}`,
    appId,
    snapshot: {
      appId,
      components: [{ ref: `${appId}-card`, component: 'application', label: 'Card', value: '', actions: [] }],
    },
  };
}

describe('#3293 ST-3 — resolveComposerAddressee (the ONE precedence, C-4)', () => {
  it('a mention wins for THIS turn (the binding is not consulted)', () => {
    const addressee = resolveComposerAddressee('open Mission Monitor', GEOMETRY_TARGET, WHOLE_MONITOR);
    expect(addressee.source).toBe('mention');
    expect(addressee.appId).toBe('mission-monitor');
  });

  it('a WHOLE binding outranks the geometry default', () => {
    const addressee = resolveComposerAddressee('', GEOMETRY_TARGET, WHOLE_MONITOR);
    expect(addressee).toEqual({
      source: 'binding',
      appId: 'mission-monitor',
      binding: WHOLE_MONITOR,
    });
  });

  it('a PARTIAL binding routes to the partial branch (never the geometry default)', () => {
    const addressee = resolveComposerAddressee('', GEOMETRY_TARGET, PARTIAL_MONITOR);
    expect(addressee.source).toBe('partialBinding');
    expect(addressee.appId).toBe('mission-monitor');
  });

  it('no binding falls through to the geometry default', () => {
    const addressee = resolveComposerAddressee('', GEOMETRY_TARGET, null);
    expect(addressee).toEqual({
      source: 'geometry',
      appId: 'wireframe',
      appName: 'Wireframe',
    });
  });

  it('a blank-text mention match never fires (only real text names an app)', () => {
    expect(resolveComposerAddressee('   ', GEOMETRY_TARGET, WHOLE_MONITOR).source).toBe('binding');
  });
});

describe('#3293 ST-3 — the CLEAN composer under every binding state (the submit still grounds, no badge)', () => {
  async function openComposer() {
    const view = renderWithChakra(
      <CompanionProvider>
        <AppRoot />
        <OverlayHarness />
      </CompanionProvider>,
    );
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));
    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true });
    });
    await waitFor(() => expect(view.queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());
    return view;
  }

  it('renders NO bound badge while no whole binding exists (unbound, partial, pre-hydration)', async () => {
    const { getByTestId } = await openComposer();
    expectCleanComposer(getByTestId(COMPANION_COMPOSER_TESTID));

    // A PARTIAL binding still renders no badge, no hook and no claim text.
    act(() => {
      hydrateCompanionBinding(PARTIAL_MONITOR);
    });
    expectCleanComposer(getByTestId(COMPANION_COMPOSER_TESTID));
    expect(getByTestId(COMPANION_COMPOSER_TESTID).textContent ?? '').not.toContain('Mission Monitor');
  });

  it('renders NO bound badge while a WHOLE binding exists — the binding is still mirrored for the turn', async () => {
    const { getByTestId } = await openComposer();
    act(() => {
      hydrateCompanionBinding(WHOLE_MONITOR);
    });
    expect(readCompanionBinding()).toEqual(WHOLE_MONITOR);
    expectCleanComposer(getByTestId(COMPANION_COMPOSER_TESTID));
    expect(getByTestId(COMPANION_COMPOSER_TESTID).textContent ?? '').not.toContain('Mission Monitor');
  });

  it('D-1: the TURN grounds in the BOUND app — the retired chip has no replacement claim text', async () => {
    gatherRows.rows = [boundSnapshot('mission-monitor')];
    let settle: (() => void) | null = null;
    const statusSpy = vi
      .spyOn(adapterBridge, 'llmChatWithStatus')
      .mockImplementation(async (_messages, _options, onToken, onDone) => {
        settle = () => {
          onToken('ok');
          onDone();
        };
      });
    const { getByTestId } = await openComposer();
    act(() => {
      hydrateCompanionBinding(WHOLE_MONITOR);
    });

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'change the card' } });
    expectCleanComposer(getByTestId(COMPANION_COMPOSER_TESTID));
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(statusSpy).toHaveBeenCalledTimes(1));
    const [, options] = statusSpy.mock.calls[0];
    // The TURN grounded in the BOUND app (not the geometry default `wireframe`).
    expect(options.injection).toMatchObject({ appId: 'mission-monitor' });

    // The receipt: cleared at send, stamped at settle with the turn's own fact.
    const surface = getByTestId('fredo-companion-surface');
    expect(surface.getAttribute(COMPANION_GROUNDED_APP_ATTR)).toBeNull();
    expect(settle).not.toBeNull();
    act(() => settle?.());
    await waitFor(() =>
      expect(surface.getAttribute(COMPANION_GROUNDED_APP_ATTR)).toBe('mission-monitor'),
    );
  });

  it('R-4.3: an explicit mention grounds THAT turn in the named app and leaves the binding', async () => {
    const statusSpy = vi
      .spyOn(adapterBridge, 'llmChatWithStatus')
      .mockImplementation(() => Promise.resolve());
    const { getByTestId } = await openComposer();
    act(() => {
      hydrateCompanionBinding(WHOLE_MONITOR);
    });

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'open Wireframe' } });
    expectCleanComposer(getByTestId(COMPANION_COMPOSER_TESTID));
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(statusSpy).toHaveBeenCalledTimes(1));
    const [, options] = statusSpy.mock.calls[0];
    expect(options.injection).toMatchObject({ appId: 'wireframe' });
    // A one-off mention NEVER mutates the sticky binding.
    expect(readCompanionBinding()).toEqual(WHOLE_MONITOR);
  });

  it('R-4.6: a PARTIAL binding is refused before any read, and the sentence names the app', async () => {
    const statusSpy = vi
      .spyOn(adapterBridge, 'llmChatWithStatus')
      .mockImplementation(() => Promise.resolve());
    const { getByTestId } = await openComposer();
    act(() => {
      hydrateCompanionBinding(PARTIAL_MONITOR);
    });

    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'change the card' } });
    expectCleanComposer(getByTestId(COMPANION_COMPOSER_TESTID));
    fireEvent.keyDown(input, { key: 'Enter' });

    // The SAME bound call refuses it: the sentence names the app the turn aimed at.
    await waitFor(() =>
      expect(getByTestId('fredo-companion-surface').textContent).toContain(
        boundTargetPartialReply('Mission Monitor'),
      ),
    );
    expect(statusSpy).not.toHaveBeenCalled();
  });
});

// ── Spec #3293 ST-3 round 3 (P-3 / F-17) ─────────────────────────────────────
// The composer keeps the text on a non-accepted turn (P-3).

function renderComposerDirect(
  over: { target?: CompanionTurnTarget; onSubmit?: CompanionComposerProps['onSubmit'] } = {},
) {
  return renderWithChakra(
    <CompanionComposer
      surface="overlay"
      focusNonce={0}
      avatarRect={{ left: 400, top: 400, right: 480, bottom: 480, width: 80, height: 80 }}
      avoidRect={null}
      viewport={{ width: 1024, height: 768 }}
      target={over.target ?? GEOMETRY_TARGET}
      onSubmit={over.onSubmit ?? vi.fn()}
      onDismiss={vi.fn()}
    />,
  );
}

describe('#3293 ST-3 round 3 — a non-accepted turn keeps the composer text (P-3)', () => {
  it('a REJECTED result restores the typed text (never a silent clear)', async () => {
    const onSubmit = vi.fn(() => ({ outcome: 'rejected' as const }));
    const { getByTestId } = renderComposerDirect({ onSubmit });
    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'change the card label' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // Pre-fix the composer cleared unconditionally and the text was LOST; the
    // restore is the "the bar keeps the text" half of REQ-8.
    await waitFor(() => expect(input.value).toBe('change the card label'));
    expect(onSubmit).toHaveBeenCalledWith('change the card label');
  });

  it('a rejected PROMISE result also restores the text (the async guard path)', async () => {
    const onSubmit = vi.fn(async () => ({ outcome: 'rejected' as const }));
    const { getByTestId } = renderComposerDirect({ onSubmit });
    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'read the mission board' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(input.value).toBe('read the mission board'));
  });

  it('a DISPATCHED result clears the field (unchanged — the green-green control)', async () => {
    const onSubmit = vi.fn(() => ({ outcome: 'dispatched' as const }));
    const { getByTestId } = renderComposerDirect({ onSubmit });
    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'open Wireframe' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(input.value).toBe('');
  });

  it('text the user typed after a rejected send is NEVER clobbered by the restore', async () => {
    // The restore runs ONLY when the field is still empty; a user who typed while
    // the async guard was deciding keeps their new text.
    let settle: ((r: { outcome: 'rejected' }) => void) | null = null;
    const onSubmit = vi.fn(
      () =>
        new Promise<{ outcome: 'rejected' }>((resolve) => {
          settle = resolve;
        }),
    );
    const { getByTestId } = renderComposerDirect({ onSubmit });
    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'original text' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // The user types fresh text before the rejection resolves.
    fireEvent.change(input, { target: { value: 'brand new text' } });
    await act(async () => {
      settle?.({ outcome: 'rejected' });
    });
    expect(input.value).toBe('brand new text');
  });
});

describe('#3293 ST-3 round 3 — the F-17 product half under the clean composer: no badge, no raw id', () => {
  function installedEntry(over: Partial<InstalledAppEntry> = {}): InstalledAppEntry {
    return {
      id: 'dev.example.tools',
      displayName: 'Example Tools',
      version: '1.2.0',
      enginesFredo: '^0.1.0',
      installedAt: '2026-01-01T00:00:00Z',
      windowLabel: 'installed-dev.example.tools',
      state: 'working',
      capabilities: { appId: 'dev.example.tools', declared: [], highRisk: [], consented: [] },
      ...over,
    };
  }

  it('renders NO bound badge and neither the raw installed id nor the display name as claim text', async () => {
    // The store is the per-webview display-name source; populate it via the SAME
    // writer the settings pane uses (`recordInstalledApp`).
    recordInstalledApp(installedEntry());
    const { getByTestId } = renderComposerDirect();
    act(() => {
      hydrateCompanionBinding({
        appId: 'dev.example.tools',
        hostingId: 'installed-dev.example.tools',
      });
    });
    // Non-vacuity: the binding itself IS hydrated and readable by the turn path.
    expect(readCompanionBinding()?.appId).toBe('dev.example.tools');
    const root = getByTestId(COMPANION_COMPOSER_TESTID);
    expectCleanComposer(root);
    const text = root.textContent ?? '';
    expect(text).not.toContain('dev.example.tools');
    expect(text).not.toContain('Example Tools');
  });
});

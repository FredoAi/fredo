/**
 * Spec #3293 round 2 (ITEM 1) — the submit path is BOUNDED and never dies silently.
 *
 * # The invariant these pins exist for
 *
 * **No `await` on the submit path may lack a timeout or a guaranteed-settling
 * branch.** A promise that can stay pending is a hang, and a hang on the common
 * path is worse than any acceptance-criterion miss: the composer has already
 * cleared the text, the reply surface stays empty, `ask()` never runs and no span
 * is written — the fault is invisible. A THROW and a PENDING promise are
 * indistinguishable to the user for the same reason.
 *
 * # The four controls (each MUST redden on the pre-fix tree)
 *
 *   1. a `companion_binding_get` that NEVER resolves → the turn still dispatches.
 *      The submit path reads the binding MIRROR synchronously; it must never wait
 *      for the host hydration.
 *   2. a capture seam that NEVER resolves → the submit settles with the typed
 *      screen-unavailable sentence at the bound (fake timers), never a hang.
 *   3. a capture seam that REJECTS → the same typed sentence, with the fault
 *      logged and NO unhandled rejection.
 *   4. a THROW inside the screen-context path (a broken app-agent source) → ONE
 *      typed sentence on the reply surface plus a console error, never silence.
 *
 * Every control asserts the reading on the PRODUCT surface (the reply text /
 * the dispatch), not on an internal flag: "it works now" is exactly how the
 * silent death shipped.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { CompanionEntity } from '@/shared/components/companion/CompanionEntity';
import { getActiveCompanionEntity } from '@/shared/components/companion/CompanionEntity';
import { FredoCompanion } from '@/shared/components/companion/FredoCompanion';
import {
  COMPANION_COMPOSER_INPUT_TESTID,
  COMPANION_COMPOSER_TESTID,
} from '@/shared/components/companion/CompanionComposer';
import { resetCompanionComposerBridgeForTests } from '@/shared/companion/composerBridge';
import { screenReadFaultReply } from '@/shared/app-intelligibility/boundTargetCopy';
import { CAPTURE_SEAM_TIMEOUT_MS } from '@/shared/app-intelligibility/captureTarget';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import { FredoApplicationClass } from '@/shared/classes/FredoApplicationClass';
import { registerAppAgent } from '@/shared/app-agent';
import { resetCompanionBindingForTests, readCompanionBinding } from '@/shared/companion/companionBindingStore';
import { resetCompanionGroundingForTests } from '@/shared/companion/grounding';
import { openWindow, resetWindowStoreForTests } from '@/shared/window-system/windowStore';
import { DevAdapter } from '@/app/adapters/DevAdapter';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { AVATAR_SM } from '@/shared/components/fredo-avatar/fredoAvatarSizes';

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

/** The one application these controls aim at. */
const APP_ID = 'wireframe';
const APP_NAME = 'Wireframe';

/** The shipped generic screen-unavailable sentence (the capture-unavailable family). */
const SCREEN_UNAVAILABLE = `I can't read ${APP_NAME}'s screen right now, so I won't guess. Open it and ask me again.`;

function fakeApp(id: string, name: string): FredoApplicationClass {
  return {
    id,
    name,
    description: `${name} is a test application.`,
    showable: true,
    icon: () => null,
    render: () => null,
  } as unknown as FredoApplicationClass;
}

// ── harnesses ────────────────────────────────────────────────────────────────

function AppRoot() {
  return <div data-testid="app-root" data-fredo-app-id={APP_ID} tabIndex={-1} />;
}

/** The home seat predicate (mirrors LauncherShell). */
function SeatSlot() {
  const { state } = useCompanion();
  if (!state.isVisible || state.isAway) return null;
  return <CompanionEntity surface="seat" />;
}

let statusSpy: ReturnType<typeof vi.spyOn>;
let consoleError: ReturnType<typeof vi.spyOn>;
let bindingGetCalls: number;

/** The dev adapter with a per-command override layered on top. */
function installInvoke(
  override: (command: string) => Promise<unknown> | undefined,
): void {
  const devAdapter = new DevAdapter();
  const base = devAdapter.invoke.bind(devAdapter);
  adapterBridge.setInvoke(async (command, args) => {
    if (command === 'companion_binding_get') bindingGetCalls += 1;
    const answered = override(command);
    if (answered !== undefined) return answered;
    return base(command, args);
  });
}

/**
 * Mount the SHIPPED tree (seat + host) and drive the shipped Ctrl+right-click
 * gesture to the away overlay, whose settle opens the one composer. The host is
 * mounted on purpose: its mount effect is what issues `companion_binding_get`,
 * so control 1's never-resolving hydration is REAL product code, not a test stub.
 */
async function mountAndOpenComposer(): Promise<void> {
  const view = renderWithChakra(
    <CompanionProvider>
      <AppRoot />
      <SeatSlot />
      <FredoCompanion />
    </CompanionProvider>,
  );
  await waitFor(() =>
    expect(view.container.querySelector('.fredo-companion-avatar')).not.toBeNull(),
  );
  await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('seat'));

  vi.useFakeTimers();
  // The shipped gesture: the out settle → the seat's teleport-in → TELEPORT, then
  // the overlay's own settle → the ONE composer open (the live choreography).
  // TIMER DISCIPLINE: assertions are made BETWEEN `act` flushes — `waitFor` polls
  // with timers, so it must never run while the fake clock is installed.
  act(() => {
    window.dispatchEvent(
      new MouseEvent('mousedown', { button: 2, ctrlKey: true, clientX: 520, clientY: 420 }),
    );
  });
  act(() => {
    vi.advanceTimersByTime(450);
  });
  expect(getActiveCompanionEntity()?.surface).toBe('overlay');
  act(() => {
    vi.advanceTimersByTime(450);
  });
  expect(
    view.container.querySelectorAll(`[data-testid="${COMPANION_COMPOSER_TESTID}"]`).length,
  ).toBe(1);
  vi.useRealTimers();
}

/** Type into the composer and submit it (the shipped Enter path). */
function submit(text: string): void {
  const input = document.querySelector<HTMLTextAreaElement>(
    `[data-testid="${COMPANION_COMPOSER_INPUT_TESTID}"]`,
  );
  if (input === null) throw new Error('composer input not mounted');
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

const bodyText = (): string => document.body.textContent ?? '';

beforeEach(() => {
  vi.restoreAllMocks();
  bindingGetCalls = 0;
  localStorage.clear();
  localStorage.setItem('Fredo_companion_visible', 'true');
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');

  resetApplicationRegistryForTests();
  resetCompanionComposerBridgeForTests();
  resetCompanionGroundingForTests();
  resetWindowStoreForTests();
  resetCompanionBindingForTests();

  registerApplication(fakeApp(APP_ID, APP_NAME));
  openWindow({ id: APP_ID, title: APP_NAME, icon: null, component: null });
  // A readable component source, so the structured leg resolves (a snapshot, not a
  // projection) — the controls are about the READ/await, not about leg precedence.
  registerAppAgent(APP_ID, {
    components: () => [{ ref: 'root', component: 'application', label: 'Root', value: '', actions: [] }],
  });

  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  statusSpy = vi
    .spyOn(adapterBridge, 'llmChatWithStatus')
    .mockImplementation(() => Promise.resolve());

  const devAdapter = new DevAdapter();
  adapterBridge.setLlmChat(devAdapter.llmChat.bind(devAdapter));
  adapterBridge.setLlmChatWithImage(devAdapter.llmChatWithImage.bind(devAdapter));
  adapterBridge.setListen(() => Promise.resolve(() => {}));
  installInvoke(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetApplicationRegistryForTests();
  resetCompanionComposerBridgeForTests();
  resetCompanionGroundingForTests();
  resetWindowStoreForTests();
  resetCompanionBindingForTests();
  localStorage.clear();
});

describe('#3293 round 2 (ITEM 1) — the submit path is bounded and never dies silently', () => {
  it('control 1: a companion_binding_get that NEVER resolves cannot park the turn — it still dispatches', async () => {
    // The seed promise stays PENDING for the whole test. The submit path reads the
    // mirror synchronously and must not depend on it.
    installInvoke((command) => {
      if (command === 'companion_binding_get') return new Promise<never>(() => {});
      if (command === 'capture_target_region') return Promise.resolve('iVBORw0KGgo=');
      return undefined;
    });

    await mountAndOpenComposer();

    // The host's mount hydration — the SAME bridge call `FredoCompanion` makes on
    // mount. It is issued explicitly here because that effect is gated on
    // `IS_TAURI` (jsdom is not Tauri; the live env runs it). The SUBMIT path is
    // what this control is about, and it is the shipped product path below.
    let settled = false;
    const seed = adapterBridge.invoke('companion_binding_get');
    void seed.finally(() => {
      settled = true;
    });
    await act(async () => {});
    expect(bindingGetCalls).toBe(1); // the seed WAS issued and is outstanding
    expect(readCompanionBinding()).toBeNull(); // …and has not hydrated the mirror

    submit('change the card label');

    await waitFor(() => expect(statusSpy).toHaveBeenCalledTimes(1));
    // The seed is STILL pending: the dispatch never waited for it (non-vacuity).
    expect(settled).toBe(false);
    expect(bodyText()).not.toContain(SCREEN_UNAVAILABLE);
  });

  it('control 2: a capture seam that NEVER resolves settles with the typed sentence at the bound', async () => {
    installInvoke((command) =>
      command === 'capture_target_region' ? new Promise<never>(() => {}) : undefined,
    );

    await mountAndOpenComposer();
    submit('new button');

    // The bound fires: the turn settles with the typed sentence, not a hang.
    vi.useFakeTimers();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CAPTURE_SEAM_TIMEOUT_MS);
    });
    vi.useRealTimers();

    await waitFor(() => expect(bodyText()).toContain(SCREEN_UNAVAILABLE));
    expect(statusSpy).not.toHaveBeenCalled();
  });

  it('control 3: a capture seam that REJECTS settles with the SAME typed sentence, no unhandled rejection', async () => {
    const fault = new Error('No monitor found containing (0, 0)');
    installInvoke((command) => {
      if (command !== 'capture_target_region') return undefined;
      return Promise.reject(fault);
    });

    await mountAndOpenComposer();
    submit('new button');

    await waitFor(() => expect(bodyText()).toContain(SCREEN_UNAVAILABLE));
    expect(statusSpy).not.toHaveBeenCalled();
    // The rejection was LOGGED with its own fault (the two modes are separable).
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('capture_target_region → REJECTED'),
      fault,
    );
  });

  it('control 4: a THROW in the screen-context path surfaces ONE typed sentence + a log, never silence', async () => {
    // A broken app-agent source: the structured-leg read throws inside the async
    // screen-context chain, which used to become an unhandled rejection.
    registerAppAgent(APP_ID, {
      components: () => {
        throw new Error('agent source exploded');
      },
    });

    await mountAndOpenComposer();
    submit('new button');

    await waitFor(() => expect(bodyText()).toContain(screenReadFaultReply(APP_NAME)));
    // The fault itself is on the console — a silent catch-all would hide it.
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('screen-context turn failed before dispatch'),
      expect.any(Error),
    );
    expect(statusSpy).not.toHaveBeenCalled();
  });
});

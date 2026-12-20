/**
 * Spec #3502 ST-2 — the companion's fail-closed gates in the installed third-party
 * app HOST window (`isInstalledAppHostWindow()`).
 *
 * The `installed-<id>` window's named companion-host capability set grants neither
 * STT nor order-action commands, so the companion offers neither affordance
 * there — the SAME shipped treatment the overlay window has:
 *
 *   - the away composer gets `voiceUsable` false: no hold-to-speak promise (no
 *     `fredo-companion-composer-hint-sr` description, the input placeholder is
 *     the default instruction placeholder, never `Hold Space to speak`);
 *   - `OrderConfirmation` renders `null` — a pending confirmation request paints
 *     no `fredo-order-confirmation` dialog.
 *
 * Every built-in window (`main`, `app-foo`, `terminal`, `doom`) keeps both gates
 * UNCHANGED (voice per the persisted setting, the confirmation rendered), and the
 * overlay label keeps its shipped treatment. The built-in/overlay rows are the
 * non-vacuity controls: the setting IS enabled and the request IS published, so a
 * gate that was applied to everything would redden them.
 */

import React, { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';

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

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { CompanionEntity } from '@/shared/components/companion';
import { getActiveCompanionEntity } from '@/shared/components/companion/CompanionEntity';
import {
  COMPANION_COMPOSER_HINT_SR_TESTID,
  COMPANION_COMPOSER_HOLD_PROMISE,
  COMPANION_COMPOSER_INPUT_TESTID,
  COMPANION_COMPOSER_PLACEHOLDER,
  COMPANION_COMPOSER_TESTID,
} from '@/shared/components/companion/CompanionComposer';
import { ORDER_CONFIRMATION_TESTID } from '@/shared/components/companion/OrderConfirmation';
import {
  requestOrderConfirmation,
  resetOrderFlightForTests,
} from '@/shared/order/orderFlight';
import type { OrderInvocation } from '@/shared/order/orderActions';
import { buildOrderInvocation } from '@/shared/order/orderActions';
import { resetOrderSurfacesForTests } from '@/shared/order/actionRisk';
import { resetOrderGrantsForTests } from '@/shared/order/confirmGate';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import type { FredoApplicationClass } from '@/shared/classes';
import { openWindow, resetWindowStoreForTests } from '@/shared/window-system/windowStore';
import { DevAdapter } from '@/app/adapters/DevAdapter';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import { AVATAR_SM } from '@/shared/components/fredo-avatar/fredoAvatarSizes';
import { resetPlacementForTests } from '@/shared/placement/placementStore';
import { resetCompanionSpeechForTests } from '@/shared/companion/companionSpeech';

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

function fakeApp(id: string, name: string): FredoApplicationClass {
  return {
    id,
    name,
    description: `${name} is a test application.`,
    showable: true,
    icon: (() => null),
    render: () => null,
  } as unknown as FredoApplicationClass;
}

/** A provider already hosting the away overlay (no teleport choreography). */
function OverlayHarness() {
  const { state, setHosting, teleport, visibleLoaded } = useCompanion();
  useEffect(() => {
    if (!visibleLoaded || !state.isVisible || state.isAway) return;
    setHosting(true);
    teleport(500, 400);
  }, [visibleLoaded, state.isVisible, state.isAway, setHosting, teleport]);
  if (!state.isVisible || !state.isAway || !state.isHosting || state.isAutoHidden) return null;
  return <CompanionEntity surface="overlay" />;
}

/** The avatar-click opener — the REAL pointer path. */
let opener: { open: () => void; close: () => void } | null = null;

function OpenerProbe() {
  const { openComposer, closeComposer } = useCompanion();
  useEffect(() => {
    opener = { open: openComposer, close: closeComposer };
  }, [openComposer, closeComposer]);
  return null;
}

/** Exposes the provider's persisted voice setting so the gate rows can prove it is ON. */
const voiceProbe: { value: boolean } = { value: false };

function VoiceProbe() {
  const { voiceEnabled } = useCompanion();
  useEffect(() => {
    voiceProbe.value = voiceEnabled;
  }, [voiceEnabled]);
  return null;
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.restoreAllMocks();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  localStorage.clear();
  localStorage.setItem('Fredo_companion_visible', 'true');
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
  // Voice is ENABLED in every row — the gate, not the setting, is what must
  // remove the hold-to-speak promise in the host window.
  localStorage.setItem('Fredo_companion_voice_enabled', 'true');
  voiceProbe.value = false;

  resetApplicationRegistryForTests();
  resetPlacementForTests();
  resetOrderFlightForTests();
  resetOrderSurfacesForTests();
  resetOrderGrantsForTests();
  resetCompanionSpeechForTests();
  resetWindowStoreForTests();
  resetHostingWebviewIdForTests();
  opener = null;

  registerApplication(fakeApp('wireframe', 'Wireframe'));
  registerApplication(fakeApp('mission-monitor', 'Mission Monitor'));
  openWindow({ id: 'wireframe', title: 'Wireframe', icon: null, component: null });

  const devAdapter = new DevAdapter();
  adapterBridge.setInvoke(devAdapter.invoke.bind(devAdapter));
  adapterBridge.setLlmChat(devAdapter.llmChat.bind(devAdapter));
  adapterBridge.setLlmChatWithImage(devAdapter.llmChatWithImage.bind(devAdapter));
  adapterBridge.setLlmChatWithStatus(devAdapter.llmChatWithStatus.bind(devAdapter));
  adapterBridge.setListen(() => Promise.resolve(() => {}));
  // get_setting resolves `undefined` → settingsService falls back to the
  // localStorage shadow, so the voice-enabled key above is the loaded value.
  vi.spyOn(adapterBridge, 'invoke').mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  adapterBridge.setWindowLabel(undefined);
  resetHostingWebviewIdForTests();
  resetApplicationRegistryForTests();
  resetPlacementForTests();
  resetOrderFlightForTests();
  resetOrderSurfacesForTests();
  resetOrderGrantsForTests();
  resetCompanionSpeechForTests();
  resetWindowStoreForTests();
  localStorage.clear();
});

async function mountOverlay(label: string) {
  adapterBridge.setWindowLabel(() => label);
  resetHostingWebviewIdForTests();
  const view = renderWithChakra(
    <CompanionProvider>
      <OpenerProbe />
      <VoiceProbe />
      <OverlayHarness />
    </CompanionProvider>,
  );
  await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));
  await waitFor(() => expect(voiceProbe.value).toBe(true));
  return view;
}

async function openComposer(queryAllByTestId: (id: string) => HTMLElement[]) {
  act(() => {
    opener?.open();
  });
  await waitFor(() => expect(queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(1));
}

function composerInput(container: HTMLElement): HTMLElement {
  const input = container.querySelector<HTMLElement>(
    `[data-testid="${COMPANION_COMPOSER_INPUT_TESTID}"]`,
  );
  expect(input).not.toBeNull();
  return input as HTMLElement;
}

function requestConfirmation(): void {
  const invocation = buildOrderInvocation('wireframe', 'wireframe.element.fill', {
    elementId: 'e1',
    fill: 'accent',
  }) as OrderInvocation;
  act(() => {
    requestOrderConfirmation({
      invocation,
      label: 'Fill element',
      appName: 'Wireframe',
      run: null,
    } as never);
  });
}

const BUILT_IN_LABELS = ['main', 'app-foo', 'terminal', 'doom'] as const;

describe('the installed-app host window fails closed on the voice promise and the order confirmation', () => {
  it('installed-qa3147-valid: voiceUsable false (no hold-to-speak promise) and OrderConfirmation renders null', async () => {
    const { container, queryAllByTestId } = await mountOverlay('installed-qa3147-valid');

    await openComposer(queryAllByTestId);

    // The setting is ON (non-vacuity) — the gate removes the promise.
    expect(voiceProbe.value).toBe(true);
    expect(container.querySelector(`[data-testid="${COMPANION_COMPOSER_HINT_SR_TESTID}"]`)).toBeNull();
    expect(composerInput(container).getAttribute('placeholder')).toBe(
      COMPANION_COMPOSER_PLACEHOLDER,
    );
    expect(composerInput(container).getAttribute('placeholder')).not.toBe(
      COMPANION_COMPOSER_HOLD_PROMISE,
    );
    expect(container.textContent ?? '').not.toContain(COMPANION_COMPOSER_HOLD_PROMISE);

    // The entity is mounted (its confirmation-request listener is subscribed), so
    // the absence of the dialog below is the gate, not an unmounted tree.
    expect(getActiveCompanionEntity()).not.toBeNull();

    requestConfirmation();
    await act(async () => {});

    expect(document.querySelector(`[data-testid="${ORDER_CONFIRMATION_TESTID}"]`)).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe.each(BUILT_IN_LABELS)(
  'built-in window %s keeps both gates unchanged (non-vacuity controls)',
  (label) => {
    it(`${label}: the hold-to-speak promise is offered and the order confirmation renders`, async () => {
      const { container, queryAllByTestId } = await mountOverlay(label);

      await openComposer(queryAllByTestId);

      expect(voiceProbe.value).toBe(true);
      const hint = container.querySelector(`[data-testid="${COMPANION_COMPOSER_HINT_SR_TESTID}"]`);
      expect(hint).not.toBeNull();
      expect(hint?.textContent).toBe(COMPANION_COMPOSER_HOLD_PROMISE);
      expect(composerInput(container).getAttribute('placeholder')).toBe(
        COMPANION_COMPOSER_HOLD_PROMISE,
      );

      requestConfirmation();
      await waitFor(() =>
        expect(
          document.querySelector(`[data-testid="${ORDER_CONFIRMATION_TESTID}"]`),
        ).not.toBeNull(),
      );
      expect(consoleError).not.toHaveBeenCalled();
    });
  },
);

describe('the overlay label keeps its shipped fail-closed treatment', () => {
  it('companion-overlay: no hold-to-speak promise and no order confirmation', async () => {
    const { container, queryAllByTestId } = await mountOverlay('companion-overlay');

    await openComposer(queryAllByTestId);

    expect(voiceProbe.value).toBe(true);
    expect(container.querySelector(`[data-testid="${COMPANION_COMPOSER_HINT_SR_TESTID}"]`)).toBeNull();
    expect(composerInput(container).getAttribute('placeholder')).toBe(
      COMPANION_COMPOSER_PLACEHOLDER,
    );

    requestConfirmation();
    await act(async () => {});

    expect(document.querySelector(`[data-testid="${ORDER_CONFIRMATION_TESTID}"]`)).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });
});

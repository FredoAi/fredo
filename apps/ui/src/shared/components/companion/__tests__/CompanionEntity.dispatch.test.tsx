/**
 * Spec #2892 ST-4 — CompanionEntity: truth split, grace wiring, acceptance,
 * queue, interrupt.
 *
 * PRODUCT-UNIT PINS for the core fix (the live legs are the tester's):
 *
 *   REQ-3  — `replyInFlight` is true iff a generation is genuinely in flight and
 *            clears at EVERY terminal path (onDone / onError / watchdog /
 *            pushed-skill settle), even with the pointer resting on the bubble.
 *   AC4    — a completed reply held by the pointer keeps `isInUse` true while
 *            `replyInFlight` stays false (the read-hold never enters the flag).
 *   REQ-5  — a send while generating under the persisted `queue` disposition is
 *            accepted with `{ outcome: 'queued', queuePosition, queueId }`, is
 *            mirrored to `queuedSendCount`, and is auto-dispatched FIFO on the
 *            next settle, exactly once.
 *   REQ-6  — the FIFO dequeues synchronously before its generation starts; each
 *            queued message produces exactly one generation.
 *   REQ-7  — `interrupt` supersedes the in-flight generation logically (its late
 *            callbacks and pending hold timer are invalidated) and dispatches
 *            the new message as the current generation.
 *   REQ-8  — `ask`/`askActiveCompanion` return the typed `CompanionSendResult`;
 *            `rejected` (teleport owns the entity) and no-entity are non-accepting.
 *   Defect — a superseded generation's 5 s happy-hold timer can never clear a
 *            newer generation (generation guard + `clearTimer()`).
 */

import React, { createRef, useEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  CompanionProvider,
  COMPANION_SEND_DURING_REPLY_KEY,
  useCompanion,
} from '@/shared/contexts/CompanionContext';
import {
  askActiveCompanion,
  askActiveCompanionWithAudio,
  CompanionEntity,
  FREDO_CHAT_PERSONA,
  FREDO_PERSONA,
  getActiveCompanionEntity,
} from '@/shared/components/companion/CompanionEntity';
import type { CompanionEntityHandle } from '@/shared/components/companion/CompanionEntity';
import type { CompanionSendResult } from '@/shared/components/companion/companionDispatch';
import { COMPANION_CAPABILITY_LIMITS } from '@/shared/companion/grounding';
import type { CompanionGrounding } from '@/shared/companion/grounding';
import { pushAppOpenReply } from '@/shared/components/companion/skillBridge';
import {
  COMPANION_COMPOSER_INPUT_TESTID,
  COMPANION_COMPOSER_TESTID,
} from '@/shared/components/companion/CompanionComposer';
import { resetCompanionComposerBridgeForTests } from '@/shared/companion/composerBridge';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import type { LlmChatWithStatusOptions, LlmMessage, LlmSkillCall } from '@/app/adapters/HostAdapter';
import * as companionDispatchModule from '@/shared/components/companion/companionDispatch';
import * as agentBridgeModule from '@/shared/app-agent/agentBridge';
import * as appAgentModule from '@/shared/app-agent';
import {
  INSTALLED_SNAPSHOT_REPLY_EVENT,
  INSTALLED_SNAPSHOT_REQUEST_EVENT,
  INSTALLED_SNAPSHOT_TIMEOUT_MS,
  registerAppAgent,
  resetInstalledAppModeForTests,
  type AppSnapshot,
} from '@/shared/app-agent';
import {
  readAppModeTurnData,
  registerAppMode,
  resetAppModeForTests,
  type AppModeContext,
} from '@/shared/app-agent/appMode';
import {
  HOSTING_GATHER_REPLY_EVENT,
  HOSTING_GATHER_REQUEST_EVENT,
  type HostingGatherRequest,
  type HostingGatherReply,
} from '@/shared/app-agent/hosting';
import { contentDigest, utf8ByteLength } from '@/shared/app-intelligibility/screenOutline';
import { buildOrderCatalogue, buildOrderCatalogueContext } from '@/shared/order/orderCatalogue';
import { registerOrderSurface, resetOrderSurfacesForTests } from '@/shared/order/actionRisk';
import { WIREFRAME_ORDER_SURFACE } from '@/shared/order/wireframeOrderSurface';
import { resetOrderFlightForTests } from '@/shared/order/orderFlight';
import { resetPlacementForTests } from '@/shared/placement/placementStore';
import { resetCompanionBindingForTests, hydrateCompanionBinding } from '@/shared/companion/companionBindingStore';
import { resetCompanionGroundingForTests } from '@/shared/companion/grounding';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import type { FredoApplicationClass } from '@/shared/classes/FredoApplicationClass';
import { openWindow, resetWindowStoreForTests } from '@/shared/window-system/windowStore';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import {
  recordInstalledApp,
  resetInstalledAppsStoreForTests,
} from '@/shared/installed-apps/store';
import type { InstalledAppEntry } from '@/shared/installed-apps/types';

// ── Module mocks (same shape as skillSettle.test.tsx) ─────────────────────────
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
            void _i; void _a; void _e; void _t;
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

// ── Harness ────────────────────────────────────────────────────────────────────
type CompanionApi = ReturnType<typeof useCompanion>;
let api: CompanionApi;

function ApiProbe() {
  api = useCompanion();
  return null;
}

type LlmDriver = {
  onToken: (token: string) => void;
  onDone: () => void;
  onSkillCall: (call: LlmSkillCall) => void;
  onError: (message: string) => void;
};

type Generation = { text: string; messages: LlmMessage[]; driver: LlmDriver };
let generations: Generation[] = [];

// #2897 ST-3 — the model-audio dispatch captures: the clip + the messages the
// entity handed to the audio transport (empty-content user turn = no transcript).
// #2903 ST-2 — plus the additive `onSkillCall` channel the skill-aware audio
// generation must be given.
type AudioDriver = {
  onToken: (token: string) => void;
  onDone: () => void;
  onError: (message: string) => void;
  onSkillCall: (call: LlmSkillCall) => void;
};
type AudioGeneration = { audioBase64: string; messages: LlmMessage[]; driver: AudioDriver };
let audioGenerations: AudioGeneration[] = [];

const lastAudioGen = (): AudioGeneration => audioGenerations[audioGenerations.length - 1];

const lastGen = (): Generation => generations[generations.length - 1];

const surfaceEl = (): HTMLElement => screen.getByTestId('fredo-companion-surface');
const surfaceText = (): string => surfaceEl().textContent ?? '';

const OPEN_APP_CALL: LlmSkillCall = { skill: 'open_app', arguments: { app: 'Mission Monitor' } };

async function mountEntity(seed: { sendDuringReply?: 'queue' | 'interrupt' } = {}) {
  localStorage.clear();
  if (seed.sendDuringReply) {
    localStorage.setItem(COMPANION_SEND_DURING_REPLY_KEY, seed.sendDuringReply);
  }
  const ref = createRef<CompanionEntityHandle>();
  const view = renderWithChakra(
    React.createElement(
      CompanionProvider,
      null,
      React.createElement(CompanionEntity, { ref, surface: 'seat' }),
      React.createElement(ApiProbe, null),
    ),
  );
  await waitFor(() => {
    expect(api.idleTimeoutSeconds).toBe(60);
    if (seed.sendDuringReply) expect(api.sendDuringReply).toBe(seed.sendDuringReply);
  });
  await act(async () => {});
  return { ref, view };
}

/** Call `ask` synchronously inside `act` and return its typed result. */
function askNow(ref: React.RefObject<CompanionEntityHandle>, text: string): CompanionSendResult {
  let result: CompanionSendResult | undefined;
  act(() => { result = ref.current?.ask(text); });
  return result as CompanionSendResult;
}

/** #3120 ST-3 — `ask` with grounding options, synchronously inside `act`. */
function askNowWith(
  ref: React.RefObject<CompanionEntityHandle>,
  text: string,
  options?: { context?: CompanionGrounding },
): CompanionSendResult {
  let result: CompanionSendResult | undefined;
  act(() => { result = ref.current?.ask(text, options); });
  return result as CompanionSendResult;
}

/**
 * #3151 ST-2 — a minimal wireframe-shaped grounding payload. Deliberately a
 * literal so the seam's assertion is about the EXACT object the caller hands
 * over, including array/object ordering in `JSON.stringify`.
 */
function makeContext(overrides: Partial<CompanionGrounding> = {}): CompanionGrounding {
  return {
    version: 1,
    appId: 'wireframe',
    appName: 'Wireframe',
    selection: { count: 1, kinds: ['element'], label: 'Rectangle', ids: ['el-1'] },
    dirty: true,
    ...overrides,
  };
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  generations = [];
  audioGenerations = [];
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  adapterBridge.setInvoke(async () => undefined);
  adapterBridge.setListen(() => Promise.resolve(() => {}));
  adapterBridge.setLlmChat(async (messages, onToken, onDone, onError) => {
    generations.push({
      text: 'joke',
      messages,
      driver: { onToken, onDone, onSkillCall: () => {}, onError: (m: string) => onError?.(m) },
    });
  });
  adapterBridge.setLlmChatWithSkills(async (messages, onToken, onDone, onSkillCall, onError) => {
    const last = messages[messages.length - 1] as { content: string };
    generations.push({
      text: last.content,
      messages,
      driver: { onToken, onDone, onSkillCall, onError: (m: string) => onError?.(m) },
    });
  });
  adapterBridge.setLlmChatWithAudio(
    async (messages, audioBase64, onToken, onDone, onError, onSkillCall) => {
      audioGenerations.push({
        audioBase64,
        messages,
        driver: {
          onToken,
          onDone,
          onError: (m: string) => onError?.(m),
          // #2903 ST-2 — the additive trailing skill channel (AFTER `onError`).
          onSkillCall: (c: LlmSkillCall) => onSkillCall?.(c),
        },
      });
    },
  );
  // #2918 ST-5 — the structured-status transport is now the ONE generation route
  // (joke / typed ask / dictation). It dispatches by request shape so the shipped
  // captures (`generations` text + `audioGenerations` clip) stay byte-identical;
  // every assertion below is unchanged.
  adapterBridge.setLlmChatWithStatus(
    async (messages, options, onToken, onDone, _onStatus, onSkillCall, onError) => {
      if (options.audioBase64 !== undefined) {
        audioGenerations.push({
          audioBase64: options.audioBase64,
          messages,
          driver: {
            onToken,
            onDone,
            onError: (m: string) => onError?.(m),
            onSkillCall: (c: LlmSkillCall) => onSkillCall?.(c),
          },
        });
        return;
      }
      if (options.offerSkills) {
        const last = messages[messages.length - 1] as { content: string };
        generations.push({
          text: last.content,
          messages,
          driver: {
            onToken,
            onDone,
            onSkillCall: (c: LlmSkillCall) => onSkillCall?.(c),
            onError: (m: string) => onError?.(m),
          },
        });
        return;
      }
      generations.push({
        text: 'joke',
        messages,
        driver: { onToken, onDone, onSkillCall: () => {}, onError: (m: string) => onError?.(m) },
      });
    },
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

// ── REQ-3 / AC4 — the truth split ──────────────────────────────────────────────

describe('#2892 ST-4 — replyInFlight truth vs isInUse read-hold', () => {
  it('reports replyInFlight true while streaming, false at onDone, while a held reply keeps isInUse true', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();
    expect(api.replyInFlight).toBe(false);

    const result = askNow(ref, 'hello');
    expect(result).toEqual({ outcome: 'dispatched' });
    expect(api.replyInFlight).toBe(true);

    act(() => { lastGen().driver.onToken('Hi there!'); });
    expect(api.replyInFlight).toBe(true);

    act(() => { lastGen().driver.onDone(); });
    expect(api.replyInFlight).toBe(false);
    expect(surfaceText()).toContain('Hi there!');

    // AC2/AC4 — hovering the completed reply never enters replyInFlight, and the
    // read-hold keeps `isInUse` true (idle auto-return stays suppressed).
    act(() => { fireEvent.pointerOver(surfaceEl()); });
    expect(api.replyInFlight).toBe(false);
    expect(api.state.isInUse).toBe(true);
  });

  it('clears replyInFlight on the error settle (llm-error + follow-up llm-done)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    askNow(ref, 'boom');
    expect(api.replyInFlight).toBe(true);

    act(() => { lastGen().driver.onError('the companion server returned HTTP 500'); });
    expect(api.replyInFlight).toBe(false);

    // The transport's follow-up llm-done must not re-open the flag.
    act(() => { lastGen().driver.onDone(); });
    expect(api.replyInFlight).toBe(false);
  });

  it('clears replyInFlight on the watchdog backstop', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    askNow(ref, 'stuck');
    expect(api.replyInFlight).toBe(true);

    act(() => { vi.advanceTimersByTime(15_000); });
    expect(api.replyInFlight).toBe(false);
  });

  it('clears replyInFlight on the pushed-skill settle path', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    askNow(ref, 'open Mission Monitor');
    act(() => { lastGen().driver.onSkillCall(OPEN_APP_CALL); });
    expect(api.replyInFlight).toBe(true);

    // The settle is DEFERRED while the skill reply is pending.
    act(() => { lastGen().driver.onDone(); });
    expect(api.replyInFlight).toBe(true);

    act(() => { pushAppOpenReply({ kind: 'success', text: 'Opening Mission Monitor' }); });
    expect(api.replyInFlight).toBe(false);
  });
});

// ── REQ-5/REQ-6 — acceptance + FIFO queue ──────────────────────────────────────

describe('#2892 ST-4 — send acceptance + FIFO queue', () => {
  it('returns dispatched when idle and starts the generation', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    const result = askNow(ref, 'alpha');
    expect(result).toEqual({ outcome: 'dispatched' });
    expect(generations.map((g) => g.text)).toEqual(['alpha']);
    expect(api.queuedSendCount).toBe(0);
  });

  it('queues while generating under the default disposition and mirrors queuedSendCount', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    expect(askNow(ref, 'alpha')).toEqual({ outcome: 'dispatched' });
    expect(api.replyInFlight).toBe(true);
    expect(api.queuedSendCount).toBe(0);

    const second = askNow(ref, 'beta');
    expect(second.outcome).toBe('queued');
    expect(second.queuePosition).toBe(1);
    expect(typeof second.queueId).toBe('string');
    expect((second.queueId as string).length).toBeGreaterThan(0);
    expect(api.queuedSendCount).toBe(1);

    const third = askNow(ref, 'gamma');
    expect(third.outcome).toBe('queued');
    expect(third.queuePosition).toBe(2);
    expect(third.queueId).not.toBe(second.queueId);
    expect(api.queuedSendCount).toBe(2);

    // No extra generation started while queueing.
    expect(generations.map((g) => g.text)).toEqual(['alpha']);
  });

  it('drains the FIFO on settle, dispatching each queued message exactly once', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    askNow(ref, 'alpha');
    askNow(ref, 'beta');
    askNow(ref, 'gamma');
    expect(generations.map((g) => g.text)).toEqual(['alpha']);
    expect(api.queuedSendCount).toBe(2);

    act(() => { lastGen().driver.onToken('reply alpha'); });
    act(() => { lastGen().driver.onDone(); });

    // beta dispatched exactly once, count decremented.
    expect(generations.map((g) => g.text)).toEqual(['alpha', 'beta']);
    expect(api.queuedSendCount).toBe(1);

    act(() => { lastGen().driver.onToken('reply beta'); });
    act(() => { lastGen().driver.onDone(); });

    expect(generations.map((g) => g.text)).toEqual(['alpha', 'beta', 'gamma']);
    expect(api.queuedSendCount).toBe(0);

    act(() => { lastGen().driver.onToken('reply gamma'); });
    act(() => { lastGen().driver.onDone(); });

    // The final settle does not dispatch anything twice.
    expect(generations.map((g) => g.text)).toEqual(['alpha', 'beta', 'gamma']);
    expect(api.queuedSendCount).toBe(0);
  });
});

// ── REQ-7 — interrupt + the declared defect fix ───────────────────────────────

describe('#2892 ST-4 — interrupt supersession + stale-timer guard', () => {
  it('interrupt disposition supersedes the in-flight generation and returns dispatched', async () => {
    const { ref } = await mountEntity({ sendDuringReply: 'interrupt' });
    vi.useFakeTimers();

    askNow(ref, 'first');
    expect(generations).toHaveLength(1);
    const firstDriver = lastGen().driver;
    act(() => { firstDriver.onToken('partial first'); });
    expect(surfaceText()).toContain('partial first');

    const result = askNow(ref, 'INTERRUPTED');
    expect(result).toEqual({ outcome: 'dispatched' });
    expect(generations).toHaveLength(2);
    expect(lastGen().text).toBe('INTERRUPTED');
    expect(api.queuedSendCount).toBe(0);

    // The superseded generation's late callbacks are invalidated.
    act(() => { firstDriver.onToken(' stale'); });
    expect(surfaceText()).not.toContain('stale');
    act(() => { firstDriver.onDone(); });
    expect(api.replyInFlight).toBe(true);

    act(() => { lastGen().driver.onToken('INTERRUPTED'); });
    act(() => { lastGen().driver.onDone(); });
    expect(surfaceText()).toContain('INTERRUPTED');
    expect(api.replyInFlight).toBe(false);
  });

  it('a superseded happy-hold timer cannot clear a newer generation (declared defect fix)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    askNow(ref, 'first');
    act(() => { lastGen().driver.onToken('first reply'); });
    act(() => { lastGen().driver.onDone(); });
    expect(surfaceText()).toContain('first reply');

    // A new send inside the first generation's 5 s happy hold owns the bubble.
    askNow(ref, 'second');
    act(() => { lastGen().driver.onToken('second reply'); });
    expect(surfaceText()).toContain('second reply');

    // Past the FIRST generation's deadline: the stale 5 s hold must not clear it.
    act(() => { vi.advanceTimersByTime(5000); });
    expect(surfaceText()).toContain('second reply');
    expect(api.replyInFlight).toBe(true);

    // Its OWN settle + hold clears it exactly as shipped.
    act(() => { lastGen().driver.onDone(); });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(surfaceText()).not.toContain('second reply');
  });

  it('completes an interrupt cleanly while a superseded hold timer is pending', async () => {
    const { ref } = await mountEntity({ sendDuringReply: 'interrupt' });
    vi.useFakeTimers();

    askNow(ref, 'first');
    act(() => { lastGen().driver.onToken('first reply'); });
    act(() => { lastGen().driver.onDone(); }); // arms a happy hold, then…
    askNow(ref, 'second'); // …a fresh send supersedes it (clearTimer + guard)

    act(() => { lastGen().driver.onToken('second reply'); });
    act(() => { lastGen().driver.onDone(); });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(surfaceText()).not.toContain('second reply');
    expect(consoleError).not.toHaveBeenCalled();
  });
});

// ── REQ-8 — result shape + no-entity + unmount ────────────────────────────────

describe('#2892 ST-4 — result shape, no-entity, unmount drop', () => {
  it('askActiveCompanion returns null with no entity and the typed result with one', async () => {
    expect(askActiveCompanion('x')).toBeNull();

    const { ref } = await mountEntity();
    vi.useFakeTimers();

    let result: CompanionSendResult | null = null;
    act(() => { result = askActiveCompanion('hello'); });
    expect(result).toEqual({ outcome: 'dispatched' });
    expect(ref.current).not.toBeNull();
  });

  it('returns rejected while a teleport owns the entity (never a silent drop)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    act(() => { ref.current?.teleportTo({ x: 10, y: 10 }); });
    const result = askNow(ref, 'hello');
    expect(result).toEqual({ outcome: 'rejected' });
    expect(generations).toHaveLength(0);
    expect(api.queuedSendCount).toBe(0);
  });

  it('drops the FIFO and clears the mirrored signals on unmount (cross-seat durability out of scope)', async () => {
    localStorage.clear();
    const ref = createRef<CompanionEntityHandle>();

    function Harness({ show }: { show: boolean }) {
      return React.createElement(
        CompanionProvider,
        null,
        show ? React.createElement(CompanionEntity, { ref, surface: 'seat' }) : null,
        React.createElement(ApiProbe, null),
      );
    }

    const view = renderWithChakra(React.createElement(Harness, { show: true }));
    await waitFor(() => { expect(api.idleTimeoutSeconds).toBe(60); });
    await act(async () => {});
    vi.useFakeTimers();

    askNow(ref, 'alpha');
    askNow(ref, 'beta');
    expect(api.queuedSendCount).toBe(1);
    expect(api.replyInFlight).toBe(true);

    act(() => { view.rerender(React.createElement(Harness, { show: false })); });
    expect(api.queuedSendCount).toBe(0);
    expect(api.replyInFlight).toBe(false);
    expect(askActiveCompanion('later')).toBeNull();
  });
});

// ── #2897 ST-3 — model-audio dispatch (REQ-5) ─────────────────────────────────

describe('#2897 ST-3 — model-audio dispatch (REQ-5)', () => {
  it('dispatches ONE audio generation (no transcript text) and streams the reply', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    let result: CompanionSendResult | undefined;
    act(() => { result = ref.current?.askWithAudio('UklGRg=='); });
    expect(result).toEqual({ outcome: 'dispatched' });
    expect(audioGenerations).toHaveLength(1);
    expect(audioGenerations[0].audioBase64).toBe('UklGRg==');

    // The clip IS the turn's input: the last user turn carries NO transcript text,
    // and the text channel is never used for an audio turn.
    const messages = audioGenerations[0].messages;
    const last = messages[messages.length - 1];
    expect(last.role).toBe('user');
    expect(last.content).toBe('');
    expect(generations).toHaveLength(0);
    expect(api.replyInFlight).toBe(true);

    act(() => { lastAudioGen().driver.onToken('Hi there!'); });
    act(() => { lastAudioGen().driver.onDone(); });
    expect(surfaceText()).toContain('Hi there!');
    expect(api.replyInFlight).toBe(false);
  });

  it('askActiveCompanionWithAudio returns null with no entity and dispatches with one', async () => {
    expect(askActiveCompanionWithAudio('QUJD')).toBeNull();

    await mountEntity();
    vi.useFakeTimers();

    let result: CompanionSendResult | null = null;
    act(() => { result = askActiveCompanionWithAudio('QUJD'); });
    expect(result).toEqual({ outcome: 'dispatched' });
    expect(audioGenerations).toHaveLength(1);
    expect(audioGenerations[0].audioBase64).toBe('QUJD');
  });

  it('supersedes an in-flight generation via the same interrupt path (never drops the clip)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    askNow(ref, 'first');
    expect(generations).toHaveLength(1);
    const firstDriver = lastGen().driver;
    act(() => { firstDriver.onToken('partial first'); });

    let result: CompanionSendResult | undefined;
    act(() => { result = ref.current?.askWithAudio('QUJD'); });
    expect(result).toEqual({ outcome: 'dispatched' });
    expect(audioGenerations).toHaveLength(1);
    // The superseded text generation's late callbacks are invalidated.
    act(() => { firstDriver.onToken(' stale'); });
    expect(surfaceText()).not.toContain('stale');
    expect(api.replyInFlight).toBe(true);

    act(() => { lastAudioGen().driver.onToken('audio reply'); });
    act(() => { lastAudioGen().driver.onDone(); });
    expect(surfaceText()).toContain('audio reply');
    expect(api.replyInFlight).toBe(false);
  });

  it('returns rejected while a teleport owns the entity (never a silent drop)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    act(() => { ref.current?.teleportTo({ x: 10, y: 10 }); });
    let result: CompanionSendResult | undefined;
    act(() => { result = ref.current?.askWithAudio('QUJD'); });
    expect(result).toEqual({ outcome: 'rejected' });
    expect(audioGenerations).toHaveLength(0);
  });
});

// ── #2903 ST-2/ST-2b — the audio generation is SKILL-AWARE (G-204) ─────────────
//
// The reported bug: the audio invoke had no `llm-skill-call` channel and
// `askWithAudio` started the generation with `withSkills = false`, so a validated
// selection was both unheard and its pushed deterministic reply discarded by the
// `generationUsesSkillsRef` gate — the bubble could settle on prose that claimed
// the action. These pins assert the generation is started skill-aware, that
// `onSkillCall` marks it pending and defers the settle, and that the pushed reply
// REPLACES the streamed prose (never a raw-prose success claim).

describe('#2903 ST-2 — model-audio generations are skill-aware', () => {
  const OPEN_SETTINGS: LlmSkillCall = { skill: 'open_app', arguments: { app: 'Settings' } };
  const liveRegion = () => screen.getByTestId('fredo-companion-live-region');

  it('starts a model-audio generation skill-aware: onSkillCall marks it pending and defers the settle (#2903)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    let result: CompanionSendResult | undefined;
    act(() => { result = ref.current?.askWithAudio('UklGRg=='); });
    expect(result).toEqual({ outcome: 'dispatched' });
    expect(audioGenerations).toHaveLength(1);
    expect(api.replyInFlight).toBe(true);

    // The audio transport carries the skill channel — the generation is skill-aware.
    expect(typeof lastAudioGen().driver.onSkillCall).toBe('function');

    // A validated selection marks the generation skill-pending…
    act(() => { lastAudioGen().driver.onSkillCall(OPEN_SETTINGS); });
    // …so the transport's `llm-done` must NOT settle it (the pushed reply or the
    // watchdog is the settle).
    act(() => { lastAudioGen().driver.onDone(); });
    expect(api.replyInFlight).toBe(true);

    // The pushed deterministic reply is the settle — admitted by the gate.
    act(() => { pushAppOpenReply({ kind: 'success', text: 'Opening Settings' }); });
    expect(api.replyInFlight).toBe(false);
  });

  it('applies the pushed deterministic reply to a model-audio generation and never settles on the streamed prose (#2903)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    act(() => { ref.current?.askWithAudio('UklGRg=='); });
    // The model streams a success-claiming sentence…
    act(() => { lastAudioGen().driver.onToken('I can certainly open Settings for you.'); });
    expect(surfaceText()).toContain('I can certainly open Settings for you.');

    // …then makes the validated selection (skill-pending) and the transport ends.
    act(() => { lastAudioGen().driver.onSkillCall(OPEN_SETTINGS); });
    act(() => { lastAudioGen().driver.onDone(); });
    expect(api.replyInFlight).toBe(true);
    expect(surfaceText()).toContain('I can certainly open Settings for you.');

    // The pushed deterministic reply REPLACES the prose and is the ONLY settle.
    act(() => { pushAppOpenReply({ kind: 'success', text: 'Opening Settings' }); });
    expect(api.replyInFlight).toBe(false);
    expect(surfaceText()).toContain('Opening Settings');
    expect(surfaceText()).not.toContain('I can certainly open Settings for you.');
    expect(liveRegion().textContent).toBe('Opening Settings');
  });
});

// ── #3120 ST-3 — companion grounding seam (re-pointed by #3151 ST-2) ──────────
//
// R-2.2: the caller hands the target app's current `CompanionGrounding` to the
// typed/voice turn. With `{ context }` the entity prepends EXACTLY ONE `system`
// message carrying `JSON.stringify(context)` before the existing
// FREDO_CHAT_PERSONA + user turn and adds NO transcript/history. Without a context
// the legacy array is byte-identical. The audio clip remains the turn's input (an
// empty user turn, never a transcript). The engine's `ContextEnvelope` is GONE
// from this seam (#3151).

describe('#3120 ST-3 — companion grounding seam', () => {
  it('prepends exactly one grounding system message before the persona + user turn', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();
    const context = makeContext();

    expect(askNowWith(ref, 'where am I?', { context })).toEqual({ outcome: 'dispatched' });

    const messages = lastGen().messages;
    expect(messages).toHaveLength(3);
    expect(messages[0]).toEqual({ role: 'system', content: JSON.stringify(context) });
    expect(messages[1]).toEqual({ role: 'system', content: FREDO_CHAT_PERSONA });
    expect(messages[2]).toEqual({ role: 'user', content: 'where am I?' });

    // Exactly ONE grounding system message was added (the persona is the shipped one).
    expect(messages.filter((m) => m.role === 'system')).toHaveLength(2);
    // No transcript/history: no assistant turns, no prior user turns.
    expect(messages.filter((m) => m.role === 'assistant')).toHaveLength(0);
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(1);
    // The grounding payload round-trips to the exact payload handed over.
    expect(JSON.parse(messages[0].content)).toStrictEqual(context);
  });

  it('keeps the legacy message array byte-identical when no context is supplied', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    expect(askNow(ref, 'hello')).toEqual({ outcome: 'dispatched' });

    // Exactly the shipped pair — zero grounding system messages.
    expect(lastGen().messages).toStrictEqual([
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: 'hello' },
    ]);
  });

  it('askActiveCompanion forwards the grounding options through the ONE registry', async () => {
    await mountEntity();
    vi.useFakeTimers();
    const context = makeContext({ appId: 'wireframe-map' });

    let result: CompanionSendResult | null = null;
    act(() => { result = askActiveCompanion('describe this', { context }); });

    expect(result).toEqual({ outcome: 'dispatched' });
    expect(lastGen().messages[0]).toEqual({ role: 'system', content: JSON.stringify(context) });
    expect(lastGen().messages[2]).toEqual({ role: 'user', content: 'describe this' });
  });

  it('a queued send keeps its context across the wait and grounds the drained turn', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();
    const context = makeContext({ dirty: false });

    expect(askNow(ref, 'alpha')).toEqual({ outcome: 'dispatched' });
    // First generation is in flight — the grounded send is accepted into the FIFO.
    const queued = askNowWith(ref, 'beta', { context });
    expect(queued.outcome).toBe('queued');
    expect(generations).toHaveLength(1);

    act(() => { lastGen().driver.onToken('reply alpha'); });
    act(() => { lastGen().driver.onDone(); });

    // The drained generation carries the SAME grounding the queued send supplied.
    expect(generations.map((g) => g.text)).toEqual(['alpha', 'beta']);
    expect(lastGen().messages).toStrictEqual([
      { role: 'system', content: JSON.stringify(context) },
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: 'beta' },
    ]);
  });

  it('an over-cap context is never injected (the grounding payload stays bounded)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();
    // 20k ASCII bytes > COMPANION_CAPABILITY_LIMITS.maxContextBytes (16384).
    const oversized = makeContext({ appId: 'x'.repeat(20_000) });

    expect(askNowWith(ref, 'hello', { context: oversized })).toEqual({ outcome: 'dispatched' });
    expect(lastGen().messages).toStrictEqual([
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: 'hello' },
    ]);
  });

  it('grounds a voice turn while the clip remains the turn input (no transcript)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();
    const context = makeContext();

    let result: CompanionSendResult | undefined;
    act(() => { result = ref.current?.askWithAudio('UklGRg==', { context }); });
    expect(result).toEqual({ outcome: 'dispatched' });

    const audio = lastAudioGen();
    expect(audio.audioBase64).toBe('UklGRg==');
    expect(audio.messages).toStrictEqual([
      { role: 'system', content: JSON.stringify(context) },
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: '' },
    ]);
    // The clip IS the input — no transcript text was fabricated and no text channel used.
    expect(generations).toHaveLength(0);
  });

  it('keeps the legacy audio messages when no context is supplied', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    act(() => { ref.current?.askWithAudio('QUJD'); });

    expect(lastAudioGen().audioBase64).toBe('QUJD');
    expect(lastAudioGen().messages).toStrictEqual([
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: '' },
    ]);
  });
});

// ── #3151 ST-2 (AC5 / R-5.5) — the avatar pointer opener ──────────────────────
//
// The rail's `Ask` row (the only pre-existing pointer opener) and the five nav
// providers that published composer-open requests die with the navigation engine.
// The surviving avatar click box is therefore the ONE pointer entry point: a
// pointer click on the existing `.fredo-companion-avatar` wrapper (NO new testid —
// the wrapper carries none and none is invented) opens EXACTLY ONE composer,
// preserves the shipped `askForJoke()` on the same single-click branch, and
// involves no keyboard path.
//
// TIMER DISCIPLINE (binding): the single-click branch is armed by
// `setTimeout(..., 250)`, so an immediate assertion observes ZERO composers — the
// fake timers are advanced 250 ms after the click before asserting.
// SURFACE DISCIPLINE (binding): the entity mounts with `surface="overlay"` — the
// render gate means a `seat` mount can never render a composer.

const avatarEl = (): HTMLElement => {
  const el = document.querySelector<HTMLElement>('.fredo-companion-avatar');
  if (el === null) throw new Error('avatar wrapper not found');
  return el;
};

const composerCount = (): number => screen.queryAllByTestId(COMPANION_COMPOSER_TESTID).length;

const jokeGenerations = (): Generation[] =>
  generations.filter((generation) => generation.messages[0]?.content === FREDO_PERSONA);

/** A provider already HOSTING the away overlay (the composer's only mount point). */
function OverlayHarnessProbe() {
  const { state, setHosting, teleport } = useCompanion();
  React.useEffect(() => {
    if (!state.isVisible || state.isAway) return;
    setHosting(true);
    teleport(500, 400);
  }, [state.isVisible, state.isAway, setHosting, teleport]);
  return null;
}

/**
 * Mount the entity ON THE OVERLAY (the hosting-window case AC5 speaks about).
 * The overlay teleport arms its own settle-open (`ANIM_DURATION['teleport-in'] + 50`
 * = 850 ms since #3465) exactly as in the product, so the caller dismisses that
 * one before exercising the avatar click.
 */
async function mountOverlayEntity() {
  localStorage.clear();
  localStorage.setItem('Fredo_companion_visible', 'true');
  const view = renderWithChakra(
    React.createElement(
      CompanionProvider,
      null,
      React.createElement(OverlayHarnessProbe, null),
      React.createElement(CompanionEntity, { surface: 'overlay' }),
      React.createElement(ApiProbe, null),
    ),
  );
  await waitFor(() => {
    expect(api.idleTimeoutSeconds).toBe(60);
    expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull();
  });
  // The teleport settle opens the composer once; wait for it, then dismiss so the
  // avatar-click assertion is unambiguous about what opened the next box.
  // Spec #3465 — the settle-open is now 850 ms (800 ms teleport-in + 50 ms gap),
  // so allow a bounded wait above the 1 s default.
  await waitFor(() => expect(composerCount()).toBe(1), { timeout: 2000 });
  act(() => {
    fireEvent.click(screen.getByTestId('fredo-companion-composer-dismiss'));
  });
  await waitFor(() => expect(composerCount()).toBe(0));
  return view;
}

describe('#3151 ST-2 (AC5) — the avatar pointer opener', () => {
  beforeEach(() => {
    resetCompanionComposerBridgeForTests();
  });

  it('a POINTER click on the avatar opens EXACTLY ONE composer and still fires askForJoke', async () => {
    await mountOverlayEntity();
    vi.useFakeTimers();
    expect(composerCount()).toBe(0);
    expect(jokeGenerations()).toHaveLength(0);

    // A pointer activation of the surviving wrapper class (its aria-label prefixes
    // `Fredo companion -- `; no testid exists on it and none is invented).
    expect(avatarEl().getAttribute('aria-label')?.startsWith('Fredo companion -- ')).toBe(true);
    act(() => { fireEvent.click(avatarEl()); });

    // TIMER DISCIPLINE: the 250 ms single/double discriminator has not elapsed —
    // observing zero here is the ARMED state, never a false FAIL.
    expect(composerCount()).toBe(0);
    expect(jokeGenerations()).toHaveLength(0);

    act(() => { vi.advanceTimersByTime(250); });

    // EXACTLY ONE composer instance — the assertion IS the guard (a second mounted
    // element would mean a second render gate).
    expect(composerCount()).toBe(1);
    // The shipped joke behaviour is PRESERVED, not replaced.
    expect(jokeGenerations()).toHaveLength(1);
    expect(jokeGenerations()[0].messages[1]).toMatchObject({ role: 'user' });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('a keyboard event opens NO composer (the opener is pointer-only)', async () => {
    await mountOverlayEntity();
    vi.useFakeTimers();

    act(() => {
      fireEvent.keyDown(document.body, { key: 'Enter' });
      fireEvent.keyDown(document.body, { key: ' ' });
      fireEvent.keyDown(document.body, { key: 'k' });
    });
    act(() => { vi.advanceTimersByTime(500); });

    expect(composerCount()).toBe(0);
    expect(jokeGenerations()).toHaveLength(0);
  });

  it('opens exactly one composer again after the first is dismissed (no latch)', async () => {
    await mountOverlayEntity();
    vi.useFakeTimers();

    act(() => { fireEvent.click(avatarEl()); });
    act(() => { vi.advanceTimersByTime(250); });
    expect(composerCount()).toBe(1);

    act(() => {
      fireEvent.click(screen.getByTestId('fredo-companion-composer-dismiss'));
    });
    expect(composerCount()).toBe(0);

    act(() => { fireEvent.click(avatarEl()); });
    act(() => { vi.advanceTimersByTime(250); });
    expect(composerCount()).toBe(1);
  });

  it('a DOUBLE click still only toggles the TicTacToe bubble and opens no composer', async () => {
    await mountOverlayEntity();
    vi.useFakeTimers();

    // Two clicks inside the 250 ms discriminator ⇒ the game toggle path.
    act(() => {
      fireEvent.click(avatarEl());
      fireEvent.click(avatarEl());
    });
    act(() => { vi.advanceTimersByTime(250); });

    // The TicTacToe board is up…
    expect(screen.getByText('Your turn (X)')).toBeInTheDocument();
    // …no composer and no joke were triggered by the double click.
    expect(composerCount()).toBe(0);
    expect(jokeGenerations()).toHaveLength(0);
  });
});

// ── #3466 ST-3 — production wiring: bridge catalogue query + queued drain ─────
//
// QA rows Q-13 / Q-17 (R-1a / R-2a / R-2d): the bound composer turn calls
// `agentBridgeFor(appId).query({ kind: 'catalogue' })` and passes the returned
// catalogue into `ask`; a queued bound send stores it and the drained turn
// carries it; an ungrounded turn (`appId === null`) stays the legacy pair with
// no catalogue option; a queued send that carried none drains the legacy pair
// (absent key).

const CATALOGUE_APP_ID = 'wireframe';
const CATALOGUE_APP_NAME = 'Wireframe';

function fakeComposerApp(id: string, name: string): FredoApplicationClass {
  return {
    id,
    name,
    description: `${name} is a test application.`,
    showable: true,
    icon: () => null,
    render: () => null,
  } as unknown as FredoApplicationClass;
}

let overlayComposerOpener: (() => void) | null = null;

function ComposerOpenerProbe() {
  const { openComposer } = useCompanion();
  useEffect(() => {
    overlayComposerOpener = openComposer;
  }, [openComposer]);
  return null;
}

/** The overlay seat that hosts the one composer (no teleport choreography). */
function OverlayComposerHarness() {
  const { state, setHosting, teleport, visibleLoaded } = useCompanion();
  useEffect(() => {
    if (!visibleLoaded || !state.isVisible || state.isAway) return;
    setHosting(true);
    teleport(500, 400);
  }, [visibleLoaded, state.isVisible, state.isAway, setHosting, teleport]);
  if (!state.isVisible || !state.isAway || !state.isHosting || state.isAutoHidden) return null;
  return React.createElement(CompanionEntity, { surface: 'overlay' });
}

function installBoundCatalogueApp(): void {
  registerApplication(fakeComposerApp(CATALOGUE_APP_ID, CATALOGUE_APP_NAME));
  openWindow({ id: CATALOGUE_APP_ID, title: CATALOGUE_APP_NAME, icon: null, component: null });
  registerAppAgent(CATALOGUE_APP_ID, {
    components: () => [
      { ref: 'wf-root', component: 'application', label: 'Root', value: '', actions: [] },
    ],
  });
  registerOrderSurface(CATALOGUE_APP_ID, { actions: WIREFRAME_ORDER_SURFACE.actions });
}

async function mountOverlayComposer(
  options: { boundApp?: boolean; appId?: string } = {},
) {
  const boundApp = options.boundApp !== false;
  const appId = options.appId ?? CATALOGUE_APP_ID;
  const view = renderWithChakra(
    React.createElement(
      CompanionProvider,
      null,
      React.createElement(ComposerOpenerProbe),
      React.createElement(ApiProbe),
      boundApp
        ? React.createElement('div', {
            'data-testid': 'app-root',
            'data-fredo-app-id': appId,
            tabIndex: -1,
          })
        : null,
      React.createElement(OverlayComposerHarness),
    ),
  );
  await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));
  act(() => { overlayComposerOpener?.(); });
  await waitFor(() =>
    expect(screen.queryAllByTestId(COMPANION_COMPOSER_TESTID)).toHaveLength(1),
  );
  return view;
}

function submitOverlayComposer(text: string): void {
  const input = document.querySelector<HTMLTextAreaElement>(
    `[data-testid="${COMPANION_COMPOSER_INPUT_TESTID}"]`,
  );
  if (input === null) throw new Error('composer input not mounted');
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

/**
 * Spy on the bridge factory, recording every `query(request)` made through the
 * returned bridge while the real implementation still runs (call-through).
 */
function spyOnBridgeQueries(): {
  readonly bridgeSpy: ReturnType<typeof vi.spyOn>;
  readonly queryRequests: Array<{ readonly kind: string }>;
} {
  const queryRequests: Array<{ readonly kind: string }> = [];
  const realAgentBridgeFor = agentBridgeModule.agentBridgeFor;
  const bridgeSpy = vi
    .spyOn(agentBridgeModule, 'agentBridgeFor')
    .mockImplementation((appId, options) => {
      const bridge = realAgentBridgeFor(appId, options);
      const realQuery = bridge.query;
      return {
        ...bridge,
        query: (request) => {
          queryRequests.push(request as { readonly kind: string });
          return realQuery(request);
        },
      };
    });
  return { bridgeSpy, queryRequests };
}

describe('#3466 ST-3 — the bridge catalogue on the composer turn and its queued drain', () => {
  beforeEach(() => {
    localStorage.setItem('Fredo_companion_visible', 'true');
    localStorage.setItem('Fredo_companion_welcome_seen', 'true');
    resetApplicationRegistryForTests();
    resetCompanionComposerBridgeForTests();
    resetCompanionGroundingForTests();
    resetCompanionBindingForTests();
    resetPlacementForTests();
    resetOrderSurfacesForTests();
    resetOrderFlightForTests();
    resetWindowStoreForTests();
    overlayComposerOpener = null;
    // The capture seam answers so the bound turn reaches `ask`.
    adapterBridge.setInvoke(async (command) =>
      command === 'capture_target_region' ? 'iVBORw0KGgo=' : undefined,
    );
  });

  afterEach(() => {
    resetApplicationRegistryForTests();
    resetCompanionComposerBridgeForTests();
    resetCompanionGroundingForTests();
    resetCompanionBindingForTests();
    resetPlacementForTests();
    resetOrderSurfacesForTests();
    resetOrderFlightForTests();
    resetWindowStoreForTests();
    overlayComposerOpener = null;
  });

  it('a bound turn queries agentBridgeFor(appId).query({kind:"catalogue"}) and hands the catalogue to ask', async () => {
    installBoundCatalogueApp();
    const { bridgeSpy, queryRequests } = spyOnBridgeQueries();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');

    await mountOverlayComposer();
    submitOverlayComposer('change the card label');
    await waitFor(() => expect(generations).toHaveLength(1));

    const expectedCatalogue = buildOrderCatalogue(CATALOGUE_APP_ID, CATALOGUE_APP_NAME);
    const expectedMessage = buildOrderCatalogueContext(expectedCatalogue);

    // The production call site is the bridge facade's typed catalogue query.
    expect(bridgeSpy).toHaveBeenCalledWith(CATALOGUE_APP_ID);
    expect(queryRequests.filter((request) => request.kind === 'catalogue')).toEqual([
      { kind: 'catalogue' },
    ]);

    // The ask options carried the queried catalogue object into the turn builder.
    const optionsArg = dispatchSpy.mock.calls[dispatchSpy.mock.calls.length - 1]?.[2];
    expect(optionsArg).toBeDefined();
    expect(optionsArg?.catalogue).toEqual(expectedCatalogue);
    expect(optionsArg?.catalogue?.actions.map((action) => action.id)).toEqual([
      'wireframe.selection.describe',
      'wireframe.document.describe',
      'wireframe.document.compose',
      'wireframe.element.add',
      'wireframe.element.update',
      'wireframe.element.fill',
      'wireframe.element.duplicate',
      'wireframe.element.delete',
      'wireframe.element.toggleLock',
      'wireframe.element.reorder',
      'wireframe.group.create',
      'wireframe.group.ungroup',
      'wireframe.page.setPreset',
      'wireframe.document.new',
    ]);

    // The built turn carries the ONE catalogue system message after screen
    // context and before the persona + user pair.
    const messages = lastGen().messages;
    expect(messages).toHaveLength(4);
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('APP: Wireframe (wireframe)');
    expect(messages[1]).toStrictEqual({ role: 'system', content: expectedMessage });
    expect(messages[2]).toStrictEqual({ role: 'system', content: FREDO_CHAT_PERSONA });
    expect(messages[3]).toStrictEqual({ role: 'user', content: 'change the card label' });
  });

  it('a queued bound send stores the catalogue and the drained turn carries it', async () => {
    installBoundCatalogueApp();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    await mountOverlayComposer();

    submitOverlayComposer('first bound turn');
    await waitFor(() => expect(generations).toHaveLength(1));
    const first = lastGen();
    const firstOptions = dispatchSpy.mock.calls[dispatchSpy.mock.calls.length - 1]?.[2];

    // A second bound submit while the first generation is in flight is queued.
    submitOverlayComposer('second bound turn');
    await waitFor(() => expect(api.queuedSendCount).toBe(1));

    act(() => { first.driver.onDone(); });
    await waitFor(() => expect(generations).toHaveLength(2));

    const expectedCatalogue = buildOrderCatalogue(CATALOGUE_APP_ID, CATALOGUE_APP_NAME);
    const expectedMessage = buildOrderCatalogueContext(expectedCatalogue);
    const drained = generations[1];
    const drainedOptions = dispatchSpy.mock.calls[dispatchSpy.mock.calls.length - 1]?.[2];

    expect(firstOptions?.catalogue).toEqual(expectedCatalogue);
    // The queued send stored the catalogue and the drain's options spread carried it.
    expect(drainedOptions?.catalogue).toEqual(expectedCatalogue);
    expect(drained.messages).toHaveLength(4);
    expect(drained.messages[1]).toStrictEqual({ role: 'system', content: expectedMessage });
    expect(drained.messages[3]).toStrictEqual({ role: 'user', content: 'second bound turn' });
  });

  it('an ungrounded turn (appId null) stays the legacy turn with no catalogue option', async () => {
    const { bridgeSpy, queryRequests } = spyOnBridgeQueries();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    await mountOverlayComposer({ boundApp: false });

    submitOverlayComposer('hello');
    await waitFor(() => expect(generations).toHaveLength(1));

    expect(lastGen().messages).toStrictEqual([
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: 'hello' },
    ]);
    expect(dispatchSpy.mock.calls[dispatchSpy.mock.calls.length - 1]?.[2]).toBeUndefined();
    expect(queryRequests).toHaveLength(0);
    expect(bridgeSpy).not.toHaveBeenCalled();
  });

  it('a queued send that carried no catalogue drains without one (absent key, legacy turn)', async () => {
    const { ref } = await mountEntity();
    vi.useFakeTimers();

    expect(askNow(ref, 'alpha')).toEqual({ outcome: 'dispatched' });
    expect(askNow(ref, 'beta').outcome).toBe('queued');

    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    act(() => { lastGen().driver.onDone(); });

    expect(generations.map((generation) => generation.text)).toEqual(['alpha', 'beta']);
    expect(lastGen().messages).toStrictEqual([
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: 'beta' },
    ]);
    // No options object at all: the absent-key drain never adds a `catalogue: undefined`.
    expect(dispatchSpy.mock.calls[dispatchSpy.mock.calls.length - 1]?.[2]).toBeUndefined();
  });
});

// ── Spec #3508 ST-3 — app-mode on the bound composer turn and its receipt ─────
//
// QA rows Q-07 (home-seat / unbound / geometry carry no `appMode` option and never
// query `app-mode`), Q-09 (mention / geometry over a REGISTERED Wireframe carry no
// `appMode`; the whole-binding positive control DOES call the query), Q-10 (the
// queued carry and the audio turn), Q-32 (a throwing provider never blocks the
// turn). The receipt facts are read off the ACTUAL wire options the entity hands
// `llmChatWithStatus` (G-413: feed the wire, not the authoring type).

const AM_APP_ID = CATALOGUE_APP_ID;
const AM_APP_NAME = CATALOGUE_APP_NAME;
const AM_PROMPT = 'Control the Wireframe canvas.';
const AM_HEADER_PREFIX = companionDispatchModule.APP_MODE_HEADER;
const AM_CONTEXT_OMITTED = companionDispatchModule.APP_MODE_CONTEXT_OMITTED_MARKER;

/** The Wireframe snapshot the host's gather reply carries for a bound read. */
function wireframeBoundSnapshot(): AppSnapshot {
  return {
    appId: AM_APP_ID,
    components: [
      { ref: 'wf-root', component: 'application', label: 'Root', value: '', actions: [] },
    ],
  };
}

/**
 * Register Wireframe's app-mode data through the SHIPPED seam (the same
 * registration production supplies — ST-5's Wireframe mount effect).
 */
function registerWireframeAppMode(context?: () => AppModeContext | null): void {
  registerAppMode(AM_APP_ID, {
    prompt: AM_PROMPT,
    ...(context !== undefined ? { context } : {}),
  });
}

/** The default live provider: one selection entry, serialized by the seam. */
function wireframeAppModeProvider(): AppModeContext {
  return {
    version: 1,
    appId: AM_APP_ID,
    entries: [{ key: 'selection', value: 'Rectangle' }],
  };
}

/** The exact serialized context the shipped seam produces for the default provider. */
const AM_CONTEXT = JSON.stringify(wireframeAppModeProvider());

/**
 * Answer the host's cross-webview gather (`fredo:app-agent:gather:request`) with
 * ONE merged reply carrying the bound hosting's snapshot — the production wire a
 * bound turn's `buildBoundTurnScreenContext` reads.
 */
function installHostingGatherReply(hostingId: string, snapshot: AppSnapshot): void {
  const handlers = new Map<string, (payload: unknown) => void>();
  adapterBridge.setListen(async <T,>(event: string, handler: (payload: T) => void) => {
    handlers.set(event, handler as (payload: unknown) => void);
    return () => {
      handlers.delete(event);
    };
  });
  adapterBridge.setEmit(async (event: string, payload?: unknown) => {
    if (event !== HOSTING_GATHER_REQUEST_EVENT) return;
    const request = payload as HostingGatherRequest;
    const reply: HostingGatherReply = {
      requestId: request.requestId,
      snapshots: [{ hostingId, appId: snapshot.appId, snapshot }],
    };
    handlers.get(HOSTING_GATHER_REPLY_EVENT)?.(reply);
  });
}

/** Spy on the structured-status transport, recording each turn's wire options. */
function spyOnStatusOptions(): { readonly options: LlmChatWithStatusOptions[] } {
  const options: LlmChatWithStatusOptions[] = [];
  const original = adapterBridge.llmChatWithStatus.bind(adapterBridge);
  vi.spyOn(adapterBridge, 'llmChatWithStatus').mockImplementation(
    (messages, turnOptions, onToken, onDone, onStatus, onSkillCall, onError) => {
      options.push(turnOptions);
      return original(messages, turnOptions, onToken, onDone, onStatus, onSkillCall, onError);
    },
  );
  return { options };
}

/** The turn's app-mode `system` message(s) — none unless an app-mode crossed. */
function appModeMessages(messages: readonly LlmMessage[]): LlmMessage[] {
  return messages.filter(
    (message) => message.role === 'system' && message.content.startsWith(AM_HEADER_PREFIX),
  );
}

/** The `buildCompanionTurnMessages` options argument of the newest call. */
function lastDispatchOptions(
  dispatchSpy: { readonly mock: { readonly calls: readonly unknown[][] } },
): Record<string, unknown> | undefined {
  return dispatchSpy.mock.calls[dispatchSpy.mock.calls.length - 1]?.[2] as
    | Record<string, unknown>
    | undefined;
}

/** The newest turn's wire receipt facts (the `injection` option). */
function lastReceipt(
  options: readonly LlmChatWithStatusOptions[],
): Record<string, unknown> {
  const receipt = options[options.length - 1]?.injection;
  expect(receipt).toBeDefined();
  return JSON.parse(JSON.stringify(receipt)) as Record<string, unknown>;
}

describe('#3508 ST-3 — app-mode on the bound composer turn and its receipt', () => {
  beforeEach(() => {
    localStorage.setItem('Fredo_companion_visible', 'true');
    localStorage.setItem('Fredo_companion_welcome_seen', 'true');
    resetApplicationRegistryForTests();
    resetCompanionComposerBridgeForTests();
    resetCompanionGroundingForTests();
    resetCompanionBindingForTests();
    resetPlacementForTests();
    resetOrderSurfacesForTests();
    resetOrderFlightForTests();
    resetWindowStoreForTests();
    resetAppModeForTests();
    overlayComposerOpener = null;
    // The capture seam answers so the turn reaches `ask`.
    adapterBridge.setInvoke(async (command) =>
      command === 'capture_target_region' ? 'iVBORw0KGgo=' : undefined,
    );
  });

  afterEach(() => {
    resetApplicationRegistryForTests();
    resetCompanionComposerBridgeForTests();
    resetCompanionGroundingForTests();
    resetCompanionBindingForTests();
    resetPlacementForTests();
    resetOrderSurfacesForTests();
    resetOrderFlightForTests();
    resetWindowStoreForTests();
    resetAppModeForTests();
    // Restore the bridge transport doubles this suite replaced (shared state).
    adapterBridge.setEmit(undefined);
    adapterBridge.setListen(() => Promise.resolve(() => {}));
    overlayComposerOpener = null;
  });

  // ── Q-07 / Q-09 — the non-binding legs carry NO app mode ────────────────────

  it('Q-09: a GEOMETRY turn over a Wireframe that registered app-mode carries no appMode key and never queries app-mode', async () => {
    installBoundCatalogueApp();
    registerWireframeAppMode(wireframeAppModeProvider);
    // Non-vacuity: the app HAS app-mode data registered in this webview.
    expect(readAppModeTurnData(AM_APP_ID)).not.toBeNull();

    const { bridgeSpy, queryRequests } = spyOnBridgeQueries();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    await mountOverlayComposer();
    submitOverlayComposer('change the card label');
    await waitFor(() => expect(generations).toHaveLength(1));

    // The geometry turn never asks the bridge for app-mode.
    expect(queryRequests.filter((request) => request.kind === 'app-mode')).toEqual([]);
    expect(bridgeSpy).toHaveBeenCalledWith(AM_APP_ID);

    // The ask options object exists (it carries the screen pair) with NO appMode key.
    const optionsArg = lastDispatchOptions(dispatchSpy);
    expect(optionsArg).toBeDefined();
    expect(Object.prototype.hasOwnProperty.call(optionsArg, 'appMode')).toBe(false);
    expect((optionsArg as { appMode?: unknown }).appMode).toBeUndefined();

    // The built message list carries NO app-mode message.
    expect(appModeMessages(lastGen().messages)).toHaveLength(0);

    // The receipt facts for this screen-bearing turn read 0 / 0 / '' / false.
    const receipt = lastReceipt(statusOptions);
    expect(receipt.appModePromptBytes).toBe(0);
    expect(receipt.appModeContextBytes).toBe(0);
    expect(receipt.appModeContextDigest).toBe('');
    expect(receipt.appModeContextOmitted).toBe(false);
  });

  it('Q-09: a MENTION turn naming a Wireframe that registered app-mode carries no appMode key and never queries app-mode', async () => {
    installBoundCatalogueApp();
    registerWireframeAppMode(wireframeAppModeProvider);
    expect(readAppModeTurnData(AM_APP_ID)).not.toBeNull();

    const { queryRequests } = spyOnBridgeQueries();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    await mountOverlayComposer();
    // The mention wins for this turn (the app name names the target).
    submitOverlayComposer('describe the Wireframe canvas');
    await waitFor(() => expect(generations).toHaveLength(1));

    expect(queryRequests.filter((request) => request.kind === 'app-mode')).toEqual([]);
    const optionsArg = lastDispatchOptions(dispatchSpy);
    expect(optionsArg).toBeDefined();
    expect(Object.prototype.hasOwnProperty.call(optionsArg, 'appMode')).toBe(false);
    expect((optionsArg as { appMode?: unknown }).appMode).toBeUndefined();
    expect(appModeMessages(lastGen().messages)).toHaveLength(0);

    const receipt = lastReceipt(statusOptions);
    expect(receipt.appModePromptBytes).toBe(0);
    expect(receipt.appModeContextBytes).toBe(0);
    expect(receipt.appModeContextDigest).toBe('');
    expect(receipt.appModeContextOmitted).toBe(false);
  });

  it('Q-07: the home-seat ask path passes NO options to the turn builder and never queries app-mode', async () => {
    registerApplication(fakeComposerApp(AM_APP_ID, AM_APP_NAME));
    registerWireframeAppMode(wireframeAppModeProvider);
    expect(readAppModeTurnData(AM_APP_ID)).not.toBeNull();

    const { ref } = await mountEntity();
    vi.useFakeTimers();
    const bridgeSpy = vi.spyOn(agentBridgeModule, 'agentBridgeFor');
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');

    let result: CompanionSendResult | null = null;
    act(() => { result = askActiveCompanion('hello'); });
    expect(result).toEqual({ outcome: 'dispatched' });

    // No options object at all — the legacy [persona, user] pair.
    expect(lastDispatchOptions(dispatchSpy)).toBeUndefined();
    expect(lastGen().messages).toStrictEqual([
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: 'hello' },
    ]);
    // The bridge is never consulted for a home-seat turn.
    expect(bridgeSpy).not.toHaveBeenCalled();
    expect(appModeMessages(lastGen().messages)).toHaveLength(0);
    void ref;
  });

  it('Q-07: an UNBOUND composer submit (no target app) passes no options and never queries app-mode', async () => {
    // No application/window is registered: the geometry target resolves to null.
    registerWireframeAppMode(wireframeAppModeProvider);
    expect(readAppModeTurnData(AM_APP_ID)).not.toBeNull();

    const { bridgeSpy, queryRequests } = spyOnBridgeQueries();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');

    await mountOverlayComposer({ boundApp: false });
    submitOverlayComposer('hello');
    await waitFor(() => expect(generations).toHaveLength(1));

    expect(lastDispatchOptions(dispatchSpy)).toBeUndefined();
    expect(lastGen().messages).toStrictEqual([
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: 'hello' },
    ]);
    expect(queryRequests).toHaveLength(0);
    expect(bridgeSpy).not.toHaveBeenCalled();
    expect(appModeMessages(lastGen().messages)).toHaveLength(0);
  });

  // ── Q-09 positive control — the WHOLE-BINDING leg carries app mode ──────────

  it('Q-09 positive control: a whole-binding turn queries app-mode, carries the appMode option and stamps the four facts', async () => {
    installBoundCatalogueApp();
    registerWireframeAppMode(wireframeAppModeProvider);
    hydrateCompanionBinding({ appId: AM_APP_ID, hostingId: 'main' });
    installHostingGatherReply('main', wireframeBoundSnapshot());

    const { queryRequests } = spyOnBridgeQueries();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    await mountOverlayComposer();
    submitOverlayComposer('change the card label');
    await waitFor(() => expect(generations).toHaveLength(1));

    // The app-mode query IS issued — exactly once — on the binding leg.
    expect(queryRequests.filter((request) => request.kind === 'app-mode')).toEqual([
      { kind: 'app-mode' },
    ]);

    const optionsArg = lastDispatchOptions(dispatchSpy);
    expect(optionsArg).toBeDefined();
    expect(optionsArg?.appMode).toEqual({
      appId: AM_APP_ID,
      appName: AM_APP_NAME,
      prompt: AM_PROMPT,
      context: AM_CONTEXT,
      contextOmitted: false,
    });

    // Exactly ONE app-mode message, AFTER the persona and BEFORE the user turn.
    const messages = lastGen().messages;
    const appModeMessageIndexes = messages
      .map((message, index) => ({ message, index }))
      .filter(({ message }) => message.role === 'system' && message.content.startsWith(AM_HEADER_PREFIX))
      .map(({ index }) => index);
    expect(appModeMessageIndexes).toHaveLength(1);
    const personaIndex = messages.findIndex((message) => message.content === FREDO_CHAT_PERSONA);
    const userIndex = messages.findIndex((message) => message.role === 'user');
    expect(appModeMessageIndexes[0]).toBeGreaterThan(personaIndex);
    expect(appModeMessageIndexes[0]).toBeLessThan(userIndex);
    const appModeContent = messages[appModeMessageIndexes[0] ?? -1]?.content ?? '';
    expect(appModeContent).toBe(
      [
        `APP MODE (${AM_APP_NAME} / ${AM_APP_ID}):`,
        companionDispatchModule.APP_MODE_PROMPT_LABEL,
        AM_PROMPT,
        companionDispatchModule.APP_MODE_CONTEXT_LABEL,
        AM_CONTEXT,
      ].join('\n'),
    );

    // The receipt facts describe exactly what crossed (wire-serialized).
    const receipt = lastReceipt(statusOptions);
    expect(receipt.appId).toBe(AM_APP_ID);
    expect(receipt.boundHostingId).toBe('main');
    expect(receipt.appModePromptBytes).toBe(utf8ByteLength(AM_PROMPT));
    expect(receipt.appModePromptBytes).toBeGreaterThan(0);
    expect(receipt.appModeContextBytes).toBe(utf8ByteLength(AM_CONTEXT));
    expect(receipt.appModeContextDigest).toBe(contentDigest(AM_CONTEXT));
    expect(receipt.appModeContextOmitted).toBe(false);
  });

  // ── Q-32 — a throwing provider never blocks the turn ────────────────────────

  it('Q-32: a throwing app-mode provider still dispatches ask once with the prompt-only appMode and prompt-only facts', async () => {
    installBoundCatalogueApp();
    registerWireframeAppMode(() => {
      throw new Error('provider boom');
    });
    hydrateCompanionBinding({ appId: AM_APP_ID, hostingId: 'main' });
    installHostingGatherReply('main', wireframeBoundSnapshot());

    spyOnBridgeQueries();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      await mountOverlayComposer();
      submitOverlayComposer('change the card label');
      await waitFor(() => expect(generations).toHaveLength(1));
      await act(async () => {});

      // The turn was dispatched (ask called once), never blocked or crashed.
      expect(generations).toHaveLength(1);
      expect(consoleError).not.toHaveBeenCalled();
      expect(unhandled).toEqual([]);

      // Prompt-only appMode: context null, contextOmitted false.
      const optionsArg = lastDispatchOptions(dispatchSpy);
      expect(optionsArg?.appMode).toEqual({
        appId: AM_APP_ID,
        appName: AM_APP_NAME,
        prompt: AM_PROMPT,
        context: null,
        contextOmitted: false,
      });

      // Prompt-only message: header + PROMPT + prompt, NO CONTEXT: line and no marker.
      const appModes = appModeMessages(lastGen().messages);
      expect(appModes).toHaveLength(1);
      expect(appModes[0]?.content).toContain(companionDispatchModule.APP_MODE_PROMPT_LABEL);
      expect(appModes[0]?.content).toContain(AM_PROMPT);
      expect(appModes[0]?.content).not.toContain(companionDispatchModule.APP_MODE_CONTEXT_LABEL);
      expect(appModes[0]?.content).not.toContain(AM_CONTEXT_OMITTED);

      // Prompt-only facts.
      const receipt = lastReceipt(statusOptions);
      expect(receipt.appModePromptBytes).toBe(utf8ByteLength(AM_PROMPT));
      expect(receipt.appModePromptBytes).toBeGreaterThan(0);
      expect(receipt.appModeContextBytes).toBe(0);
      expect(receipt.appModeContextDigest).toBe('');
      expect(receipt.appModeContextOmitted).toBe(false);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  // ── Q-10 — the queued carry (production path) ───────────────────────────────

  it('Q-10: a queued bound composer send keeps its appMode and the drained turn carries the same app-mode message', async () => {
    installBoundCatalogueApp();
    registerWireframeAppMode(wireframeAppModeProvider);
    hydrateCompanionBinding({ appId: AM_APP_ID, hostingId: 'main' });
    installHostingGatherReply('main', wireframeBoundSnapshot());

    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    await mountOverlayComposer();
    submitOverlayComposer('first bound turn');
    await waitFor(() => expect(generations).toHaveLength(1));
    const first = lastGen();
    const firstOptions = lastDispatchOptions(dispatchSpy);

    // A second bound submit while the first generation is in flight is queued.
    submitOverlayComposer('second bound turn');
    await waitFor(() => expect(api.queuedSendCount).toBe(1));

    act(() => { first.driver.onDone(); });
    await waitFor(() => expect(generations).toHaveLength(2));

    const drainedOptions = lastDispatchOptions(dispatchSpy);
    expect(firstOptions?.appMode).toBeDefined();
    // The drain's options spread carried the SAME appMode the queued send stored.
    expect(drainedOptions?.appMode).toEqual(firstOptions?.appMode);
    expect(drainedOptions?.appMode).toEqual({
      appId: AM_APP_ID,
      appName: AM_APP_NAME,
      prompt: AM_PROMPT,
      context: AM_CONTEXT,
      contextOmitted: false,
    });

    const drained = generations[1];
    expect(appModeMessages(drained.messages)).toHaveLength(1);
    // The drain carried the SAME options the unqueued bound turn passed (every
    // slot — screen, description, hosting, catalogue, appMode — survives the wait).
    expect(drainedOptions).toEqual(firstOptions);
    // The drained turn's message list deep-equals an UNQUEUED bound turn's list
    // for the same text over the same options (same count, strings, order).
    expect(drained.messages).toStrictEqual(
      companionDispatchModule.buildCompanionTurnMessages(
        'second bound turn',
        FREDO_CHAT_PERSONA,
        firstOptions as Parameters<typeof companionDispatchModule.buildCompanionTurnMessages>[2],
      ),
    );
    // …and the drained turn's app-mode message is the same one the unqueued
    // bound turn emitted.
    expect(appModeMessages(drained.messages)).toStrictEqual(
      appModeMessages(first.messages),
    );
    // …and its receipt carries the app-mode facts (the drained turn stamps them).
    const drainedReceipt = lastReceipt(statusOptions);
    expect(drainedReceipt.appModePromptBytes).toBe(utf8ByteLength(AM_PROMPT));
    expect(drainedReceipt.appModeContextBytes).toBe(utf8ByteLength(AM_CONTEXT));
    expect(drainedReceipt.appModeContextDigest).toBe(contentDigest(AM_CONTEXT));
    expect(drainedReceipt.appModeContextOmitted).toBe(false);
  });

  it('Q-10: askWithAudio with appMode carries the app-mode message; a queued send with no appMode stores no key', async () => {
    registerApplication(fakeComposerApp(AM_APP_ID, AM_APP_NAME));
    registerWireframeAppMode(wireframeAppModeProvider);
    const appMode = readAppModeTurnData(AM_APP_ID);
    expect(appMode).not.toBeNull();

    const { ref } = await mountEntity();
    vi.useFakeTimers();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');

    // ── the audio turn carries the SAME app-mode message as a text turn ──────
    let result: CompanionSendResult | undefined;
    act(() => { result = ref.current?.askWithAudio('QUJD', { appMode: appMode! }); });
    expect(result).toEqual({ outcome: 'dispatched' });
    const audio = lastAudioGen();
    expect(audio.audioBase64).toBe('QUJD');
    expect(appModeMessages(audio.messages)).toHaveLength(1);
    expect(audio.messages).toStrictEqual(
      companionDispatchModule.buildCompanionTurnMessages('', FREDO_CHAT_PERSONA, {
        appMode: appMode!,
      }),
    );
    expect(audio.messages[audio.messages.length - 1]).toEqual({ role: 'user', content: '' });

    // ── the handle-level FIFO carry: appMode rides a queued send ──────────────
    act(() => { lastAudioGen().driver.onDone(); });
    expect(askNow(ref, 'alpha')).toEqual({ outcome: 'dispatched' });
    let queued: CompanionSendResult | undefined;
    act(() => { queued = ref.current?.ask('beta', { appMode: appMode! }); });
    expect(queued?.outcome).toBe('queued');
    expect(generations).toHaveLength(1);
    act(() => { lastGen().driver.onDone(); });
    expect(generations.map((generation) => generation.text)).toEqual(['alpha', 'beta']);
    expect(lastDispatchOptions(dispatchSpy)?.appMode).toEqual(appMode);
    expect(lastGen().messages).toStrictEqual(
      companionDispatchModule.buildCompanionTurnMessages('beta', FREDO_CHAT_PERSONA, {
        appMode: appMode!,
      }),
    );

    // ── a queued send WITHOUT appMode stores no `appMode` key ─────────────────
    let queuedWithout: CompanionSendResult | undefined;
    act(() => { queuedWithout = ref.current?.ask('gamma', { context: makeContext() }); });
    expect(queuedWithout?.outcome).toBe('queued');
    act(() => { lastGen().driver.onDone(); });
    expect(generations.map((generation) => generation.text)).toEqual(['alpha', 'beta', 'gamma']);
    const drainedWithout = lastDispatchOptions(dispatchSpy);
    expect(drainedWithout).toBeDefined();
    expect(Object.prototype.hasOwnProperty.call(drainedWithout, 'appMode')).toBe(false);
    expect(appModeMessages(lastGen().messages)).toHaveLength(0);
  });
});

// ── Spec #3572 ST-3 — the bound-turn installed app-mode read ──────────────────
//
// QA row Q-21: an installed-origin whole-binding turn awaits the fresh installed
// read BEFORE the existing app-mode query (so the query resolves the declaration
// the read just registered through the #3508 seam); built-in / mention / geometry
// / home turns issue NO installed read; a timeout leaves the turn proceeding with
// no appMode key. The receipt facts are read off the ACTUAL wire options the
// entity hands `llmChatWithStatus` (G-413).

const INSTALLED_APP_ID = 'qa3572-app-mode';
const INSTALLED_APP_NAME = 'QA3572 App Mode';
const INSTALLED_HOSTING_ID = 'installed-qa3572-app-mode';
const INSTALLED_PROMPT = 'Control the QA3572 document.';
const INSTALLED_CONTEXT = JSON.stringify({
  version: 1,
  appId: INSTALLED_APP_ID,
  entries: [{ key: 'note', value: 'alpha' }],
});

/** The installed listing entry the host reports (its description resolves). */
function installedEntry(): InstalledAppEntry {
  return {
    id: INSTALLED_APP_ID,
    displayName: INSTALLED_APP_NAME,
    description: 'The QA3572 app-mode fixture.',
    version: '1.0.0',
    enginesFredo: '^1',
    installedAt: '2026-12-21T00:00:00.000Z',
    windowLabel: INSTALLED_HOSTING_ID,
    state: 'working',
    capabilities: { appId: INSTALLED_APP_ID, declared: [], highRisk: [], consented: [] },
    mode: 'released',
    origin: 'installed',
  };
}

/** The bound hosting's snapshot the gather reply carries for the installed app. */
function installedBoundSnapshot(): AppSnapshot {
  return {
    appId: INSTALLED_APP_ID,
    components: [
      { ref: 'qa-root', component: 'application', label: 'Root', value: '', actions: [] },
    ],
  };
}

/** What the host answers to the installed-agent request. */
type InstalledReplyPlan =
  | { readonly kind: 'absent' }
  | { readonly kind: 'no-reply' }
  | { readonly kind: 'appMode'; readonly prompt: string; readonly context?: string };

interface InstalledTransport {
  readonly installedRequests: Array<{ readonly requestId: string; readonly appId: string }>;
  readonly gatherCount: () => number;
}

/**
 * One transport double answering BOTH pairs the installed bound turn uses: the
 * host-authority gather (`fredo:app-agent:gather:*`) with the bound hosting's
 * snapshot, and the shipped installed-agent request/reply pair with the reply plan.
 */
function installInstalledHostTransport(
  plan: InstalledReplyPlan,
  bound: { readonly hostingId: string; readonly snapshot: AppSnapshot } = {
    hostingId: INSTALLED_HOSTING_ID,
    snapshot: installedBoundSnapshot(),
  },
): InstalledTransport {
  const handlers = new Map<string, (payload: unknown) => void>();
  const installedRequests: Array<{ requestId: string; appId: string }> = [];
  let gatherCount = 0;
  adapterBridge.setListen(async <T,>(event: string, handler: (payload: T) => void) => {
    handlers.set(event, handler as (payload: unknown) => void);
    return () => {
      handlers.delete(event);
    };
  });
  adapterBridge.setEmit(async (event: string, payload?: unknown) => {
    if (event === HOSTING_GATHER_REQUEST_EVENT) {
      const request = payload as HostingGatherRequest;
      gatherCount += 1;
      const reply: HostingGatherReply = {
        requestId: request.requestId,
        snapshots: [
          { hostingId: bound.hostingId, appId: bound.snapshot.appId, snapshot: bound.snapshot },
        ],
      };
      queueMicrotask(() => handlers.get(HOSTING_GATHER_REPLY_EVENT)?.(reply));
      return;
    }
    if (event === INSTALLED_SNAPSHOT_REQUEST_EVENT) {
      const request = payload as { requestId: string; appId: string };
      installedRequests.push(request);
      if (plan.kind === 'no-reply') return;
      const reply =
        plan.kind === 'absent'
          ? { requestId: request.requestId, ok: true }
          : {
              requestId: request.requestId,
              ok: true,
              appMode: {
                prompt: plan.prompt,
                ...(plan.context !== undefined ? { context: plan.context } : {}),
              },
            };
      queueMicrotask(() => handlers.get(INSTALLED_SNAPSHOT_REPLY_EVENT)?.(reply));
    }
  });
  return { installedRequests, gatherCount: () => gatherCount };
}

/**
 * Spy on the installed read and the bridge query, recording the ORDER in which
 * they run — the read must SETTLE before the app-mode query is issued.
 */
function spyInstalledTurnOrder(): {
  readonly order: string[];
  readonly readCalls: string[];
  readonly appModeQueryCalls: string[];
} {
  const order: string[] = [];
  const readCalls: string[] = [];
  const appModeQueryCalls: string[] = [];
  const realRead = appAgentModule.readInstalledAppMode;
  vi.spyOn(appAgentModule, 'readInstalledAppMode').mockImplementation(async (appId: string) => {
    readCalls.push(appId);
    order.push('installed-read');
    const result = await realRead(appId);
    order.push('installed-read-settled');
    return result;
  });
  const realAgentBridgeFor = agentBridgeModule.agentBridgeFor;
  vi.spyOn(agentBridgeModule, 'agentBridgeFor').mockImplementation((appId, options) => {
    const bridge = realAgentBridgeFor(appId, options);
    const realQuery = bridge.query;
    return {
      ...bridge,
      query: (request) => {
        if ((request as { readonly kind: string }).kind === 'app-mode') {
          order.push('app-mode-query');
          appModeQueryCalls.push(appId);
        }
        return realQuery(request);
      },
    };
  });
  return { order, readCalls, appModeQueryCalls };
}

describe('#3572 ST-3 — the bound-turn installed app-mode read in CompanionEntity', () => {
  beforeEach(() => {
    localStorage.setItem('Fredo_companion_visible', 'true');
    localStorage.setItem('Fredo_companion_welcome_seen', 'true');
    resetApplicationRegistryForTests();
    resetInstalledAppsStoreForTests();
    resetCompanionComposerBridgeForTests();
    resetCompanionGroundingForTests();
    resetCompanionBindingForTests();
    resetPlacementForTests();
    resetOrderSurfacesForTests();
    resetOrderFlightForTests();
    resetWindowStoreForTests();
    resetAppModeForTests();
    resetInstalledAppModeForTests();
    overlayComposerOpener = null;
    // The capture seam answers so any captured turn reaches `ask`.
    adapterBridge.setInvoke(async (command) =>
      command === 'capture_target_region' ? 'iVBORw0KGgo=' : undefined,
    );
  });

  afterEach(() => {
    resetApplicationRegistryForTests();
    resetInstalledAppsStoreForTests();
    resetCompanionComposerBridgeForTests();
    resetCompanionGroundingForTests();
    resetCompanionBindingForTests();
    resetPlacementForTests();
    resetOrderSurfacesForTests();
    resetOrderFlightForTests();
    resetWindowStoreForTests();
    resetAppModeForTests();
    resetInstalledAppModeForTests();
    // Restore the transport doubles this suite replaced (shared state).
    adapterBridge.setEmit(undefined);
    adapterBridge.setListen(() => Promise.resolve(() => {}));
    adapterBridge.setWindowLabel(undefined);
    resetHostingWebviewIdForTests();
    overlayComposerOpener = null;
  });

  /** The world of a bound turn inside the installed app's own host window. */
  function enterInstalledHostWindow(): void {
    adapterBridge.setWindowLabel(() => INSTALLED_HOSTING_ID);
    resetHostingWebviewIdForTests();
  }

  it('Q-21(a): an installed binding turn awaits the installed read BEFORE the app-mode query and carries prompt+context + the four receipt facts', async () => {
    recordInstalledApp(installedEntry());
    hydrateCompanionBinding({ appId: INSTALLED_APP_ID, hostingId: INSTALLED_HOSTING_ID });
    enterInstalledHostWindow();
    const transport = installInstalledHostTransport({
      kind: 'appMode',
      prompt: INSTALLED_PROMPT,
      context: INSTALLED_CONTEXT,
    });
    const order = spyInstalledTurnOrder();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    await mountOverlayComposer({ appId: INSTALLED_APP_ID });
    submitOverlayComposer('summarise the note');
    await waitFor(() => expect(generations).toHaveLength(1));

    // The installed read ran ONCE for the bound app — and the app-mode query was
    // issued only AFTER the read settled (the await is load-bearing).
    expect(order.readCalls).toEqual([INSTALLED_APP_ID]);
    expect(order.appModeQueryCalls).toEqual([INSTALLED_APP_ID]);
    expect(order.order).toEqual([
      'installed-read',
      'installed-read-settled',
      'app-mode-query',
    ]);
    expect(transport.installedRequests).toEqual([
      { requestId: expect.any(String), appId: INSTALLED_APP_ID },
    ]);
    expect(transport.gatherCount()).toBeGreaterThan(0);

    // The ask options carry the declaration the read registered.
    const optionsArg = lastDispatchOptions(dispatchSpy);
    expect(optionsArg?.appMode).toEqual({
      appId: INSTALLED_APP_ID,
      appName: INSTALLED_APP_NAME,
      prompt: INSTALLED_PROMPT,
      context: INSTALLED_CONTEXT,
      contextOmitted: false,
    });

    // Exactly ONE app-mode message, AFTER the persona and BEFORE the user turn.
    const messages = lastGen().messages;
    const appModeIndexes = messages
      .map((message, index) => ({ message, index }))
      .filter(({ message }) => message.role === 'system' && message.content.startsWith(AM_HEADER_PREFIX))
      .map(({ index }) => index);
    expect(appModeIndexes).toHaveLength(1);
    const personaIndex = messages.findIndex((message) => message.content === FREDO_CHAT_PERSONA);
    const userIndex = messages.findIndex((message) => message.role === 'user');
    expect(appModeIndexes[0]).toBeGreaterThan(personaIndex);
    expect(appModeIndexes[0]).toBeLessThan(userIndex);
    const appModeContent = messages[appModeIndexes[0] ?? -1]?.content ?? '';
    expect(appModeContent).toContain(INSTALLED_PROMPT);
    expect(appModeContent).toContain(INSTALLED_CONTEXT);
    // The app-mode message is data, never authority: no RULE: line, no declared action.
    expect(appModeContent).not.toContain('RULE:');

    // The four receipt facts describe exactly what crossed.
    const receipt = lastReceipt(statusOptions);
    expect(receipt.appId).toBe(INSTALLED_APP_ID);
    expect(receipt.boundHostingId).toBe(INSTALLED_HOSTING_ID);
    expect(receipt.appModePromptBytes).toBe(utf8ByteLength(INSTALLED_PROMPT));
    expect(receipt.appModePromptBytes).toBeGreaterThan(0);
    expect(receipt.appModeContextBytes).toBe(utf8ByteLength(INSTALLED_CONTEXT));
    expect(receipt.appModeContextBytes).toBeGreaterThan(0);
    expect(receipt.appModeContextDigest).toBe(contentDigest(INSTALLED_CONTEXT));
    expect(receipt.appModeContextDigest).not.toBe('');
    expect(receipt.appModeContextOmitted).toBe(false);
    console.info(
      `[installed-app-mode ST-3 Q-21a] promptBytes=${String(receipt.appModePromptBytes)} ` +
        `contextBytes=${String(receipt.appModeContextBytes)} digest=${String(receipt.appModeContextDigest)} ` +
        `order=${order.order.join('>')}`,
    );
  });

  it('Q-21(b): an installed binding turn with no app mode carries NO appMode key and the facts read 0 / 0 / "" / false', async () => {
    recordInstalledApp(installedEntry());
    hydrateCompanionBinding({ appId: INSTALLED_APP_ID, hostingId: INSTALLED_HOSTING_ID });
    enterInstalledHostWindow();
    const transport = installInstalledHostTransport({ kind: 'absent' });
    const order = spyInstalledTurnOrder();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    await mountOverlayComposer({ appId: INSTALLED_APP_ID });
    submitOverlayComposer('summarise the note');
    await waitFor(() => expect(generations).toHaveLength(1));

    expect(order.readCalls).toEqual([INSTALLED_APP_ID]);
    expect(transport.installedRequests).toHaveLength(1);
    expect(order.order).toEqual([
      'installed-read',
      'installed-read-settled',
      'app-mode-query',
    ]);

    const optionsArg = lastDispatchOptions(dispatchSpy);
    expect(optionsArg).toBeDefined();
    expect(Object.prototype.hasOwnProperty.call(optionsArg, 'appMode')).toBe(false);
    expect((optionsArg as { appMode?: unknown }).appMode).toBeUndefined();
    expect(appModeMessages(lastGen().messages)).toHaveLength(0);
    expect(readAppModeTurnData(INSTALLED_APP_ID)).toBeNull();

    const receipt = lastReceipt(statusOptions);
    expect(receipt.appModePromptBytes).toBe(0);
    expect(receipt.appModeContextBytes).toBe(0);
    expect(receipt.appModeContextDigest).toBe('');
    expect(receipt.appModeContextOmitted).toBe(false);
  });

  it('Q-21(c): a built-in binding turn issues NO installed read and keeps the shipped registered-app-mode wire', async () => {
    installBoundCatalogueApp();
    registerWireframeAppMode(wireframeAppModeProvider);
    hydrateCompanionBinding({ appId: AM_APP_ID, hostingId: 'main' });
    const transport = installInstalledHostTransport(
      { kind: 'appMode', prompt: 'never read', context: INSTALLED_CONTEXT },
      { hostingId: 'main', snapshot: wireframeBoundSnapshot() },
    );
    const order = spyInstalledTurnOrder();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    await mountOverlayComposer();
    submitOverlayComposer('change the card label');
    await waitFor(() => expect(generations).toHaveLength(1));

    // NO installed read and NO installed-agent request for a built-in binding turn.
    expect(order.readCalls).toEqual([]);
    expect(transport.installedRequests).toHaveLength(0);
    // The shipped synchronous app-mode query alone (unchanged wire).
    expect(order.order).toEqual(['app-mode-query']);

    // The built-in registered declaration still resolves (R-2a control).
    const optionsArg = lastDispatchOptions(dispatchSpy);
    expect(optionsArg?.appMode).toEqual({
      appId: AM_APP_ID,
      appName: AM_APP_NAME,
      prompt: AM_PROMPT,
      context: AM_CONTEXT,
      contextOmitted: false,
    });
    const receipt = lastReceipt(statusOptions);
    expect(receipt.appModePromptBytes).toBe(utf8ByteLength(AM_PROMPT));
    expect(receipt.appModeContextBytes).toBe(utf8ByteLength(AM_CONTEXT));
    expect(receipt.appModeContextDigest).toBe(contentDigest(AM_CONTEXT));
    expect(receipt.appModeContextOmitted).toBe(false);
  });

  it('Q-21(d): a MENTION turn naming the installed app issues NO installed read and carries no appMode key', async () => {
    recordInstalledApp(installedEntry());
    hydrateCompanionBinding({ appId: INSTALLED_APP_ID, hostingId: INSTALLED_HOSTING_ID });
    enterInstalledHostWindow();
    const transport = installInstalledHostTransport({ kind: 'appMode', prompt: INSTALLED_PROMPT });
    const order = spyInstalledTurnOrder();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    await mountOverlayComposer({ appId: INSTALLED_APP_ID });
    // The mention wins for this turn (the text names the app): the addressee is a
    // MENTION over an installed-origin app, never the binding — so NO installed read.
    submitOverlayComposer('summarise the QA3572 App Mode note');
    await waitFor(() => expect(generations).toHaveLength(1));

    expect(order.readCalls).toEqual([]);
    expect(transport.installedRequests).toHaveLength(0);
    expect(order.appModeQueryCalls).toEqual([]);
    const optionsArg = lastDispatchOptions(dispatchSpy);
    expect(optionsArg).toBeDefined();
    expect(Object.prototype.hasOwnProperty.call(optionsArg, 'appMode')).toBe(false);
    expect(appModeMessages(lastGen().messages)).toHaveLength(0);
    const receipt = lastReceipt(statusOptions);
    expect(receipt.appModePromptBytes).toBe(0);
    expect(receipt.appModeContextBytes).toBe(0);
    expect(receipt.appModeContextDigest).toBe('');
    expect(receipt.appModeContextOmitted).toBe(false);
  });

  it('Q-21(d): a GEOMETRY turn over an installed app issues NO installed read and carries no appMode key', async () => {
    recordInstalledApp(installedEntry());
    enterInstalledHostWindow();
    const transport = installInstalledHostTransport({ kind: 'appMode', prompt: INSTALLED_PROMPT });
    const order = spyInstalledTurnOrder();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    // No binding: the geometry target resolves to the installed app in this window.
    await mountOverlayComposer({ appId: INSTALLED_APP_ID });
    submitOverlayComposer('summarise the note');
    await waitFor(() => expect(generations).toHaveLength(1));

    expect(order.readCalls).toEqual([]);
    expect(transport.installedRequests).toHaveLength(0);
    expect(order.appModeQueryCalls).toEqual([]);
    const optionsArg = lastDispatchOptions(dispatchSpy);
    expect(optionsArg).toBeDefined();
    expect(Object.prototype.hasOwnProperty.call(optionsArg, 'appMode')).toBe(false);
    expect(appModeMessages(lastGen().messages)).toHaveLength(0);
    const receipt = lastReceipt(statusOptions);
    expect(receipt.appModePromptBytes).toBe(0);
    expect(receipt.appModeContextBytes).toBe(0);
    expect(receipt.appModeContextDigest).toBe('');
    expect(receipt.appModeContextOmitted).toBe(false);
  });

  it('Q-21(d): a HOME-seat ask over an installed app issues NO installed read and passes no options', async () => {
    recordInstalledApp(installedEntry());
    enterInstalledHostWindow();
    const transport = installInstalledHostTransport({ kind: 'appMode', prompt: INSTALLED_PROMPT });
    const order = spyInstalledTurnOrder();
    const { ref } = await mountEntity();
    vi.useFakeTimers();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');

    let result: CompanionSendResult | null = null;
    act(() => { result = askActiveCompanion('hello'); });
    expect(result).toEqual({ outcome: 'dispatched' });

    expect(order.readCalls).toEqual([]);
    expect(transport.installedRequests).toHaveLength(0);
    expect(order.appModeQueryCalls).toEqual([]);
    expect(lastDispatchOptions(dispatchSpy)).toBeUndefined();
    expect(lastGen().messages).toStrictEqual([
      { role: 'system', content: FREDO_CHAT_PERSONA },
      { role: 'user', content: 'hello' },
    ]);
    void ref;
  });

  it('Q-21(e): the installed read timing out past INSTALLED_SNAPSHOT_TIMEOUT_MS leaves the turn proceeding with no appMode key', async () => {
    recordInstalledApp(installedEntry());
    hydrateCompanionBinding({ appId: INSTALLED_APP_ID, hostingId: INSTALLED_HOSTING_ID });
    enterInstalledHostWindow();
    const transport = installInstalledHostTransport({ kind: 'no-reply' });
    const order = spyInstalledTurnOrder();
    const dispatchSpy = vi.spyOn(companionDispatchModule, 'buildCompanionTurnMessages');
    const { options: statusOptions } = spyOnStatusOptions();

    await mountOverlayComposer({ appId: INSTALLED_APP_ID });

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      vi.useFakeTimers();
      submitOverlayComposer('summarise the note');
      // The bound screen context settles on its microtasks; then the installed read's
      // own 4000 ms ceiling fires.
      await vi.advanceTimersByTimeAsync(INSTALLED_SNAPSHOT_TIMEOUT_MS + 100);
      await act(async () => {});

      expect(generations).toHaveLength(1);
      expect(consoleError).not.toHaveBeenCalled();
      expect(unhandled).toEqual([]);
      expect(order.readCalls).toEqual([INSTALLED_APP_ID]);
      expect(transport.installedRequests).toHaveLength(1);

      const optionsArg = lastDispatchOptions(dispatchSpy);
      expect(optionsArg).toBeDefined();
      expect(Object.prototype.hasOwnProperty.call(optionsArg, 'appMode')).toBe(false);
      expect(appModeMessages(lastGen().messages)).toHaveLength(0);
      const receipt = lastReceipt(statusOptions);
      expect(receipt.appModePromptBytes).toBe(0);
      expect(receipt.appModeContextBytes).toBe(0);
      expect(receipt.appModeContextDigest).toBe('');
      expect(receipt.appModeContextOmitted).toBe(false);
    } finally {
      process.off('unhandledRejection', onUnhandled);
      vi.useRealTimers();
    }
  });
});

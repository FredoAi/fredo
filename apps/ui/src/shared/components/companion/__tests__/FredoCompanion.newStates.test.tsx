/**
 * #2917 ST-4 / ST-5 — the four NEW status states at the CONSUMER seam.
 *
 * Drives the REAL `CompanionEntity` through each new state's product trigger and
 * pins the consumer wrapper's `data-state` + the shared avatar shell's render
 * motion (`[data-avatar-render]` / `[data-avatar-motion]`):
 *   - `listening` ← the live voice-capture signal (`stt:state { listening: true }`)
 *   - `working`   ← a validated skill selection (`onSkillCall`) OR the deterministic
 *                   push itself (FIX-1 `WORKING_BEAT_MS`), then superseded by the
 *                   pushed settle (`happy`)
 *   - `error`     ← the typed `onError` channel AND the non-success app-open
 *                   reply, held for the UNCHANGED `ERROR_HOLD_MS` (from the settle)
 *   - `greeting`  ← an ambient context message with no generation in flight,
 *                   while the context `animState` STAYS `talk`
 *
 * #3210 ST-7 NAMED REFRESH: the `#fredo-expression` overlay and its per-state
 * SVG rect fingerprints are DELETED with the SVG render path. Under jsdom the
 * avatar renders the production POSTER path, so the surviving seam observables
 * are the shell's `data-avatar-render` / `data-avatar-motion` (plus the wrapper's
 * `data-state`, unchanged). Per-state perceptual distinctness is #3224's live
 * row, never a jsdom rect pin.
 *
 * Round-2 FIX-1 refreshed this file's `working`/non-success sequencing and added
 * the RC-1 same-dispatch race pin, the beat-vs-holds invariant and the timer-leak
 * pins. Every refreshed assertion is NAMED with the reason (G-125) — none deleted
 * or weakened. The existing per-state `data-state` pins (devMode / seatTeleport /
 * crossWindow) are NOT modified by this file.
 */

import React, { createRef } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, screen, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion, WELCOME_TEXT } from '@/shared/contexts/CompanionContext';
import { CompanionEntity, GREETING_BEAT_MS, WORKING_BEAT_MS } from '@/shared/components/companion/CompanionEntity';
import type { CompanionEntityHandle } from '@/shared/components/companion/CompanionEntity';
import { pushAppOpenReply } from '@/shared/components/companion/skillBridge';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import type { LlmSkillCall } from '@/app/adapters/HostAdapter';

// ── Module mocks (same shape as skillSettle.test.tsx) ───────────────────────────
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

type SkillDriver = {
  onToken: (token: string) => void;
  onDone: () => void;
  onSkillCall: (call: LlmSkillCall) => void;
  onError: (message: string) => void;
};
let skills: SkillDriver | null = null;
/** The `stt:state` handler the entity's `useVoiceDictation` registered. */
let sttHandler: ((payload: unknown) => void) | null = null;

const OPEN_APP_CALL: LlmSkillCall = { skill: 'open_app', arguments: { app: 'Notepad' } };

const avatarState = (container: HTMLElement): string | null =>
  container.querySelector('.fredo-companion-avatar')?.getAttribute('data-state') ?? null;
/** The shared avatar shell (the ONE render path's stable probe root). */
const avatarShell = (container: HTMLElement): HTMLElement | null =>
  container.querySelector('[data-avatar-render]');
const avatarRender = (container: HTMLElement): string | null =>
  avatarShell(container)?.getAttribute('data-avatar-render') ?? null;
const avatarMotion = (container: HTMLElement): string | null =>
  avatarShell(container)?.getAttribute('data-avatar-motion') ?? null;
/** The poster path is the one jsdom exercises (no WebGL2 on this host). */
const expectPosterShell = (container: HTMLElement): void => {
  const shell = avatarShell(container);
  expect(shell).not.toBeNull();
  expect(shell!.getAttribute('data-avatar-render')).toBe('poster');
  expect(shell!.querySelector('[data-avatar-poster-layer]')).not.toBeNull();
  expect(shell!.querySelector('svg')).toBeNull();
  expect(shell!.querySelector('canvas')).toBeNull();
};

async function mountEntity() {
  localStorage.clear();
  // #3287 — suppress the first-run welcome greeting (a returning user); these
  // rows assert the greeting-BEAT state machine for an AMBIENT message, not the
  // context-owned first-run welcome.
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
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
  });
  await act(async () => {});
  return { ref, container: view.container };
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  skills = null;
  sttHandler = null;
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  adapterBridge.setInvoke(async () => undefined);
  adapterBridge.setListen(async (event, handler) => {
    if (event === 'stt:state') sttHandler = handler as (payload: unknown) => void;
    return () => {};
  });
  adapterBridge.setLlmChat(async (_messages, onToken, onDone, onError) => {
    void onToken; void onDone; void onError;
  });
  adapterBridge.setLlmChatWithSkills(async (_messages, onToken, onDone, onSkillCall, onError) => {
    skills = { onToken, onDone, onSkillCall, onError: (message: string) => onError?.(message) };
  });
  // #2918 ST-5 — the structured-status transport is now the ONE generation route
  // (joke / typed ask / dictation). The skill-aware generation's callbacks are
  // captured here verbatim; every shipped per-state assertion is unchanged.
  adapterBridge.setLlmChatWithStatus(async (_messages, _options, onToken, onDone, _onStatus, onSkillCall, onError) => {
    skills = { onToken, onDone, onSkillCall: (c: LlmSkillCall) => onSkillCall?.(c), onError: (message: string) => onError?.(message) };
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

describe('#2917 ST-4 — new states at the consumer seam', () => {
  it('renders `listening` from the live voice-capture signal, with the overlay frame', async () => {
    const { container } = await mountEntity();
    vi.useFakeTimers();

    expect(sttHandler).not.toBeNull();
    act(() => {
      sttHandler?.({ listening: true, code: null, detail: null, origin: 'companion' });
    });

    expect(avatarState(container)).toBe('listening');
    // #3210 refresh: the per-state SVG meter is deleted — the shell still renders
    // the poster path for the state (perceptual distinctness is #3224's row).
    expectPosterShell(container);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('renders `working` on a validated skill selection, then `happy` on the pushed settle', async () => {
    const { ref, container } = await mountEntity();
    vi.useFakeTimers();

    act(() => { ref.current?.ask('open notepad'); });
    act(() => { (skills as unknown as SkillDriver).onSkillCall(OPEN_APP_CALL); });

    expect(avatarState(container)).toBe('working');
    expect(avatarMotion(container)).toBe('play');

    // FIX-1 (r2): the pushed settle first completes the bounded `working` beat,
    // THEN runs the shipped `happy` settle. (Refreshed from the round-1 assertion
    // that `happy` appeared in the same commit as the push — that sequencing is
    // exactly the RC-1 defect this fix removes. G-125.)
    act(() => { pushAppOpenReply({ kind: 'success', text: 'Opening Notepad' }); });
    expect(avatarState(container)).toBe('working');
    act(() => { vi.advanceTimersByTime(WORKING_BEAT_MS); });
    expect(avatarState(container)).toBe('happy');
    expect(avatarMotion(container)).toBe('play');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('renders `working` when the pushed reply arrives in the SAME dispatch as the selection (RC-1 race)', async () => {
    // Production ordering (RC-1): the app-open reply listener runs BEFORE the
    // per-generation `onSkillCall` listener, so the deterministic push can land
    // with NO prior `onSkillCall`. The push itself is the evidence a skill ran.
    const { ref, container } = await mountEntity();
    vi.useFakeTimers();

    act(() => {
      ref.current?.ask('open notepad');
      // Same act()/dispatch as the selection — no onSkillCall call at all.
      pushAppOpenReply({ kind: 'success', text: 'Opening Notepad' });
    });

    expect(skills).not.toBeNull();
    // The zero-length window is gone: `working` commits before the settle.
    expect(avatarState(container)).toBe('working');
    expect(avatarMotion(container)).toBe('play');

    act(() => { vi.advanceTimersByTime(WORKING_BEAT_MS); });
    expect(avatarState(container)).toBe('happy');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('keeps WORKING_BEAT_MS strictly below both settle holds (FIX-1 invariant)', () => {
    // HAPPY_HOLD_MS (5000) and ERROR_HOLD_MS (8000) are the shipped
    // module-private holds (CompanionEntity.tsx:49/:53); the display-only beat
    // must never outlast them, and it must exceed the app-open reply beat (800).
    expect(WORKING_BEAT_MS).toBe(900);
    expect(WORKING_BEAT_MS).toBeLessThan(5000);
    expect(WORKING_BEAT_MS).toBeLessThan(8000);
    expect(WORKING_BEAT_MS).toBeGreaterThan(800);
  });

  it('renders `error` on the typed error channel, held for the UNCHANGED ERROR_HOLD_MS', async () => {
    const { ref, container } = await mountEntity();
    vi.useFakeTimers();

    act(() => { ref.current?.ask('open notepad'); });
    act(() => { (skills as unknown as SkillDriver).onError('the companion server returned HTTP 500'); });

    expect(avatarState(container)).toBe('error');
    expect(avatarMotion(container)).toBe('play');

    // The typed error leg is UNCHANGED by FIX-1 (no beat): the shipped 8 s hold
    // is still measured from the error event — 7999 ms error, 8000 ms idle.
    act(() => { vi.advanceTimersByTime(7999); });
    expect(avatarState(container)).toBe('error');
    act(() => { vi.advanceTimersByTime(1); });
    expect(avatarState(container)).toBe('idle');
    // #3210 refresh: the deleted overlay no longer distinguishes idle; the shell
    // stays the one poster path and the wrapper carries the state.
    expectPosterShell(container);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('renders `error` on a non-success pushed app-open reply (never a bare idle)', async () => {
    const { ref, container } = await mountEntity();
    vi.useFakeTimers();

    act(() => { ref.current?.ask('open narnia'); });
    act(() => { (skills as unknown as SkillDriver).onSkillCall(OPEN_APP_CALL); });
    act(() => { (skills as unknown as SkillDriver).onDone(); });
    act(() => {
      pushAppOpenReply({ kind: 'unknown', text: `I couldn't find "Narnia"` });
    });

    // FIX-1 (r2): the bounded `working` beat precedes the settle expression…
    expect(avatarState(container)).toBe('working');
    act(() => { vi.advanceTimersByTime(WORKING_BEAT_MS); });
    expect(avatarState(container)).toBe('error');
    expect(avatarMotion(container)).toBe('play');

    // …and the shipped ERROR_HOLD_MS is measured FROM THE SETTLE.
    act(() => { vi.advanceTimersByTime(7999); });
    expect(avatarState(container)).toBe('error');
    act(() => { vi.advanceTimersByTime(1); });
    expect(avatarState(container)).toBe('idle');
  });

  it('leaks no working-beat timer: a superseding generation clears it', async () => {
    const { ref, container } = await mountEntity();
    vi.useFakeTimers();
    act(() => { ref.current?.ask('open notepad'); });
    act(() => { (skills as unknown as SkillDriver).onSkillCall(OPEN_APP_CALL); });
    act(() => { pushAppOpenReply({ kind: 'success', text: 'Opening Notepad' }); });
    expect(avatarState(container)).toBe('working');

    // A new generation supersedes the beat (clearTimer)…
    skills = null;
    act(() => { ref.current?.ask('hello again'); });
    expect(skills).not.toBeNull();
    // …so advancing past the beat + hold never plays the stale `happy` settle.
    act(() => { vi.advanceTimersByTime(WORKING_BEAT_MS + 5000); });
    expect(avatarState(container)).not.toBe('happy');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('leaks no working-beat timer: unmount clears it (no callback after cleanup)', async () => {
    const { ref, container } = await mountEntity();
    vi.useFakeTimers();
    act(() => { ref.current?.ask('open notepad'); });
    act(() => { (skills as unknown as SkillDriver).onSkillCall(OPEN_APP_CALL); });
    act(() => { pushAppOpenReply({ kind: 'success', text: 'Opening Notepad' }); });
    expect(avatarState(container)).toBe('working');

    // The unmount cleanup calls `clearTimer`, which owns the beat timer.
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('renders `greeting` as a BOUNDED welcome beat, then the base `talk`, for an ambient message (FIX-4r3)', async () => {
    const { container } = await mountEntity();
    vi.useFakeTimers();

    act(() => { api.showMessage(WELCOME_TEXT, 4000); });

    // t=0 — the bounded greeting beat (the round-1 expectation, unchanged).
    expect(avatarState(container)).toBe('greeting');
    expectPosterShell(container);
    // The #2853 busy/presence marker is untouched; it now doubles as the
    // invariant across the beat (greeting → talk → idle all keep `animState` talk).
    expect(api.state.animState).toBe('talk');
    expect(screen.getByText(WELCOME_TEXT)).toBeInTheDocument();

    // FIX-4r3 NAMED REFRESH: at GREETING_BEAT_MS the SAME ambient message yields
    // to the base `talk` expression (the pre-#2917 reachability restored — the
    // round-1 pin asserted `greeting` for the whole window, which masked `talk`).
    act(() => { vi.advanceTimersByTime(GREETING_BEAT_MS); });
    expect(avatarState(container)).toBe('talk');
    // #3210 — a non-streaming `talk` is a held first frame (the deleted CSS mouth
    // toggle only ever animated under `[data-streaming='true']`).
    expect(avatarMotion(container)).toBe('still');
    expect(api.state.animState).toBe('talk');

    // The talk leg renders the one poster shell; the stream mark is ABSENT.
    expectPosterShell(container);
    const wrapper = container.querySelector('.fredo-companion-avatar');
    expect(wrapper?.hasAttribute('data-streaming')).toBe(false);

    // Still `talk` immediately before the message clears…
    act(() => { vi.advanceTimersByTime(3999 - GREETING_BEAT_MS); });
    expect(avatarState(container)).toBe('talk');

    // …and `idle` at the existing 4000 ms welcome window (message clear).
    act(() => { vi.advanceTimersByTime(1); });
    expect(avatarState(container)).toBe('idle');
    expectPosterShell(container);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('keeps GREETING_BEAT_MS below the shortest shipped ambient window (FIX-4r3 invariant)', () => {
    // The 4000 ms welcome / dev-mode message is the shortest ambient window
    // (CompanionContext WELCOME_TEXT, Home.tsx dev-mode message); the bounded
    // welcome beat must complete well inside it.
    expect(GREETING_BEAT_MS).toBe(1500);
    expect(GREETING_BEAT_MS).toBeLessThan(4000);
  });

  it('re-arms the greeting beat on a replaced ambient message (FIX-4r3)', async () => {
    const { container } = await mountEntity();
    vi.useFakeTimers();

    act(() => { api.showMessage(WELCOME_TEXT, 4000); });
    expect(avatarState(container)).toBe('greeting');
    act(() => { vi.advanceTimersByTime(GREETING_BEAT_MS); });
    expect(avatarState(container)).toBe('talk');

    // A REPLACE message (different text) re-arms the beat: greeting → talk again.
    act(() => { api.showMessage('Guide hello', 5000); });
    expect(avatarState(container)).toBe('greeting');
    act(() => { vi.advanceTimersByTime(GREETING_BEAT_MS); });
    expect(avatarState(container)).toBe('talk');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('leaks no greeting-beat timer: unmount clears the ENTITY-owned beat timer (FIX-4r3)', async () => {
    const { container } = await mountEntity();
    vi.useFakeTimers();

    // FIX-4r3 flake fix (G-156 order-independence): assert the ENTITY-OWNED
    // greeting-beat timer BY IDENTITY, never a global `vi.getTimerCount()`. The
    // global count is order/timing-dependent: it also counts the provider's own
    // 4000 ms `showMessage` dismiss timer AND `useFredoRestingCadence`'s 12000 ms
    // timer, and whether the latter is armed as a fake or a real timer depends on
    // when React flushes that passive effect relative to `vi.useFakeTimers()`
    // (observed: `pendingBeforeUnmount` = 2 or 3 across runs → flaky delta). The
    // beat is the ONLY timer armed with `GREETING_BEAT_MS`; capture its id and
    // prove the entity's unmount cleanup clears exactly that id.
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');

    act(() => { api.showMessage(WELCOME_TEXT, 4000); });
    expect(avatarState(container)).toBe('greeting');

    const beatIndex = setTimeoutSpy.mock.calls.findIndex(
      (call) => (call as unknown[])[1] === GREETING_BEAT_MS,
    );
    expect(
      beatIndex,
      'the greeting beat must be armed with GREETING_BEAT_MS',
    ).toBeGreaterThanOrEqual(0);
    const beatTimerId = setTimeoutSpy.mock.results[beatIndex]?.value;

    cleanup();

    // The entity's unmount cleanup (`clearGreetingBeat`) cleared THAT timer — no
    // leak, independent of every other pending timer in the test process.
    expect(
      clearTimeoutSpy.mock.calls.some((call) => (call as unknown[])[0] === beatTimerId),
      'the greeting-beat timer must be cleared on unmount',
    ).toBe(true);

    clearTimeoutSpy.mockRestore();
    setTimeoutSpy.mockRestore();
  });
});

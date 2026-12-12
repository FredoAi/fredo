/**
 * Spec #3295 R2-C — the order RECORD in the default (in-window) shape (F-13).
 *
 * # What this file is for
 *
 * AC3/AC4 require a refusal to be **user-observable**, not merely recorded. The
 * ticker is the row's named durable surface, and before this change it lived only
 * in `CompanionComposer`, which `CompanionEntity` mounts behind
 * `surface === 'overlay'` — so in the platform-default shape (the launcher SEAT,
 * a built-in app teleported inside `main`) a refusal left its sentence in the
 * flight store and nothing on any mounted surface.
 *
 * # The two factors, DISCRIMINATED (not assumed)
 *
 * Round 1 attributed F-13 to two candidates: (a) the ticker is composer-only,
 * and (b) the pushed reply is gated on an in-flight generation. (a) is proven
 * by the seat legs below — the row did not exist in the seat at all. (b) is a
 * GATE on a reply surface the seat already has (`SpeechBubble`), so the last
 * describe block drives BOTH worlds in one harness and records which one drops
 * the sentence:
 *
 *   - no generation in flight (exactly the shape the `order_skill_lever_take`
 *     drive produces — a synthesised `llm-skill-call` with no model turn) ⇒ the
 *     push is DROPPED by `applyAppOpenReply`;
 *   - a live, unsettled, skills generation (the real product path: a typed turn
 *     that emits the `order` selection) ⇒ the same push LANDS;
 *   - a settled generation ⇒ the same push is DROPPED again (the control that
 *     proves the gate discriminates on the generation, not on the surface).
 *
 * The gate is therefore CORRECT for the product and is deliberately NOT widened:
 * an unguarded relaxation would let a late push paint over a later turn
 * (`AppOpenReply` carries no turn id). The ticker is what makes the refusal
 * visible in every shape, and it reads the flight — never the push.
 */

import React, { createRef } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider } from '@/shared/contexts/CompanionContext';
import { CompanionEntity } from '@/shared/components/companion/CompanionEntity';
import type { CompanionEntityHandle } from '@/shared/components/companion/CompanionEntity';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import type { LlmChatWithStatusOptions, LlmMessage, LlmSkillCall } from '@/app/adapters/HostAdapter';
import {
  beginOrderFlight,
  resetOrderFlightForTests,
  settleOrderFlight,
} from '@/shared/order/orderFlight';
import { terminalOrderRefusalReply } from '@/shared/order/orderReply';
import { pushAppOpenReply } from '@/shared/components/companion/skillBridge';
import { REPLY_SURFACE_TESTID } from '@/shared/components/companion/SpeechBubble';
import { COMPANION_COMPOSER_TESTID } from '@/shared/components/companion/CompanionComposer';
// The ticker's vocabulary is re-exported from the composer (spec #3295 R2-C):
// imported HERE under their own names so the pins below prove the re-export is
// the SAME source the rendered row uses — never a forked copy of the tokens.
import {
  ORDER_TICKER_STATE_ATTR,
  ORDER_TICKER_TARGET_APP_ATTR,
  ORDER_TICKER_TESTID,
} from '@/shared/components/companion/CompanionComposer';
import { ORDER_TICKER_SEAT_ANCHOR_TESTID } from '@/shared/components/companion/OrderTicker';

// ── Module mocks (the shipped shape from CompanionEntity.replyStatus.test.tsx) ─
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

/** One captured `llmChatWithStatus` invocation + its channels. */
type StatusGeneration = {
  messages: LlmMessage[];
  options: LlmChatWithStatusOptions;
  onToken: (token: string) => void;
  onDone: () => void;
  onStatus: (status: string) => void;
  onSkillCall: (call: LlmSkillCall) => void;
  onError: (message: string) => void;
};
let generations: StatusGeneration[] = [];

async function mountSeat() {
  const ref = createRef<CompanionEntityHandle>();
  const view = renderWithChakra(
    React.createElement(
      CompanionProvider,
      null,
      React.createElement(CompanionEntity, { ref, surface: 'seat' }),
    ),
  );
  await act(async () => {});
  return { ref, container: view.container };
}

const tickerIn = (container: HTMLElement): HTMLElement | null =>
  container.querySelector(`[data-testid="${ORDER_TICKER_TESTID}"]`);

/** The seat writes the flight exactly as the dispatcher does (`refuseUnboundTerminal`). */
function settleRefusedFlight(sentence: string): void {
  act(() => {
    beginOrderFlight({ orderId: 'order-f13', appId: 'terminal', appName: 'Terminal' });
    settleOrderFlight({ state: 'refused', text: sentence });
  });
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  generations = [];
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  // Suppress the first-run welcome so the only bubble in these rows is the one
  // a push creates (the absent-bubble control depends on that).
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');

  resetOrderFlightForTests();

  adapterBridge.setInvoke(async () => undefined);
  adapterBridge.setListen(() => Promise.resolve(() => {}));
  // The ONE structured transport: the entity's only entry into a generation.
  adapterBridge.setLlmChatWithStatus(
    async (messages, options, onToken, onDone, onStatus, onSkillCall, onError) => {
      generations.push({
        messages,
        options,
        onToken,
        onDone,
        onStatus,
        onSkillCall: (c: LlmSkillCall) => onSkillCall?.(c),
        onError: (m: string) => onError?.(m),
      });
    },
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetOrderFlightForTests();
  localStorage.clear();
});

/* ------------------------------------------------------------------------- */
/* F-13 — the row is ON SCREEN in the default (in-window) shape              */
/* ------------------------------------------------------------------------- */

describe('F-13 — a refusal is user-observable in the SEAT (the platform default)', () => {
  it('renders the ticker with data-order-state="refused" and the sentence', async () => {
    const { container } = await mountSeat();
    const sentence = terminalOrderRefusalReply('absent');

    settleRefusedFlight(sentence);

    const ticker = await waitFor(() => {
      const el = tickerIn(container);
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });

    // The row's own contract: state readable without parsing prose, and the FULL
    // sentence in the node (lineClamp clips paint, never the accessible name).
    expect(ticker.getAttribute(ORDER_TICKER_STATE_ATTR)).toBe('refused');
    expect(ticker.getAttribute(ORDER_TICKER_TARGET_APP_ATTR)).toBe('terminal');
    expect(ticker.textContent).toBe(sentence);

    // The vocabulary is the COMPOSER's, re-exported — one source, no fork.
    expect(ORDER_TICKER_TESTID).toBe('fredo-order-ticker');
    expect(ORDER_TICKER_STATE_ATTR).toBe('data-order-state');
    expect(ORDER_TICKER_TARGET_APP_ATTR).toBe('data-order-target-app');

    // It is on a mounted seat surface the user can see…
    expect(container.querySelector(`[data-testid="${ORDER_TICKER_SEAT_ANCHOR_TESTID}"]`)).not.toBeNull();
    // …and NOT inside the reply wrapper, which is `aria-hidden` whenever no reply
    // is on screen: a durable record nested there would be invisible to AT.
    expect(ticker.closest('[aria-hidden="true"]')).toBeNull();
    // It stays STATIC text — never a second live region.
    expect(ticker.getAttribute('role')).toBeNull();
    expect(ticker.getAttribute('aria-live')).toBeNull();

    expect(consoleError).not.toHaveBeenCalled();
  });

  it('is exactly ONE row, and the composer that owns the other seat is not mounted here', async () => {
    const { container } = await mountSeat();
    settleRefusedFlight(terminalOrderRefusalReply('absent'));

    await waitFor(() => expect(tickerIn(container)).not.toBeNull());
    expect(container.querySelectorAll(`[data-testid="${ORDER_TICKER_TESTID}"]`)).toHaveLength(1);
    // The composer is overlay-only; were it mounted here the seat would show two
    // records and the overlay's own row could be a second announcement.
    expect(container.querySelector(`[data-testid="${COMPANION_COMPOSER_TESTID}"]`)).toBeNull();
  });

  it('renders nothing with no flight — the surface never invents a record', async () => {
    const { container } = await mountSeat();
    expect(tickerIn(container)).toBeNull();
    expect(container.querySelector(`[data-testid="${ORDER_TICKER_SEAT_ANCHOR_TESTID}"]`)).toBeNull();
  });

  it('the running state names the ORIGINAL app (the row is the record, not a spinner)', async () => {
    const { container } = await mountSeat();
    act(() => {
      beginOrderFlight({ orderId: 'order-run', appId: 'terminal', appName: 'Terminal' });
    });
    const ticker = await waitFor(() => {
      const el = tickerIn(container);
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(ticker.getAttribute(ORDER_TICKER_STATE_ATTR)).toBe('running');
    expect(ticker.textContent).toBe('Working in Terminal…');
  });
});

/* ------------------------------------------------------------------------- */
/* The pusher gate — WHICH factor dropped the sentence (F-13's discrimination) */
/* ------------------------------------------------------------------------- */

describe('the reply gate — discriminated, not assumed', () => {
  it('DROPS a push with NO generation in flight (the lever shape round 1 measured)', async () => {
    const { container } = await mountSeat();
    const sentence = terminalOrderRefusalReply('unestablished');

    // The control: the seat has no bubble at rest, so an absent bubble after the
    // push is a real drop and not a bubble that was never mounted.
    expect(container.querySelector(`[data-testid="${REPLY_SURFACE_TESTID}"]`)).toBeNull();

    act(() => { pushAppOpenReply({ kind: 'success', text: sentence }); });

    expect(container.querySelector(`[data-testid="${REPLY_SURFACE_TESTID}"]`)).toBeNull();
    expect(container.textContent ?? '').not.toContain(sentence);

    // The ticker is INDEPENDENT of that gate: the same sentence is on screen
    // because the FLIGHT carries it.
    settleRefusedFlight(sentence);
    await waitFor(() => expect(tickerIn(container)?.textContent).toBe(sentence));
    expect(container.textContent ?? '').toContain(sentence);
  });

  it('LANDS the same push while a skills generation is in flight and unsettled', async () => {
    const { ref, container } = await mountSeat();
    const sentence = terminalOrderRefusalReply('unestablished');

    // The PRODUCT path: a typed turn (skills offered), which is how a real
    // `order` selection reaches the dispatcher.
    act(() => { ref.current?.ask('run it in the terminal'); });
    expect(generations).toHaveLength(1);
    expect(generations[0].options.offerSkills).toBe(true);

    // The model selects the order skill — the settle is DEFERRED, the generation
    // stays in flight (exactly the state a refusal is pushed in).
    act(() => {
      generations[0].onSkillCall({
        skill: 'order',
        arguments: { action: 'terminal.run_command', arguments: { text: 'echo hi' } },
      });
    });
    act(() => { pushAppOpenReply({ kind: 'success', text: sentence }); });

    await waitFor(() => {
      const bubble = container.querySelector(`[data-testid="${REPLY_SURFACE_TESTID}"]`);
      expect(bubble).not.toBeNull();
      expect(bubble?.textContent ?? '').toContain(sentence);
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('control: the SAME push is dropped once that generation has SETTLED', async () => {
    const { ref, container } = await mountSeat();
    const first = terminalOrderRefusalReply('absent');
    const second = terminalOrderRefusalReply('target-changed');

    act(() => { ref.current?.ask('run it in the terminal'); });
    expect(generations).toHaveLength(1);
    act(() => { pushAppOpenReply({ kind: 'success', text: first }); });
    await waitFor(() => {
      const bubble = container.querySelector(`[data-testid="${REPLY_SURFACE_TESTID}"]`);
      expect(bubble?.textContent ?? '').toContain(first);
    });

    // Settle the generation (no skill call ⇒ `onDone` settles it).
    act(() => { generations[0].onDone(); });
    act(() => { pushAppOpenReply({ kind: 'success', text: second }); });

    const bubble = container.querySelector(`[data-testid="${REPLY_SURFACE_TESTID}"]`);
    expect(bubble?.textContent ?? '').toContain(first);
    expect(bubble?.textContent ?? '').not.toContain(second);
  });
});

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
 *
 * # Spec #3295 R3-C — the seat anchor is PORTALLED (the stacking half)
 *
 * R2-C made the row exist; it was still painted BENEATH a maximised app frame,
 * because the anchor was `z-index: auto` inside `Home.tsx`'s transformed desktop
 * box — the same stacking context the window frames sit in. The confirmation
 * dialog had that defect in round 1 and was fixed by being portalled; this is the
 * second surface of the same class, so it takes the SAME mechanism. The legs below
 * pin the four properties that make that work and that a regression would break:
 * the anchor is outside the entity's subtree, it is `position: fixed`, it carries
 * `ORDER_TICKER_SEAT_Z` with `max(frameZ) < 1300 < dialogZ`, and it renders NOTHING
 * until the avatar has been measured (never at `0,0`).
 *
 * jsdom CANNOT paint, so no leg here claims a pixel is on top — the stack is
 * proven as resolved LAYERS (the window store's own numbers, the theme's own
 * `modal` token) plus the DOM properties, with the layout stood up by
 * `installSeatLayout`. The live `elementsFromPoint` receipt is the Tester's row.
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
  readOrderFlight,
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
import {
  ORDER_TICKER_SEAT_ANCHOR_TESTID,
  ORDER_TICKER_SEAT_GAP,
  ORDER_TICKER_SEAT_WIDTH,
  ORDER_TICKER_SEAT_Z,
  seatTickerRect,
} from '@/shared/components/companion/OrderTicker';
import { ORDER_TICKER_ROW_H, REPLY_MARGIN } from '@/shared/components/companion/replySurfaceLayout';
import type { ReplyAvatarRect } from '@/shared/components/companion/replySurfaceLayout';
import { system } from '@/app/theme/system';
import {
  getWindowSnapshot,
  openWindow,
  resetWindowStoreForTests,
} from '@/shared/window-system/windowStore';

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

const tickerIn = (): HTMLElement | null =>
  document.body.querySelector(`[data-testid="${ORDER_TICKER_TESTID}"]`);

/**
 * The seat anchor is PORTALLED to `document.body` (spec #3295 R3-C), so it is no
 * longer inside the render container — deliberate, and asserted below: escaping
 * the entity's own subtree is what takes the row out of `Home.tsx`'s transformed
 * desktop box, the stacking context the window frames live in.
 */
const seatAnchorIn = (): HTMLElement | null =>
  document.body.querySelector(`[data-testid="${ORDER_TICKER_SEAT_ANCHOR_TESTID}"]`);

/**
 * jsdom implements NO layout: `offsetParent` is always `null` and every offset
 * dimension is `0`, so `measureAvatarRect` — the entity's ONE measurement — cannot
 * derive the seat box and `avatarRect` stays `null`. Since R3-C the seat anchor is
 * GATED on that measured rect (it must never paint at `0,0`), so the DOM legs
 * install the smallest honest layout: the offset chain's ROOT reports the seat
 * slot's viewport origin. Nothing else is fabricated — the avatar's width/height
 * already fall back to the declared seat table inside `completeAvatarRect`.
 *
 * This is a jsdom stand-in for a measurement, and the LIVE stacking receipt stays
 * the Tester's row: a unit leg can prove the property (`position: fixed`, the
 * layer, the derived px), never that a painted pixel is on top.
 */
const SEAT_ORIGIN = { left: 760, top: 220 };
const SEAT_SIDE = 160;

let offsetParentDescriptor: PropertyDescriptor | undefined;

function installSeatLayout(origin: { left: number; top: number } = SEAT_ORIGIN): void {
  const slot = document.createElement('div');
  const rect = {
    x: origin.left,
    y: origin.top,
    left: origin.left,
    top: origin.top,
    right: origin.left + SEAT_SIDE,
    bottom: origin.top + SEAT_SIDE,
    width: SEAT_SIDE,
    height: SEAT_SIDE,
    toJSON: () => ({}),
  } as DOMRect;
  slot.getBoundingClientRect = () => rect;
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get: () => slot,
  });
}

/** The pre-first-measurement state, driven: no offset chain at all. */
function removeSeatLayout(): void {
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get: () => null,
  });
}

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
  resetWindowStoreForTests();

  // The ONE measurement, stood up for jsdom (see `installSeatLayout`).
  offsetParentDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
  installSeatLayout();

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
  resetWindowStoreForTests();
  localStorage.clear();
  // `vi.restoreAllMocks()` cannot restore a hand-installed accessor — undo it here
  // so the stand-in layout never leaks into another file's module graph.
  if (offsetParentDescriptor !== undefined) {
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', offsetParentDescriptor);
  }
  offsetParentDescriptor = undefined;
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
      const el = tickerIn();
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
    expect(seatAnchorIn()).not.toBeNull();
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

    await waitFor(() => expect(tickerIn()).not.toBeNull());
    expect(document.body.querySelectorAll(`[data-testid="${ORDER_TICKER_TESTID}"]`)).toHaveLength(1);
    // The composer is overlay-only; were it mounted here the seat would show two
    // records and the overlay's own row could be a second announcement.
    expect(container.querySelector(`[data-testid="${COMPANION_COMPOSER_TESTID}"]`)).toBeNull();
  });

  it('renders nothing with no flight — the surface never invents a record', async () => {
    await mountSeat();
    expect(tickerIn()).toBeNull();
    expect(seatAnchorIn()).toBeNull();
  });

  it('the running state names the ORIGINAL app (the row is the record, not a spinner)', async () => {
    await mountSeat();
    act(() => {
      beginOrderFlight({ orderId: 'order-run', appId: 'terminal', appName: 'Terminal' });
    });
    const ticker = await waitFor(() => {
      const el = tickerIn();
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
    // because the FLIGHT carries it — in the DOCUMENT, and (R3-C) NOT in this
    // entity's subtree, which is what the portal buys.
    settleRefusedFlight(sentence);
    await waitFor(() => expect(tickerIn()?.textContent).toBe(sentence));
    expect(container.textContent ?? '').not.toContain(sentence);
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

/* ------------------------------------------------------------------------- */
/* R3-C — the seat placement: pure, clamped, viewport-relative (F-13)         */
/* ------------------------------------------------------------------------- */

describe('R3-C — seatTickerRect is the ONE copy of the seat arithmetic', () => {
  const VIEWPORT = { width: 1024, height: 768 };

  const rectAt = (left: number, top: number): ReplyAvatarRect => ({
    left,
    top,
    right: left + SEAT_SIDE,
    bottom: top + SEAT_SIDE,
    width: SEAT_SIDE,
    height: SEAT_SIDE,
  });

  it('is the SHIPPED geometry: 12 px left of the avatar, vertically centred, 240 wide', () => {
    const placement = seatTickerRect(rectAt(SEAT_ORIGIN.left, SEAT_ORIGIN.top), VIEWPORT);

    // Derived, not a magic pair: the old `right: calc(100% + 12px)` against the
    // 160 px seat box, and `top: 50%; translateY(-50%)` against the row height.
    expect(placement).toEqual({
      left: SEAT_ORIGIN.left - ORDER_TICKER_SEAT_GAP - ORDER_TICKER_SEAT_WIDTH,
      top: SEAT_ORIGIN.top + SEAT_SIDE / 2 - ORDER_TICKER_ROW_H / 2,
    });
    // The gap is EXTRACTED, not changed: round 2's anchor painted at exactly 12.
    expect(ORDER_TICKER_SEAT_GAP).toBe(12);
    expect(ORDER_TICKER_SEAT_WIDTH).toBe(240);
  });

  it('clamps a seat near the LEFT edge inside REPLY_MARGIN — clamped, never flipped', () => {
    const placement = seatTickerRect(rectAt(40, 220), VIEWPORT);
    // Control: the unclamped derivation runs off the viewport, so this leg is not
    // passing on a geometry that never clamps.
    expect(40 - ORDER_TICKER_SEAT_GAP - ORDER_TICKER_SEAT_WIDTH).toBeLessThan(0);
    expect(placement.left).toBe(REPLY_MARGIN);
    // Still the LEFT side: a flip would put the row at the avatar's right edge.
    expect(placement.left).toBeLessThan(40);
  });

  it('clamps a seat near the BOTTOM inside REPLY_MARGIN, keeping the row fully on screen', () => {
    const bottomSeat = seatTickerRect(rectAt(760, VIEWPORT.height - 8), VIEWPORT);
    expect(bottomSeat.top).toBe(VIEWPORT.height - ORDER_TICKER_ROW_H - REPLY_MARGIN);
    expect(bottomSeat.top + ORDER_TICKER_ROW_H).toBeLessThanOrEqual(VIEWPORT.height - REPLY_MARGIN);
    // Control: the unclamped centre would start below the viewport.
    expect(VIEWPORT.height - 8 + SEAT_SIDE / 2 - ORDER_TICKER_ROW_H / 2).toBeGreaterThan(
      VIEWPORT.height,
    );
  });

  it('a NARROW window with the seat at its right edge keeps the row fully on screen', () => {
    const narrow = { width: 640, height: 480 };
    const placement = seatTickerRect(rectAt(700, 200), narrow);
    expect(placement.left).toBe(narrow.width - ORDER_TICKER_SEAT_WIDTH - REPLY_MARGIN);
    expect(placement.left).toBeGreaterThanOrEqual(REPLY_MARGIN);
    expect(placement.left + ORDER_TICKER_SEAT_WIDTH).toBeLessThanOrEqual(
      narrow.width - REPLY_MARGIN,
    );
  });

  it('below the minimum usable width the leading inset WINS — never off-screen left', () => {
    const tiny = { width: 200, height: 320 };
    const placement = seatTickerRect(rectAt(100, 100), tiny);
    expect(placement.left).toBe(REPLY_MARGIN);
    expect(placement.top).toBeGreaterThanOrEqual(REPLY_MARGIN);
    expect(placement.top).toBeLessThanOrEqual(tiny.height - ORDER_TICKER_ROW_H - REPLY_MARGIN);
  });

  it('always inside the viewport margin for a sweep of seat positions', () => {
    for (const left of [-400, 0, 40, 320, 760, 1000, 1600]) {
      for (const top of [-400, 0, 120, 400, 760, 1000]) {
        const { left: l, top: t } = seatTickerRect(rectAt(left, top), VIEWPORT);
        expect(l).toBeGreaterThanOrEqual(REPLY_MARGIN);
        expect(l + ORDER_TICKER_SEAT_WIDTH).toBeLessThanOrEqual(VIEWPORT.width - REPLY_MARGIN);
        expect(t).toBeGreaterThanOrEqual(REPLY_MARGIN);
        expect(t + ORDER_TICKER_ROW_H).toBeLessThanOrEqual(VIEWPORT.height - REPLY_MARGIN);
      }
    }
  });
});

/* ------------------------------------------------------------------------- */
/* R3-C — the anchor is PORTALLED, fixed and layered (the stacking fix)       */
/* ------------------------------------------------------------------------- */

/**
 * The app theme's RESOLVED zIndex step, read from the emitted token CSS — the same
 * surface a `zIndex="modal"` prop resolves against. Never a hardcoded 1400: a theme
 * that moved the dialog below the record reddens here instead of silently
 * stacking wrong.
 */
function resolvedZIndex(step: string): number {
  const tokenCss = system.getTokenCss() as Record<string, unknown>;
  const layer = tokenCss['@layer tokens'] as
    | Record<string, Record<string, string>>
    | Array<Record<string, Record<string, string>>>;
  const vars = (Array.isArray(layer) ? layer[0] : layer)['&:where(html, .chakra-theme)'];
  const keys = Object.keys(vars).filter((k) => k.startsWith('--chakra-z-index-'));
  // Readable, not assumed: an absent namespace reddens HERE and prints the keys.
  expect(keys.length).toBeGreaterThan(0);
  const name = `--chakra-z-index-${step}`;
  expect(keys).toContain(name);
  const value = Number(vars[name]);
  expect(Number.isFinite(value), `${name} resolved to ${String(vars[name])}`).toBe(true);
  return value;
}

describe('R3-C — the seat anchor escapes the frames’ stacking context', () => {
  it('is portalled OUT of the entity subtree, position:fixed at the measured rect', async () => {
    const { container } = await mountSeat();
    settleRefusedFlight(terminalOrderRefusalReply('absent'));

    const anchor = await waitFor(() => {
      const el = seatAnchorIn();
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });

    // THE property: outside the entity's subtree. `Home.tsx:282` scopes `position:
    // fixed` windows inside the transformed desktop box, and every in-flow
    // descendant paints inside that stacking context — the box a maximised frame
    // covered the row with in round 2. A portal leaves it; an absolute anchor
    // cannot. (jsdom cannot paint: the LIVE `elementsFromPoint` receipt is the
    // Tester's row.)
    expect(container.contains(anchor)).toBe(false);
    expect(document.body.contains(anchor)).toBe(true);

    expect(anchor.style.position).toBe('fixed');
    // The property that puts it above the frames, not a nudge.
    expect(anchor.style.zIndex).toBe(String(ORDER_TICKER_SEAT_Z));
    expect(anchor.style.width).toBe(`${ORDER_TICKER_SEAT_WIDTH}px`);
    // Placed from the MEASURED avatar rect, in viewport px (the lost containing
    // block's arithmetic is `seatTickerRect`).
    expect(anchor.style.left).toBe(
      `${SEAT_ORIGIN.left - ORDER_TICKER_SEAT_GAP - ORDER_TICKER_SEAT_WIDTH}px`,
    );
    expect(anchor.style.top).toBe(`${SEAT_ORIGIN.top + SEAT_SIDE / 2 - ORDER_TICKER_ROW_H / 2}px`);
  });

  it('renders NOTHING before the avatar is measured — never at (0,0)', async () => {
    // The pre-first-measurement state, driven: no offset chain exists, so
    // `measureAvatarRect` cannot resolve `avatarRect`.
    removeSeatLayout();
    await mountSeat();
    settleRefusedFlight(terminalOrderRefusalReply('absent'));
    await act(async () => {});

    // The record EXISTS — the absence below is the GATE, not a missing flight.
    expect(readOrderFlight()?.state).toBe('refused');
    expect(seatAnchorIn()).toBeNull();
    expect(tickerIn()).toBeNull();
  });

  it('sits above every window frame and below the confirmation dialog (three layers, driven)', () => {
    // The FRAME layer, from the real store: it assigns 1..N and never a literal.
    openWindow({ id: 'terminal', title: 'Terminal', icon: null, component: null });
    openWindow({ id: 'mission-monitor', title: 'Mission Monitor', icon: null, component: null });
    const frameZ = Math.max(...getWindowSnapshot().map((w) => w.zIndex));
    // The DIALOG layer, from the app's own theme (`OrderConfirmation` uses the
    // `modal` step) — not a hardcoded 1400.
    const dialogZ = resolvedZIndex('modal');

    expect(frameZ).toBeGreaterThan(0);
    // The contract: max(frameZ) < ORDER_TICKER_SEAT_Z < dialogZ.
    expect(frameZ).toBeLessThan(ORDER_TICKER_SEAT_Z);
    expect(ORDER_TICKER_SEAT_Z).toBeLessThan(dialogZ);
    // And it must clear the launcher chrome overlay's 1200 step (a 1200 tie, i.e.
    // `banner`, is why the layer is a number and not a semantic token).
    expect(ORDER_TICKER_SEAT_Z).toBeGreaterThan(1200);
  });
});

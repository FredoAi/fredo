/**
 * Spec #3245 ST-4 — AC3's regression proof: the untouched capabilities stay OUT
 * of the order classification (QA row F-C13 / R-3a).
 *
 * AC3 says today's non-destructive behaviours are unchanged: opening an app,
 * closing an app and toggling a mode are their OWN skills on the ONE
 * `llm-skill-call` channel, and the fourth filter (`order`) that landed with
 * #3243 must never acquire them. That claim has to be DISCRIMINATING, so this
 * suite mounts the SHIPPED host — `useAppOpenRequests`, `useDoomModeSkill` and
 * `useOrderSkillDispatch` together, the way the Home tree mounts them — and
 * drives the shipped channel the way the model does.
 *
 * What each row pins, and the world it rejects:
 *
 *   1. An `open_app`, a `close_app` and a `doom_mode` selection each move NONE of
 *      the order observables: `readOrderFlight()` stays null, no confirmation is
 *      requested, nothing is spoken on the order speech seam, and the registered
 *      order surfaces are untouched, while the pushed reply is the OWNING
 *      filter's sentence — never the ask. The defect world is a route through
 *      `resolveOrderDecision`: a toggle that produces a spurious flight (and, on
 *      an unresolvable id, a spurious question) for state the user did not
 *      classify as an order.
 *   2. **A non-vacuity control in the same test.** An `order` selection on that
 *      SAME mounted channel DOES create a flight and pushes exactly one reply.
 *      Without it "nothing happened" and "the harness is dead" are the same
 *      reading — the failing mode this suite exists to exclude.
 *   3. An in-flight order is not disturbed by a non-order selection: the flight
 *      record and the pending confirmation are the SAME observables afterwards,
 *      and the three owning filters still each answer.
 *
 * The three owning modules are consumed, never edited (AC3): the assertions read
 * their shipped sentences through their own exported formatters/constants, so a
 * rewrite of the copy moves this suite instead of passing silently.
 */

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { adapterBridge } from '../../utils/adapterBridge';
import { registerAppOpenReplyPusher } from '../../components/companion/skillBridge';
import {
  appCloseNotOpenReply,
  appOpenSuccessReply,
  type AppOpenReply,
} from '../../components/companion/appOpenReply';
import {
  CLOSE_APP_SKILL_NAME,
  OPEN_APP_SKILL_NAME,
  useAppOpenRequests,
} from '../../../applications/home/hooks/useAppOpenRequests';
import type { FredoApplicationClass } from '../../classes/FredoApplicationClass';
import { DOOM_MODE_EVENT, DOOM_MODE_INACTIVE_STATUS, DOOM_MODE_SKILL } from '../../doom-mode/types';
import { DOOM_MODE_ENGAGED_REPLY, useDoomModeSkill } from '../../doom-mode/useDoomModeSkill';
import { resetWindowStoreForTests } from '../../window-system/windowStore';
import { placeFredo, resetPlacementForTests } from '../../placement/placementStore';
import {
  readCompanionSpeechReceipt,
  resetCompanionSpeechForTests,
} from '../../companion/companionSpeech';
import {
  ORDER_SKILL_NAME,
  resetOrderRunSelectionsForTests,
  useOrderSkillDispatch,
} from '../useOrderSkillDispatch';
import {
  readOrderConfirmationRequest,
  readOrderFlight,
  resetOrderFlightForTests,
} from '../orderFlight';
import { resetOrderGrantsForTests } from '../confirmGate';
import { resetOrderUndoForTests } from '../orderUndo';
import { listOrderSurfaceAppIds, resetOrderSurfacesForTests } from '../actionRisk';
import { orderAskWhichActionReply, orderPerformedReply } from '../orderReply';
import {
  WIREFRAME_ORDER_SURFACE,
  registerWireframeOrderSurface,
} from '../wireframeOrderSurface';

// ── Fixtures ─────────────────────────────────────────────────────────────────

/** Home's addressable feature (the `open_app` / `close_app` target). */
const MISSION_MONITOR = {
  id: 'mission-monitor',
  name: 'Mission Monitor',
  showable: true,
} as unknown as FredoApplicationClass;

const FEATURES: readonly FredoApplicationClass[] = [MISSION_MONITOR];

/** The placed app the order dispatcher acts for (`placeFredo` target). */
const PLACED_APP_ID = 'wireframe';
const PLACED_APP_NAME = 'Wireframe';

/**
 * The question the order filter WOULD push if one of the three selections had
 * been routed through the decision — derived from the app's OWN declarations, so
 * the "no ask" leg is a named sentence rather than "some text".
 */
const THE_ASK_QUESTION = orderAskWhichActionReply(
  PLACED_APP_NAME,
  WIREFRAME_ORDER_SURFACE.actions.map((action) => action.label),
);

type Handler = (payload: never) => void;

/** Every listener registered on one event, in mount order (one per filter). */
let handlers: Record<string, Handler[]>;
let invokeMock: ReturnType<typeof vi.fn>;
/** The replies the four filters pushed through the shipped bridge. */
let pushed: AppOpenReply[];
let unregisterPusher: (() => void) | null = null;
let disposeSurface: (() => void) | null = null;

// ── The order observables a NON-order selection must not move ────────────────

/**
 * Read every order observable at once. Taken BEFORE a selection and compared
 * after it, so the claim is "unchanged", not "empty at some convenient moment".
 */
function readOrderObservables() {
  return {
    flight: readOrderFlight(),
    confirmation: readOrderConfirmationRequest(),
    speech: readCompanionSpeechReceipt(),
    registeredApps: [...listOrderSurfaceAppIds()],
  };
}

/**
 * Assert the three non-order skills left the order side of the product exactly
 * as they found it — and that "as they found it" was the ABSENT world, so a
 * harness that happened to start dirty cannot pass.
 */
function expectOrderSideUntouched(before: ReturnType<typeof readOrderObservables>): void {
  // The baseline itself: nothing order-shaped existed before the selection.
  expect(before.flight).toBeNull();
  expect(before.confirmation).toBeNull();
  expect(before.speech).toBeNull();

  // …and after it.
  expect(readOrderFlight()).toBeNull();
  expect(readOrderConfirmationRequest()).toBeNull();
  expect(readCompanionSpeechReceipt()).toBeNull();
  expect(listOrderSurfaceAppIds()).toEqual(before.registeredApps);
}

/** True iff `text` is the ask (the one sentence an order decision can ask). */
function isTheAsk(text: string): boolean {
  return text === THE_ASK_QUESTION;
}

// ── Harness ─────────────────────────────────────────────────────────────────

beforeEach(() => {
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetOrderRunSelectionsForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetWindowStoreForTests();

  handlers = {};
  // The backend the shipped filters talk to. `get_doom_mode_status` seeds
  // `useDoomMode`; the rest are the three selections' own commands.
  invokeMock = vi.fn(async (command: string) => {
    if (command === 'get_doom_mode_status') return DOOM_MODE_INACTIVE_STATUS;
    if (command === 'enter_doom_mode') {
      return {
        success: true,
        phase: 'active',
        active: true,
        voiceSuppressed: true,
        origin: 'voice',
        error: null,
        code: null,
      };
    }
    if (command === 'exit_doom_mode') {
      return {
        success: true,
        phase: 'inactive',
        active: false,
        voiceSuppressed: false,
        origin: null,
        error: null,
        code: null,
      };
    }
    if (command === 'close_app_window') return false;
    if (command === 'run_open_app_cli') return { exitCode: 0, outcome: 'opened', message: null };
    return undefined;
  });
  const listenMock = vi.fn(async (event: string, handler: Handler) => {
    (handlers[event] ??= []).push(handler);
    return vi.fn();
  });
  adapterBridge.setListen(listenMock as never);
  adapterBridge.setInvoke(invokeMock as never);

  pushed = [];
  unregisterPusher = registerAppOpenReplyPusher((reply) => pushed.push(reply));
  // The Wireframe surface is registered by the product at the editor's mount;
  // here it is the fixture that makes an `order` selection dispatchable AND the
  // registry whose constancy the non-order rows assert.
  disposeSurface = registerWireframeOrderSurface();
  // A resolved target is the ordinary order case (`readPlacement()` drives it).
  placeFredo(PLACED_APP_ID, PLACED_APP_NAME);
});

afterEach(() => {
  cleanup();
  disposeSurface?.();
  disposeSurface = null;
  unregisterPusher?.();
  unregisterPusher = null;
  adapterBridge.setListen(undefined as never);
  adapterBridge.setInvoke(undefined as never);
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetOrderRunSelectionsForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetWindowStoreForTests();
  vi.restoreAllMocks();
});

/**
 * Mount the SHIPPED host: the three filters that share `llm-skill-call`, in one
 * React tree, all listening on the real channel.
 */
async function mountShippedHost(): Promise<void> {
  const openFeatureWindow = vi.fn();
  renderHook(() => {
    useAppOpenRequests({ openFeatureWindow, features: FEATURES });
    useDoomModeSkill();
    useOrderSkillDispatch();
  });

  // Exactly THREE filters subscribe to the one channel (open/close, doom, order).
  await waitFor(() => expect(handlers['llm-skill-call']).toHaveLength(3));
  await waitFor(() =>
    expect(handlers['app-open-request']).toHaveLength(1),
  );
  // `useDoomMode` seeds the mode, then subscribes — the observable "seed applied"
  // sentinel, so a later `exit` reads a settled `statusRef`.
  await waitFor(() =>
    expect(invokeMock).toHaveBeenCalledWith('get_doom_mode_status', undefined),
  );
  await waitFor(() => expect(handlers[DOOM_MODE_EVENT]).toHaveLength(1));
  // The order filter's own TURN BOUNDARY (Spec #3433): the generation's terminal
  // event, which is what materialises an accumulated selection into a run.
  await waitFor(() => expect(handlers['llm-done']).toHaveLength(1));
  await act(async () => {});
}

/** Deliver one `llm-skill-call` the way the transport does: to EVERY filter. */
async function emitSkillCall(payload: unknown): Promise<void> {
  const listeners = handlers['llm-skill-call'] ?? [];
  expect(listeners.length).toBe(3);
  await act(async () => {
    for (const listener of listeners) listener(payload as never);
  });
}

/**
 * Deliver the turn's TERMINAL event (`llm-done`) — the shipped generation
 * boundary the order filter closes its run on (`useOrderSkillDispatch.ts`). An
 * `order` selection only OPENS the turn's accumulation; the run it becomes is
 * dispatched here, so every order selection below is followed by one of these —
 * the pattern the durable `order-run` rows state ("N takes, N emits, one
 * `llm-done`").
 */
async function finishTurn(): Promise<void> {
  const listeners = handlers['llm-done'] ?? [];
  expect(listeners.length).toBe(1);
  await act(async () => {
    for (const listener of listeners) listener(undefined as never);
  });
}

/** Await the next pushed reply (the skill paths are async by contract). */
async function expectReplyCount(count: number): Promise<void> {
  await waitFor(() => expect(pushed).toHaveLength(count));
}

// ── R-3a — the three selections create NO order record, NO ask ───────────────

describe("AC3 — an open_app selection is the open filter's, not the order dispatcher's", () => {
  it('creates no flight, requests no confirmation, asks nothing, and still says `Opening Mission Monitor`', async () => {
    await mountShippedHost();
    const before = readOrderObservables();

    await emitSkillCall({ skill: OPEN_APP_SKILL_NAME, arguments: { app: 'mission-monitor' } });
    // The instant the selection is delivered: no order record.
    expect(readOrderFlight()).toBeNull();
    await expectReplyCount(1);

    // The OWNING filter answered, in its own shipped sentence (AC3's copy arm).
    expect(pushed[0]).toEqual({
      kind: 'success',
      text: appOpenSuccessReply('Mission Monitor'),
    });
    // It is the open filter's path — the CLI round trip is still the opener's.
    expect(invokeMock).not.toHaveBeenCalledWith('run_open_app_cli', expect.anything());

    // …and the order side never moved.
    expectOrderSideUntouched(before);
    expect(pushed.some((reply) => reply.kind === 'ambiguous')).toBe(false);
    expect(pushed.some((reply) => isTheAsk(reply.text))).toBe(false);
  });
});

describe("AC3 — a close_app selection is the close filter's, not the order dispatcher's", () => {
  it("creates no flight, requests no confirmation, asks nothing, and still says `Mission Monitor isn't open`", async () => {
    await mountShippedHost();
    const before = readOrderObservables();

    await emitSkillCall({ skill: CLOSE_APP_SKILL_NAME, arguments: { app: 'mission-monitor' } });
    await expectReplyCount(1);

    // The close filter ran the shipped close path (its own backend command)…
    expect(invokeMock).toHaveBeenCalledWith('close_app_window', { appId: 'mission-monitor' });
    // …and told the truth in its own sentence: nothing was open.
    expect(pushed[0]).toEqual({
      kind: 'failed',
      text: appCloseNotOpenReply('Mission Monitor'),
    });

    expectOrderSideUntouched(before);
    expect(pushed.some((reply) => reply.kind === 'ambiguous')).toBe(false);
    expect(pushed.some((reply) => isTheAsk(reply.text))).toBe(false);
  });
});

describe("AC3 — a doom_mode selection is the doom filter's, not the order dispatcher's", () => {
  it('creates no flight, requests no confirmation, asks nothing, and still says `Doom Mode engaged.`', async () => {
    await mountShippedHost();
    const before = readOrderObservables();

    await emitSkillCall({ skill: DOOM_MODE_SKILL, arguments: { action: 'enter' } });
    await expectReplyCount(1);

    // The doom filter drove its own mode command and used its own copy source.
    expect(invokeMock).toHaveBeenCalledWith('enter_doom_mode', { origin: 'voice' });
    expect(pushed[0]).toEqual({ kind: 'success', text: DOOM_MODE_ENGAGED_REPLY });
    expect(DOOM_MODE_ENGAGED_REPLY).toBe('Doom Mode engaged.');

    expectOrderSideUntouched(before);
    expect(pushed.some((reply) => reply.kind === 'ambiguous')).toBe(false);
    expect(pushed.some((reply) => isTheAsk(reply.text))).toBe(false);
  });
});

describe('AC3 — non-vacuity control: the SAME mounted channel DOES dispatch an order', () => {
  it('an `order` selection creates a flight and pushes exactly one reply', async () => {
    await mountShippedHost();
    const before = readOrderObservables();

    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: { action: 'wireframe.selection.describe' },
    });
    await finishTurn();
    await expectReplyCount(1);

    // A flight EXISTS and settled `done` — the record a toggle must never mint.
    expect(readOrderFlight()).not.toBeNull();
    expect(readOrderFlight()?.state).toBe('done');
    expect(readOrderFlight()?.appId).toBe(PLACED_APP_ID);
    // Exactly ONE reply, the dispatcher's performed sentence…
    expect(pushed).toEqual([
      { kind: 'success', text: orderPerformedReply(PLACED_APP_NAME, 'Describe selection') },
    ]);
    // …and it is the sentence the speech seam carries (one datum, two surfaces).
    expect(readCompanionSpeechReceipt()?.text).toBe(pushed[0].text);

    // The control differs from the baseline on every observable a toggle left
    // alone: that difference is what makes the three rows above evidence.
    expect(before.flight).toBeNull();
    expect(readOrderFlight()).not.toEqual(before.flight);
    expect(readCompanionSpeechReceipt()).not.toEqual(before.speech);
  });
});

// ── R-3a edges — one turn, and a selection during an in-flight order ─────────

describe('AC3 edge — all three selections in one turn', () => {
  it('each owning filter answers once, no order activity appears, and an order selection in the same turn still runs', async () => {
    await mountShippedHost();
    const before = readOrderObservables();

    await emitSkillCall({ skill: OPEN_APP_SKILL_NAME, arguments: { app: 'mission-monitor' } });
    await expectReplyCount(1);
    await emitSkillCall({ skill: CLOSE_APP_SKILL_NAME, arguments: { app: 'mission-monitor' } });
    await expectReplyCount(2);
    await emitSkillCall({ skill: DOOM_MODE_SKILL, arguments: { action: 'enter' } });
    await expectReplyCount(3);

    // Three selections, three OWNING sentences — no fourth voice, no question.
    expect(pushed.map((reply) => reply.text)).toEqual([
      appOpenSuccessReply('Mission Monitor'),
      appCloseNotOpenReply('Mission Monitor'),
      DOOM_MODE_ENGAGED_REPLY,
    ]);
    expect(pushed.map((reply) => reply.kind)).toEqual(['success', 'failed', 'success']);
    expectOrderSideUntouched(before);

    // The in-test control: the channel is live, and the NEXT selection is an
    // order that the dispatcher does handle in the same mounted host.
    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: { action: 'wireframe.selection.describe' },
    });
    await finishTurn();
    await expectReplyCount(4);
    expect(pushed[3].text).toBe(orderPerformedReply(PLACED_APP_NAME, 'Describe selection'));
    expect(readOrderFlight()?.state).toBe('done');
  });
});

describe('AC3 edge — a selection while an order flight is in flight', () => {
  it('leaves the flight and the pending confirmation untouched', async () => {
    await mountShippedHost();

    // A `changing` order stops at the confirmation: the flight is LIVE here.
    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: { action: 'wireframe.element.fill' },
    });
    await finishTurn();
    await waitFor(() => expect(readOrderFlight()?.state).toBe('needs-confirmation'));
    const flight = readOrderFlight();
    const confirmation = readOrderConfirmationRequest();
    expect(confirmation).not.toBeNull();
    const repliesBefore = pushed.length;
    expect(repliesBefore).toBe(1);

    await emitSkillCall({ skill: OPEN_APP_SKILL_NAME, arguments: { app: 'mission-monitor' } });
    await expectReplyCount(repliesBefore + 1);
    await emitSkillCall({ skill: CLOSE_APP_SKILL_NAME, arguments: { app: 'mission-monitor' } });
    await expectReplyCount(repliesBefore + 2);
    await emitSkillCall({ skill: DOOM_MODE_SKILL, arguments: { action: 'enter' } });
    await expectReplyCount(repliesBefore + 3);

    // The order record and the user's pending decision are the SAME ones — a
    // non-order selection neither clears, re-keys nor re-settles them.
    expect(readOrderFlight()).toBe(flight);
    expect(readOrderFlight()?.state).toBe('needs-confirmation');
    expect(readOrderConfirmationRequest()).toBe(confirmation);
    // The confirmation dialog was never replaced by an ask.
    expect(pushed.some((reply) => isTheAsk(reply.text))).toBe(false);
    expect(pushed.slice(repliesBefore).map((reply) => reply.text)).toEqual([
      appOpenSuccessReply('Mission Monitor'),
      appCloseNotOpenReply('Mission Monitor'),
      DOOM_MODE_ENGAGED_REPLY,
    ]);
  });
});

/**
 * Spec #3433 ST-R5-1 — the run carrier's ASK ORDER.
 *
 * `runInstalledOrderSteps` had the defect class the whole spec exists to remove: it
 * CLAIMED a timeout it never had. `adapterBridge.listen` returns a promise, so the
 * reply handler is registered with the bridge a microtask AFTER `listen()` is called —
 * while the ask was issued synchronously on the next statement. The host answers a
 * refusal in the SAME millisecond it is asked (`{ok:false, reason:'not-open'}`), so the
 * reply landed before any handler existed, the event plumbing dropped it, and the only
 * thing left that could settle the run was the 8 s backstop — which then named a
 * `step-timeout` for a host that had already answered.
 *
 * This file is the PRODUCT-SIDE executable arm (the durable pin
 * `.opencode/tests/order-run/carrier-ask-order.ps1` runs it as its truth proof):
 *
 *   1. an instant answer is CONSUMED (`report-unavailable` + `not-open`, never
 *      `step-timeout`) — and the mock models the real drop, so the pre-fix ordering
 *      reproduces `step-timeout` here rather than merely turning green after the fix;
 *   2. the ordering itself is `['listen','emit']`;
 *   3. the 8 s backstop still EXISTS and still works — it is not shortened, not moved
 *      and not removed: advancing exactly `INSTALLED_ORDER_RUN_TIMEOUT_MS` settles
 *      `step-timeout`, one millisecond less does not;
 *   4. a registration that FAILS settles the typed no-report token — never a throw,
 *      never a silent wait.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE,
  INSTALLED_ORDER_RUN_STEP_TIMEOUT,
  INSTALLED_ORDER_RUN_TIMEOUT_MS,
  INSTALLED_SNAPSHOT_REPLY_EVENT,
  INSTALLED_SNAPSHOT_REQUEST_EVENT,
  runInstalledOrderSteps,
} from '@/shared/app-agent';

/** The bridge call order, so the ordering itself is a reading and not a claim. */
const callLog: string[] = [];

/**
 * The handler the BRIDGE knows about, or `undefined` when none is registered yet.
 *
 * This is the load-bearing part of the mock: the real `listen` resolves only once the
 * bridge has registered the handler, and the carrier's `.then` runs after that. So the
 * handler appears one microtask after `listen()` is called — which is exactly the window
 * an ask issued on the next statement misses.
 */
const registered: { current: ((payload: unknown) => void) | undefined } = { current: undefined };

/** What `emit` answers with: `undefined` = answer nothing (the backstop world). */
const answer: { current: ((payload: { requestId: string }) => unknown) | undefined } = {
  current: undefined,
};

/** When set, `listen` rejects — a registration that never happened. */
const listenFailure: { current: Error | undefined } = { current: undefined };

vi.mock('@/shared/utils/adapterBridge', () => ({
  adapterBridge: {
    listen: async (event: string, handler: (payload: unknown) => void): Promise<() => void> => {
      callLog.push('listen');
      // The microtask hop the real bridge has: the handler is not addressable until
      // `listen()`'s promise resolves.
      await Promise.resolve();
      if (listenFailure.current) {
        throw listenFailure.current;
      }
      registered.current = handler;
      expect(event).toBe(INSTALLED_SNAPSHOT_REPLY_EVENT);
      return () => {
        registered.current = undefined;
      };
    },
    emit: async (event: string, payload: { requestId: string }): Promise<void> => {
      callLog.push('emit');
      expect(event).toBe(INSTALLED_SNAPSHOT_REQUEST_EVENT);
      // The host answers IMMEDIATELY, into whatever handler the bridge holds RIGHT
      // NOW. On the pre-fix ordering this is `undefined` — the reply is dropped,
      // exactly as the event plumbing drops it.
      const handler = registered.current;
      const answerFor = answer.current;
      if (handler && answerFor) {
        handler(answerFor(payload));
      }
    },
  },
}));

const STEPS = [{ actionId: 'notes.list', args: {} }];

beforeEach(() => {
  callLog.length = 0;
  registered.current = undefined;
  answer.current = undefined;
  listenFailure.current = undefined;
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('#3433 ST-R5-1 — the run carrier arms the listener before it asks', () => {
  it('consumes an instant refusal instead of waiting out the backstop', async () => {
    // The host's real refusal: answered in the same millisecond it was asked.
    answer.current = (payload) => ({ requestId: payload.requestId, ok: false, reason: 'not-open' });

    const result = await runInstalledOrderSteps('qa3433-notes', STEPS);

    expect(result.failure).toBe(INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE);
    expect(result.failure).not.toBe(INSTALLED_ORDER_RUN_STEP_TIMEOUT);
    expect(result.reason).toBe('not-open');
    expect(result.ok).toBe(false);
    expect(result.outcomes).toEqual([]);
    // The ask reached a registered handler: both bridge calls happened, in order.
    expect(callLog).toEqual(['listen', 'emit']);
  });

  it('arms the listener BEFORE it emits the ask', async () => {
    answer.current = (payload) => ({ requestId: payload.requestId, ok: false, reason: 'not-open' });
    await runInstalledOrderSteps('qa3433-notes', STEPS);
    expect(callLog).toEqual(['listen', 'emit']);
  });

  it('still settles step-timeout through the unchanged 8 s backstop', async () => {
    vi.useFakeTimers();
    // A child that accepts the ask and never reports: only the backstop can settle it.
    answer.current = undefined;

    const pending = runInstalledOrderSteps('qa3433-notes', STEPS);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });

    // One millisecond SHORT of the bound must not settle: the constant is the bound.
    await vi.advanceTimersByTimeAsync(INSTALLED_ORDER_RUN_TIMEOUT_MS - 1);
    expect(settled).toBe(false);

    // Exactly the bound settles — the backstop is alive, unchanged and reachable.
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({
      ok: false,
      failure: INSTALLED_ORDER_RUN_STEP_TIMEOUT,
      outcomes: [],
    });
    expect(callLog).toEqual(['listen', 'emit']);
  });

  it('settles a failed registration as the typed no-report token, without waiting', async () => {
    listenFailure.current = new Error('the event bridge is unavailable');

    const result = await runInstalledOrderSteps('qa3433-notes', STEPS);

    expect(result.failure).toBe(INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE);
    expect(result.ok).toBe(false);
    // No ask left the carrier: a registration that failed never addressed the host.
    expect(callLog).toEqual(['listen']);
  });
});

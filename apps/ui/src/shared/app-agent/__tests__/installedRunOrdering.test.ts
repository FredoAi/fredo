/**
 * Spec #3433 ST-R5-1 / ST-R6-1 — the ASK ORDER, across the whole population.
 *
 * The defect class this file pins: a REQUEST emitted through `adapterBridge.emit`
 * whose correlated REPLY is received by a listener registered through
 * `adapterBridge.listen` — a **promise** — so the handler exists only in the
 * microtask after `listen()` is called. An ask issued on the NEXT statement leaves
 * before that handler exists; a reply faster than the registration is dropped, and
 * only the `setTimeout` backstop can settle the caller. The symptom is therefore
 * not a crash but a MISLABEL: a timeout naming a wait the host never had, or (for
 * `gatherHostingSnapshots`) a bare `[]` that reads exactly like "nothing gathered".
 *
 * Round 5 fixed the run carrier. Round 6 swept the class: the executed search found
 * **M = 4** members (`readInstalledAppSnapshot`, `runInstalledOrderSteps`,
 * `readInstalledOrderDeclarations`, `gatherHostingSnapshots`), and every one of them
 * is covered here with the same three arms:
 *
 *   1. an INSTANT answer is CONSUMED (not the backstop's value), and the bridge call
 *      order is `['listen','emit']`;
 *   2. the site's OWN backstop still EXISTS and still works — advancing exactly its
 *      timeout settles the site's outcome, one millisecond less does not;
 *   3. a rejecting `listen` settles the site's own token, with no throw and no wait.
 *
 * This is the product-side behavioural arm that `.opencode/tests/order-run/
 * carrier-ask-order.ps1` runs as its truth proof, so it must assert the property for
 * every member rather than the symptom for one.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  INSTALLED_ORDER_REPLY_UNAVAILABLE,
  INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE,
  INSTALLED_ORDER_RUN_STEP_TIMEOUT,
  INSTALLED_ORDER_RUN_TIMEOUT_MS,
  INSTALLED_SNAPSHOT_REPLY_EVENT,
  INSTALLED_SNAPSHOT_REQUEST_EVENT,
  readInstalledAppSnapshot,
  readInstalledOrderDeclarations,
  runInstalledOrderSteps,
} from '@/shared/app-agent';
import {
  gatherHostingSnapshots,
  HOSTING_GATHER_REPLY_EVENT,
  HOSTING_GATHER_REQUEST_EVENT,
  HOSTING_GATHER_TIMEOUT_MS,
} from '@/shared/app-agent/hosting';
import { INSTALLED_SNAPSHOT_TIMEOUT_MS } from '@/shared/app-agent';

/** The bridge call order, so the ordering itself is a reading and not a claim. */
const callLog: string[] = [];

/** The event names each bridge call carried, so a per-site expectation can be checked. */
const eventsSeen: { listen: string[]; emit: string[] } = { listen: [], emit: [] };

/**
 * The handler the BRIDGE knows about, or `undefined` when none is registered yet.
 *
 * This is the load-bearing part of the mock: the real `listen` resolves only once the
 * bridge has registered the handler, and the caller's `.then` runs after that. So the
 * handler appears one microtask after `listen()` is called — which is exactly the
 * window an ask issued on the next statement misses.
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
      eventsSeen.listen.push(event);
      // The microtask hop the real bridge has: the handler is not addressable until
      // `listen()`'s promise resolves.
      await Promise.resolve();
      if (listenFailure.current) {
        throw listenFailure.current;
      }
      registered.current = handler;
      return () => {
        registered.current = undefined;
      };
    },
    emit: async (event: string, payload: { requestId: string }): Promise<void> => {
      callLog.push('emit');
      eventsSeen.emit.push(event);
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
const SNAP = { appId: 'qa3433-notes', components: [] };
const GATHERED = [{ hostingId: 'main', appId: 'qa3433-notes', snapshot: SNAP }];

/**
 * One population member: how to call it, what an instant answer looks like for it,
 * and the three readings its three arms must produce.
 */
interface Site {
  readonly name: string;
  readonly call: () => Promise<unknown>;
  readonly requestEvent: string;
  readonly replyEvent: string;
  readonly timeoutMs: number;
  /** The reply the host would send for this `requestId`. */
  readonly reply: (requestId: string) => unknown;
  /** What the CONSUMED reply must resolve to. */
  readonly consumed: (result: any) => void;
  /** What the site's OWN backstop must resolve when nothing ever answers. */
  readonly onBackstop: (result: any) => void;
  /** What a FAILED registration must resolve. */
  readonly onRegistrationFailure: (result: any) => void;
}

const SITES: readonly Site[] = [
  {
    name: 'readInstalledAppSnapshot',
    call: () => readInstalledAppSnapshot('qa3433-notes'),
    requestEvent: INSTALLED_SNAPSHOT_REQUEST_EVENT,
    replyEvent: INSTALLED_SNAPSHOT_REPLY_EVENT,
    timeoutMs: INSTALLED_SNAPSHOT_TIMEOUT_MS,
    reply: (requestId) => ({ requestId, ok: true, snapshot: SNAP }),
    consumed: (result) => expect(result).toEqual(SNAP),
    onBackstop: (result) => expect(result).toBeNull(),
    onRegistrationFailure: (result) => expect(result).toBeNull(),
  },
  {
    name: 'runInstalledOrderSteps',
    call: () => runInstalledOrderSteps('qa3433-notes', STEPS),
    requestEvent: INSTALLED_SNAPSHOT_REQUEST_EVENT,
    replyEvent: INSTALLED_SNAPSHOT_REPLY_EVENT,
    timeoutMs: INSTALLED_ORDER_RUN_TIMEOUT_MS,
    reply: (requestId) => ({ requestId, ok: false, reason: 'not-open' }),
    consumed: (result) => {
      expect(result.failure).toBe(INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE);
      expect(result.reason).toBe('not-open');
    },
    onBackstop: (result) => expect(result.failure).toBe(INSTALLED_ORDER_RUN_STEP_TIMEOUT),
    onRegistrationFailure: (result) =>
      expect(result.failure).toBe(INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE),
  },
  {
    name: 'readInstalledOrderDeclarations',
    call: () => readInstalledOrderDeclarations('qa3433-notes'),
    requestEvent: INSTALLED_SNAPSHOT_REQUEST_EVENT,
    replyEvent: INSTALLED_SNAPSHOT_REPLY_EVENT,
    timeoutMs: INSTALLED_SNAPSHOT_TIMEOUT_MS,
    // An ABSENT `orders` key is the wire's "nothing declared" — NOT a failure. What
    // this arm discriminates is `failure: ''` (the reply was CONSUMED) against the
    // backstop's `reply-unavailable`, which is the boot symptom.
    reply: (requestId) => ({ requestId, ok: false, reason: 'not-open' }),
    consumed: (result) => {
      expect(result.failure).toBe('');
      expect(result.records).toBeNull();
    },
    onBackstop: (result) => expect(result.failure).toBe(INSTALLED_ORDER_REPLY_UNAVAILABLE),
    onRegistrationFailure: (result) =>
      expect(result.failure).toBe(INSTALLED_ORDER_REPLY_UNAVAILABLE),
  },
  {
    name: 'gatherHostingSnapshots',
    call: () => gatherHostingSnapshots(['qa3433-notes']),
    requestEvent: HOSTING_GATHER_REQUEST_EVENT,
    replyEvent: HOSTING_GATHER_REPLY_EVENT,
    timeoutMs: HOSTING_GATHER_TIMEOUT_MS,
    reply: (requestId) => ({ requestId, snapshots: GATHERED }),
    consumed: (result) => expect(result).toEqual(GATHERED),
    // The gap this site carries: its result has no token channel, so the backstop
    // resolves `[]` — see the round-6 verification comment's reported disagreement.
    onBackstop: (result) => expect(result).toEqual([]),
    onRegistrationFailure: (result) => expect(result).toEqual([]),
  },
];

beforeEach(() => {
  callLog.length = 0;
  eventsSeen.listen.length = 0;
  eventsSeen.emit.length = 0;
  registered.current = undefined;
  answer.current = undefined;
  listenFailure.current = undefined;
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('#3433 ST-R6-1 — the population arms its listener before it asks', () => {
  for (const site of SITES) {
    it(`${site.name} — consumes an instant answer instead of waiting out its backstop`, async () => {
      answer.current = (payload) => site.reply(payload.requestId);

      const result = await site.call();

      site.consumed(result);
      // The ask reached a REGISTERED handler: both bridge calls happened, in order,
      // on this site's own event pair.
      expect(callLog).toEqual(['listen', 'emit']);
      expect(eventsSeen.listen).toEqual([site.replyEvent]);
      expect(eventsSeen.emit).toEqual([site.requestEvent]);
    });

    it(`${site.name} — still settles through its UNCHANGED ${site.timeoutMs} ms backstop`, async () => {
      vi.useFakeTimers();
      // A peer that accepts the ask and never answers: only the backstop can settle.
      answer.current = undefined;

      const pending = site.call();
      let settled = false;
      void pending.then(() => {
        settled = true;
      });

      // One millisecond SHORT of the bound must not settle: the constant is the bound.
      await vi.advanceTimersByTimeAsync(site.timeoutMs - 1);
      expect(settled).toBe(false);

      // Exactly the bound settles — the backstop is alive, unchanged and reachable.
      await vi.advanceTimersByTimeAsync(1);
      site.onBackstop(await pending);
      expect(callLog).toEqual(['listen', 'emit']);
    });

    it(`${site.name} — settles a failed registration as its own typed outcome, without waiting`, async () => {
      listenFailure.current = new Error('the event bridge is unavailable');

      const result = await site.call();

      site.onRegistrationFailure(result);
      // No ask left the carrier: a registration that failed never addressed the host.
      expect(callLog).toEqual(['listen']);
    });
  }
});

/* ------------------------------------------------------------------------- */
/* The round-5 carrier cases, unchanged: the worked example this sweep copied. */
/* ------------------------------------------------------------------------- */

describe('#3433 ST-R5-1 — the run carrier arms the listener before it asks', () => {
  it('consumes an instant refusal instead of waiting out the backstop', async () => {
    answer.current = (payload) => ({ requestId: payload.requestId, ok: false, reason: 'not-open' });

    const result = await runInstalledOrderSteps('qa3433-notes', STEPS);

    expect(result.failure).toBe(INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE);
    expect(result.failure).not.toBe(INSTALLED_ORDER_RUN_STEP_TIMEOUT);
    expect(result.reason).toBe('not-open');
    expect(result.ok).toBe(false);
    expect(result.outcomes).toEqual([]);
    expect(callLog).toEqual(['listen', 'emit']);
  });

  it('arms the listener BEFORE it emits the ask', async () => {
    answer.current = (payload) => ({ requestId: payload.requestId, ok: false, reason: 'not-open' });
    await runInstalledOrderSteps('qa3433-notes', STEPS);
    expect(callLog).toEqual(['listen', 'emit']);
  });

  it('still settles step-timeout through the unchanged 8 s backstop', async () => {
    vi.useFakeTimers();
    answer.current = undefined;

    const pending = runInstalledOrderSteps('qa3433-notes', STEPS);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(INSTALLED_ORDER_RUN_TIMEOUT_MS - 1);
    expect(settled).toBe(false);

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
    expect(callLog).toEqual(['listen']);
  });
});

/**
 * Spec #3433 ST-3c — **THE CROSSING**: an installed run reaches the app's own
 * window, and its report comes back onto the record (AC-4(a)/(b)/(d)).
 *
 * Before this slice an installed run could not run at all: the dispatcher refused
 * every `targetTier === 'installed'` run before any executor, stamped
 * `hostAction: null` on every step, and dispatched through the built-in
 * `EXECUTORS` map — so `runInstalledOrderSteps` (ST-6's seam) had no production
 * caller and the criterion this whole issue exists for was unreachable.
 *
 * The suite drives the REAL dispatcher, the REAL gate, the REAL record and the
 * REAL carrier (`runInstalledOrderSteps`), stubbing only the transport
 * (`adapterBridge.listen`/`emit`) — the shipped spy pattern the installed-read
 * suite uses, so the request/reply shapes are the wire's, never an authoring type.
 *
 * Rows:
 *   (1) an installed run REACHES the carrier — one request carrying the ordered
 *       steps, and the record's entries come back `performed`;
 *   (2) `hostAction` is the DECLARATION's routing key (`application_data_write`),
 *       an app-local declaration stamps `null`, and a model-supplied key is ignored;
 *   (3) a tier refusal lands as the entry's `detail` (`consent_required`) and HALTS;
 *   (4) a report that never arrives lands `step-timeout` (or `report-oversize`) as
 *       the RUN-level `detail`;
 *   (5) AC-4(b): an installed `changing` run with no satisfying confirmation runs
 *       NOTHING and records one `refused` entry per step (ruling 8).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  confirmOrderExecution,
  dispatchOrderSelection,
  dispatchOrderSelections,
  type OrderDispatchOutcome,
} from '../useOrderSkillDispatch';
import {
  readOrderConfirmationRequest,
  readOrderFlight,
  resetOrderFlightForTests,
} from '../orderFlight';
import { readOrderGrants, resetOrderGrantsForTests } from '../confirmGate';
import { resetOrderSurfacesForTests } from '../actionRisk';
import { resetOrderUndoForTests } from '../orderUndo';
import {
  resetOrderExecutorsForTests,
  registerInstalledOrderSurface,
  type InstalledOrderActionRecord,
} from '../orderClassification';
import { resetPlacementForTests, placeFredo } from '../../placement/placementStore';
import { resetCompanionSpeechForTests } from '../../companion/companionSpeech';
import { resetCompanionComposerBridgeForTests } from '../../companion/composerBridge';
import { registerAppOpenReplyPusher } from '../../components/companion/skillBridge';
import { adapterBridge } from '../../utils/adapterBridge';
import {
  INSTALLED_SNAPSHOT_REPLY_EVENT,
  INSTALLED_SNAPSHOT_REQUEST_EVENT,
  type InstalledSnapshotReply,
} from '../../app-agent';
import { recordInstalledApp, resetInstalledAppsStoreForTests } from '../../installed-apps/store';
import type { InstalledAppEntry } from '../../installed-apps/types';

const APP = 'notes-app';
const WRITE = 'notes.create';
const READ = 'notes.list';
const PURGE = 'notes.purge';
const LOCAL = 'notes.focus';

let disposeSurface: (() => void) | null = null;
let disposePusher: (() => void) | null = null;
/** Every sentence the dispatcher pushed (the ONE reply channel's own text). */
let replies: string[] = [];

/** One declaration in the host's camelCase wire projection, with its routing key. */
function declaration(
  id: string,
  overrides: Partial<InstalledOrderActionRecord> = {},
): InstalledOrderActionRecord {
  return {
    id,
    label: id,
    description: `${id} declaration`,
    risk: 'changing',
    undoable: true,
    args: [],
    ...overrides,
  };
}

function installedEntry(id: string): InstalledAppEntry {
  return {
    id,
    displayName: 'Notes',
    version: '1.0.0',
    enginesFredo: '^1',
    installedAt: '2026-12-12T00:00:00.000Z',
    windowLabel: `installed-${id}`,
    state: 'working',
    mode: 'released',
    capabilities: { appId: id, declared: [], highRisk: [], consented: [] },
  };
}

type ReportedOutcome = {
  readonly index: number;
  readonly actionId: string;
  readonly status: string;
  readonly detail?: string;
};

type Reply =
  | { readonly kind: 'ok'; readonly outcomes: readonly ReportedOutcome[] }
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'none' };

interface Transport {
  readonly requests: {
    readonly requestId: string;
    readonly appId: string;
    readonly steps: unknown;
  }[];
}

/**
 * Stub the ONE transport pair the run rides. The seam registers its listener a
 * microtask before it emits, so the answer is queued as a microtask as well.
 */
function stubCarrier(reply: Reply): Transport {
  const handlers = new Map<string, (payload: unknown) => void>();
  const requests: Transport['requests'][number][] = [];

  vi.spyOn(adapterBridge, 'listen').mockImplementation(
    async (event: string, onEvent: (payload: unknown) => void) => {
      handlers.set(event, onEvent);
      return () => {
        handlers.delete(event);
      };
    },
  );

  vi.spyOn(adapterBridge, 'emit').mockImplementation(
    async (event: string, payload?: unknown) => {
      if (event !== INSTALLED_SNAPSHOT_REQUEST_EVENT) return;
      const request = payload as { requestId: string; appId: string; steps?: unknown };
      requests.push({ requestId: request.requestId, appId: request.appId, steps: request.steps });
      if (reply.kind === 'none') return;
      const answer: InstalledSnapshotReply =
        reply.kind === 'failed'
          ? { requestId: request.requestId, ok: false, reason: reply.reason }
          : {
              requestId: request.requestId,
              ok: true,
              outcomes: reply.outcomes as InstalledSnapshotReply['outcomes'],
              snapshotBound: 24,
            };
      queueMicrotask(() => {
        handlers.get(INSTALLED_SNAPSHOT_REPLY_EVENT)?.(answer);
      });
    },
  );

  vi.spyOn(adapterBridge, 'invoke').mockResolvedValue(undefined as never);
  return { requests };
}

function record() {
  return readOrderFlight()?.run ?? null;
}

/** The record's own answer to "is there a run-level token at all?" */
function hasRunDetail(): boolean {
  const live = record();
  return live !== null && Object.prototype.hasOwnProperty.call(live, 'detail');
}

/** Drain the carrier's await chain: the reply lands on a microtask, the settle after it. */
async function settle(): Promise<void> {
  for (let tick = 0; tick < 3; tick += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

/** Dispatch ONE run of `actions`, confirm it, and drain the crossing. */
async function runConfirmed(actions: readonly string[]): Promise<OrderDispatchOutcome> {
  const selections = actions.map((action) => ({
    action,
    arguments: action === WRITE ? { title: 't' } : {},
  }));
  const dispatched = dispatchOrderSelections(selections);
  expect(dispatched.kind).toBe('needs-confirmation');
  const request = readOrderConfirmationRequest();
  expect(request).not.toBeNull();
  const confirmed = confirmOrderExecution(request!.invocation, 'Notes');
  await settle();
  return confirmed;
}

beforeEach(() => {
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetCompanionComposerBridgeForTests();
  resetInstalledAppsStoreForTests();
  replies = [];
  disposePusher = registerAppOpenReplyPusher((reply) => {
    replies.push(reply.text);
  });
  // The INSTALLED registry is what makes `locateAppDescriptionSource` answer
  // `origin: 'installed'` — the same read the dispatcher's tier decision uses.
  recordInstalledApp(installedEntry(APP));
  placeFredo(APP, 'Notes');
  disposeSurface = registerInstalledOrderSurface(APP, [
    declaration(WRITE, { hostAction: 'application_data_write', risk: 'changing' }),
    declaration(READ, { risk: 'read', undoable: false, hostAction: 'application_data_read' }),
    declaration(PURGE, {
      risk: 'destructive',
      undoable: false,
      consequence: 'Every note in this app is deleted, permanently.',
      hostAction: 'application_data_delete',
    }),
    declaration(LOCAL, { risk: 'changing' }),
  ]);
});

afterEach(() => {
  disposeSurface?.();
  disposeSurface = null;
  disposePusher?.();
  disposePusher = null;
  vi.restoreAllMocks();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetInstalledAppsStoreForTests();
});

describe('an installed run CROSSES (AC-4(a) / G-525 — the carrier has a production caller)', () => {
  it('a `read` installed run reaches the carrier with the ordered steps and records `unchanged`', async () => {
    const transport = stubCarrier({
      kind: 'ok',
      outcomes: [{ index: 0, actionId: READ, status: 'performed' }],
    });

    const outcome = dispatchOrderSelection({ action: READ, arguments: {} });
    expect(outcome.kind).toBe('pending');
    await settle();

    // ONE request on the EXISTING pair, carrying the run's steps — received by the
    // CARRIER, not by a refusal and not by a built-in executor.
    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0]?.appId).toBe(APP);
    expect(transport.requests[0]?.steps).toEqual([{ actionId: READ, args: {} }]);

    // The step RAN through the crossing, and a read claims no change.
    expect(record()?.entries).toHaveLength(1);
    expect(record()?.entries[0]?.outcome).toBe('unchanged');
    expect(record()?.entries[0]?.gateDecision).toBe('granted');
    expect(record()?.state).toBe('settled');
    expect(hasRunDetail()).toBe(false);
    // The run's ADDRESSED identity is the package's own window.
    expect(record()?.hostingId).toBe(`installed-${APP}`);
    expect(record()?.targetTier).toBe('installed');
  });

  it('the built-in path is untouched: a built-in run never reaches the carrier', async () => {
    const transport = stubCarrier({
      kind: 'ok',
      outcomes: [{ index: 0, actionId: READ, status: 'performed' }],
    });
    resetPlacementForTests();
    placeFredo('wireframe', 'Wireframe');
    const { registerWireframeOrderSurface } = await import('../wireframeOrderSurface');
    const dispose = registerWireframeOrderSurface();

    dispatchOrderSelection({ action: 'wireframe.selection.describe', arguments: {} });
    await settle();

    expect(transport.requests).toHaveLength(0);
    expect(record()?.targetTier).toBe('built-in');
    dispose();
  });
});

describe("`hostAction` is the DECLARATION's routing key, never the payload's", () => {
  /** The run the dialog would render — the step datum's own carrier. */
  function handOffStep(index: number) {
    return readOrderConfirmationRequest()?.run?.steps[index] ?? null;
  }

  it('a capability-bearing declaration stamps its host action; an app-local one stamps `null`', () => {
    stubCarrier({ kind: 'ok', outcomes: [] });

    dispatchOrderSelection({ action: LOCAL, arguments: {} });
    expect(handOffStep(0)?.hostAction).toBeNull();

    resetOrderFlightForTests();
    dispatchOrderSelection({ action: WRITE, arguments: { title: 'alpha' } });
    expect(handOffStep(0)?.hostAction).toBe('application_data_write');
  });

  it('a model-supplied routing key cannot override the declaration', () => {
    stubCarrier({ kind: 'ok', outcomes: [] });
    dispatchOrderSelection({
      action: WRITE,
      arguments: { title: 'alpha', hostAction: 'application_data_delete' },
    });
    expect(handOffStep(0)?.hostAction).toBe('application_data_write');
  });
});

describe('a tier refusal lands on the entry and HALTS the run', () => {
  it('`consent_required` is the refused entry\'s detail and the later step is `not-run`', async () => {
    stubCarrier({
      kind: 'ok',
      outcomes: [
        { index: 0, actionId: WRITE, status: 'performed' },
        { index: 1, actionId: PURGE, status: 'refused', detail: 'consent_required' },
        { index: 2, actionId: WRITE, status: 'performed' },
      ],
    });

    const confirmed = await runConfirmed([WRITE, PURGE, WRITE]);
    // The crossing is ASYNC: the confirm starts it and the record carries the result.
    expect(confirmed.kind).toBe('pending');

    const entries = record()?.entries ?? [];
    expect(entries.map((entry) => entry.outcome)).toEqual(['performed', 'refused', 'not-run']);
    expect(entries[1]?.detail).toBe('consent_required');
    // A refusal belongs to the ENTRY, so the run-level token stays ABSENT.
    expect(hasRunDetail()).toBe(false);
    // A REPORTED failure keeps the halt sentence — the one that IS provable here.
    expect(replies[replies.length - 1]).toBe(
      'Stopped - notes.purge in Notes (consent_required). Nothing after it ran.',
    );
  });
});

describe('a report that never arrives is a TYPED run-level failure', () => {
  it('a host `timeout` settles as the record token `step-timeout`, never a silent zero', async () => {
    stubCarrier({ kind: 'failed', reason: 'timeout' });
    const outcome = await runConfirmed([WRITE]);

    // The confirm STARTED the crossing; the typed failure is the record's reading.
    expect(outcome.kind).toBe('pending');
    expect(record()?.state).toBe('settled');
    expect(record()?.detail).toBe('step-timeout');
    // Every attempted step is still written: a lost report is not an empty record.
    expect(record()?.entries).toHaveLength(1);
    expect(record()?.entries[0]?.outcome).toBe('failed');
    expect(readOrderFlight()?.state).toBe('failed');
  });

  it('the lost-report sentence claims NO outcome — the halt sentence is never lent to it', async () => {
    stubCarrier({ kind: 'failed', reason: 'timeout' });
    await runConfirmed([WRITE]);

    const sentence = replies[replies.length - 1] ?? '';
    expect(sentence).toBe(
      'Notes did not answer - I stopped there. I cannot tell what it did (step-timeout).',
    );
    // The claim the app could not support: what ran after the reported step.
    expect(sentence).not.toContain('Nothing after it ran');
    // The ticker carries the SAME sentence (one copy source, no surface re-typing).
    expect(readOrderFlight()?.text).toBe(sentence);
  });

  it('an oversize report settles as `report-oversize`', async () => {
    stubCarrier({ kind: 'failed', reason: 'oversize: 17000 > 16384' });
    const outcome = await runConfirmed([WRITE]);
    expect(outcome.kind).toBe('pending');
    expect(record()?.detail).toBe('report-oversize');
    expect(readOrderFlight()?.state).toBe('failed');
  });
});

describe('AC-4(b) — a confirmation that is not satisfied executes NOTHING', () => {
  it('an installed `destructive` run refuses at the gate and records one `refused` entry per step', async () => {
    const transport = stubCarrier({
      kind: 'ok',
      outcomes: [{ index: 0, actionId: PURGE, status: 'performed' }],
    });

    const outcome = dispatchOrderSelection({ action: PURGE, arguments: {} });
    expect(outcome.kind).toBe('needs-confirmation');
    await settle();

    // NOTHING crossed the boundary: the acceptance is unsatisfied.
    expect(transport.requests).toHaveLength(0);
    expect(readOrderGrants()).toHaveLength(0);
    expect(record()?.entries).toHaveLength(1);
    expect(record()?.entries[0]?.outcome).toBe('refused');
    expect(record()?.entries[0]?.gateDecision).toBe('needs-confirmation');
    // The refused-ATTEMPT shape carries no run-level token (ruling 8 vs a cancel).
    expect(hasRunDetail()).toBe(false);
  });
});

/**
 * Spec #3350 ST-5 — `readInstalledAppSnapshot`'s first UNIT pin.
 *
 * The seam was written by #3345 ST-4 and, until #3350 ST-5, had no production
 * caller and no test: the installed structured leg still read the retiring
 * outline pair, so the shipped capability-scoped channel was unexercised. This
 * suite is the pin the re-point rests on — every resolution path the caller
 * depends on:
 *
 *   1. a CORRELATED reply resolves the snapshot (and the request really carries
 *      `{requestId, appId}` on the shipped event, so the host can answer it);
 *   2. a reply for ANOTHER `requestId` is IGNORED — the seam stays pending, never
 *      resolving a snapshot that belongs to a different turn;
 *   3. `ok: false` resolves `null` (the typed gap), never the snapshot it carried;
 *   4. no reply at all resolves `null` when the window elapses — the turn is never
 *      held open past `INSTALLED_SNAPSHOT_TIMEOUT_MS`.
 *
 * `null` is a legitimate "nothing to read" the caller reports as
 * `beaconUnavailable`; it is never an empty snapshot pretending to be a reading,
 * which is why case 3/4 assert `null` rather than `{components: []}`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adapterBridge } from '../../utils/adapterBridge';
import {
  INSTALLED_SNAPSHOT_REPLY_EVENT,
  INSTALLED_SNAPSHOT_REQUEST_EVENT,
  INSTALLED_SNAPSHOT_TIMEOUT_MS,
  readInstalledAppSnapshot,
} from '../index';
import type { AppSnapshot, InstalledSnapshotReply } from '../index';

/** The snapshot the host's seam delivers (identity + label; the producer ships empty value/actions). */
function installedSnapshot(appId = 'installed-fixture'): AppSnapshot {
  return {
    appId,
    components: [
      { ref: 'installed-1', component: 'application', label: 'Canvas', value: '', actions: [] },
    ],
  };
}

/**
 * Register the reply handler the seam listens with, and return the emit spy so a
 * test can read the request it emitted. `listen` resolves to a no-op unlisten.
 */
function stubTransport(): {
  readonly emit: ReturnType<typeof vi.spyOn>;
  readonly handler: () => ((payload: InstalledSnapshotReply) => void) | undefined;
} {
  const emit = vi.spyOn(adapterBridge, 'emit').mockResolvedValue(undefined);
  let registered: ((payload: InstalledSnapshotReply) => void) | undefined;
  vi.spyOn(adapterBridge, 'listen').mockImplementation(
    async (event: string, onEvent: (payload: unknown) => void) => {
      if (event === INSTALLED_SNAPSHOT_REPLY_EVENT) {
        registered = onEvent as (payload: InstalledSnapshotReply) => void;
      }
      return () => {};
    },
  );
  return { emit, handler: () => registered };
}

/** The request the seam emitted (event name + correlated payload). */
function emittedRequest(emit: ReturnType<typeof vi.spyOn>): {
  readonly event: string;
  readonly requestId: string;
  readonly appId: string;
} {
  const call = emit.mock.calls[0];
  expect(call).toBeDefined();
  const payload = call![1] as { requestId: string; appId: string };
  return { event: call![0] as string, requestId: payload.requestId, appId: payload.appId };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('readInstalledAppSnapshot — the installed snapshot seam (#3350 ST-5)', () => {
  it('emits the request and resolves the CORRELATED reply', async () => {
    const transport = stubTransport();
    const pending = readInstalledAppSnapshot('installed-fixture');
    // Let the async `listen` resolve so the handler is registered.
    await Promise.resolve();
    await Promise.resolve();

    const request = emittedRequest(transport.emit);
    expect(request.event).toBe(INSTALLED_SNAPSHOT_REQUEST_EVENT);
    expect(request.appId).toBe('installed-fixture');
    expect(request.requestId).toBeTruthy();

    const snapshot = installedSnapshot();
    transport.handler()!({ requestId: request.requestId, ok: true, snapshot });
    await expect(pending).resolves.toEqual(snapshot);
  });

  it('IGNORES a stale requestId — a reply for another turn never settles this one', async () => {
    const transport = stubTransport();
    const pending = readInstalledAppSnapshot('installed-fixture');
    await Promise.resolve();
    await Promise.resolve();
    const request = emittedRequest(transport.emit);

    let settled = false;
    void pending.then(() => {
      settled = true;
    });

    // A reply carrying a DIFFERENT correlation id is not this turn's reading.
    transport.handler()!({
      requestId: `${request.requestId}-stale`,
      ok: true,
      snapshot: installedSnapshot('some-other-app'),
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);

    // The correlated reply is what resolves it — proving the ignore above was not
    // simply a dead handler.
    const snapshot = installedSnapshot();
    transport.handler()!({ requestId: request.requestId, ok: true, snapshot });
    await expect(pending).resolves.toEqual(snapshot);
  });

  it('resolves null on ok:false — the typed gap, never the snapshot it carried', async () => {
    const transport = stubTransport();
    const pending = readInstalledAppSnapshot('installed-fixture');
    await Promise.resolve();
    await Promise.resolve();
    const request = emittedRequest(transport.emit);

    transport.handler()!({
      requestId: request.requestId,
      ok: false,
      snapshot: installedSnapshot(),
      reason: 'seamNotDelivered',
    });
    await expect(pending).resolves.toBeNull();
  });

  it('resolves null when the reply window elapses (never a hung turn)', async () => {
    vi.useFakeTimers();
    const transport = stubTransport();
    const pending = readInstalledAppSnapshot('installed-fixture');
    // Let the async `listen` + `emit` microtasks settle before the clock moves.
    await vi.advanceTimersByTimeAsync(0);
    expect(emittedRequest(transport.emit).appId).toBe('installed-fixture');

    await vi.advanceTimersByTimeAsync(INSTALLED_SNAPSHOT_TIMEOUT_MS);
    await expect(pending).resolves.toBeNull();
  });
});

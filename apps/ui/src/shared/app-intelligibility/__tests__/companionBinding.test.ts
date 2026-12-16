/**
 * Spec #3350 ST-7 — the instance-scoped binding consumer seam.
 *
 * AC-2 requires a turn's target to be the recorded binding read as a WHOLE — app
 * id AND window/instance — so that a PARTIAL key fails typed and a VANISHED
 * instance is refused instead of being re-targeted to a sibling.
 *
 * What is asserted, and why each half is non-vacuous:
 *
 *   1. `isWholeBinding` — a blank/missing `hostingId` (or `appId`) is NOT whole,
 *      so the partial refusal is reachable from a real value, not only a cast;
 *   2. a PARTIAL binding is refused as `partialBinding` with ZERO reader calls —
 *      the reader is a recording fixture, so "not called" is asserted, never
 *      inferred from a null return;
 *   3. a whole binding reads EXACTLY the bound hosting — the reader is called once
 *      with the whole binding verbatim, and its snapshot is returned;
 *   4. a VANISHED instance is `boundInstanceGone` with the reader called ONLY with
 *      the bound binding, and the fixture carries a SIBLING row that IS non-null —
 *      so "returned null" and "returned the sibling" are distinguishable readings;
 *   5. `PRODUCTION_BOUND_READER` (the first product caller of
 *      `gatherHostingSnapshots`) selects the bound row and returns `null` when it
 *      is absent even though a sibling row is non-null — the production half of
 *      the sibling-is-not-a-substitute rule, driven over the real gather
 *      transport.
 *
 * The reader is ALWAYS injected in the seam pins (the seam defaults to the
 * production reader, but a pin that called the host would be a transport test, not
 * a selection test); the production reader has its own pin at the bottom.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adapterBridge } from '@/shared/utils/adapterBridge';
import type { AppSnapshot } from '@/shared/app-agent';
import {
  HOSTING_GATHER_REPLY_EVENT,
  HOSTING_GATHER_REQUEST_EVENT,
} from '@/shared/app-agent/hosting';
import type { HostingSnapshot } from '@/shared/app-agent/hosting';

import {
  PRODUCTION_BOUND_READER,
  isWholeBinding,
  readBoundHostingSnapshot,
} from '../companionBinding';
import type { BoundHostingReader, CompanionBinding } from '../companionBinding';
import {
  appLabel,
  boundInstanceGoneReply,
  boundTargetPartialReply,
  screenReadFaultReply,
  teleportRefusalReply,
} from '../boundTargetCopy';
import type { TeleportRefusalReason } from '@/shared/companion/companionBindingStore';
import {
  appNoDescriptionReply,
  appOpenUnknownReply,
} from '@/shared/components/companion/appOpenReply';

/** The bound app/window this file drives. */
const APP = 'wireframe';
const BOUND: CompanionBinding = { appId: APP, hostingId: 'app-wireframe' };
/** A DIFFERENT window of the SAME app — the sibling a defective read would take. */
const SIBLING: CompanionBinding = { appId: APP, hostingId: 'main' };

function snapshot(appId: string, label: string): AppSnapshot {
  return {
    appId,
    components: [{ ref: `${appId}-${label}`, component: 'application', label, value: '', actions: [] }],
  };
}

/**
 * A reader over a fixed row set that selects by `hostingId` — the same selection
 * `PRODUCTION_BOUND_READER` performs — and records every binding it was asked
 * about. The row set is the ORACLE: a bound row absent + a sibling row non-null
 * is the vanished-instance world.
 */
function rowsReader(rows: readonly HostingSnapshot[]): {
  readonly reader: BoundHostingReader;
  readonly calls: CompanionBinding[];
} {
  const calls: CompanionBinding[] = [];
  const reader: BoundHostingReader = {
    async read(binding) {
      calls.push(binding);
      return rows.find((row) => row.hostingId === binding.hostingId)?.snapshot ?? null;
    },
  };
  return { reader, calls };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('isWholeBinding — the whole-address predicate', () => {
  it('accepts a binding carrying BOTH a non-empty appId and hostingId', () => {
    expect(isWholeBinding(BOUND)).toBe(true);
  });

  it('rejects a PARTIAL key (no hostingId / blank hostingId / blank appId)', () => {
    expect(isWholeBinding({ appId: APP } as Partial<CompanionBinding>)).toBe(false);
    expect(isWholeBinding({ appId: APP, hostingId: '' })).toBe(false);
    expect(isWholeBinding({ appId: APP, hostingId: '   ' })).toBe(false);
    expect(isWholeBinding({ appId: '', hostingId: 'app-wireframe' })).toBe(false);
    expect(isWholeBinding({} as Partial<CompanionBinding>)).toBe(false);
  });
});

describe('readBoundHostingSnapshot — a partial key is refused BEFORE any read', () => {
  it('returns `partialBinding` with ZERO reader calls', async () => {
    const { reader, calls } = rowsReader([
      { hostingId: 'main', appId: APP, snapshot: snapshot(APP, 'sibling') },
    ]);

    // A partial key is passed through the seam's own type as a cast — the exact
    // shape a producer bug would hand it.
    const result = await readBoundHostingSnapshot(
      { appId: APP, hostingId: '' } as CompanionBinding,
      reader,
    );

    expect(result).toEqual({ kind: 'partialBinding', appId: APP });
    // The load-bearing half: NOT called. A read here would be a sibling read.
    expect(calls).toEqual([]);
  });
});

describe('readBoundHostingSnapshot — a whole binding reads EXACTLY the bound hosting', () => {
  it('calls the reader once with the whole binding and returns its snapshot', async () => {
    const boundSnapshot = snapshot(APP, 'bound');
    const { reader, calls } = rowsReader([
      { hostingId: 'main', appId: APP, snapshot: snapshot(APP, 'sibling') },
      { hostingId: 'app-wireframe', appId: APP, snapshot: boundSnapshot },
    ]);

    const result = await readBoundHostingSnapshot(BOUND, reader);

    expect(result).toEqual({ kind: 'snapshot', snapshot: boundSnapshot });
    // Exactly one call, with the whole binding VERBATIM — no sibling key.
    expect(calls).toEqual([BOUND]);
  });
});

describe('readBoundHostingSnapshot — a vanished instance is refused, never re-targeted', () => {
  it('returns `boundInstanceGone` with the reader called ONLY with the bound binding', async () => {
    // The bound row is ABSENT; the sibling row IS non-null. If the seam ever
    // substituted the sibling, `result` would be a snapshot — the two readings are
    // distinguishable by construction.
    const { reader, calls } = rowsReader([
      { hostingId: 'main', appId: APP, snapshot: snapshot(APP, 'sibling-is-live') },
    ]);

    const result = await readBoundHostingSnapshot(BOUND, reader);

    expect(result).toEqual({ kind: 'boundInstanceGone', binding: BOUND });
    // The reader was asked about the BOUND hosting ONLY — never the live sibling.
    expect(calls).toEqual([BOUND]);
    expect(calls.every((call) => call.hostingId === BOUND.hostingId)).toBe(true);
    expect(calls.some((call) => call.hostingId === SIBLING.hostingId)).toBe(false);
  });
});

describe('PRODUCTION_BOUND_READER — the first product caller of gatherHostingSnapshots', () => {
  /** Drive the real gather transport: capture the reply handler, feed one reply. */
  function stubGather() {
    const emit = vi.spyOn(adapterBridge, 'emit').mockResolvedValue(undefined);
    let handler: ((payload: unknown) => void) | undefined;
    vi.spyOn(adapterBridge, 'listen').mockImplementation(
      async (_event: string, onEvent: (payload: unknown) => void) => {
        handler = onEvent;
        return () => {};
      },
    );
    const reply = (rows: readonly HostingSnapshot[]): void => {
      const request = emit.mock.calls[emit.mock.calls.length - 1]?.[1] as { requestId: string };
      handler!({ requestId: request.requestId, snapshots: rows });
    };
    return { emit, reply };
  }

  it('returns the BOUND row and never a non-null sibling row', async () => {
    const boundSnapshot = snapshot(APP, 'bound');
    const gather = stubGather();

    const pending = PRODUCTION_BOUND_READER.read(BOUND);
    await Promise.resolve();
    await Promise.resolve();
    // The request really rode the shipped gather channel.
    expect(gather.emit.mock.calls[gather.emit.mock.calls.length - 1]?.[0]).toBe(
      HOSTING_GATHER_REQUEST_EVENT,
    );

    gather.reply([
      { hostingId: 'main', appId: APP, snapshot: snapshot(APP, 'sibling') },
      { hostingId: 'app-wireframe', appId: APP, snapshot: boundSnapshot },
    ]);

    await expect(pending).resolves.toBe(boundSnapshot);
    // The reply event is the shipped one (never a second transport).
    expect(HOSTING_GATHER_REPLY_EVENT).toBe('fredo:app-agent:gather:reply');
  });

  it('returns null when the BOUND row is absent even though a sibling row is non-null', async () => {
    const gather = stubGather();

    const pending = PRODUCTION_BOUND_READER.read(BOUND);
    await Promise.resolve();
    await Promise.resolve();
    gather.reply([
      { hostingId: 'main', appId: APP, snapshot: snapshot(APP, 'sibling-is-live') },
    ]);

    // null — THIS hosting cannot read the app. The live sibling is NOT returned.
    await expect(pending).resolves.toBeNull();
  });
});

describe('the bound-target refusal copy — ONE sentence per fault (G-505)', () => {
  it('pins the PARTIAL sentence verbatim (names the app, says only the ADDRESS is incomplete)', () => {
    expect(boundTargetPartialReply('Wireframe')).toBe(
      "I know you mean Wireframe, but the target is incomplete — I don't know which window of it. Open the window you mean and ask again.",
    );
    // The ADDRESS is incomplete, NOT the app: never "unknown"/"unavailable".
    const partial = boundTargetPartialReply('Wireframe');
    expect(partial).not.toContain('unknown');
    expect(partial).not.toContain('not installed');
    expect(partial).not.toContain("couldn't find");
  });

  it('pins the VANISHED sentence verbatim (names the app, names no raw window label)', () => {
    expect(boundInstanceGoneReply('Wireframe')).toBe(
      "The Wireframe window I was working in is gone. I won't switch to a different one — open it again and ask me again.",
    );
    const gone = boundInstanceGoneReply('Wireframe');
    // The lost target is the WINDOW, never the app being unknown/uninstalled.
    expect(gone).not.toContain('unknown');
    expect(gone).not.toContain('not installed');
    expect(gone).not.toContain("couldn't find");
    // No raw hosting label leaks into user-facing copy.
    expect(gone).not.toContain('installed-');
    expect(gone).not.toContain('app-wireframe');
  });

  it('echoes the name trimmed and falls back to `that app` when blank', () => {
    expect(boundTargetPartialReply('  Wireframe  ')).toBe(boundTargetPartialReply('Wireframe'));
    expect(boundInstanceGoneReply('  Wireframe  ')).toBe(boundInstanceGoneReply('Wireframe'));
    expect(boundTargetPartialReply('   ')).toContain('I know you mean that app,');
    expect(boundInstanceGoneReply('   ')).toContain('The that app window');
  });

  it('never borrows the shipped neighbour sentences (two faults never share one sentence)', () => {
    const partial = boundTargetPartialReply('Wireframe');
    const gone = boundInstanceGoneReply('Wireframe');

    // The two bound sentences are distinct from each other.
    expect(partial).not.toBe(gone);
    // ...and from the three shipped neighbours.
    for (const neighbour of [
      appNoDescriptionReply('Wireframe'),
      appOpenUnknownReply('Wireframe'),
      "I can't read Wireframe's screen right now, so I won't guess. Open it and ask me again.",
    ]) {
      expect(partial).not.toBe(neighbour);
      expect(gone).not.toBe(neighbour);
    }
  });
});

// ── Spec #3293 ST-2 — the TELEPORT REFUSAL family (R-3.4) ─────────────────────
//
// A refused teleport is a THIRD fault family: it is NOT an invalidation (the
// previous binding still stands), and it is not a partial address. One sentence
// per non-loss reason, all six reasons (Spec #3465 adds `homeDestination`)
// covered by a CLOSED switch (a missing arm is a compile error), each
// character-pinned and asserted DISTINCT from every shipped neighbour and from
// the loss/partial sentences (G-505).
const REFUSAL_REASONS: readonly TeleportRefusalReason[] = [
  'targetNotAddressable',
  'unknownWindow',
  'homeDestination',
  'windowClosed',
  'windowMinimized',
  'teleportInFlight',
];

describe('the teleport refusal copy — ONE sentence per NON-LOSS reason (Spec #3293)', () => {
  it('pins every reason verbatim', () => {
    expect(teleportRefusalReply('targetNotAddressable')).toBe(
      "There's no app where you dropped me, so I can't tell what to look at. Drop me on an app and ask again.",
    );
    expect(teleportRefusalReply('unknownWindow')).toBe(
      "I don't know that window, so I haven't changed what I'm looking at.",
    );
    expect(teleportRefusalReply('homeDestination')).toBe(
      "I only teleport to other apps — I can't teleport home. Nothing about what I'm working on changes.",
    );
    expect(teleportRefusalReply('windowClosed')).toBe(
      "That window isn't open any more, so I haven't changed what I'm looking at.",
    );
    expect(teleportRefusalReply('windowMinimized')).toBe(
      "That window is minimized, so I can't work in it. Restore it and ask me again.",
    );
    expect(teleportRefusalReply('teleportInFlight')).toBe(
      "I'm already moving — give me a moment and ask again.",
    );
  });

  it('every reason has its OWN sentence (six distinct sentences, none reused)', () => {
    const sentences = REFUSAL_REASONS.map((reason) => teleportRefusalReply(reason));
    expect(new Set(sentences).size).toBe(REFUSAL_REASONS.length);
    expect(REFUSAL_REASONS).toHaveLength(6);
    for (const sentence of sentences) {
      expect(sentence.trim().length).toBeGreaterThan(0);
    }
  });

  it('the homeDestination sentence says only: other apps / cannot teleport home / binding unchanged', () => {
    const home = teleportRefusalReply('homeDestination');
    // Fredo teleports only to other apps and cannot teleport home.
    expect(home).toContain('only teleport to other apps');
    expect(home).toContain("can't teleport home");
    // ...and it says the previous binding is UNCHANGED (a refusal never clears).
    expect(home).toContain("Nothing about what I'm working on changes");
    // It never names the raw home window label (`main`), nor any raw app label.
    expect(home).not.toMatch(/\bmain\b/);
    expect(home).not.toContain('app-');
    expect(home).not.toContain('installed-');
  });

  it('a refusal NEVER borrows the loss or partial sentence (one fault, one sentence)', () => {
    const neighbours = [
      boundInstanceGoneReply('Wireframe'),
      boundTargetPartialReply('Wireframe'),
      screenReadFaultReply('Wireframe'),
      appNoDescriptionReply('Wireframe'),
      appOpenUnknownReply('Wireframe'),
      "I can't read Wireframe's screen right now, so I won't guess. Open it and ask me again.",
    ];
    for (const reason of REFUSAL_REASONS) {
      const sentence = teleportRefusalReply(reason);
      for (const neighbour of neighbours) {
        expect(sentence).not.toBe(neighbour);
      }
      // A refusal is NOT a loss: it never claims the target is gone.
      expect(sentence).not.toContain('is gone');
      // ...and never names a raw window label (not user-facing vocabulary).
      expect(sentence).not.toContain('app-');
      expect(sentence).not.toContain('installed-');
      expect(sentence).not.toMatch(/\bmain\b/);
    }
  });

  it('exports the ONE `that app` belt for the badge (never a second fallback)', () => {
    expect(appLabel('  Wireframe  ')).toBe('Wireframe');
    expect(appLabel('   ')).toBe('that app');
  });
});

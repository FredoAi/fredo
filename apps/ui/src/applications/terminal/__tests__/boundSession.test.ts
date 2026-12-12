/**
 * Spec #3295 ST-1 — the bound-target resolver (AC4's seam), driven at the seam.
 *
 * The evidence class is `seam`: production supplies the binding (the shipped
 * per-webview mirror) and this webview's identity (the Tauri label); the suite
 * supplies a REGISTRY and — for the ordering legs — a reader that COUNTS its
 * calls. The load-bearing rows:
 *
 *  - the FOUR states are the shipped vocabulary, and `sessionId` is `''` for every
 *    non-present state (AC4's typed refusal exists at all);
 *  - a PARTIAL or FOREIGN binding is refused BEFORE the registry is consulted —
 *    the read count is 0, not "we did not notice a read" (REQ-W12/W15);
 *  - a whole binding naming THIS webview with no terminal mounted reads
 *    `unestablished`, NOT `absent` (the C2 correction — "never established"
 *    versus "reachable, nothing there");
 *  - `present` may never carry a BLANK id (round 2's belt): `null` and `''` both
 *    read `absent`, and a real id still reads `present` (the discrimination
 *    control). This REPLACES round 1's "only `null` is `absent`" expectation,
 *    which let a stale/blank publish be reported as a live target;
 *  - a whole terminal binding naming ANOTHER hosting reads `unreachable` even when
 *    a live selection exists for this one (a resolver that "found" the local copy
 *    would have widened the target);
 *  - NO other route resolves a session: a sibling hosting's live session is never
 *    substituted for the bound one (REQ-W15).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  TERMINAL_TARGET_STATES,
  publishTerminalSelection,
  readBoundTerminalSession,
  readTerminalSelection,
  resetTerminalSelectionsForTests,
  resolveBoundTerminalTarget,
  type BoundTerminalTarget,
  type TerminalSelectionEntry,
} from '../boundSession';
import {
  hydrateCompanionBinding,
  resetCompanionBindingForTests,
} from '../../../shared/companion/companionBindingStore';
import { resetHostingWebviewIdForTests } from '../../../shared/window-system/windowIdentity';
import { adapterBridge } from '../../../shared/utils/adapterBridge';

const THIS_HOSTING = 'main';
const OTHER_HOSTING = 'terminal';
const SESSION = 'sess-0001';

/** A registry reader that RECORDS every hosting it was asked about. */
function countedReader(entry: TerminalSelectionEntry | null): {
  readonly read: (hostingId: string) => TerminalSelectionEntry | null;
  readonly asked: string[];
} {
  const asked: string[] = [];
  return {
    asked,
    read(hostingId: string) {
      asked.push(hostingId);
      return entry;
    },
  };
}

function present(sessionId: string | null, hostingId = THIS_HOSTING): TerminalSelectionEntry {
  return { hostingId, sessionId };
}

/** Resolve with THIS webview's identity and a fresh counted reader. */
function resolveWith(
  binding: Parameters<typeof resolveBoundTerminalTarget>[0],
  entry: TerminalSelectionEntry | null,
): { readonly target: BoundTerminalTarget; readonly asked: string[] } {
  const reader = countedReader(entry);
  const target = resolveBoundTerminalTarget(binding, THIS_HOSTING, reader.read);
  return { target, asked: reader.asked };
}

beforeEach(() => {
  resetCompanionBindingForTests();
  resetTerminalSelectionsForTests();
  adapterBridge.setWindowLabel(undefined);
  resetHostingWebviewIdForTests();
});

afterEach(() => {
  resetCompanionBindingForTests();
  resetTerminalSelectionsForTests();
  adapterBridge.setWindowLabel(undefined);
  resetHostingWebviewIdForTests();
});

describe('boundSession — the four states are the SHIPPED absence vocabulary', () => {
  it('publishes exactly the four shipped states, in the shipped order', () => {
    expect([...TERMINAL_TARGET_STATES]).toEqual([
      'present',
      'unestablished',
      'unreachable',
      'absent',
    ]);
  });
});

describe('boundSession — a resolved session is `present`, with the binding hosting', () => {
  it('returns the published session id and the binding hosting verbatim', () => {
    const { target, asked } = resolveWith({ appId: 'terminal', hostingId: THIS_HOSTING }, present(SESSION));
    expect(target).toEqual({ state: 'present', sessionId: SESSION, hostingId: THIS_HOSTING });
    // The registry was consulted exactly once, for THIS hosting.
    expect(asked).toEqual([THIS_HOSTING]);
  });
});

describe('boundSession — no binding, or a PARTIAL one, is refused BEFORE the registry', () => {
  it('no binding at all ⇒ unestablished with no registry read', () => {
    const { target, asked } = resolveWith(null, present(SESSION));
    expect(target.state).toBe('unestablished');
    expect(target.sessionId).toBe('');
    expect(target.hostingId).toBe('');
    expect(asked).toEqual([]);
  });

  it('a binding with a BLANK hostingId ⇒ unestablished with no registry read (the driven leg)', () => {
    // The mirror's own normaliser only rejects a NON-STRING hostingId, so a blank
    // string reaches the resolver. It must be refused HERE, before the registry —
    // that is what stops a later refactor widening a partial binding onto a live
    // session.
    const { target, asked } = resolveWith({ appId: 'terminal', hostingId: '' }, present(SESSION));
    expect(target).toEqual({ state: 'unestablished', sessionId: '', hostingId: '' });
    expect(asked).toEqual([]);
  });

  it('a binding with a BLANK appId ⇒ unestablished with no registry read', () => {
    const { target, asked } = resolveWith({ appId: '', hostingId: THIS_HOSTING }, present(SESSION));
    expect(target.state).toBe('unestablished');
    expect(target.sessionId).toBe('');
    expect(asked).toEqual([]);
  });

  it('a whole binding to ANOTHER application ⇒ unestablished with no registry read, even with a live session', () => {
    // The action's app is the TERMINAL's; the BINDING's app decides. A resolver
    // keyed on the action would type into the session below.
    const { target, asked } = resolveWith({ appId: 'wireframe', hostingId: THIS_HOSTING }, present(SESSION));
    expect(target.state).toBe('unestablished');
    expect(target.sessionId).toBe('');
    expect(asked).toEqual([]);
  });
});

describe('boundSession — an address that exists and points elsewhere is `unreachable`', () => {
  it('a terminal binding naming another hosting ⇒ unreachable, and the LOCAL session is never substituted', () => {
    // The widening control: a selection IS published for this webview. A resolver
    // that resolved competently but looked for "a terminal anywhere" would return
    // `present` here.
    const { target, asked } = resolveWith(
      { appId: 'terminal', hostingId: OTHER_HOSTING },
      present(SESSION),
    );
    expect(target).toEqual({ state: 'unreachable', sessionId: '', hostingId: OTHER_HOSTING });
    expect(asked).toEqual([]);
  });
});

describe('boundSession — the C2 order: NOT MOUNTED is `unestablished`, NO SESSION is `absent`', () => {
  it('a whole terminal binding naming this webview with NO registry entry ⇒ unestablished', () => {
    const { target, asked } = resolveWith({ appId: 'terminal', hostingId: THIS_HOSTING }, null);
    // Never `absent` (that is "reachable, nothing there") and never `unreachable`
    // (that is "exists, points elsewhere").
    expect(target).toEqual({ state: 'unestablished', sessionId: '', hostingId: THIS_HOSTING });
    // It DID consult the registry — that read is what proves nothing is mounted.
    expect(asked).toEqual([THIS_HOSTING]);
  });

  it('a mounted terminal with no selected session (null) ⇒ absent', () => {
    const { target } = resolveWith(
      { appId: 'terminal', hostingId: THIS_HOSTING },
      present(null),
    );
    expect(target).toEqual({ state: 'absent', sessionId: '', hostingId: THIS_HOSTING });
  });

  // ── THE BELT (R2-B). Round 1's expectation here was "only `null` is `absent`":
  // a blank-string id read `present` and the write was aimed at nothing. That leg
  // is RE-CUT deliberately: `present` may never carry a blank id, so a blank id is
  // `absent` — the same reading as `null`, because both mean "nothing to address".
  it('only a blank id is absent: a BLANK published session id ⇒ absent (the belt)', () => {
    const { target } = resolveWith(
      { appId: 'terminal', hostingId: THIS_HOSTING },
      present(''),
    );
    expect(target).toEqual({ state: 'absent', sessionId: '', hostingId: THIS_HOSTING });
  });

  it('a WHITESPACE-only published session id ⇒ absent (a blank id by any spelling)', () => {
    const { target } = resolveWith(
      { appId: 'terminal', hostingId: THIS_HOSTING },
      present('   '),
    );
    expect(target).toEqual({ state: 'absent', sessionId: '', hostingId: THIS_HOSTING });
  });

  it('the belt does NOT swallow a real id: a non-blank id is still `present` (non-vacuity control)', () => {
    // Without this control the two legs above are satisfied by a resolver that
    // answers `absent` to everything — the belt must discriminate, not simply
    // refuse.
    const { target } = resolveWith(
      { appId: 'terminal', hostingId: THIS_HOSTING },
      present(SESSION),
    );
    expect(target).toEqual({ state: 'present', sessionId: SESSION, hostingId: THIS_HOSTING });
  });

  it('FORCED STUCK STATE: an entry that goes stale between publish and resolve is never `present`', () => {
    // The publisher RECONCILES (it publishes `null` for a selection with no
    // `running` writer), so in product this entry is not produced. The belt exists
    // for the state the publisher cannot cover: an entry read AFTER its id cleared
    // — a stale publish, a mid-flight teardown, a future publisher that forgets.
    // The resolver is forbidden to call `list_terminal_sessions`, so it cannot
    // check liveness itself; it must refuse a blank id on sight.
    //
    // Remove the blank-id branch in step 5 and this leg REDDENS with
    // `{ state: 'present', sessionId: '' }` — a confirmation offered for a write
    // that has nowhere to land, which is exactly round 1's F-20/F-21 defect.
    const binding = { appId: 'terminal', hostingId: THIS_HOSTING };
    let sessionId: string | null = SESSION;
    const staleEntryReader = (hostingId: string): TerminalSelectionEntry => ({ hostingId, sessionId });

    // Live at publish time: addressable.
    expect(resolveBoundTerminalTarget(binding, THIS_HOSTING, staleEntryReader)).toEqual({
      state: 'present',
      sessionId: SESSION,
      hostingId: THIS_HOSTING,
    });

    // The session is gone; the entry is now blank but still installed.
    sessionId = '';
    const after = resolveBoundTerminalTarget(binding, THIS_HOSTING, staleEntryReader);
    expect(after.state).toBe('absent');
    expect(after.sessionId).toBe('');

    // ...and a `null`-cleared entry reads the same way (one reading, two spellings).
    sessionId = null;
    expect(resolveBoundTerminalTarget(binding, THIS_HOSTING, staleEntryReader).state).toBe('absent');
  });
});

describe('boundSession — `sessionId` is "" for EVERY non-present state (one table)', () => {
  const NON_PRESENT: Array<{
    readonly why: string;
    readonly binding: { appId: string; hostingId: string } | null;
    readonly entry: TerminalSelectionEntry | null;
    readonly state: string;
  }> = [
    { why: 'no binding', binding: null, entry: null, state: 'unestablished' },
    { why: 'partial hosting', binding: { appId: 'terminal', hostingId: ' ' }, entry: null, state: 'unestablished' },
    { why: 'another app', binding: { appId: 'wireframe', hostingId: THIS_HOSTING }, entry: null, state: 'unestablished' },
    { why: 'not mounted here', binding: { appId: 'terminal', hostingId: THIS_HOSTING }, entry: null, state: 'unestablished' },
    { why: 'another window', binding: { appId: 'terminal', hostingId: OTHER_HOSTING }, entry: null, state: 'unreachable' },
    { why: 'no session', binding: { appId: 'terminal', hostingId: THIS_HOSTING }, entry: present(null), state: 'absent' },
    { why: 'blank session id', binding: { appId: 'terminal', hostingId: THIS_HOSTING }, entry: present(''), state: 'absent' },
    { why: 'whitespace session id', binding: { appId: 'terminal', hostingId: THIS_HOSTING }, entry: present('  '), state: 'absent' },
  ];

  for (const row of NON_PRESENT) {
    it(`${row.why} ⇒ ${row.state} with sessionId ''`, () => {
      const { target } = resolveWith(row.binding, row.entry);
      expect(target.state).toBe(row.state);
      expect(target.sessionId).toBe('');
      // Never null — the field's contract is a string, so a caller that ignores
      // `state` still has no placeholder id to write to.
      expect(typeof target.sessionId).toBe('string');
    });
  }
});

describe('boundSession — the registry (publish / replace / clear)', () => {
  it('publishes, replaces and clears one hosting', () => {
    const dispose = publishTerminalSelection(THIS_HOSTING, SESSION);
    expect(readTerminalSelection(THIS_HOSTING)).toEqual({ hostingId: THIS_HOSTING, sessionId: SESSION });

    // A later publish REPLACES the entry.
    const disposeNext = publishTerminalSelection(THIS_HOSTING, null);
    expect(readTerminalSelection(THIS_HOSTING)?.sessionId).toBeNull();

    disposeNext();
    expect(readTerminalSelection(THIS_HOSTING)).toBeNull();
    // The STALE disposer must not remove a newer entry, and is idempotent.
    dispose();
    expect(readTerminalSelection(THIS_HOSTING)).toBeNull();
  });

  it('a STALE disposer does not clear the newer publish', () => {
    const disposeFirst = publishTerminalSelection(THIS_HOSTING, SESSION);
    publishTerminalSelection(THIS_HOSTING, 'sess-0002');
    disposeFirst();
    expect(readTerminalSelection(THIS_HOSTING)?.sessionId).toBe('sess-0002');
  });

  it('a blank hosting publishes nothing (no widened lookup)', () => {
    const dispose = publishTerminalSelection('  ', SESSION);
    expect(readTerminalSelection('')).toBeNull();
    expect(readTerminalSelection('  ')).toBeNull();
    dispose();
  });
});

describe('boundSession — the production read: binding ∩ THIS webview ∩ registry', () => {
  it('resolves `present` end-to-end from module state, then `absent` when the session clears', () => {
    adapterBridge.setWindowLabel(() => THIS_HOSTING);
    resetHostingWebviewIdForTests();
    hydrateCompanionBinding({ appId: 'terminal', hostingId: THIS_HOSTING });
    publishTerminalSelection(THIS_HOSTING, SESSION);

    expect(readBoundTerminalSession()).toEqual({
      state: 'present',
      sessionId: SESSION,
      hostingId: THIS_HOSTING,
    });

    // The terminal clears its selection: reachable, nothing there.
    publishTerminalSelection(THIS_HOSTING, null);
    expect(readBoundTerminalSession()).toEqual({
      state: 'absent',
      sessionId: '',
      hostingId: THIS_HOSTING,
    });
  });

  it('does NOT fall back to the only live session (REQ-W15)', () => {
    // A selection is published for ANOTHER hosting only, and the binding names this
    // one. "The only session" is exactly what a fallback would resolve — and it
    // must resolve NOTHING.
    adapterBridge.setWindowLabel(() => THIS_HOSTING);
    resetHostingWebviewIdForTests();
    hydrateCompanionBinding({ appId: 'terminal', hostingId: THIS_HOSTING });
    publishTerminalSelection(OTHER_HOSTING, SESSION);

    const target = readBoundTerminalSession();
    expect(target.state).toBe('unestablished');
    expect(target.sessionId).toBe('');
  });

  it('with no binding, a live session in this very webview resolves NOTHING', () => {
    adapterBridge.setWindowLabel(() => THIS_HOSTING);
    resetHostingWebviewIdForTests();
    publishTerminalSelection(THIS_HOSTING, SESSION);

    expect(readBoundTerminalSession()).toEqual({
      state: 'unestablished',
      sessionId: '',
      hostingId: '',
    });
  });
});

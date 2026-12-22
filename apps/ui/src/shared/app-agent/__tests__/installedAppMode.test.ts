/**
 * Spec #3572 ST-2 — the installed APP-MODE read and its registration through the
 * ONE #3508 seam (`registerAppMode` / `readAppModeTurnData`).
 *
 * QA rows Q-11 (registration, stale dispose, per-app isolation), Q-12 (listener
 * armed before the ask, typed failures, never throws) and Q-04's consumer half
 * (absent / malformed / over-cap app-mode data degrades — never `null` on the
 * wire, never a throw). The rows drive the REAL reply wire through a stubbed
 * `adapterBridge` (the shipped spy pattern, `installedOrder.test.ts:111-151`) and
 * never an authoring type (G-413).
 *
 * The defect world each row rejects:
 *
 *  - **Q-11** a valid reply registers nothing (the bound-turn query resolves
 *    `null`), or a previous registration survives an absent reply, or a stale
 *    prompt/context lingers across turns, or a built-in registration is disposed.
 *  - **Q-12** the promise rejects, a failure token differs from
 *    `app-mode-unavailable`, the host's reason is not verbatim, the listener is
 *    armed after the ask (a synchronous reply is lost), or a late reply mutates
 *    state after the settle.
 *  - **Q-04** `appMode: null` / `context: null` / over-cap / malformed input
 *    throws or registers a fabricated declaration.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { adapterBridge } from '../../utils/adapterBridge';
import {
  INSTALLED_APP_MODE_UNAVAILABLE,
  INSTALLED_SNAPSHOT_REPLY_EVENT,
  INSTALLED_SNAPSHOT_REQUEST_EVENT,
  INSTALLED_SNAPSHOT_TIMEOUT_MS,
  readInstalledAppMode,
  resetInstalledAppModeForTests,
} from '../index';
import type { InstalledAppMode, InstalledSnapshotReply } from '../index';
import {
  APP_MODE_CONTEXT_MAX_BYTES,
  APP_MODE_PROMPT_MAX_BYTES,
  listAppModeAppIds,
  readAppModeTurnData,
  registerAppMode,
  resetAppModeForTests,
} from '../appMode';
import { agentBridgeFor } from '../agentBridge';
import { utf8ByteLength } from '../../app-intelligibility/screenOutline';

const APP_ID = 'qa3572-app-mode';
const OTHER_APP_ID = 'qa3572-other';
const BUILT_IN_APP_ID = 'built-in-other';
const PROMPT = 'Control the QA3572 document.';
const OTHER_PROMPT = 'Control the other document.';

/** The wire `context` an app declares: the serialized `{version, appId, entries}`. */
function contextWire(appId: string, value: string, key = 'note'): string {
  return JSON.stringify({ version: 1, appId, entries: [{ key, value }] });
}

const CONTEXT = contextWire(APP_ID, 'alpha');

/** What the host answers for one app. */
type ReplyPlan =
  | { readonly kind: 'absent' }
  | { readonly kind: 'no-reply' }
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'appMode'; readonly appMode: unknown }
  | { readonly kind: 'sync'; readonly appMode: unknown };

interface Transport {
  readonly requests: { readonly requestId: string; readonly appId: string }[];
  /** Deliver a reply LATER (a late reply after a settle — Q-12). */
  readonly deliver: (payload: InstalledSnapshotReply) => void;
}

/**
 * Stub the bridge: `listen` registers the handler, `emit` records the request and
 * answers it on the NEXT microtask (the seam registers its listener a microtask
 * before it emits), except for the `sync` plan, which answers synchronously INSIDE
 * the emit — the only shape that reddens a listener armed after the ask.
 */
function stubBridge(
  plan: Readonly<Record<string, ReplyPlan>>,
  options: { listenFails?: boolean } = {},
): Transport {
  const handlers = new Map<string, (payload: unknown) => void>();
  /** Every handler this stub registered — a reply ALREADY IN FLIGHT at the settle. */
  const registered: Array<(payload: unknown) => void> = [];
  const requests: { requestId: string; appId: string }[] = [];

  if (options.listenFails === true) {
    vi.spyOn(adapterBridge, 'listen').mockRejectedValue(new Error('listen refused'));
  } else {
    // The handler is registered in the MICROTASK after `listen()` was called — the
    // real adapter's async registration. A seam that asks BEFORE its registration
    // resolves loses a synchronous reply (the `sync` plan below).
    vi.spyOn(adapterBridge, 'listen').mockImplementation((event: string, onEvent: (payload: unknown) => void) =>
      Promise.resolve().then(() => {
        handlers.set(event, onEvent);
        registered.push(onEvent);
        return () => {
          handlers.delete(event);
        };
      }),
    );
  }

  const toReply = (requestId: string, planned: ReplyPlan): InstalledSnapshotReply | null => {
    if (planned.kind === 'no-reply') return null;
    if (planned.kind === 'absent') return { requestId, ok: true };
    if (planned.kind === 'failed') return { requestId, ok: false, reason: planned.reason };
    return {
      requestId,
      ok: true,
      ...(planned.appMode !== undefined
        ? { appMode: planned.appMode as InstalledAppMode }
        : {}),
    };
  };

  vi.spyOn(adapterBridge, 'emit').mockImplementation(
    async (event: string, payload?: unknown) => {
      if (event !== INSTALLED_SNAPSHOT_REQUEST_EVENT) return;
      const request = payload as { requestId: string; appId: string };
      requests.push(request);
      const planned = plan[request.appId];
      if (planned === undefined) return;
      const reply = toReply(request.requestId, planned);
      if (reply === null) return;
      if (planned.kind === 'sync') {
        handlers.get(INSTALLED_SNAPSHOT_REPLY_EVENT)?.(reply);
        return;
      }
      queueMicrotask(() => {
        handlers.get(INSTALLED_SNAPSHOT_REPLY_EVENT)?.(reply);
      });
    },
  );

  return {
    requests,
    deliver: (payload) => {
      // A reply ALREADY IN FLIGHT at the settle: it reaches the handler that was
      // registered, even though the seam has since unlistened (Q-12's late reply).
      for (const handler of registered) handler(payload);
    },
  };
}

/** The turn data a prompt-only declaration resolves to for `APP_ID`. */
function turnData(prompt: string, context: string | null) {
  return {
    appId: APP_ID,
    appName: APP_ID,
    prompt,
    context,
    contextOmitted: false,
  };
}

beforeEach(() => {
  resetAppModeForTests();
  resetInstalledAppModeForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetAppModeForTests();
  resetInstalledAppModeForTests();
});

/* ------------------------------------------------------------------------- */
/* Q-11 — the reply registers through the SHIPPED #3508 seam                   */
/* ------------------------------------------------------------------------- */

describe('#3572 ST-2 Q-11 — readInstalledAppMode registers through registerAppMode', () => {
  it('a reply {ok:true, appMode:{prompt, context}} registers and the bound-turn query resolves it', async () => {
    const transport = stubBridge({
      [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT, context: CONTEXT } },
    });

    const read = await readInstalledAppMode(APP_ID);
    const expected = turnData(PROMPT, CONTEXT);

    expect(read).toEqual({ appId: APP_ID, appMode: expected, failure: '', reason: '' });
    expect(transport.requests).toEqual([
      { requestId: expect.any(String), appId: APP_ID },
    ]);

    // The SHIPPED app-mode registry (not a second map) carries it…
    expect(listAppModeAppIds()).toContain(APP_ID);
    expect(readAppModeTurnData(APP_ID)).toEqual(expected);
    // …and the bound turn's existing query resolves the same declaration.
    expect(agentBridgeFor(APP_ID).query({ kind: 'app-mode' })).toEqual({
      ok: true,
      kind: 'app-mode',
      appMode: expected,
    });

    // FRESH per read: each read invokes the provider again and serializes anew.
    const firstRead = readAppModeTurnData(APP_ID);
    const secondRead = readAppModeTurnData(APP_ID);
    expect(secondRead).toEqual(firstRead);
    expect(secondRead).not.toBe(firstRead);
    console.info(
      `[installed-app-mode Q-11] appId=${read.appId} failure='${read.failure}' ` +
        `contextBytes=${utf8ByteLength(read.appMode?.context ?? '')} appIds=${listAppModeAppIds().join(',')}`,
    );
  });

  it('a context-absent appMode registers prompt-only (context null, contextOmitted false)', async () => {
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT } } });

    const read = await readInstalledAppMode(APP_ID);
    expect(read).toEqual({
      appId: APP_ID,
      appMode: turnData(PROMPT, null),
      failure: '',
      reason: '',
    });
    expect(readAppModeTurnData(APP_ID)?.context).toBeNull();
    expect(readAppModeTurnData(APP_ID)?.contextOmitted).toBe(false);
  });

  it('a second reply with a different prompt replaces the first — no stale prompt or context', async () => {
    stubBridge({
      [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT, context: CONTEXT } },
    });
    await readInstalledAppMode(APP_ID);
    expect(readAppModeTurnData(APP_ID)?.context).toBe(CONTEXT);

    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: OTHER_PROMPT } } });
    const second = await readInstalledAppMode(APP_ID);
    expect(second.appMode).toEqual(turnData(OTHER_PROMPT, null));
    // The first prompt AND its context are gone (no stale declaration survives).
    expect(readAppModeTurnData(APP_ID)?.prompt).toBe(OTHER_PROMPT);
    expect(readAppModeTurnData(APP_ID)?.context).toBeNull();
  });

  it('a reply {ok:true} with no appMode disposes the previous registration and resolves null/failure ""', async () => {
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT } } });
    await readInstalledAppMode(APP_ID);
    expect(readAppModeTurnData(APP_ID)).not.toBeNull();

    stubBridge({ [APP_ID]: { kind: 'absent' } });
    const read = await readInstalledAppMode(APP_ID);
    expect(read).toEqual({ appId: APP_ID, appMode: null, failure: '', reason: '' });
    expect(readAppModeTurnData(APP_ID)).toBeNull();
    expect(listAppModeAppIds()).not.toContain(APP_ID);
    expect(agentBridgeFor(APP_ID).query({ kind: 'app-mode' })).toEqual({
      ok: true,
      kind: 'app-mode',
      appMode: null,
    });
  });

  it('per-app isolation: a built-in registration and another installed app are untouched', async () => {
    const builtInDispose = registerAppMode(BUILT_IN_APP_ID, { prompt: 'Built-in prompt.' });
    stubBridge({
      [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT } },
      [OTHER_APP_ID]: { kind: 'appMode', appMode: { prompt: OTHER_PROMPT } },
    });

    await readInstalledAppMode(APP_ID);
    await readInstalledAppMode(OTHER_APP_ID);
    expect(readAppModeTurnData(APP_ID)?.prompt).toBe(PROMPT);
    expect(readAppModeTurnData(OTHER_APP_ID)?.prompt).toBe(OTHER_PROMPT);

    // Clearing ONE installed app leaves the sibling installed app and the built-in alone.
    stubBridge({ [APP_ID]: { kind: 'absent' }, [OTHER_APP_ID]: { kind: 'absent' } });
    await readInstalledAppMode(APP_ID);
    expect(readAppModeTurnData(APP_ID)).toBeNull();
    expect(readAppModeTurnData(OTHER_APP_ID)?.prompt).toBe(OTHER_PROMPT);
    expect(readAppModeTurnData(BUILT_IN_APP_ID)?.prompt).toBe('Built-in prompt.');

    // The built-in disposer still works and the installed reset never touched it.
    builtInDispose();
    expect(readAppModeTurnData(BUILT_IN_APP_ID)).toBeNull();
  });

  it('resetInstalledAppModeForTests drops the installed registrations and their disposers', async () => {
    registerAppMode(BUILT_IN_APP_ID, { prompt: 'Built-in prompt.' });
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT, context: CONTEXT } } });
    await readInstalledAppMode(APP_ID);
    expect(listAppModeAppIds()).toContain(APP_ID);

    resetInstalledAppModeForTests();
    expect(listAppModeAppIds()).not.toContain(APP_ID);
    expect(readAppModeTurnData(APP_ID)).toBeNull();
    // A built-in registration is never in this module's disposer map.
    expect(readAppModeTurnData(BUILT_IN_APP_ID)?.prompt).toBe('Built-in prompt.');
  });
});

/* ------------------------------------------------------------------------- */
/* Q-04 — the consumer half of the absent-key boundary (G-413)                 */
/* ------------------------------------------------------------------------- */

describe('#3572 ST-2 Q-04 — non-conforming appMode/context inputs degrade, never throw', () => {
  it('appMode: null (non-conforming) registers nothing and clears the previous registration', async () => {
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT } } });
    await readInstalledAppMode(APP_ID);

    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: null } });
    const read = await readInstalledAppMode(APP_ID);
    expect(read).toEqual({ appId: APP_ID, appMode: null, failure: '', reason: '' });
    expect(readAppModeTurnData(APP_ID)).toBeNull();
    expect(listAppModeAppIds()).not.toContain(APP_ID);
  });

  it.each([
    ['an empty object', {}],
    ['a blank prompt', { prompt: '   ' }],
    ['a non-string prompt', { prompt: 42 }],
    ['a non-object value', 'prompt'],
  ])('%s registers no app mode', async (_label, appMode) => {
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode } });
    const read = await readInstalledAppMode(APP_ID);
    expect(read).toEqual({ appId: APP_ID, appMode: null, failure: '', reason: '' });
    expect(readAppModeTurnData(APP_ID)).toBeNull();
  });

  it('context: null (non-conforming) degrades to prompt-only — no throw, no fabricated context', async () => {
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT, context: null } } });
    const read = await readInstalledAppMode(APP_ID);
    expect(read.appMode).toEqual(turnData(PROMPT, null));
    expect(read.appMode?.contextOmitted).toBe(false);
  });

  it.each([
    ['a non-string context', 42],
    ['a malformed JSON context', '{not json'],
    ['a wrong-version context', JSON.stringify({ version: 2, appId: APP_ID, entries: [] })],
    ['a non-array entries context', JSON.stringify({ version: 1, appId: APP_ID, entries: 'no' })],
    [
      'a context with a malformed entry',
      JSON.stringify({ version: 1, appId: APP_ID, entries: [{ key: 'note', value: 7 }] }),
    ],
    ['an empty-entries context', JSON.stringify({ version: 1, appId: APP_ID, entries: [] })],
  ])('%s degrades to prompt-only', async (_label, context) => {
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT, context } } });
    const read = await readInstalledAppMode(APP_ID);
    expect(read.appMode).toEqual(turnData(PROMPT, null));
    expect(read.appMode?.contextOmitted).toBe(false);
  });

  it('the prompt cap is 4096 UTF-8 bytes (a multi-byte boundary round trip)', async () => {
    // 2048 × 'é' (2 bytes each) = 4096 bytes → carried verbatim.
    const atCap = 'é'.repeat(APP_MODE_PROMPT_MAX_BYTES / 2);
    expect(utf8ByteLength(atCap)).toBe(APP_MODE_PROMPT_MAX_BYTES);
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: atCap } } });
    const accepted = await readInstalledAppMode(APP_ID);
    expect(accepted.appMode?.prompt).toBe(atCap);

    // One code point more (4098 bytes) → no app mode at all (never a truncation).
    const overCap = 'é'.repeat(APP_MODE_PROMPT_MAX_BYTES / 2 + 1);
    expect(utf8ByteLength(overCap)).toBeGreaterThan(APP_MODE_PROMPT_MAX_BYTES);
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: overCap } } });
    const refused = await readInstalledAppMode(APP_ID);
    expect(refused).toEqual({ appId: APP_ID, appMode: null, failure: '', reason: '' });
    expect(readAppModeTurnData(APP_ID)).toBeNull();
  });

  it('the context cap is 8192 UTF-8 bytes: exactly at cap is carried, one byte over is prompt-only', async () => {
    const empty = contextWire(APP_ID, '');
    const fill = APP_MODE_CONTEXT_MAX_BYTES - utf8ByteLength(empty);
    const atCap = contextWire(APP_ID, 'a'.repeat(fill));
    expect(utf8ByteLength(atCap)).toBe(APP_MODE_CONTEXT_MAX_BYTES);
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT, context: atCap } } });
    const accepted = await readInstalledAppMode(APP_ID);
    expect(accepted.appMode?.context).toBe(atCap);
    expect(accepted.appMode?.contextOmitted).toBe(false);

    const overCap = contextWire(APP_ID, 'a'.repeat(fill + 1));
    expect(utf8ByteLength(overCap)).toBe(APP_MODE_CONTEXT_MAX_BYTES + 1);
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT, context: overCap } } });
    const refused = await readInstalledAppMode(APP_ID);
    // Prompt-only, NO truncated context and NO over-cap marker on the installed path (D-4).
    expect(refused.appMode).toEqual(turnData(PROMPT, null));
    expect(refused.appMode?.contextOmitted).toBe(false);
  });

  it('hidden/secret entries in the wire context are excluded before serialization', async () => {
    const wire = JSON.stringify({
      version: 1,
      appId: APP_ID,
      entries: [
        { key: 'secretKey', value: 'secretValue', secret: true },
        { key: 'hiddenKey', value: 'hiddenValue', hidden: true },
        { key: 'note', value: 'alpha' },
      ],
    });
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT, context: wire } } });
    const read = await readInstalledAppMode(APP_ID);
    const context = read.appMode?.context ?? '';
    expect(context).toBe(contextWire(APP_ID, 'alpha'));
    expect(context).not.toContain('secretKey');
    expect(context).not.toContain('secretValue');
    expect(context).not.toContain('hiddenKey');
    expect(context).not.toContain('hiddenValue');
  });
});

/* ------------------------------------------------------------------------- */
/* Q-12 — armed before the ask, typed failures, never throws                   */
/* ------------------------------------------------------------------------- */

describe('#3572 ST-2 Q-12 — the read settles typed and never throws', () => {
  it('a blank id answers the caller-error token and emits NO request', async () => {
    const transport = stubBridge({});
    const read = await readInstalledAppMode('   ');
    expect(read).toEqual({
      appId: '',
      appMode: null,
      failure: 'installed-app-mode-needs-an-app-id',
      reason: '',
    });
    expect(transport.requests).toHaveLength(0);
  });

  it('ok:false answers app-mode-unavailable with the host reason verbatim and clears the previous', async () => {
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT } } });
    await readInstalledAppMode(APP_ID);
    expect(readAppModeTurnData(APP_ID)).not.toBeNull();

    const hostReason = 'timeout: the installed app did not answer the report';
    stubBridge({ [APP_ID]: { kind: 'failed', reason: hostReason } });
    const read = await readInstalledAppMode(APP_ID);
    expect(read).toEqual({
      appId: APP_ID,
      appMode: null,
      failure: INSTALLED_APP_MODE_UNAVAILABLE,
      reason: hostReason,
    });
    expect(read.failure).toBe('app-mode-unavailable');
    expect(read.reason).toBe(hostReason);
    expect(readAppModeTurnData(APP_ID)).toBeNull();
  });

  it('no reply within INSTALLED_SNAPSHOT_TIMEOUT_MS resolves app-mode-unavailable and clears the previous', async () => {
    stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT } } });
    await readInstalledAppMode(APP_ID);
    expect(readAppModeTurnData(APP_ID)).not.toBeNull();

    vi.useFakeTimers();
    stubBridge({ [APP_ID]: { kind: 'no-reply' } });
    const pending = readInstalledAppMode(APP_ID);
    await vi.advanceTimersByTimeAsync(INSTALLED_SNAPSHOT_TIMEOUT_MS);
    const read = await pending;

    expect(INSTALLED_SNAPSHOT_TIMEOUT_MS).toBe(4000);
    expect(read).toEqual({
      appId: APP_ID,
      appMode: null,
      failure: INSTALLED_APP_MODE_UNAVAILABLE,
      reason: '',
    });
    expect(readAppModeTurnData(APP_ID)).toBeNull();
  });

  it('a late reply after the timeout is IGNORED (no registration, no state change)', async () => {
    vi.useFakeTimers();
    const transport = stubBridge({ [APP_ID]: { kind: 'no-reply' } });
    const pending = readInstalledAppMode(APP_ID);
    await vi.advanceTimersByTimeAsync(INSTALLED_SNAPSHOT_TIMEOUT_MS);
    const read = await pending;
    expect(read.failure).toBe(INSTALLED_APP_MODE_UNAVAILABLE);

    // The host answers LATE with a valid declaration — nothing may change.
    const requestId = transport.requests[0]?.requestId ?? '';
    transport.deliver({
      requestId,
      ok: true,
      appMode: { prompt: PROMPT, context: CONTEXT },
    });
    await Promise.resolve();
    expect(readAppModeTurnData(APP_ID)).toBeNull();
    expect(listAppModeAppIds()).not.toContain(APP_ID);
  });

  it('a listen failure answers app-mode-unavailable, never throws, and emits no request', async () => {
    const transport = stubBridge({ [APP_ID]: { kind: 'appMode', appMode: { prompt: PROMPT } } }, {
      listenFails: true,
    });
    const read = await readInstalledAppMode(APP_ID);
    expect(read).toEqual({
      appId: APP_ID,
      appMode: null,
      failure: INSTALLED_APP_MODE_UNAVAILABLE,
      reason: '',
    });
    expect(transport.requests).toHaveLength(0);
  });

  it('the listener is armed BEFORE the ask — a synchronous reply is received', async () => {
    vi.useFakeTimers();
    stubBridge({ [APP_ID]: { kind: 'sync', appMode: { prompt: PROMPT, context: CONTEXT } } });
    const pending = readInstalledAppMode(APP_ID);
    // If the reply were dropped (listener armed after the ask) only the backstop
    // would settle this read — and the assertion below would read a timeout.
    await vi.advanceTimersByTimeAsync(INSTALLED_SNAPSHOT_TIMEOUT_MS);
    const read = await pending;
    expect(read.failure).toBe('');
    expect(read.appMode).toEqual(turnData(PROMPT, CONTEXT));
    expect(readAppModeTurnData(APP_ID)).toEqual(turnData(PROMPT, CONTEXT));
  });
});

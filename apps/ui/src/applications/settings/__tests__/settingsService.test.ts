/**
 * Spec #2955 C-1 — `settingsService.get` must treat a successful DB read as
 * authoritative.
 *
 * Regression gap: the DB read used to fall through to the localStorage shadow
 * both when it genuinely failed AND when it succeeded but returned `null`/`""`,
 * so a stale localStorage value could override an authoritative "absent"
 * (AC4: absent → default).
 *
 * Contract pinned here:
 *  - a successful `get_setting` that returns a value is parsed from the DB;
 *  - a successful `get_setting` that returns `null`/`""` is authoritative
 *    "absent" → `defaultValue`, and the localStorage shadow is NEVER consulted;
 *  - a corrupt DB value is likewise authoritative → `defaultValue`, no shadow;
 *  - the shadow fallback remains ONLY for the no-Tauri-host paths: a thrown
 *    transport error, or an unregistered bridge that resolves `undefined`
 *    (Vite dev server / jsdom).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { serializeValue, settingsService } from '../index';
import { adapterBridge } from '../../../shared/utils/adapterBridge';

const KEY = 'c1.settings.key';

function setInvoke(fn: (command: string, args?: Record<string, unknown>) => Promise<unknown>) {
  adapterBridge.setInvoke(fn as never);
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  adapterBridge.setInvoke(undefined as never);
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('settingsService.get — DB is authoritative (Spec #2955 C-1)', () => {
  it('returns the DB value when the read succeeds', async () => {
    localStorage.setItem(KEY, 'stale-shadow');
    setInvoke(async (command) => (command === 'get_setting' ? 'db-value' : undefined));

    await expect(settingsService.get(KEY, 'fallback')).resolves.toBe('db-value');
  });

  it('returns defaultValue for an authoritative null DB answer and does NOT consult localStorage', async () => {
    localStorage.setItem(KEY, 'stale-shadow');
    setInvoke(async (command) => (command === 'get_setting' ? null : undefined));

    await expect(settingsService.get(KEY, 'fallback')).resolves.toBe('fallback');
    // The shadow is left untouched — it was never read as an answer.
    expect(localStorage.getItem(KEY)).toBe('stale-shadow');
  });

  it('returns defaultValue for an authoritative empty-string DB answer and does NOT consult localStorage', async () => {
    localStorage.setItem(KEY, 'stale-shadow');
    setInvoke(async (command) => (command === 'get_setting' ? '' : undefined));

    await expect(settingsService.get(KEY, 'fallback')).resolves.toBe('fallback');
    expect(localStorage.getItem(KEY)).toBe('stale-shadow');
  });

  it('returns defaultValue for a corrupt DB value without consulting the shadow', async () => {
    localStorage.setItem(KEY, 'stale-shadow');
    setInvoke(async (command) => (command === 'get_setting' ? 'not-parsable' : undefined));
    const deserialize = () => {
      throw new Error('corrupt');
    };

    await expect(settingsService.get(KEY, 'fallback', deserialize)).resolves.toBe('fallback');
    expect(localStorage.getItem(KEY)).toBe('stale-shadow');
  });

  it('falls back to localStorage when the bridge is unavailable (resolves undefined)', async () => {
    localStorage.setItem(KEY, 'shadow-value');
    setInvoke(async () => undefined);

    await expect(settingsService.get(KEY, 'fallback')).resolves.toBe('shadow-value');
  });

  it('falls back to localStorage on a thrown transport error', async () => {
    localStorage.setItem(KEY, 'shadow-value');
    setInvoke(async () => {
      throw new Error('no Tauri host');
    });

    await expect(settingsService.get(KEY, 'fallback')).resolves.toBe('shadow-value');
  });

  it('returns defaultValue when the host is unavailable and no shadow exists', async () => {
    setInvoke(async () => {
      throw new Error('no Tauri host');
    });

    await expect(settingsService.get(KEY, 'fallback')).resolves.toBe('fallback');
  });
});

/**
 * Spec #3471 ST-3 — failure-surfacing settings write path (REQ-2.4, REQ-2.5,
 * REQ-2.6 seam, REQ-2.7).
 *
 * Contract pinned here:
 *  - `settingsService.set(key, value)` resolves `{ ok: true }` when the
 *    `save_setting` invocation resolves, having attempted the localStorage
 *    shadow write and invoked `save_setting` exactly once with `{ key, value }`;
 *  - a rejected `save_setting` resolves `{ ok: false, error }` where `error` is
 *    the rejection's string / `Error.message` verbatim — `set` never rejects;
 *  - `remove` and `serializeValue` keep their shipped behaviour/payloads.
 */

describe('settingsService.set — failure-surfacing write path (Spec #3471 ST-3)', () => {
  const WRITE_KEY = 'probe.key';
  const WRITE_VALUE = 'probe-value';

  it('resolves { ok: true }, writes the localStorage shadow and invokes save_setting once with the exact { key, value } payload', async () => {
    const invoke = vi.fn(async (_command: string, _args?: Record<string, unknown>) => 'ok');
    setInvoke(invoke);

    await expect(settingsService.set(WRITE_KEY, WRITE_VALUE)).resolves.toEqual({ ok: true });

    // localStorage shadow write attempted (unchanged behaviour).
    expect(localStorage.getItem(WRITE_KEY)).toBe(WRITE_VALUE);
    // Exactly one save_setting invoke carrying the exact { key, value } pair.
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('save_setting', { key: WRITE_KEY, value: WRITE_VALUE });
  });

  it('maps a string rejection to { ok: false, error } verbatim and resolves (never throws)', async () => {
    const invoke = vi.fn(async () => {
      throw 'db down';
    });
    setInvoke(invoke);

    await expect(settingsService.set(WRITE_KEY, WRITE_VALUE)).resolves.toEqual({
      ok: false,
      error: 'db down',
    });
    expect(invoke).toHaveBeenCalledTimes(1);
    // The shadow write still happens first — it is independent of the DB write.
    expect(localStorage.getItem(WRITE_KEY)).toBe(WRITE_VALUE);
  });

  it('maps an Error rejection to its message verbatim and resolves (never throws)', async () => {
    setInvoke(async () => {
      throw new Error('boom');
    });

    await expect(settingsService.set(WRITE_KEY, WRITE_VALUE)).resolves.toEqual({
      ok: false,
      error: 'boom',
    });
  });

  it('preserves an external-link refusal wire string verbatim', async () => {
    setInvoke(async () => {
      throw 'external link refused: not-https';
    });

    await expect(settingsService.set(WRITE_KEY, WRITE_VALUE)).resolves.toEqual({
      ok: false,
      error: 'external link refused: not-https',
    });
  });

  it('maps a non-Error, non-string rejection via String(e) and resolves (never throws)', async () => {
    setInvoke(async () => {
      throw { code: 42, toString: () => 'object failure' } as unknown;
    });

    await expect(settingsService.set(WRITE_KEY, WRITE_VALUE)).resolves.toEqual({
      ok: false,
      error: 'object failure',
    });
  });

  it('keeps existing callers that ignore the returned result compiling and working', async () => {
    setInvoke(async () => 'ok');

    // The shipped call shape `await settingsService.set(k, v);` (result ignored).
    await settingsService.set(WRITE_KEY, WRITE_VALUE);
    expect(localStorage.getItem(WRITE_KEY)).toBe(WRITE_VALUE);
  });
});

describe('settingsService.remove / serializeValue — preserved contracts (Spec #3471 ST-3, REQ-2.7)', () => {
  it('remove deletes the localStorage key and writes save_setting with an empty value', async () => {
    const invoke = vi.fn(async (_command: string, _args?: Record<string, unknown>) => 'ok');
    setInvoke(invoke);
    localStorage.setItem(KEY, 'to-be-removed');

    await settingsService.remove(KEY);

    expect(localStorage.getItem(KEY)).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('save_setting', { key: KEY, value: '' });
  });

  it('serializeValue passes strings through and JSON-encodes non-strings', () => {
    expect(serializeValue('a')).toBe('a');
    expect(serializeValue({ a: 1 })).toBe('{"a":1}');
  });
});

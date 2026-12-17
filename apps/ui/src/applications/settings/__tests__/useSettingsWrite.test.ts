/**
 * ST-1 unit pin — `useSettingsWrite` (Spec #3487).
 *
 * Implements the QA-authored assertions of the durable rows
 * `.opencode/tests/settings-save/functional.md` F-3 / F-12 / F-20 (QA Plan
 * Q-3 / Q-4 / Q-12 / Q-20): the idle → saving → saved / error transitions, the
 * exact feedback literals (`Saving…` U+2026, `Saved`), the verbatim error text
 * and error mapping, stale-attempt discard (latest attempt wins),
 * `clearSaved()` semantics (never clears `error` / `saving`), and the G-275
 * forced-failure lever read per `run()`.
 *
 * The lever global `SETTINGS_WRITE_FAIL_GLOBAL` is seeded only by individual
 * tests and swept in SHARED teardown (`afterEach`), never in a per-test
 * `finally`, so a leftover marker can never redden a later pin (G-565).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

import type { SettingsWriteResult } from '../index';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_SAVING_FEEDBACK,
  SETTINGS_WRITE_FAIL_GLOBAL,
  settingsWriteErrorText,
  useSettingsWrite,
} from '../useSettingsWrite';

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function leverWindow(): Record<string, unknown> {
  return window as unknown as Record<string, unknown>;
}

function setLever(value: unknown): void {
  leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL] = value;
}

function clearLever(): void {
  delete leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL];
}

beforeEach(() => {
  clearLever();
});

// Shared teardown: restore the global marker and unmount any rendered hook.
afterEach(() => {
  clearLever();
  cleanup();
  vi.restoreAllMocks();
});

describe('Names Block literals and error-text builder', () => {
  it('pins the forced-failure lever global name', () => {
    expect(SETTINGS_WRITE_FAIL_GLOBAL).toBe('__fredoForceFailSettingWrite');
  });

  it('pins the exact Saving… (U+2026) and Saved feedback literals', () => {
    expect(SETTINGS_SAVING_FEEDBACK).toBe('Saving\u2026');
    expect(SETTINGS_SAVING_FEEDBACK.charCodeAt(6)).toBe(0x2026);
    expect(SETTINGS_SAVED_FEEDBACK).toBe('Saved');
  });

  it("builds `Couldn't save this setting: <error>` with the error verbatim", () => {
    expect(settingsWriteErrorText('forced save failure probe-3487')).toBe(
      "Couldn't save this setting: forced save failure probe-3487",
    );
    expect(settingsWriteErrorText('boom')).toBe("Couldn't save this setting: boom");
  });
});

describe('useSettingsWrite — idle → saving → saved / error transitions', () => {
  it('starts idle with no error and no source', () => {
    const { result } = renderHook(() => useSettingsWrite());

    expect(result.current.status).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.source).toBeNull();
  });

  it('moves idle → saving → saved and resolves the result it used', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const write = deferred<SettingsWriteResult>();
    let pending!: Promise<SettingsWriteResult>;

    act(() => {
      pending = result.current.run(() => write.promise, 'workingDirectory');
    });
    expect(result.current.status).toBe('saving');
    expect(result.current.error).toBeNull();
    expect(result.current.source).toBe('workingDirectory');

    let resolved: SettingsWriteResult | undefined;
    await act(async () => {
      write.resolve({ ok: true });
      resolved = await pending;
    });
    expect(resolved).toEqual({ ok: true });
    expect(result.current.status).toBe('saved');
    expect(result.current.error).toBeNull();
    expect(result.current.source).toBe('workingDirectory');
  });

  it('moves idle → saving → error carrying the error verbatim (no Saved)', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const write = deferred<SettingsWriteResult>();
    let pending!: Promise<SettingsWriteResult>;

    act(() => {
      pending = result.current.run(() => write.promise, 'defaultSessionType');
    });
    expect(result.current.status).toBe('saving');
    expect(result.current.error).toBeNull();

    let resolved: SettingsWriteResult | undefined;
    await act(async () => {
      write.resolve({ ok: false, error: 'db down' });
      resolved = await pending;
    });
    expect(resolved).toEqual({ ok: false, error: 'db down' });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('db down');
    expect(result.current.source).toBe('defaultSessionType');
  });

  it('defaults source to null when run is called without one', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    let resolved: SettingsWriteResult | undefined;

    await act(async () => {
      resolved = await result.current.run(async () => ({ ok: true }));
    });
    expect(resolved).toEqual({ ok: true });
    expect(result.current.status).toBe('saved');
    expect(result.current.error).toBeNull();
    expect(result.current.source).toBeNull();
  });

  it('clears a prior error when the next run starts (saving has error === null), then settles the new outcome', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    await act(async () => {
      await result.current.run(async () => ({ ok: false, error: 'first failure' }), 'workingDirectory');
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('first failure');

    const retry = deferred<SettingsWriteResult>();
    let pending!: Promise<SettingsWriteResult>;
    act(() => {
      pending = result.current.run(() => retry.promise, 'workingDirectory');
    });
    expect(result.current.status).toBe('saving');
    expect(result.current.error).toBeNull();

    await act(async () => {
      retry.resolve({ ok: true });
      await pending;
    });
    expect(result.current.status).toBe('saved');
    expect(result.current.error).toBeNull();
  });

  it('attributes the outcome to the latest run source', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    await act(async () => {
      await result.current.run(async () => ({ ok: true }), 'defaultRowLimit');
    });
    expect(result.current.source).toBe('defaultRowLimit');

    await act(async () => {
      await result.current.run(async () => ({ ok: true }), 'pageSize');
    });
    expect(result.current.status).toBe('saved');
    expect(result.current.source).toBe('pageSize');
  });
});

describe('throwing writers map to { ok: false, error } and run never rejects', () => {
  it('maps a string throw verbatim', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => {
      throw 'db down';
    });
    let resolved: SettingsWriteResult | undefined;

    await act(async () => {
      resolved = await result.current.run(writer, 'workingDirectory');
    });
    expect(resolved).toEqual({ ok: false, error: 'db down' });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('db down');
  });

  it('maps an Error throw to its message verbatim and never rejects', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => {
      throw new Error('boom');
    });

    let pending!: Promise<SettingsWriteResult>;
    act(() => {
      pending = result.current.run(writer, 'pageSize');
    });
    let resolved: SettingsWriteResult | undefined;
    await act(async () => {
      resolved = await pending;
    });
    await expect(pending).resolves.toEqual({ ok: false, error: 'boom' });
    expect(resolved).toEqual({ ok: false, error: 'boom' });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('boom');
    expect(result.current.source).toBe('pageSize');
  });

  it('maps a non-Error, non-string throw via String(e)', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => {
      throw { code: 42, toString: () => 'object failure' } as unknown;
    });
    let resolved: SettingsWriteResult | undefined;

    await act(async () => {
      resolved = await result.current.run(writer, 'defaultSessionType');
    });
    expect(resolved).toEqual({ ok: false, error: 'object failure' });
    expect(result.current.error).toBe('object failure');
  });
});

describe('stale-attempt discard — only the latest attempt applies (F-12 / Q-12)', () => {
  it('discards a stale earlier failure after a later success (A fails later than B succeeds)', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const a = deferred<SettingsWriteResult>();
    const b = deferred<SettingsWriteResult>();
    let pa!: Promise<SettingsWriteResult>;
    let pb!: Promise<SettingsWriteResult>;

    act(() => {
      pa = result.current.run(() => a.promise, 'first');
    });
    act(() => {
      pb = result.current.run(() => b.promise, 'second');
    });
    expect(result.current.status).toBe('saving');
    expect(result.current.source).toBe('second');

    let resolvedB: SettingsWriteResult | undefined;
    await act(async () => {
      b.resolve({ ok: true });
      resolvedB = await pb;
    });
    expect(resolvedB).toEqual({ ok: true });
    expect(result.current.status).toBe('saved');
    expect(result.current.error).toBeNull();
    expect(result.current.source).toBe('second');

    let resolvedA: SettingsWriteResult | undefined;
    await act(async () => {
      a.resolve({ ok: false, error: 'stale' });
      resolvedA = await pa;
    });
    // The stale attempt resolves its own writer result but does not touch state.
    expect(resolvedA).toEqual({ ok: false, error: 'stale' });
    expect(result.current.status).toBe('saved');
    expect(result.current.error).toBeNull();
    expect(result.current.source).toBe('second');
  });

  it('does not let a stale earlier success mask a later failure (B fails, A succeeds later)', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const a = deferred<SettingsWriteResult>();
    const b = deferred<SettingsWriteResult>();
    let pa!: Promise<SettingsWriteResult>;
    let pb!: Promise<SettingsWriteResult>;

    act(() => {
      pa = result.current.run(() => a.promise, 'first');
    });
    act(() => {
      pb = result.current.run(() => b.promise, 'second');
    });

    await act(async () => {
      b.resolve({ ok: false, error: 'boom' });
      await pb;
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('boom');
    expect(result.current.source).toBe('second');

    let resolvedA: SettingsWriteResult | undefined;
    await act(async () => {
      a.resolve({ ok: true });
      resolvedA = await pa;
    });
    expect(resolvedA).toEqual({ ok: true });
    // The stale success does not mask the later failure.
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('boom');
    expect(result.current.source).toBe('second');
  });
});

describe('clearSaved() — maps saved → idle only (never clears error / saving)', () => {
  it('moves saved → idle and clears the attribution', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    await act(async () => {
      await result.current.run(async () => ({ ok: true }), 'workingDirectory');
    });
    expect(result.current.status).toBe('saved');
    expect(result.current.source).toBe('workingDirectory');

    act(() => {
      result.current.clearSaved();
    });
    expect(result.current.status).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.source).toBeNull();
  });

  it('is a no-op in error and never clears the error', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    await act(async () => {
      await result.current.run(async () => ({ ok: false, error: 'boom' }), 'workingDirectory');
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('boom');

    act(() => {
      result.current.clearSaved();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('boom');
    expect(result.current.source).toBe('workingDirectory');
  });

  it('is a no-op while saving and never clears an in-flight saving', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const write = deferred<SettingsWriteResult>();
    let pending!: Promise<SettingsWriteResult>;

    act(() => {
      pending = result.current.run(() => write.promise, 'workingDirectory');
    });
    expect(result.current.status).toBe('saving');
    expect(result.current.source).toBe('workingDirectory');

    act(() => {
      result.current.clearSaved();
    });
    expect(result.current.status).toBe('saving');
    expect(result.current.source).toBe('workingDirectory');

    await act(async () => {
      write.resolve({ ok: true });
      await pending;
    });
    expect(result.current.status).toBe('saved');
    expect(result.current.source).toBe('workingDirectory');
  });

  it('is a no-op when already idle', () => {
    const { result } = renderHook(() => useSettingsWrite());

    act(() => {
      result.current.clearSaved();
    });
    expect(result.current.status).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.source).toBeNull();
  });
});

describe('forced-failure lever — SETTINGS_WRITE_FAIL_GLOBAL read per run() (F-20 / Q-20)', () => {
  it('runs the writer once and applies its real success when the global is absent', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => ({ ok: true }));
    let resolved: SettingsWriteResult | undefined;

    await act(async () => {
      resolved = await result.current.run(writer, 'pageSize');
    });
    expect(writer).toHaveBeenCalledTimes(1);
    expect(resolved).toEqual({ ok: true });
    expect(result.current.status).toBe('saved');
    expect(result.current.error).toBeNull();
  });

  it('runs the writer once when the global is an empty string and applies a real failure verbatim', async () => {
    setLever('');
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => ({ ok: false, error: 'real failure' }));
    let resolved: SettingsWriteResult | undefined;

    await act(async () => {
      resolved = await result.current.run(writer, 'pageSize');
    });
    expect(writer).toHaveBeenCalledTimes(1);
    expect(resolved).toEqual({ ok: false, error: 'real failure' });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('real failure');
  });

  it('short-circuits the writer and settles { ok: false, error: <string verbatim> } when the global is a non-empty string', async () => {
    setLever('forced save failure probe-3487');
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => ({ ok: true }));
    let resolved: SettingsWriteResult | undefined;

    await act(async () => {
      resolved = await result.current.run(writer, 'defaultRowLimit');
    });
    expect(writer).not.toHaveBeenCalled();
    expect(resolved).toEqual({ ok: false, error: 'forced save failure probe-3487' });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('forced save failure probe-3487');
    expect(result.current.source).toBe('defaultRowLimit');
  });

  it('carries a second distinct string verbatim (not a constant message)', async () => {
    setLever('a different forced failure 42');
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => ({ ok: true }));
    let resolved: SettingsWriteResult | undefined;

    await act(async () => {
      resolved = await result.current.run(writer, 'confirmDestructive');
    });
    expect(writer).not.toHaveBeenCalled();
    expect(resolved).toEqual({ ok: false, error: 'a different forced failure 42' });
    expect(result.current.error).toBe('a different forced failure 42');
  });

  it('is read per run(): setting the global AFTER a successful run fails the next run', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => ({ ok: true }));

    await act(async () => {
      await result.current.run(writer, 'workingDirectory');
    });
    expect(writer).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('saved');

    setLever('forced after success');
    let resolved: SettingsWriteResult | undefined;
    await act(async () => {
      resolved = await result.current.run(writer, 'workingDirectory');
    });
    expect(writer).toHaveBeenCalledTimes(1);
    expect(resolved).toEqual({ ok: false, error: 'forced after success' });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('forced after success');
  });

  it('returns to normal writes once the global is cleared', async () => {
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => ({ ok: true }));

    setLever('forced');
    await act(async () => {
      await result.current.run(writer, 'workingDirectory');
    });
    expect(writer).not.toHaveBeenCalled();
    expect(result.current.status).toBe('error');

    clearLever();
    let resolved: SettingsWriteResult | undefined;
    await act(async () => {
      resolved = await result.current.run(writer, 'workingDirectory');
    });
    expect(writer).toHaveBeenCalledTimes(1);
    expect(resolved).toEqual({ ok: true });
    expect(result.current.status).toBe('saved');
    expect(result.current.error).toBeNull();
  });

  it('ignores a non-string global (e.g. true) — only a non-empty string short-circuits', async () => {
    setLever(true);
    const { result } = renderHook(() => useSettingsWrite());
    const writer = vi.fn(async (): Promise<SettingsWriteResult> => ({ ok: true }));
    let resolved: SettingsWriteResult | undefined;

    await act(async () => {
      resolved = await result.current.run(writer, 'pageSize');
    });
    expect(writer).toHaveBeenCalledTimes(1);
    expect(resolved).toEqual({ ok: true });
    expect(result.current.status).toBe('saved');
  });
});

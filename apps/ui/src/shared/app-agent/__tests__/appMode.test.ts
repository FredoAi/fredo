/**
 * Spec #3508 ST-1 — product-unit pins for the app-mode registration seam
 * (`shared/app-agent/appMode.ts`).
 *
 * Deterministic, no React harness: the module is a pure module-scoped
 * `Map<appId, declaration>` read synchronously at turn time. Every guarantee the
 * capsule owns is asserted directly:
 *
 * | Row | Property |
 * |---|---|
 * | Q-12 | registration seam: one entry per appId, last wins, idempotent identity-guarded disposer, fresh read, appName from the description source with id fallback, `resetAppModeForTests` clears, no React/DOM/Tauri/IPC/storage import |
 * | Q-15 | fresh read: the context provider is invoked on EVERY read (never cached) |
 * | Q-17 | hidden/secret entries are excluded before serialization and before the cap is measured; a surviving entry carries no `hidden`/`secret` key |
 * | Q-18 | prompt cap: `APP_MODE_PROMPT_MAX_BYTES` 4096 accepted, 4097 refused (multi-byte control) |
 * | Q-19 | context cap (seam side): `APP_MODE_CONTEXT_MAX_BYTES` 8192 accepted, 8193 omitted (multi-byte control) |
 * | Q-21 | deterministic degradation to prompt-only (`context: null, contextOmitted: false`) |
 * | Q-22 | refusals throw `AppModeRegistrationError` and publish nothing; absent `context` accepted |
 * | Q-04 / Q-31 | per-app isolation, exact-id matching (prefix ids `app` vs `app-two`), no cross-app leakage |
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  APP_MODE_CONTEXT_MAX_BYTES,
  APP_MODE_MAX_BYTES,
  APP_MODE_PROMPT_MAX_BYTES,
  APP_MODE_VERSION,
  AppModeRegistrationError,
  listAppModeAppIds,
  readAppModeTurnData,
  registerAppMode,
  resetAppModeForTests,
  type AppModeContext,
  type AppModeContextEntry,
  type AppModeContextProvider,
  type AppModeDeclaration,
} from '../appMode';
import { registerAppAgents } from '../register';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_MODE_SOURCE = resolve(HERE, '..', 'appMode.ts');

/** Independent UTF-8 byte measure — never the module's own helper. */
function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

/** A string of EXACTLY `targetBytes` UTF-8 bytes, mixing a 2-byte char with an ASCII tail. */
function utf8StringOfBytes(targetBytes: number): string {
  const twoByte = Math.floor(targetBytes / 2);
  const ascii = targetBytes % 2;
  return 'é'.repeat(twoByte) + 'a'.repeat(ascii);
}

function contextOf(appId: string, entries: readonly AppModeContextEntry[]): AppModeContext {
  return { version: APP_MODE_VERSION, appId, entries };
}

/** The serialized envelope `appMode.ts` emits, rebuilt here to measure exact byte targets. */
function serializedEnvelope(appId: string, value: string): string {
  return JSON.stringify({
    version: APP_MODE_VERSION,
    appId,
    entries: [{ key: 'state', value }],
  });
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

beforeEach(() => {
  resetAppModeForTests();
  registerAppAgents();
});

afterEach(() => {
  resetAppModeForTests();
  vi.restoreAllMocks();
});

describe('the app-mode constants (Binding Names Block)', () => {
  it('exposes version 1 and the three UTF-8 byte caps', () => {
    expect(APP_MODE_VERSION).toBe(1);
    expect(APP_MODE_PROMPT_MAX_BYTES).toBe(4096);
    expect(APP_MODE_CONTEXT_MAX_BYTES).toBe(8192);
    expect(APP_MODE_MAX_BYTES).toBe(16384);
  });
});

describe('Q-12 — the registration seam (registerAppMode / readAppModeTurnData / list / reset)', () => {
  it('stores one entry per appId and lists the registered ids', () => {
    const disposeA = registerAppMode('app-a', { prompt: 'Control app A.' });
    registerAppMode('app-b', { prompt: 'Control app B.' });

    expect(listAppModeAppIds().sort()).toEqual(['app-a', 'app-b']);

    disposeA();
    expect(listAppModeAppIds()).toEqual(['app-b']);
  });

  it('lets the LAST registration for an appId win', () => {
    registerAppMode('app-a', { prompt: 'First prompt.' });
    registerAppMode('app-a', { prompt: 'Second prompt.' });

    expect(readAppModeTurnData('app-a')?.prompt).toBe('Second prompt.');
    expect(listAppModeAppIds()).toEqual(['app-a']);
  });

  it('the disposer removes only its own entry and is idempotent', () => {
    const disposeA = registerAppMode('app-a', { prompt: 'Control app A.' });
    registerAppMode('app-b', { prompt: 'Control app B.' });

    disposeA();
    disposeA();

    expect(listAppModeAppIds()).toEqual(['app-b']);
    expect(readAppModeTurnData('app-a')).toBeNull();
    expect(readAppModeTurnData('app-b')?.prompt).toBe('Control app B.');
  });

  it('a stale disposer never removes a NEWER registration (the StrictMode remount shape)', () => {
    const stale = registerAppMode('app-a', { prompt: 'Old prompt.' });
    registerAppMode('app-a', { prompt: 'New prompt.' });

    stale();

    expect(readAppModeTurnData('app-a')?.prompt).toBe('New prompt.');
    expect(listAppModeAppIds()).toEqual(['app-a']);
  });

  it('readAppModeTurnData returns null for an unregistered or blank id', () => {
    expect(readAppModeTurnData('never-registered')).toBeNull();
    expect(readAppModeTurnData('')).toBeNull();
    expect(readAppModeTurnData('   ')).toBeNull();
  });

  it('returns the exact AppModeTurnData shape; appName from the description source with id fallback', () => {
    registerAppMode('wireframe', { prompt: 'Control the Wireframe canvas.' });
    registerAppMode('app-a', { prompt: 'Control app A.' });

    const wireframe = readAppModeTurnData('wireframe');
    expect(wireframe).not.toBeNull();
    if (wireframe === null) throw new Error('expected app-mode data for wireframe');
    expect(Object.keys(wireframe).sort()).toEqual([
      'appId',
      'appName',
      'context',
      'contextOmitted',
      'prompt',
    ]);
    expect(wireframe).toEqual({
      appId: 'wireframe',
      appName: 'Wireframe',
      prompt: 'Control the Wireframe canvas.',
      context: null,
      contextOmitted: false,
    });

    // A fixture id the description source does not know falls back to the id itself.
    expect(readAppModeTurnData('app-a')?.appName).toBe('app-a');
  });

  it('resetAppModeForTests drops every registration', () => {
    registerAppMode('app-a', { prompt: 'Control app A.' });
    registerAppMode('app-b', { prompt: 'Control app B.' });

    resetAppModeForTests();

    expect(listAppModeAppIds()).toEqual([]);
    expect(readAppModeTurnData('app-a')).toBeNull();
    expect(readAppModeTurnData('app-b')).toBeNull();
  });

  it('appMode.ts imports no React, DOM, Tauri, IPC or storage module and never persists', () => {
    const raw = readFileSync(APP_MODE_SOURCE, 'utf8');
    const code = stripComments(raw);

    // The module's ONLY import is the shipped description-source lookup.
    const imports = [...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((match) => match[1]);
    expect(imports).toEqual(['../app-intelligibility/description']);

    // No React / DOM / Tauri / IPC / SDK / storage import or call anywhere in the code.
    for (const forbidden of [
      'react',
      '@tauri-apps',
      'adapterBridge',
      'localStorage',
      'sessionStorage',
      'indexedDB',
      'document.',
      'window.',
      'invoke(',
      'fetch(',
    ]) {
      expect(code, `appMode.ts must not reference ${forbidden}`).not.toContain(forbidden);
    }
  });
});

describe('Q-15 — fresh read, never cached', () => {
  it('invokes the provider on EVERY read and returns the changed context each time', () => {
    let calls = 0;
    const provider = vi.fn<AppModeContextProvider>(() => {
      calls += 1;
      return contextOf('app-a', [{ key: 'selection', value: `element-${calls}` }]);
    });
    registerAppMode('app-a', { prompt: 'Control app A.', context: provider });

    const first = readAppModeTurnData('app-a');
    const second = readAppModeTurnData('app-a');

    expect(provider).toHaveBeenCalledTimes(2);
    expect(first).not.toBe(second);
    expect(first?.context).not.toBeNull();
    expect(second?.context).not.toBeNull();
    expect(first?.context).toContain('element-1');
    expect(second?.context).toContain('element-2');
    expect(first?.context).not.toBe(second?.context);
  });
});

describe('Q-17 — hidden/secret entries are excluded before serialization', () => {
  it('drops hidden, secret and both-flagged entries; carries the unflagged entry with no flag keys', () => {
    const entries: AppModeContextEntry[] = [
      { key: 'elementCount', value: '3' },
      { key: 'apiKey', value: 'sk-secret-value', secret: true },
      { key: 'internalFlag', value: 'hidden-value', hidden: true },
      { key: 'bothFlag', value: 'both-value', hidden: true, secret: true },
      { key: 'explicitFalse', value: 'kept', hidden: false, secret: false },
    ];
    registerAppMode('app-a', {
      prompt: 'Control app A.',
      context: () => contextOf('app-a', entries),
    });

    const data = readAppModeTurnData('app-a');
    expect(data?.contextOmitted).toBe(false);
    expect(data?.context).not.toBeNull();
    if (data?.context === null || data?.context === undefined) {
      throw new Error('expected a serialized context');
    }

    // No hidden/secret key or value appears anywhere in the serialized context.
    for (const secret of [
      'apiKey',
      'sk-secret-value',
      'internalFlag',
      'hidden-value',
      'bothFlag',
      'both-value',
      '"hidden"',
      '"secret"',
    ]) {
      expect(data.context, `serialized context must not carry ${secret}`).not.toContain(secret);
    }

    const parsed = JSON.parse(data.context) as {
      version: number;
      appId: string;
      entries: { key: string; value: string }[];
    };
    expect(parsed.version).toBe(1);
    expect(parsed.appId).toBe('app-a');
    expect(parsed.entries).toEqual([
      { key: 'elementCount', value: '3' },
      { key: 'explicitFalse', value: 'kept' },
    ]);
    for (const entry of parsed.entries) {
      expect(Object.keys(entry).sort()).toEqual(['key', 'value']);
      expect(Object.prototype.hasOwnProperty.call(entry, 'hidden')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(entry, 'secret')).toBe(false);
    }
  });

  it('measures the cap over the FILTERED bytes: a huge hidden entry does not trip the omission', () => {
    registerAppMode('app-a', {
      prompt: 'Control app A.',
      context: () =>
        contextOf('app-a', [
          { key: 'state', value: 'small' },
          { key: 'internalBlob', value: 'x'.repeat(20000), hidden: true },
          { key: 'credential', value: 'y'.repeat(20000), secret: true },
        ]),
    });

    const data = readAppModeTurnData('app-a');
    expect(data?.contextOmitted).toBe(false);
    expect(data?.context).not.toBeNull();
    expect(data?.context).toContain('small');
    expect(utf8Bytes(data?.context ?? '')).toBeLessThanOrEqual(APP_MODE_CONTEXT_MAX_BYTES);
  });
});

describe('Q-18 — prompt cap: APP_MODE_PROMPT_MAX_BYTES 4096 accepted, 4097 refused', () => {
  it('exposes 4096', () => {
    expect(APP_MODE_PROMPT_MAX_BYTES).toBe(4096);
  });

  it('accepts a 4096-byte ASCII prompt and returns it verbatim', () => {
    const prompt = 'a'.repeat(4096);
    expect(utf8Bytes(prompt)).toBe(4096);

    registerAppMode('app-a', { prompt });

    expect(readAppModeTurnData('app-a')?.prompt).toBe(prompt);
  });

  it('accepts a multi-byte prompt of exactly 4096 UTF-8 bytes', () => {
    const prompt = '€'.repeat(1365) + 'a';
    expect(utf8Bytes(prompt)).toBe(4096);
    // 1366 UTF-16 code units — a `.length` comparison would let a 4097-byte prompt through.
    expect(prompt.length).toBe(1366);

    registerAppMode('app-a', { prompt });

    expect(readAppModeTurnData('app-a')?.prompt).toBe(prompt);
  });

  it('refuses a 4097-byte prompt with AppModeRegistrationError and publishes nothing', () => {
    const prior = 'Control app A.';
    registerAppMode('app-a', { prompt: prior });
    const before = [...listAppModeAppIds()];

    const overAscii = 'a'.repeat(4097);
    const overMultiByte = '€'.repeat(1365) + 'aa';
    expect(utf8Bytes(overAscii)).toBe(4097);
    expect(utf8Bytes(overMultiByte)).toBe(4097);

    for (const prompt of [overAscii, overMultiByte]) {
      expect(() => registerAppMode('app-a', { prompt })).toThrow(AppModeRegistrationError);
      expect(() => registerAppMode('app-new', { prompt })).toThrow(AppModeRegistrationError);
    }

    expect([...listAppModeAppIds()]).toEqual(before);
    expect(readAppModeTurnData('app-a')?.prompt).toBe(prior);
    expect(readAppModeTurnData('app-new')).toBeNull();
  });

  it('refuses a prompt with 4096 UTF-16 code units but more than 4096 UTF-8 bytes (multi-byte control)', () => {
    const prompt = '€'.repeat(4096);
    expect(prompt.length).toBe(4096);
    expect(utf8Bytes(prompt)).toBe(12288);

    expect(() => registerAppMode('app-a', { prompt })).toThrow(AppModeRegistrationError);
    expect(listAppModeAppIds()).toEqual([]);
  });
});

describe('Q-19 (seam side) — context cap: APP_MODE_CONTEXT_MAX_BYTES 8192 accepted, 8193 omitted', () => {
  const CAP_APP = 'cap-app';
  const BASE_BYTES = utf8Bytes(serializedEnvelope(CAP_APP, ''));

  it('exposes 8192', () => {
    expect(APP_MODE_CONTEXT_MAX_BYTES).toBe(8192);
  });

  it('carries a serialized filtered context of exactly 8192 UTF-8 bytes (multi-byte control)', () => {
    const value = utf8StringOfBytes(APP_MODE_CONTEXT_MAX_BYTES - BASE_BYTES);
    const expected = serializedEnvelope(CAP_APP, value);
    expect(utf8Bytes(expected)).toBe(8192);

    registerAppMode(CAP_APP, {
      prompt: 'Control cap app.',
      context: () => contextOf(CAP_APP, [{ key: 'state', value }]),
    });

    const data = readAppModeTurnData(CAP_APP);
    expect(data?.contextOmitted).toBe(false);
    expect(data?.context).toBe(expected);
    expect(utf8Bytes(data?.context ?? '')).toBe(8192);
  });

  it('one byte over (8193) yields context null and contextOmitted true — never a truncated context', () => {
    const value = utf8StringOfBytes(APP_MODE_CONTEXT_MAX_BYTES - BASE_BYTES + 1);
    expect(utf8Bytes(serializedEnvelope(CAP_APP, value))).toBe(8193);

    registerAppMode(CAP_APP, {
      prompt: 'Control cap app.',
      context: () => contextOf(CAP_APP, [{ key: 'state', value }]),
    });

    const data = readAppModeTurnData(CAP_APP);
    expect(data?.context).toBeNull();
    expect(data?.contextOmitted).toBe(true);
    // The prompt survives the omission untouched.
    expect(data?.prompt).toBe('Control cap app.');
  });

  it('a 20000-byte provider context is omitted', () => {
    registerAppMode(CAP_APP, {
      prompt: 'Control cap app.',
      context: () => contextOf(CAP_APP, [{ key: 'state', value: 'x'.repeat(20000) }]),
    });

    const data = readAppModeTurnData(CAP_APP);
    expect(data?.context).toBeNull();
    expect(data?.contextOmitted).toBe(true);
  });
});

describe('Q-21 — deterministic degradation to prompt-only (context null, contextOmitted false)', () => {
  const PROMPT = 'Control app A.';
  const DEGRADED = {
    appId: 'app-a',
    appName: 'app-a',
    prompt: PROMPT,
    context: null,
    contextOmitted: false,
  };

  it('a declaration with the context key absent degrades to prompt-only', () => {
    registerAppMode('app-a', { prompt: PROMPT });
    expect(readAppModeTurnData('app-a')).toEqual(DEGRADED);
  });

  it('a provider returning null degrades to prompt-only', () => {
    registerAppMode('app-a', { prompt: PROMPT, context: () => null });
    expect(readAppModeTurnData('app-a')).toEqual(DEGRADED);
  });

  it('a provider returning { entries: [] } (no version) degrades to prompt-only', () => {
    registerAppMode('app-a', {
      prompt: PROMPT,
      context: () => ({ entries: [] }) as unknown as AppModeContext,
    });
    expect(readAppModeTurnData('app-a')).toEqual(DEGRADED);
  });

  it('a valid context with an EMPTY entries list degrades to prompt-only', () => {
    registerAppMode('app-a', {
      prompt: PROMPT,
      context: () => contextOf('app-a', []),
    });
    expect(readAppModeTurnData('app-a')).toEqual(DEGRADED);
  });

  it('every malformed payload shape degrades to prompt-only without throwing', () => {
    const malformed: unknown[] = [
      { version: 2, appId: 'app-a', entries: [{ key: 'k', value: 'v' }] },
      { version: 1, appId: 'app-a', entries: 'not-an-array' },
      { version: 1, appId: 'app-a' },
      { version: 1, appId: 'app-a', entries: [{ key: 'k', value: 5 }] },
      { version: 1, appId: 'app-a', entries: [{ value: 'v' }] },
      { version: 1, appId: 'app-a', entries: [null] },
      'not-an-object',
      [],
    ];
    for (const payload of malformed) {
      registerAppMode('app-a', {
        prompt: PROMPT,
        context: () => payload as AppModeContext,
      });
      expect(readAppModeTurnData('app-a'), JSON.stringify(payload) ?? 'undefined').toEqual(
        DEGRADED,
      );
    }
  });

  it('a throwing provider never escapes readAppModeTurnData', () => {
    registerAppMode('app-a', {
      prompt: PROMPT,
      context: () => {
        throw new Error('provider exploded');
      },
    });

    expect(() => readAppModeTurnData('app-a')).not.toThrow();
    expect(readAppModeTurnData('app-a')).toEqual(DEGRADED);
  });
});

describe('Q-22 — registration refusals throw AppModeRegistrationError and publish nothing', () => {
  function expectRefused(appId: string, declaration: AppModeDeclaration): void {
    let thrown: unknown;
    try {
      registerAppMode(appId, declaration);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(AppModeRegistrationError);
    expect((thrown as Error).name).toBe('AppModeRegistrationError');
  }

  it('refuses a blank appId (empty and whitespace-only)', () => {
    expectRefused('', { prompt: 'Control app A.' });
    expectRefused('   ', { prompt: 'Control app A.' });
    expectRefused('\t\n', { prompt: 'Control app A.' });

    expect(listAppModeAppIds()).toEqual([]);
  });

  it('refuses a blank prompt (empty and whitespace-only)', () => {
    expectRefused('app-a', { prompt: '' });
    expectRefused('app-a', { prompt: '   \n\t ' });

    expect(listAppModeAppIds()).toEqual([]);
  });

  it('refuses a 4097-byte prompt', () => {
    expectRefused('app-a', { prompt: 'a'.repeat(4097) });
    expect(listAppModeAppIds()).toEqual([]);
  });

  it('refuses a present context that is not a function (a string, a number, null)', () => {
    for (const bad of ['not-a-function', 5, null] as unknown[]) {
      expectRefused('app-a', {
        prompt: 'Control app A.',
        context: bad as AppModeContextProvider,
      });
    }

    expect(listAppModeAppIds()).toEqual([]);
  });

  it('control: a declaration with the context key absent is ACCEPTED', () => {
    const dispose = registerAppMode('app-a', { prompt: 'Control app A.' });

    expect(readAppModeTurnData('app-a')).toEqual({
      appId: 'app-a',
      appName: 'app-a',
      prompt: 'Control app A.',
      context: null,
      contextOmitted: false,
    });
    dispose();
  });

  it('a refused call leaves an existing registration for the same appId unchanged', () => {
    registerAppMode('app-a', { prompt: 'Prior prompt.' });

    expectRefused('app-a', { prompt: '' });
    expectRefused('app-a', { prompt: 'a'.repeat(4097) });
    expectRefused('app-a', {
      prompt: 'Replacement prompt.',
      context: 'nope' as unknown as AppModeContextProvider,
    });

    expect(readAppModeTurnData('app-a')?.prompt).toBe('Prior prompt.');
    expect(listAppModeAppIds()).toEqual(['app-a']);
  });
});

describe('Q-04 / Q-31 — per-app isolation, exact-id matching, no cross-app leakage', () => {
  it('fixture apps A and B keep their own prompt and context (none of the other app’s strings)', () => {
    const disposeA = registerAppMode('app-a', {
      prompt: 'Control app A.',
      context: () => contextOf('app-a', [{ key: 'state', value: 'A-state-value' }]),
    });
    registerAppMode('app-b', {
      prompt: 'Control app B.',
      context: () => contextOf('app-b', [{ key: 'state', value: 'B-state-value' }]),
    });

    expect(listAppModeAppIds().sort()).toEqual(['app-a', 'app-b']);

    const a = readAppModeTurnData('app-a');
    const b = readAppModeTurnData('app-b');

    expect(a?.prompt).toBe('Control app A.');
    expect(a?.context).toContain('A-state-value');
    expect(a?.context).not.toContain('B-state-value');
    expect(a?.context).not.toContain('Control app B.');

    expect(b?.prompt).toBe('Control app B.');
    expect(b?.context).toContain('B-state-value');
    expect(b?.context).not.toContain('A-state-value');
    expect(b?.context).not.toContain('Control app A.');

    disposeA();
    expect(readAppModeTurnData('app-a')).toBeNull();
    expect(readAppModeTurnData('app-b')?.prompt).toBe('Control app B.');
  });

  it('matches the exact app id — a registered "app" is not returned for "app-two"', () => {
    registerAppMode('app', {
      prompt: 'Control app.',
      context: () => contextOf('app', [{ key: 'state', value: 'app-state-value' }]),
    });
    registerAppMode('app-two', {
      prompt: 'Control app two.',
      context: () => contextOf('app-two', [{ key: 'state', value: 'two-state-value' }]),
    });

    const two = readAppModeTurnData('app-two');
    expect(two?.prompt).toBe('Control app two.');
    expect(two?.context).toContain('two-state-value');
    expect(two?.context).not.toContain('app-state-value');

    const app = readAppModeTurnData('app');
    expect(app?.prompt).toBe('Control app.');
    expect(app?.context).toContain('app-state-value');
    expect(app?.context).not.toContain('two-state-value');

    // An unregistered id that merely shares a registered id as a prefix reads null.
    expect(readAppModeTurnData('app-thre')).toBeNull();
    expect(readAppModeTurnData('app-tw')).toBeNull();
    expect(readAppModeTurnData('a')).toBeNull();
  });
});

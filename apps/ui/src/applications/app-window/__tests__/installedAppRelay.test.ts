/**
 * Spec #3564 ST-2 — the host-bundle installed-app relay (`installedAppRelay`).
 *
 * Pins the host half of the host→frame relay against the plan's Binding Names
 * Block and API Contracts:
 *
 *   - the exported wire names: `HOST_RELAY_GLOBAL` (`__FREDO_HOST_RELAY__`), the
 *     three method names (`applyTheme`, `reportAgent`, `runOrder`) and the three
 *     message types (`fredo-relay:theme`, `fredo-relay:report-agent`,
 *     `fredo-relay:run-order`) — cross-checked against the Rust
 *     `theme_push.rs` constants and the ST-1 `relay.js` listener;
 *   - install sets `window.__FREDO_HOST_RELAY__`; cleanup deletes it and clears
 *     the pending queue;
 *   - `applyTheme` posts `{type, payload}`, `reportAgent` posts
 *     `{type, nonce, maxNodes}`, `runOrder` posts
 *     `{type, nonce, stepsJson, maxNodes}` — EXACT key sets, no optional field;
 *   - every post carries `targetOrigin = frameOrigin` (never `'*'`);
 *   - a pre-load post is HELD (latest per type) and flushed on the iframe
 *     `load` event; after load a post goes straight out;
 *   - a missing `contentWindow` (and a null iframe) returns `false` without
 *     throwing; a throwing `postMessage` returns `false`;
 *   - the React StrictMode double-invoked effect (install → cleanup → install)
 *     leaves the relay installed and unmount removes it.
 *
 * This is a committed test artifact (not a counted product surface).
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  HOST_RELAY_APPLY_THEME,
  HOST_RELAY_GLOBAL,
  HOST_RELAY_REPORT_AGENT,
  HOST_RELAY_RUN_ORDER,
  RELAY_TYPE_REPORT_AGENT,
  RELAY_TYPE_RUN_ORDER,
  RELAY_TYPE_THEME,
  installInstalledAppHostRelay,
  type InstalledAppHostRelay,
} from '../installedAppRelay';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RELAY_SOURCE = path.resolve(HERE, '..', 'installedAppRelay.ts');
const INSTALLED_APPS_RS = path.resolve(
  HERE,
  '..',
  '..',
  '..',
  '..',
  '..',
  '..',
  'apps',
  'tauri',
  'src-tauri',
  'src',
  'applications',
  'installed_apps',
);
const THEME_PUSH_RS = path.resolve(INSTALLED_APPS_RS, 'theme_push.rs');
const RELAY_JS = path.resolve(INSTALLED_APPS_RS, 'relay.js');

const FRAME_ORIGIN = 'http://fredoapp.localhost';
const OTHER_FRAME_ORIGIN = 'fredoapp://localhost';

type HostRecord = Record<string, unknown>;

function hostRecord(): HostRecord {
  return window as unknown as HostRecord;
}

function hostGlobal(): unknown {
  return hostRecord()[HOST_RELAY_GLOBAL];
}

function relay(): InstalledAppHostRelay {
  return hostGlobal() as InstalledAppHostRelay;
}

function clearHostGlobal(): void {
  delete hostRecord()[HOST_RELAY_GLOBAL];
}

/** The installer's cleanups, invoked in shared teardown (never only in a test's body). */
const cleanups: Array<() => void> = [];

interface TestFrame {
  readonly iframe: HTMLIFrameElement;
  readonly postMessage: ReturnType<typeof vi.fn>;
  /** Dispatch the iframe's `load` event. */
  load(): void;
}

/** A detached iframe whose `contentWindow` is a `{ postMessage }` stub. */
function makeFrame(postMessage: ReturnType<typeof vi.fn> = vi.fn()): TestFrame {
  const iframe = document.createElement('iframe');
  const contentWindow = { postMessage };
  Object.defineProperty(iframe, 'contentWindow', {
    configurable: true,
    get: () => contentWindow,
  });
  return {
    iframe,
    postMessage,
    load(): void {
      iframe.dispatchEvent(new Event('load'));
    },
  };
}

/** A detached iframe that reports NO `contentWindow`. */
function makeWindowlessFrame(): HTMLIFrameElement {
  const iframe = document.createElement('iframe');
  Object.defineProperty(iframe, 'contentWindow', {
    configurable: true,
    get: () => null,
  });
  return iframe;
}

/** Install for a frame and register the cleanup for shared teardown. */
function install(
  iframe: HTMLIFrameElement | null,
  frameOrigin: string = FRAME_ORIGIN,
): () => void {
  const cleanup = installInstalledAppHostRelay(iframe, frameOrigin);
  cleanups.push(cleanup);
  return cleanup;
}

beforeEach(() => {
  clearHostGlobal();
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
  clearHostGlobal();
});

describe('Binding Names Block — the exported wire names', () => {
  it('exports the exact global, method and message-type literals', () => {
    expect(HOST_RELAY_GLOBAL).toBe('__FREDO_HOST_RELAY__');
    expect(HOST_RELAY_APPLY_THEME).toBe('applyTheme');
    expect(HOST_RELAY_REPORT_AGENT).toBe('reportAgent');
    expect(HOST_RELAY_RUN_ORDER).toBe('runOrder');
    expect(RELAY_TYPE_THEME).toBe('fredo-relay:theme');
    expect(RELAY_TYPE_REPORT_AGENT).toBe('fredo-relay:report-agent');
    expect(RELAY_TYPE_RUN_ORDER).toBe('fredo-relay:run-order');
  });

  it('cross-source: theme_push.rs constants and the frame relay.js carry the same literals', () => {
    const themePush = readFileSync(THEME_PUSH_RS, 'utf8');
    const frameRelay = readFileSync(RELAY_JS, 'utf8');

    const rustGlobal = /pub const HOST_RELAY_GLOBAL: &str = "([^"]+)";/.exec(themePush);
    const rustApply = /pub const HOST_RELAY_APPLY_THEME: &str = "([^"]+)";/.exec(themePush);
    expect(rustGlobal?.[1], 'theme_push.rs HOST_RELAY_GLOBAL declaration').toBeTruthy();
    expect(rustApply?.[1], 'theme_push.rs HOST_RELAY_APPLY_THEME declaration').toBeTruthy();
    expect(rustGlobal?.[1]).toBe(HOST_RELAY_GLOBAL);
    expect(rustApply?.[1]).toBe(HOST_RELAY_APPLY_THEME);

    // The frame listener recognises EXACTLY the three types this host posts.
    for (const type of [RELAY_TYPE_THEME, RELAY_TYPE_REPORT_AGENT, RELAY_TYPE_RUN_ORDER]) {
      expect(frameRelay, `relay.js must carry the type literal ${type}`).toContain(`"${type}"`);
    }
    // …and reads the same envelope field names this host writes.
    for (const field of ['payload', 'nonce', 'stepsJson', 'maxNodes']) {
      expect(frameRelay, `relay.js must read the ${field} field`).toContain(`data.${field}`);
    }
  });
});

describe('installInstalledAppHostRelay — install and cleanup', () => {
  it('install sets window.__FREDO_HOST_RELAY__ with exactly the three relay methods', () => {
    const frame = makeFrame();
    expect(hostGlobal()).toBeUndefined();

    install(frame.iframe, FRAME_ORIGIN);

    const installed = hostGlobal() as InstalledAppHostRelay;
    expect(installed).toBeTruthy();
    expect(Object.prototype.hasOwnProperty.call(window, '__FREDO_HOST_RELAY__')).toBe(true);
    expect(typeof installed.applyTheme).toBe('function');
    expect(typeof installed.reportAgent).toBe('function');
    expect(typeof installed.runOrder).toBe('function');
    expect(Object.keys(installed).sort()).toEqual(
      [HOST_RELAY_APPLY_THEME, HOST_RELAY_REPORT_AGENT, HOST_RELAY_RUN_ORDER].sort(),
    );
  });

  it('cleanup deletes the global and clears the pending queue', () => {
    const frame = makeFrame();
    const cleanup = install(frame.iframe, FRAME_ORIGIN);

    // Two messages are HELD before load …
    expect(relay().applyTheme('{"tokens":[]}')).toBe(true);
    expect(relay().reportAgent('"nonce"', 120)).toBe(true);
    expect(frame.postMessage).not.toHaveBeenCalled();

    cleanup();

    expect(hostGlobal()).toBeUndefined();
    expect('__FREDO_HOST_RELAY__' in window).toBe(false);

    // … and a load AFTER cleanup flushes nothing: the queue was cleared and the
    // load listener was removed.
    frame.load();
    expect(frame.postMessage).not.toHaveBeenCalled();
  });
});

describe('applyTheme / reportAgent / runOrder — exact envelopes and targetOrigin', () => {
  it('applyTheme posts {type, payload} to the exact frame origin (never *)', () => {
    const frame = makeFrame();
    install(frame.iframe, FRAME_ORIGIN);
    frame.load();

    const payload = '{"tokens":[{"name":"--body-bg","value":"#ffffff"}],"colorScheme":"light"}';
    expect(relay().applyTheme(payload)).toBe(true);

    expect(frame.postMessage).toHaveBeenCalledTimes(1);
    const [envelope, targetOrigin] = frame.postMessage.mock.calls[0];
    expect(envelope).toEqual({ type: 'fredo-relay:theme', payload });
    expect(Object.keys(envelope)).toHaveLength(2);
    expect(Object.keys(envelope).sort()).toEqual(['payload', 'type']);
    expect(targetOrigin).toBe(FRAME_ORIGIN);
    expect(targetOrigin).toBe('http://fredoapp.localhost');
    expect(targetOrigin).not.toBe('*');
  });

  it('reportAgent posts {type, nonce, maxNodes} with EXACT keys (no optional field)', () => {
    const frame = makeFrame();
    install(frame.iframe, FRAME_ORIGIN);
    frame.load();

    const nonce = '"qa3564-nonce"';
    expect(relay().reportAgent(nonce, 120)).toBe(true);

    expect(frame.postMessage).toHaveBeenCalledTimes(1);
    const [envelope, targetOrigin] = frame.postMessage.mock.calls[0];
    expect(envelope).toEqual({ type: 'fredo-relay:report-agent', nonce, maxNodes: 120 });
    expect(Object.keys(envelope)).toHaveLength(3);
    expect(Object.keys(envelope).sort()).toEqual(['maxNodes', 'nonce', 'type']);
    expect('payload' in envelope).toBe(false);
    expect('stepsJson' in envelope).toBe(false);
    expect(targetOrigin).toBe(FRAME_ORIGIN);
  });

  it('runOrder posts {type, nonce, stepsJson, maxNodes} with EXACT keys (no optional field)', () => {
    const frame = makeFrame();
    install(frame.iframe, FRAME_ORIGIN);
    frame.load();

    const nonce = '"qa3564-nonce"';
    const stepsJson = JSON.stringify(JSON.stringify([{ actionId: 'relay.mark', args: {} }]));
    expect(relay().runOrder(nonce, stepsJson, 24)).toBe(true);

    expect(frame.postMessage).toHaveBeenCalledTimes(1);
    const [envelope, targetOrigin] = frame.postMessage.mock.calls[0];
    expect(envelope).toEqual({
      type: 'fredo-relay:run-order',
      nonce,
      stepsJson,
      maxNodes: 24,
    });
    expect(Object.keys(envelope)).toHaveLength(4);
    expect(Object.keys(envelope).sort()).toEqual(['maxNodes', 'nonce', 'stepsJson', 'type']);
    expect('payload' in envelope).toBe(false);
    expect(targetOrigin).toBe(FRAME_ORIGIN);
  });

  it('targetOrigin is the frame origin passed in, on the other platform spelling too', () => {
    const frame = makeFrame();
    install(frame.iframe, OTHER_FRAME_ORIGIN);
    frame.load();

    expect(relay().applyTheme('{}')).toBe(true);
    expect(frame.postMessage.mock.calls[0][1]).toBe('fredoapp://localhost');
    expect(frame.postMessage.mock.calls[0][1]).toBe(OTHER_FRAME_ORIGIN);
  });

  it('a wildcard target origin is refused: nothing is posted and each method returns false', () => {
    const frame = makeFrame();
    install(frame.iframe, '*');
    frame.load();

    expect(relay().applyTheme('{"tokens":[]}')).toBe(false);
    expect(relay().reportAgent('"nonce"', 120)).toBe(false);
    expect(relay().runOrder('"nonce"', '"[]"', 24)).toBe(false);
    expect(frame.postMessage).not.toHaveBeenCalled();
  });

  it('source pin: the postMessage call passes frameOrigin and never a wildcard literal', () => {
    const source = readFileSync(RELAY_SOURCE, 'utf8');
    expect(source).toMatch(/\.postMessage\(envelope, frameOrigin\)/);
    const wildcardPost = /postMessage\([^)]*['"]\*['"]/;
    expect(source).not.toMatch(wildcardPost);
    // Non-vacuity: the detector reports a planted wildcard post.
    expect("target.postMessage(envelope, '*')").toMatch(wildcardPost);
  });
});

describe('pre-load hold and flush on the iframe load event', () => {
  it('holds the LATEST message per type and flushes them in one pass on load', () => {
    const frame = makeFrame();
    install(frame.iframe, FRAME_ORIGIN);

    // Before load: nothing posts; each call reports queued (true).
    expect(relay().applyTheme('{"first":true}')).toBe(true);
    expect(relay().applyTheme('{"second":true}')).toBe(true);
    expect(relay().reportAgent('"nonce-1"', 120)).toBe(true);
    expect(relay().reportAgent('"nonce-2"', 120)).toBe(true);
    expect(relay().runOrder('"nonce-3"', '"[]"', 24)).toBe(true);
    expect(frame.postMessage).not.toHaveBeenCalled();

    frame.load();

    // Exactly ONE per type — the latest theme and report survive, never the first.
    expect(frame.postMessage).toHaveBeenCalledTimes(3);
    expect(frame.postMessage.mock.calls.map((call) => call[0])).toEqual([
      { type: 'fredo-relay:theme', payload: '{"second":true}' },
      { type: 'fredo-relay:report-agent', nonce: '"nonce-2"', maxNodes: 120 },
      { type: 'fredo-relay:run-order', nonce: '"nonce-3"', stepsJson: '"[]"', maxNodes: 24 },
    ]);
    for (const call of frame.postMessage.mock.calls) {
      expect(call[1]).toBe(FRAME_ORIGIN);
    }

    // After load a post goes straight out.
    expect(relay().applyTheme('{"third":true}')).toBe(true);
    expect(frame.postMessage).toHaveBeenCalledTimes(4);
    expect(frame.postMessage.mock.calls[3][0]).toEqual({
      type: 'fredo-relay:theme',
      payload: '{"third":true}',
    });
  });

  it('a second load does not replay the flushed queue', () => {
    const frame = makeFrame();
    install(frame.iframe, FRAME_ORIGIN);
    expect(relay().applyTheme('{"once":true}')).toBe(true);

    frame.load();
    expect(frame.postMessage).toHaveBeenCalledTimes(1);

    frame.load();
    expect(frame.postMessage).toHaveBeenCalledTimes(1);
  });
});

describe('missing contentWindow — false without throwing', () => {
  it('an iframe with no contentWindow returns false for every method, never throws', () => {
    const iframe = makeWindowlessFrame();
    install(iframe, FRAME_ORIGIN);

    // The global is installed so an eval is a harmless false, not a TypeError.
    expect(hostGlobal()).toBeTruthy();
    expect(() => relay().applyTheme('{"tokens":[]}')).not.toThrow();
    expect(relay().applyTheme('{"tokens":[]}')).toBe(false);
    expect(relay().reportAgent('"nonce"', 120)).toBe(false);
    expect(relay().runOrder('"nonce"', '"[]"', 24)).toBe(false);
  });

  it('a null iframe (the unknown-id fallback) installs the global and returns false', () => {
    install(null, FRAME_ORIGIN);

    expect(hostGlobal()).toBeTruthy();
    expect(relay().applyTheme('{"tokens":[]}')).toBe(false);
    expect(relay().reportAgent('"nonce"', 120)).toBe(false);
    expect(relay().runOrder('"nonce"', '"[]"', 24)).toBe(false);
  });

  it('a throwing postMessage returns false and never propagates', () => {
    const postMessage = vi.fn(() => {
      throw new Error('DataCloneError');
    });
    const frame = makeFrame(postMessage);
    install(frame.iframe, FRAME_ORIGIN);
    frame.load();

    let threw = false;
    let outcome: boolean | undefined;
    try {
      outcome = relay().applyTheme('{"tokens":[]}');
    } catch {
      threw = true;
    }
    expect(threw).toBe(false);
    expect(outcome).toBe(false);
    expect(postMessage).toHaveBeenCalledTimes(1);
  });
});

describe('React StrictMode double-invoked effect (the host route lifecycle)', () => {
  it('install → cleanup → install leaves the relay installed; unmount removes it', () => {
    const frame = makeFrame();
    const RelayProbe: React.FC = () => {
      React.useEffect(() => installInstalledAppHostRelay(frame.iframe, FRAME_ORIGIN), []);
      return null;
    };

    const view = render(
      React.createElement(React.StrictMode, null, React.createElement(RelayProbe)),
    );

    // The StrictMode double invoke (effect → cleanup → effect) ends INSTALLED,
    // and the relay is live for the frame.
    expect(hostGlobal()).toBeTruthy();
    expect(typeof relay().applyTheme).toBe('function');
    frame.load();
    expect(relay().applyTheme('{"tokens":[]}')).toBe(true);
    expect(frame.postMessage).toHaveBeenCalledTimes(1);

    view.unmount();
    expect(hostGlobal()).toBeUndefined();
  });
});

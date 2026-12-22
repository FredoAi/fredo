/**
 * Spec #3502 ST-2 — the installed third-party app HOST route (`InstalledAppHost`).
 *
 * Pins the route contract the Rust `open_installed_app_window` host loads at
 * `index.html?view=installed-app&id=<id>`:
 *
 *   - the `?id=` reader (`readInstalledAppHostId`): trimmed, `[a-z0-9][a-z0-9-]*`
 *     charset, `null` for absent/blank/uppercase/underscore/leading-dash/dot/
 *     space-bearing ids;
 *   - the origin + document-URL helpers (`installedAppOrigin`,
 *     `installedAppDocumentUrl`) and their CROSS-SOURCE pin against the Rust
 *     `INSTALLED_APP_ORIGIN` / `INSTALLED_APP_HOST_VIEW` in
 *     `apps/tauri/src-tauri/src/applications/installed_apps/window.rs`;
 *   - a valid id renders ONE root (`installed-app-host`, `data-app-id`) + ONE
 *     full-viewport `<iframe data-testid="installed-app-frame">` at the document
 *     URL, titled with the app's display name (raw id while the installed-apps
 *     list is unresolved or the app is not listed), with NO `sandbox` attribute;
 *   - Spec #3502 ST-2-FIX-2 (F-1) + Spec #3564 ST-8: mounting the host route
 *     hydrates the installed-apps registry ONCE (the list is a per-webview
 *     mirror, so a cold host window's store is empty and the frame title would
 *     stay the raw id) AND registers the installed-order population through the
 *     ONE population hook (`useInstalledOrderPopulation()` — one refresh then one
 *     population read, no polling/timer and no module-load read); the title
 *     resolves the displayName once the list is populated; the raw-id fallback
 *     stays while the list is unresolved or the app is unlisted;
 *   - an invalid/absent id renders the static `installed-app-host-unknown` card
 *     INSTEAD of the frame — no iframe, no button, no focusable control — with
 *     the two exact copy sentences;
 *   - the route renders NO companion element (main.tsx already mounts one);
 *   - the route authors no CSS transition/animation (A11Y-REDUCED-MOTION unit
 *     pin).
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import type { InstalledAppEntry } from '@/shared/installed-apps/types';

const storeMock = vi.hoisted(() => ({
  entries: [] as readonly InstalledAppEntry[],
  refresh: vi.fn(async () => {}),
}));

vi.mock('@/shared/installed-apps/useInstalledApps', () => ({
  useInstalledApps: () => storeMock.entries,
}));

vi.mock('@/shared/installed-apps/store', () => ({
  refreshInstalledApps: () => storeMock.refresh(),
  // Spec #3564 ST-8 — `useInstalledOrderPopulation` subscribes to the store
  // (the second trigger, beside the mount hydration). The real hook runs here,
  // so the mock carries the subscription it imports; a no-op unsubscribe is
  // enough for the mount-refresh pins.
  subscribeInstalledApps: () => () => {},
}));

import {
  INSTALLED_APP_FRAME_TESTID,
  INSTALLED_APP_HOST_ROOT_TESTID,
  INSTALLED_APP_HOST_UNKNOWN_BODY,
  INSTALLED_APP_HOST_UNKNOWN_HEADING,
  INSTALLED_APP_HOST_UNKNOWN_TESTID,
  INSTALLED_APP_HOST_VIEW,
  InstalledAppHost,
  installedAppDocumentUrl,
  installedAppOrigin,
  readInstalledAppHostId,
} from '../InstalledAppHost';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_SOURCE = path.resolve(HERE, '..', 'InstalledAppHost.tsx');
const WINDOW_RS = path.resolve(
  HERE,
  '..',
  '..',
  '..',
  '..',
  '..',
  'tauri',
  'src-tauri',
  'src',
  'applications',
  'installed_apps',
  'window.rs',
);

function setSearch(search: string): void {
  window.history.replaceState({}, '', `/${search}`);
}

function entry(id: string, displayName: string): InstalledAppEntry {
  return {
    id,
    displayName,
    version: '1.0.0',
    enginesFredo: '>=0.1.0',
    installedAt: '2026-12-20T00:00:00Z',
    windowLabel: `installed-${id}`,
    state: 'working',
    mode: 'released',
    capabilities: { appId: id, declared: [], highRisk: [], consented: [] },
  } as InstalledAppEntry;
}

beforeEach(() => {
  storeMock.entries = [];
  storeMock.refresh = vi.fn(async () => {});
  setSearch('');
});

afterEach(() => {
  cleanup();
  setSearch('');
});

describe('readInstalledAppHostId — the ?id= reader', () => {
  it('accepts a valid id (trimmed) and returns null for every malformed form', () => {
    expect(readInstalledAppHostId('?view=installed-app&id=qa3147-valid')).toBe('qa3147-valid');
    expect(readInstalledAppHostId('?view=installed-app&id=%20qa3147-valid%20')).toBe(
      'qa3147-valid',
    );
    expect(readInstalledAppHostId('?view=installed-app&id=0')).toBe('0');

    for (const malformed of [
      '?view=installed-app', // absent
      '?view=installed-app&id=', // blank
      '?view=installed-app&id=%20%20', // whitespace only
      '?view=installed-app&id=QA3147', // uppercase
      '?view=installed-app&id=qa_3147', // underscore
      '?view=installed-app&id=-qa', // leading dash
      '?view=installed-app&id=qa.3147', // dot segment
      '?view=installed-app&id=..%2Fqa', // traversal segment
      '?view=installed-app&id=qa%203147', // space-bearing
    ]) {
      expect(readInstalledAppHostId(malformed), malformed).toBeNull();
    }
  });
});

describe('installedAppOrigin / installedAppDocumentUrl — the fredoapp origin mirror', () => {
  it('selects the platform spelling from the host protocol', () => {
    expect(installedAppOrigin('http:')).toBe('http://fredoapp.localhost');
    expect(installedAppOrigin('https:')).toBe('fredoapp://localhost');
    expect(installedAppOrigin('tauri:')).toBe('fredoapp://localhost');
  });

  it('builds `<origin>/<id>/`', () => {
    expect(installedAppDocumentUrl('qa3147-valid', 'http:')).toBe(
      'http://fredoapp.localhost/qa3147-valid/',
    );
    expect(installedAppDocumentUrl('qa3147-valid', 'tauri:')).toBe(
      'fredoapp://localhost/qa3147-valid/',
    );
  });
});

describe('InstalledAppHost — valid id renders the host root and the full-viewport frame', () => {
  it('renders ONE root (data-app-id) and ONE iframe at the document URL titled with displayName', () => {
    storeMock.entries = [entry('qa3147-valid', 'QA3147 Valid')];
    setSearch('?view=installed-app&id=qa3147-valid');

    const { container } = renderWithChakra(<InstalledAppHost />);

    const root = screen.getByTestId(INSTALLED_APP_HOST_ROOT_TESTID);
    expect(root.getAttribute('data-app-id')).toBe('qa3147-valid');
    expect(root.style.position).toBe('fixed');
    // jsdom keeps a unitless zero as written ('0') rather than normalising to '0px'.
    expect(['0', '0px']).toContain(root.style.inset);
    expect(root.style.overflow).toBe('hidden');

    const frames = container.querySelectorAll(`[data-testid="${INSTALLED_APP_FRAME_TESTID}"]`);
    expect(frames).toHaveLength(1);
    const frame = frames[0] as HTMLIFrameElement;
    expect(frame.tagName).toBe('IFRAME');
    expect(frame.getAttribute('src')).toBe(installedAppDocumentUrl('qa3147-valid'));
    expect(frame.getAttribute('src')).toBe(
      `${installedAppOrigin(window.location.protocol)}/qa3147-valid/`,
    );
    expect(frame.getAttribute('title')).toBe('QA3147 Valid');
    // No sandbox attribute: the enforced boundary is the named capability set +
    // the host CSP `frame-src`, not a sandbox.
    expect(frame.hasAttribute('sandbox')).toBe(false);
    expect(frame.style.position).toBe('fixed');
    expect(['0', '0px']).toContain(frame.style.inset);
    expect(frame.style.width).toBe('100vw');
    expect(frame.style.height).toBe('100vh');
    expect(['0', '0px']).toContain(frame.style.border);
    expect(frame.style.display).toBe('block');

    expect(screen.queryByTestId(INSTALLED_APP_HOST_UNKNOWN_TESTID)).toBeNull();
  });

  it('falls back to the raw id as the frame title while the list is unresolved', () => {
    storeMock.entries = [];
    setSearch('?view=installed-app&id=qa3147-valid');

    renderWithChakra(<InstalledAppHost />);

    expect(screen.getByTestId(INSTALLED_APP_FRAME_TESTID).getAttribute('title')).toBe(
      'qa3147-valid',
    );
  });

  it('falls back to the raw id as the frame title when the app is not listed', () => {
    storeMock.entries = [entry('some-other-app', 'Some Other App')];
    setSearch('?view=installed-app&id=qa3147-valid');

    renderWithChakra(<InstalledAppHost />);

    expect(screen.getByTestId(INSTALLED_APP_FRAME_TESTID).getAttribute('title')).toBe(
      'qa3147-valid',
    );
  });

  it('an EMPTY installed-apps list still renders the frame for a valid id (not the unknown fallback)', () => {
    storeMock.entries = [];
    setSearch('?view=installed-app&id=qa3147-valid');

    renderWithChakra(<InstalledAppHost />);

    expect(screen.getByTestId(INSTALLED_APP_HOST_ROOT_TESTID)).toBeTruthy();
    expect(screen.getByTestId(INSTALLED_APP_FRAME_TESTID)).toBeTruthy();
    expect(screen.queryByTestId(INSTALLED_APP_HOST_UNKNOWN_TESTID)).toBeNull();
  });
});

describe('InstalledAppHost — mount refresh (Spec #3502 ST-2-FIX-2 / F-1)', () => {
  it('calls refreshInstalledApps exactly once on mount — one refresh, no polling/timer', () => {
    storeMock.entries = [];
    setSearch('?view=installed-app&id=qa3147-valid');

    const view = renderWithChakra(<InstalledAppHost />);

    expect(storeMock.refresh).toHaveBeenCalledTimes(1);
    // A re-render is not a mount: the `[]` effect does not re-fire.
    view.rerender(<InstalledAppHost />);
    expect(storeMock.refresh).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('the frame title resolves the displayName once the list is populated after the mount refresh', () => {
    // Cold host window: the per-webview store is empty at mount → raw-id title.
    storeMock.entries = [];
    setSearch('?view=installed-app&id=qa3147-valid');
    const view = renderWithChakra(<InstalledAppHost />);
    expect(screen.getByTestId(INSTALLED_APP_FRAME_TESTID).getAttribute('title')).toBe(
      'qa3147-valid',
    );
    expect(storeMock.refresh).toHaveBeenCalledTimes(1);

    // The mount refresh settles and the store notifies → the title is the displayName.
    storeMock.entries = [entry('qa3147-valid', 'QA3147 Valid')];
    view.rerender(<InstalledAppHost />);
    expect(screen.getByTestId(INSTALLED_APP_FRAME_TESTID).getAttribute('title')).toBe(
      'QA3147 Valid',
    );
    // The re-render is the store notification, NOT a second refresh.
    expect(storeMock.refresh).toHaveBeenCalledTimes(1);
  });

  it('the unknown-id fallback still renders INSTEAD of the frame with the refresh effect mounted', () => {
    setSearch('?view=installed-app&id=BAD%20ID');
    renderWithChakra(<InstalledAppHost />);
    expect(screen.getByTestId(INSTALLED_APP_HOST_UNKNOWN_TESTID)).toBeTruthy();
    expect(screen.queryByTestId(INSTALLED_APP_FRAME_TESTID)).toBeNull();
    expect(storeMock.refresh).toHaveBeenCalledTimes(1);
  });

  it('source pin: one useInstalledOrderPopulation() call in the component body, no timer/polling, no refreshInstalledApps call in the route', () => {
    const source = readFileSync(HOST_SOURCE, 'utf8');
    // Exactly ONE population hook CALL STATEMENT — the ONE population wire (no
    // direct declaration read and no second read path in the route). The
    // statement form excludes prose mentions in comments.
    const callStatements = source.match(/^\s*useInstalledOrderPopulation\(\);$/gm) ?? [];
    expect(callStatements).toHaveLength(1);
    // The call is a TOP-LEVEL statement of the component body (two-space
    // indent), never nested inside an effect — the hook owns its own mount
    // effect, and a hook called conditionally would break the rules of hooks.
    const bodyCall = /^ {2}useInstalledOrderPopulation\(\);$/m.exec(source);
    expect(bodyCall, 'useInstalledOrderPopulation() is a component-body statement').not.toBeNull();
    // The route no longer refreshes the store itself: the hook's mount hydrates
    // the store then reads the settled population (one refresh per mount).
    expect(source).not.toMatch(/\brefreshInstalledApps\b/);
    // No polling/timer drives the population read.
    expect(source).not.toMatch(/\bsetInterval\b/);
    expect(source).not.toMatch(/\bsetTimeout\b/);
    // Non-vacuity: the detector matches a planted timer, a planted route-level
    // refresh call, an in-effect call as a statement but NOT as a body call, a
    // prose mention as neither, and a body call as both.
    expect('setInterval(() => {}, 1000)').toMatch(/\bsetInterval\b/);
    expect('const x = () => { refreshInstalledApps(); };').toMatch(/\brefreshInstalledApps\b/);
    expect('  useEffect(() => {\n    useInstalledOrderPopulation();\n  }, []);').toMatch(
      /^\s*useInstalledOrderPopulation\(\);$/m,
    );
    expect('  useEffect(() => {\n    useInstalledOrderPopulation();\n  }, []);').not.toMatch(
      /^ {2}useInstalledOrderPopulation\(\);$/m,
    );
    expect(' * calls useInstalledOrderPopulation();').not.toMatch(
      /^\s*useInstalledOrderPopulation\(\);$/m,
    );
    expect('  useInstalledOrderPopulation();').toMatch(/^ {2}useInstalledOrderPopulation\(\);$/m);
  });
});

describe('InstalledAppHost — invalid/absent id renders the unknown-id fallback INSTEAD of the frame', () => {
  for (const [label, search] of [
    ['absent', '?view=installed-app'],
    ['blank', '?view=installed-app&id='],
    ['uppercase', '?view=installed-app&id=QA3147'],
    ['underscore', '?view=installed-app&id=qa_3147'],
    ['leading dash', '?view=installed-app&id=-qa'],
    ['dot segment', '?view=installed-app&id=qa.3147'],
    ['space-bearing', '?view=installed-app&id=qa%203147'],
  ] as const) {
    it(`${label}: renders installed-app-host-unknown with no iframe, no button, exact copy`, () => {
      setSearch(search);

      const { container } = renderWithChakra(<InstalledAppHost />);

      const card = screen.getByTestId(INSTALLED_APP_HOST_UNKNOWN_TESTID);
      expect(screen.queryByTestId(INSTALLED_APP_HOST_ROOT_TESTID)).toBeNull();
      expect(container.querySelectorAll('iframe')).toHaveLength(0);
      expect(screen.queryByTestId(INSTALLED_APP_FRAME_TESTID)).toBeNull();
      // Zero focusable controls in the card — no close button (the window refuses
      // installed_app_close), no input/select/link.
      expect(
        card.querySelectorAll('button, input, select, textarea, a[href], [tabindex]'),
      ).toHaveLength(0);

      // The two exact bound sentences.
      expect(card.textContent).toContain(INSTALLED_APP_HOST_UNKNOWN_HEADING);
      expect(card.textContent).toContain(INSTALLED_APP_HOST_UNKNOWN_BODY);
      expect(INSTALLED_APP_HOST_UNKNOWN_HEADING).toBe("This app window can't be opened");
      expect(INSTALLED_APP_HOST_UNKNOWN_BODY).toBe(
        'This window has no valid installed-app id, so there is no app to show here. Close this window and open the app again from Fredo.',
      );
    });
  }
});

describe('InstalledAppHost — no companion element, no authored motion', () => {
  it('renders no companion element (no second FredoCompanion mount)', () => {
    storeMock.entries = [entry('qa3147-valid', 'QA3147 Valid')];
    setSearch('?view=installed-app&id=qa3147-valid');

    const { container } = renderWithChakra(<InstalledAppHost />);

    expect(container.querySelectorAll('.fredo-companion-avatar')).toHaveLength(0);
    expect(container.querySelector('[data-testid="fredo-companion-surface"]')).toBeNull();
  });

  it('InstalledAppHost.tsx imports no companion and authors no CSS transition/animation', () => {
    const source = readFileSync(HOST_SOURCE, 'utf8');
    // The route does not mount the companion (main.tsx already mounts it).
    expect(source).not.toContain('FredoCompanion');
    expect(source).not.toMatch(/\.fredo-companion/);
    // Non-vacuity: the detector matches a planted companion mount/import.
    expect("import { FredoCompanion } from './companion';").toContain('FredoCompanion');
    // A11Y-REDUCED-MOTION — the host route authors no transition or animation.
    expect(source).not.toMatch(/\btransition\b/i);
    expect(source).not.toMatch(/\banimation\b/i);
    expect(source).not.toContain('@keyframes');
    expect(source).not.toContain('framer-motion');
    // Non-vacuity: the detector matches a planted motion declaration.
    expect('style={{ transition: "opacity 200ms" }}').toMatch(/\btransition\b/i);
    expect('@keyframes spin {}').toContain('@keyframes');
  });

  it('the rendered frame and fallback carry no inline transition or animation', () => {
    storeMock.entries = [entry('qa3147-valid', 'QA3147 Valid')];
    setSearch('?view=installed-app&id=qa3147-valid');
    const valid = renderWithChakra(<InstalledAppHost />);
    const frame = valid.container.querySelector<HTMLElement>(
      `[data-testid="${INSTALLED_APP_FRAME_TESTID}"]`,
    ) as HTMLElement;
    expect(frame.style.transition).toBe('');
    expect(frame.style.animation).toBe('');
    for (const styled of Array.from(valid.container.querySelectorAll<HTMLElement>('[style]'))) {
      const style = styled.getAttribute('style') ?? '';
      expect(style).not.toMatch(/transition|animation/i);
    }
    valid.unmount();

    setSearch('?view=installed-app&id=BAD%20ID');
    const fallback = renderWithChakra(<InstalledAppHost />);
    const card = fallback.container.querySelector<HTMLElement>(
      `[data-testid="${INSTALLED_APP_HOST_UNKNOWN_TESTID}"]`,
    ) as HTMLElement;
    expect(card.style.transition).toBe('');
    expect(card.style.animation).toBe('');
    for (const styled of Array.from(fallback.container.querySelectorAll<HTMLElement>('[style]'))) {
      const style = styled.getAttribute('style') ?? '';
      expect(style).not.toMatch(/transition|animation/i);
    }
  });
});

describe('the cross-source pin — TS mirrors Rust in window.rs', () => {
  const hostSource = readFileSync(HOST_SOURCE, 'utf8');
  const rustSource = readFileSync(WINDOW_RS, 'utf8');

  it('INSTALLED_APP_HOST_VIEW is "installed-app" in both sources', () => {
    const tsConst = /export const INSTALLED_APP_HOST_VIEW = '([^']+)';/.exec(hostSource);
    const rustConst = /pub const INSTALLED_APP_HOST_VIEW: &str = "([^"]+)";/.exec(rustSource);
    expect(tsConst, 'TS INSTALLED_APP_HOST_VIEW declaration').not.toBeNull();
    expect(rustConst, 'Rust INSTALLED_APP_HOST_VIEW declaration').not.toBeNull();
    expect(tsConst?.[1]).toBe('installed-app');
    expect(rustConst?.[1]).toBe('installed-app');
    expect(INSTALLED_APP_HOST_VIEW).toBe(tsConst?.[1]);
    expect(INSTALLED_APP_HOST_VIEW).toBe(rustConst?.[1]);
  });

  it('installedAppOrigin equals Rust INSTALLED_APP_ORIGIN per platform', () => {
    const windowsOrigin = /#\[cfg\(any\(windows, target_os = "android"\)\)\]\s*pub const INSTALLED_APP_ORIGIN: &str = "([^"]+)";/.exec(
      rustSource,
    );
    const otherOrigin = /#\[cfg\(not\(any\(windows, target_os = "android"\)\)\)\]\s*pub const INSTALLED_APP_ORIGIN: &str = "([^"]+)";/.exec(
      rustSource,
    );
    expect(windowsOrigin?.[1], 'Rust Windows/Android INSTALLED_APP_ORIGIN').toBeTruthy();
    expect(otherOrigin?.[1], 'Rust non-Windows INSTALLED_APP_ORIGIN').toBeTruthy();

    expect(installedAppOrigin('http:')).toBe(windowsOrigin?.[1]);
    expect(installedAppOrigin('tauri:')).toBe(otherOrigin?.[1]);
    expect(installedAppOrigin('https:')).toBe(otherOrigin?.[1]);

    // The document URL is `${INSTALLED_APP_ORIGIN}/<id>/` on both platforms.
    expect(installedAppDocumentUrl('qa3147-valid', 'http:')).toBe(
      `${windowsOrigin?.[1]}/qa3147-valid/`,
    );
    expect(installedAppDocumentUrl('qa3147-valid', 'tauri:')).toBe(
      `${otherOrigin?.[1]}/qa3147-valid/`,
    );
    // The TS source carries the same two origin literals (no drift in the helper).
    expect(hostSource).toContain(`'${windowsOrigin?.[1]}'`);
    expect(hostSource).toContain(`'${otherOrigin?.[1]}'`);
  });
});

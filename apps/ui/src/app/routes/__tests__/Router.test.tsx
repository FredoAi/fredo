/**
 * Router standalone-window route tests (Spec #2955 ST-5).
 *
 * Pins the route-branch selection the native windows load:
 *   - `?view=app&id=<appId>` → the generic `StandaloneAppWindow` (the route the
 *     Rust `open_app_window` host builds at `index.html?view=app&id=<appId>`);
 *   - `?view=terminal` and `?view=doom` are UNCHANGED (regression invariant);
 *   - the default (no `view`) still routes to `Home`.
 *
 * Every route component is mocked so the suite proves branch selection only.
 */

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@/applications/home', () => ({ Home: () => <div data-testid="route-home" /> }));
vi.mock('@/applications/terminal', () => ({
  TerminalWindow: () => <div data-testid="route-terminal" />,
}));
vi.mock('@/applications/doom', () => ({ DoomWindow: () => <div data-testid="route-doom" /> }));
vi.mock('@/applications/app-window', () => ({
  StandaloneAppWindow: () => <div data-testid="route-app-window" />,
}));
vi.mock('@/applications/app-window/InstalledAppHost', () => ({
  InstalledAppHost: () => <div data-testid="route-installed-app-host" />,
}));
vi.mock('@/applications/companion-overlay', () => ({
  CompanionOverlayHost: () => <div data-testid="route-companion-overlay" />,
}));

import { Router } from '../Router';

function setSearch(search: string): void {
  window.history.replaceState({}, '', `/${search}`);
}

afterEach(() => {
  cleanup();
  setSearch('');
});

describe('Router — standalone window routes (Spec #2955 ST-5)', () => {
  it('routes `?view=app` to the generic StandaloneAppWindow', () => {
    setSearch('?view=app&id=mission-monitor');

    render(<Router />);

    expect(screen.getByTestId('route-app-window')).toBeTruthy();
    expect(screen.queryByTestId('route-terminal')).toBeNull();
    expect(screen.queryByTestId('route-doom')).toBeNull();
  });

  it('still routes `?view=terminal` to the Terminal window (regression invariant)', () => {
    setSearch('?view=terminal');

    render(<Router />);

    expect(screen.getByTestId('route-terminal')).toBeTruthy();
    expect(screen.queryByTestId('route-app-window')).toBeNull();
  });

  it('still routes `?view=doom` to the Doom window (regression invariant)', () => {
    setSearch('?view=doom');

    render(<Router />);

    expect(screen.getByTestId('route-doom')).toBeTruthy();
    expect(screen.queryByTestId('route-app-window')).toBeNull();
  });

  it('routes the default (no `view`) to Home', () => {
    setSearch('');

    render(<Router />);

    expect(screen.getByTestId('route-home')).toBeTruthy();
  });

  // ── Spec #3502 ST-2 — the installed third-party app host route ─────────────
  it('routes `?view=installed-app` to the InstalledAppHost route (not Home or a built-in window)', () => {
    setSearch('?view=installed-app&id=qa3147-valid');

    render(<Router />);

    expect(screen.getByTestId('route-installed-app-host')).toBeTruthy();
    // The host route replaces the launcher and is not one of the other branches.
    expect(screen.queryByTestId('route-home')).toBeNull();
    expect(screen.queryByTestId('route-app-window')).toBeNull();
    expect(screen.queryByTestId('route-companion-overlay')).toBeNull();
    expect(screen.queryByTestId('route-terminal')).toBeNull();
    expect(screen.queryByTestId('route-doom')).toBeNull();
  });

  it('keeps the built-in `?view=app` route on StandaloneAppWindow (regression invariant)', () => {
    setSearch('?view=app&id=wireframe');

    render(<Router />);

    expect(screen.getByTestId('route-app-window')).toBeTruthy();
    expect(screen.queryByTestId('route-installed-app-host')).toBeNull();
  });

  // ── Spec #3383 ST-4 — the companion overlay route ──────────────────────────
  it('routes `?view=overlay` to the companion overlay host — NOT the launcher', () => {
    setSearch('?view=overlay');

    render(<Router />);

    expect(screen.getByTestId('route-companion-overlay')).toBeTruthy();
    // The overlay is a transparent host, never the launcher.
    expect(screen.queryByTestId('route-home')).toBeNull();
    // ...and it is not one of the three shipped window branches.
    expect(screen.queryByTestId('route-terminal')).toBeNull();
    expect(screen.queryByTestId('route-doom')).toBeNull();
    expect(screen.queryByTestId('route-app-window')).toBeNull();
  });
});

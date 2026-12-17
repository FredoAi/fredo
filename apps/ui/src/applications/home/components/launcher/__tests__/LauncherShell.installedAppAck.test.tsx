/**
 * Spec #3463 FIX-1 — the launcher's surface keydown/blur handlers must not
 * consume events that belong to an open portaled aria-modal dialog (the shared
 * `ThirdPartyWarningDialog`, `role="alertdialog" aria-modal="true"`).
 *
 * These tests compose the REAL `LauncherShell` (not the isolated shelf), because
 * the defect is the shell-level `onKeyDown` / `onBlur` handlers that the
 * dialog's synthetic events bubble into through the React component tree:
 *
 *   1. Escape on the open warning dialog (focus on decline) closes the dialog via
 *      its own decline path and renders the visible
 *      `launcher-installed-app-open-declined` alert — the launcher stays engaged
 *      and the query is unchanged; no companion dispatch / second open / binding /
 *      teleport occurs.
 *   2. Enter on the focused decline control activates the button (decline) — same
 *      declined strip and still-engaged shelf; the query is NOT committed/
 *      dispatched to the companion; no binding/teleport.
 *   3. Non-vacuity controls: with the dialog closed, Escape on the launcher
 *      searchbox still collapses engaged, and Enter with a typed query still
 *      takes the shipped send branch.
 *   4. Blur control (empty query): a focus hop from the launcher into the
 *      portaled decline control (`relatedTarget` = decline) leaves the shelf and
 *      dialog mounted — the surface does not collapse out from under the dialog.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import type { InstalledAppEntry, InstalledAppOpenOutcome } from '@/shared/installed-apps/types';
import { THIRD_PARTY_OPEN_DECLINED_SENTENCE } from '@/shared/installed-apps/ThirdPartyWarningDialog';
import { LauncherShell } from '../LauncherShell';

vi.mock('@/shared/contexts/StreamContext', () => ({
  useConnectionStatus: () => ({ isConnected: true }),
  useStreamHealth: () => ({ health: 'healthy', isConnected: true }),
}));

const companionMock = vi.hoisted(() => ({
  current: {
    state: { isVisible: false, isAway: false, isAutoHidden: false, isInUse: false },
    visibleLoaded: true,
    voiceEnabled: true,
    replyInFlight: false,
    queuedSendCount: 0,
  },
}));
vi.mock('@/shared/contexts/CompanionContext', () => ({ useCompanion: () => companionMock.current }));

const companionSpies = vi.hoisted(() => ({
  ask: vi.fn(() => ({ outcome: 'dispatched' as const })),
  askAudio: vi.fn(() => ({ outcome: 'dispatched' as const })),
}));
vi.mock('@/shared/components/companion', () => ({
  CompanionEntity: () => null,
  askActiveCompanion: (...args: unknown[]) => companionSpies.ask(...args),
  askActiveCompanionWithAudio: (...args: unknown[]) => companionSpies.askAudio(...args),
}));

const teleportMock = vi.hoisted(() => ({ record: vi.fn(), emit: vi.fn() }));
vi.mock('@/shared/components/companion/CompanionEntity', () => ({
  IS_TAURI: true,
  recordTeleportBinding: (...args: unknown[]) => teleportMock.record(...args),
}));
vi.mock('@tauri-apps/api/event', () => ({
  emit: (...args: unknown[]) => teleportMock.emit(...args),
  listen: vi.fn(async () => () => {}),
}));

vi.mock('@/shared/window-system/useWindows', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/window-system/useWindows')>();
  return { ...actual, useWindows: () => [] };
});

const installedMock = vi.hoisted(() => ({ entries: [] as InstalledAppEntry[] }));
const clientMock = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@/shared/installed-apps/useInstalledApps', () => ({
  useInstalledApps: () => installedMock.entries,
}));
vi.mock('@/shared/installed-apps/store', () => ({
  refreshInstalledApps: vi.fn(async () => {}),
}));
vi.mock('@/shared/installed-apps/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/installed-apps/client')>();
  return { ...actual, openInstalledApp: (...args: unknown[]) => clientMock.open(...args) };
});

function entry(over: Partial<InstalledAppEntry> = {}): InstalledAppEntry {
  return {
    id: 'dev.example.tools',
    displayName: 'Example Tools',
    version: '1.2.0',
    enginesFredo: '^0.1.0',
    installedAt: '2026-01-01T00:00:00Z',
    windowLabel: 'installed-dev.example.tools',
    state: 'working',
    capabilities: { appId: 'dev.example.tools', declared: [], highRisk: [], consented: [] },
    mode: 'released',
    ...over,
  };
}

const searchbox = () => screen.getByRole('searchbox') as HTMLElement;

const renderShell = () =>
  renderWithChakra(<LauncherShell showableFeatures={[]} onOpenFeature={vi.fn()} />);

/** Engage the launcher the way the shipped bar does (real focus on searchbox). */
const engage = (value?: string) => {
  const input = searchbox();
  act(() => {
    input.focus();
    fireEvent.focus(input);
    if (value !== undefined) fireEvent.change(input, { target: { value } });
  });
};

/** Engage, click the installed-app tile, and wait for the warning dialog + decline focus. */
async function openWarningDialog(query = 'Example') {
  renderShell();
  engage(query);
  await screen.findByTestId('launcher-installed-apps-section');
  fireEvent.click(screen.getByTestId('launcher-installed-app'));
  await screen.findByTestId('third-party-warning-dialog');
  await waitFor(() =>
    expect(screen.getByTestId('third-party-warning-decline')).toHaveFocus(),
  );
}

beforeEach(() => {
  installedMock.entries = [entry()];
  clientMock.open = vi.fn(
    async () => 'acknowledgement_required' as InstalledAppOpenOutcome,
  );
  companionSpies.ask = vi.fn(() => ({ outcome: 'dispatched' as const }));
  companionSpies.askAudio = vi.fn(() => ({ outcome: 'dispatched' as const }));
  teleportMock.record = vi.fn(async () => null);
  teleportMock.emit = vi.fn(async () => {});
  companionMock.current = {
    // Companion ACTIVE so the pre-fix Enter path would visibly dispatch the query.
    state: { isVisible: true, isAway: false, isAutoHidden: false, isInUse: false },
    visibleLoaded: true,
    voiceEnabled: true,
    replyInFlight: false,
    queuedSendCount: 0,
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('#3463 FIX-1 — Escape on the open warning dialog declines without collapsing the launcher', () => {
  it('closes the dialog, shows the declined alert, keeps the shelf/query, and dispatches/binds/teleports nothing', async () => {
    const user = userEvent.setup();
    await openWarningDialog('Example');

    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull(),
    );
    const strip = await screen.findByTestId('launcher-installed-app-open-declined');
    expect(strip).toHaveAttribute('role', 'alert');
    expect(strip).toHaveTextContent(THIRD_PARTY_OPEN_DECLINED_SENTENCE);

    // Launcher stays engaged: shelf + tile mounted, query unchanged.
    expect(screen.getByTestId('launcher-installed-apps-section')).toBeInTheDocument();
    expect(screen.getByTestId('launcher-installed-app')).toBeInTheDocument();
    expect(searchbox()).toHaveValue('Example');

    // No companion dispatch, no second open, no binding, no teleport.
    expect(companionSpies.ask).not.toHaveBeenCalled();
    expect(companionSpies.askAudio).not.toHaveBeenCalled();
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(clientMock.open).toHaveBeenCalledWith('dev.example.tools');
    expect(clientMock.open.mock.calls[0]).toHaveLength(1);
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
  });
});

describe('#3463 FIX-1 — Enter on the focused decline activates decline, never commits the query', () => {
  it('shows the declined alert, keeps the shelf/query, and dispatches/binds/teleports nothing', async () => {
    const user = userEvent.setup();
    await openWarningDialog('Example');

    await user.keyboard('{Enter}');

    await waitFor(() =>
      expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull(),
    );
    const strip = await screen.findByTestId('launcher-installed-app-open-declined');
    expect(strip).toHaveAttribute('role', 'alert');
    expect(strip).toHaveTextContent(THIRD_PARTY_OPEN_DECLINED_SENTENCE);

    expect(screen.getByTestId('launcher-installed-apps-section')).toBeInTheDocument();
    expect(screen.getByTestId('launcher-installed-app')).toBeInTheDocument();
    expect(searchbox()).toHaveValue('Example');

    expect(companionSpies.ask).not.toHaveBeenCalled();
    expect(companionSpies.askAudio).not.toHaveBeenCalled();
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(clientMock.open).toHaveBeenCalledWith('dev.example.tools');
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
  });
});

describe('#3463 FIX-1 — non-vacuity controls: the launcher handler still owns its own sources', () => {
  it('with the dialog closed, Escape on the launcher searchbox still collapses engaged', async () => {
    const user = userEvent.setup();
    renderShell();
    engage('Example');
    expect(screen.getByTestId('launcher-installed-apps-section')).toBeInTheDocument();
    searchbox().focus();

    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(screen.queryByTestId('launcher-installed-apps-section')).toBeNull(),
    );
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(companionSpies.ask).not.toHaveBeenCalled();
  });

  it('with the dialog closed, Enter on a typed query still takes the shipped send branch', async () => {
    const user = userEvent.setup();
    renderShell();
    engage('hello');
    searchbox().focus();

    await user.keyboard('{Enter}');

    await waitFor(() => expect(companionSpies.ask).toHaveBeenCalledTimes(1));
    expect(companionSpies.ask).toHaveBeenCalledWith('hello');
    expect(companionSpies.askAudio).not.toHaveBeenCalled();
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
  });

  it('with an empty query and no modal dialog involved, focus leaving the surface still collapses engaged', async () => {
    renderShell();
    engage();
    const surface = document.querySelector(
      '[role="dialog"][aria-label="Fredo launcher"]',
    ) as HTMLElement | null;
    expect(surface).not.toBeNull();
    expect(screen.getByTestId('launcher-installed-apps-section')).toBeInTheDocument();

    fireEvent.focusOut(surface!, { relatedTarget: document.body });

    await waitFor(() =>
      expect(screen.queryByTestId('launcher-installed-apps-section')).toBeNull(),
    );
  });
});

describe('#3463 FIX-1 — blur control: a focus hop into the portaled dialog never collapses the surface', () => {
  it('with an empty query, firing focusout with relatedTarget = the decline control keeps the shelf and dialog mounted', async () => {
    renderShell();
    engage(); // empty query
    expect(screen.getByTestId('launcher-installed-apps-section')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('launcher-installed-app'));
    await screen.findByTestId('third-party-warning-dialog');
    const decline = screen.getByTestId('third-party-warning-decline');
    const surface = document.querySelector(
      '[role="dialog"][aria-label="Fredo launcher"]',
    ) as HTMLElement | null;
    expect(surface).not.toBeNull();

    // The surface sees a blur whose relatedTarget is the decline button.
    fireEvent.focusOut(surface!, { relatedTarget: decline });
    // Model the Ark top-layer case directly: a focus hop to a control inside an
    // aria-modal dialog that lives OUTSIDE overlayRef (the portal case the guard
    // exists for). Without the guard, the empty-query blur collapse runs.
    const portaledDialog = document.createElement('div');
    portaledDialog.setAttribute('role', 'alertdialog');
    portaledDialog.setAttribute('aria-modal', 'true');
    const portaledControl = document.createElement('button');
    portaledControl.type = 'button';
    portaledDialog.appendChild(portaledControl);
    document.body.appendChild(portaledDialog);
    try {
      fireEvent.focusOut(surface!, { relatedTarget: portaledControl });
    } finally {
      portaledDialog.remove();
    }

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.getByTestId('launcher-installed-apps-section')).toBeInTheDocument();
    expect(screen.getByTestId('third-party-warning-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('launcher-installed-app')).toBeInTheDocument();
    expect(companionSpies.ask).not.toHaveBeenCalled();
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
  });
});

/**
 * Spec #3463 ST-3 — the launcher open + "Send Fredo over this app"
 * acknowledgement flow (UI/UX flow B; QA seam row F-17).
 *
 * Pins the gate on BOTH launcher levers and the ordering invariant:
 *
 *   - a first `openInstalledApp(id)` returning `'acknowledgement_required'`
 *     renders the shared `ThirdPartyWarningDialog` naming the application, with
 *     NO second open, NO `recordTeleportBinding` and NO `companion-teleport`;
 *   - an explicit acknowledge calls `openInstalledApp(id, { acknowledge: true })`
 *     and closes/continues ONLY on `'opened'` — send-over binds and emits exactly
 *     once, and only after that `'opened'` outcome;
 *   - a defensive second `'acknowledgement_required'` keeps the dialog open idle
 *     and performs no binding/teleport;
 *   - decline / Escape closes the dialog, renders the visible
 *     `launcher-installed-app-open-declined` `role="alert"` sentence, and
 *     performs no second open, no binding and no teleport;
 *   - a refused open still renders the existing `launcher-installed-app-error`
 *     block and never opens the dialog or teleports.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import type {
  InstalledAppEntry,
  InstalledAppOpenOutcome,
} from '@/shared/installed-apps/types';
import {
  THIRD_PARTY_OPEN_DECLINED_SENTENCE,
  THIRD_PARTY_WARNING_BODY,
  THIRD_PARTY_WARNING_TITLE,
} from '@/shared/installed-apps/ThirdPartyWarningDialog';

const storeMock = vi.hoisted(() => ({
  entries: [] as InstalledAppEntry[],
  refresh: vi.fn(),
}));
const clientMock = vi.hoisted(() => ({ open: vi.fn() }));
const teleportMock = vi.hoisted(() => ({ record: vi.fn(), emit: vi.fn() }));

vi.mock('@/shared/installed-apps/useInstalledApps', () => ({
  useInstalledApps: () => storeMock.entries,
}));
vi.mock('@/shared/installed-apps/store', () => ({
  refreshInstalledApps: () => storeMock.refresh(),
}));
vi.mock('@/shared/installed-apps/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/installed-apps/client')>();
  return { ...actual, openInstalledApp: (...args: unknown[]) => clientMock.open(...args) };
});
vi.mock('@/shared/components/companion/CompanionEntity', () => ({
  IS_TAURI: true,
  recordTeleportBinding: (...args: unknown[]) => teleportMock.record(...args),
}));
vi.mock('@tauri-apps/api/event', () => ({
  emit: (...args: unknown[]) => teleportMock.emit(...args),
  listen: vi.fn(async () => () => {}),
}));

import { LauncherInstalledAppsSection } from '../LauncherInstalledAppsSection';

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

const TO_WINDOW = 'installed-dev.example.tools';

function expectedLanding() {
  return { x: window.innerWidth - 24, y: window.innerHeight - 24 };
}

function renderSection() {
  return renderWithChakra(<LauncherInstalledAppsSection query="" />);
}

beforeEach(() => {
  storeMock.entries = [entry()];
  storeMock.refresh = vi.fn(async () => {});
  clientMock.open = vi.fn(async () => 'acknowledgement_required' as InstalledAppOpenOutcome);
  teleportMock.record = vi.fn(async () => null);
  teleportMock.emit = vi.fn(async () => {});
});

afterEach(cleanup);

describe('#3463 ST-3 — acknowledgement_required opens the shared warning dialog (F-13 / F-14 / F-17)', () => {
  it('the tile opens the dialog naming the application and performs no second open, binding or teleport', async () => {
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app'));

    const dialog = await screen.findByTestId('third-party-warning-dialog');
    expect(dialog).toHaveAttribute('role', 'alertdialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('third-party-warning-title').textContent).toBe(
      THIRD_PARTY_WARNING_TITLE,
    );
    expect(screen.getByTestId('third-party-warning-body').textContent).toBe(
      `Example Tools is a third-party app. ${THIRD_PARTY_WARNING_BODY}`,
    );
    expect(screen.getByTestId('third-party-warning-decline')).toHaveTextContent('Cancel');
    expect(screen.getByTestId('third-party-warning-acknowledge')).toHaveTextContent(
      'I understand, continue',
    );

    // The FIRST call is the unacknowledged probe — exactly one argument.
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(clientMock.open).toHaveBeenCalledWith('dev.example.tools');
    expect(clientMock.open.mock.calls[0]).toHaveLength(1);
    // No binding, no teleport while the gate is open.
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
    // The dialog is idle (not busy) and the controls are live.
    expect(screen.getByTestId('third-party-warning-acknowledge')).not.toBeDisabled();
    expect(screen.getByTestId('third-party-warning-decline')).not.toBeDisabled();
  });

  it('the send-over lever opens the same dialog and binds/teleports nothing before acknowledgement', async () => {
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app-send-over'));

    const dialog = await screen.findByTestId('third-party-warning-dialog');
    expect(dialog).toHaveAttribute('role', 'alertdialog');
    expect(screen.getByTestId('third-party-warning-body')).toHaveTextContent(
      'Example Tools is a third-party app.',
    );
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(clientMock.open.mock.calls[0]).toHaveLength(1);
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
  });
});

describe('#3463 ST-3 — explicit acknowledge continues only on opened (F-15 / F-17)', () => {
  it('the tile acknowledge calls openInstalledApp(id, { acknowledge: true }) and continues with no binding or teleport', async () => {
    clientMock.open = vi
      .fn()
      .mockResolvedValueOnce('acknowledgement_required')
      .mockResolvedValueOnce('opened');
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app'));
    await screen.findByTestId('third-party-warning-dialog');

    fireEvent.click(screen.getByTestId('third-party-warning-acknowledge'));

    await waitFor(() => expect(clientMock.open).toHaveBeenCalledTimes(2));
    expect(clientMock.open).toHaveBeenNthCalledWith(2, 'dev.example.tools', {
      acknowledge: true,
    });
    await waitFor(() =>
      expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull(),
    );
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
    expect(screen.queryByTestId('launcher-installed-app-open-declined')).toBeNull();
    expect(screen.queryByTestId('launcher-installed-app-error')).toBeNull();
  });

  it('send-over acknowledge binds + emits companion-teleport once, and ONLY after opened', async () => {
    let resolveAck: (outcome: InstalledAppOpenOutcome) => void = () => {};
    clientMock.open = vi
      .fn()
      .mockResolvedValueOnce('acknowledgement_required')
      .mockImplementationOnce(
        () =>
          new Promise<InstalledAppOpenOutcome>((resolve) => {
            resolveAck = resolve;
          }),
      );
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app-send-over'));
    await screen.findByTestId('third-party-warning-dialog');

    fireEvent.click(screen.getByTestId('third-party-warning-acknowledge'));

    await waitFor(() => expect(clientMock.open).toHaveBeenCalledTimes(2));
    expect(clientMock.open).toHaveBeenNthCalledWith(2, 'dev.example.tools', {
      acknowledge: true,
    });

    // Busy while the acknowledged call is in flight: both controls disabled.
    await waitFor(() =>
      expect(screen.getByTestId('third-party-warning-acknowledge')).toBeDisabled(),
    );
    expect(screen.getByTestId('third-party-warning-decline')).toBeDisabled();
    // Nothing bound or teleported while the gate call is still pending.
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();

    resolveAck('opened');

    await waitFor(() =>
      expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull(),
    );
    await waitFor(() => expect(teleportMock.record).toHaveBeenCalledTimes(1));
    expect(teleportMock.record).toHaveBeenCalledWith(TO_WINDOW, expectedLanding());
    await waitFor(() => expect(teleportMock.emit).toHaveBeenCalledTimes(1));
    expect(teleportMock.emit).toHaveBeenCalledWith('companion-teleport', {
      toWindow: TO_WINDOW,
      ...expectedLanding(),
    });
    expect(screen.queryByTestId('launcher-installed-app-open-declined')).toBeNull();
    expect(screen.queryByTestId('launcher-installed-app-error')).toBeNull();
  });

  it('defensive: a still-acknowledgement_required reply keeps the dialog open idle and performs no binding/teleport', async () => {
    clientMock.open = vi
      .fn()
      .mockResolvedValueOnce('acknowledgement_required')
      .mockResolvedValueOnce('acknowledgement_required');
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app-send-over'));
    await screen.findByTestId('third-party-warning-dialog');

    fireEvent.click(screen.getByTestId('third-party-warning-acknowledge'));

    await waitFor(() => expect(clientMock.open).toHaveBeenCalledTimes(2));
    // The dialog stays open and returns to idle (busy cleared).
    await waitFor(() =>
      expect(screen.getByTestId('third-party-warning-acknowledge')).not.toBeDisabled(),
    );
    expect(screen.getByTestId('third-party-warning-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('third-party-warning-decline')).not.toBeDisabled();
    // No third open attempt, no binding, no teleport, no decline message.
    expect(clientMock.open).toHaveBeenCalledTimes(2);
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
    expect(screen.queryByTestId('launcher-installed-app-open-declined')).toBeNull();
  });

  it('a refused open renders launcher-installed-app-error and never opens the dialog or teleports', async () => {
    clientMock.open = vi.fn().mockRejectedValue({
      code: 'integrity_mismatch',
      detail: 'main.js changed',
    });
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app-send-over'));

    const refusal = await screen.findByTestId('launcher-installed-app-error');
    expect(refusal).toHaveAttribute('role', 'alert');
    expect(refusal).toHaveAttribute('data-refusal-code', 'integrity_mismatch');
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
  });

  it('a rejection on the acknowledged call closes the dialog and renders the refusal block with no binding/teleport', async () => {
    clientMock.open = vi
      .fn()
      .mockResolvedValueOnce('acknowledgement_required')
      .mockRejectedValueOnce({ code: 'integrity_record_corrupt', detail: 'bad record' });
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app-send-over'));
    await screen.findByTestId('third-party-warning-dialog');

    fireEvent.click(screen.getByTestId('third-party-warning-acknowledge'));

    const refusal = await screen.findByTestId('launcher-installed-app-error');
    expect(refusal).toHaveAttribute('data-refusal-code', 'integrity_record_corrupt');
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
    // Controls are live again after the refusal.
    await waitFor(() =>
      expect(screen.getByTestId('launcher-installed-app-send-over')).not.toBeDisabled(),
    );
  });
});

describe('#3463 ST-3 — decline / dismiss performs no open, binding or teleport (F-16 / F-17)', () => {
  it('decline on the tile renders the visible alert strip and no second open/binding/teleport', async () => {
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app'));
    await screen.findByTestId('third-party-warning-dialog');

    fireEvent.click(screen.getByTestId('third-party-warning-decline'));

    const strip = await screen.findByTestId('launcher-installed-app-open-declined');
    expect(strip).toHaveAttribute('role', 'alert');
    expect(strip).toHaveTextContent(THIRD_PARTY_OPEN_DECLINED_SENTENCE);
    expect(strip).toHaveTextContent(
      'The app was not opened — you declined the third-party app warning.',
    );
    expect(strip).not.toHaveAttribute('data-refusal-code');
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
    expect(screen.queryByTestId('launcher-installed-app-error')).toBeNull();
  });

  it('decline on the send-over lever performs no acknowledged open, binding or teleport', async () => {
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app-send-over'));
    await screen.findByTestId('third-party-warning-dialog');

    fireEvent.click(screen.getByTestId('third-party-warning-decline'));

    const strip = await screen.findByTestId('launcher-installed-app-open-declined');
    expect(strip).toHaveRole('alert');
    expect(strip).toHaveTextContent(THIRD_PARTY_OPEN_DECLINED_SENTENCE);
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
  });

  it('Escape dismisses through the decline branch, never acknowledge', async () => {
    const user = userEvent.setup();
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app-send-over'));
    await screen.findByTestId('third-party-warning-dialog');
    await waitFor(() =>
      expect(screen.getByTestId('third-party-warning-decline')).toHaveFocus(),
    );

    await user.keyboard('{Escape}');

    const strip = await screen.findByTestId('launcher-installed-app-open-declined');
    expect(strip).toHaveTextContent(THIRD_PARTY_OPEN_DECLINED_SENTENCE);
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    // Only the initial unacknowledged probe ran.
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
  });
});

describe('#3463 ST-3 — already-acknowledged opens, strip lifecycle and stamping', () => {
  it('an already-acknowledged app opens directly with no dialog; send-over binds and teleports once', async () => {
    clientMock.open = vi.fn(async () => 'opened' as InstalledAppOpenOutcome);
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app-send-over'));

    await waitFor(() => expect(teleportMock.record).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(teleportMock.emit).toHaveBeenCalledTimes(1));
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(clientMock.open.mock.calls[0]).toHaveLength(1);
    expect(teleportMock.record).toHaveBeenCalledWith(TO_WINDOW, expectedLanding());
    expect(teleportMock.emit).toHaveBeenCalledWith('companion-teleport', {
      toWindow: TO_WINDOW,
      ...expectedLanding(),
    });
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(screen.queryByTestId('launcher-installed-app-open-declined')).toBeNull();
  });

  it('an already-acknowledged tile open runs with no dialog and no binding/teleport', async () => {
    clientMock.open = vi.fn(async () => 'opened' as InstalledAppOpenOutcome);
    renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app'));

    await waitFor(() => expect(clientMock.open).toHaveBeenCalledTimes(1));
    expect(clientMock.open).toHaveBeenCalledWith('dev.example.tools');
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
  });

  it('decline strip lifecycle: cleared on the next activation, and mutually exclusive with a refusal', async () => {
    clientMock.open = vi
      .fn()
      .mockResolvedValueOnce('acknowledgement_required')
      .mockResolvedValueOnce('acknowledgement_required')
      .mockRejectedValueOnce({ code: 'integrity_mismatch', detail: 'changed' });
    renderSection();

    // First attempt: decline → strip visible.
    fireEvent.click(screen.getByTestId('launcher-installed-app'));
    await screen.findByTestId('third-party-warning-dialog');
    fireEvent.click(screen.getByTestId('third-party-warning-decline'));
    await screen.findByTestId('launcher-installed-app-open-declined');

    // Second activation clears the strip and reopens the gate.
    fireEvent.click(screen.getByTestId('launcher-installed-app'));
    await waitFor(() =>
      expect(screen.queryByTestId('launcher-installed-app-open-declined')).toBeNull(),
    );
    await screen.findByTestId('third-party-warning-dialog');
    fireEvent.click(screen.getByTestId('third-party-warning-decline'));
    await screen.findByTestId('launcher-installed-app-open-declined');

    // Third activation is a refusal: the refusal renders and the strip clears
    // (they never coexist in the same attempt).
    fireEvent.click(screen.getByTestId('launcher-installed-app'));
    const refusal = await screen.findByTestId('launcher-installed-app-error');
    expect(refusal).toHaveAttribute('data-refusal-code', 'integrity_mismatch');
    await waitFor(() =>
      expect(screen.queryByTestId('launcher-installed-app-open-declined')).toBeNull(),
    );
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
  });

  it('an entries list that empties while the dialog is open unmounts the dialog and drops the pending intent', async () => {
    const { rerender } = renderSection();

    fireEvent.click(screen.getByTestId('launcher-installed-app'));
    await screen.findByTestId('third-party-warning-dialog');

    storeMock.entries = [];
    rerender(<LauncherInstalledAppsSection query="" />);
    expect(screen.queryByTestId('launcher-installed-apps-section')).toBeNull();
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();

    // When entries return, the pending intent was dropped (no stale dialog reopens).
    storeMock.entries = [entry()];
    rerender(<LauncherInstalledAppsSection query="" />);
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(clientMock.open).toHaveBeenCalledTimes(1);
    expect(teleportMock.record).not.toHaveBeenCalled();
    expect(teleportMock.emit).not.toHaveBeenCalled();
  });
});

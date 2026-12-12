/**
 * Spec #3295 ST-4 — the terminal publishes its selection and registers its order
 * surface at the ONE mount it already owns.
 *
 * Driven through the REAL `TerminalWindow` (production supplies the component, the
 * registry and the resolver; the suite supplies the PTY list and no Tauri), because
 * the property under test is a MOUNT-SCOPED lifetime, not a pure function's answer:
 *
 *  - `publishTerminalSelection(readHostingWebviewId(), selectedId ?? null)` runs from
 *    the mount, so the bound-target resolver in the DISPATCHING webview can read the
 *    session this window is showing;
 *  - the publish follows a selection CHANGE (a stale entry would aim a write at the
 *    session the user just left);
 *  - `registerTerminalOrderSurface()` makes the declaration AND its executor census
 *    registry-wide visible at that same mount — one call site, one disposer;
 *  - on unmount BOTH are withdrawn (a dead window must not stay addressable).
 *
 * The existing `registerCompanionGrounding` publish is a different store and is not
 * asserted here: this suite's subject is the order-target publication.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import { readOrderCoverage, resetOrderExecutorsForTests } from '@/shared/order/orderClassification';
import { readOrderSurface, resetOrderSurfacesForTests } from '@/shared/order/actionRisk';
import { readTerminalSelection, resetTerminalSelectionsForTests } from '../boundSession';
import type { PersistedTerminalSession, TerminalSessionInfo } from '../sessionModel';

vi.mock('ghostty-web', () => {
  class FitAddon {
    fit() {}
    observeResize() {}
    dispose() {}
  }
  class Terminal {
    cols = 80;
    rows = 24;
    loadAddon() {}
    open() {}
    write() {}
    writeln() {}
    focus() {}
    dispose() {}
    onResize() {
      return { dispose() {} };
    }
    onData() {
      return { dispose() {} };
    }
  }
  return { init: async () => {}, Terminal, FitAddon };
});

import { TerminalWindow } from '../components/TerminalWindow';

let sessions: TerminalSessionInfo[] = [];
let persisted: PersistedTerminalSession[] = [];

const invoke = vi.fn(async (command: string) => {
  switch (command) {
    case 'list_terminal_sessions':
      return sessions;
    case 'list_persisted_terminal_sessions':
      return persisted;
    case 'get_pty_buffer':
      return [];
    case 'get_setting':
      return null;
    default:
      return undefined;
  }
});

function session(id: string): TerminalSessionInfo {
  return {
    id,
    cli: 'shell',
    status: 'running',
    error: null,
    errorKind: null,
    workDir: 'C:\\Code\\fredo',
    cols: 80,
    rows: 24,
    pid: 101,
    startedAt: 1,
  };
}

beforeEach(() => {
  sessions = [];
  persisted = [];
  localStorage.clear();
  resetTerminalSelectionsForTests();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetHostingWebviewIdForTests();
  adapterBridge.setInvoke(invoke as never);
  adapterBridge.setListen((async () => () => {}) as never);
  adapterBridge.setWindowLabel(() => 'main');
});

afterEach(() => {
  cleanup();
  resetTerminalSelectionsForTests();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  adapterBridge.setInvoke(undefined as never);
  adapterBridge.setListen(undefined as never);
  adapterBridge.setWindowLabel(undefined);
  resetHostingWebviewIdForTests();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('Spec #3295 ST-4 — the terminal publishes and registers at its ONE mount', () => {
  it('publishes the SELECTED session and registers the surface + census, then withdraws both', async () => {
    sessions = [session('a')];
    const { unmount } = renderWithChakra(<TerminalWindow />);

    // The mount's selection (the auto-select effect) reaches the resolver's registry.
    await waitFor(() =>
      expect(readTerminalSelection('main')?.sessionId).toBe('a'),
    );

    // The declaration + its executor census are registry-wide visible.
    const surface = readOrderSurface('terminal');
    expect(surface?.actions.map((action) => action.id)).toEqual(['terminal.run_command']);
    const coverage = readOrderCoverage();
    expect(coverage.apps).toEqual(['terminal']);
    expect(coverage.declared).toBe(1);
    // Both directions of the declared<->executor pairing are covered at the mount.
    expect(coverage.orphans).toEqual([]);
    expect(coverage.unclassified).toEqual([]);

    // The unmount is the disposer: a closed window is no longer addressable, and
    // the declaration is withdrawn with it.
    unmount();
    await waitFor(() => expect(readTerminalSelection('main')).toBeNull());
    expect(readOrderSurface('terminal')).toBeNull();
  });

  it('re-publishes on a selection CHANGE (never a stale target)', async () => {
    sessions = [session('a'), session('b')];
    renderWithChakra(<TerminalWindow />);

    await waitFor(() => expect(readTerminalSelection('main')?.sessionId).toBe('a'));

    // Click the second row's button: the publish must follow the selection, not
    // the mount (the row wrapper (`li`) is not the clickable control).
    const row = await screen.findByTestId('terminal-session-row-b');
    const rowButton = row.querySelector('button');
    expect(rowButton).not.toBeNull();
    fireEvent.click(rowButton as HTMLButtonElement);
    await waitFor(() => expect(readTerminalSelection('main')?.sessionId).toBe('b'));
  });
});

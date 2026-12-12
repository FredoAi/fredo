/**
 * Spec #3295 ST-4 — the terminal publishes its selection and registers its order
 * surface at the ONE mount it already owns.
 *
 * Driven through the REAL `TerminalWindow` (production supplies the component, the
 * registry and the resolver; the suite supplies the PTY list and no Tauri), because
 * the property under test is a MOUNT-SCOPED lifetime, not a pure function's answer:
 *
 *  - `publishTerminalSelection(readHostingWebviewId(), <LIVE selection>)` runs from
 *    the mount, so the bound-target resolver in the DISPATCHING webview can read
 *    the session this window is showing;
 *  - **round 2 (R2-B):** the published value is the LIVE selection
 *    (`sessions.find(s => s.id === selectedId && s.status === 'running')?.id ?? null`)
 *    — never a persisted record, never a closed session, never a client-only
 *    `pending-` id — so the resolver's `absent` arm is reachable from a dead or
 *    empty terminal (F-20/F-21 was a seam-vs-component gap: the seam published
 *    `null` while the component published the selection);
 *  - the publish follows a LIVE-selection CHANGE (a stale entry would aim a write
 *    at the session the user just left, or at one with no writer);
 *  - `registerTerminalOrderSurface()` makes the declaration AND its executor census
 *    registry-wide visible at that same mount — one call site, one disposer;
 *  - on unmount BOTH are withdrawn (a dead window must not stay addressable).
 *
 * The existing `registerCompanionGrounding` publish is a different store and is not
 * asserted here: this suite's subject is the order-target publication.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import {
  hydrateCompanionBinding,
  resetCompanionBindingForTests,
} from '@/shared/companion/companionBindingStore';
import { readOrderCoverage, resetOrderExecutorsForTests } from '@/shared/order/orderClassification';
import { readOrderSurface, resetOrderSurfacesForTests } from '@/shared/order/actionRisk';
import { TERMINAL_ORDER_SURFACE } from '@/shared/order/terminalOrderSurface';
import {
  readBoundTerminalSession,
  readTerminalSelection,
  resetTerminalSelectionsForTests,
} from '../boundSession';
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

/** A persisted record — a session with NO process in this window. */
function record(id: string): PersistedTerminalSession {
  return {
    id,
    cli: 'shell',
    workDir: 'C:\\Code\\fredo',
    title: 'Resumable',
    createdAt: 1,
    lastActiveAt: 1,
  };
}

/**
 * The host's event handlers, by event name — the mount subscribes to
 * `terminal-exited` (and friends) through `adapterBridge.listen`, so capturing
 * them is what lets this suite drive a REAL session exit.
 */
let listeners: Map<string, Set<(payload: unknown) => void>> = new Map();

function emit(event: string, payload: unknown): void {
  act(() => {
    for (const handler of listeners.get(event) ?? []) handler(payload);
  });
}

beforeEach(() => {
  sessions = [];
  persisted = [];
  listeners = new Map();
  localStorage.clear();
  resetTerminalSelectionsForTests();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetCompanionBindingForTests();
  resetHostingWebviewIdForTests();
  adapterBridge.setInvoke(invoke as never);
  adapterBridge.setListen(
    (async (event: string, handler: (payload: never) => void) => {
      const set = listeners.get(event) ?? new Set<(payload: unknown) => void>();
      set.add(handler as unknown as (payload: unknown) => void);
      listeners.set(event, set);
      return () => {
        set.delete(handler as unknown as (payload: unknown) => void);
      };
    }) as never,
  );
  adapterBridge.setWindowLabel(() => 'main');
});

afterEach(() => {
  cleanup();
  resetTerminalSelectionsForTests();
  resetOrderSurfacesForTests();
  resetOrderExecutorsForTests();
  resetCompanionBindingForTests();
  adapterBridge.setInvoke(undefined as never);
  adapterBridge.setListen(undefined as never);
  adapterBridge.setWindowLabel(undefined);
  resetHostingWebviewIdForTests();
  listeners = new Map();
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

    // The declaration + its executor census are registry-wide visible. Spec #3421
    // ST-3 re-cut: the expected set (and the count) is DERIVED from the surface's
    // own declarations — never appended to the pre-#3421 one-id literal, which is
    // exactly the drift this row exists to catch.
    const surface = readOrderSurface('terminal');
    expect(surface?.actions.map((action) => action.id)).toEqual(
      TERMINAL_ORDER_SURFACE.actions.map((action) => action.id),
    );
    const coverage = readOrderCoverage();
    expect(coverage.apps).toEqual(['terminal']);
    expect(coverage.declared).toBe(TERMINAL_ORDER_SURFACE.actions.length);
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

  // ── ROUND 2 (R2-B) — the publisher RECONCILES: only a LIVE session is published.
  //
  // Round 1's defect was a SEAM-vs-COMPONENT gap: the unit seam published `null`
  // correctly while the component published `selectedId ?? null`, so the resolver
  // read `present` for a persisted/closed id, offered a confirmation, and only the
  // dead PTY refused after the user had confirmed (F-20/F-21). These two legs
  // therefore drive the REAL component and read the resolver's own answer — a
  // seam-only pin is exactly what was green while the product was wrong.

  it('publishes NULL when NO session is live (a persisted record is selected): the resolver reads `absent` (F-20)', async () => {
    // `list_terminal_sessions → []`, one persisted record: the keep-valid effect
    // selects `previous[0]` — a row with no process. Round 1 published that id.
    sessions = [];
    persisted = [record('dead-session')];
    hydrateCompanionBinding({ appId: 'terminal', hostingId: 'main' });
    renderWithChakra(<TerminalWindow />);

    // The persisted record IS the selection (it renders as a Previous row).
    await screen.findByTestId('terminal-previous-session-row-dead-session');
    await waitFor(() => expect(readTerminalSelection('main')?.sessionId).toBeNull());

    // The resolver's own reading, from the registry the component filled.
    expect(readBoundTerminalSession()).toEqual({
      state: 'absent',
      sessionId: '',
      hostingId: 'main',
    });
    // `absent` carries no id at all — the dead record is never named as a target.
    expect(readBoundTerminalSession().sessionId).not.toBe('dead-session');
  });

  it('re-publishes NULL when the selected session EXITS: the resolver reads `absent`, never the closed id (F-21)', async () => {
    sessions = [session('a')];
    hydrateCompanionBinding({ appId: 'terminal', hostingId: 'main' });
    renderWithChakra(<TerminalWindow />);

    // Live: the selection is addressable.
    await waitFor(() => expect(readTerminalSelection('main')?.sessionId).toBe('a'));
    expect(readBoundTerminalSession()).toEqual({
      state: 'present',
      sessionId: 'a',
      hostingId: 'main',
    });

    // The PTY exits. The shipped `terminal-exited` listener flips the row to
    // `exited`; the live-id memo re-derives `null` and the publish re-runs.
    emit('terminal-exited', { sessionId: 'a' });

    await waitFor(() => expect(readTerminalSelection('main')?.sessionId).toBeNull());
    expect(readBoundTerminalSession()).toEqual({
      state: 'absent',
      sessionId: '',
      hostingId: 'main',
    });
  });

  it('does NOT publish a client-only `pending-` id as live (a spawn in flight): the resolver reads `absent`', async () => {
    // `spawn_terminal_session` never resolves, so the OPTIMISTIC row
    // (`pending-<uuid>`, status `starting`, a id the backend has never heard of) IS
    // the selection for as long as this leg runs. Only a `running` row is published.
    adapterBridge.setInvoke(
      (async (command: string) => {
        switch (command) {
          case 'list_terminal_sessions':
            return sessions;
          case 'list_persisted_terminal_sessions':
            return persisted;
          case 'get_pty_buffer':
            return [];
          case 'get_setting':
            return null;
          case 'spawn_terminal_session':
            return new Promise(() => {});
          default:
            return undefined;
        }
      }) as never,
    );
    hydrateCompanionBinding({ appId: 'terminal', hostingId: 'main' });
    renderWithChakra(<TerminalWindow />);

    // A launch intent spawns from the SAME single spawner the mount owns.
    emit('terminal-open-request', { cli: 'shell', workDir: 'C:\\Code\\fredo' });

    // The optimistic row is selected and rendered…
    await screen.findByTestId(/^terminal-session-row-pending-/);
    // …and is NOT addressable: the client-only id is never published as a target.
    expect(readTerminalSelection('main')?.sessionId).toBeNull();
    expect(readBoundTerminalSession()).toEqual({
      state: 'absent',
      sessionId: '',
      hostingId: 'main',
    });
  });
});

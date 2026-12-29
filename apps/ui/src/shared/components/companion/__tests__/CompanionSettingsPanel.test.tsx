/**
 * Companion settings readiness gate + setup wizard (Spec #2855; one prerequisite
 * since #3141 ST-6).
 *
 * Proves the observable contract without a Tauri host:
 *   1. fail-closed — a dev/absent host (`invoke → undefined`) renders the wizard
 *      in the `error` state for each step, and NEVER the normal controls (no
 *      fabricated `installed`);
 *   2. the model files are the ONLY provisioning prerequisite — no
 *      `companion-step-llama-server` row, no install affordance, and the summary
 *      banner carries the one-prerequisite story instead of an `n of m` count;
 *   3. an in-session re-check flips readiness and the normal controls replace the
 *      wizard (AC-3/AC-4) — no reload;
 *   4. once the model files are installed the normal controls render (the ready
 *      gate still requires a healthy engine).
 *
 * The backend is the source of truth — the test drives `adapterBridge.invoke`.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion, WELCOME_TEXT } from '@/shared/contexts/CompanionContext';
import { CompanionSettingsPanel } from '@/shared/components/companion/CompanionSettingsPanel';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { settingsService } from '@/applications/settings';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_WRITE_FAIL_GLOBAL,
  settingsWriteErrorText,
} from '@/applications/settings/useSettingsWrite';
import type {
  CompanionReadiness,
  LlamaServerStatus,
} from '@/shared/components/companion/companionReadiness';

const notReady: CompanionReadiness = {
  ready: false,
  prerequisites: [
    { id: 'modelFiles', state: 'missing', detail: '0 of 3 model files present.', resolvedPath: null },
  ],
};

/** One backend prerequisite installed but no engine yet — the wizard stays. */
const modelFilesOnly: CompanionReadiness = {
  ready: true,
  prerequisites: [
    { id: 'modelFiles', state: 'installed', detail: 'All required model files present.', resolvedPath: 'C:\\models' },
  ],
};

const bothInstalled: CompanionReadiness = {
  ready: true,
  prerequisites: [
    { id: 'modelFiles', state: 'installed', detail: 'All required model files present.', resolvedPath: 'C:\\models' },
  ],
};

function status(overrides: Partial<LlamaServerStatus> = {}): LlamaServerStatus {
  return {
    running: false,
    healthy: false,
    port: null,
    pid: null,
    configPath: '',
    logPath: '',
    lastError: null,
    backendMode: 'auto',
    devices: [],
    ...overrides,
  };
}

function renderPanel() {
  return renderWithChakra(
    <CompanionProvider>
      <CompanionSettingsPanel />
    </CompanionProvider>,
  );
}

/**
 * #2870 ST-1: observable companion context surface used by the turn-on test —
 * the real settings Switch is the user control that drives `setVisible(true)`.
 */
function CompanionStateProbe() {
  const { state } = useCompanion();
  return (
    <div
      data-testid="companion-state-probe"
      data-visible={String(state.isVisible)}
      data-away={String(state.isAway)}
      data-message={state.message ?? ''}
    />
  );
}

beforeEach(() => {
  localStorage.clear();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // Shared-teardown sweep of the G-275 forced-failure lever (G-565): a leftover
  // global would redden whichever LATER pin reads it.
  delete (window as unknown as Record<string, unknown>)[SETTINGS_WRITE_FAIL_GLOBAL];
  adapterBridge.setInvoke(undefined as never);
});

describe('CompanionSettingsPanel readiness gate (#2855 / #3141)', () => {
  it('fails closed when invoke is unavailable: wizard only, step error, no controls', async () => {
    adapterBridge.setInvoke(async () => undefined);

    renderPanel();

    await waitFor(() => {
      expect(screen.getByTestId('companion-setup-wizard')).toBeInTheDocument();
    });

    // Wizard present, normal controls ABSENT (AC-1).
    expect(screen.queryByTestId('companion-controls')).toBeNull();
    expect(screen.queryByText('Show Fredo Companion')).toBeNull();

    // The ONLY backend prerequisite is the model files (#3141) — the retired
    // llama.cpp install row must not exist anywhere.
    expect(screen.getByTestId('companion-step-model-files')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-step-llama-server')).toBeNull();
    await waitFor(() => {
      expect(screen.getByTestId('companion-step-model-files')).toHaveAttribute('data-state', 'error');
    });
    // No install affordance survives.
    expect(screen.queryByText('Install llama.cpp')).toBeNull();
  });

  it('shows the one-prerequisite banner (no `n of m` fraction) while the engine is not running', async () => {
    adapterBridge.setInvoke(async (command: string) => {
      if (command === 'check_companion_readiness') return modelFilesOnly;
      if (command === 'get_llama_server_status') return status();
      return undefined;
    });

    renderPanel();

    await waitFor(() => {
      expect(screen.getByTestId('companion-setup-summary')).toHaveTextContent(
        'Model files ready — nothing else to install',
      );
    });
    // The retired fraction is GONE (both the copy and the `1/1` counter).
    expect(screen.getByTestId('companion-setup-summary')).not.toHaveTextContent('1 of 1');
    expect(screen.getByTestId('companion-setup-summary')).not.toHaveTextContent('prerequisites');

    expect(screen.queryByTestId('companion-controls')).toBeNull();
    // ModelFilesStepCard's own state vocabulary (`complete` once all 3 are present).
    expect(screen.getByTestId('companion-step-model-files')).toHaveAttribute('data-state', 'complete');
    // AC-25 recovery path: the backend control is reachable below the wizard,
    // progressively disclosed inside the collapsed-by-default Advanced disclosure
    // (#3495 — the engine group is no longer an always-visible row).
    const advancedTrigger = screen.getByTestId('settings-advanced-trigger');
    expect(advancedTrigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(advancedTrigger);
    await waitFor(() => {
      expect(screen.getByTestId('settings-advanced-trigger')).toHaveAttribute('aria-expanded', 'true');
    });
    expect(screen.getByTestId('companion-backend-mode')).toBeVisible();
  });

  it('omits the backend control while the model files are missing (one decision: download)', async () => {
    adapterBridge.setInvoke(async (command: string) => {
      if (command === 'check_companion_readiness') return notReady;
      if (command === 'get_llama_server_status') return status();
      return undefined;
    });

    renderPanel();

    await waitFor(() => {
      expect(screen.getByTestId('companion-setup-summary')).toHaveTextContent(
        'Model files needed before the companion can run',
      );
    });
    expect(screen.queryByTestId('companion-backend-mode')).toBeNull();
    expect(screen.queryByTestId('companion-controls')).toBeNull();
  });

  it('swaps to the normal controls after the in-session re-check (no reload)', async () => {
    let current: CompanionReadiness = notReady;
    let currentStatus = status();
    const invoke = vi.fn(async (command: string) => {
      if (command === 'check_companion_readiness') return current;
      if (command === 'get_llama_server_status') return currentStatus;
      if (command === 'download_model') {
        current = bothInstalled;
        currentStatus = status({ running: true, healthy: true, backend: 'cpu' });
        return { success: true, files: [], output: 'done' };
      }
      return undefined;
    });
    adapterBridge.setInvoke(invoke);

    renderPanel();

    const downloadButton = await screen.findByTestId('companion-step-model-files-download');
    fireEvent.click(downloadButton);

    await waitFor(() => {
      expect(screen.getByTestId('companion-controls')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('companion-setup-wizard')).toBeNull();
    expect(screen.getByText('Show Fredo Companion')).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith('download_model', undefined);
  });

  it('shows an actionable error and stays not-set-up when the download fails', async () => {
    adapterBridge.setInvoke(async (command: string) => {
      if (command === 'check_companion_readiness') return notReady;
      if (command === 'get_llama_server_status') return status();
      if (command === 'download_model') {
        return {
          success: false,
          error: 'No space left on device (ENOSPC)',
          files: [],
        };
      }
      return undefined;
    });

    renderPanel();

    fireEvent.click(await screen.findByTestId('companion-step-model-files-download'));

    await waitFor(() => {
      expect(screen.getByTestId('companion-step-model-files')).toHaveAttribute('data-state', 'error');
    });
    expect(screen.getByTestId('companion-step-model-files-status')).toHaveTextContent(
      'Download failed',
    );
    expect(screen.queryByTestId('companion-controls')).toBeNull();
    // Recovery stays available: the download action is still offered.
    expect(screen.getByTestId('companion-step-model-files-download')).toBeInTheDocument();
  });

  it('renders the normal controls directly when the model files and engine are already ready', async () => {
    adapterBridge.setInvoke(async (command: string) => {
      if (command === 'check_companion_readiness') return bothInstalled;
      if (command === 'get_llama_server_status') {
        return status({ running: true, healthy: true, backend: 'cpu' });
      }
      return undefined;
    });

    renderPanel();

    await waitFor(() => {
      expect(screen.getByTestId('companion-controls')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('companion-setup-wizard')).toBeNull();
    expect(screen.getByText('Show Fredo Companion')).toBeInTheDocument();
  });
});

// ── #2870 ST-1 / #3287: the real turn-on control drives the first-ever greeting ─

describe('CompanionSettingsPanel turn-on → canonical context (#2870 ST-1)', () => {
  it('toggling the real Switch ON from a stored-off profile fires WELCOME_TEXT (first-ever visible session) and leaves Fredo home', async () => {
    adapterBridge.setInvoke(async (command: string) => {
      if (command === 'check_companion_readiness') return bothInstalled;
      if (command === 'get_llama_server_status') {
        return status({ running: true, healthy: true, backend: 'cpu' });
      }
      return undefined;
    });

    // #3287 — a stored-off profile is now an EXPLICIT `'false'` (the absent default
    // is `true`); seed it so the preference starts OFF, and leave `welcome_seen`
    // absent so the manual OFF→ON is the first-ever visible session.
    localStorage.setItem('Fredo_companion_visible', 'false');

    renderWithChakra(
      <CompanionProvider>
        <CompanionSettingsPanel />
        <CompanionStateProbe />
      </CompanionProvider>,
    );

    const toggle = await screen.findByLabelText('Show Fredo Companion');
    // Persisted preference starts OFF — no greeting before the user turns it on.
    expect(screen.getByTestId('companion-state-probe').getAttribute('data-message')).toBe('');

    // #3287 — the visibility default is now `true`, so the controlled Switch
    // paints ON for the pre-load frame and flips OFF when the stored `'false'`
    // resolves. Let that settle before asserting AND before the user interaction
    // (a real user clicks the settled control, not the reconciling frame).
    await waitFor(() => {
      expect(screen.getByTestId('companion-state-probe').getAttribute('data-visible')).toBe('false');
    });
    await act(async () => {});

    fireEvent.click(screen.getByLabelText('Show Fredo Companion'));

    await waitFor(() => {
      expect(screen.getByTestId('companion-state-probe').getAttribute('data-visible')).toBe('true');
    });
    await waitFor(() => {
      expect(screen.getByTestId('companion-state-probe').getAttribute('data-message')).toBe(WELCOME_TEXT);
    });
    expect(screen.getByTestId('companion-state-probe').getAttribute('data-visible')).toBe('true');
    expect(screen.getByTestId('companion-state-probe').getAttribute('data-away')).toBe('false');
  });
});

// ── #3495 ST-1-RESET-FOCUS — the R-2.6 frame-contract half ────────────────────
// R-2.6: activating a shown reset returns the value to its declared default,
// announces it, and — because the trigger UNMOUNTS the instant the value
// returns — moves focus to that row's OWN control (never `document.body`). F-1
// shipped green because no suite asserted WHERE focus goes; each arm below
// asserts the settled focus move (G-528) beside the value, the announcer
// sentence and the trigger unmount (the engine reset lives in the `backendMode`
// suite). Reddening mutation per arm: delete that handler's `focusRowControl(...)`
// call → `document.activeElement === document.body`.

describe('#3495 ST-1-RESET-FOCUS — the four Behavior resets move focus to the row control', () => {
  const readyInvoke = (command: string): unknown => {
    if (command === 'check_companion_readiness') return bothInstalled;
    if (command === 'get_llama_server_status') {
      return status({ running: true, healthy: true, backend: 'cpu' });
    }
    return undefined;
  };

  it('Show Fredo Companion reset writes the default, announces, unmounts and focuses the switch input', async () => {
    localStorage.setItem('Fredo_companion_visible', 'false');
    adapterBridge.setInvoke(async (command: string) => readyInvoke(command));
    renderPanel();

    const reset = await screen.findByRole('button', {
      name: 'Reset Show Fredo Companion to default',
    });
    fireEvent.click(reset);

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Show Fredo Companion'));
    });
    expect(localStorage.getItem('Fredo_companion_visible')).toBe('true');
    expect(screen.getByTestId('companion-settings-commit-announcer')).toHaveTextContent(
      'Show Fredo Companion set to on',
    );
    expect(
      screen.queryByRole('button', { name: 'Reset Show Fredo Companion to default' }),
    ).toBeNull();
  });

  it('Auto-return reset writes the default, announces, unmounts and focuses the idle input', async () => {
    localStorage.setItem('Fredo_companion_idle_timeout', '120');
    adapterBridge.setInvoke(async (command: string) => readyInvoke(command));
    renderPanel();

    const reset = await screen.findByRole('button', {
      name: 'Reset Auto-return after inactivity to default',
    });
    fireEvent.click(reset);

    await waitFor(() => {
      expect(document.activeElement).toBe(
        document.getElementById('companion-idle-timeout-seconds'),
      );
    });
    expect(localStorage.getItem('Fredo_companion_idle_timeout')).toBe('60');
    expect(screen.getByTestId('companion-settings-commit-announcer')).toHaveTextContent(
      'Auto-return set to 60 s',
    );
    expect(
      screen.queryByRole('button', { name: 'Reset Auto-return after inactivity to default' }),
    ).toBeNull();
  });

  it('Sending-while-replying reset writes the default, announces, unmounts and focuses the select', async () => {
    localStorage.setItem('Fredo_companion_send_during_reply', 'interrupt');
    adapterBridge.setInvoke(async (command: string) => readyInvoke(command));
    renderPanel();

    const reset = await screen.findByRole('button', {
      name: 'Reset Sending while Fredo is replying to default',
    });
    fireEvent.click(reset);

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('companion-send-during-reply'));
    });
    expect(localStorage.getItem('Fredo_companion_send_during_reply')).toBe('queue');
    expect(screen.getByTestId('companion-settings-commit-announcer')).toHaveTextContent(
      'Sending while Fredo is replying set to Queue until Fredo finishes',
    );
    expect(
      screen.queryByRole('button', {
        name: 'Reset Sending while Fredo is replying to default',
      }),
    ).toBeNull();
  });

  it('Keep-replies-open reset writes the default, announces, unmounts and focuses the grace input', async () => {
    localStorage.setItem('Fredo_companion_reply_leave_grace_ms', '5000');
    adapterBridge.setInvoke(async (command: string) => readyInvoke(command));
    renderPanel();

    const reset = await screen.findByRole('button', {
      name: 'Reset Keep replies open after the pointer leaves to default',
    });
    fireEvent.click(reset);

    await waitFor(() => {
      expect(document.activeElement).toBe(document.getElementById('companion-reply-leave-grace'));
    });
    expect(localStorage.getItem('Fredo_companion_reply_leave_grace_ms')).toBe('2000');
    expect(screen.getByTestId('companion-settings-commit-announcer')).toHaveTextContent(
      'Reply hold-open grace set to 2 s',
    );
    expect(
      screen.queryByRole('button', {
        name: 'Reset Keep replies open after the pointer leaves to default',
      }),
    ).toBeNull();
  });
});

// ── Spec #3556 ST-3 — Behavior group reset (five keys) + truthful write status ─
// R-1.2 / R-1.4 / R-3.2 / R-3.3 / R-3.5 / R-4.1 (QA Q-2, Q-7, Q-16).

describe('CompanionSettingsPanel — #3556 ST-3 Behavior group reset + truthful write status', () => {
  const PROBE = 'forced settings write failure probe-3556';
  const GROUP_RESET_TESTID = 'companion-group-behavior-reset';
  const GROUP_FEEDBACK_TESTID = 'companion-group-behavior-reset-feedback';
  const GROUP_ERROR_TESTID = 'companion-group-behavior-reset-error';
  const GROUP_RESET_LABEL = 'Reset Behavior to defaults';
  const GROUP_DESCRIPTION =
    'Restore visibility, auto-return, sending, reply hold-open and the companion engine backend to their defaults.';
  const BEHAVIOR_KEYS: ReadonlyArray<string> = [
    'Fredo_companion_visible',
    'Fredo_companion_idle_timeout',
    'Fredo_companion_send_during_reply',
    'Fredo_companion_reply_leave_grace_ms',
  ];
  const BACKEND_KEY = 'llama_server_backend';

  const announcer = () => screen.getByTestId('companion-settings-commit-announcer');
  const writeLever = (value: string | null): void => {
    const w = window as unknown as Record<string, unknown>;
    if (value === null) delete w[SETTINGS_WRITE_FAIL_GLOBAL];
    else w[SETTINGS_WRITE_FAIL_GLOBAL] = value;
  };
  const behaviorWriteKeys = (setSpy: { mock: { calls: unknown[][] } }): string[] =>
    setSpy.mock.calls
      .map((call) => call[0] as string)
      .filter((key) => BEHAVIOR_KEYS.includes(key));

  function readyInvoke(
    extra?: (command: string, args?: unknown) => Promise<unknown> | undefined,
  ) {
    return async (command: string, args?: unknown): Promise<unknown> => {
      const handled = extra?.(command, args);
      if (handled !== undefined) return handled;
      if (command === 'check_companion_readiness') return bothInstalled;
      if (command === 'get_llama_server_status') {
        return status({ running: true, healthy: true, backend: 'cpu' });
      }
      return undefined;
    };
  }

  function renderPanelWithInvoke(invoke: (command: string, args?: unknown) => Promise<unknown>) {
    adapterBridge.setInvoke(invoke as never);
    return renderWithChakra(
      <CompanionProvider>
        <CompanionSettingsPanel />
      </CompanionProvider>,
    );
  }

  const seedFourNonDefaults = (): void => {
    localStorage.setItem('Fredo_companion_visible', 'false');
    localStorage.setItem('Fredo_companion_idle_timeout', '90');
    localStorage.setItem('Fredo_companion_send_during_reply', 'interrupt');
    localStorage.setItem('Fredo_companion_reply_leave_grace_ms', '5000');
  };

  // ── DOM inventory / placement / disabled derivation ─────────────────────────

  it('renders the Behavior defaults row LAST in the group, before the announcer, disabled while every key is at default', async () => {
    renderPanelWithInvoke(readyInvoke());
    await screen.findByTestId('companion-controls');

    const group = screen.getByTestId('companion-group-behavior');
    const reset = screen.getByTestId(GROUP_RESET_TESTID);
    const region = screen.getByTestId('companion-settings-commit-announcer');
    const graceRow = document.getElementById('companion-reply-leave-grace') as HTMLElement;

    expect(within(group).getByText('Behavior defaults')).toBeInTheDocument();
    expect(within(group).getByText(GROUP_DESCRIPTION)).toBeInTheDocument();
    // The visible + accessible label of the text reset (variant="text").
    expect(reset).toHaveTextContent(GROUP_RESET_LABEL);
    expect(within(reset).getByText(GROUP_RESET_LABEL)).toBeInTheDocument();
    // Placement: after the Keep-replies-open row, before the announcer region.
    expect(graceRow.compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(reset.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Let the backend mode hydrate to its `auto` default: all five keys are at
    // their defaults ⇒ the reset is disabled.
    await act(async () => {});
    expect(reset).toBeDisabled();
  });

  it('enables the group reset as soon as ONE Behavior key is non-default', async () => {
    localStorage.setItem('Fredo_companion_reply_leave_grace_ms', '5000');
    renderPanelWithInvoke(readyInvoke());

    const reset = await screen.findByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeEnabled());
  });

  it('stays disabled while the backend mode is still hydrating even when an in-group key is non-default', async () => {
    localStorage.setItem('Fredo_companion_reply_leave_grace_ms', '5000');
    renderPanelWithInvoke(
      readyInvoke((command, args) => {
        if (command === 'get_setting') {
          const key = (args as { key?: string } | undefined)?.key;
          // Hold ONLY the backend-mode read; the provider's own keys resolve from
          // the localStorage shadow, so a non-default in-group key is loaded.
          if (key === BACKEND_KEY) return new Promise<never>(() => {});
        }
        return undefined;
      }),
    );

    await screen.findByTestId('companion-controls');
    const reset = screen.getByTestId(GROUP_RESET_TESTID);
    // Give the provider reads a few microtasks; the backend mode never resolves.
    await act(async () => {});
    expect(reset).toBeDisabled();
  });

  // ── Group reset behaviour (R-1.2 / R-1.4) ───────────────────────────────────

  it('restores the four in-group keys through the real persistence path and announces the settled outcome', async () => {
    seedFourNonDefaults();
    renderPanelWithInvoke(readyInvoke());

    const reset = await screen.findByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeEnabled());
    fireEvent.click(reset);

    await waitFor(() => {
      expect(localStorage.getItem('Fredo_companion_visible')).toBe('true');
      expect(localStorage.getItem('Fredo_companion_idle_timeout')).toBe('60');
      expect(localStorage.getItem('Fredo_companion_send_during_reply')).toBe('queue');
      expect(localStorage.getItem('Fredo_companion_reply_leave_grace_ms')).toBe('2000');
    });
    // The settled confirmed sentence (never `Saving…` at rest) and `Saved` in
    // the row's own feedback slot.
    await waitFor(() => expect(announcer()).toHaveTextContent('Behavior reset to defaults.'));
    expect(announcer()).toHaveAttribute('role', 'status');
    await waitFor(() =>
      expect(screen.getByTestId(GROUP_FEEDBACK_TESTID)).toHaveTextContent(SETTINGS_SAVED_FEEDBACK),
    );
    // Every key returned to its default ⇒ the reset disables again.
    await waitFor(() => expect(screen.getByTestId(GROUP_RESET_TESTID)).toBeDisabled());
    // No destructive confirmation was opened (no default reset is destructive).
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('restores ALL FIVE keys — including the companion engine backend through its own direct save_setting path', async () => {
    seedFourNonDefaults();
    localStorage.setItem(BACKEND_KEY, 'gpu');
    const invoke = vi.fn(readyInvoke());
    renderPanelWithInvoke(invoke);

    const reset = await screen.findByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeEnabled());
    fireEvent.click(reset);

    await waitFor(() => {
      expect(localStorage.getItem('Fredo_companion_visible')).toBe('true');
      expect(localStorage.getItem('Fredo_companion_idle_timeout')).toBe('60');
      expect(localStorage.getItem('Fredo_companion_send_during_reply')).toBe('queue');
      expect(localStorage.getItem('Fredo_companion_reply_leave_grace_ms')).toBe('2000');
      expect(localStorage.getItem(BACKEND_KEY)).toBe('auto');
    });
    // R-3.5 — the backend leg keeps its EXISTING direct `save_setting` write path.
    expect(invoke).toHaveBeenCalledWith('save_setting', { key: BACKEND_KEY, value: 'auto' });
    await waitFor(() => expect(announcer()).toHaveTextContent('Behavior reset to defaults.'));
    // The backend leg announces in the Companion engine group's OWN announcer
    // (collapsed inside Advanced by default — expand to read it).
    fireEvent.click(screen.getByTestId('settings-advanced-trigger'));
    await waitFor(() =>
      expect(screen.getByTestId('settings-advanced-trigger')).toHaveAttribute(
        'aria-expanded',
        'true',
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId('companion-backend-announcer')).toHaveTextContent(
        'Companion backend set to Automatic. Applies the next time the companion engine starts.',
      ),
    );
    // All five restored ⇒ disabled again.
    await waitFor(() => expect(screen.getByTestId(GROUP_RESET_TESTID)).toBeDisabled());
  });

  it('awaits ONLY the differing setters — an at-default key is not rewritten', async () => {
    localStorage.setItem('Fredo_companion_send_during_reply', 'interrupt');
    localStorage.setItem('Fredo_companion_reply_leave_grace_ms', '5000');
    renderPanelWithInvoke(readyInvoke());
    const setSpy = vi.spyOn(settingsService, 'set');

    const reset = await screen.findByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeEnabled());
    fireEvent.click(reset);

    await waitFor(() => {
      expect(localStorage.getItem('Fredo_companion_send_during_reply')).toBe('queue');
      expect(localStorage.getItem('Fredo_companion_reply_leave_grace_ms')).toBe('2000');
    });
    // Visibility and idle were already at their defaults: NOT rewritten. The
    // provider's own `Fredo_companion_welcome_seen` write is filtered out.
    expect(behaviorWriteKeys(setSpy)).toEqual([
      'Fredo_companion_send_during_reply',
      'Fredo_companion_reply_leave_grace_ms',
    ]);
  });

  it('issues NO write when every key already sits at its default', async () => {
    renderPanelWithInvoke(readyInvoke());
    await screen.findByTestId('companion-controls');
    const setSpy = vi.spyOn(settingsService, 'set');

    const reset = screen.getByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeDisabled());
    fireEvent.click(reset);
    await act(async () => {});

    expect(behaviorWriteKeys(setSpy)).toEqual([]);
    expect(announcer()).toHaveTextContent('');
  });

  it('resets the backend leg alone when only the companion engine backend is non-default', async () => {
    localStorage.setItem(BACKEND_KEY, 'gpu');
    const invoke = vi.fn(readyInvoke());
    renderPanelWithInvoke(invoke);
    const setSpy = vi.spyOn(settingsService, 'set');

    const reset = await screen.findByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeEnabled());
    fireEvent.click(reset);

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('save_setting', { key: BACKEND_KEY, value: 'auto' });
      expect(localStorage.getItem(BACKEND_KEY)).toBe('auto');
    });
    // No in-group key was rewritten and the in-group announcer stayed silent.
    expect(behaviorWriteKeys(setSpy)).toEqual([]);
    await act(async () => {});
    expect(announcer()).toHaveTextContent('');
    // The engine group's own announcer carries the confirmed backend sentence.
    fireEvent.click(screen.getByTestId('settings-advanced-trigger'));
    await waitFor(() =>
      expect(screen.getByTestId('companion-backend-announcer')).toHaveTextContent(
        'Companion backend set to Automatic. Applies the next time the companion engine starts.',
      ),
    );
  });

  // ── Truthful write status (R-3.2 / R-3.3 — QA Q-7) ──────────────────────────

  it('the visibility toggle reports a lever-forced failure VERBATIM (tone alert + row error slot) and never the success copy', async () => {
    localStorage.setItem('Fredo_companion_visible', 'false');
    renderPanelWithInvoke(readyInvoke());
    await screen.findByTestId('companion-controls');

    const toggle = await screen.findByLabelText('Show Fredo Companion');
    await waitFor(() => expect(toggle).not.toBeChecked());
    writeLever(PROBE);

    fireEvent.click(toggle);

    await waitFor(() => expect(announcer()).toHaveTextContent(settingsWriteErrorText(PROBE)));
    expect(announcer()).toHaveAttribute('role', 'alert');
    expect(announcer()).toHaveAttribute('aria-live', 'assertive');
    expect(announcer()).not.toHaveTextContent('Show Fredo Companion set to on');
    // The initiating row's error slot carries the same text; only ONE row is
    // painted (the sibling rows are not attributed this outcome).
    const errorLines = screen.getAllByTestId('settings-setting-error');
    expect(errorLines).toHaveLength(1);
    expect(errorLines[0]).toHaveTextContent(settingsWriteErrorText(PROBE));
    // Nothing was written and the optimistic state did NOT move: the visibility
    // reset still renders (it renders only while `!isVisible`).
    expect(localStorage.getItem('Fredo_companion_visible')).toBe('false');
    expect(
      screen.getByRole('button', { name: 'Reset Show Fredo Companion to default' }),
    ).toBeInTheDocument();

    // Once the lever is cleared, a re-drive persists, reports the real result
    // with tone back to `status`, and clears the prior error.
    writeLever(null);
    fireEvent.change(screen.getByTestId('companion-send-during-reply'), {
      target: { value: 'interrupt' },
    });
    await waitFor(() =>
      expect(announcer()).toHaveTextContent(
        'Sending while Fredo is replying set to Interrupt and send now',
      ),
    );
    expect(announcer()).toHaveAttribute('role', 'status');
    await waitFor(() => {
      expect(localStorage.getItem('Fredo_companion_send_during_reply')).toBe('interrupt');
    });
    await waitFor(() => {
      expect(screen.queryByTestId('settings-setting-error')).toBeNull();
    });
  });

  it('surfaces a failed group reset in the row error slot and the region with tone="alert"', async () => {
    seedFourNonDefaults();
    renderPanelWithInvoke(readyInvoke());

    const reset = await screen.findByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeEnabled());
    writeLever(PROBE);
    fireEvent.click(reset);

    await waitFor(() => {
      expect(screen.getByTestId(GROUP_ERROR_TESTID)).toHaveTextContent(
        settingsWriteErrorText(PROBE),
      );
    });
    expect(announcer()).toHaveTextContent(settingsWriteErrorText(PROBE));
    expect(announcer()).toHaveAttribute('role', 'alert');
    expect(announcer()).not.toHaveTextContent('Behavior reset to defaults.');
    // Nothing was written: the keys keep their non-defaults and the reset stays
    // enabled (the optimistic state did not move).
    expect(localStorage.getItem('Fredo_companion_visible')).toBe('false');
    expect(localStorage.getItem('Fredo_companion_idle_timeout')).toBe('90');
    expect(localStorage.getItem('Fredo_companion_send_during_reply')).toBe('interrupt');
    expect(localStorage.getItem('Fredo_companion_reply_leave_grace_ms')).toBe('5000');
    expect(screen.getByTestId(GROUP_RESET_TESTID)).toBeEnabled();
  });

  // ── Source pins for the ST-3 contract (R-1.4 / R-3.2) ───────────────────────

  it('composes the group reset from the shipped primitives and never passes a confirmation prop', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/shared/components/companion/CompanionSettingsPanel.tsx'),
      'utf8',
    );
    expect(src).toContain('testId={BEHAVIOR_GROUP_RESET_TESTID}');
    expect(src).toContain("BEHAVIOR_GROUP_RESET_TESTID = 'companion-group-behavior-reset'");
    expect(src).toContain("BEHAVIOR_GROUP_RESET_ROW_LABEL = 'Behavior defaults'");
    expect(src).toContain(
      "'Restore visibility, auto-return, sending, reply hold-open and the companion engine backend to their defaults.'",
    );
    expect(src).toContain("BEHAVIOR_GROUP_RESET_LABEL = 'Reset Behavior to defaults'");
    expect(src).toContain(
      "BEHAVIOR_GROUP_RESET_FEEDBACK_TESTID = 'companion-group-behavior-reset-feedback'",
    );
    expect(src).toContain(
      "BEHAVIOR_GROUP_RESET_ERROR_TESTID = 'companion-group-behavior-reset-error'",
    );
    expect(src).toContain('variant="text"');
    // R-1.4 — no default reset is a destructive action: no SettingsResetButton
    // in this file passes a confirm/acknowledge prop, and no destructive dialog
    // is composed. (The prop-spelling regexes, not the bare words: the doc
    // comments NAME the forbidden props to explain why they are absent.)
    expect(src).not.toMatch(/confirmLabel\s*=/);
    expect(src).not.toMatch(/acknowledgeLabel\s*=/);
    expect(src).not.toMatch(/confirmMessage\s*=/);
    expect(src).not.toMatch(/<SettingsDestructiveConfirm/);
    // One controller for every Behavior write — every write routes through it.
    expect(src).toContain('useSettingsWrite');
    expect(src).toContain('runWrite(');
  });
});

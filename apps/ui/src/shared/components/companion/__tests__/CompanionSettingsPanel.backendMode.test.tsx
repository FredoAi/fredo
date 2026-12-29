/**
 * CompanionSettingsPanel — the AC-24 backend-mode control (Spec #3141 ST-6).
 *
 * Proves, without a Tauri host, every C-1 hook the plan ACCEPTED:
 *   - group root `data-testid="companion-backend-mode"`, a segmented RADIOGROUP
 *     (Chakra v3 `SegmentGroup`, never a `<select>` / `NativeSelect`),
 *     `aria-label="Companion backend"`,
 *     `aria-describedby` → `companion-backend-mode-help`
 *     (+ `companion-backend-mode-error` when the save error line renders);
 *   - item `value`s exactly `auto` / `gpu` / `cpu` and per-segment
 *     `data-testid="companion-backend-mode-{auto,gpu,cpu}"`;
 *   - the group's own polite region `data-testid="companion-backend-announcer"`;
 *   - the readout `data-testid="companion-backend-readout"` with `data-backend`
 *     / `data-mode`;
 *   - a selection persists under `llama_server_backend`; a REJECTED write reverts
 *     the control and renders the error line;
 *   - the control is PRESENT and OPERABLE in the not-ready state when the model
 *     files are installed (AC-25's ONLY recovery path) and ABSENT when they are
 *     missing.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider } from '@/shared/contexts/CompanionContext';
import {
  SETTINGS_SAVING_FEEDBACK,
  SETTINGS_WRITE_FAIL_GLOBAL,
} from '@/applications/settings/useSettingsWrite';
import {
  CompanionSettingsPanel,
  COMPANION_BACKEND_APPLIES_NEXT_START_COPY,
  COMPANION_BACKEND_HELP,
  COMPANION_BACKEND_LABEL,
  COMPANION_BACKEND_SAVE_ERROR_COPY,
  companionBackendReadoutValue,
} from '@/shared/components/companion/CompanionSettingsPanel';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import type {
  CompanionReadiness,
  LlamaServerStatus,
} from '@/shared/components/companion/companionReadiness';

const modelFilesInstalled: CompanionReadiness = {
  ready: true,
  prerequisites: [
    { id: 'modelFiles', state: 'installed', detail: 'ok', resolvedPath: 'C:\\models' },
  ],
};

const modelFilesMissing: CompanionReadiness = {
  ready: false,
  prerequisites: [
    { id: 'modelFiles', state: 'missing', detail: 'none', resolvedPath: null },
  ],
};

function status(overrides: Partial<LlamaServerStatus> = {}): LlamaServerStatus {
  return {
    running: true,
    healthy: true,
    port: null,
    pid: null,
    configPath: '',
    logPath: '',
    lastError: null,
    backendMode: 'auto',
    devices: [],
    backend: 'cpu',
    ...overrides,
  };
}

interface RenderOptions {
  readiness?: CompanionReadiness;
  engineStatus?: LlamaServerStatus;
  storedMode?: string | null;
  saveSetting?: (args: unknown) => Promise<unknown>;
  /**
   * #3495 R-2.2 hydrating clause — hold every `get_setting` on a never-resolving
   * promise so the backend read never settles (the panel's `mode` stays `null`).
   */
  holdGetSetting?: boolean;
}

function renderPanel(options: RenderOptions = {}) {
  const readiness = options.readiness ?? modelFilesInstalled;
  const engineStatus = options.engineStatus ?? status();
  const saveSetting = options.saveSetting ?? (async () => undefined);
  const invoke = vi.fn(async (command: string, args?: unknown) => {
    if (command === 'check_companion_readiness') return readiness;
    if (command === 'get_llama_server_status') return engineStatus;
    if (command === 'get_setting') {
      if (options.holdGetSetting) return new Promise<never>(() => {});
      return options.storedMode ?? null;
    }
    if (command === 'save_setting') return saveSetting(args);
    return undefined;
  });
  adapterBridge.setInvoke(invoke);
  adapterBridge.setListen(async () => () => {});
  const utils = renderWithChakra(
    <CompanionProvider>
      <CompanionSettingsPanel />
    </CompanionProvider>,
  );
  return { ...utils, invoke };
}

/**
 * #3495 — the engine group now lives inside the collapsed-by-default Advanced
 * disclosure, so every test that reads a backend hook must expand it first (the
 * primitive keeps collapsed content `hidden`, and role queries skip hidden
 * subtrees).
 */
async function expandAdvanced(): Promise<void> {
  fireEvent.click(await screen.findByTestId('settings-advanced-trigger'));
  await waitFor(() => {
    expect(screen.getByTestId('settings-advanced-trigger')).toHaveAttribute('aria-expanded', 'true');
  });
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
  adapterBridge.setListen(undefined as never);
});

describe('#3141 ST-6 — AC-24 backend-mode control hooks (C-1)', () => {
  it('renders a segmented radiogroup with the frozen hooks, copy and item values', async () => {
    renderPanel();
    await expandAdvanced();

    const group = await screen.findByTestId('companion-backend-mode');
    // A radiogroup — NOT a `<select>`, NOT a NativeSelect.
    expect(group).toHaveAttribute('role', 'radiogroup');
    expect(group.tagName).not.toBe('SELECT');
    expect(screen.queryByTestId('companion-backend-mode')?.querySelector('select')).toBeNull();

    expect(group).toHaveAttribute('aria-label', 'Companion backend');
    expect(group).toHaveAttribute('aria-describedby', 'companion-backend-mode-help');

    // The help text carries the exact accepted copy under the frozen id.
    const help = document.getElementById('companion-backend-mode-help');
    expect(help).not.toBeNull();
    expect(help).toHaveTextContent(COMPANION_BACKEND_HELP);
    expect(COMPANION_BACKEND_HELP).toContain(
      'Changes apply the next time the companion engine starts.',
    );
    expect(COMPANION_BACKEND_LABEL).toBe('Companion backend');

    // Per-segment hooks, each a real radio input with the wire value.
    for (const value of ['auto', 'gpu', 'cpu'] as const) {
      const item = screen.getByTestId(`companion-backend-mode-${value}`);
      expect(item).toBeInTheDocument();
      const radio = within(item).getByRole('radio');
      expect(radio).toHaveAttribute('value', value);
      expect(radio).not.toBeDisabled();
    }

    // Group-level polite live region.
    const announcer = screen.getByTestId('companion-backend-announcer');
    expect(announcer).toHaveAttribute('role', 'status');
    expect(announcer).toHaveAttribute('aria-live', 'polite');
  });

  it('renders the readout with data-backend / data-mode from the status probe', async () => {
    renderPanel({
      engineStatus: status({
        backend: 'gpu',
        devices: [
          {
            name: 'CUDA0',
            description: 'NVIDIA GeForce RTX 4070',
            deviceType: 'gpu',
            memoryFreeBytes: 1,
            memoryTotalBytes: 2,
          },
        ],
      }),
      storedMode: 'auto',
    });
    await expandAdvanced();

    const readout = await screen.findByTestId('companion-backend-readout');
    await waitFor(() => {
      expect(readout).toHaveAttribute('data-backend', 'gpu');
      expect(readout).toHaveAttribute('data-mode', 'auto');
    });
    expect(readout).toHaveTextContent('Running on');
    expect(readout).toHaveTextContent(
      'GPU — NVIDIA GeForce RTX 4070 (CUDA0)',
    );
  });

  it('shows `Not running` (never a fabricated backend) when no engine is loaded', async () => {
    renderPanel({
      engineStatus: status({ running: false, healthy: false, backend: undefined, devices: [] }),
    });
    await expandAdvanced();

    const readout = await screen.findByTestId('companion-backend-readout');
    await waitFor(() => {
      expect(readout).toHaveAttribute('data-backend', 'none');
    });
    expect(readout).toHaveTextContent('Not running');
    expect(readout).not.toHaveTextContent('GPU');
  });

  it('persists a selection under `llama_server_backend` and announces it politely', async () => {
    const { invoke } = renderPanel({ storedMode: 'auto' });
    await expandAdvanced();

    const group = await screen.findByTestId('companion-backend-mode');
    await waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'Automatic' })).toBeChecked();
    });

    fireEvent.click(screen.getByTestId('companion-backend-mode-cpu'));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('save_setting', {
        key: 'llama_server_backend',
        value: 'cpu',
      });
    });
    expect(screen.getByTestId('companion-backend-announcer')).toHaveTextContent(
      'Companion backend set to CPU. Applies the next time the companion engine starts.',
    );
  });

  it('reverts the selection and renders the described error line when the write is rejected', async () => {
    const { invoke } = renderPanel({
      storedMode: 'auto',
      saveSetting: async () => {
        throw new Error('disk full');
      },
    });
    await expandAdvanced();

    const group = await screen.findByTestId('companion-backend-mode');
    await waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'Automatic' })).toBeChecked();
    });

    fireEvent.click(screen.getByTestId('companion-backend-mode-gpu'));

    // The save-error line carries the frozen id (the second aria-describedby
    // target); the group's polite region announces the same sentence.
    const errorLine = await waitFor(() => {
      const element = document.getElementById('companion-backend-mode-error');
      expect(element).not.toBeNull();
      return element as HTMLElement;
    });
    expect(errorLine).toHaveTextContent(COMPANION_BACKEND_SAVE_ERROR_COPY);
    // The control reverts to the last persisted value and gains the second
    // aria-describedby target.
    await waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'Automatic' })).toBeChecked();
    });
    expect(group).toHaveAttribute(
      'aria-describedby',
      'companion-backend-mode-help companion-backend-mode-error',
    );
    expect(invoke).toHaveBeenCalledWith('save_setting', {
      key: 'llama_server_backend',
      value: 'gpu',
    });
    // Spec #3556 R-3.2 / R-3.5 — the failure branch announces ONLY the frozen
    // error copy (never the optimistic success sentence), with tone="alert".
    const announcer = screen.getByTestId('companion-backend-announcer');
    await waitFor(() => expect(announcer).toHaveTextContent(COMPANION_BACKEND_SAVE_ERROR_COPY));
    expect(announcer).toHaveAttribute('role', 'alert');
    expect(announcer).not.toHaveTextContent('Companion backend set to GPU.');
    expect(announcer).not.toHaveTextContent('Applies the next time the companion engine starts.');
  });

  it('PRESENT and operable in the not-ready state when the model files are installed', async () => {
    renderPanel({
      readiness: modelFilesInstalled,
      engineStatus: status({
        running: false,
        healthy: false,
        backend: undefined,
        devices: [],
        lastError: 'no usable GPU',
        lastErrorCode: 'gpuUnavailable',
      }),
      storedMode: 'gpu',
    });

    // Not ready (engine failed) ⇒ the wizard is shown…
    await waitFor(() => {
      expect(screen.getByTestId('companion-setup-wizard')).toBeInTheDocument();
    });
    // …AND the engine group is reachable there for AC-25's recovery, inside the
    // collapsed-by-default Advanced disclosure.
    await expandAdvanced();
    const group = await screen.findByTestId('companion-backend-mode');
    expect(group).not.toBeDisabled();
    expect(group).not.toHaveAttribute('aria-busy');
    fireEvent.click(screen.getByTestId('companion-backend-mode-cpu'));
    await waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'CPU' })).toBeChecked();
    });
  });

  it('ABSENT in the not-ready state when the model files are missing', async () => {
    renderPanel({ readiness: modelFilesMissing });

    await waitFor(() => {
      expect(screen.getByTestId('companion-setup-wizard')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('companion-backend-mode')).toBeNull();
    expect(screen.queryByTestId('companion-backend-readout')).toBeNull();
    // The recovery disclosure itself is not rendered while the model files are missing.
    expect(screen.queryByTestId('settings-advanced-disclosure')).toBeNull();
  });

  it('renders in the READY branch too (one render site, both branches)', async () => {
    renderPanel();
    await screen.findByTestId('companion-controls');
    await expandAdvanced();
    expect(screen.getByTestId('companion-backend-mode')).toBeInTheDocument();
    expect(screen.getByTestId('companion-backend-readout')).toBeInTheDocument();
  });
});

// ── #3495 ST-1-RESET-FOCUS — the engine reset's focus frame-contract ──────────
// R-2.6: the reset trigger unmounts the instant the value returns to `auto`, so
// focus must move to the radiogroup root (tabIndex=-1) — never `document.body`.
// The four Behavior resets are pinned in `CompanionSettingsPanel.test.tsx`.
// Mutation: delete the `focusRowControl(...)` call in `handleResetMode` →
// `document.activeElement === document.body`.

describe('#3495 ST-1-RESET-FOCUS — the engine reset moves focus to the radiogroup root', () => {
  it('Companion backend reset writes `auto`, announces, unmounts the trigger and focuses the radiogroup', async () => {
    const { invoke } = renderPanel({ storedMode: 'gpu' });
    await expandAdvanced();

    const reset = await screen.findByRole('button', {
      name: 'Reset Companion backend to default',
    });
    fireEvent.click(reset);

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('companion-backend-mode'));
    });
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('save_setting', {
        key: 'llama_server_backend',
        value: 'auto',
      });
    });
    expect(screen.getByTestId('companion-backend-announcer')).toHaveTextContent(
      'Companion backend set to Automatic. Applies the next time the companion engine starts.',
    );
    expect(
      screen.queryByRole('button', { name: 'Reset Companion backend to default' }),
    ).toBeNull();
  });
});

// ── #3495 R-2.2 — the three narrower clauses the seam round could not read ────
// The R-2.2 QA row's narrower clauses (invoke count exactly one; the engine-running
// pending note; the hydrating `aria-busy="true"` + readout Skeleton) were named as
// suite-coverage gaps. Each arm carries its own reddening mutation in-line.

describe('#3495 R-2.2 — invoke-count / pending-note / hydrating clauses', () => {
  it('writes exactly one save_setting for the backend key on a resolved selection', async () => {
    const { invoke } = renderPanel({ storedMode: 'auto' });
    await expandAdvanced();

    const group = await screen.findByTestId('companion-backend-mode');
    await waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'Automatic' })).toBeChecked();
    });

    fireEvent.click(screen.getByTestId('companion-backend-mode-cpu'));
    await waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'CPU' })).toBeChecked();
    });

    // Scoped to the backend key (the provider's own `welcome_seen` write is a
    // different `save_setting` call, out of this clause's population).
    const backendWrites = invoke.mock.calls.filter(
      ([command, args]) =>
        command === 'save_setting' &&
        (args as { key?: string } | undefined)?.key === 'llama_server_backend',
    );
    // Mutation: a second write (e.g. one write per render, or an unguarded
    // duplicate) makes this length 2 → reddens.
    expect(backendWrites).toHaveLength(1);
    expect(backendWrites[0]).toEqual([
      'save_setting',
      { key: 'llama_server_backend', value: 'cpu' },
    ]);
  });

  it('renders the applies-next-start note while pending, announces Saving… (never the success sentence) and confirms only AFTER save_setting resolves', async () => {
    let releaseSettingWrite!: () => void;
    const gate = new Promise<void>((resolveGate) => {
      releaseSettingWrite = resolveGate;
    });
    renderPanel({
      storedMode: 'auto',
      engineStatus: status({ running: true, healthy: true, backend: 'cpu' }),
      saveSetting: async () => {
        await gate;
        return undefined;
      },
    });
    await expandAdvanced();

    const group = await screen.findByTestId('companion-backend-mode');
    await waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'Automatic' })).toBeChecked();
    });

    fireEvent.click(screen.getByTestId('companion-backend-mode-cpu'));

    // Mutation: drop the `saveState === 'pending' && engineRunning` guard on the
    // pending note → the copy is absent.
    await waitFor(() => {
      expect(screen.getByText(COMPANION_BACKEND_APPLIES_NEXT_START_COPY)).toBeInTheDocument();
    });
    // Spec #3556 R-3.2 / R-3.5 — the success sentence moved AFTER resolve: while
    // the write is in flight the region reads `Saving…` and NEVER the optimistic
    // success copy.
    const announcer = () => screen.getByTestId('companion-backend-announcer');
    await waitFor(() => expect(announcer()).toHaveTextContent(SETTINGS_SAVING_FEEDBACK));
    expect(announcer()).not.toHaveTextContent('Companion backend set to CPU.');
    expect(announcer()).not.toHaveTextContent('Applies the next time the companion engine starts.');

    await act(async () => {
      releaseSettingWrite();
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(announcer()).toHaveTextContent(
        'Companion backend set to CPU. Applies the next time the companion engine starts.',
      ),
    );
    expect(announcer()).toHaveAttribute('role', 'status');
  });

  it('renders the hydrating aria-busy + readout Skeleton before the stored mode resolves', async () => {
    renderPanel({ holdGetSetting: true });
    await expandAdvanced();

    const group = await screen.findByTestId('companion-backend-mode');
    // Mutation: drop `aria-busy={hydrating || undefined}` → the attribute is absent.
    expect(group).toHaveAttribute('aria-busy', 'true');

    // Mutation: render the readout instead of the hydrating Skeleton → the
    // `data-backend` / `data-mode` attributes appear on the readout slot.
    const readout = screen.getByTestId('companion-backend-readout');
    expect(readout).not.toHaveAttribute('data-backend');
    expect(readout).not.toHaveAttribute('data-mode');
  });
});

// ── Spec #3556 ST-3 — truthful backend write timing, the forced-failure lever
//    and the Behavior group reset's backend leg ───────────────────────────────

describe('CompanionSettingsPanel — #3556 ST-3 backend timing, lever and group-reset leg', () => {
  const PROBE = 'forced settings write failure probe-3556';
  const writeLever = (value: string | null): void => {
    const w = window as unknown as Record<string, unknown>;
    if (value === null) delete w[SETTINGS_WRITE_FAIL_GLOBAL];
    else w[SETTINGS_WRITE_FAIL_GLOBAL] = value;
  };

  it('reads the forced-failure lever per write: settles { ok: false } WITHOUT invoking save_setting, reverts the selection, reports only the frozen error copy', async () => {
    writeLever(PROBE);
    const { invoke } = renderPanel({ storedMode: 'auto' });
    await expandAdvanced();

    const group = await screen.findByTestId('companion-backend-mode');
    await waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'Automatic' })).toBeChecked();
    });

    fireEvent.click(screen.getByTestId('companion-backend-mode-cpu'));

    // The error line + the announcer carry ONLY the frozen error copy — never
    // the optimistic success sentence and never the probe (the lever settles the
    // write result; the backend failure copy is the announced outcome, R-3.3/R-3.5).
    const errorLine = await waitFor(() => {
      const element = document.getElementById('companion-backend-mode-error');
      expect(element).not.toBeNull();
      return element as HTMLElement;
    });
    expect(errorLine).toHaveTextContent(COMPANION_BACKEND_SAVE_ERROR_COPY);
    const announcer = screen.getByTestId('companion-backend-announcer');
    expect(announcer).toHaveTextContent(COMPANION_BACKEND_SAVE_ERROR_COPY);
    expect(announcer).toHaveAttribute('role', 'alert');
    expect(announcer).not.toHaveTextContent('Companion backend set to CPU.');
    // The painted selection reverted to the last persisted mode.
    await waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'Automatic' })).toBeChecked();
    });
    // The lever short-circuited BEFORE the IPC — save_setting was NEVER invoked
    // for the backend key.
    const backendWrites = invoke.mock.calls.filter(
      ([command, args]) =>
        command === 'save_setting' &&
        (args as { key?: string } | undefined)?.key === 'llama_server_backend',
    );
    expect(backendWrites).toEqual([]);
    // Nothing was persisted (no localStorage mirror either).
    expect(localStorage.getItem('llama_server_backend')).toBeNull();

    // Clearing the lever lets a re-drive persist and report the confirmed sentence.
    writeLever(null);
    fireEvent.click(screen.getByTestId('companion-backend-mode-cpu'));
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('save_setting', {
        key: 'llama_server_backend',
        value: 'cpu',
      });
    });
    await waitFor(() =>
      expect(screen.getByTestId('companion-backend-announcer')).toHaveTextContent(
        'Companion backend set to CPU. Applies the next time the companion engine starts.',
      ),
    );
    expect(screen.getByTestId('companion-backend-announcer')).toHaveAttribute('role', 'status');
    await waitFor(() => {
      expect(document.getElementById('companion-backend-mode-error')).toBeNull();
    });
  });

  it('the Behavior group reset writes the backend leg through the same direct save_setting path when the mode differed', async () => {
    const { invoke } = renderPanel({ storedMode: 'gpu' });
    await screen.findByTestId('companion-controls');

    const reset = await screen.findByTestId('companion-group-behavior-reset');
    await waitFor(() => expect(reset).toBeEnabled());
    fireEvent.click(reset);

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('save_setting', {
        key: 'llama_server_backend',
        value: 'auto',
      });
    });
    // The engine group is collapsed by default; expanding it reads the group's
    // own announcer, which carries the confirmed backend sentence.
    await expandAdvanced();
    await waitFor(() =>
      expect(screen.getByTestId('companion-backend-announcer')).toHaveTextContent(
        'Companion backend set to Automatic. Applies the next time the companion engine starts.',
      ),
    );
    expect(localStorage.getItem('llama_server_backend')).toBe('auto');
  });
});

// ── Pure derivation + token pins ─────────────────────────────────────────────

describe('#3141 ST-6 — backend readout composition + token discipline', () => {
  const source = readFileSync(
    resolve(process.cwd(), 'src/shared/components/companion/CompanionSettingsPanel.tsx'),
    'utf8',
  );

  it('composes the readout from the ggml word + description + device names', () => {
    expect(companionBackendReadoutValue('cpu', [])).toBe('CPU');
    // A CPU device literally named `CPU` is NOT repeated.
    expect(
      companionBackendReadoutValue('cpu', [
        {
          name: 'CPU',
          description: '',
          deviceType: 'cpu',
          memoryFreeBytes: 0,
          memoryTotalBytes: 0,
        },
      ]),
    ).toBe('CPU');
    expect(
      companionBackendReadoutValue('integratedGpu', [
        {
          name: 'Vulkan0',
          description: 'Intel Iris Xe',
          deviceType: 'integratedGpu',
          memoryFreeBytes: 0,
          memoryTotalBytes: 0,
        },
      ]),
    ).toBe('Integrated GPU — Intel Iris Xe (Vulkan0)');
    expect(companionBackendReadoutValue('accel', [])).toBe('Accelerator');
    expect(companionBackendReadoutValue('meta', [])).toBe('Meta device');
  });

  it('uses SegmentGroup (never a select / NativeSelect) and drives colors from tokens', () => {
    expect(source).toContain('SegmentGroup.Root');
    expect(source).toContain('SegmentGroup.ItemHiddenInput');
    expect(source).not.toMatch(/<NativeSelect|NativeSelect\./);
    // The backend control is NOT a select input (the send-during-reply row keeps
    // `chakra.select`, so the assertion is scoped to the engine group).
    const engineGroup = source.slice(
      source.indexOf('const CompanionEngineGroup'),
      source.indexOf('// ── Idle auto-return control'),
    );
    expect(engineGroup).not.toContain('chakra.select');
    expect(engineGroup).not.toContain('<option');
    // Token discipline: no alpha-append onto a var(), no hardcoded hex/rgba
    // (a `#` only ever appears in prose references such as "Spec #3141" here).
    expect(source).not.toMatch(/var\(--[a-z0-9-]+\)[0-9a-fA-F]{2}/);
    expect(source).not.toMatch(/(?:bg|color|borderColor|fill|stroke|outline)=["']#/);
    expect(source).not.toMatch(/bg=["']rgba?\(/);
    // #3495 — the engine row's selected-indicator fill is a semantic token; the
    // panel no longer carries a local `tint()` call (its alpha flows through the
    // shared primitives), so the token assertion replaces the old `tint(` pin.
    expect(source).toContain('accent.tint');
  });
});

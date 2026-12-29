/**
 * VoiceInputSettings — #2914 ST-3 unit contract (the single model-audio mode).
 *
 * Proves the reduced settings group without a Tauri host:
 *   • AC1 (negative) — the group has NO speech-handling selector (and therefore
 *     no `Local transcription` option), NO STT model row / download / re-check /
 *     progress / location, NO engine-status line and NO autosend toggle: no
 *     affordance selects, installs or repairs a local on-device engine;
 *   • C1 — the master enable switch (frozen `aria-label="Enable voice input"`,
 *     label `Hold Space to dictate`, help id `companion-voice-enable-help`,
 *     DEFAULT OFF) persists `Fredo_companion_voice_enabled` and, on OFF while a
 *     session is live, stops the session + releases the mic (R-1.1 / DR-2);
 *   • R-4 — the model-audio capability row renders UNCONDITIONALLY, derives its
 *     sentence/actions from the backend verdict (never a raw IPC string), offers
 *     NO local fallback, and `Try again` / `Change model` behave;
 *   • C3 — the `chakra.select` device selector (never `NativeSelect`) with
 *     System-default + enumerated devices, the checking / no-device / vanished /
 *     permission-denied sub-states + Re-scan, persisted
 *     `Fredo_companion_voice_device_id`, and NO silent switch for a vanished
 *     selection (R-3.2 / R-5.1 / AC4);
 *   • DR-10 — one persistent polite live region for settings state changes;
 *   • DR-12 — token-first / shared-primitive source pins (no `var(--x)NN`
 *     alpha-append, `tint()` for every alpha, unit-string geometry, the shipped
 *     #3471 `SettingsSectionGroup`/`SettingsSettingRow`/`SettingsStatusRegion`
 *     composition, `selectRecipeWith` on the device select) + AC1 source absence
 *     pins.
 *
 * #3495 ST-2 rebuild: the group is rebuilt onto the shared Settings section
 * design language (`SettingsSectionGroup` `companion-group-voice-input` +
 * `SettingsSettingRow` rows + `SettingsResetButton` per-control resets +
 * `SettingsStatusRegion`), preserving every capability/state assertion. Only the
 * source-vocabulary pins (DR-12) and the group/reset structure assertions change;
 * the capability, state-sentence and persistence assertions are unchanged.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  CompanionProvider,
  VOICE_ENABLED_SETTING_KEY,
  VOICE_DEVICE_ID_SETTING_KEY,
} from '@/shared/contexts/CompanionContext';
import {
  VoiceInputSettings,
  deriveDeviceRowView,
  voiceErrorCopyFor,
} from '@/shared/components/companion/VoiceInputSettings';
import type { VoiceInputSettingsProps } from '@/shared/components/companion/VoiceInputSettings';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { settingsService } from '@/applications/settings';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_SAVING_FEEDBACK,
  SETTINGS_WRITE_FAIL_GLOBAL,
  settingsWriteErrorText,
} from '@/applications/settings/useSettingsWrite';
import { deriveSttDeviceProbe } from '@/shared/components/companion/companionReadiness';
import type { SttDeviceProbe } from '@/shared/components/companion/companionReadiness';

// ── #2882 ST-7 pinned copy (R-7); re-pointed by #2914 ST-8 (one model-audio path) ──
const VOICE_ENABLE_LABEL = 'Hold Space to dictate';
const VOICE_ENABLE_HELP_TEXT =
  'In the launcher search bar, hold Space to dictate (the bar must be empty); release and the ' +
  'recording is handed to Fredo’s locally-managed model — no transcript is shown, and Fredo’s ' +
  'reply appears in the normal conversation surface. Ctrl+Space only brings the search bar ' +
  'forward; it never starts dictation. Speech is captured and understood on this machine — ' +
  'nothing leaves it.';
const VOICE_DISABLED_ERROR_TEXT =
  'Voice input is off. Turn on “Hold Space to dictate” above, then hold Space in the launcher search bar.';

function deviceProbe(overrides: Partial<SttDeviceProbe> = {}): SttDeviceProbe {
  return {
    state: 'devices',
    devices: [
      { id: 'Microphone (USB)', name: 'Microphone (USB)', isDefault: true },
      { id: 'Iriun Webcam', name: 'Iriun Webcam', isDefault: false },
    ],
    selectedId: null,
    code: null,
    ...overrides,
  };
}

// ── Listen mock (drives the app-global stt:* stream) ─────────────────────────

let listenHandlers = new Map<string, Array<(payload: unknown) => void>>();

function installListenMock(): void {
  listenHandlers = new Map();
  adapterBridge.setListen(async <T,>(event: string, handler: (payload: T) => void) => {
    const list = listenHandlers.get(event) ?? [];
    list.push(handler as (payload: unknown) => void);
    listenHandlers.set(event, list);
    return () => {};
  });
}

function emitEvent(event: string, payload: unknown): void {
  for (const handler of listenHandlers.get(event) ?? []) handler(payload);
}

function renderSettings(overrides: Partial<VoiceInputSettingsProps> = {}) {
  const props: VoiceInputSettingsProps = {
    sttDevices: deviceProbe(),
    onRescanDevices: vi.fn(),
    ...overrides,
  };
  const utils = renderWithChakra(
    <CompanionProvider>
      <VoiceInputSettings {...props} />
    </CompanionProvider>,
  );
  return { ...utils, props };
}

/** The backend capability probe used by the model-audio row. */
const installCapability = (result: unknown) => {
  adapterBridge.setInvoke((async (command: string) =>
    command === 'stt_audio_capability' ? result : undefined) as never);
};

beforeEach(() => {
  localStorage.clear();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  adapterBridge.setInvoke(async () => undefined);
  installListenMock();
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

// ── Pure derivations ─────────────────────────────────────────────────────────

describe('VoiceInputSettings — pure derivations (#2914 ST-3)', () => {
  it('curates the error copy (never a raw IPC string) with no local fallback', () => {
    expect(voiceErrorCopyFor('permissionDenied')).toMatch(/Windows Settings/);
    expect(voiceErrorCopyFor('noDevice')).toMatch(/Connect a microphone/);
    expect(voiceErrorCopyFor(null)).toMatch(/unexpected problem/);
    // #2882 ST-7 retained (G-125): the `disabled` copy points at the enable label
    // and never names Ctrl+Space as the dictation shortcut.
    expect(voiceErrorCopyFor('disabled')).toBe(VOICE_DISABLED_ERROR_TEXT);
    expect(voiceErrorCopyFor('disabled')).not.toMatch(/Ctrl\+Space/);
    // #2914 ST-3 (R-3): the model-audio copy never offers the removed local path.
    expect(voiceErrorCopyFor('modelAudioUnsupported')).not.toMatch(/Local transcription/);
    expect(voiceErrorCopyFor('modelAudioUnavailable')).not.toMatch(/Local transcription/);
    expect(voiceErrorCopyFor('modelAudioUnsupported')).toMatch(/install a model with audio support/i);
  });

  it('derives the device sub-states (vanished is never a silent switch)', () => {
    const vanished = deriveDeviceRowView({
      probe: deviceProbe({ state: 'vanished', selectedId: 'Gone' }),
      selectedId: 'Gone',
      deviceCount: 2,
    });
    expect(vanished.state).toBe('vanished');
    expect(vanished.warning).toBe(true);
    expect(vanished.help).toMatch(/never switches devices/i);
    // A persisted id absent from the enumeration is vanished even when the probe
    // still reports `devices` — derivable from the persisted context value.
    expect(
      deriveDeviceRowView({
        probe: deviceProbe(),
        selectedId: 'Gone',
        deviceCount: 2,
      }).state,
    ).toBe('vanished');
    expect(
      deriveDeviceRowView({
        probe: deviceProbe({ state: 'no-device', devices: [] }),
        selectedId: null,
        deviceCount: 0,
      }).state,
    ).toBe('no-device');
    expect(
      deriveDeviceRowView({
        probe: deviceProbe({ state: 'permissionDenied' }),
        selectedId: null,
        deviceCount: 2,
      }).state,
    ).toBe('permission-denied');
  });

  it('derives `unavailable` for a null/malformed probe (fail-closed, never `no-device`)', () => {
    // #3495 ST-2-GAP: the device-probe fail-closed rule had no seam receipt.
    // Mutation that reddens this: return `no-device` for a null/malformed result
    // — the fail-closed rule is lost and the arm reads `no-device`.
    expect(deriveSttDeviceProbe({ checking: false, result: null }).state).toBe('unavailable');
    expect(
      deriveSttDeviceProbe({ checking: false, result: { devices: undefined } as never }).state,
    ).toBe('unavailable');
  });
});

// ── AC1 — the group has NO local-mode affordance ─────────────────────────────

describe('VoiceInputSettings — AC1 no local-mode affordance (#2914 ST-3)', () => {
  it('renders exactly the retained controls and NONE of the removed local affordances', () => {
    renderSettings();

    // REMOVED (AC1): the speech-handling selector, the STT model row, the
    // engine-status line and the autosend toggle.
    expect(screen.queryByTestId('companion-voice-handling-row')).toBeNull();
    expect(screen.queryByTestId('companion-voice-handling-select')).toBeNull();
    expect(screen.queryByTestId('companion-voice-handling-help')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-row')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-status')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-download')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-recheck')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-progress')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-location')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-audio-use-local')).toBeNull();
    expect(screen.queryByTestId('companion-voice-engine-status')).toBeNull();
    expect(screen.queryByTestId('companion-voice-autosend')).toBeNull();

    // No option selects local transcription; no engine name is shown.
    expect(screen.queryByRole('option', { name: 'Local transcription' })).toBeNull();
    expect(screen.queryByText(/Streaming Zipformer/)).toBeNull();
    expect(screen.queryByText('Send transcripts automatically')).toBeNull();

    // RETAINED: enable toggle + model-audio row + device select + announcer.
    expect(screen.getByLabelText('Enable voice input')).toBeInTheDocument();
    expect(screen.getByTestId('companion-voice-model-audio-row')).toBeInTheDocument();
    expect(screen.getByTestId('companion-voice-device-select')).toBeInTheDocument();
    expect(screen.getByTestId('companion-voice-settings-announcer')).toBeInTheDocument();
  });
});

// ── C1 — master enable (R-1.1 / DR-2) ────────────────────────────────────────

describe('VoiceInputSettings — C1 enable switch (#2914 ST-3)', () => {
  it('renders the pinned label + help and defaults OFF (opt-in)', async () => {
    renderSettings();

    expect(screen.getByText(VOICE_ENABLE_LABEL)).toBeInTheDocument();
    expect(screen.queryByText('Dictate with Ctrl+Space')).toBeNull();
    const help = screen.getByText(VOICE_ENABLE_HELP_TEXT);
    expect(help).toBeInTheDocument();
    expect(help).toHaveAttribute('id', 'companion-voice-enable-help');
    const toggle = screen.getByLabelText('Enable voice input');
    expect(toggle).not.toBeChecked();
    expect(localStorage.getItem(VOICE_ENABLED_SETTING_KEY)).toBeNull();

    fireEvent.click(toggle);

    expect(toggle).toBeChecked();
    await waitFor(() => {
      expect(localStorage.getItem(VOICE_ENABLED_SETTING_KEY)).toBe('true');
    });
  });

  it('toggling OFF while listening stops the session and releases the mic', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    const invoke = vi.fn(async () => undefined);
    adapterBridge.setInvoke(invoke);

    renderSettings();

    const toggle = await screen.findByLabelText('Enable voice input');
    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
    // Wait for the stt:state subscription to register, then make the session live.
    await waitFor(() => {
      expect(listenHandlers.get('stt:state')?.length ?? 0).toBeGreaterThan(0);
    });
    await act(async () => {
      emitEvent('stt:state', { listening: true, code: null, detail: null, origin: 'launcher' });
    });

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('stt_stop', undefined);
    });
    expect(toggle).not.toBeChecked();
  });
});

// ── R-4 — model audio status (unconditional) ─────────────────────────────────

describe('VoiceInputSettings — R-4 model audio status (#2914 ST-3)', () => {
  const capabilityRow = () => screen.getByTestId('companion-voice-model-audio-row');
  const capabilityStatus = () => screen.getByTestId('companion-voice-model-audio-status');

  it('renders UNCONDITIONALLY with a fail-closed unknown verdict while voice is off', () => {
    renderSettings();
    expect(capabilityRow()).toHaveAttribute('data-state', 'unknown');
    expect(capabilityStatus()).toHaveTextContent("Can't check audio support right now.");
    expect(screen.getByTestId('companion-voice-model-audio-retry')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-voice-model-audio-use-local')).toBeNull();
  });

  it('renders even with a stale `local` handling value persisted (single mode, R-4)', async () => {
    localStorage.setItem('Fredo_companion_voice_handling', 'local');
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    installCapability({
      state: 'ready',
      model: 'Gemma-4-E2B',
      limitMs: null,
      code: null,
      detail: null,
    });
    renderSettings();
    await waitFor(() => expect(capabilityRow()).toHaveAttribute('data-state', 'ready'));
  });

  it('checking: renders the in-flight sentence and no action', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    // A capability probe that never settles keeps the UI-side `checking` state
    // observable.
    adapterBridge.setInvoke((async (command: string) => {
      if (command === 'stt_audio_capability') return new Promise(() => {});
      return undefined;
    }) as never);
    renderSettings();
    await waitFor(() => expect(capabilityRow()).toHaveAttribute('data-state', 'checking'));
    expect(capabilityStatus()).toHaveTextContent(
      "Checking the companion model's audio support…",
    );
    expect(screen.queryByTestId('companion-voice-model-audio-use-local')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-audio-change-model')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-audio-retry')).toBeNull();
  });

  it('ready: names the reported model and offers no action', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    installCapability({
      state: 'ready',
      model: 'Gemma-4-E2B',
      limitMs: null,
      code: null,
      detail: null,
    });
    renderSettings();
    await waitFor(() => expect(capabilityRow()).toHaveAttribute('data-state', 'ready'));
    expect(capabilityStatus()).toHaveTextContent(
      'Gemma-4-E2B can interpret audio. Recordings stay on this machine.',
    );
    expect(screen.queryByTestId('companion-voice-model-audio-use-local')).toBeNull();
    expect(screen.queryByTestId('companion-voice-model-audio-retry')).toBeNull();
  });

  it('unsupported: warns and offers Change model (never a local fallback)', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    installCapability({
      state: 'unsupported',
      model: 'Gemma-4-E2B',
      limitMs: null,
      code: 'modelAudioUnsupported',
      detail: 'HTTP 400: unsupported content part',
    });
    renderSettings();
    await waitFor(() => expect(capabilityRow()).toHaveAttribute('data-state', 'unsupported'));
    expect(capabilityStatus()).toHaveTextContent(
      "The installed companion model can't interpret audio. Recordings won't be sent.",
    );
    // The raw backend detail is demoted, never the primary sentence.
    expect(capabilityRow()).toHaveTextContent(/Technical details: HTTP 400/);
    // No local-mode action survives; `Change model` is the reachable remediation.
    expect(screen.queryByTestId('companion-voice-model-audio-use-local')).toBeNull();
    const changeModel = screen.getByTestId('companion-voice-model-audio-change-model');
    expect(changeModel).toHaveTextContent('Change model');
    fireEvent.click(changeModel);
    expect(screen.getByTestId('companion-voice-settings-announcer')).toHaveTextContent(
      'Install a companion model with audio support from Companion setup.',
    );
  });

  it('server-unavailable: warns and Try again re-probes + announces', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    const invoke = vi.fn(async (command: string) =>
      command === 'stt_audio_capability'
        ? {
            state: 'serverUnavailable',
            model: null,
            limitMs: null,
            code: 'modelAudioUnavailable',
            detail: 'connection refused',
          }
        : undefined,
    );
    adapterBridge.setInvoke(invoke as never);
    renderSettings();
    await waitFor(() =>
      expect(capabilityRow()).toHaveAttribute('data-state', 'server-unavailable'),
    );
    expect(capabilityStatus()).toHaveTextContent(
      "The companion engine isn't running, so Fredo can't interpret audio.",
    );
    expect(screen.queryByTestId('companion-voice-model-audio-use-local')).toBeNull();

    const probes = () =>
      invoke.mock.calls.filter((call) => call[0] === 'stt_audio_capability').length;
    const before = probes();
    fireEvent.click(screen.getByTestId('companion-voice-model-audio-retry'));
    await waitFor(() => {
      expect(probes()).toBeGreaterThan(before);
    });
    expect(screen.getByTestId('companion-voice-settings-announcer')).toHaveTextContent(
      "Checking the companion model's audio support again.",
    );
  });

  it('unknown: fail-closed copy + Try again + the demoted detail', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    installCapability({
      state: 'unknown',
      model: null,
      limitMs: null,
      code: null,
      detail: 'HTTP 500',
    });
    renderSettings();
    await waitFor(() => expect(capabilityRow()).toHaveAttribute('data-state', 'unknown'));
    expect(capabilityStatus()).toHaveTextContent("Can't check audio support right now.");
    expect(capabilityRow()).toHaveTextContent(/Technical details: HTTP 500/);
    expect(screen.getByTestId('companion-voice-model-audio-retry')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-voice-model-audio-use-local')).toBeNull();
  });

  it('a rejected / malformed probe is `unknown`, never `ready`', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    adapterBridge.setInvoke((async (command: string) => {
      if (command === 'stt_audio_capability') throw new Error('command unavailable');
      return undefined;
    }) as never);
    renderSettings();
    await waitFor(() => expect(capabilityRow()).toHaveAttribute('data-state', 'unknown'));
    expect(screen.queryByTestId('companion-voice-model-audio-use-local')).toBeNull();
  });
});

// ── C3 — device selection (DR-5 / R-3.2 / R-5.1) ──────────────────────────────

describe('VoiceInputSettings — C3 device selection (#2914 ST-3)', () => {
  it('renders a chakra select with System default + enumerated devices and persists the choice', async () => {
    renderSettings({ sttDevices: deviceProbe() });

    const select = screen.getByTestId('companion-voice-device-select') as HTMLSelectElement;
    expect(select.tagName).toBe('SELECT');
    expect(within(select).getByRole('option', { name: 'System default' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: 'Microphone (USB)' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: 'Iriun Webcam' })).toBeInTheDocument();
    expect(select.value).toBe('');
    expect(screen.queryByTestId('companion-voice-device-rescan')).toBeNull();

    fireEvent.change(select, { target: { value: 'Iriun Webcam' } });

    await waitFor(() => {
      expect(localStorage.getItem(VOICE_DEVICE_ID_SETTING_KEY)).toBe('Iriun Webcam');
    });
    expect(select.value).toBe('Iriun Webcam');
  });

  it('vanished: shows the warning + Re-scan and does NOT silently switch devices', async () => {
    localStorage.setItem(VOICE_DEVICE_ID_SETTING_KEY, 'Gone mic');
    renderSettings({
      sttDevices: deviceProbe({ state: 'vanished', selectedId: 'Gone mic' }),
    });

    const select = (await screen.findByTestId(
      'companion-voice-device-select',
    )) as HTMLSelectElement;
    // The persisted selection is preserved (no silent fallback to System default).
    await waitFor(() => {
      expect(select.value).toBe('Gone mic');
    });
    expect(within(select).getByRole('option', { name: /Gone mic — not available/ })).toBeDisabled();
    expect(screen.getByTestId('companion-voice-device-row')).toHaveTextContent(
      /isn't available/,
    );
    expect(screen.getByTestId('companion-voice-device-row')).toHaveTextContent(
      /never switches devices on its own/,
    );
    expect(screen.getByTestId('companion-voice-device-rescan')).toBeInTheDocument();
  });

  it('no-device: disables the selector and names the next step', () => {
    renderSettings({
      sttDevices: deviceProbe({ state: 'no-device', devices: [], selectedId: null }),
    });
    expect(screen.getByTestId('companion-voice-device-select')).toBeDisabled();
    expect(screen.getByTestId('companion-voice-device-row')).toHaveTextContent(
      /No microphone found/,
    );
    expect(screen.getByTestId('companion-voice-device-rescan')).toBeInTheDocument();
  });

  it('permission-denied: actionable privacy-settings copy + Re-scan', () => {
    renderSettings({ sttDevices: deviceProbe({ state: 'permissionDenied' }) });
    expect(screen.getByTestId('companion-voice-device-row')).toHaveTextContent(
      /Windows Settings → Privacy → Microphone/,
    );
    expect(screen.getByTestId('companion-voice-device-rescan')).toBeInTheDocument();
  });

  it('unavailable: curated backend-unavailable copy + disabled select + Re-scan', () => {
    // #3495 ST-2-GAP: the device `unavailable` state had no seam receipt.
    // Mutation that reddens this: drop the `unavailable` branch of
    // `deriveDeviceRowView` (falls through to `devices`) — the state/help/copy
    // clauses redden.
    renderSettings({
      sttDevices: { state: 'unavailable', devices: [], selectedId: null, code: null },
    });
    expect(screen.getByTestId('companion-voice-device-row')).toHaveAttribute(
      'data-state',
      'unavailable',
    );
    expect(screen.getByTestId('companion-voice-device-row')).toHaveTextContent(
      /Couldn't check your microphones — the Fredo backend is unavailable/,
    );
    expect(screen.getByTestId('companion-voice-device-select')).toBeDisabled();
    expect(screen.getByTestId('companion-voice-device-rescan')).toBeInTheDocument();
  });

  it('checking: disables the selector while the enumeration is in flight', () => {
    renderSettings({
      sttDevices: deviceProbe({ state: 'checking', devices: [], selectedId: null }),
    });
    expect(screen.getByTestId('companion-voice-device-select')).toBeDisabled();
    expect(
      within(screen.getByTestId('companion-voice-device-select')).getByRole('option', {
        name: 'Checking microphones…',
      }),
    ).toBeInTheDocument();
  });

  it('Re-scan invokes the device re-probe callback', () => {
    const onRescanDevices = vi.fn();
    renderSettings({
      sttDevices: deviceProbe({ state: 'no-device', devices: [], selectedId: null }),
      onRescanDevices,
    });
    fireEvent.click(screen.getByTestId('companion-voice-device-rescan'));
    expect(onRescanDevices).toHaveBeenCalledTimes(1);
  });
});

// ── DR-10 — settings live region ─────────────────────────────────────────────

describe('VoiceInputSettings — DR-10 live region (#2914 ST-3)', () => {
  it('renders one persistent polite live region that announces settings changes', async () => {
    renderSettings();

    const announcer = screen.getByTestId('companion-voice-settings-announcer');
    expect(announcer).toHaveAttribute('role', 'status');
    expect(announcer).toHaveAttribute('aria-live', 'polite');

    fireEvent.click(screen.getByLabelText('Enable voice input'));
    await waitFor(() => {
      expect(announcer).toHaveTextContent('Voice input is on.');
    });
  });
});

// ── #3495 ST-2 — shared group language + per-control resets ──────────────────

describe('VoiceInputSettings — shared section language + resets (#3495 ST-2)', () => {
  it('renders the group through the shared primitives (h3 heading + rows + status region)', () => {
    renderSettings();

    const group = screen.getByTestId('companion-group-voice-input');
    expect(
      within(group).getByRole('heading', { level: 3, name: 'Voice input' }),
    ).toBeInTheDocument();
    // The group carries no bespoke h2 (the section heading is the panel's).
    expect(within(group).queryByRole('heading', { level: 2 })).toBeNull();
    // Row labels come from SettingsSettingRow's Field.Label.
    expect(within(group).getByText('Hold Space to dictate')).toBeInTheDocument();
    expect(within(group).getByText('Input device')).toBeInTheDocument();
    // outcome announcements are carried by the shared polite status region.
    expect(
      within(group).getByTestId('companion-voice-settings-announcer'),
    ).toHaveAttribute('role', 'status');
  });

  it('shows no reset while every voice value is at its declared default', () => {
    renderSettings();
    expect(
      screen.queryByRole('button', { name: 'Reset Hold Space to dictate to default' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset Input device to default' })).toBeNull();
  });

  it('resets the enable switch to its default (off) and announces in the voice region', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    renderSettings();

    const reset = await screen.findByRole('button', {
      name: 'Reset Hold Space to dictate to default',
    });
    fireEvent.click(reset);

    await waitFor(() => {
      expect(localStorage.getItem(VOICE_ENABLED_SETTING_KEY)).toBe('false');
    });
    expect(screen.getByTestId('companion-voice-settings-announcer')).toHaveTextContent(
      'Voice input is off.',
    );
    // The reset unmounts once the value returns to its default.
    expect(
      screen.queryByRole('button', { name: 'Reset Hold Space to dictate to default' }),
    ).toBeNull();
    // F-1 (R-2.6): the trigger unmounts, so focus must move to the row's own
    // control — never `document.body`. G-528: assert on the settled value.
    // Reddening mutation: delete the `focusRowControl(...)` line from
    // `handleResetVoiceEnable` -> `document.activeElement === document.body`.
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Enable voice input'));
    });
  });

  it('resets a non-default input device to system default and announces', async () => {
    localStorage.setItem(VOICE_DEVICE_ID_SETTING_KEY, 'Iriun Webcam');
    renderSettings();

    const reset = await screen.findByRole('button', { name: 'Reset Input device to default' });
    fireEvent.click(reset);

    await waitFor(() => {
      expect(localStorage.getItem(VOICE_DEVICE_ID_SETTING_KEY)).toBe('');
    });
    expect(screen.getByTestId('companion-voice-settings-announcer')).toHaveTextContent(
      'Input device set to system default.',
    );
    expect(screen.queryByRole('button', { name: 'Reset Input device to default' })).toBeNull();
    // F-1 (R-2.6): focus lands on the row's own control — the enabled select
    // (the `devices` probe keeps it enabled). Never `document.body`.
    // Reddening mutation: delete the `focusRowControl(...)` line from
    // `handleResetDevice` -> `document.activeElement === document.body`.
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('companion-voice-device-select'));
    });
  });

  it('harness: the post-unmount focus move has a working requestAnimationFrame (G-531)', () => {
    // The two focus arms above depend on `window.requestAnimationFrame` being
    // defined under this suite's jsdom. If this ever fails, those arms are a
    // NAMED BLOCKER — never swap in a synchronous focus (that would stop proving
    // the post-unmount behaviour).
    expect(typeof window.requestAnimationFrame).toBe('function');
  });
});

// ── DR-12 — token / shared-primitive source pins ─────────────────────────────

describe('VoiceInputSettings — DR-12 token + shared-primitive pins (#3495 ST-2)', () => {
  const source = readFileSync(
    resolve(
      process.cwd(),
      'src/shared/components/companion/VoiceInputSettings.tsx',
    ),
    'utf8',
  );

  it('never alpha-appends onto a var() — every alpha goes through tint()', () => {
    expect(source).not.toMatch(/var\(--[a-z0-9-]+\)[0-9a-fA-F]{2}/);
    expect(source).toContain('tint(');
  });

  it('composes the shipped #3471 section language (group + row + status region + reset)', () => {
    // Mutation that reddens this: drop `<SettingsSectionGroup …>` (or hand-roll a
    // `<Box>` group) — the group spelling disappears.
    expect(source).toContain('SettingsSectionGroup');
    expect(source).toContain('testId="companion-group-voice-input"');
    expect(source).toContain('SettingsSettingRow');
    expect(source).toContain('SettingsResetButton');
    expect(source).toContain('SettingsStatusRegion');
    expect(source).toContain('companion-voice-settings-announcer');
    // Mutation that reddens this: reintroduce the retired bespoke mini-label.
    expect(source).not.toContain('sectionLabel');
  });

  it('uses chakra.select (never NativeSelect) spreading the shared select recipe', () => {
    // Mutation that reddens this: swap `<chakra.select>` for `<NativeSelect>` /
    // inline the chrome instead of spreading `selectRecipeWith`.
    expect(source).not.toMatch(/<NativeSelect|NativeSelect\./);
    expect(source).toContain('chakra.select');
    expect(source).toContain('selectRecipeWith');
    expect(source).toContain("maxW: '260px'");
    expect(source).toContain("height: '32px'");
  });

  it('states geometry as CSS unit strings (never a bare numeric size prop)', () => {
    // Mutation that reddens this: `minH={32}` / `minW={24}` (bare numerics) or a
    // `boxSize={14}` icon size.
    expect(source).toContain('minH="32px"');
    expect(source).toContain('minW="24px"');
    expect(source).not.toMatch(/boxSize=\{?\d/);
  });

  it('keeps ZERO local-mode source affordances (AC1, G-187)', () => {
    expect(source).not.toContain('companion-voice-handling');
    expect(source).not.toContain('companion-voice-model-row');
    expect(source).not.toContain('companion-voice-autosend');
    expect(source).not.toContain('companion-voice-engine-status');
    expect(source).not.toContain('Local transcription');
    expect(source).not.toContain('Streaming Zipformer');
    expect(source).not.toContain('MODEL_AUDIO_USE_LOCAL_LABEL');
    expect(source).not.toContain('VOICE_ENGINE_NAME');
  });

  it('moves focus only in the two reset handlers — never in handleEnableChange (F-1 invariant)', () => {
    // Bounded source pin: the enable switch's `onCheckedChange` path must NOT
    // move focus; only the two reset handlers do. Reddening mutation: move the
    // `focusRowControl(...)` line into `handleEnableChange` — the two focus arms
    // above would still pass, but this invariant pin reddens.
    const start = source.indexOf('const handleEnableChange = useCallback(');
    // Spec #3556 ST-2 re-cut the end anchor: the enable handler now runs through
    // the ONE `useSettingsWrite` controller, so its deps array carries `runWrite`
    // too. The bounded window ends at the NEXT handler declaration (the invariant
    // is unchanged: the enable path moves no focus).
    const end = source.indexOf('const handleChangeModel = useCallback(', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(source.slice(start, end)).not.toContain('focusRowControl');
  });

  it('binds the model-audio state sentence to the theme text token (F-2 mechanism pin)', () => {
    // Mechanism pin (NOT a ratio proof — the live ratio re-measurement is the
    // tester's). Reddening mutation: revert the sentence to
    // `color={modelAudioRowColor(modelAudioRow.state)}` — the bounded window no
    // longer contains `fg.default`.
    const at = source.indexOf('data-testid="companion-voice-model-audio-status"');
    expect(at).toBeGreaterThan(-1);
    const statusWindow = source.slice(at, at + 300);
    expect(statusWindow).toContain('color="fg.default"');
    expect(statusWindow).not.toContain('modelAudioRowColor');
    // The exported `modelAudioRowColor` keeps a live call site (the state icon).
    expect(source).toContain('color={modelAudioRowColor(modelAudioRow.state)}');
  });
});

// ── Spec #3556 ST-2 — Voice input group reset + truthful write status ────────

describe('VoiceInputSettings — #3556 ST-2 group reset + truthful write status', () => {
  const PROBE = 'forced settings write failure probe-3556';
  const GROUP_RESET_TESTID = 'companion-voice-group-reset';
  const GROUP_FEEDBACK_TESTID = 'companion-voice-group-reset-feedback';
  const GROUP_ERROR_TESTID = 'companion-voice-group-reset-error';
  const GROUP_RESET_LABEL = 'Reset Voice input to defaults';

  const announcer = () => screen.getByTestId('companion-voice-settings-announcer');
  const writeLever = (value: string | null): void => {
    const w = window as unknown as Record<string, unknown>;
    if (value === null) delete w[SETTINGS_WRITE_FAIL_GLOBAL];
    else w[SETTINGS_WRITE_FAIL_GLOBAL] = value;
  };

  // ── DOM inventory ──────────────────────────────────────────────────────────

  it('renders the defaults row LAST in the group, before the announcer, disabled while both keys are at default', () => {
    renderSettings();

    const group = screen.getByTestId('companion-group-voice-input');
    const reset = screen.getByTestId(GROUP_RESET_TESTID);
    const region = screen.getByTestId('companion-voice-settings-announcer');
    const deviceRow = screen.getByTestId('companion-voice-device-row');

    expect(within(group).getByText('Voice input defaults')).toBeInTheDocument();
    expect(
      within(group).getByText('Restore the voice enable switch and input device to their defaults.'),
    ).toBeInTheDocument();
    // The visible + accessible label of the text reset (variant="text").
    expect(reset).toHaveTextContent(GROUP_RESET_LABEL);
    expect(within(reset).getByText(GROUP_RESET_LABEL)).toBeInTheDocument();
    // Placement: after the device row, before the announcer region.
    expect(deviceRow.compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(reset.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Defaults: voice off (false) AND no device (`null`) ⇒ disabled.
    expect(reset).toBeDisabled();
  });

  it('enables the group reset as soon as ONE voice key is non-default', async () => {
    localStorage.setItem(VOICE_DEVICE_ID_SETTING_KEY, 'Iriun Webcam');
    renderSettings();
    const reset = screen.getByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeEnabled());
  });

  // ── Group reset behaviour (R-1.1) ──────────────────────────────────────────

  it('writes BOTH non-default keys through the real persistence path and announces the settled outcome', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    localStorage.setItem(VOICE_DEVICE_ID_SETTING_KEY, 'Iriun Webcam');
    renderSettings();

    const reset = screen.getByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeEnabled());
    fireEvent.click(reset);

    await waitFor(() => {
      expect(localStorage.getItem(VOICE_ENABLED_SETTING_KEY)).toBe('false');
      expect(localStorage.getItem(VOICE_DEVICE_ID_SETTING_KEY)).toBe('');
    });
    await waitFor(() => {
      expect(announcer()).toHaveTextContent('Voice input reset to defaults.');
    });
    // The row's feedback slot settles on `Saved`; the reset disables again.
    await waitFor(() => {
      expect(screen.getByTestId(GROUP_FEEDBACK_TESTID)).toHaveTextContent(SETTINGS_SAVED_FEEDBACK);
    });
    await waitFor(() => expect(screen.getByTestId(GROUP_RESET_TESTID)).toBeDisabled());
    // No destructive confirmation was opened.
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('awaits ONLY the differing setters — an at-default key is not rewritten', async () => {
    localStorage.setItem(VOICE_DEVICE_ID_SETTING_KEY, 'Iriun Webcam');
    renderSettings();
    const setSpy = vi.spyOn(settingsService, 'set');

    const reset = screen.getByTestId(GROUP_RESET_TESTID);
    await waitFor(() => expect(reset).toBeEnabled());
    fireEvent.click(reset);

    await waitFor(() => {
      expect(localStorage.getItem(VOICE_DEVICE_ID_SETTING_KEY)).toBe('');
    });
    // Scoped to the two Voice keys: the provider's own first-ever-session welcome
    // write (`Fredo_companion_welcome_seen`) is unrelated to this reset.
    const voiceWrites = setSpy.mock.calls
      .map((call) => call[0])
      .filter((key) => key === VOICE_ENABLED_SETTING_KEY || key === VOICE_DEVICE_ID_SETTING_KEY);
    expect(voiceWrites).toEqual([VOICE_DEVICE_ID_SETTING_KEY]);
  });

  it('issues NO write when both keys already sit at their defaults', async () => {
    renderSettings();
    const setSpy = vi.spyOn(settingsService, 'set');

    const reset = screen.getByTestId(GROUP_RESET_TESTID);
    expect(reset).toBeDisabled();
    fireEvent.click(reset);
    await act(async () => {});
    const voiceWrites = setSpy.mock.calls
      .map((call) => call[0])
      .filter((key) => key === VOICE_ENABLED_SETTING_KEY || key === VOICE_DEVICE_ID_SETTING_KEY);
    expect(voiceWrites).toEqual([]);
    expect(announcer()).toHaveTextContent('');
  });

  it('stops and releases a live dictation session when the group reset disables voice', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    localStorage.setItem(VOICE_DEVICE_ID_SETTING_KEY, 'Iriun Webcam');
    const invoke = vi.fn(async () => undefined);
    adapterBridge.setInvoke(invoke);

    renderSettings();
    const toggle = await screen.findByLabelText('Enable voice input');
    await waitFor(() => expect(toggle).toBeChecked());
    await waitFor(() => {
      expect(listenHandlers.get('stt:state')?.length ?? 0).toBeGreaterThan(0);
    });
    await act(async () => {
      emitEvent('stt:state', { listening: true, code: null, detail: null, origin: 'launcher' });
    });

    fireEvent.click(screen.getByTestId(GROUP_RESET_TESTID));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('stt_stop', undefined);
    });
    expect(toggle).not.toBeChecked();
  });

  // ── Truthful write status (R-3.2 / R-3.3) ──────────────────────────────────

  it('announces Saving… while in flight and the confirmed sentence only AFTER the write settles', async () => {
    renderSettings();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    adapterBridge.setInvoke((async (command: string) => {
      if (command === 'save_setting') await gate;
      return undefined;
    }) as never);

    fireEvent.click(screen.getByLabelText('Enable voice input'));
    await waitFor(() => expect(announcer()).toHaveTextContent(SETTINGS_SAVING_FEEDBACK));
    // Never the optimistic success sentence while the write is still in flight.
    expect(announcer()).not.toHaveTextContent('Voice input is on.');

    await act(async () => {
      release();
    });
    await waitFor(() => expect(announcer()).toHaveTextContent('Voice input is on.'));
    expect(announcer()).toHaveAttribute('role', 'status');
  });

  it('reports a failed write through the lever VERBATIM (tone alert + row error slot) and never the success copy', async () => {
    renderSettings();
    writeLever(PROBE);
    const toggle = screen.getByLabelText('Enable voice input');

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(announcer()).toHaveTextContent(settingsWriteErrorText(PROBE));
    });
    // tone="alert" on the one region, and the initiating row's error slot.
    expect(announcer()).toHaveAttribute('role', 'alert');
    expect(announcer()).toHaveAttribute('aria-live', 'assertive');
    expect(screen.getByTestId('settings-setting-error')).toHaveTextContent(
      settingsWriteErrorText(PROBE),
    );
    // The optimistic success copy is never published for a failed write.
    expect(announcer()).not.toHaveTextContent('Voice input is on.');
    // A forced failure writes nothing and moves no state: the key is unwritten
    // and the enable row still renders NO per-control reset (it renders only
    // while `voiceEnabled` is true — the proof the optimistic state did not move).
    expect(localStorage.getItem(VOICE_ENABLED_SETTING_KEY)).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Reset Hold Space to dictate to default' }),
    ).toBeNull();

    // Once the lever is cleared, a later write persists, reports the real result
    // and CLEARS the prior error (R-3.2). Driven through the device select: the
    // forced short-circuit leaves the switch's hidden input visually flipped
    // (the optimistic state did NOT move), so re-clicking it produces no Ark
    // change event — the select is the clean second driver.
    writeLever(null);
    fireEvent.change(screen.getByTestId('companion-voice-device-select'), {
      target: { value: 'Iriun Webcam' },
    });
    await waitFor(() =>
      expect(announcer()).toHaveTextContent('Input device set to Iriun Webcam.'),
    );
    expect(announcer()).toHaveAttribute('role', 'status');
    await waitFor(() => {
      expect(localStorage.getItem(VOICE_DEVICE_ID_SETTING_KEY)).toBe('Iriun Webcam');
    });
  });

  it('surfaces a failed group reset in the row error slot and the region with tone="alert"', async () => {
    localStorage.setItem(VOICE_ENABLED_SETTING_KEY, 'true');
    localStorage.setItem(VOICE_DEVICE_ID_SETTING_KEY, 'Iriun Webcam');
    renderSettings();

    const reset = screen.getByTestId(GROUP_RESET_TESTID);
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
    expect(announcer()).not.toHaveTextContent('Voice input reset to defaults.');
    // Nothing was written: the keys keep their non-defaults (the spoken state reads the
    // DB read-back — never a success claim).
    expect(localStorage.getItem(VOICE_ENABLED_SETTING_KEY)).toBe('true');
    expect(localStorage.getItem(VOICE_DEVICE_ID_SETTING_KEY)).toBe('Iriun Webcam');
  });

  it('clears the settled confirmed sentence after the 2500 ms confirmation lifetime', async () => {
    renderSettings();
    vi.useFakeTimers();
    try {
      await act(async () => {
        fireEvent.click(screen.getByLabelText('Enable voice input'));
      });
      expect(announcer()).toHaveTextContent('Voice input is on.');
      await act(async () => {
        vi.advanceTimersByTime(2499);
      });
      expect(announcer()).toHaveTextContent('Voice input is on.');
      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      expect(announcer()).toHaveTextContent('');
    } finally {
      vi.useRealTimers();
    }
  });

  // ── Source pins for the ST-2 contract (R-1.4) ──────────────────────────────

  it('composes the group reset from the shipped primitives and never passes a confirmation prop', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/shared/components/companion/VoiceInputSettings.tsx'),
      'utf8',
    );
    expect(src).toContain('testId="companion-voice-group-reset"');
    expect(src).toContain('variant="text"');
    expect(src).toContain(`label={VOICE_GROUP_RESET_LABEL}`);
    expect(src).toContain("VOICE_GROUP_RESET_LABEL = 'Reset Voice input to defaults'");
    expect(src).toContain("VOICE_GROUP_RESET_ROW_LABEL = 'Voice input defaults'");
    expect(src).toContain(
      "'Restore the voice enable switch and input device to their defaults.'",
    );
    // R-1.4 — no default reset is a destructive action: no ResetButton in this
    // file passes a confirm/acknowledge prop, and no destructive dialog is composed.
    // (The prop-spelling regexes, not the bare words: the doc comments NAME the
    // forbidden props to explain why they are absent.)
    expect(src).not.toMatch(/confirmLabel\s*=/);
    expect(src).not.toMatch(/acknowledgeLabel\s*=/);
    expect(src).not.toMatch(/confirmMessage\s*=/);
    expect(src).not.toMatch(/<SettingsDestructiveConfirm/);
    // One controller per file — every Voice write routes through `runWrite`.
    expect(src).toContain('useSettingsWrite');
    expect(src).toContain('runWrite(');
  });
});

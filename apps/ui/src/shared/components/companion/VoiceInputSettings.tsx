/**
 * VoiceInputSettings — the Companion settings "Voice input" group, rebuilt onto
 * the shared Settings section design language (Spec #3495 ST-2, round 2 of the
 * #3471 → #3495 section redesign; originally #2877 ST-4, reduced by #2914 ST-3).
 *
 * This is the THIRD group inside the EXISTING Companion settings section
 * (`CompanionSettingsPanel` ready branch) — no new settings nav item and no
 * dedicated Voice section. It is now rendered through the shipped #3471
 * `SettingsSectionGroup` (`<h3>Voice input</h3>`), `SettingsSettingRow`,
 * `SettingsResetButton` and `SettingsStatusRegion` primitives so it matches the
 * Behavior / Teleport groups; the bespoke uppercase mini-label helper and the
 * hover-bg card markup are retired. The group hosts, in order:
 *   1. C1 — the master opt-in enable switch (`Hold Space to dictate`,
 *      `aria-label="Enable voice input"`, DEFAULT OFF). Toggling OFF while a
 *      session is live stops it and releases the microphone (DR-2 / R-1.1).
 *      The label/help teach the SHIPPED gesture — hold Space in the launcher
 *      search bar (#2882 ST-7).
 *   2. R-4 — the model-audio capability status block (unconditional). The backend
 *      owns the `stt_audio_capability` verdict; the block derives its
 *      sentence/actions from it and NEVER infers capability from a model name.
 *      There is exactly ONE voice path, so the block cannot be gated behind a
 *      mode selector. It has no editable control and no reset.
 *   3. C3 — the input-device selector using `chakra.select` (NEVER
 *      `NativeSelect`) spreading the shared `selectRecipeWith` recipe,
 *      persisting `Fredo_companion_voice_device_id`, with checking / devices /
 *      no-device / vanished / permission-denied / unavailable sub-states and a
 *      Re-scan control (R-3.2 / R-5.1). A vanished selection is never silently
 *      switched to another device (AC4).
 *   4. Spec #3556 (R-1.1) — ONE group-level reset row (`Voice input defaults`),
 *      last row of the group before the announcer region, hosting a
 *      `SettingsResetButton variant="text"` (`companion-voice-group-reset`) that
 *      awaits ONLY the differing setters (`DEFAULT_VOICE_ENABLED`,
 *      `DEFAULT_VOICE_DEVICE_ID`); `disabled` while BOTH keys sit at their
 *      defaults. It never passes `confirmLabel`/`acknowledgeLabel` (no default
 *      reset is a destructive action).
 *   5. DR-10 — ONE persistent polite live region for settings state changes
 *      (`SettingsStatusRegion`, testid `companion-voice-settings-announcer`).
 *      Spec #3556 (R-3.2 / R-3.3): EVERY Voice write (enable toggle, device
 *      select, both per-control resets, the group reset) runs through ONE
 *      `useSettingsWrite` controller and the region is derived from the SETTLED
 *      `SettingsWriteResult` — `Saving…` in flight, the confirmed sentence on
 *      `{ ok: true }` (cleared after the 2500 ms confirmation lifetime), and
 *      `settingsWriteErrorText(error)` with `tone="alert"` on `{ ok: false }`.
 *      The pre-write optimistic announcements are retired; the non-write
 *      informational announcements (Change model / Try again / Re-scan) stay.
 *
 * The group is informational with respect to companion chat: it NEVER feeds
 * `CompanionReadiness.ready` — installing, enabling or removing voice input can
 * never block or unblock companion chat.
 *
 * Token-first: every color is a semantic token / CSS var, every alpha goes
 * through the shared `tint()` helper (never a `var(--x)NN` alpha-append), and
 * every geometric size is a CSS unit string (never a bare numeric size prop).
 * Every select chrome comes from `selectRecipe` / `selectRecipeWith`; the legacy
 * inline `_focus` / `_hover` overrides and the `Switch.Control` `_focusVisible`
 * override are removed so the themed recipe ring paints.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  chakra,
  HStack,
  Icon,
  Switch,
  Text,
  VStack,
} from '@chakra-ui/react';
import {
  LuCircleCheck,
  LuCircleDashed,
  LuCircleX,
  LuRefreshCw,
  LuTriangleAlert,
} from 'react-icons/lu';

import {
  SettingsResetButton,
  SettingsSectionGroup,
  SettingsSettingRow,
} from '../../../applications/settings-app/components/SettingsSectionPrimitives';
import { SettingsStatusRegion } from '../../../applications/settings-app/components/SettingsSectionStates';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_SAVING_FEEDBACK,
  settingsWriteErrorText,
  useSettingsWrite,
} from '../../../applications/settings/useSettingsWrite';
import {
  DEFAULT_VOICE_DEVICE_ID,
  DEFAULT_VOICE_ENABLED,
  useCompanion,
} from '../../contexts/CompanionContext';
import { useModelAudioCapability } from '../../hooks/useModelAudioCapability';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import type { VoiceErrorCode } from '../../hooks/useVoiceDictation';
import { tint } from '../../utils/colorTint';
import { selectRecipeWith } from '../../utils/selectStyles';
import {
  deriveModelAudioReadinessRow,
  MODEL_AUDIO_FAILURE_COPY,
  normalizeDeviceId,
} from './companionReadiness';
import type {
  ModelAudioReadinessRow,
  SttAudioCapability,
  SttDeviceProbe,
} from './companionReadiness';

// ── Frozen accessibility ids ─────────────────────────────────────────────────

const VOICE_ENABLE_HELP_ID = 'companion-voice-enable-help';
const VOICE_DEVICE_HELP_ID = 'companion-voice-device-help';

// ── Shared focus helper (R-2.6) ──────────────────────────────────────────────
// A reset trigger unmounts the instant the value returns to its default, so
// focus would fall to the document body. Move it to the row's own control
// instead (the R-2.6 focus contract) — scheduled for after the commit unmounts
// the trigger, so focus is never lost. Module-scoped twin of the panel's helper
// (`CompanionSettingsPanel.tsx:83-87`); a shared util module would widen the
// planned file set (R-4.4).
const focusRowControl = (selector: string): void => {
  window.requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(selector)?.focus();
  });
};

/** Human name for the system-default device option. */
export const SYSTEM_DEFAULT_DEVICE_LABEL = 'System default';

/**
 * Help copy under the master enable label (#2882 ST-7 / R-7; re-pointed in
 * Spec #2914 ST-8). It teaches the SHIPPED gesture only: hold Space in an empty
 * launcher search bar, release and the recording is handed to the locally-managed
 * companion model — there is exactly ONE speech path (model audio), no transcript
 * is shown, and Ctrl+Space only brings the bar forward. The prior copy described
 * dictation landing as editable text, an autosend toggle and a transcript that
 * "always goes to Fredo" — all removed with the local mode (R-1/R-4).
 */
const VOICE_ENABLE_HELP_COPY =
  'In the launcher search bar, hold Space to dictate (the bar must be empty); release and the ' +
  'recording is handed to Fredo’s locally-managed model — no transcript is shown, and Fredo’s ' +
  'reply appears in the normal conversation surface. Ctrl+Space only brings the search bar ' +
  'forward; it never starts dictation. Speech is captured and understood on this machine — ' +
  'nothing leaves it.';

// ── Curated voice engine-error copy (DR-11) ──────────────────────────────────

/**
 * Curated, actionable copy for the active voice error (R-1.3 / DR-11). The raw
 * backend detail is never the primary sentence. Spec #2914 ST-3 (R-3): the
 * model-audio cases are re-pointed through the (now local-free)
 * `MODEL_AUDIO_FAILURE_COPY`; the legacy local-engine cases are retained
 * byte-identical for the still-typed wire codes.
 */
export function voiceErrorCopyFor(code: VoiceErrorCode | null): string {
  switch (code) {
    case 'permissionDenied':
      return 'Microphone access is blocked — allow it in Windows Settings → Privacy → Microphone, then try again.';
    case 'noDevice':
      return 'No microphone is available. Connect a microphone, then choose Re-scan.';
    case 'modelMissing':
      return "The voice input model isn't installed. Choose Download voice model above, then try again.";
    case 'modelCorrupt':
      return 'The voice input model files are damaged. Choose Re-download voice model above to repair them.';
    case 'engineStartFailed':
      return "The voice engine didn't start. Try again; if it persists, re-check the model files.";
    case 'disabled':
      return 'Voice input is off. Turn on “Hold Space to dictate” above, then hold Space in the launcher search bar.';
    case 'alreadyListening':
      return 'A dictation session is already listening.';
    // #2897 ST-6 (REQ-7) — the model-audio degradation copy: the SAME curated
    // sentences the launcher fallback alert reads (ONE copy source).
    case 'modelAudioUnsupported':
      return MODEL_AUDIO_FAILURE_COPY.modelAudioUnsupported;
    case 'modelAudioUnavailable':
      return MODEL_AUDIO_FAILURE_COPY.modelAudioUnavailable;
    case 'internal':
      return 'Voice input hit an unexpected problem. Try again.';
    default:
      return 'Voice input hit an unexpected problem. Try again.';
  }
}

// ── R-4 — Model audio status (#2897 ST-6 / REQ-7) ────────────────────────────

/** The row's action labels (frozen so tests and copy stay in lock-step). */
export const MODEL_AUDIO_CHANGE_MODEL_LABEL = 'Change model';
export const MODEL_AUDIO_RETRY_LABEL = 'Try again';

/** The actionable guidance the unsupported state's `Change model` announces. */
export const MODEL_AUDIO_CHANGE_MODEL_ANNOUNCEMENT =
  'Install a companion model with audio support from Companion setup.';

/** The reset affordance label for the master enable switch (R-2.5 / R-2.6). */
export const VOICE_ENABLE_RESET_LABEL = 'Reset Hold Space to dictate to default';

/** The reset affordance label for the input-device select (R-2.5 / R-2.6). */
export const VOICE_DEVICE_RESET_LABEL = 'Reset Input device to default';

// ── Spec #3556 R-1.1 — the Voice input GROUP reset row (copy verbatim) ────────

/** The defaults row label (the row the group reset control lives in). */
export const VOICE_GROUP_RESET_ROW_LABEL = 'Voice input defaults';

/** The defaults row description — names BOTH keys the reset restores (G-475). */
export const VOICE_GROUP_RESET_DESCRIPTION =
  'Restore the voice enable switch and input device to their defaults.';

/** The visible + accessible label of the group reset trigger. */
export const VOICE_GROUP_RESET_LABEL = 'Reset Voice input to defaults';

/** The confirmed outcome sentence announced on `{ ok: true }`. */
export const VOICE_GROUP_RESET_OUTCOME = 'Voice input reset to defaults.';

/** Saved/error row-slot attribution for the group reset row (R-3.2). */
export const VOICE_GROUP_RESET_FEEDBACK_TESTID = 'companion-voice-group-reset-feedback';
export const VOICE_GROUP_RESET_ERROR_TESTID = 'companion-voice-group-reset-error';

/** The confirmed outcomes of the single-key Voice writes (pinned copy). */
export const VOICE_ENABLE_ON_OUTCOME = 'Voice input is on.';
export const VOICE_ENABLE_OFF_OUTCOME = 'Voice input is off.';
export const VOICE_DEVICE_DEFAULT_OUTCOME = 'Input device set to system default.';

/**
 * The confirmation lifetime of a settled `Saved`/confirmed sentence (R-3.2 —
 * the same 2500 ms the Behavior group's `SETTINGS_COMMIT_CONFIRMATION_MS` owns).
 */
export const VOICE_WRITE_CONFIRMATION_MS = 2500;

/** The write sources this group's ONE controller attributes outcomes to. */
type VoiceWriteSource = 'voiceEnable' | 'voiceDevice' | 'voiceGroupReset';

/**
 * The status block's `data-state` brush. The block is the ONE tinted inset in the
 * group: success/warning/error token tints for the resolved states, the shipped
 * neutral surface for `checking`/unknown-default. Every alpha goes through the
 * shared `tint()` helper (never a `var(--x)NN` alpha-append).
 */
export function modelAudioRowTint(state: ModelAudioReadinessRow['state']): {
  bg: string;
  borderColor: string;
} {
  switch (state) {
    case 'ready':
      return {
        bg: tint('var(--status-success)', 10),
        borderColor: tint('var(--status-success)', 30),
      };
    case 'unsupported':
    case 'server-unavailable':
      return {
        bg: tint('var(--status-warning)', 10),
        borderColor: tint('var(--status-warning)', 30),
      };
    case 'unknown':
      return {
        bg: tint('var(--status-error)', 12),
        borderColor: tint('var(--status-error)', 30),
      };
    default:
      return { bg: 'var(--hover-bg)', borderColor: 'var(--border-color)' };
  }
}

/**
 * The demoted technical qualifier for the row: the backend's `detail`, shown
 * only for the non-ready states (a raw string is NEVER the primary sentence).
 * Pure.
 */
export function modelAudioProbeDetail(
  capability: SttAudioCapability | null,
  state: ModelAudioReadinessRow['state'],
): string | null {
  const detail = capability?.detail;
  if (typeof detail !== 'string' || detail.trim().length === 0) return null;
  return state === 'unsupported' || state === 'server-unavailable' || state === 'unknown'
    ? detail.trim()
    : null;
}

/**
 * The block's state-ICON glyph colour per state (non-text UI chrome, floor 3:1).
 * The sentence itself is the theme text token (`fg.default`); the state is
 * carried by word + icon + tint — never colour alone.
 */
export function modelAudioRowColor(state: ModelAudioReadinessRow['state']): string {
  switch (state) {
    case 'ready':
      return 'var(--status-success)';
    case 'unsupported':
    case 'server-unavailable':
      return 'var(--status-warning)';
    case 'unknown':
      return 'var(--status-error)';
    default:
      return 'var(--text-subtle)';
  }
}

// ── Device selector state (DR-5) ─────────────────────────────────────────────

type DeviceRowState =
  | 'checking'
  | 'devices'
  | 'no-device'
  | 'vanished'
  | 'permission-denied'
  | 'unavailable';

interface DeviceRowView {
  state: DeviceRowState;
  /** Help/caption copy bound to `aria-describedby`. */
  help: string;
  /** Whether the caption is actionable (warning/error treatment). */
  warning: boolean;
}

/** Resolve the device row's presentation sub-state + help copy (DR-5). */
export function deriveDeviceRowView(input: {
  probe: SttDeviceProbe;
  selectedId: string | null;
  deviceCount: number;
}): DeviceRowView {
  const { probe, selectedId, deviceCount } = input;
  if (probe.state === 'checking') {
    return {
      state: 'checking',
      help: 'Checking your microphones…',
      warning: false,
    };
  }
  const persistedMissing =
    selectedId !== null &&
    deviceCount > 0 &&
    !probe.devices.some((device) => device.id === selectedId);
  if (probe.state === 'vanished' || persistedMissing) {
    return {
      state: 'vanished',
      help: "The previously selected microphone isn't available — pick a microphone or use the system default. Fredo never switches devices on its own.",
      warning: true,
    };
  }
  if (probe.state === 'permissionDenied') {
    return {
      state: 'permission-denied',
      help: 'Microphone access is blocked — allow it in Windows Settings → Privacy → Microphone, then choose Re-scan.',
      warning: true,
    };
  }
  if (probe.state === 'no-device') {
    return {
      state: 'no-device',
      help: 'No microphone found. Connect a microphone, then choose Re-scan.',
      warning: true,
    };
  }
  if (probe.state === 'unavailable') {
    return {
      state: 'unavailable',
      help: "Couldn't check your microphones — the Fredo backend is unavailable. Choose Re-scan to try again.",
      warning: true,
    };
  }
  return {
    state: 'devices',
    help: 'Choose which microphone Fredo listens to.',
    warning: false,
  };
}

// ── Props ────────────────────────────────────────────────────────────────────

export interface VoiceInputSettingsProps {
  /** Derived input-device probe (fail-closed when the backend is absent). */
  sttDevices: SttDeviceProbe;
  /** Re-scan the input devices (Re-scan). */
  onRescanDevices: () => void;
}

// ── Component ────────────────────────────────────────────────────────────────

/** The one shared select chrome (selectStyles recipe) + this control's layout. */
const deviceSelectStyles = selectRecipeWith({ maxW: '260px', height: '32px' });

export const VoiceInputSettings: React.FC<VoiceInputSettingsProps> = ({
  sttDevices,
  onRescanDevices,
}) => {
  const {
    voiceEnabled, setVoiceEnabled,
    voiceDeviceId, setVoiceDeviceId,
  } = useCompanion();

  // The app-global session state. Control-plane events only.
  const { listening, stop } = useVoiceDictation();

  // ── R-4 — Model audio status (#2897 ST-6 / REQ-7) ──────────────────────────
  // There is exactly ONE voice path, so the block is UNCONDITIONAL; the backend
  // capability probe is scoped to the feature being enabled (no probe/no chip
  // churn while voice is off). The block consumes the typed verdict and never
  // infers capability from a model name.
  const {
    capability: modelAudioCapability,
    checking: modelAudioChecking,
    refresh: refreshModelAudioCapability,
  } = useModelAudioCapability(voiceEnabled);
  const modelAudioRow = useMemo(
    () => deriveModelAudioReadinessRow(modelAudioCapability, modelAudioChecking),
    [modelAudioCapability, modelAudioChecking],
  );
  const modelAudioDetail = modelAudioProbeDetail(modelAudioCapability, modelAudioRow.state);
  const modelAudioIcon =
    modelAudioRow.state === 'ready'
      ? LuCircleCheck
      : modelAudioRow.state === 'checking'
        ? LuCircleDashed
        : modelAudioRow.state === 'unsupported'
          ? LuCircleX
          : LuTriangleAlert;

  // ── DR-10 / Spec #3556 R-3.2 — ONE write controller for the whole group ─────
  // Every Voice write (enable toggle, device select, both per-control resets and
  // the group reset) runs through this ONE controller and the region below is
  // derived from the SETTLED `SettingsWriteResult`. The pre-write optimistic
  // announcements are retired, so a failed write can never publish a success
  // sentence. `clearSaved` maps `saved` -> `idle` only (never clears an error).
  const {
    status: writeStatus,
    error: writeError,
    source: writeSource,
    run: runWrite,
    clearSaved,
  } = useSettingsWrite();

  /** The non-write informational announcements (Change model / Try again / Re-scan). */
  const [announcement, setAnnouncement] = useState('');
  /** The confirmed sentence of the most recent SUCCEEDED write (R-3.2). */
  const [savedSentence, setSavedSentence] = useState<string | null>(null);

  // A settled confirmed sentence clears after the confirmation lifetime (R-3.2 —
  // 2500 ms). `writeStatus` is a primitive dep (no fresh object reference, #523).
  useEffect(() => {
    if (writeStatus !== 'saved') return undefined;
    const timer = setTimeout(() => {
      setSavedSentence(null);
      clearSaved();
    }, VOICE_WRITE_CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [writeStatus, clearSaved]);

  const handleEnableChange = useCallback(
    (enabled: boolean) => {
      // DR-2 / R-1.1 / R-4.2 — disabling while listening stops + releases the mic.
      if (!enabled && listening) void stop();
      const sentence = enabled ? VOICE_ENABLE_ON_OUTCOME : VOICE_ENABLE_OFF_OUTCOME;
      void runWrite(() => setVoiceEnabled(enabled), 'voiceEnable').then((result) => {
        // R-3.2 — the confirmed sentence is published only AFTER the result settles.
        if (result.ok) setSavedSentence(sentence);
      });
    },
    [runWrite, setVoiceEnabled, listening, stop],
  );

  // ── R-4 — Model audio status actions (#2897 ST-6 / REQ-7) ──────────────────
  // `Change model` names the actionable path (the companion model is installed
  // from Companion setup); it never fabricates a selection. These are non-write
  // informational announcements: they clear a settled `Saved` so the region shows
  // the sentence immediately, and they never touch the write error state.
  const handleChangeModel = useCallback(() => {
    clearSaved();
    setAnnouncement(MODEL_AUDIO_CHANGE_MODEL_ANNOUNCEMENT);
  }, [clearSaved]);

  const handleRetryModelAudio = useCallback(() => {
    clearSaved();
    setAnnouncement("Checking the companion model's audio support again.");
    refreshModelAudioCapability();
  }, [clearSaved, refreshModelAudioCapability]);

  // ── C3 — the device selector ───────────────────────────────────────────────
  const selectedId = normalizeDeviceId(voiceDeviceId);
  const devices = sttDevices.devices;
  const deviceView = deriveDeviceRowView({
    probe: sttDevices,
    selectedId,
    deviceCount: devices.length,
  });
  const deviceSelectDisabled =
    deviceView.state === 'checking' ||
    deviceView.state === 'no-device' ||
    deviceView.state === 'unavailable';
  const deviceVanishedOption =
    deviceView.state === 'vanished' && selectedId !== null ? selectedId : null;

  /**
   * Persist the input device through the ONE controller (R-3.2). The confirmed
   * sentence carries the device name, or the system-default wording for `''`.
   */
  const commitDevice = useCallback(
    (next: string) => {
      const sentence = next
        ? `Input device set to ${next}.`
        : VOICE_DEVICE_DEFAULT_OUTCOME;
      void runWrite(() => setVoiceDeviceId(next), 'voiceDevice').then((result) => {
        if (result.ok) setSavedSentence(sentence);
      });
    },
    [runWrite, setVoiceDeviceId],
  );

  const handleDeviceChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      commitDevice(event.target.value);
    },
    [commitDevice],
  );

  const handleRescanDevices = useCallback(() => {
    clearSaved();
    setAnnouncement('Re-scanning for microphones.');
    onRescanDevices();
  }, [clearSaved, onRescanDevices]);

  // ── R-2.5 / R-2.6 — per-control resets (declared defaults) ─────────────────
  const handleResetVoiceEnable = useCallback(() => {
    handleEnableChange(false);
    // The trigger unmounts the instant the value returns to its default; move
    // focus to the row's own control (the R-2.6 focus contract), never the
    // document body. The enable switch is present in every voice state.
    focusRowControl('[aria-label="Enable voice input"]');
  }, [handleEnableChange]);

  const handleResetDevice = useCallback(() => {
    commitDevice(DEFAULT_VOICE_DEVICE_ID);
    // Focus the row's own control. The reset renders whenever a device id is
    // persisted (`selectedId !== null`) while the select is disabled in
    // `checking` / `no-device` / `unavailable`; a disabled control cannot take
    // focus, so pick the first target that exists and is not disabled.
    const select = document.querySelector<HTMLSelectElement>(
      '[data-testid="companion-voice-device-select"]',
    );
    focusRowControl(
      select && !select.disabled
        ? '[data-testid="companion-voice-device-select"]'
        : '[data-testid="companion-voice-device-row"]',
    );
  }, [commitDevice]);

  // ── Spec #3556 R-1.1 — the Voice input GROUP reset (declared defaults) ──────
  // Both Voice keys sit at their declared defaults (`false`, `''` → normalizes to
  // `null`) ⇒ the reset is `disabled` and an activation issues NO write.
  const voiceAtDefaults = voiceEnabled === DEFAULT_VOICE_ENABLED && selectedId === null;

  /**
   * Group reset: awaits ONLY the DIFFERING setters — `setVoiceEnabled(false)`
   * when voice is on, then `setVoiceDeviceId('')` when a device is persisted —
   * sequentially through the ONE controller (TerminalSettings.tsx:202-225
   * precedent), returning the first non-ok result. A value already at its
   * default is not rewritten. Never a destructive confirmation: one activation,
   * no dialog, no `confirmLabel` / `acknowledgeLabel` (R-1.4).
   */
  const handleResetVoiceGroup = useCallback(() => {
    const needEnable = voiceEnabled !== DEFAULT_VOICE_ENABLED;
    const needDevice = selectedId !== null;
    if (!needEnable && !needDevice) return;
    // The default is OFF, so `needEnable` means the reset disables voice —
    // stop and release a live dictation session (DR-2 / R-1.1).
    if (needEnable && listening) void stop();
    void runWrite(async () => {
      if (needEnable) {
        const enableResult = await setVoiceEnabled(DEFAULT_VOICE_ENABLED);
        if (!enableResult.ok) return enableResult;
      }
      if (needDevice) {
        const deviceResult = await setVoiceDeviceId(DEFAULT_VOICE_DEVICE_ID);
        if (!deviceResult.ok) return deviceResult;
      }
      return { ok: true as const };
    }, 'voiceGroupReset').then((result) => {
      if (result.ok) setSavedSentence(VOICE_GROUP_RESET_OUTCOME);
    });
  }, [voiceEnabled, selectedId, listening, stop, runWrite, setVoiceEnabled, setVoiceDeviceId]);

  // ── R-3.2 — the initiating row's feedback/error slot (ONE owner per outcome) ─
  // Exactly ONE of `feedback` / `error` is supplied, attributed through the
  // controller's `source`, so a failure on one control never paints its sibling.
  const slotFor = (...sources: VoiceWriteSource[]): { feedback?: string; error?: string } => {
    if (writeSource === null || !sources.includes(writeSource as VoiceWriteSource)) return {};
    if (writeStatus === 'saving') return { feedback: SETTINGS_SAVING_FEEDBACK };
    if (writeStatus === 'saved') return { feedback: SETTINGS_SAVED_FEEDBACK };
    if (writeStatus === 'error' && writeError !== null) {
      return { error: settingsWriteErrorText(writeError) };
    }
    return {};
  };
  const enableRowSlot = slotFor('voiceEnable');
  const deviceRowSlot = slotFor('voiceDevice');
  const groupResetSlot = slotFor('voiceGroupReset');

  // ── DR-10 — the ONE region, derived from the SETTLED write state (R-3.2) ────
  const writeErrorText =
    writeStatus === 'error' && writeError !== null ? settingsWriteErrorText(writeError) : null;
  const regionMessage: string | null =
    writeStatus === 'saving'
      ? SETTINGS_SAVING_FEEDBACK
      : writeErrorText !== null
        ? writeErrorText
        : writeStatus === 'saved'
          ? savedSentence
          : announcement;
  const regionTone: 'status' | 'alert' = writeStatus === 'error' ? 'alert' : 'status';

  return (
    <SettingsSectionGroup title="Voice input" testId="companion-group-voice-input">
      {/* ── C1 — master enable (DR-2) ─────────────────────────────────────── */}
      <SettingsSettingRow
        label="Hold Space to dictate"
        description={<span id={VOICE_ENABLE_HELP_ID}>{VOICE_ENABLE_HELP_COPY}</span>}
        feedback={enableRowSlot.feedback}
        error={enableRowSlot.error}
        reset={
          voiceEnabled ? (
            <SettingsResetButton
              label={VOICE_ENABLE_RESET_LABEL}
              onReset={handleResetVoiceEnable}
            />
          ) : undefined
        }
      >
        <Switch.Root
          checked={voiceEnabled}
          onCheckedChange={(e) => handleEnableChange(e.checked)}
          colorPalette="accent"
          size="lg"
          minH="32px"
          minW="32px"
        >
          <Switch.HiddenInput
            aria-label="Enable voice input"
            aria-describedby={VOICE_ENABLE_HELP_ID}
          />
          <Switch.Control
            bg="var(--text-primary)"
            _checked={{ bg: 'var(--accent-primary)' }}
            minH="24px"
            minW="24px"
          >
            <Switch.Thumb bg="var(--card-bg)" _checked={{ bg: 'var(--accent-contrast)' }} />
          </Switch.Control>
        </Switch.Root>
      </SettingsSettingRow>

      {/* ── R-4 — Model audio status (#2897 ST-6 / REQ-7) ────────────────── */}
      {/* UNCONDITIONAL (Spec #2914 ST-3): there is ONE voice path, so the
          backend-owned capability verdict is always shown. The capability is
          never inferred from a model name; a not-ready verdict shows the block's
          sentence and never blocks the group or companion chat. This is the ONE
          tinted status inset; it has no editable control and no reset. */}
      <Box
        data-testid="companion-voice-model-audio-row"
        data-state={modelAudioRow.state}
        bg={modelAudioRowTint(modelAudioRow.state).bg}
        border="1px solid"
        borderColor={modelAudioRowTint(modelAudioRow.state).borderColor}
        borderRadius="md"
        p={4}
      >
        <VStack align="stretch" gap={2}>
          <HStack justify="space-between" align="flex-start" gap={2}>
            <VStack align="start" gap={0} minW="0" flex={1}>
              <HStack gap={1} align="center">
                <Icon as={modelAudioIcon} boxSize="14px" color={modelAudioRowColor(modelAudioRow.state)} aria-hidden />
                <Text fontSize="sm" fontWeight={600} color="fg.default">
                  Model audio status
                </Text>
              </HStack>
              <Text
                data-testid="companion-voice-model-audio-status"
                data-state={modelAudioRow.state}
                fontSize="sm"
                color="fg.default"
              >
                {modelAudioRow.sentence}
              </Text>
            </VStack>

            {(modelAudioRow.offerChangeModel || modelAudioRow.offerRetry) && (
              <HStack gap={1} align="center" flexShrink={0}>
                {modelAudioRow.offerChangeModel && (
                  <Button
                    size="sm"
                    variant="outline"
                    data-testid="companion-voice-model-audio-change-model"
                    aria-label={MODEL_AUDIO_CHANGE_MODEL_LABEL}
                    color="var(--text-primary)"
                    onClick={handleChangeModel}
                    _hover={{ bg: 'var(--hover-bg)' }}
                  >
                    {MODEL_AUDIO_CHANGE_MODEL_LABEL}
                  </Button>
                )}
                {modelAudioRow.offerRetry && (
                  <Button
                    size="sm"
                    variant="outline"
                    data-testid="companion-voice-model-audio-retry"
                    aria-label={MODEL_AUDIO_RETRY_LABEL}
                    color="var(--text-primary)"
                    onClick={handleRetryModelAudio}
                    disabled={modelAudioChecking}
                    _hover={{ bg: 'var(--hover-bg)' }}
                  >
                    <Icon as={LuRefreshCw} boxSize="14px" mr={1} aria-hidden />
                    {MODEL_AUDIO_RETRY_LABEL}
                  </Button>
                )}
              </HStack>
            )}
          </HStack>

          {/* The backend qualifier is demoted to a labelled mono line — the
              curated sentence above is the primary message. */}
          {modelAudioDetail && (
            <Text fontSize="xs" fontFamily="mono" color="fg.muted" wordBreak="break-all">
              Technical details: {modelAudioDetail}
            </Text>
          )}
        </VStack>
      </Box>

      {/* ── C3 — input device selection (DR-5) ────────────────────────────── */}
      {/* The `data-state` wrapper CONTAINS the setting row (the row root keeps the
          shared label/description/reset anatomy). */}
      <Box data-testid="companion-voice-device-row" data-state={deviceView.state} tabIndex={-1}>
        <SettingsSettingRow
          label="Input device"
          description={<span id={VOICE_DEVICE_HELP_ID}>{deviceView.help}</span>}
          feedback={deviceRowSlot.feedback}
          error={deviceRowSlot.error}
          reset={
            selectedId !== null ? (
              <SettingsResetButton label={VOICE_DEVICE_RESET_LABEL} onReset={handleResetDevice} />
            ) : undefined
          }
        >
          <chakra.select
            {...deviceSelectStyles}
            value={selectedId ?? ''}
            onChange={handleDeviceChange}
            disabled={deviceSelectDisabled}
            aria-label="Input device for voice dictation"
            aria-describedby={VOICE_DEVICE_HELP_ID}
            data-testid="companion-voice-device-select"
          >
            <option value="">{SYSTEM_DEFAULT_DEVICE_LABEL}</option>
            {deviceVanishedOption && (
              <option value={deviceVanishedOption} disabled>
                {deviceVanishedOption} — not available
              </option>
            )}
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name}
              </option>
            ))}
            {deviceView.state === 'checking' && (
              <option value="">Checking microphones…</option>
            )}
          </chakra.select>

          {deviceView.state !== 'devices' && (
            <Button
              size="xs"
              variant="outline"
              data-testid="companion-voice-device-rescan"
              aria-label="Re-scan for microphones"
              color="var(--text-primary)"
              disabled={deviceView.state === 'checking'}
              onClick={handleRescanDevices}
              _hover={{ bg: 'var(--hover-bg)' }}
            >
              <Icon as={LuRefreshCw} boxSize="13px" mr={1} aria-hidden />
              Re-scan
            </Button>
          )}
        </SettingsSettingRow>
      </Box>

      {/* ── Spec #3556 R-1.1 — the Voice input group reset (last row) ────── */}
      {/* A SettingsSettingRow whose CHILD is the text reset (LayoutSettings.tsx
          :747-762 / AppPresentationSettings.tsx:519-530 precedent). The row
          carries the settled feedback/error slot; the reset never passes
          `confirmLabel` / `acknowledgeLabel` — no default reset is destructive
          (R-1.4). `disabled` while BOTH keys sit at their defaults. */}
      <SettingsSettingRow
        label={VOICE_GROUP_RESET_ROW_LABEL}
        description={VOICE_GROUP_RESET_DESCRIPTION}
        feedback={groupResetSlot.feedback}
        error={groupResetSlot.error}
        feedbackTestId={VOICE_GROUP_RESET_FEEDBACK_TESTID}
        errorTestId={VOICE_GROUP_RESET_ERROR_TESTID}
      >
        <SettingsResetButton
          variant="text"
          label={VOICE_GROUP_RESET_LABEL}
          testId="companion-voice-group-reset"
          disabled={voiceAtDefaults}
          onReset={handleResetVoiceGroup}
        />
      </SettingsSettingRow>

      {/* ── DR-10 — ONE persistent polite live region for settings changes ── */}
      {/* Derived from the SETTLED write state (R-3.2): Saving… → the confirmed
          sentence (cleared after 2500 ms) → or the verbatim error with
          tone="alert". Non-write informational announcements pass through. */}
      <SettingsStatusRegion
        message={regionMessage}
        tone={regionTone}
        testId="companion-voice-settings-announcer"
      />
    </SettingsSectionGroup>
  );
};

export default VoiceInputSettings;

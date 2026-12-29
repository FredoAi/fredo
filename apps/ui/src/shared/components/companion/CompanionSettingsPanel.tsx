/**
 * CompanionSettingsPanel — the Companion Settings section content (Spec #3495
 * ST-1, rebuilt onto the shared Settings section design language).
 *
 * The ready branch and the not-ready/checking gate are composed from the shipped
 * #3471 shared primitives (`SettingsSectionHeader`, `SettingsSectionGroup`,
 * `SettingsSettingRow`, `SettingsAdvancedDisclosure`, `SettingsResetButton`) and
 * states (`SettingsErrorState`, `SettingsStatusRegion`), consumed verbatim — no
 * shared file is edited and no parallel primitive is invented. The engine
 * backend control is progressively disclosed under the collapsed-by-default
 * `Advanced` disclosure; the not-ready gate renders the setup wizard with the
 * readiness-probe error block above it and (when the model files are installed)
 * the SAME single `CompanionEngineGroup` under a collapsed `Advanced` disclosure.
 *
 * Token-first: every colour is a semantic token / CSS var, every alpha flows
 * through the shared `tint()` helper inside the primitives (never a
 * `var(--x)NN` alpha-append), and every control resolves its focus ring from the
 * themed recipe layer — the panel carries ZERO component-level `_focus` /
 * `_focusVisible` overrides.
 *
 * The module is in `AUDITED_FILES` (`SettingsSurface.theming.test.tsx`).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button,
  chakra,
  HStack,
  NumberInput,
  SegmentGroup,
  Skeleton,
  Switch,
  Text,
  VStack,
} from '@chakra-ui/react';
import {
  useCompanion,
  MIN_IDLE_TIMEOUT_S,
  MAX_IDLE_TIMEOUT_S,
  clampIdleTimeout,
  clampReplyLeaveGraceMs,
  MIN_REPLY_LEAVE_GRACE_MS,
  MAX_REPLY_LEAVE_GRACE_MS,
  REPLY_LEAVE_GRACE_STEP_MS,
  DEFAULT_COMPANION_VISIBLE,
  DEFAULT_IDLE_TIMEOUT_S,
  DEFAULT_COMPANION_SEND_DURING_REPLY,
  DEFAULT_REPLY_LEAVE_GRACE_MS,
} from '../../contexts/CompanionContext';
import type { CompanionSendDisposition } from '../../contexts/CompanionContext';
import { adapterBridge } from '../../utils/adapterBridge';
import { selectRecipeWith } from '../../utils/selectStyles';
import {
  SettingsAdvancedDisclosure,
  SettingsResetButton,
  SettingsSectionGroup,
  SettingsSectionHeader,
  SettingsSettingRow,
} from '../../../applications/settings-app/components/SettingsSectionPrimitives';
import {
  SettingsErrorState,
  SettingsStatusRegion,
} from '../../../applications/settings-app/components/SettingsSectionStates';
import type { SettingsWriteResult } from '../../../applications/settings';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_SAVING_FEEDBACK,
  SETTINGS_WRITE_FAIL_GLOBAL,
  settingsWriteErrorText,
  useSettingsWrite,
} from '../../../applications/settings/useSettingsWrite';
import { CompanionSetupWizard } from './CompanionSetupWizard';
import type { CompanionSetupWizardPrerequisite } from './CompanionSetupWizard';
import { COMPANION_SETUP_STEPS } from './companionSetupSteps';
import { useCompanionReadiness } from './useCompanionReadiness';
import {
  coerceCompanionBackendMode,
  COMPANION_BACKEND_SETTING_KEY,
  type CompanionBackendKind,
  type CompanionBackendMode,
  type CompanionDeviceInfo,
  type PrerequisiteUiState,
} from './companionReadiness';
import { VoiceInputSettings } from './VoiceInputSettings';

// ── Shared focus helper ──────────────────────────────────────────────────────
// A reset trigger unmounts the instant the value returns to its default, so
// focus would fall to the document body. Move it to the row's own control
// instead (the R-2.6 focus contract) — scheduled for after the commit unmounts
// the trigger, so focus is never lost.
const focusRowControl = (selector: string): void => {
  window.requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(selector)?.focus();
  });
};

// ── AC-24 — the companion engine group (Spec #3141 ST-6) ─────────────────────
//
// GATED COMPONENT CLASS (G-403): `companion-backend-mode`, its help id, the
// per-segment testids, the group announcer and `companion-backend-readout` are
// owned by THIS module and rendered by exactly ONE local component. The two
// panel branches (ready body / not-ready with model files installed) render the
// SAME component — one render site, never a second renderer.

/** Frozen accessibility ids + testids (C-1 ACCEPTED — do not rename). */
const BACKEND_MODE_HELP_ID = 'companion-backend-mode-help';
const BACKEND_MODE_ERROR_ID = 'companion-backend-mode-error';
const BACKEND_MODE_TESTID = 'companion-backend-mode';
const BACKEND_READOUT_TESTID = 'companion-backend-readout';
const BACKEND_ANNOUNCER_TESTID = 'companion-backend-announcer';

/** Exact copy (UI/UX §2.1 — verbatim, no paraphrasing at implementation time). */
export const COMPANION_BACKEND_LABEL = 'Companion backend';
export const COMPANION_BACKEND_HELP =
  "Choose how the companion uses this machine's GPU. Automatic uses the GPU when one is available and falls back to the CPU; GPU requires one; CPU never uses it. Changes apply the next time the companion engine starts.";
export const COMPANION_BACKEND_SEGMENTS: ReadonlyArray<{
  value: CompanionBackendMode;
  label: string;
}> = [
  { value: 'auto', label: 'Automatic' },
  { value: 'gpu', label: 'GPU' },
  { value: 'cpu', label: 'CPU' },
];
/** The save-rejection error line (the control's SECOND `aria-describedby` target). */
export const COMPANION_BACKEND_SAVE_ERROR_COPY =
  "Couldn't save the companion backend. Your previous choice is still in use — choose the backend again to retry.";
/** The pending note when the engine is already running under the old mode. */
export const COMPANION_BACKEND_APPLIES_NEXT_START_COPY =
  'The running engine keeps its current backend until it restarts — restart Fredo to apply this now.';
/** The readout's label + the fail-closed lines. */
export const COMPANION_BACKEND_READOUT_LABEL = 'Running on';
export const COMPANION_BACKEND_STOPPED_LABEL = 'Not running';
export const COMPANION_BACKEND_UNAVAILABLE_LABEL = "Can't check";
export const COMPANION_BACKEND_UNAVAILABLE_COPY = 'The Fredo backend is unavailable.';

const backendSegmentLabel = (mode: CompanionBackendMode): string =>
  COMPANION_BACKEND_SEGMENTS.find((segment) => segment.value === mode)?.label ?? 'Automatic';

/** The readout's word for a reported backend kind (text is the only channel). */
export function companionBackendWord(kind: CompanionBackendKind): string {
  switch (kind) {
    case 'cpu':
      return 'CPU';
    case 'gpu':
      return 'GPU';
    case 'integratedGpu':
      return 'Integrated GPU';
    case 'accel':
      return 'Accelerator';
    case 'meta':
      return 'Meta device';
  }
}

/**
 * The readout's value string (UI/UX §2.6 composition rules): the kind word, then
 * ` — <description>` when non-empty, then the ggml device names in parentheses
 * (omitting any name identical to the word). Never invents a device.
 */
export function companionBackendReadoutValue(
  backend: CompanionBackendKind,
  devices: readonly CompanionDeviceInfo[],
): string {
  const word = companionBackendWord(backend);
  const description = devices.find(
    (device) => device.description.trim().length > 0,
  )?.description.trim();
  const names = devices
    .map((device) => device.name.trim())
    .filter((name) => name.length > 0 && name !== word);
  let value = word;
  if (description) value += ` — ${description}`;
  if (names.length > 0) value += ` (${names.join(', ')})`;
  return value;
}

type BackendSaveState = 'persisted' | 'pending' | 'unsaved';

export interface CompanionEngineGroupProps {
  /** The selected mode; `null` only while hydrating (never a fabricated value). */
  mode: CompanionBackendMode | null;
  onSelectMode: (mode: CompanionBackendMode) => void;
  saveState: BackendSaveState;
  /** The reported backend; `null` when the status probe is unavailable. */
  backend: CompanionBackendKind | null;
  /** `true` when the status probe answered (false = fail closed). */
  statusAvailable: boolean;
  devices: readonly CompanionDeviceInfo[];
  /** The engine is currently running under its old backend. */
  engineRunning: boolean;
  announcement: string;
}

/**
 * The AC-24 engine group row: a segmented backend radiogroup + the reported
 * backend readout, with a discoverable reset-to-default. Rendered in BOTH panel
 * branches (inside the collapsed Advanced disclosure) by this ONE component.
 */
const CompanionEngineGroup: React.FC<CompanionEngineGroupProps> = ({
  mode,
  onSelectMode,
  saveState,
  backend,
  statusAvailable,
  devices,
  engineRunning,
  announcement,
}) => {
  const hydrating = mode === null;
  const savedFailure = saveState === 'unsaved';

  const handleResetMode = useCallback(() => {
    onSelectMode('auto');
    focusRowControl(`[data-testid="${BACKEND_MODE_TESTID}"]`);
  }, [onSelectMode]);

  return (
    <SettingsSettingRow
      label={COMPANION_BACKEND_LABEL}
      description={<span id={BACKEND_MODE_HELP_ID}>{COMPANION_BACKEND_HELP}</span>}
      reset={
        mode === 'gpu' || mode === 'cpu' ? (
          <SettingsResetButton
            label="Reset Companion backend to default"
            onReset={handleResetMode}
            disabled={hydrating}
          />
        ) : undefined
      }
    >
      <VStack align="stretch" gap={2} maxW="420px" minW={0} w="100%">
        {/* A segmented radiogroup (Ark `SegmentGroup`), never a `<select>`: the
            recovery path needs the other modes visible WITHOUT opening a menu.
            `tabIndex={-1}` lets the shell's search anchor focus the root while
            it is expanded; it is never a Tab stop. */}
        <SegmentGroup.Root
          data-testid={BACKEND_MODE_TESTID}
          tabIndex={-1}
          aria-label={COMPANION_BACKEND_LABEL}
          aria-describedby={
            savedFailure
              ? `${BACKEND_MODE_HELP_ID} ${BACKEND_MODE_ERROR_ID}`
              : BACKEND_MODE_HELP_ID
          }
          aria-busy={hydrating || undefined}
          disabled={hydrating}
          width="full"
          maxWidth="420px"
          size="sm"
          value={mode ?? undefined}
          bg="bg.surface"
          onValueChange={(details) => {
            if (details.value !== null) onSelectMode(details.value as CompanionBackendMode);
          }}
        >
          <SegmentGroup.Indicator bg="accent.tint" />
          {COMPANION_BACKEND_SEGMENTS.map((segment) => (
            <SegmentGroup.Item
              key={segment.value}
              value={segment.value}
              data-testid={`${BACKEND_MODE_TESTID}-${segment.value}`}
              color="fg.default"
            >
              <SegmentGroup.ItemText>{segment.label}</SegmentGroup.ItemText>
              <SegmentGroup.ItemHiddenInput />
            </SegmentGroup.Item>
          ))}
        </SegmentGroup.Root>

        {saveState === 'pending' && engineRunning && (
          <Text fontSize="xs" color="fg.muted">
            {COMPANION_BACKEND_APPLIES_NEXT_START_COPY}
          </Text>
        )}

        {savedFailure && (
          <SettingsErrorState
            testId={BACKEND_MODE_ERROR_ID}
            dataAttributes={{ id: BACKEND_MODE_ERROR_ID }}
            tone="inline"
            role="alert"
            message={COMPANION_BACKEND_SAVE_ERROR_COPY}
          />
        )}

        {/* The reported-backend readout — NEVER repeats the selected mode (the
            control above shows it); `data-backend` / `data-mode` let QA assert
            reported-matches-selected structurally. */}
        {hydrating ? (
          <Skeleton
            data-testid={BACKEND_READOUT_TESTID}
            height="4"
            width="60%"
            borderRadius="sm"
          />
        ) : !statusAvailable ? (
          <HStack gap={2} align="baseline" flexWrap="wrap">
            <Text fontSize="xs" fontWeight="600" color="fg.default">
              {COMPANION_BACKEND_UNAVAILABLE_LABEL}
            </Text>
            <Text fontSize="xs" color="fg.muted">
              {COMPANION_BACKEND_UNAVAILABLE_COPY}
            </Text>
          </HStack>
        ) : (
          <HStack
            data-testid={BACKEND_READOUT_TESTID}
            data-backend={backend ?? 'none'}
            data-mode={mode ?? undefined}
            gap={2}
            align="baseline"
            flexWrap="wrap"
          >
            <Text fontSize="xs" fontWeight="600" color="fg.default">
              {backend ? COMPANION_BACKEND_READOUT_LABEL : COMPANION_BACKEND_STOPPED_LABEL}
            </Text>
            {backend && (
              <Text fontSize="xs" color="fg.muted">
                {companionBackendReadoutValue(backend, devices)}
              </Text>
            )}
          </HStack>
        )}

        {/* The group's OWN polite region: in the not-ready branch the panel's
            commit announcer is not mounted, and exactly one of the two is live.
            Spec #3556 R-3.2 — the derived tone flips to `alert` on the failed
            write (`unsaved`), never colour alone (the copy + the error line say it). */}
        <SettingsStatusRegion
          message={announcement}
          tone={savedFailure ? 'alert' : 'status'}
          testId={BACKEND_ANNOUNCER_TESTID}
        />
      </VStack>
    </SettingsSettingRow>
  );
};

// ── Idle auto-return control (#2853 ST-5) ────────────────────────────────────

/** Stepper increment for the idle timeout (seconds). */
const IDLE_TIMEOUT_STEP_S = 5;
const IDLE_TIMEOUT_INPUT_ID = 'companion-idle-timeout-seconds';
const IDLE_TIMEOUT_HELP_ID = 'companion-idle-timeout-help';

// ── Send-during-reply + reply hold-open grace (#2892 ST-6) ───────────────────
// The two AC8/AC9 controls inside the SAME "Behavior" group, after the idle
// auto-return row. Both commit immediately (no Save footer) and announce through
// ONE shared polite live region.

/** Frozen accessibility ids (QA-bound — do not rename). */
const SEND_DURING_REPLY_INPUT_ID = 'companion-send-during-reply';
const SEND_DURING_REPLY_HELP_ID = 'companion-send-during-reply-help';
const REPLY_GRACE_INPUT_ID = 'companion-reply-leave-grace';
const REPLY_GRACE_HELP_ID = 'companion-reply-leave-grace-help';

/** Shared commit confirmation lifetime (one polite region for every Behavior outcome). */
const SETTINGS_COMMIT_CONFIRMATION_MS = 2500;

// ── Spec #3556 R-1.2 — the Behavior GROUP reset row (copy verbatim) ──────────

/** The defaults row label (the row the group reset control lives in). */
export const BEHAVIOR_GROUP_RESET_ROW_LABEL = 'Behavior defaults';

/** The defaults row description — names the companion engine backend explicitly (G-475). */
export const BEHAVIOR_GROUP_RESET_DESCRIPTION =
  'Restore visibility, auto-return, sending, reply hold-open and the companion engine backend to their defaults.';

/** The visible + accessible label of the group reset trigger. */
export const BEHAVIOR_GROUP_RESET_LABEL = 'Reset Behavior to defaults';

/** The confirmed outcome sentence announced on `{ ok: true }`. */
export const BEHAVIOR_GROUP_RESET_OUTCOME = 'Behavior reset to defaults.';

/** The ONE group reset hook + its settled feedback/error slots (R-1.2 / R-3.2). */
export const BEHAVIOR_GROUP_RESET_TESTID = 'companion-group-behavior-reset';
export const BEHAVIOR_GROUP_RESET_FEEDBACK_TESTID = 'companion-group-behavior-reset-feedback';
export const BEHAVIOR_GROUP_RESET_ERROR_TESTID = 'companion-group-behavior-reset-error';

/** The write sources the Behavior group's ONE controller attributes outcomes to. */
type BehaviorWriteSource =
  | 'behaviorVisibility'
  | 'behaviorIdle'
  | 'behaviorSend'
  | 'behaviorGrace'
  | 'behaviorGroupReset';

/**
 * Read the G-275 forced-failure lever per write (Spec #3556 R-3.3). Only a
 * non-empty string short-circuits; absent/empty/non-string is inert. The
 * backend-mode write keeps its OWN direct `save_setting` path (never
 * `settingsService.set`), so it reads the same lever here.
 */
function readForcedBackendWriteFailure(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = (window as unknown as Record<string, unknown>)[SETTINGS_WRITE_FAIL_GLOBAL];
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

/** Exact copy (UI/UX §1d/§5) — sentence case, no exclamation marks. */
const SEND_DURING_REPLY_LABEL = 'Sending while Fredo is replying';
const SEND_DURING_REPLY_HELP =
  'Choose what happens when you send a message before Fredo finishes the last one.';
const SEND_DURING_REPLY_OPTION_QUEUE = 'Queue until Fredo finishes';
const SEND_DURING_REPLY_OPTION_INTERRUPT = 'Interrupt and send now';

const REPLY_GRACE_LABEL = 'Keep replies open after the pointer leaves';
/** The `aria-label` names the FIELD unit; the visible label stays unit-free. */
const REPLY_GRACE_ARIA_LABEL = `${REPLY_GRACE_LABEL} (seconds)`;
const REPLY_GRACE_HELP =
  'Fredo keeps a finished reply on screen for this long after your pointer leaves it.';
const REPLY_GRACE_UNIT = 's';

/** SECONDS are the editing unit; the persisted value is integer milliseconds. */
const REPLY_GRACE_MIN_S = MIN_REPLY_LEAVE_GRACE_MS / 1000;
const REPLY_GRACE_MAX_S = MAX_REPLY_LEAVE_GRACE_MS / 1000;
const REPLY_GRACE_STEP_S = REPLY_LEAVE_GRACE_STEP_MS / 1000;

/**
 * The hook's curated fail-closed readiness sentence (mirrors
 * `useCompanionReadiness`'s `FAIL_CLOSED_DETAIL`). When the probe error IS this
 * sentence it is the primary message; any other (raw caught) text is demoted to
 * the muted `detail` line so a wire string is never the primary sentence.
 */
const CURATED_HOOK_ERROR = 'Could not determine readiness — the Fredo backend is unavailable.';
const READINESS_FALLBACK_MESSAGE = "Couldn't check Companion readiness.";

const sendDuringReplyOptionLabel = (disposition: CompanionSendDisposition): string =>
  (disposition === 'interrupt' ? SEND_DURING_REPLY_OPTION_INTERRUPT : SEND_DURING_REPLY_OPTION_QUEUE);

export const CompanionSettingsPanel: React.FC = () => {
  const {
    state, setVisible, idleTimeoutSeconds, setIdleTimeoutSeconds,
    sendDuringReply, setSendDuringReply, replyLeaveGraceMs, setReplyLeaveGraceMs,
  } = useCompanion();
  const { isVisible } = state;

  // Readiness gate (#2855): the backend is authoritative. While not ready — and
  // while the first probe is still in flight — the wizard is the primary content.
  const {
    readiness, checking, error: probeError, refresh, runAction, runningActionId, actionError,
    modelFiles, serverLaunch, sttDevices, refreshSttDevices,
  } = useCompanionReadiness();

  // ── AC-24 — the backend-mode control state (Spec #3141 ST-6) ───────────────
  // `mode` is `null` ONLY while the persisted value is being read (never a
  // fabricated selection — the Behavior group reset is `disabled` then). The
  // write keeps its EXISTING direct `save_setting` IPC (never
  // `settingsService.set`, R-3.5).
  const [mode, setMode] = useState<CompanionBackendMode | null>(null);
  const persistedModeRef = useRef<CompanionBackendMode>('auto');
  const [saveState, setSaveState] = useState<BackendSaveState>('persisted');
  const [backendAnnouncement, setBackendAnnouncement] = useState('');
  const backendMountedRef = useRef(true);

  useEffect(() => {
    backendMountedRef.current = true;
    return () => {
      backendMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let raw: string | null | undefined;
      try {
        raw = await adapterBridge.invoke<string | null>('get_setting', {
          key: COMPANION_BACKEND_SETTING_KEY,
        });
      } catch {
        raw = undefined;
      }
      if (cancelled) return;
      if (raw === undefined) {
        // No Tauri host (dev server / jsdom) — consult the localStorage shadow,
        // matching every other settings read.
        try {
          raw = localStorage.getItem(COMPANION_BACKEND_SETTING_KEY);
        } catch {
          raw = null;
        }
      }
      const resolved = coerceCompanionBackendMode(raw);
      if (!backendMountedRef.current) return;
      persistedModeRef.current = resolved;
      setMode(resolved);
      setSaveState('persisted');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ── Spec #3556 R-3.2 / R-3.3 / R-3.5 — backend-mode write (ONE timing change) ─
  // The write keeps its EXISTING direct `save_setting` path. The success sentence
  // moves from BEFORE the write to the `save_setting`-resolved branch, so a
  // failed write can never publish the optimistic success copy: in flight the
  // region reads `Saving…`, on resolve it confirms, on failure it announces ONLY
  // `COMPANION_BACKEND_SAVE_ERROR_COPY` and reverts the painted selection. The
  // forced-failure lever is read per write BEFORE the IPC — a non-empty string
  // settles `{ ok: false, error: <verbatim> }` without invoking `save_setting`.
  const selectBackendMode = useCallback(
    (next: CompanionBackendMode): Promise<SettingsWriteResult> => {
      if (next === persistedModeRef.current && saveState === 'persisted') {
        setMode(next);
        return Promise.resolve({ ok: true });
      }
      const previous = persistedModeRef.current;
      // The selection paints synchronously (feedback before the round-trip); a
      // rejected write reverts it (§2.3 `unsaved`).
      setMode(next);
      setSaveState('pending');
      setBackendAnnouncement(SETTINGS_SAVING_FEEDBACK);

      return (async (): Promise<SettingsWriteResult> => {
        const forced = readForcedBackendWriteFailure();
        if (forced !== null) {
          // R-3.3 — settle `{ ok: false, error: <verbatim> }` WITHOUT invoking
          // `save_setting`. Yielding one microtask lets the optimistic selection
          // commit and the failure settle on separate commits, exactly like a
          // real rejected IPC, so the controlled SegmentGroup re-syncs back to
          // the last persisted mode.
          await Promise.resolve();
          if (backendMountedRef.current) {
            setMode(previous);
            setSaveState('unsaved');
            setBackendAnnouncement(COMPANION_BACKEND_SAVE_ERROR_COPY);
          }
          return { ok: false, error: forced };
        }
        try {
          await adapterBridge.invoke('save_setting', {
            key: COMPANION_BACKEND_SETTING_KEY,
            value: next,
          });
          // Mirror to the localStorage shadow (dev fidelity, same as
          // `settingsService.set`).
          try { localStorage.setItem(COMPANION_BACKEND_SETTING_KEY, next); } catch { /* quota */ }
          persistedModeRef.current = next;
          if (backendMountedRef.current) {
            setSaveState('persisted');
            setBackendAnnouncement(
              `Companion backend set to ${backendSegmentLabel(next)}. Applies the next time the companion engine starts.`,
            );
          }
          return { ok: true };
        } catch (e) {
          const error = typeof e === 'string' ? e : e instanceof Error ? e.message : String(e);
          if (backendMountedRef.current) {
            setMode(previous);
            setSaveState('unsaved');
            setBackendAnnouncement(COMPANION_BACKEND_SAVE_ERROR_COPY);
          }
          return { ok: false, error };
        }
      })();
    },
    [saveState],
  );

  // ── Idle auto-return duration (#2853 ST-5) ─────────────────────────────────
  // A local draft mirrors the persisted value while the user edits; the value is
  // written ONLY on commit (blur / Enter / stepper), never per keystroke.
  // `setIdleTimeoutSeconds` clamps (default 60, range [5, 3600]) so a cleared /
  // non-numeric / out-of-range entry heals instead of wedging the timer.
  const [idleDraft, setIdleDraft] = useState<string>(String(idleTimeoutSeconds));
  const idleDraftRef = useRef<string>(String(idleTimeoutSeconds));

  // ── Spec #3556 R-3.2 — ONE write controller for the whole Behavior group ─────
  // Every Behavior write (visibility toggle, idle commit, send commit, grace
  // commit, the four per-control resets and the group reset's in-group legs) runs
  // through this ONE `useSettingsWrite` controller and `companion-settings-
  // commit-announcer` is derived from the SETTLED `SettingsWriteResult`. The
  // optimistic pre-write announcements are retired, so a failed write can never
  // publish a success sentence. `clearSaved` maps `saved` -> `idle` only.
  const {
    status: writeStatus,
    error: writeError,
    source: writeSource,
    run: runWrite,
    clearSaved,
  } = useSettingsWrite();

  /** The confirmed sentence of the most recent SUCCEEDED write (R-3.2). */
  const [savedSentence, setSavedSentence] = useState<string | null>(null);

  useEffect(() => {
    if (writeStatus !== 'saved') return undefined;
    const timer = setTimeout(() => {
      setSavedSentence(null);
      clearSaved();
    }, SETTINGS_COMMIT_CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [writeStatus, clearSaved]);

  // Re-sync the draft whenever the persisted value changes (async load on mount,
  // or a clamp applied on commit). The ref keeps stepper commits from going stale.
  useEffect(() => {
    const next = String(idleTimeoutSeconds);
    idleDraftRef.current = next;
    setIdleDraft(next);
  }, [idleTimeoutSeconds]);

  const handleIdleChange = useCallback((value: string) => {
    idleDraftRef.current = value;
    setIdleDraft(value);
  }, []);

  const commitIdleTimeout = useCallback((raw: string) => {
    // NaN / empty (Number('') === 0) / non-positive → default; else round + clamp.
    // `clampIdleTimeout` is the exact guard `setIdleTimeoutSeconds` applies, so the
    // announced value is the value that was persisted.
    const resolved = clampIdleTimeout(Number(raw));
    void runWrite(() => setIdleTimeoutSeconds(resolved), 'behaviorIdle').then((result) => {
      // R-3.2 — the confirmed sentence is published only AFTER the result settles.
      if (result.ok) setSavedSentence(`Auto-return set to ${resolved} s`);
    });
  }, [runWrite, setIdleTimeoutSeconds]);

  // ── Send-during-reply disposition + reply hold-open grace (#2892 ST-6) ─────
  // The disposition commits on change. The grace mirrors the idle draft/commit
  // pattern (persist ONLY on blur / Enter / stepper, never per keystroke). Both
  // announce through the ONE shared polite region, cleared after 2500 ms.
  const [graceDraft, setGraceDraft] = useState<string>(String(replyLeaveGraceMs / 1000));
  const graceDraftRef = useRef<string>(String(replyLeaveGraceMs / 1000));

  // Re-sync the draft whenever the persisted grace changes (async load on mount,
  // or a clamp applied on commit). The ref keeps stepper commits from going stale.
  useEffect(() => {
    const next = String(replyLeaveGraceMs / 1000);
    graceDraftRef.current = next;
    setGraceDraft(next);
  }, [replyLeaveGraceMs]);

  const handleVisibilityChange = useCallback((visible: boolean) => {
    void runWrite(() => setVisible(visible), 'behaviorVisibility').then((result) => {
      if (result.ok) {
        setSavedSentence(`Show Fredo Companion set to ${visible ? 'on' : 'off'}`);
      }
    });
  }, [runWrite, setVisible]);

  const commitSendDuringReply = useCallback((disposition: CompanionSendDisposition) => {
    void runWrite(() => setSendDuringReply(disposition), 'behaviorSend').then((result) => {
      if (result.ok) {
        setSavedSentence(
          `${SEND_DURING_REPLY_LABEL} set to ${sendDuringReplyOptionLabel(disposition)}`,
        );
      }
    });
  }, [runWrite, setSendDuringReply]);

  const handleGraceChange = useCallback((value: string) => {
    graceDraftRef.current = value;
    setGraceDraft(value);
  }, []);

  const commitGrace = useCallback((raw: string) => {
    // The field is SECONDS; the persisted setting is integer milliseconds. The
    // clamp heals a cleared / non-numeric / out-of-range entry, and the resolved
    // value is exactly what `setReplyLeaveGraceMs` stores, so the announcement is
    // the persisted truth.
    const resolvedMs = clampReplyLeaveGraceMs(Math.round(Number(raw) * 1000));
    // The commit is authoritative over the draft: write the clamped seconds back
    // immediately so an out-of-range draft is normalized on screen even when the
    // persisted value is unchanged (the `[replyLeaveGraceMs]` effect does not fire
    // for a no-op clamp). Without this the NumberInput would keep the typed text.
    const resolvedSeconds = String(resolvedMs / 1000);
    graceDraftRef.current = resolvedSeconds;
    setGraceDraft(resolvedSeconds);
    void runWrite(() => setReplyLeaveGraceMs(resolvedMs), 'behaviorGrace').then((result) => {
      if (result.ok) setSavedSentence(`Reply hold-open grace set to ${resolvedMs / 1000} s`);
    });
  }, [runWrite, setReplyLeaveGraceMs]);

  // ── Reset-to-default (#3495 AC2) ───────────────────────────────────────────
  // Each reset writes the declared default through the existing setter (now via
  // the group's ONE controller, R-3.2), announces only on settle, and (because
  // the trigger unmounts) moves focus to the row's own control. No confirmation —
  // these resets are reversible (R-1.4).
  const handleResetVisibility = useCallback(() => {
    void runWrite(() => setVisible(DEFAULT_COMPANION_VISIBLE), 'behaviorVisibility')
      .then((result) => {
        if (result.ok) setSavedSentence('Show Fredo Companion set to on');
      });
    focusRowControl('[aria-label="Show Fredo Companion"]');
  }, [runWrite, setVisible]);

  const handleResetIdle = useCallback(() => {
    void runWrite(() => setIdleTimeoutSeconds(DEFAULT_IDLE_TIMEOUT_S), 'behaviorIdle')
      .then((result) => {
        if (result.ok) setSavedSentence(`Auto-return set to ${DEFAULT_IDLE_TIMEOUT_S} s`);
      });
    focusRowControl(`#${IDLE_TIMEOUT_INPUT_ID}`);
  }, [runWrite, setIdleTimeoutSeconds]);

  const handleResetSend = useCallback(() => {
    void runWrite(() => setSendDuringReply(DEFAULT_COMPANION_SEND_DURING_REPLY), 'behaviorSend')
      .then((result) => {
        if (result.ok) {
          setSavedSentence(
            `${SEND_DURING_REPLY_LABEL} set to ${sendDuringReplyOptionLabel(DEFAULT_COMPANION_SEND_DURING_REPLY)}`,
          );
        }
      });
    focusRowControl(`#${SEND_DURING_REPLY_INPUT_ID}`);
  }, [runWrite, setSendDuringReply]);

  const handleResetGrace = useCallback(() => {
    void runWrite(() => setReplyLeaveGraceMs(DEFAULT_REPLY_LEAVE_GRACE_MS), 'behaviorGrace')
      .then((result) => {
        if (result.ok) {
          setSavedSentence(`Reply hold-open grace set to ${DEFAULT_REPLY_LEAVE_GRACE_MS / 1000} s`);
        }
      });
    focusRowControl(`#${REPLY_GRACE_INPUT_ID}`);
  }, [runWrite, setReplyLeaveGraceMs]);

  // ── Spec #3556 R-1.2 — the Behavior GROUP reset (five keys) ─────────────────
  // The disabled derivation covers ALL FIVE keys and the hydrating backend
  // (`mode === null` keeps it disabled — never write a default over a value the
  // panel has not read yet).
  const behaviorResetDisabled =
    mode === null ||
    (isVisible === DEFAULT_COMPANION_VISIBLE &&
      idleTimeoutSeconds === DEFAULT_IDLE_TIMEOUT_S &&
      sendDuringReply === DEFAULT_COMPANION_SEND_DURING_REPLY &&
      replyLeaveGraceMs === DEFAULT_REPLY_LEAVE_GRACE_MS &&
      mode === 'auto');

  /**
   * Group reset: awaits ONLY the DIFFERING in-group setters — `setVisible(true)`
   * (keeps the `SET_VISIBLE` dispatch + `companion-presence` broadcast),
   * `setIdleTimeoutSeconds(60)`, `setSendDuringReply('queue')`,
   * `setReplyLeaveGraceMs(2000)` — sequentially through the ONE controller,
   * returning the first non-ok `SettingsWriteResult`; and, when the backend mode
   * is `'gpu'` or `'cpu'`, `selectBackendMode('auto')` through the backend's OWN
   * direct `save_setting` write path (never `settingsService.set`; its outcome
   * announces in `companion-backend-announcer` / errors in
   * `companion-backend-mode-error`). A value already at its default is not
   * rewritten; an all-default activation issues no write. Never a destructive
   * confirmation: one activation, no dialog, no `confirmLabel`/`acknowledgeLabel`.
   */
  const handleResetBehaviorGroup = useCallback(() => {
    if (mode === null) return;
    const needVisible = isVisible !== DEFAULT_COMPANION_VISIBLE;
    const needIdle = idleTimeoutSeconds !== DEFAULT_IDLE_TIMEOUT_S;
    const needSend = sendDuringReply !== DEFAULT_COMPANION_SEND_DURING_REPLY;
    const needGrace = replyLeaveGraceMs !== DEFAULT_REPLY_LEAVE_GRACE_MS;
    const needBackend = mode === 'gpu' || mode === 'cpu';
    if (!needVisible && !needIdle && !needSend && !needGrace && !needBackend) return;
    if (needVisible || needIdle || needSend || needGrace) {
      void runWrite(async (): Promise<SettingsWriteResult> => {
        if (needVisible) {
          const visibleResult = await setVisible(DEFAULT_COMPANION_VISIBLE);
          if (!visibleResult.ok) return visibleResult;
        }
        if (needIdle) {
          const idleResult = await setIdleTimeoutSeconds(DEFAULT_IDLE_TIMEOUT_S);
          if (!idleResult.ok) return idleResult;
        }
        if (needSend) {
          const sendResult = await setSendDuringReply(DEFAULT_COMPANION_SEND_DURING_REPLY);
          if (!sendResult.ok) return sendResult;
        }
        if (needGrace) {
          const graceResult = await setReplyLeaveGraceMs(DEFAULT_REPLY_LEAVE_GRACE_MS);
          if (!graceResult.ok) return graceResult;
        }
        return { ok: true };
      }, 'behaviorGroupReset').then((result) => {
        if (result.ok) setSavedSentence(BEHAVIOR_GROUP_RESET_OUTCOME);
      });
    }
    if (needBackend) void selectBackendMode('auto');
  }, [
    mode, isVisible, idleTimeoutSeconds, sendDuringReply, replyLeaveGraceMs,
    runWrite, setVisible, setIdleTimeoutSeconds, setSendDuringReply, setReplyLeaveGraceMs,
    selectBackendMode,
  ]);

  // Invalid draft: non-numeric / outside [0, 60] seconds. The clamp still heals
  // the persisted value on commit; this only drives the editing treatment.
  const parsedGraceDraft = Number(graceDraft);
  const isGraceDraftInvalid = !Number.isFinite(parsedGraceDraft)
    || parsedGraceDraft < REPLY_GRACE_MIN_S
    || parsedGraceDraft > REPLY_GRACE_MAX_S;

  const isReady = !checking && readiness?.ready === true;

  // Invalid draft: non-numeric / cleared (Number('') === 0) / outside [5, 3600].
  // The clamp still heals the persisted value on commit; this only drives the
  // visible editing treatment (H8).
  const parsedIdleDraft = Number(idleDraft);
  const isIdleDraftInvalid = !Number.isFinite(parsedIdleDraft)
    || parsedIdleDraft < MIN_IDLE_TIMEOUT_S
    || parsedIdleDraft > MAX_IDLE_TIMEOUT_S;

  // ── Spec #3556 R-3.2 — the initiating row's feedback/error slot ─────────────
  // ONE owner per outcome, attributed through the controller's `source`, so a
  // failure on one control never paints a sibling's error.
  const slotFor = (...sources: BehaviorWriteSource[]): { feedback?: string; error?: string } => {
    if (writeSource === null || !sources.includes(writeSource as BehaviorWriteSource)) return {};
    if (writeStatus === 'saving') return { feedback: SETTINGS_SAVING_FEEDBACK };
    if (writeStatus === 'saved') return { feedback: SETTINGS_SAVED_FEEDBACK };
    if (writeStatus === 'error' && writeError !== null) {
      return { error: settingsWriteErrorText(writeError) };
    }
    return {};
  };
  const visibilityRowSlot = slotFor('behaviorVisibility');
  const idleRowSlot = slotFor('behaviorIdle');
  const sendRowSlot = slotFor('behaviorSend');
  const graceRowSlot = slotFor('behaviorGrace');
  const groupResetSlot = slotFor('behaviorGroupReset');

  // ── Spec #3556 R-3.2 — the ONE region, derived from the SETTLED write state ──
  const writeErrorText =
    writeStatus === 'error' && writeError !== null ? settingsWriteErrorText(writeError) : null;
  const regionMessage: string | null =
    writeStatus === 'saving'
      ? SETTINGS_SAVING_FEEDBACK
      : writeErrorText !== null
        ? writeErrorText
        : writeStatus === 'saved'
          ? savedSentence
          : '';
  const regionTone: 'status' | 'alert' = writeStatus === 'error' ? 'alert' : 'status';

  // The persisted prerequisite set (a `checking` probe derives the registry rows).
  const prerequisiteRows: CompanionSetupWizardPrerequisite[] = checking
    ? COMPANION_SETUP_STEPS.map((step) => ({
        id: step.id,
        uiState: 'checking' as PrerequisiteUiState,
      }))
    : (readiness?.prerequisites ?? []).map((p) => ({
        id: p.id,
        uiState: p.state as PrerequisiteUiState,
        detail: p.detail,
        resolvedPath: p.resolvedPath,
      }));

  // AC-25 recovery path: the backend control must be reachable in the not-ready
  // state whenever the model files ARE installed (the engine start may have
  // failed under `gpu`). It is absent only when the model files are missing.
  const modelFilesInstalled =
    !checking && prerequisiteRows.some((p) => p.id === 'modelFiles' && p.uiState === 'installed');

  // The ONE engine render site — the collapsed-by-default Advanced disclosure
  // holding the Companion engine group. Serves the ready branch AND the
  // not-ready-with-model-files recovery branch.
  const engineGroup = (
    <SettingsAdvancedDisclosure label="Advanced" description="Engine backend and diagnostics">
      <SettingsSectionGroup title="Companion engine" testId="companion-group-engine">
        <CompanionEngineGroup
          mode={mode}
          onSelectMode={selectBackendMode}
          saveState={saveState}
          backend={serverLaunch?.backend ?? null}
          statusAvailable={serverLaunch !== null}
          devices={serverLaunch?.devices ?? []}
          engineRunning={serverLaunch?.state === 'healthy' || serverLaunch?.state === 'starting'}
          announcement={backendAnnouncement}
        />
      </SettingsSectionGroup>
    </SettingsAdvancedDisclosure>
  );

  // Readiness-probe error copy (panel-only mapping, G-505): the curated hook
  // sentence is the primary message; any raw caught text is demoted to `detail`.
  const readinessMessage =
    probeError === CURATED_HOOK_ERROR ? CURATED_HOOK_ERROR : READINESS_FALLBACK_MESSAGE;
  const readinessDetail =
    probeError === CURATED_HOOK_ERROR ? undefined : probeError ?? undefined;

  // ── Voice input (#2876 ST-5 → #2877 ST-4 → #2914 ST-3) ─────────────────────
  // The voice group is informational: it NEVER gates this panel (the readiness
  // gate above is fed by the backend + serverLaunch only).
  if (!isReady) {
    // While checking (or not ready), render the wizard — never the toggles or the
    // Teleport tip. AC-25's ONLY recovery path is the engine group, so it renders
    // BELOW the wizard (collapsed) once the model files are installed.
    return (
      <VStack align="stretch" gap={6} minW={0} w="100%">
        {probeError !== null && (
          <SettingsErrorState
            testId="companion-readiness-error"
            role="alert"
            tone="block"
            message={readinessMessage}
            detail={readinessDetail}
            nextStep="Choose Re-check to try again."
            action={
              <Button size="sm" variant="outline" onClick={() => { void refresh(); }}>
                Re-check
              </Button>
            }
          />
        )}
        <CompanionSetupWizard
          prerequisites={prerequisiteRows}
          runningActionId={runningActionId}
          actionError={actionError}
          modelFiles={modelFiles}
          serverLaunch={serverLaunch}
          onRunAction={(id) => { void runAction(id); }}
          onRecheck={() => { void refresh(); }}
        />
        {modelFilesInstalled && engineGroup}
      </VStack>
    );
  }

  return (
    <VStack data-testid="companion-controls" align="stretch" gap={6} minW={0} w="100%">
      {/* Section header (#3495 AC1 — the shared Settings section header: the
          content-mode h2 this panel owns; the shell names the region). */}
      <SettingsSectionHeader
        title="Companion"
        description="Show or hide the desktop buddy and set how it behaves."
      />

      {/* Behavior group — visibility toggle + auto-return + send/grace. */}
      <SettingsSectionGroup title="Behavior" testId="companion-group-behavior">
        {/* Enable / Disable */}
        <SettingsSettingRow
          label="Show Fredo Companion"
          description="Display the desktop buddy overlay"
          feedback={visibilityRowSlot.feedback}
          error={visibilityRowSlot.error}
          reset={
            !isVisible ? (
              <SettingsResetButton
                label="Reset Show Fredo Companion to default"
                onReset={handleResetVisibility}
              />
            ) : undefined
          }
        >
          <Switch.Root
            checked={isVisible}
            onCheckedChange={(e) => handleVisibilityChange(e.checked)}
            colorPalette="accent"
            size="lg"
            minH="32px"
            minW="32px"
          >
            <Switch.HiddenInput aria-label="Show Fredo Companion" />
            {/* #2864 R1 — non-text contrast (REQ-5). Checked thumb = the computed
                on-accent foreground (T5); the unchecked track uses --text-primary
                so the OFF thumb also clears 3:1 in EVERY preset. The switch slot
                recipe paints the focus ring (no component-level override). */}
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

        {/* Idle auto-return duration — #2853 ST-5. */}
        <SettingsSettingRow
          label="Auto-return after inactivity"
          description={
            <span id={IDLE_TIMEOUT_HELP_ID}>
              Fredo returns to the desktop after this many seconds without interaction.
            </span>
          }
          feedback={idleRowSlot.feedback}
          error={
            idleRowSlot.error ??
            (isIdleDraftInvalid ? `Enter ${MIN_IDLE_TIMEOUT_S}–${MAX_IDLE_TIMEOUT_S} s` : undefined)
          }
          reset={
            idleTimeoutSeconds !== DEFAULT_IDLE_TIMEOUT_S ? (
              <SettingsResetButton
                label="Reset Auto-return after inactivity to default"
                onReset={handleResetIdle}
              />
            ) : undefined
          }
        >
          <HStack gap={1} align="center">
            <NumberInput.Root
              ids={{ input: IDLE_TIMEOUT_INPUT_ID }}
              value={idleDraft}
              onValueChange={(e) => handleIdleChange(e.value)}
              onValueCommit={(e) => commitIdleTimeout(e.value)}
              min={MIN_IDLE_TIMEOUT_S}
              max={MAX_IDLE_TIMEOUT_S}
              step={IDLE_TIMEOUT_STEP_S}
              size="sm"
              width="110px"
            >
              {/* Zag only invokes onValueCommit on blur/Enter, so persist the
                  latest value explicitly when the stepper control is clicked. */}
              <NumberInput.Control onClick={() => commitIdleTimeout(idleDraftRef.current)} />
              <NumberInput.Input
                id={IDLE_TIMEOUT_INPUT_ID}
                aria-label="Auto-return after inactivity (seconds)"
                aria-describedby={IDLE_TIMEOUT_HELP_ID}
                aria-invalid={isIdleDraftInvalid}
                _invalid={{ borderColor: 'status.errorStrong' }}
              />
            </NumberInput.Root>
            <Text as="span" fontSize="sm" color="fg.muted">
              s
            </Text>
          </HStack>
        </SettingsSettingRow>

        {/* Send-during-reply disposition (#2892 ST-6, REQ-9/REQ-12) — the shared
            select recipe carries the token chrome; commits immediately. */}
        <SettingsSettingRow
          label={SEND_DURING_REPLY_LABEL}
          description={<span id={SEND_DURING_REPLY_HELP_ID}>{SEND_DURING_REPLY_HELP}</span>}
          feedback={sendRowSlot.feedback}
          error={sendRowSlot.error}
          reset={
            sendDuringReply !== DEFAULT_COMPANION_SEND_DURING_REPLY ? (
              <SettingsResetButton
                label="Reset Sending while Fredo is replying to default"
                onReset={handleResetSend}
              />
            ) : undefined
          }
        >
          <chakra.select
            data-testid={SEND_DURING_REPLY_INPUT_ID}
            id={SEND_DURING_REPLY_INPUT_ID}
            aria-label={SEND_DURING_REPLY_LABEL}
            aria-describedby={SEND_DURING_REPLY_HELP_ID}
            value={sendDuringReply}
            onChange={(e) => commitSendDuringReply(e.target.value as CompanionSendDisposition)}
            {...selectRecipeWith({ height: '32px' })}
          >
            <option value="queue">{SEND_DURING_REPLY_OPTION_QUEUE}</option>
            <option value="interrupt">{SEND_DURING_REPLY_OPTION_INTERRUPT}</option>
          </chakra.select>
        </SettingsSettingRow>

        {/* Reply hold-open grace (#2892 ST-6, REQ-10/REQ-12) — the FIELD edits
            seconds; the persisted setting is integer milliseconds. The row root
            carries the catalogue anchor; the input keeps the frozen id. */}
        <SettingsSettingRow
          anchorTestId={REPLY_GRACE_INPUT_ID}
          label={REPLY_GRACE_LABEL}
          description={<span id={REPLY_GRACE_HELP_ID}>{REPLY_GRACE_HELP}</span>}
          feedback={graceRowSlot.feedback}
          error={
            graceRowSlot.error ??
            (isGraceDraftInvalid ? `Enter ${REPLY_GRACE_MIN_S}–${REPLY_GRACE_MAX_S} s` : undefined)
          }
          reset={
            replyLeaveGraceMs !== DEFAULT_REPLY_LEAVE_GRACE_MS ? (
              <SettingsResetButton
                label="Reset Keep replies open after the pointer leaves to default"
                onReset={handleResetGrace}
              />
            ) : undefined
          }
        >
          <HStack gap={1} align="center">
            <NumberInput.Root
              ids={{ input: REPLY_GRACE_INPUT_ID }}
              value={graceDraft}
              onValueChange={(e) => handleGraceChange(e.value)}
              onValueCommit={(e) => commitGrace(e.value)}
              min={REPLY_GRACE_MIN_S}
              max={REPLY_GRACE_MAX_S}
              step={REPLY_GRACE_STEP_S}
              size="sm"
              width="110px"
            >
              {/* Zag only invokes onValueCommit on blur/Enter, so persist the
                  latest value explicitly when the stepper control is clicked. */}
              <NumberInput.Control onClick={() => commitGrace(graceDraftRef.current)} />
              <NumberInput.Input
                id={REPLY_GRACE_INPUT_ID}
                aria-label={REPLY_GRACE_ARIA_LABEL}
                aria-describedby={REPLY_GRACE_HELP_ID}
                aria-invalid={isGraceDraftInvalid}
                _invalid={{ borderColor: 'status.errorStrong' }}
              />
            </NumberInput.Root>
            <Text as="span" fontSize="sm" color="fg.muted">
              {REPLY_GRACE_UNIT}
            </Text>
          </HStack>
        </SettingsSettingRow>

        {/* ── Spec #3556 R-1.2 — the Behavior group reset (LAST row) ───────── */}
        {/* A SettingsSettingRow whose CHILD is the text reset (LayoutSettings.tsx
            :747-762 / AppPresentationSettings.tsx:519-530 precedent). The row
            carries the settled feedback/error slot; the reset never passes
            `confirmLabel` / `acknowledgeLabel` — no default reset is destructive
            (R-1.4). `disabled` while EVERY key sits at its default or while the
            backend mode is still hydrating (`mode === null`). */}
        <SettingsSettingRow
          label={BEHAVIOR_GROUP_RESET_ROW_LABEL}
          description={BEHAVIOR_GROUP_RESET_DESCRIPTION}
          feedback={groupResetSlot.feedback}
          error={groupResetSlot.error}
          feedbackTestId={BEHAVIOR_GROUP_RESET_FEEDBACK_TESTID}
          errorTestId={BEHAVIOR_GROUP_RESET_ERROR_TESTID}
        >
          <SettingsResetButton
            variant="text"
            label={BEHAVIOR_GROUP_RESET_LABEL}
            testId={BEHAVIOR_GROUP_RESET_TESTID}
            disabled={behaviorResetDisabled}
            onReset={handleResetBehaviorGroup}
          />
        </SettingsSettingRow>

        {/* ONE region for every Behavior outcome, derived from the SETTLED write
            state (#3495 AC2/AC3 → Spec #3556 R-3.2). */}
        <SettingsStatusRegion
          message={regionMessage}
          tone={regionTone}
          testId="companion-settings-commit-announcer"
        />
      </SettingsSectionGroup>

      {/* Voice input group (#2877 ST-4 → #2914 ST-3) — enable switch, model-audio
          capability row and input device. Extracted into `VoiceInputSettings`. */}
      <VoiceInputSettings
        sttDevices={sttDevices}
        onRescanDevices={() => { void refreshSttDevices(); }}
      />

      {/* Teleport tip — always full contrast (#2864 H6: no dimming, ever). */}
      <SettingsSectionGroup title="Teleport" testId="companion-group-teleport">
        <Text fontSize="sm" color="fg.muted">
          Hold{' '}
          <Text
            as="kbd"
            fontFamily="monospace"
            px={1}
            py={0.5}
            borderRadius="sm"
            bg="bg.canvas"
            border="1px solid"
            borderColor="border.subtle"
          >
            Ctrl
          </Text>{' '}
          and right-click anywhere to teleport Fredo there.
        </Text>
      </SettingsSectionGroup>

      {/* Advanced disclosure — the Companion engine group (progressively
          disclosed; collapsed by default). */}
      {engineGroup}
    </VStack>
  );
};

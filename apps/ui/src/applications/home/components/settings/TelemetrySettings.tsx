import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, chakra, HStack, Icon, Switch, Text, VStack } from '@chakra-ui/react';
import { LuTrash2 } from 'react-icons/lu';
import { adapterBridge } from '../../../../shared/utils/adapterBridge';
import { settingsService, type SettingsWriteResult } from '../../../../applications/settings';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_SAVING_FEEDBACK,
  settingsWriteErrorText,
  useSettingsWrite,
  type SettingsWriteStatus,
} from '../../../../applications/settings/useSettingsWrite';
import {
  SETTINGS_SECTION_RESET_LABEL,
  SettingsAdvancedDisclosure,
  SettingsDestructiveConfirm,
  SettingsResetButton,
  SettingsSectionGroup,
  SettingsSectionHeader,
  SettingsSettingRow,
} from '../../../../applications/settings-app/components/SettingsSectionPrimitives';
import {
  SettingsEmptyState,
  SettingsErrorState,
  SettingsLoadingSkeleton,
  SettingsStatusRegion,
} from '../../../../applications/settings-app/components/SettingsSectionStates';
import { selectRecipeWith } from '../../../../shared/utils/selectStyles';

/**
 * TelemetrySettings — Agent & data → Telemetry (Spec #3488 ST-4; Spec #3497 ST-1).
 *
 * Composed onto the shared Settings section design language (#3471 primitives,
 * consumed VERBATIM — never edited). The shell owns the single
 * `<h2>Telemetry</h2>` (`heading: 'shell'`), so this section is content-only:
 * a plain `VStack` root carrying `settings-telemetry-section`, a
 * `SettingsSectionHeader variant="description-only"` with
 * `settings-telemetry-section-description`, then the pinned group reading order
 * (What Fredo records → Storage → ONE Advanced ▸ Log detail disclosure → Delete
 * stored telemetry → Defaults), one `SettingsStatusRegion`, and the ONE shared
 * `SettingsDestructiveConfirm` for the purge. The outer `Card.Root` / `Card.Body`
 * chrome is dropped — the shell already owns the padded surfaced pane.
 *
 * #3497 ST-1 closes AC3's two unbuilt halves:
 *  - the initial read now passes `settingsService.get`'s `onHostReadFailure`
 *    channel for all six keys and renders `settings-telemetry-load-error`
 *    (`SettingsErrorState`, message + next step + Retry) on failure — the
 *    controls are NOT shown as if they held defaults (the pre-#3497 mount effect
 *    swallowed the failure at the old `catch { /* defaults already set *​/ }`);
 *  - a SUCCESSFUL read with all four stats figures zero renders the neutral
 *    `settings-telemetry-empty`; a FAILED stats read renders the inline
 *    `telemetry-stats-error` instead of zero figures; the retained stats readout
 *    carries the `settings-telemetry-stats` hook.
 *
 * Min Log Level and Aggregation move into the ONE `telemetry-advanced`
 * disclosure, keeping their reset hooks, their disabled-child logic and their
 * per-control feedback.
 *
 * Non-goals preserved: the six keys/defaults/serialization, the backend
 * commands and payloads, the `!enabled` / `!metricsEnabled` /
 * `!loggingEnabled` disabled-child cascade, the `switchEpoch` remount guard,
 * and the purge path (a section default-reset never calls `telemetry_purge`;
 * the purge action never counts as a default-reset).
 */

interface TelemetryStats {
  spanCount: number;
  metricPointCount: number;
  logCount: number;
  storageBytes: number;
}

const RETENTION_OPTIONS = [
  { value: '7', label: '7 days' },
  { value: '14', label: '14 days' },
  { value: '30', label: '30 days' },
] as const;

const AGGREGATION_OPTIONS = [
  { value: '10', label: '10s' },
  { value: '30', label: '30s' },
  { value: '60', label: '60s' },
  { value: '120', label: '120s' },
  { value: '300', label: '300s' },
] as const;

const LEVEL_OPTIONS = [
  { value: 'TRACE', label: 'TRACE' },
  { value: 'DEBUG', label: 'DEBUG' },
  { value: 'INFO', label: 'INFO' },
  { value: 'WARN', label: 'WARN' },
  { value: 'ERROR', label: 'ERROR' },
] as const;

/** The select chrome — the ONE shared token recipe (`selectStyles.ts`), never NativeSelect. */
const selectStyles = selectRecipeWith({
  width: 'auto',
  p: 2,
});

// ── New copy (UI/UX §2 — the only new strings in this slice) ────────────────────

const SECTION_DESCRIPTION =
  'See and change what Fredo records, how long it is kept, and clear it when you want.';
const CAPTURE_GROUP_COPY = 'Turn capture on or off for each signal type.';
const STORAGE_GROUP_COPY = 'How long data is kept, and what is stored right now.';
const ADVANCED_DESCRIPTION = 'Log detail and metric sampling.';
const LOG_DETAIL_GROUP_COPY = 'Only change these when you are diagnosing a problem.';
const DANGER_GROUP_COPY = 'Deleting data cannot be undone and there is no backup.';
const DEFAULTS_GROUP_COPY =
  'Restores every setting in this section to its default. Stored telemetry data is not deleted.';

/** Controller `source` ids (Names Block — `TelemetrySettingSource`). */
export type TelemetrySettingSource =
  | 'tracingEnabled'
  | 'metricsEnabled'
  | 'loggingEnabled'
  | 'loggingLevel'
  | 'retentionDays'
  | 'aggregationWindow'
  | 'purge'
  | 'resetSection';

/** The six persisted controls (the value-bearing sources). */
type TelemetryControlSource = Exclude<TelemetrySettingSource, 'purge' | 'resetSection'>;

interface TelemetryValues {
  tracingEnabled: boolean;
  metricsEnabled: boolean;
  loggingEnabled: boolean;
  loggingLevel: string;
  retentionDays: string;
  aggregationWindow: string;
}

/** Defaults + persisted keys — frozen literals (byte-unchanged by this slice). */
const TELEMETRY_DEFAULTS: TelemetryValues = {
  tracingEnabled: true,
  metricsEnabled: true,
  loggingEnabled: true,
  loggingLevel: 'INFO',
  retentionDays: '7',
  aggregationWindow: '60',
};

const SETTING_KEYS: Record<TelemetryControlSource, string> = {
  tracingEnabled: 'tracing.enabled',
  metricsEnabled: 'tracing.metrics_enabled',
  loggingEnabled: 'tracing.logging_enabled',
  loggingLevel: 'tracing.logging_level',
  retentionDays: 'tracing.retention_days',
  aggregationWindow: 'tracing.metrics_aggregation_s',
};

/** The composed section-reset write order (the first control is the attribution fallback). */
const CONTROL_ORDER: readonly TelemetryControlSource[] = [
  'tracingEnabled',
  'metricsEnabled',
  'loggingEnabled',
  'retentionDays',
  'loggingLevel',
  'aggregationWindow',
];

/**
 * Raw-string deserializer for the three string-valued telemetry settings.
 * `settingsService.get`'s default deserializer JSON-parses a stored `'7'`/`'60'`
 * into a number, so a strict string-default equality predicate sees `7 !== '7'`
 * and leaves the reset enabled at default (R-1.1, Q-2). Passing `(raw) => raw`
 * keeps the value the string the six controls store and compare.
 */
const rawString = (raw: string): string => raw;

// ── Helpers ─────────────────────────────────────────────────────────────────────

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Same string/Error/String rule as `settingsService.set`. */
function writeErrorMessage(error: unknown): string {
  return typeof error === 'string' ? error : error instanceof Error ? error.message : String(error);
}

/** Per-control error/feedback props: exactly ONE of `error` / `feedback`, attributed by `source`. */
function controlMessages(
  status: SettingsWriteStatus,
  source: string | null,
  error: string | null,
  expected: TelemetrySettingSource,
): { error?: string; feedback?: string } {
  if (status === 'error' && source === expected && error !== null) {
    return { error: settingsWriteErrorText(error) };
  }
  if (source === expected && status === 'saving') {
    return { feedback: SETTINGS_SAVING_FEEDBACK };
  }
  if (source === expected && status === 'saved') {
    return { feedback: SETTINGS_SAVED_FEEDBACK };
  }
  return {};
}

/** The three toggle controls (Ark's hidden checkbox input needs a remount to resync). */
type TelemetryToggleSource = 'tracingEnabled' | 'metricsEnabled' | 'loggingEnabled';

function isToggleSource(source: TelemetryControlSource): source is TelemetryToggleSource {
  return (
    source === 'tracingEnabled' ||
    source === 'metricsEnabled' ||
    source === 'loggingEnabled'
  );
}

/** Return a copy of `values` with ONE control set to `next`. */
function applyControlValue(
  values: TelemetryValues,
  source: TelemetryControlSource,
  next: boolean | string,
): TelemetryValues {
  switch (source) {
    case 'tracingEnabled':
      return { ...values, tracingEnabled: Boolean(next) };
    case 'metricsEnabled':
      return { ...values, metricsEnabled: Boolean(next) };
    case 'loggingEnabled':
      return { ...values, loggingEnabled: Boolean(next) };
    case 'loggingLevel':
      return { ...values, loggingLevel: String(next) };
    case 'retentionDays':
      return { ...values, retentionDays: String(next) };
    case 'aggregationWindow':
      return { ...values, aggregationWindow: String(next) };
    default:
      return values;
  }
}

/** Invoke a backend command, then persist the setting — a failure at either step is a failed write. */
async function invokeThenSet(
  command: string,
  args: Record<string, unknown>,
  key: string,
  value: string,
): Promise<SettingsWriteResult> {
  try {
    await adapterBridge.invoke(command, args);
  } catch (error) {
    return { ok: false, error: writeErrorMessage(error) };
  }
  return settingsService.set(key, value);
}

/** The SAME persistence path a normal edit takes for each control. */
async function writeSettingValue(
  source: TelemetryControlSource,
  value: boolean | string,
): Promise<SettingsWriteResult> {
  const key = SETTING_KEYS[source];
  const serialized = String(value);
  if (source === 'retentionDays' || source === 'aggregationWindow') {
    return settingsService.set(key, serialized);
  }
  if (source === 'tracingEnabled') {
    return invokeThenSet('telemetry_toggle', { enabled: Boolean(value) }, key, serialized);
  }
  if (source === 'metricsEnabled') {
    return invokeThenSet('telemetry_metrics_toggle', { enabled: Boolean(value) }, key, serialized);
  }
  if (source === 'loggingEnabled') {
    return invokeThenSet('telemetry_logging_toggle', { enabled: Boolean(value) }, key, serialized);
  }
  return invokeThenSet('telemetry_logging_set_level', { level: String(value) }, key, serialized);
}

// ── Component ───────────────────────────────────────────────────────────────────

/** The section's read state — the six keys (and the stats read) resolving. */
type TelemetryReadState = 'loading' | 'ready' | 'error';

export const TelemetrySettings: React.FC = () => {
  const [values, setValues] = useState<TelemetryValues>({ ...TELEMETRY_DEFAULTS });
  const persistedRef = useRef<TelemetryValues>({ ...TELEMETRY_DEFAULTS });
  // Ark's Switch.HiddenInput is an uncontrolled `defaultChecked` input while the
  // root is controlled: a value change that did NOT come from the user's own
  // click on that input (a failed write reverted, a reset, a section reset)
  // leaves the native checkbox out of sync. Bumping this epoch remounts the
  // three Switch roots so each hidden input's defaultChecked matches the
  // controlled value again (R-1.3 / R-1.1).
  const [switchEpoch, setSwitchEpoch] = useState(0);
  const [stats, setStats] = useState<TelemetryStats>({
    spanCount: 0,
    metricPointCount: 0,
    logCount: 0,
    storageBytes: 0,
  });
  const [readState, setReadState] = useState<TelemetryReadState>('loading');
  const [readError, setReadError] = useState<string | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [showPurgeDialog, setShowPurgeDialog] = useState(false);
  const [purging, setPurging] = useState(false);
  const [purgeError, setPurgeError] = useState<string | null>(null);
  const [sectionFailure, setSectionFailure] = useState<{
    source: TelemetryControlSource;
    error: string;
  } | null>(null);
  const purgeButtonRef = useRef<HTMLButtonElement | null>(null);

  const { status, error, source, run } = useSettingsWrite();

  /**
   * Fetch span count + storage statistics. A FAILED read is surfaced through the
   * inline `telemetry-stats-error` state (never silently rendered as zeros).
   */
  const refreshStats = useCallback(async () => {
    try {
      const result = await adapterBridge.invoke<TelemetryStats>('telemetry_get_stats');
      if (result) {
        setStats(result);
        setStatsError(null);
      }
    } catch (statsFailure) {
      setStatsError(writeErrorMessage(statsFailure));
    }
  }, []);

  /**
   * Read the six persisted settings. `onHostReadFailure` fires on a genuine host
   * read failure (or the G-275 read lever) — a failure that MUST surface as the
   * error state, never as the controls holding defaults as if they were stored.
   */
  const loadSettings = useCallback(
    async (isActive: () => boolean): Promise<void> => {
      const failure: { detail: string | null } = { detail: null };
      const onHostReadFailure = (detail: string): void => {
        failure.detail = detail;
      };
      const [tracingVal, metricsVal, loggingVal, levelVal, retentionVal, aggregationVal] =
        await Promise.all([
          settingsService.get<boolean>(
            SETTING_KEYS.tracingEnabled,
            TELEMETRY_DEFAULTS.tracingEnabled,
            (raw) => raw === 'true',
            onHostReadFailure,
          ),
          settingsService.get<boolean>(
            SETTING_KEYS.metricsEnabled,
            TELEMETRY_DEFAULTS.metricsEnabled,
            (raw) => raw === 'true',
            onHostReadFailure,
          ),
          settingsService.get<boolean>(
            SETTING_KEYS.loggingEnabled,
            TELEMETRY_DEFAULTS.loggingEnabled,
            (raw) => raw === 'true',
            onHostReadFailure,
          ),
          settingsService.get<string>(
            SETTING_KEYS.loggingLevel,
            TELEMETRY_DEFAULTS.loggingLevel,
            rawString,
            onHostReadFailure,
          ),
          settingsService.get<string>(
            SETTING_KEYS.retentionDays,
            TELEMETRY_DEFAULTS.retentionDays,
            rawString,
            onHostReadFailure,
          ),
          settingsService.get<string>(
            SETTING_KEYS.aggregationWindow,
            TELEMETRY_DEFAULTS.aggregationWindow,
            rawString,
            onHostReadFailure,
          ),
        ]);
      if (!isActive()) return;
      if (failure.detail !== null) {
        setReadError(failure.detail);
        setReadState('error');
        return;
      }
      const loaded: TelemetryValues = {
        tracingEnabled: tracingVal,
        metricsEnabled: metricsVal,
        loggingEnabled: loggingVal,
        loggingLevel: levelVal,
        retentionDays: retentionVal,
        aggregationWindow: aggregationVal,
      };
      persistedRef.current = loaded;
      setValues(loaded);
      setReadError(null);
      await refreshStats();
      if (!isActive()) return;
      setReadState('ready');
    },
    [refreshStats],
  );

  // On mount: read persisted settings + fetch stats (the skeleton covers both).
  useEffect(() => {
    let active = true;
    setReadState('loading');
    void loadSettings(() => active);
    return () => {
      active = false;
    };
  }, [loadSettings]);

  /** Retry the six-key read after the error state (the read lever may be cleared). */
  const retryRead = useCallback(() => {
    setReadError(null);
    setReadState('loading');
    void loadSettings(() => true);
  }, [loadSettings]);

  /**
   * Commit ONE control: optimistic visible state, write through the shared
   * controller, persist the baseline on success or revert the optimistic value
   * to the previously persisted one on failure (R-1.1, R-1.3, R-3.3).
   */
  const commitControl = useCallback(
    (controlSource: TelemetryControlSource, next: boolean | string, resyncSwitches = false) => {
      const previous = persistedRef.current[controlSource];
      if (next === previous) return;
      setValues((prev) => applyControlValue(prev, controlSource, next));
      void run(
        () => writeSettingValue(controlSource, next),
        controlSource,
      ).then((result) => {
        if (result.ok) {
          persistedRef.current = applyControlValue(persistedRef.current, controlSource, next);
          if (resyncSwitches && isToggleSource(controlSource)) {
            setSwitchEpoch((epoch) => epoch + 1);
          }
        } else {
          setValues((prev) =>
            applyControlValue(prev, controlSource, persistedRef.current[controlSource]),
          );
          if (isToggleSource(controlSource)) {
            setSwitchEpoch((epoch) => epoch + 1);
          }
        }
      });
    },
    [run],
  );

  /**
   * Section reset: write all six defaults in ONE composed pass (one controller
   * run, `source='resetSection'`). Never purges. On failure the non-default
   * values stay visible; the error is attributed to the first failing control.
   */
  const handleSectionReset = useCallback(() => {
    let failedSource: TelemetryControlSource | null = null;
    void run(async () => {
      for (const controlSource of CONTROL_ORDER) {
        const result = await writeSettingValue(controlSource, TELEMETRY_DEFAULTS[controlSource]);
        if (!result.ok) {
          failedSource = controlSource;
          return result;
        }
      }
      return { ok: true };
    }, 'resetSection').then((result) => {
      if (result.ok) {
        setSectionFailure(null);
        const restored: TelemetryValues = { ...TELEMETRY_DEFAULTS };
        persistedRef.current = restored;
        setValues(restored);
        setSwitchEpoch((epoch) => epoch + 1);
      } else {
        setSectionFailure({
          source: failedSource ?? 'tracingEnabled',
          error: result.error,
        });
      }
    });
  }, [run]);

  /** Open the purge confirmation with a clean inline error. */
  const openPurgeDialog = useCallback(() => {
    setPurgeError(null);
    setShowPurgeDialog(true);
  }, []);

  const closePurgeDialog = useCallback(() => {
    setShowPurgeDialog(false);
  }, []);

  /** Purge through the shared controller (`source='purge'`); success refreshes stats and closes. */
  const handlePurgeConfirm = useCallback(() => {
    setPurging(true);
    setPurgeError(null);
    void run(async (): Promise<SettingsWriteResult> => {
      try {
        await adapterBridge.invoke('telemetry_purge');
        return { ok: true };
      } catch (purgeFailure) {
        return { ok: false, error: writeErrorMessage(purgeFailure) };
      }
    }, 'purge').then(async (result) => {
      if (result.ok) {
        await refreshStats();
        setPurging(false);
        setShowPurgeDialog(false);
      } else {
        setPurging(false);
        setPurgeError(settingsWriteErrorText(result.error));
      }
    });
  }, [run, refreshStats]);

  /** Per-control error/feedback props; a failed section reset also surfaces at its failing control. */
  const messagesFor = (control: TelemetryControlSource): { error?: string; feedback?: string } => {
    if (
      status === 'error' &&
      source === 'resetSection' &&
      error !== null &&
      sectionFailure?.source === control
    ) {
      return { error: settingsWriteErrorText(error) };
    }
    return controlMessages(status, source, error, control);
  };

  const liveMessage =
    status === 'error' && error !== null
      ? settingsWriteErrorText(error)
      : status === 'saving'
        ? SETTINGS_SAVING_FEEDBACK
        : status === 'saved'
          ? SETTINGS_SAVED_FEEDBACK
          : null;
  const liveTone: 'status' | 'alert' = status === 'error' ? 'alert' : 'status';

  const savingSource = status === 'saving' ? source : null;
  const tracingDisabled = savingSource === 'tracingEnabled';
  const metricsDisabled = !values.tracingEnabled || savingSource === 'metricsEnabled';
  const loggingDisabled = !values.tracingEnabled || savingSource === 'loggingEnabled';
  const retentionDisabled = !values.tracingEnabled || savingSource === 'retentionDays';
  const levelDisabled =
    !values.tracingEnabled || !values.loggingEnabled || savingSource === 'loggingLevel';
  const aggregationDisabled =
    !values.tracingEnabled || !values.metricsEnabled || savingSource === 'aggregationWindow';

  const sectionMessages = controlMessages(status, source, error, 'resetSection');

  /** The neutral empty state: a SUCCESSFUL stats read with no stored data at all. */
  const statsEmpty =
    stats.spanCount === 0 &&
    stats.metricPointCount === 0 &&
    stats.logCount === 0 &&
    stats.storageBytes === 0;

  return (
    <VStack data-testid="settings-telemetry-section" align="stretch" gap={6} minW={0} w="100%">
      {/* The shell owns the `<h2>Telemetry</h2>`; `title` satisfies the prop
          contract but the `description-only` branch renders the line only. */}
      <SettingsSectionHeader
        variant="description-only"
        title="Telemetry"
        description={SECTION_DESCRIPTION}
        descriptionTestId="settings-telemetry-section-description"
      />

      {readState === 'loading' ? (
        <SettingsLoadingSkeleton
          rows={6}
          label="Loading telemetry settings"
          testId="telemetry-settings-loading"
        />
      ) : readState === 'error' ? (
        // A failed read: the controls are NOT rendered as if they held the stored
        // values (AC3) — the message, a next step and a Retry action are shown.
        <SettingsErrorState
          message="Telemetry settings could not be loaded."
          nextStep="Your settings are unchanged. Retry the read to try again."
          detail={readError ?? undefined}
          testId="settings-telemetry-load-error"
          action={
            <Button
              data-testid="settings-telemetry-load-error-retry"
              type="button"
              variant="outline"
              size="sm"
              minH="32px"
              borderRadius="md"
              onClick={retryRead}
            >
              Retry
            </Button>
          }
        />
      ) : (
        <VStack align="stretch" gap={6} minW={0} w="100%">
          {/* ── What Fredo records ── */}
          <SettingsSectionGroup
            title="What Fredo records"
            description={CAPTURE_GROUP_COPY}
            testId="telemetry-group-capture"
          >
            <SettingsSettingRow
              label="Tracing"
              {...messagesFor('tracingEnabled')}
              errorTestId="telemetry-tracingEnabled-error"
              feedbackTestId="telemetry-tracingEnabled-feedback"
              reset={
                <SettingsResetButton
                  label="Reset Tracing to default"
                  testId="telemetry-tracingEnabled-reset"
                  disabled={
                    values.tracingEnabled === TELEMETRY_DEFAULTS.tracingEnabled || tracingDisabled
                  }
                  onReset={() =>
                    commitControl('tracingEnabled', TELEMETRY_DEFAULTS.tracingEnabled, true)
                  }
                />
              }
            >
              <Switch.Root
                key={`settings-telemetry-tracing-${switchEpoch}`}
                data-testid="settings-telemetry-tracing"
                checked={values.tracingEnabled}
                disabled={tracingDisabled}
                onCheckedChange={(details) => commitControl('tracingEnabled', details.checked)}
                colorPalette="accent"
                size="lg"
                minH="32px"
                minW="32px"
              >
                <Switch.HiddenInput aria-label="Tracing" />
                <Switch.Control minH="24px" minW="24px" />
              </Switch.Root>
            </SettingsSettingRow>

            <SettingsSettingRow
              label="Metrics"
              {...messagesFor('metricsEnabled')}
              errorTestId="telemetry-metricsEnabled-error"
              feedbackTestId="telemetry-metricsEnabled-feedback"
              reset={
                <SettingsResetButton
                  label="Reset Metrics to default"
                  testId="telemetry-metricsEnabled-reset"
                  disabled={
                    values.metricsEnabled === TELEMETRY_DEFAULTS.metricsEnabled || metricsDisabled
                  }
                  onReset={() =>
                    commitControl('metricsEnabled', TELEMETRY_DEFAULTS.metricsEnabled, true)
                  }
                />
              }
            >
              <Switch.Root
                key={`settings-telemetry-metrics-${switchEpoch}`}
                data-testid="settings-telemetry-metrics"
                checked={values.metricsEnabled}
                disabled={metricsDisabled}
                onCheckedChange={(details) => commitControl('metricsEnabled', details.checked)}
                colorPalette="accent"
                size="lg"
                minH="32px"
                minW="32px"
              >
                <Switch.HiddenInput aria-label="Metrics" />
                <Switch.Control minH="24px" minW="24px" />
              </Switch.Root>
            </SettingsSettingRow>

            <SettingsSettingRow
              label="Logging"
              {...messagesFor('loggingEnabled')}
              errorTestId="telemetry-loggingEnabled-error"
              feedbackTestId="telemetry-loggingEnabled-feedback"
              reset={
                <SettingsResetButton
                  label="Reset Logging to default"
                  testId="telemetry-loggingEnabled-reset"
                  disabled={
                    values.loggingEnabled === TELEMETRY_DEFAULTS.loggingEnabled || loggingDisabled
                  }
                  onReset={() =>
                    commitControl('loggingEnabled', TELEMETRY_DEFAULTS.loggingEnabled, true)
                  }
                />
              }
            >
              <Switch.Root
                key={`settings-telemetry-logging-${switchEpoch}`}
                data-testid="settings-telemetry-logging"
                checked={values.loggingEnabled}
                disabled={loggingDisabled}
                onCheckedChange={(details) => commitControl('loggingEnabled', details.checked)}
                colorPalette="accent"
                size="lg"
                minH="32px"
                minW="32px"
              >
                <Switch.HiddenInput aria-label="Logging" />
                <Switch.Control minH="24px" minW="24px" />
              </Switch.Root>
            </SettingsSettingRow>
          </SettingsSectionGroup>

          {/* ── Storage ── */}
          <SettingsSectionGroup
            title="Storage"
            description={STORAGE_GROUP_COPY}
            testId="telemetry-group-storage"
          >
            <SettingsSettingRow
              label="Retention"
              {...messagesFor('retentionDays')}
              errorTestId="telemetry-retentionDays-error"
              feedbackTestId="telemetry-retentionDays-feedback"
              reset={
                <SettingsResetButton
                  label="Reset Retention to default"
                  testId="telemetry-retentionDays-reset"
                  disabled={
                    values.retentionDays === TELEMETRY_DEFAULTS.retentionDays || retentionDisabled
                  }
                  onReset={() =>
                    commitControl('retentionDays', TELEMETRY_DEFAULTS.retentionDays)
                  }
                />
              }
            >
              <chakra.select
                {...selectStyles}
                data-testid="settings-telemetry-retention"
                aria-label="Retention"
                value={values.retentionDays}
                onChange={(e) => commitControl('retentionDays', e.currentTarget.value)}
                disabled={retentionDisabled}
              >
                {RETENTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </chakra.select>
            </SettingsSettingRow>

            {statsError !== null ? (
              // A FAILED stats read renders the inline error, never zero figures.
              <SettingsErrorState
                tone="inline"
                message="Storage statistics could not be read."
                nextStep="Stored data is unchanged; reopen the section to try again."
                detail={statsError}
                testId="telemetry-stats-error"
              />
            ) : (
              <HStack
                data-testid="settings-telemetry-stats"
                gap={4}
                fontSize="xs"
                color="fg.muted"
                fontFamily="mono"
                flexWrap="wrap"
              >
                <Text>{stats.spanCount.toLocaleString()} spans</Text>
                <Text>{stats.metricPointCount.toLocaleString()} metrics</Text>
                <Text>{stats.logCount.toLocaleString()} logs</Text>
                <Text>{formatBytes(stats.storageBytes)}</Text>
              </HStack>
            )}

            {statsError === null && statsEmpty ? (
              <SettingsEmptyState
                title="No telemetry stored yet."
                description="Spans, metrics and logs appear here as agents run."
                testId="settings-telemetry-empty"
              />
            ) : null}
          </SettingsSectionGroup>

          {/* ── Advanced ▸ Log detail (ONE disclosure level) ── */}
          <SettingsAdvancedDisclosure
            label="Advanced"
            description={ADVANCED_DESCRIPTION}
            testId="telemetry-advanced"
            triggerTestId="telemetry-advanced-trigger"
            contentTestId="telemetry-advanced-content"
          >
            <SettingsSectionGroup
              title="Log detail"
              description={LOG_DETAIL_GROUP_COPY}
              testId="telemetry-group-log-detail"
            >
              <SettingsSettingRow
                label="Min Log Level"
                {...messagesFor('loggingLevel')}
                errorTestId="telemetry-loggingLevel-error"
                feedbackTestId="telemetry-loggingLevel-feedback"
                reset={
                  <SettingsResetButton
                    label="Reset Min Log Level to default"
                    testId="telemetry-loggingLevel-reset"
                    disabled={
                      values.loggingLevel === TELEMETRY_DEFAULTS.loggingLevel || levelDisabled
                    }
                    onReset={() =>
                      commitControl('loggingLevel', TELEMETRY_DEFAULTS.loggingLevel)
                    }
                  />
                }
              >
                <chakra.select
                  {...selectStyles}
                  data-testid="settings-telemetry-log-level"
                  aria-label="Min Log Level"
                  value={values.loggingLevel}
                  onChange={(e) => commitControl('loggingLevel', e.currentTarget.value)}
                  disabled={levelDisabled}
                >
                  {LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </chakra.select>
              </SettingsSettingRow>

              <SettingsSettingRow
                label="Aggregation"
                {...messagesFor('aggregationWindow')}
                errorTestId="telemetry-aggregationWindow-error"
                feedbackTestId="telemetry-aggregationWindow-feedback"
                reset={
                  <SettingsResetButton
                    label="Reset Aggregation to default"
                    testId="telemetry-aggregationWindow-reset"
                    disabled={
                      values.aggregationWindow === TELEMETRY_DEFAULTS.aggregationWindow ||
                      aggregationDisabled
                    }
                    onReset={() =>
                      commitControl('aggregationWindow', TELEMETRY_DEFAULTS.aggregationWindow)
                    }
                  />
                }
              >
                <chakra.select
                  {...selectStyles}
                  data-testid="settings-telemetry-aggregation"
                  aria-label="Aggregation"
                  value={values.aggregationWindow}
                  onChange={(e) => commitControl('aggregationWindow', e.currentTarget.value)}
                  disabled={aggregationDisabled}
                >
                  {AGGREGATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </chakra.select>
              </SettingsSettingRow>
            </SettingsSectionGroup>
          </SettingsAdvancedDisclosure>

          {/* ── Delete stored telemetry (destructive zone) ── */}
          <SettingsSectionGroup
            title="Delete stored telemetry"
            description={DANGER_GROUP_COPY}
            testId="telemetry-group-danger"
          >
            <HStack justify="flex-start">
              <Button
                ref={purgeButtonRef}
                type="button"
                data-testid="settings-telemetry-purge"
                variant="solid"
                bg="status.errorTint"
                color="fg.default"
                border="1px solid"
                borderColor="status.errorStrong"
                size="sm"
                borderRadius="md"
                disabled={purging}
                loading={purging}
                loadingText="Purging…"
                onClick={openPurgeDialog}
                _hover={{ bg: 'status.errorTint' }}
              >
                <Icon as={LuTrash2} boxSize="3.5" aria-hidden="true" />
                Purge All Telemetry
              </Button>
            </HStack>
          </SettingsSectionGroup>

          {/* ── Defaults (reversible — never a data delete) ── */}
          <SettingsSectionGroup
            title="Defaults"
            description={DEFAULTS_GROUP_COPY}
            testId="telemetry-group-defaults"
          >
            <SettingsSettingRow
              label="Section defaults"
              {...sectionMessages}
              errorTestId="telemetry-resetSection-error"
              feedbackTestId="telemetry-resetSection-feedback"
            >
              <SettingsResetButton
                variant="text"
                label={SETTINGS_SECTION_RESET_LABEL}
                testId="settings-telemetry-reset-section"
                confirmLabel="Reset telemetry settings"
                confirmMessage="This restores Tracing, Metrics, Logging, Retention, Min Log Level, and Aggregation to their defaults. Stored telemetry data is not deleted."
                onReset={handleSectionReset}
              />
            </SettingsSettingRow>
          </SettingsSectionGroup>
        </VStack>
      )}

      <SettingsStatusRegion
        testId="settings-telemetry-status"
        tone={liveTone}
        message={liveMessage}
      />

      <SettingsDestructiveConfirm
        open={showPurgeDialog}
        title="Purge telemetry data?"
        consequence="This permanently deletes all stored telemetry data — spans, metrics, and logs. This action cannot be undone."
        acknowledgeLabel="I understand this permanently deletes all telemetry data"
        confirmLabel="Purge all telemetry"
        onConfirm={handlePurgeConfirm}
        onCancel={closePurgeDialog}
        triggerRef={purgeButtonRef}
        busy={purging}
        error={purgeError ?? undefined}
        testId="settings-telemetry-purge-confirm"
        ackTestId="settings-telemetry-purge-confirm-ack"
        cancelTestId="settings-telemetry-purge-confirm-cancel"
        confirmTestId="settings-telemetry-purge-confirm-run"
        errorTestId="settings-telemetry-purge-confirm-error"
      />
    </VStack>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button,
  Card,
  chakra,
  HStack,
  Icon,
  Separator,
  Switch,
  Text,
} from '@chakra-ui/react';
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
  SettingsDestructiveConfirm,
  SettingsResetButton,
  SettingsSettingRow,
} from '../../../../applications/settings-app/components/SettingsSectionPrimitives';
import {
  SettingsLoadingSkeleton,
  SettingsStatusRegion,
} from '../../../../applications/settings-app/components/SettingsSectionStates';
import { selectRecipeWith } from '../../../../shared/utils/selectStyles';

/**
 * TelemetrySettings — Agent & data → Telemetry (Spec #3488 ST-4).
 *
 * Reworked around the shipped Settings contract:
 *  - a loading skeleton (`telemetry-settings-loading`) instead of rendering
 *    nothing while the six persisted keys load;
 *  - ONE `useSettingsWrite` controller whose `source` is a
 *    `TelemetrySettingSource`, so every write (toggle, select, reset, purge)
 *    renders `Saving…` / `Saved` / the verbatim error at the failing control
 *    and announces the outcome in one persistently mounted live region
 *    (`settings-telemetry-status`);
 *  - per-control default resets (`telemetry-<source>-reset`) and one section
 *    default reset (`settings-telemetry-reset-section`, confirmed, reversible,
 *    never purges);
 *  - the purge confirmation through the shared `SettingsDestructiveConfirm`
 *    primitive (irreversible → acknowledgement required, initial focus Cancel,
 *    focus returns to the purge trigger).
 *
 * Non-goals preserved: the six keys/defaults/serialization, the backend
 * commands and payloads, the `!enabled` / `!metricsEnabled` /
 * `!loggingEnabled` disabled-child logic, the compact stats line, and the
 * `Card.Root` section body. A section default-reset never calls
 * `telemetry_purge`; the purge action never counts as a default-reset.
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
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [showPurgeDialog, setShowPurgeDialog] = useState(false);
  const [purging, setPurging] = useState(false);
  const [purgeError, setPurgeError] = useState<string | null>(null);
  const [sectionFailure, setSectionFailure] = useState<{
    source: TelemetryControlSource;
    error: string;
  } | null>(null);
  const purgeButtonRef = useRef<HTMLButtonElement | null>(null);

  const { status, error, source, run } = useSettingsWrite();

  /** Fetch span count + storage statistics. */
  const refreshStats = useCallback(async () => {
    try {
      const result = await adapterBridge.invoke<TelemetryStats>('telemetry_get_stats');
      if (result) setStats(result);
    } catch {
      // IPC not available (dev mode or backend not ready)
    }
  }, []);

  // On mount: read persisted settings + fetch stats
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [
          tracingVal,
          metricsVal,
          loggingVal,
          levelVal,
          retentionVal,
          aggregationVal,
        ] = await Promise.all([
          settingsService.get<boolean>(
            SETTING_KEYS.tracingEnabled,
            TELEMETRY_DEFAULTS.tracingEnabled,
            (raw) => raw === 'true',
          ),
          settingsService.get<boolean>(
            SETTING_KEYS.metricsEnabled,
            TELEMETRY_DEFAULTS.metricsEnabled,
            (raw) => raw === 'true',
          ),
          settingsService.get<boolean>(
            SETTING_KEYS.loggingEnabled,
            TELEMETRY_DEFAULTS.loggingEnabled,
            (raw) => raw === 'true',
          ),
          settingsService.get<string>(
            SETTING_KEYS.loggingLevel,
            TELEMETRY_DEFAULTS.loggingLevel,
            rawString,
          ),
          settingsService.get<string>(
            SETTING_KEYS.retentionDays,
            TELEMETRY_DEFAULTS.retentionDays,
            rawString,
          ),
          settingsService.get<string>(
            SETTING_KEYS.aggregationWindow,
            TELEMETRY_DEFAULTS.aggregationWindow,
            rawString,
          ),
        ]);
        if (cancelled) return;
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
      } catch {
        // defaults already set
      }
      if (cancelled) return;
      await refreshStats();
      if (!cancelled) setLoadingInitial(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshStats]);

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

  return (
    <Card.Root
      bg="bg.surface"
      border="1px solid"
      borderColor="border.default"
      borderRadius="lg"
    >
      <Card.Body display="flex" flexDirection="column" gap={4}>
        {loadingInitial ? (
          <SettingsLoadingSkeleton
            rows={6}
            label="Loading telemetry settings"
            testId="telemetry-settings-loading"
          />
        ) : (
          <>
            {/* ── Toggle Rows ── */}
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

            <Separator borderColor="border.default" />

            {/* ── Config Rows ── */}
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

            <Separator borderColor="border.default" />

            {/* ── Purge Button ── */}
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

            {/* ── Stats (inline compact) ── */}
            <HStack gap={4} fontSize="xs" color="fg.muted" fontFamily="mono">
              <Text>{stats.spanCount.toLocaleString()} spans</Text>
              <Text>{stats.metricPointCount.toLocaleString()} metrics</Text>
              <Text>{stats.logCount.toLocaleString()} logs</Text>
              <Text>{formatBytes(stats.storageBytes)}</Text>
            </HStack>

            {/* ── Section default reset ── */}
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
          </>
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
      </Card.Body>
    </Card.Root>
  );
};

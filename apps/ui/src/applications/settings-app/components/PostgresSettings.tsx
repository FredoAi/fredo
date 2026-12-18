/**
 * PostgresSettings — Settings → Database (Spec #3022 ST-8; Spec #3497 ST-3).
 *
 * The ONE user-facing pane for the embedded PostgreSQL cluster: change the
 * write-only password, choose the port (Automatic / Fixed), set log verbosity
 * behind an `Advanced` disclosure, apply them together with a single **Apply**,
 * and recover a drifted credential via the explicitly-warned destructive
 * **Reset database** action.
 *
 * #3497 ST-3 composes this section onto the #3471 shared design language
 * (`SettingsSectionPrimitives` / `SettingsSectionStates`, consumed VERBATIM —
 * never edited): a `description-only` section header (the shell owns the single
 * `<h2>Database</h2>`, so the retired duplicate `<h3>PostgreSQL store</h3>` is
 * gone), the `Connection` / `Logging` / `Reset database` `<h3>` groups, ONE
 * `settings-postgres-advanced` disclosure holding `Log verbosity` with its
 * reset, the shared `SettingsEmptyState` / `SettingsErrorState`, and the ONE
 * `SettingsDestructiveConfirm`.
 *
 * Design contract (retained):
 *  - ONE primary action (`Apply`); the shared Save footer stays hidden because
 *    this pane never registers a `saveFn` with `SettingsSaveContext`. Log
 *    verbosity commits through the SAME single `pg_config_apply` batch.
 *  - Password is write-only: `type="password"`, `autoComplete="new-password"`,
 *    NO reveal toggle, cleared on every Apply completion and on unmount. The
 *    store's config view carries no password field.
 *  - Token-first chrome: semantic tokens + CSS vars + the shared `tint()` helper.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  chakra,
  HStack,
  Icon,
  Input,
  RadioCard,
  Separator,
  Skeleton,
  Spinner,
  Text,
  VStack,
} from '@chakra-ui/react';
import { LuCircle, LuCircleCheck, LuLoader, LuTriangleAlert } from 'react-icons/lu';

import { tint } from '../../../shared/utils/colorTint';
import { selectRecipeWith } from '../../../shared/utils/selectStyles';
import {
  SETTINGS_SECTION_RESET_LABEL,
  SettingsAdvancedDisclosure,
  SettingsControlField,
  SettingsDestructiveConfirm,
  SettingsResetButton,
  SettingsSectionGroup,
  SettingsSectionHeader,
} from './SettingsSectionPrimitives';
import { SettingsEmptyState, SettingsErrorState } from './SettingsSectionStates';
import {
  applyPostgresConfig,
  DEFAULT_PG_CONFIG,
  DEFAULT_PG_LOG_VERBOSITY,
  getPgSupervisorStatus,
  getPostgresConfig,
  PG_LOG_VERBOSITY_LABELS,
  PG_LOG_VERBOSITY_VALUES,
  PG_PORT_MAX,
  PG_PORT_MIN,
  resetPostgresDatabase,
  type PgConfigView,
  type PgLogVerbosity,
  type PgPortMode,
  type PgSupervisorStatusView,
} from '../../postgres/postgresConfigStore';

// ── Copy (exact strings from the plan's UI/UX copy tables) ────────────────────

const PASSWORD_LABEL = 'Database password';
const PASSWORD_HELP = 'Write-only — the current password is never displayed.';
const PORT_LABEL = 'Port';
const PORT_AUTO_HELP = 'The OS assigns a free port at each start.';
const PORT_FIXED_HELP = '1–65535';
const PORT_RANGE_ERROR = 'Enter a port between 1 and 65535.';
const VERBOSITY_LABEL = 'Log verbosity';
const APPLY_LABEL = 'Apply';
const RESET_LABEL = 'Reset database…';
const DRIFT_TEXT =
  'Password mismatch — the stored password does not match the running cluster. Reset the database to recover.';
const UNAVAILABLE_TEXT = 'Database is not ready.';
const APPLY_SUCCESS_TEXT = 'Database restarted and reconnected.';
const RESET_SUCCESS_TEXT = 'Database reset. All previous data was deleted.';
const BUSY_APPLY_TEXT = 'Applying changes… restarting the database.';
const BUSY_RESET_TEXT = 'Re-initializing the database… all data will be deleted.';
const RESET_DIALOG_TITLE = 'Reset the database?';
const RESET_DIALOG_BODY =
  'This re-initializes the embedded PostgreSQL cluster with the currently stored password. All data — sessions, events, telemetry, and application data — will be permanently deleted. This cannot be undone and there is no backup.';
const RESET_ACK_LABEL = 'I understand all data will be deleted.';
const RESET_CONFIRM_LABEL = 'Reset database';
const CANCEL_LABEL = 'Cancel';
const PORT_MODE_RESET_LABEL = 'Reset Port mode to default';
const PORT_RESET_LABEL = 'Reset Port to default';
const VERBOSITY_RESET_LABEL = 'Reset Log verbosity to default';
const SECTION_RESET_CONFIRM_LABEL = 'Reset form to defaults';
const SECTION_RESET_CONFIRM_MESSAGE =
  'This sets Port mode to Automatic and Log verbosity to info in the form. Nothing changes until you choose Apply.';

// Group titles (the design record's §4 composition: Connection / Logging / Reset database).
const CONNECTION_GROUP_TITLE = 'Connection';
const LOGGING_GROUP_TITLE = 'Logging';
const DANGER_GROUP_TITLE = 'Reset database';
const ADVANCED_LABEL = 'Advanced';

// Explicit states (AC3 / REQ-3.7) — the failed-read arm vs the neutral not-ready arm.
const LOAD_ERROR_MESSAGE = 'Could not load the database configuration.';
const LOAD_ERROR_NEXT_STEP = 'Your stored settings are unchanged. Retry to read them again.';
const LOAD_ERROR_RETRY = 'Retry';

/** The step readout shown while a restart is in flight (Doherty). */
const APPLY_STEPS = ['Saving config…', 'Restarting cluster…', 'Reconnecting…'] as const;

/** The select chrome — the ONE shared token recipe (`selectStyles.ts`), never NativeSelect. */
const selectStyles = selectRecipeWith({
  width: 'auto',
  minW: '200px',
  p: 2,
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type SupervisorKind = 'ready' | 'drifted' | 'unavailable';

/** The single supervisor→pane classification (fail-closed engine-not-ready). */
function classifySupervisor(status: PgSupervisorStatusView | null): SupervisorKind {
  if (!status) return 'unavailable';
  if (status.state === 'ready') return 'ready';
  if (status.state === 'failed' && status.failureKind === 'authMismatch') return 'drifted';
  return 'unavailable';
}

interface StripView {
  readonly text: string;
  readonly color: string;
  readonly icon: React.ElementType;
  readonly spin: boolean;
}

/** One port-mode radio card (Automatic / Fixed). */
const PortModeOption: React.FC<{
  value: PgPortMode;
  title: string;
  description: string;
  selected: boolean;
}> = ({ value, title, description, selected }) => (
  <RadioCard.Item value={value}>
    <RadioCard.ItemHiddenInput
      aria-checked={selected}
      data-testid={`settings-postgres-port-mode-${value}`}
    />
    <RadioCard.ItemControl
      borderWidth="1px"
      borderRadius="md"
      borderColor={selected ? 'accent.border' : 'border.default'}
      bg={selected ? tint('var(--accent-primary)', 8) : 'bg.surface'}
      transition="background 0.15s ease, border-color 0.15s ease"
      _motionReduce={{ transition: 'none' }}
      _hover={{ borderColor: 'accent.border' }}
    >
      <RadioCard.ItemContent>
        <RadioCard.ItemText fontWeight="600" color="fg.default">
          {title}
        </RadioCard.ItemText>
        <RadioCard.ItemDescription color="fg.muted">{description}</RadioCard.ItemDescription>
      </RadioCard.ItemContent>
      <RadioCard.ItemIndicator
        colorPalette="accent"
        _checked={{ bg: 'accent.strong', borderColor: 'accent.strong' }}
      />
    </RadioCard.ItemControl>
  </RadioCard.Item>
);

// ── Component ─────────────────────────────────────────────────────────────────

export const PostgresSettings: React.FC = () => {
  // Effective config (no secret) + supervisor state.
  const [config, setConfig] = useState<PgConfigView | null>(null);
  const [supervisor, setSupervisor] = useState<PgSupervisorStatusView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // Draft form state.
  const [password, setPassword] = useState('');
  const [portMode, setPortMode] = useState<PgPortMode>('auto');
  const [portText, setPortText] = useState('');
  const [verbosity, setVerbosity] = useState<PgLogVerbosity>(DEFAULT_PG_LOG_VERBOSITY);

  // Operation state.
  const [applying, setApplying] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [applyResult, setApplyResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [portFieldError, setPortFieldError] = useState<string | null>(null);
  const [applyStep, setApplyStep] = useState(0);

  // Reset dialog state.
  const [resetOpen, setResetOpen] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const resetTriggerRef = useRef<HTMLButtonElement>(null);

  const hydrateDrafts = useCallback((view: PgConfigView) => {
    setPortMode(view.portMode);
    setPortText(view.portMode === 'fixed' && view.port !== null ? String(view.port) : '');
    setVerbosity(view.logVerbosity);
  }, []);

  /**
   * Record one config/supervisor read. A FAILED config read (REQ-3.7) is an
   * explicit error arm: the drafts are NOT hydrated from `DEFAULT_PG_CONFIG` as
   * if it were the stored config (the section renders `settings-postgres-load-error`
   * instead of pretending it holds defaults).
   */
  const applyLoadResult = useCallback(
    (
      configResult: PromiseSettledResult<PgConfigView>,
      statusResult: PromiseSettledResult<PgSupervisorStatusView>,
    ) => {
      if (configResult.status === 'fulfilled') {
        setConfig(configResult.value);
        hydrateDrafts(configResult.value);
        setLoadError(false);
      } else {
        setConfig(null);
        setLoadError(true);
      }
      setSupervisor(statusResult.status === 'fulfilled' ? statusResult.value : { state: 'disabled' });
      setLoading(false);
    },
    [hydrateDrafts],
  );

  // On mount: fetch the effective config + supervisor state (skeleton while loading).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [configResult, statusResult] = await Promise.allSettled([
        getPostgresConfig(),
        getPgSupervisorStatus(),
      ]);
      if (cancelled) return;
      applyLoadResult(configResult, statusResult);
    })();
    return () => {
      cancelled = true;
    };
    // The password lives in component state only, so it is destroyed on unmount.
  }, [applyLoadResult]);

  /** Retry the failed config/supervisor read (the load-error arm's action). */
  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    const [configResult, statusResult] = await Promise.allSettled([
      getPostgresConfig(),
      getPgSupervisorStatus(),
    ]);
    applyLoadResult(configResult, statusResult);
  }, [applyLoadResult]);

  // Cycle the step readout while a restart is in flight (bounded, self-clearing).
  useEffect(() => {
    if (!applying) {
      setApplyStep(0);
      return;
    }
    const id = window.setInterval(
      () => setApplyStep((step) => Math.min(step + 1, APPLY_STEPS.length - 1)),
      2500,
    );
    return () => window.clearInterval(id);
  }, [applying]);

  const supervisorKind = classifySupervisor(supervisor);
  const drifted = supervisorKind === 'drifted';
  const engineUnavailable = loadError || supervisorKind === 'unavailable';
  const busy = applying || resetting;
  const controlsDisabled = busy || engineUnavailable;
  /** The NEUTRAL not-ready arm: a successful read with a not-ready supervisor (REQ-3.7). */
  const showEmpty = !loading && !loadError && supervisorKind === 'unavailable';

  const parsedPort = /^\d+$/.test(portText.trim()) ? Number.parseInt(portText.trim(), 10) : NaN;
  const portValid =
    portMode === 'auto' ||
    (Number.isInteger(parsedPort) && parsedPort >= PG_PORT_MIN && parsedPort <= PG_PORT_MAX);

  // Draft-only default resets (deferred-commit exception: no write, no
  // resetPostgresDatabase — the draft default commits through Apply).
  const resetPortModeDraft = useCallback(() => {
    setPortMode(DEFAULT_PG_CONFIG.portMode);
    setPortText('');
    setPortFieldError(null);
    setApplyResult(null);
  }, []);

  const resetPortDraft = useCallback(() => {
    setPortText('');
    setPortFieldError(null);
    setApplyResult(null);
  }, []);

  const resetVerbosityDraft = useCallback(() => {
    setVerbosity(DEFAULT_PG_LOG_VERBOSITY);
    setApplyResult(null);
  }, []);

  const resetFormDrafts = useCallback(() => {
    resetPortModeDraft();
    setVerbosity(DEFAULT_PG_LOG_VERBOSITY);
  }, [resetPortModeDraft]);

  const draftAtDefaults =
    portMode === DEFAULT_PG_CONFIG.portMode &&
    portText === '' &&
    verbosity === DEFAULT_PG_LOG_VERBOSITY;

  const effectivePortText =
    config && config.portMode === 'fixed' && config.port !== null ? String(config.port) : '';
  const dirty =
    config !== null &&
    (password.length > 0 ||
      portMode !== config.portMode ||
      (portMode === 'fixed' && portText.trim() !== effectivePortText) ||
      verbosity !== config.logVerbosity);
  const canApply = !controlsDisabled && dirty && portValid;

  const portSummary =
    config && config.portMode === 'fixed' && config.port !== null
      ? `Fixed port ${config.port}`
      : 'Automatic';

  const strip = useMemo<StripView>(() => {
    if (applying) return { text: BUSY_APPLY_TEXT, color: 'status.warning', icon: LuLoader, spin: true };
    if (resetting) return { text: BUSY_RESET_TEXT, color: 'status.warning', icon: LuLoader, spin: true };
    if (lastError) {
      return { text: `Last change failed: ${lastError}`, color: 'status.error', icon: LuTriangleAlert, spin: false };
    }
    if (drifted) return { text: DRIFT_TEXT, color: 'status.warning', icon: LuTriangleAlert, spin: false };
    if (engineUnavailable) return { text: UNAVAILABLE_TEXT, color: 'fg.muted', icon: LuCircle, spin: false };
    return {
      text: `Connected — ${portSummary} · ${PG_LOG_VERBOSITY_LABELS[config?.logVerbosity ?? DEFAULT_PG_LOG_VERBOSITY]}`,
      color: 'status.success',
      icon: LuCircleCheck,
      spin: false,
    };
  }, [applying, resetting, lastError, drifted, engineUnavailable, portSummary, config?.logVerbosity]);

  // ── Apply ─────────────────────────────────────────────────────────────────────

  const handleApply = useCallback(async () => {
    if (!config || controlsDisabled || !portValid) return;
    setLastError(null);
    setApplyResult(null);
    setPortFieldError(null);
    setApplying(true);
    try {
      const result = await applyPostgresConfig({
        port: portMode === 'auto' ? null : parsedPort,
        logVerbosity: verbosity,
        newPassword: password.length > 0 ? password : undefined,
      });
      // Re-read the effective config + supervisor state after the restart.
      const [configResult, statusResult] = await Promise.allSettled([
        getPostgresConfig(),
        getPgSupervisorStatus(),
      ]);
      const nextConfig = configResult.status === 'fulfilled' ? configResult.value : null;
      const nextStatus = statusResult.status === 'fulfilled' ? statusResult.value : null;
      // Write-only: the password is cleared on EVERY Apply completion.
      setPassword('');
      if (nextConfig) setConfig(nextConfig);
      if (nextStatus) setSupervisor(nextStatus);

      if (!result.ok) {
        const reason = result.error ?? 'unknown error';
        setLastError(reason);
        setApplyResult({ ok: false, message: `Could not apply changes: ${reason}` });
        // Spec #3497 ST-3: key the field-level port error on the APPLY RESULT's own
        // classified kind — the post-apply supervisor re-read reports `ready`/`null`
        // after the recovery restart, so it can never carry the collision.
        if (result.failureKind === 'portInUse') {
          // Collision: name the port at the field AND in the strip; keep the draft
          // so the user can correct it (the backend retains the prior config).
          setPortFieldError(
            `Port ${parsedPort} is already in use. Choose another port or switch to Automatic.`,
          );
        } else if (nextConfig) {
          hydrateDrafts(nextConfig);
        }
        return;
      }
      setApplyResult({ ok: true, message: APPLY_SUCCESS_TEXT });
      if (nextConfig) hydrateDrafts(nextConfig);
    } catch (cause) {
      const reason = messageOf(cause);
      setPassword('');
      setLastError(reason);
      setApplyResult({ ok: false, message: `Could not apply changes: ${reason}` });
      hydrateDrafts(config);
    } finally {
      setApplying(false);
    }
  }, [
    config,
    controlsDisabled,
    portValid,
    portMode,
    parsedPort,
    verbosity,
    password,
    hydrateDrafts,
  ]);

  // ── Reset ─────────────────────────────────────────────────────────────────────

  const openReset = useCallback(() => {
    setResetError(null);
    setResetOpen(true);
  }, []);

  const closeReset = useCallback(() => {
    if (resetting) return;
    setResetOpen(false);
    setResetError(null);
  }, [resetting]);

  const confirmReset = useCallback(async () => {
    if (resetting) return;
    setResetError(null);
    setResetting(true);
    try {
      const result = await resetPostgresDatabase();
      if (!result.ok) {
        // Failure: stay open, show the error inline (verbatim).
        setResetError(result.error ?? 'unknown error');
        return;
      }
      const [configResult, statusResult] = await Promise.allSettled([
        getPostgresConfig(),
        getPgSupervisorStatus(),
      ]);
      setPassword('');
      if (configResult.status === 'fulfilled') {
        setConfig(configResult.value);
        hydrateDrafts(configResult.value);
      }
      if (statusResult.status === 'fulfilled') setSupervisor(statusResult.value);
      setResetOpen(false);
      setLastError(null);
      setPortFieldError(null);
      setApplyResult({ ok: true, message: RESET_SUCCESS_TEXT });
    } catch (cause) {
      setResetError(messageOf(cause));
    } finally {
      setResetting(false);
    }
  }, [resetting, hydrateDrafts]);

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <>
      <VStack data-testid="settings-postgres-section" align="stretch" gap={6} minW={0} w="100%">
        {/* The shell owns the `<h2>Database</h2>`; `title` is required by the prop
            contract but the `description-only` branch renders the line only. */}
        <SettingsSectionHeader
          variant="description-only"
          title="Database"
          description="Configure the embedded PostgreSQL cluster used for local persistence. Changes restart it."
          descriptionTestId="settings-postgres-section-description"
        />

        {/* ── Status strip (the section's single continuous-feedback channel) ── */}
        <VStack
          data-testid="settings-postgres-status"
          role="status"
          aria-live="polite"
          aria-busy={busy}
          align="stretch"
          gap={1}
        >
          {loading ? (
            <>
              <Skeleton height="4" width="55%" />
              <Skeleton height="4" width="80%" />
            </>
          ) : (
            <>
              <HStack gap={2} color={strip.color} align="flex-start">
                {strip.spin ? (
                  <Spinner size="xs" flexShrink={0} mt="2px" />
                ) : (
                  <Icon as={strip.icon} boxSize="14px" flexShrink={0} mt="2px" />
                )}
                <Text fontSize="sm">{strip.text}</Text>
              </HStack>
              {applying ? (
                <Text fontSize="xs" color="fg.muted">
                  Step: {APPLY_STEPS[applyStep]}
                </Text>
              ) : null}
              <Text fontSize="xs" color="fg.muted">
                Port: {portSummary} · Log verbosity:{' '}
                {PG_LOG_VERBOSITY_LABELS[config?.logVerbosity ?? DEFAULT_PG_LOG_VERBOSITY]}
              </Text>
            </>
          )}
        </VStack>

        {!loading && loadError ? (
          /* ── Failed config READ (AC3 / REQ-3.7): explicit error arm, no defaults ── */
          <SettingsErrorState
            testId="settings-postgres-load-error"
            message={LOAD_ERROR_MESSAGE}
            nextStep={LOAD_ERROR_NEXT_STEP}
            action={
              <Button size="sm" variant="outline" minH="32px" onClick={() => void reload()}>
                {LOAD_ERROR_RETRY}
              </Button>
            }
          />
        ) : (
          <>
            {showEmpty ? (
              /* ── NOT-READY supervisor after a SUCCESSFUL read: NEUTRAL empty arm ── */
              <SettingsEmptyState testId="settings-postgres-empty" title={UNAVAILABLE_TEXT} />
            ) : null}

            {/* ── Connection ── */}
            <SettingsSectionGroup title={CONNECTION_GROUP_TITLE} testId="settings-postgres-group-connection">
              {/* Password (write-only) */}
              <SettingsControlField label={PASSWORD_LABEL} description={PASSWORD_HELP}>
                <Input
                  data-testid="settings-postgres-password"
                  borderRadius="md"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Enter new password"
                  value={password}
                  disabled={controlsDisabled}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setApplyResult(null);
                  }}
                />
              </SettingsControlField>

              {/* Port (mode + optional fixed number, with the two draft resets) */}
              <SettingsControlField
                label={PORT_LABEL}
                description={portMode === 'fixed' ? PORT_FIXED_HELP : PORT_AUTO_HELP}
                error={portFieldError ?? undefined}
                errorTestId="settings-postgres-port-error"
              >
                <VStack align="stretch" gap={2} w="100%">
                  <HStack justify="flex-end" align="center" gap={1}>
                    <SettingsResetButton
                      label={PORT_MODE_RESET_LABEL}
                      testId="settings-postgres-port-mode-reset"
                      disabled={controlsDisabled || (portMode === 'auto' && portText === '')}
                      onReset={resetPortModeDraft}
                    />
                    <SettingsResetButton
                      label={PORT_RESET_LABEL}
                      testId="settings-postgres-port-reset"
                      disabled={controlsDisabled || portMode === 'auto' || portText === ''}
                      onReset={resetPortDraft}
                    />
                  </HStack>
                  <RadioCard.Root
                    value={portMode}
                    onValueChange={(details) => {
                      if (details.value) {
                        setPortMode(details.value as PgPortMode);
                        setPortFieldError(null);
                        setApplyResult(null);
                      }
                    }}
                    orientation="horizontal"
                    gap={2}
                    disabled={controlsDisabled}
                    aria-label={PORT_LABEL}
                    data-testid="settings-postgres-port-mode"
                  >
                    <HStack gap={2}>
                      <PortModeOption
                        value="auto"
                        title="Automatic"
                        description={PORT_AUTO_HELP}
                        selected={portMode === 'auto'}
                      />
                      <PortModeOption
                        value="fixed"
                        title="Fixed"
                        description="Pin a specific port."
                        selected={portMode === 'fixed'}
                      />
                    </HStack>
                  </RadioCard.Root>
                  {portMode === 'fixed' ? (
                    <Input
                      data-testid="settings-postgres-port-input"
                      borderRadius="md"
                      type="number"
                      inputMode="numeric"
                      min={PG_PORT_MIN}
                      max={PG_PORT_MAX}
                      step={1}
                      size="sm"
                      maxW="160px"
                      value={portText}
                      disabled={controlsDisabled}
                      aria-invalid={!portValid}
                      aria-label={PORT_LABEL}
                      onChange={(event) => {
                        setPortText(event.target.value);
                        setPortFieldError(null);
                        setApplyResult(null);
                      }}
                    />
                  ) : null}
                  {portMode === 'fixed' && !portValid ? (
                    <Text fontSize="xs" color="status.error">
                      {PORT_RANGE_ERROR}
                    </Text>
                  ) : null}
                </VStack>
              </SettingsControlField>
            </SettingsSectionGroup>

            {/* ── Advanced › Logging (Log verbosity, applied in the SAME Apply batch) ── */}
            <SettingsAdvancedDisclosure
              label={ADVANCED_LABEL}
              testId="settings-postgres-advanced"
              triggerTestId="settings-postgres-advanced-trigger"
              contentTestId="settings-postgres-advanced-content"
            >
              <SettingsSectionGroup title={LOGGING_GROUP_TITLE} testId="settings-postgres-group-logging">
                <SettingsControlField label={VERBOSITY_LABEL}>
                  <HStack gap={2}>
                    <chakra.select
                      {...selectStyles}
                      data-testid="settings-postgres-log-verbosity"
                      aria-label={VERBOSITY_LABEL}
                      value={verbosity}
                      disabled={controlsDisabled}
                      onChange={(event) => {
                        setVerbosity(event.target.value as PgLogVerbosity);
                        setApplyResult(null);
                      }}
                    >
                      {PG_LOG_VERBOSITY_VALUES.map((value) => (
                        <option key={value} value={value}>
                          {PG_LOG_VERBOSITY_LABELS[value]}
                        </option>
                      ))}
                    </chakra.select>
                    <SettingsResetButton
                      label={VERBOSITY_RESET_LABEL}
                      testId="settings-postgres-verbosity-reset"
                      disabled={controlsDisabled || verbosity === DEFAULT_PG_LOG_VERBOSITY}
                      onReset={resetVerbosityDraft}
                    />
                  </HStack>
                </SettingsControlField>
              </SettingsSectionGroup>
            </SettingsAdvancedDisclosure>

            {/* ── Apply (the ONE deferred-commit batch: password + port + verbosity) ── */}
            <VStack align="stretch" gap={2} w="100%">
              <HStack justify="flex-end" align="center" gap={3} w="100%">
                <Button
                  data-testid="settings-postgres-apply"
                  variant="solid"
                  borderRadius="md"
                  bg="var(--accent-primary)"
                  color="var(--accent-contrast)"
                  _hover={{ opacity: 0.9 }}
                  loading={applying}
                  disabled={!canApply}
                  onClick={() => void handleApply()}
                >
                  {APPLY_LABEL}
                </Button>
              </HStack>
              {applyResult ? (
                <HStack
                  data-testid="settings-postgres-apply-result"
                  gap={2}
                  align="flex-start"
                  color={applyResult.ok ? 'status.success' : 'status.error'}
                >
                  <Icon
                    as={applyResult.ok ? LuCircleCheck : LuTriangleAlert}
                    boxSize="14px"
                    flexShrink={0}
                    mt="2px"
                  />
                  <Text fontSize="sm">{applyResult.message}</Text>
                </HStack>
              ) : null}
            </VStack>

            <Separator borderColor="border.subtle" />

            {/* ── Reset database (destructive zone) ── */}
            <SettingsSectionGroup title={DANGER_GROUP_TITLE} testId="settings-postgres-group-danger">
              <Button
                ref={resetTriggerRef}
                data-testid="settings-postgres-reset"
                variant="solid"
                borderRadius="md"
                bg="status.errorTint"
                color="fg.default"
                borderWidth={drifted ? '2px' : '1px'}
                borderStyle="solid"
                borderColor={drifted ? 'status.warning' : 'status.errorStrong'}
                disabled={busy || engineUnavailable}
                onClick={openReset}
              >
                {RESET_LABEL}
              </Button>
            </SettingsSectionGroup>

            {/* ── Defaults (drafts only — never the database) ── */}
            <HStack justify="flex-start" align="center">
              <SettingsResetButton
                variant="text"
                label={SETTINGS_SECTION_RESET_LABEL}
                testId="settings-postgres-reset-section"
                confirmLabel={SECTION_RESET_CONFIRM_LABEL}
                confirmMessage={SECTION_RESET_CONFIRM_MESSAGE}
                disabled={controlsDisabled || draftAtDefaults}
                onReset={resetFormDrafts}
              />
            </HStack>
          </>
        )}
      </VStack>

      {/* ── Reset database confirmation (shared destructive alertdialog) ── */}
      <SettingsDestructiveConfirm
        open={resetOpen}
        title={RESET_DIALOG_TITLE}
        consequence={RESET_DIALOG_BODY}
        acknowledgeLabel={RESET_ACK_LABEL}
        confirmLabel={RESET_CONFIRM_LABEL}
        cancelLabel={CANCEL_LABEL}
        onConfirm={() => {
          void confirmReset();
        }}
        onCancel={closeReset}
        triggerRef={resetTriggerRef}
        busy={resetting}
        error={resetError ?? undefined}
        testId="settings-postgres-reset-dialog"
        ackTestId="settings-postgres-reset-ack"
        cancelTestId="settings-postgres-reset-cancel"
        confirmTestId="settings-postgres-reset-confirm"
        errorTestId="settings-postgres-reset-error"
      />
    </>
  );
};

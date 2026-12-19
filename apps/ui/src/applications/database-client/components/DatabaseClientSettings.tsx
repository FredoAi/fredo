import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flex, HStack, Input, Switch, Text, VStack } from '@chakra-ui/react';
import {
  DEFAULT_DB_CLIENT_PREFS,
  loadPrefs,
  savePrefs,
} from '../lib/storage';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_SAVING_FEEDBACK,
  settingsWriteErrorText,
  useSettingsWrite,
} from '../../settings/useSettingsWrite';
import {
  SETTINGS_SECTION_RESET_LABEL,
  SettingsControlField,
  SettingsResetButton,
  SettingsSettingRow,
} from '../../settings-app/components/SettingsSectionPrimitives';
import { SettingsStatusRegion } from '../../settings-app/components/SettingsSectionStates';
import type { DbClientPrefs } from '../lib/types';

/**
 * DatabaseClientSettings — the SQL Studio settings panel for `DbClientPrefs`,
 * contributed through `DatabaseClientFeature.settingsContribution`
 * (`database-client.preferences`) (Spec #2950, ST-7; R-1.4 settings surface).
 *
 * Spec #3487 ST-3: immediate apply through ONE shared `useSettingsWrite`
 * controller for the whole `Fredo_dbclient_prefs` document — no Save button.
 * Each control commits on its own trigger (inputs on blur/Enter, the switch on
 * `onCheckedChange`), with the error/feedback line rendered through the shipped
 * #3471 primitives (`SettingsControlField` / `SettingsSettingRow`) and the
 * section-local live region (`db-settings-status` via `SettingsStatusRegion`).
 * `source` attributes the line to the initiating control; a later success from
 * any control clears the shared section error, and a committed value equal to
 * the last persisted one issues no write.
 *
 * Rendered by the Settings shell through the declarative
 * `FredoApplicationClass.settingsContribution` contract (`SettingsContribution`,
 * resolved by `resolveSettingsContributions`) with NO central-list edit (G-220
 * — the section is purely additive). Persistence goes through `storage.ts`
 * (`Fredo_dbclient_prefs`).
 *
 * Defaults: default row limit 100, page size 100, confirm destructive true.
 *
 * Resets (Spec #3526 ST-4, R-1.5): per-control resets commit each control's
 * default (`DEFAULT_DB_CLIENT_PREFS`) through the same `commitPref` / `savePrefs`
 * / `useSettingsWrite` path and are disabled when the displayed value equals its
 * default; the section reset commits all three defaults as ONE `DbClientPrefs`
 * document under internal source `'sectionReset'`, is disabled when the
 * displayed prefs all equal the defaults, and no-ops when the persisted document
 * already equals them. Only `Fredo_dbclient_prefs` is touched — connections,
 * history, saved queries and the layout document are untouched. No reset is a
 * destructive action (no confirm dialog, no acknowledgement).
 *
 * Token-first: semantic tokens only, no hex/rgba literal.
 */

/** Clamp a possibly-NaN/out-of-range integer into `[min, max]`. */
export function clampPref(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  const rounded = Math.trunc(value);
  return Math.min(max, Math.max(min, rounded));
}

/** Source ids (Names Block) — the shared controller attributes the line. */
type SqlStudioPrefSource =
  | 'defaultRowLimit'
  | 'pageSize'
  | 'confirmDestructive'
  | 'sectionReset';

/** Parse an input's raw text; a blank field is non-finite so clampPref falls back. */
function parseNumberInput(raw: string): number {
  if (raw.trim() === '') return Number.NaN;
  return Number(raw);
}

/** Field-wise equality of two prefs documents (the no-op-commit check). */
function samePrefs(a: DbClientPrefs, b: DbClientPrefs): boolean {
  return (
    a.defaultRowLimit === b.defaultRowLimit &&
    a.pageSize === b.pageSize &&
    a.confirmDestructive === b.confirmDestructive
  );
}

export const DatabaseClientSettings: React.FC = () => {
  const [prefs, setPrefs] = useState<DbClientPrefs>({ ...DEFAULT_DB_CLIENT_PREFS });
  const persistedRef = useRef<DbClientPrefs>({ ...DEFAULT_DB_CLIENT_PREFS });
  const { status, error, source, run, clearSaved } = useSettingsWrite();

  useEffect(() => {
    let cancelled = false;
    loadPrefs()
      .then((loadedPrefs) => {
        if (cancelled) return;
        persistedRef.current = loadedPrefs;
        setPrefs(loadedPrefs);
      })
      .catch(() => {
        /* tolerant (R-4.5): defaults already in state */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Commit ONE control's value into the whole-document write: the persisted
   * baseline supplies the other two fields (a failed draft on another control
   * stays in that control, not on disk), the committing control supplies its
   * clamped value. A commit equal to the persisted value issues no write.
   */
  const commitPref = useCallback(
    async (controlSource: SqlStudioPrefSource, candidateDraft: DbClientPrefs) => {
      setPrefs(candidateDraft);
      let next: DbClientPrefs;
      if (controlSource === 'defaultRowLimit') {
        next = { ...persistedRef.current, defaultRowLimit: candidateDraft.defaultRowLimit };
      } else if (controlSource === 'pageSize') {
        next = { ...persistedRef.current, pageSize: candidateDraft.pageSize };
      } else if (controlSource === 'confirmDestructive') {
        next = {
          ...persistedRef.current,
          confirmDestructive: candidateDraft.confirmDestructive,
        };
      } else {
        // Section reset: the whole document is the three defaults, written as
        // ONE `DbClientPrefs` document (ST-4 / R-1.5).
        next = { ...candidateDraft };
      }
      if (samePrefs(next, persistedRef.current)) return;
      const result = await run(() => savePrefs(next), controlSource);
      if (result.ok) {
        persistedRef.current = next;
      }
    },
    [run],
  );

  const commitRowLimit = () => {
    const clamped = clampPref(
      prefs.defaultRowLimit,
      1,
      5000,
      DEFAULT_DB_CLIENT_PREFS.defaultRowLimit,
    );
    void commitPref('defaultRowLimit', { ...prefs, defaultRowLimit: clamped });
  };

  const commitPageSize = () => {
    const clamped = clampPref(prefs.pageSize, 1, 5000, DEFAULT_DB_CLIENT_PREFS.pageSize);
    void commitPref('pageSize', { ...prefs, pageSize: clamped });
  };

  const handleRowLimitChange = (raw: string) => {
    const parsed = parseNumberInput(raw);
    if (Object.is(parsed, prefs.defaultRowLimit)) return;
    setPrefs({ ...prefs, defaultRowLimit: parsed });
    clearSaved();
  };

  const handlePageSizeChange = (raw: string) => {
    const parsed = parseNumberInput(raw);
    if (Object.is(parsed, prefs.pageSize)) return;
    setPrefs({ ...prefs, pageSize: parsed });
    clearSaved();
  };

  const handleConfirmChange = (checked: boolean) => {
    void commitPref('confirmDestructive', { ...prefs, confirmDestructive: checked });
  };

  // ── Resets (Spec #3526 ST-4, R-1.5) ────────────────────────────────────────
  // Per-control resets commit that control's default through the same
  // `commitPref` / `savePrefs` / `useSettingsWrite` path (persisted baseline
  // supplies the other fields); the section reset commits all three defaults as
  // ONE `DbClientPrefs` document under internal source `'sectionReset'`. A
  // reset whose persisted document already equals the default is a no-op write.
  const resetRowLimit = () => {
    if (prefs.defaultRowLimit === DEFAULT_DB_CLIENT_PREFS.defaultRowLimit) return;
    void commitPref('defaultRowLimit', {
      ...prefs,
      defaultRowLimit: DEFAULT_DB_CLIENT_PREFS.defaultRowLimit,
    });
  };

  const resetPageSize = () => {
    if (prefs.pageSize === DEFAULT_DB_CLIENT_PREFS.pageSize) return;
    void commitPref('pageSize', { ...prefs, pageSize: DEFAULT_DB_CLIENT_PREFS.pageSize });
  };

  const resetConfirmDestructive = () => {
    if (prefs.confirmDestructive === DEFAULT_DB_CLIENT_PREFS.confirmDestructive) return;
    void commitPref('confirmDestructive', {
      ...prefs,
      confirmDestructive: DEFAULT_DB_CLIENT_PREFS.confirmDestructive,
    });
  };

  const resetSection = () => {
    if (samePrefs(prefs, DEFAULT_DB_CLIENT_PREFS)) return;
    void commitPref('sectionReset', { ...DEFAULT_DB_CLIENT_PREFS });
  };

  // Disabled predicates evaluate the DISPLAYED values (nothing differs).
  const rowLimitAtDefault =
    prefs.defaultRowLimit === DEFAULT_DB_CLIENT_PREFS.defaultRowLimit;
  const pageSizeAtDefault = prefs.pageSize === DEFAULT_DB_CLIENT_PREFS.pageSize;
  const confirmAtDefault =
    prefs.confirmDestructive === DEFAULT_DB_CLIENT_PREFS.confirmDestructive;
  const sectionAtDefaults = samePrefs(prefs, DEFAULT_DB_CLIENT_PREFS);

  const handleRowLimitKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commitRowLimit();
  };

  const handlePageSizeKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commitPageSize();
  };

  /**
   * Per-control error/feedback props: exactly one of `error`/`feedback` is
   * supplied, attributed to the control that issued the outcome. A control
   * whose source does not match renders neither.
   */
  const controlMessages = (
    controlSource: SqlStudioPrefSource,
  ): { error?: string; feedback?: string } => {
    if (status === 'error' && source === controlSource && error !== null) {
      return { error: settingsWriteErrorText(error) };
    }
    if (source === controlSource && status === 'saving') {
      return { feedback: SETTINGS_SAVING_FEEDBACK };
    }
    if (source === controlSource && status === 'saved') {
      return { feedback: SETTINGS_SAVED_FEEDBACK };
    }
    return {};
  };

  const liveMessage =
    status === 'error' && error !== null
      ? settingsWriteErrorText(error)
      : status === 'saving'
        ? SETTINGS_SAVING_FEEDBACK
        : status === 'saved'
          ? SETTINGS_SAVED_FEEDBACK
          : null;
  const liveTone = status === 'error' ? 'alert' : 'status';
  const confirmError =
    status === 'error' && source === 'confirmDestructive' && error !== null;

  return (
    <Flex
      data-testid="dbclient-settings"
      direction="column"
      gap={4}
      p={5}
      minHeight="100%"
    >
      <Text fontSize="sm" fontWeight="600" color="fg.default">
        SQL Studio preferences
      </Text>

      <VStack align="stretch" gap={3} maxWidth="420px">
        <SettingsControlField
          label="Default row limit"
          description="Rows fetched for the first page of a result set (1–5000)."
          {...controlMessages('defaultRowLimit')}
          errorTestId="db-settings-default-row-limit-error"
          feedbackTestId="db-settings-default-row-limit-feedback"
        >
          <HStack gap={2} align="center">
            <Input
              data-testid="db-settings-default-row-limit"
              aria-label="Default row limit"
              type="number"
              min={1}
              max={5000}
              size="sm"
              borderRadius="md"
              flex="1"
              minW={0}
              value={Number.isNaN(prefs.defaultRowLimit) ? '' : prefs.defaultRowLimit}
              onChange={(event) => handleRowLimitChange(event.target.value)}
              onBlur={commitRowLimit}
              onKeyDown={handleRowLimitKeyDown}
            />
            <SettingsResetButton
              variant="icon"
              label="Reset Default row limit to 100"
              testId="db-settings-default-row-limit-reset"
              disabled={rowLimitAtDefault}
              onReset={resetRowLimit}
            />
          </HStack>
        </SettingsControlField>

        <SettingsControlField
          label="Page size"
          description={'Rows appended per "Load more" (1–5000).'}
          {...controlMessages('pageSize')}
          errorTestId="db-settings-page-size-error"
          feedbackTestId="db-settings-page-size-feedback"
        >
          <HStack gap={2} align="center">
            <Input
              data-testid="db-settings-page-size"
              aria-label="Page size"
              type="number"
              min={1}
              max={5000}
              size="sm"
              borderRadius="md"
              flex="1"
              minW={0}
              value={Number.isNaN(prefs.pageSize) ? '' : prefs.pageSize}
              onChange={(event) => handlePageSizeChange(event.target.value)}
              onBlur={commitPageSize}
              onKeyDown={handlePageSizeKeyDown}
            />
            <SettingsResetButton
              variant="icon"
              label="Reset Page size to 100"
              testId="db-settings-page-size-reset"
              disabled={pageSizeAtDefault}
              onReset={resetPageSize}
            />
          </HStack>
        </SettingsControlField>

        <SettingsSettingRow
          label="Confirm destructive statements"
          description="Ask before running destructive or unknown SQL in read/write mode."
          {...controlMessages('confirmDestructive')}
          errorTestId="db-settings-confirm-destructive-error"
          feedbackTestId="db-settings-confirm-destructive-feedback"
          reset={
            <SettingsResetButton
              variant="icon"
              label="Reset Confirm destructive statements to on"
              testId="db-settings-confirm-destructive-reset"
              disabled={confirmAtDefault}
              onReset={resetConfirmDestructive}
            />
          }
        >
          <Switch.Root
            data-testid="db-settings-confirm-destructive"
            checked={prefs.confirmDestructive}
            // Spec #3526 retry round 2 — the `lg` size variant is the token-stepped
            // mechanism that meets the 24×24 target floor: `--switch-height: sizes.6`
            // = 1.5rem = 24px (the `md` default is `sizes.5` = 1.25rem = 20px).
            size="lg"
            colorPalette="accent"
            alignItems="center"
            minH="32px"
            minW="32px"
            onCheckedChange={(details) => handleConfirmChange(details.checked)}
          >
            <Switch.HiddenInput
              aria-label="Confirm destructive statements"
              aria-invalid={confirmError ? true : undefined}
            />
            <Switch.Control
              data-testid="db-settings-confirm-destructive-control"
              minH="24px"
              minW="24px"
            />
          </Switch.Root>
        </SettingsSettingRow>

        <SettingsSettingRow
          label="Section defaults"
          description="Restore SQL Studio preferences to their defaults; connections, history and saved queries are untouched."
          {...controlMessages('sectionReset')}
          errorTestId="db-settings-section-reset-error"
          feedbackTestId="db-settings-section-reset-feedback"
        >
          <SettingsResetButton
            variant="text"
            label={SETTINGS_SECTION_RESET_LABEL}
            testId="db-settings-section-reset"
            disabled={sectionAtDefaults}
            onReset={resetSection}
          />
        </SettingsSettingRow>
      </VStack>

      <SettingsStatusRegion
        testId="db-settings-status"
        tone={liveTone}
        message={liveMessage}
      />
    </Flex>
  );
};

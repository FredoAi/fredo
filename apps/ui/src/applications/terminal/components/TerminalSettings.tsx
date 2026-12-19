import React, { useEffect, useRef, useState } from 'react';
import { HStack, Input, RadioCard, VStack } from '@chakra-ui/react';
import { settingsService } from '../../settings';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_SAVING_FEEDBACK,
  settingsWriteErrorText,
  useSettingsWrite,
  type SettingsWriteStatus,
} from '../../settings/useSettingsWrite';
import { SettingsControlField, SettingsResetButton, SettingsSettingRow, SETTINGS_SECTION_RESET_LABEL } from '../../settings-app/components/SettingsSectionPrimitives';
import { SettingsStatusRegion } from '../../settings-app/components/SettingsSectionStates';
import {
  ensureTerminalSettingsMigrated,
  DEFAULT_CLI_KEY,
  WORK_DIR_KEY,
} from '../settings';
import { DEFAULT_KIND, normalizeKind, type TerminalSessionKind } from '../sessionModel';
import { CliOption } from './CliOption';

/**
 * Settings → Terminal — contributed through the declarative
 * `TerminalFeature.settingsContribution` descriptor (`terminal.defaults`,
 * resolved by `resolveSettingsContributions` — no shell edit).
 *
 * Two fields, each committed immediately through its own `useSettingsWrite`
 * controller (Spec #3487 ST-2 — immediate apply; no shell-level save action or Save button):
 *  - "Default session type" (`terminal_default_cli`) — commits on selection
 *    change through the kind controller, `source: 'defaultSessionType'`;
 *  - "Working directory" (`terminal_work_dir`) — a local draft commits on blur
 *    or Enter through the directory controller, `source: 'workingDirectory'`;
 *    blank commits verbatim (no trim).
 *
 * Each field renders through the shipped #3471 `SettingsControlField` (label
 * above, description, error/feedback line below) with its own error/feedback
 * testids, and the section-local live region (`terminal-settings-status` via
 * `SettingsStatusRegion`) is mounted from first paint. A failed write keeps
 * the user's edited draft in the control and leaves the persisted value on
 * disk unchanged; the error persists until a subsequent successful write for
 * that control or unmount. A successful write on one control leaves the other
 * control untouched.
 *
 * Resets (Spec #3526 ST-5, R-1.6): per-control resets commit `DEFAULT_KIND`
 * (`'shell'`) to `terminal_default_cli` and `''` to `terminal_work_dir` through
 * the same two controllers (`defaultSessionType` / `workingDirectory`) and are
 * disabled at their defaults; the section reset commits both defaults through a
 * third `useSettingsWrite` controller attributed to `'sectionReset'`, skips any
 * key already at its persisted default, and is disabled when the displayed
 * default session type equals `DEFAULT_KIND` and the working-directory draft is
 * blank. Resets never mutate a live terminal session or any other persisted
 * record, and are never destructive (no confirm dialog, no acknowledgement).
 *
 * The Terminal presentation control (Spec #2947) was SUBSUMED by the platform-
 * wide Settings → Apps section (Spec #2955 ST-3): Terminal is now one row there,
 * so this panel no longer offers a Main/Own choice and no longer owns the
 * confirm-before-ending-sessions dialog. There is exactly ONE presentation
 * control in the product. The terminal session/PTY model is untouched.
 */

type TerminalSettingSource = 'defaultSessionType' | 'workingDirectory' | 'sectionReset';

/**
 * Per-control error/feedback props: exactly ONE of `error` / `feedback` is
 * supplied, attributed to the control that issued the outcome via `source`.
 */
function controlMessages(
  status: SettingsWriteStatus,
  source: string | null,
  error: string | null,
  expected: TerminalSettingSource,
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

export const TerminalSettings: React.FC = () => {
  const [workDir, setWorkDir] = useState('');
  const [defaultKind, setDefaultKind] = useState<TerminalSessionKind>(DEFAULT_KIND);

  // Last persisted values (no-op-commit baseline; updated only on a successful write).
  const persistedKindRef = useRef<TerminalSessionKind>(DEFAULT_KIND);
  const persistedDirRef = useRef('');

  // Two independent controllers: a failure on one control leaves the other
  // control's Saved/error state untouched.
  const {
    status: kindStatus,
    error: kindError,
    source: kindSource,
    run: runKind,
    clearSaved: clearKindSaved,
  } = useSettingsWrite();
  const {
    status: dirStatus,
    error: dirError,
    source: dirSource,
    run: runDir,
    clearSaved: clearDirSaved,
  } = useSettingsWrite();
  // Third controller for the section-level reset (Spec #3526 ST-5, R-1.6),
  // attributed to internal source `'sectionReset'`.
  const {
    status: sectionStatus,
    error: sectionError,
    source: sectionSource,
    run: runSection,
  } = useSettingsWrite();

  // Which control's commit is most recent — used only to pick the section
  // live region's error text when MORE THAN ONE controller is in error (tie:
  // `defaultSessionType` first, then `workingDirectory`, then `sectionReset`).
  const [lastCommitSource, setLastCommitSource] = useState<TerminalSettingSource | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await ensureTerminalSettingsMigrated();
      const [savedDir, savedKind] = await Promise.all([
        settingsService.get<string>(WORK_DIR_KEY, ''),
        settingsService.get<string>(DEFAULT_CLI_KEY, DEFAULT_KIND),
      ]);
      if (cancelled) return;
      persistedDirRef.current = savedDir;
      persistedKindRef.current = normalizeKind(savedKind);
      setWorkDir(savedDir);
      setDefaultKind(normalizeKind(savedKind));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleKindChange = (rawValue: string | null) => {
    const next = normalizeKind(rawValue);
    if (next === defaultKind) return;
    setDefaultKind(next);
    clearKindSaved();
    if (next === persistedKindRef.current) return;
    setLastCommitSource('defaultSessionType');
    void runKind(
      () => settingsService.set(DEFAULT_CLI_KEY, next),
      'defaultSessionType',
    ).then((result) => {
      if (result.ok) persistedKindRef.current = next;
    });
  };

  const handleDirChange = (next: string) => {
    if (next === workDir) return;
    setWorkDir(next);
    clearDirSaved();
  };

  const commitDir = () => {
    const next = workDir;
    if (next === persistedDirRef.current) return;
    setLastCommitSource('workingDirectory');
    void runDir(
      () => settingsService.set(WORK_DIR_KEY, next),
      'workingDirectory',
    ).then((result) => {
      if (result.ok) persistedDirRef.current = next;
    });
  };

  const handleDirKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commitDir();
  };

  // ── Resets (Spec #3526 ST-5, R-1.6) ────────────────────────────────────────
  // Per-control resets reuse the existing controllers/keys; the section reset
  // commits both defaults through the third `useSettingsWrite` controller
  // attributed to `'sectionReset'` and skips any key already at its persisted
  // default (one-key non-default writes only the other key). Never mutates a
  // live terminal session or any other persisted record.
  const resetDefaultKind = () => {
    handleKindChange(DEFAULT_KIND);
  };

  const resetWorkingDirectory = () => {
    if (workDir === '') return;
    setWorkDir('');
    clearDirSaved();
    setLastCommitSource('workingDirectory');
    if (persistedDirRef.current === '') return;
    void runDir(
      () => settingsService.set(WORK_DIR_KEY, ''),
      'workingDirectory',
    ).then((result) => {
      if (result.ok) persistedDirRef.current = '';
    });
  };

  const resetSection = () => {
    const nextKind = DEFAULT_KIND;
    const nextDir = '';
    if (defaultKind === nextKind && workDir === nextDir) return;
    setDefaultKind(nextKind);
    setWorkDir(nextDir);
    setLastCommitSource('sectionReset');
    const needKind = persistedKindRef.current !== nextKind;
    const needDir = persistedDirRef.current !== nextDir;
    if (!needKind && !needDir) return;
    void runSection(async () => {
      if (needKind) {
        const kindResult = await settingsService.set(DEFAULT_CLI_KEY, nextKind);
        if (!kindResult.ok) return kindResult;
        persistedKindRef.current = nextKind;
      }
      if (needDir) {
        const dirResult = await settingsService.set(WORK_DIR_KEY, nextDir);
        if (!dirResult.ok) return dirResult;
        persistedDirRef.current = nextDir;
      }
      return { ok: true as const };
    }, 'sectionReset');
  };

  // Disabled predicates evaluate the DISPLAYED values (nothing differs).
  const kindAtDefault = defaultKind === DEFAULT_KIND;
  const dirAtDefault = workDir === '';
  const sectionAtDefaults = kindAtDefault && dirAtDefault;

  const kindErrorText =
    kindStatus === 'error' && kindError !== null ? settingsWriteErrorText(kindError) : null;
  const dirErrorText =
    dirStatus === 'error' && dirError !== null ? settingsWriteErrorText(dirError) : null;
  const sectionErrorText =
    sectionStatus === 'error' && sectionError !== null
      ? settingsWriteErrorText(sectionError)
      : null;

  // The one combined live region: any error wins (the most recent commit's
  // error text when that controller is in error, else the first in fixed order
  // `defaultSessionType` → `workingDirectory` → `sectionReset`), then saving,
  // then saved.
  const activeErrors: Array<{ source: TerminalSettingSource; text: string }> = [];
  if (kindErrorText !== null) activeErrors.push({ source: 'defaultSessionType', text: kindErrorText });
  if (dirErrorText !== null) activeErrors.push({ source: 'workingDirectory', text: dirErrorText });
  if (sectionErrorText !== null) activeErrors.push({ source: 'sectionReset', text: sectionErrorText });

  let liveTone: 'status' | 'alert' = 'status';
  let liveMessage: string | null = null;
  if (activeErrors.length > 0) {
    liveTone = 'alert';
    const recent = activeErrors.find((entry) => entry.source === lastCommitSource);
    liveMessage = recent ? recent.text : activeErrors[0].text;
  } else if (kindStatus === 'saving' || dirStatus === 'saving' || sectionStatus === 'saving') {
    liveMessage = SETTINGS_SAVING_FEEDBACK;
  } else if (kindStatus === 'saved' || dirStatus === 'saved' || sectionStatus === 'saved') {
    liveMessage = SETTINGS_SAVED_FEEDBACK;
  }

  return (
    <VStack align="stretch" gap={3} p={4}>
      <SettingsControlField
        label="Default session type"
        description="New sessions start as this type."
        {...controlMessages(kindStatus, kindSource, kindError, 'defaultSessionType')}
        errorTestId="terminal-default-type-error"
        feedbackTestId="terminal-default-type-feedback"
      >
        <HStack gap={2} align="center" mt={1}>
          <RadioCard.Root
            value={defaultKind}
            invalid={kindErrorText !== null}
            onValueChange={(details) => handleKindChange(details.value)}
            orientation="horizontal"
            gap={3}
          >
            <HStack align="stretch" gap={3} wrap="wrap">
              <CliOption value="shell" selected={defaultKind === 'shell'} controlBorderRadius="md" />
              <CliOption value="opencode" selected={defaultKind === 'opencode'} controlBorderRadius="md" />
              <CliOption value="copilot" selected={defaultKind === 'copilot'} controlBorderRadius="md" />
            </HStack>
          </RadioCard.Root>
          <SettingsResetButton
            variant="icon"
            label="Reset Default session type to shell"
            testId="terminal-default-type-reset"
            disabled={kindAtDefault}
            onReset={resetDefaultKind}
          />
        </HStack>
      </SettingsControlField>

      <SettingsControlField
        label="Working directory"
        description="Used to prefill new sessions. Blank = home folder."
        {...controlMessages(dirStatus, dirSource, dirError, 'workingDirectory')}
        errorTestId="terminal-working-directory-error"
        feedbackTestId="terminal-working-directory-feedback"
      >
        <HStack gap={2} align="center">
          <Input
            data-testid="terminal-working-directory-input"
            aria-label="Working directory"
            size="sm"
            borderRadius="md"
            flex="1"
            minW={0}
            placeholder="C:\Users\you\my-repo"
            value={workDir}
            onChange={(e) => handleDirChange(e.target.value)}
            onBlur={commitDir}
            onKeyDown={handleDirKeyDown}
          />
          <SettingsResetButton
            variant="icon"
            label="Reset Working directory to blank"
            testId="terminal-working-directory-reset"
            disabled={dirAtDefault}
            onReset={resetWorkingDirectory}
          />
        </HStack>
      </SettingsControlField>

      <SettingsSettingRow
        label="Section defaults"
        description="Restore Terminal's default session type and working directory; live terminal sessions are untouched."
        {...controlMessages(sectionStatus, sectionSource, sectionError, 'sectionReset')}
        errorTestId="terminal-section-reset-error"
        feedbackTestId="terminal-section-reset-feedback"
      >
        <SettingsResetButton
          variant="text"
          label={SETTINGS_SECTION_RESET_LABEL}
          testId="terminal-section-reset"
          disabled={sectionAtDefaults}
          onReset={resetSection}
        />
      </SettingsSettingRow>

      <SettingsStatusRegion
        testId="terminal-settings-status"
        tone={liveTone}
        message={liveMessage}
      />
    </VStack>
  );
};

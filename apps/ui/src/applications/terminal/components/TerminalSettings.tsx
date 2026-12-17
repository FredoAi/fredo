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
import { SettingsControlField } from '../../settings-app/components/SettingsSectionPrimitives';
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
 * The Terminal presentation control (Spec #2947) was SUBSUMED by the platform-
 * wide Settings → Apps section (Spec #2955 ST-3): Terminal is now one row there,
 * so this panel no longer offers a Main/Own choice and no longer owns the
 * confirm-before-ending-sessions dialog. There is exactly ONE presentation
 * control in the product. The terminal session/PTY model is untouched.
 */

type TerminalSettingSource = 'defaultSessionType' | 'workingDirectory';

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

  // Which control's commit is most recent — used only to pick the section
  // live region's error text when BOTH controls are in error (tie:
  // `defaultSessionType` first).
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

  const kindErrorText =
    kindStatus === 'error' && kindError !== null ? settingsWriteErrorText(kindError) : null;
  const dirErrorText =
    dirStatus === 'error' && dirError !== null ? settingsWriteErrorText(dirError) : null;

  let liveTone: 'status' | 'alert' = 'status';
  let liveMessage: string | null = null;
  if (kindErrorText !== null || dirErrorText !== null) {
    liveTone = 'alert';
    if (kindErrorText !== null && dirErrorText !== null) {
      // Both controls in error: announce the most recent commit's controller;
      // when that cannot be distinguished, `defaultSessionType` comes first.
      liveMessage = lastCommitSource === 'workingDirectory' ? dirErrorText : kindErrorText;
    } else {
      liveMessage = kindErrorText ?? dirErrorText;
    }
  } else if (kindStatus === 'saving' || dirStatus === 'saving') {
    liveMessage = SETTINGS_SAVING_FEEDBACK;
  } else if (kindStatus === 'saved' || dirStatus === 'saved') {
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
        <RadioCard.Root
          value={defaultKind}
          invalid={kindErrorText !== null}
          onValueChange={(details) => handleKindChange(details.value)}
          orientation="horizontal"
          gap={3}
          mt={1}
        >
          <HStack align="stretch" gap={3} wrap="wrap">
            <CliOption value="shell" selected={defaultKind === 'shell'} controlBorderRadius="md" />
            <CliOption value="opencode" selected={defaultKind === 'opencode'} controlBorderRadius="md" />
            <CliOption value="copilot" selected={defaultKind === 'copilot'} controlBorderRadius="md" />
          </HStack>
        </RadioCard.Root>
      </SettingsControlField>

      <SettingsControlField
        label="Working directory"
        description="Used to prefill new sessions. Blank = home folder."
        {...controlMessages(dirStatus, dirSource, dirError, 'workingDirectory')}
        errorTestId="terminal-working-directory-error"
        feedbackTestId="terminal-working-directory-feedback"
      >
        <Input
          data-testid="terminal-working-directory-input"
          aria-label="Working directory"
          size="sm"
          borderRadius="md"
          placeholder="C:\Users\you\my-repo"
          value={workDir}
          onChange={(e) => handleDirChange(e.target.value)}
          onBlur={commitDir}
          onKeyDown={handleDirKeyDown}
        />
      </SettingsControlField>

      <SettingsStatusRegion
        testId="terminal-settings-status"
        tone={liveTone}
        message={liveMessage}
      />
    </VStack>
  );
};

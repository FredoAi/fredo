import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { HStack, Icon, RadioCard, VStack, chakra } from '@chakra-ui/react';
import { LuAppWindow, LuExternalLink, LuInfo } from 'react-icons/lu';
import type { IconType } from 'react-icons';
import { dedupeByApplicationId, getApplications } from '../../applicationRegistry';
import {
  DEFAULT_APP_PRESENTATION,
  getAppPresentation,
  hydrateAppPresentation,
  isAppPresentationHydrated,
  normalizeAppPresentation,
  setAppPresentation,
  subscribeAppPresentation,
  useAppPresentationMap,
  type AppPresentation,
} from '../../../shared/window-system/appPresentationStore';
import { closeAppOwnWindow } from '../../../shared/window-system/appWindows';
import { useWindowActions } from '../../../shared/window-system/useWindowActions';
import { adapterBridge } from '../../../shared/utils/adapterBridge';
import { getWindowSnapshot } from '../../../shared/window-system/windowStore';
import { tint } from '../../../shared/utils/colorTint';
import {
  SETTINGS_SECTION_RESET_LABEL,
  SettingsDestructiveConfirm,
  SettingsResetButton,
  SettingsSectionGroup,
  SettingsSectionHeader,
  SettingsSettingRow,
} from './SettingsSectionPrimitives';
import { SettingsEmptyState, SettingsLoadingSkeleton } from './SettingsSectionStates';

/**
 * Settings → Apps (Spec #2955 ST-3; rebuilt onto the shared #3471 Settings
 * section language by Spec #3498 ST-1) — the ONE place a user chooses, per app,
 * whether it opens inside the main Fredo window ("Main window" /
 * `same-window`) or in its own separate OS window ("Own window" /
 * `new-window`). This subsumes #2947's Terminal-only presentation control:
 * Terminal is now just one row here, so there are never two competing controls.
 *
 * Structure (Spec #3498 ST-1): `SettingsSectionHeader variant="heading"` renders
 * the content-mode `<h2>` + description; one `SettingsSectionGroup`
 * (`apps-group-presentation`) holds one `SettingsSettingRow`
 * (`app-presentation-row-<id>`) per showable app plus, after the app rows, the
 * `Section defaults` row (Spec #3526 ST-2, `app-presentation-section-reset`);
 * loading and empty states use
 * the shared `SettingsLoadingSkeleton` / `SettingsEmptyState`; the per-row reset
 * uses `SettingsResetButton`; the Terminal live-host confirm uses
 * `SettingsDestructiveConfirm`. Success/failure feedback renders in the row's
 * shared `feedback` (`role="status"`) / `error` (`role="alert"`) slots — the
 * retired pane-level `app-presentation-status` region is gone.
 *
 * Section reset (Spec #3526 ST-2): resets every showable non-multi-window app
 * whose persisted mode differs from `DEFAULT_APP_PRESENTATION` through the same
 * selection path (`setAppPresentation` / `saveControlSetting`), routing Terminal
 * through the existing live-host confirm when a live host exists (no
 * acknowledgement — sessions stay resumable). It is the one path that may show
 * outcomes on several rows; a normal per-row selection still clears prior status
 * and shows only the last selected app's outcome. Multi-window apps are
 * unaffected.
 *
 * Write-through, no Save footer: selecting a mode moves the module-scoped
 * presentation store synchronously (`setAppPresentation`, optimistic) and then
 * tears down the superseded host — the in-window entry via `closeWindow(id)`
 * and the native window via `closeAppOwnWindow(id)` (both idempotent).
 *
 * Terminal is special only in that a live host (in-window workspace or a live
 * backend session) must be confirmed before its sessions end: the shipped
 * `hasLiveTerminalHost()` probe moved here from `TerminalSettings.tsx`. Cancel
 * mutates nothing; Confirm applies the mode + teardown. The confirm's focus
 * return targets the pending mode's `RadioCard.ItemHiddenInput`
 * (`app-presentation-mode-terminal-<pending.mode>`), whose `:focus-visible`
 * paints the recipe-layer ring. Every other app has no confirm (its teardown is
 * cheap).
 *
 * Re-render hygiene (#523): the registry slice is a `useMemo(..., [])` (the
 * registry is immutable after startup) and the store is read through
 * `useSyncExternalStore` — never `useEffect` + `setState`, never an array
 * `.length` dependency.
 */

export const APPS_SECTION_TITLE = 'Apps';
export const APPS_SECTION_DESCRIPTION = 'Choose where each app opens. Changes apply immediately.';
export const APPS_GROUP_TITLE = 'Window presentation';
export const APPS_GROUP_DESCRIPTION =
  "Choose the main Fredo window or the app's own window where the app supports it.";
export const APPS_GROUP_TEST_ID = 'apps-group-presentation';
export const APPS_EMPTY_HEADLINE = 'No apps can be configured yet.';
export const APPS_EMPTY_NEXT_ACTION =
  'Apps appear here once Fredo has loaded them. Reopen Settings if this stays empty.';
export const APPS_LOADING_LABEL = 'Loading app window settings';
export const APP_PRESENTATION_SAVE_ERROR = "Couldn't save that choice. Try again.";
export const MULTI_WINDOW_NOTE =
  "This app opens multiple independent views, so it can't share one window. It always opens in the main Fredo window.";
export const APP_PRESENTATION_CHANGE_TITLE = 'Change where Terminal opens?';
export const APP_PRESENTATION_CHANGE_CONSEQUENCE =
  'Changing this ends your live terminal sessions. They stay resumable — you can reopen them from the previous-sessions list.';
export const APP_PRESENTATION_CHANGE_CONFIRM_LABEL = 'Change and end sessions';
export const APP_PRESENTATION_CHANGE_CANCEL_LABEL = 'Cancel';

/** The success sentence for the row of the last resolved commit. */
export function appPresentationSuccessSentence(name: string, mode: AppPresentation): string {
  return mode === 'new-window'
    ? `${name} now opens in its own window.`
    : `${name} now opens in the main window.`;
}

/** The accessible name of one row's reset-to-default control. */
export function appPresentationResetLabel(name: string): string {
  return `Reset ${name} to default`;
}

/** The Terminal feature id — the one row that owns a live-session confirm. */
const TERMINAL_APP_ID = 'terminal';

/**
 * The minimal backend session shape the live-host probe reads. Kept local so the
 * settings shell never imports another feature's model.
 */
interface TerminalSessionStatusRow {
  status: string;
}

/**
 * True when a live Terminal host exists: the in-window kernel workspace
 * (`terminal`) is open, or the backend holds at least one live session
 * (`starting`/`running`) — which covers the native `terminal` window host too.
 * The backend session list is the only host-agnostic probe available to the
 * main webview. Moved verbatim from `TerminalSettings.tsx` (#2947 → #2955 ST-3).
 */
async function hasLiveTerminalHost(): Promise<boolean> {
  if (getWindowSnapshot().some((w) => w.id === TERMINAL_APP_ID)) return true;
  try {
    const sessions =
      await adapterBridge.invoke<TerminalSessionStatusRow[]>('list_terminal_sessions');
    return (sessions ?? []).some((s) => s.status === 'starting' || s.status === 'running');
  } catch {
    return false;
  }
}

/**
 * One presentation choice — icon + title + indicator (never colour alone). A
 * disabled option (the factory app's "Own window") reads as intentionally
 * unavailable, not broken: dashed border, muted, `not-allowed` cursor.
 *
 * Spec #3498 ST-1: the old bespoke `_focusWithin` raw-accent outline is removed
 * — the theme's `radioCard` slot recipe paints the focus ring on the card when
 * its hidden input is `:focus-visible` (`accent.focusRing`).
 */
const ModeOption: React.FC<{
  appId: string;
  value: AppPresentation;
  title: string;
  icon: IconType;
  selected: boolean;
  disabled?: boolean;
}> = ({ appId, value, title, icon, selected, disabled = false }) => (
  <RadioCard.Item value={value} disabled={disabled}>
    <RadioCard.ItemHiddenInput
      aria-checked={selected}
      data-testid={`app-presentation-mode-${appId}-${value}`}
    />
    <RadioCard.ItemControl
      borderWidth="1px"
      borderRadius="md"
      minH="32px"
      borderStyle={disabled ? 'dashed' : 'solid'}
      borderColor={selected ? 'accent.border' : 'border.default'}
      bg={selected ? tint('var(--accent-primary)', 8) : 'bg.surface'}
      cursor={disabled ? 'not-allowed' : 'pointer'}
      transition="background 0.15s ease, border-color 0.15s ease"
      _motionReduce={{ transition: 'none' }}
      _hover={disabled ? undefined : { borderColor: 'accent.border' }}
    >
      <HStack gap={2}>
        <Icon as={icon} boxSize="16px" color="fg.muted" aria-hidden="true" />
        <RadioCard.ItemText fontWeight="600" color={disabled ? 'fg.subtle' : 'fg.default'}>
          {title}
        </RadioCard.ItemText>
      </HStack>
      <RadioCard.ItemIndicator
        colorPalette="accent"
        _checked={{ bg: 'accent.strong', borderColor: 'accent.strong' }}
      />
    </RadioCard.ItemControl>
  </RadioCard.Item>
);

interface AppRowProps {
  appId: string;
  name: string;
  description: string;
  icon: IconType;
  mode: AppPresentation;
  persisted: AppPresentation;
  disabled: boolean;
  feedback?: string;
  error?: string;
  onSelect: (appId: string, mode: AppPresentation) => void;
}

/**
 * One app's shared `SettingsSettingRow`: identity (icon + name span) and its
 * declared description left, the retained two-up Main/Own radio control and the
 * per-row reset-to-default right. Feedback/error land in the row's shared slots.
 *
 * R-1c (Spec #3244): the row ALSO renders the app's declared `description` — the
 * built-in tier's own declaration (required on `FredoApplicationClass`), so the
 * Apps pane is a listing surface where an app's description is read.
 */
const AppRow = React.memo(function AppRow({
  appId,
  name,
  description,
  icon,
  mode,
  persisted,
  disabled,
  feedback,
  error,
  onSelect,
}: AppRowProps) {
  // R-2.4: reset is discoverable when the persisted mode differs from the
  // default and the app is not multi-window; disabled otherwise.
  const resetDisabled = disabled || persisted === DEFAULT_APP_PRESENTATION;

  return (
    <SettingsSettingRow
      testId={`app-presentation-row-${appId}`}
      label={
        <HStack gap={3} minW={0} align="flex-start">
          <Icon
            as={icon}
            boxSize="18px"
            color="fg.muted"
            aria-hidden="true"
            flexShrink={0}
            mt="2px"
          />
          <chakra.span id={`app-presentation-row-${appId}-label`}>{name}</chakra.span>
        </HStack>
      }
      description={
        <>
          <chakra.span data-testid={`app-presentation-description-${appId}`}>
            {description}
          </chakra.span>
          {disabled ? (
            <chakra.span
              display="block"
              data-testid={`app-presentation-multi-window-note-${appId}`}
              mt={2}
              bg={tint('var(--status-info)', 10)}
              borderWidth="1px"
              borderStyle="solid"
              borderColor={tint('var(--status-info)', 30)}
              borderRadius="md"
              px={3}
              py={2}
            >
              <chakra.span display="flex" alignItems="flex-start" gap={2}>
                <Icon
                  as={LuInfo}
                  color="status.info"
                  boxSize="14px"
                  aria-hidden="true"
                  flexShrink={0}
                  mt="2px"
                />
                <chakra.span>{MULTI_WINDOW_NOTE}</chakra.span>
              </chakra.span>
            </chakra.span>
          ) : null}
        </>
      }
      feedback={feedback}
      error={error}
      feedbackTestId={`app-presentation-feedback-${appId}`}
      errorTestId={`app-presentation-error-${appId}`}
      reset={
        <SettingsResetButton
          variant="icon"
          testId={`app-presentation-reset-${appId}`}
          label={appPresentationResetLabel(name)}
          disabled={resetDisabled}
          onReset={() => onSelect(appId, DEFAULT_APP_PRESENTATION)}
        />
      }
    >
      <RadioCard.Root
        value={mode}
        onValueChange={(details) => onSelect(appId, normalizeAppPresentation(details.value))}
        orientation="horizontal"
        gap={2}
        aria-labelledby={`app-presentation-row-${appId}-label`}
        data-testid={`app-presentation-mode-${appId}`}
      >
        <HStack gap={2}>
          <ModeOption
            appId={appId}
            value="same-window"
            title="Main window"
            icon={LuAppWindow}
            selected={mode === 'same-window'}
          />
          <ModeOption
            appId={appId}
            value="new-window"
            title="Own window"
            icon={LuExternalLink}
            selected={mode === 'new-window'}
            disabled={disabled}
          />
        </HStack>
      </RadioCard.Root>
    </SettingsSettingRow>
  );
});

export const AppPresentationSettings: React.FC = () => {
  // Computed once — the registry is immutable after startup (same rationale as
  // SettingsSurface's feature-tab memo).
  const apps = useMemo(() => dedupeByApplicationId(getApplications()).filter((f) => f.showable), []);
  // Stable `useSyncExternalStore` snapshot; re-renders only on a real mutation.
  const map = useAppPresentationMap();
  const hydrated = useSyncExternalStore(
    subscribeAppPresentation,
    isAppPresentationHydrated,
    isAppPresentationHydrated,
  );
  const { closeWindow } = useWindowActions();

  // Row feedback/error keyed by app id (R-2.6): each row's shared `feedback`
  // (`role="status"`) or `error` (`role="alert"`) slot. A normal selection
  // clears all prior entries and shows only the last selected app's outcome;
  // the section-level reset (ST-2) is the one path that may show outcomes on
  // several affected rows. An epoch guard drops stale settlements superseded by
  // a newer selection/reset.
  const [rowStatus, setRowStatus] = useState<
    Record<string, { kind: 'ok' | 'error'; message: string }>
  >({});
  const statusEpochRef = useRef(0);
  const clearRowStatus = useCallback(() => {
    statusEpochRef.current += 1;
    setRowStatus((current) => (Object.keys(current).length === 0 ? current : {}));
  }, []);
  // Non-null = the Terminal confirm dialog is open for that pending mode.
  const [pending, setPending] = useState<{ appId: string; mode: AppPresentation } | null>(null);
  // Focus-return target of the Terminal confirm: the pending mode's hidden radio
  // input (`app-presentation-mode-terminal-<pending.mode>`).
  const pendingTriggerRef = useRef<HTMLElement | null>(null);

  // Hydrate once on mount — no state write, so no effect loop.
  useEffect(() => {
    void hydrateAppPresentation();
  }, []);

  const commit = useCallback(
    (appId: string, mode: AppPresentation) => {
      const epoch = statusEpochRef.current;
      // Optimistic + store-first: the radio repaints synchronously, then the
      // superseded in-window host is dropped in the same tick (before React can
      // remount it), then the native host is closed (best-effort — a failed
      // teardown must not report the setting as unsaved).
      const persisted = setAppPresentation(appId, mode);
      closeWindow(appId);
      void closeAppOwnWindow(appId).catch(() => {
        // Best-effort: the mode is already applied.
      });
      persisted
        .then(() => {
          if (statusEpochRef.current !== epoch) return;
          const name = apps.find((f) => f.id === appId)?.name ?? appId;
          setRowStatus((current) => ({
            ...current,
            [appId]: { kind: 'ok', message: appPresentationSuccessSentence(name, mode) },
          }));
        })
        .catch(() => {
          if (statusEpochRef.current !== epoch) return;
          setRowStatus((current) => ({
            ...current,
            [appId]: { kind: 'error', message: APP_PRESENTATION_SAVE_ERROR },
          }));
        });
    },
    [apps, closeWindow],
  );

  const handleSelect = useCallback(
    (appId: string, mode: AppPresentation) => {
      clearRowStatus();
      if (mode === getAppPresentation(appId)) {
        // Selecting the persisted mode is a no-op — and clears any stale
        // confirm for this app (defensive; the modal normally blocks this).
        setPending((current) => (current && current.appId === appId ? null : current));
        return;
      }
      if (appId === TERMINAL_APP_ID) {
        const epoch = statusEpochRef.current;
        void hasLiveTerminalHost().then((live) => {
          if (statusEpochRef.current !== epoch) return;
          if (live) {
            // R-2.3 — confirm before ending live sessions; nothing mutated yet.
            pendingTriggerRef.current = document.querySelector<HTMLElement>(
              `[data-testid="app-presentation-mode-${appId}-${mode}"]`,
            );
            setPending({ appId, mode });
            return;
          }
          commit(appId, mode);
        });
        return;
      }
      commit(appId, mode);
    },
    [commit, clearRowStatus],
  );

  // Every showable non-multi-window app whose persisted mode differs from the
  // default — the section reset's affected set (multi-window apps always
  // resolve to the default and are never reset).
  const differingApps = useMemo(
    () =>
      apps.filter(
        (f) =>
          f.isMultiWindow !== true &&
          (map[f.id] ?? DEFAULT_APP_PRESENTATION) !== DEFAULT_APP_PRESENTATION,
      ),
    [apps, map],
  );

  const handleSectionReset = useCallback(() => {
    clearRowStatus();
    const epoch = statusEpochRef.current;
    const terminalAffected = differingApps.some((f) => f.id === TERMINAL_APP_ID);
    // Non-Terminal rows reset immediately through the same selection path.
    for (const feature of differingApps) {
      if (feature.id === TERMINAL_APP_ID) continue;
      commit(feature.id, DEFAULT_APP_PRESENTATION);
    }
    if (!terminalAffected) return;
    // Terminal routes through the existing live-host confirm when a live host
    // exists (no acknowledgement — sessions stay resumable); with no live host
    // the default commits immediately with no dialog.
    void hasLiveTerminalHost().then((live) => {
      if (statusEpochRef.current !== epoch) return;
      if (live) {
        pendingTriggerRef.current = document.querySelector<HTMLElement>(
          `[data-testid="app-presentation-mode-${TERMINAL_APP_ID}-${DEFAULT_APP_PRESENTATION}"]`,
        );
        setPending({ appId: TERMINAL_APP_ID, mode: DEFAULT_APP_PRESENTATION });
        return;
      }
      commit(TERMINAL_APP_ID, DEFAULT_APP_PRESENTATION);
    });
  }, [differingApps, clearRowStatus, commit]);

  const handleCancel = useCallback(() => setPending(null), []);
  const handleConfirm = useCallback(() => {
    const current = pending;
    setPending(null);
    if (current) commit(current.appId, current.mode);
  }, [pending, commit]);

  return (
    <VStack data-testid="app-presentation-settings" align="stretch" gap={6} minW={0} w="100%">
      <SettingsSectionHeader
        variant="heading"
        title={APPS_SECTION_TITLE}
        description={APPS_SECTION_DESCRIPTION}
      />

      {!hydrated ? (
        <SettingsLoadingSkeleton
          rows={3}
          label={APPS_LOADING_LABEL}
          testId="app-presentation-loading"
        />
      ) : apps.length === 0 ? (
        <SettingsEmptyState
          testId="app-presentation-empty"
          title={APPS_EMPTY_HEADLINE}
          description={APPS_EMPTY_NEXT_ACTION}
        />
      ) : (
        <SettingsSectionGroup
          title={APPS_GROUP_TITLE}
          description={APPS_GROUP_DESCRIPTION}
          testId={APPS_GROUP_TEST_ID}
        >
          {apps.map((feature) => {
            const disabled = feature.isMultiWindow === true;
            // Factory apps always resolve to the main-window default (belt-and-
            // suspenders with the store's own factory normalization).
            const persisted = disabled
              ? DEFAULT_APP_PRESENTATION
              : (map[feature.id] ?? DEFAULT_APP_PRESENTATION);
            const mode = pending && pending.appId === feature.id ? pending.mode : persisted;
            const outcome = rowStatus[feature.id];
            const feedback = outcome?.kind === 'ok' ? outcome.message : undefined;
            const error = outcome?.kind === 'error' ? outcome.message : undefined;
            return (
              <AppRow
                key={feature.id}
                appId={feature.id}
                name={feature.name}
                description={feature.description}
                icon={feature.icon}
                mode={mode}
                persisted={persisted}
                disabled={disabled}
                feedback={feedback}
                error={error}
                onSelect={handleSelect}
              />
            );
          })}
          <SettingsSettingRow
            label="Section defaults"
            description="Set every app back to the main window."
          >
            <SettingsResetButton
              variant="text"
              testId="app-presentation-section-reset"
              label={SETTINGS_SECTION_RESET_LABEL}
              disabled={differingApps.length === 0}
              onReset={handleSectionReset}
            />
          </SettingsSettingRow>
        </SettingsSectionGroup>
      )}

      <SettingsDestructiveConfirm
        open={pending !== null}
        title={APP_PRESENTATION_CHANGE_TITLE}
        consequence={APP_PRESENTATION_CHANGE_CONSEQUENCE}
        confirmLabel={APP_PRESENTATION_CHANGE_CONFIRM_LABEL}
        cancelLabel={APP_PRESENTATION_CHANGE_CANCEL_LABEL}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        triggerRef={pendingTriggerRef}
        testId="app-presentation-change-dialog"
        titleTestId="app-presentation-change-title"
        consequenceTestId="app-presentation-change-consequence"
        cancelTestId="app-presentation-change-cancel"
        confirmTestId="app-presentation-change-confirm"
      />
    </VStack>
  );
};

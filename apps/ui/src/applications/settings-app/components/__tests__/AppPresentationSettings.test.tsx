/**
 * Spec #3498 ST-1 — Settings → Apps section on the shared section language
 * (re-cut from the #2955 ST-3 suite; every retained clause keeps its meaning).
 *
 * Pins the new contract:
 *  - `SettingsSectionHeader variant="heading"` renders the content-mode `<h2>`
 *    ("Apps") + description (`settings-section-title` / `-description`);
 *  - one `SettingsSectionGroup` (`apps-group-presentation`) holds one
 *    `SettingsSettingRow` (`app-presentation-row-<id>`) per showable app, with
 *    the retained Main/Own `RadioCard` (`app-presentation-mode-<id>`,
 *    `-same-window`, `-new-window`), label span id + description hook;
 *  - success/failure feedback lands in the row's shared `feedback`
 *    (`app-presentation-feedback-<id>`, role=status) / `error`
 *    (`app-presentation-error-<id>`, role=alert) slots — the retired pane-level
 *    `app-presentation-status` region is gone and the controls stay live after
 *    a failure;
 *  - the per-row `SettingsResetButton` (`app-presentation-reset-<id>`, icon
 *    variant, accessible name `Reset <name> to default`) restores the default
 *    through the same selection path (Terminal's live-host confirm still gates
 *    it) and is disabled at the default or for a multi-window app;
 *  - loading (`app-presentation-loading`) and empty (`app-presentation-empty`)
 *    use the shared state primitives;
 *  - the Terminal live-host confirm is the shared `SettingsDestructiveConfirm`
 *    `alertdialog` (`app-presentation-change-dialog` / `-title` /
 *    `-consequence` / `-cancel` / `-confirm`), no acknowledgement checkbox,
 *    initial focus Cancel, Escape/Cancel mutate nothing, focus returns to the
 *    pending mode's `RadioCard.ItemHiddenInput`;
 *  - the section is rendered inside a `WindowSystemProvider` because it reads
 *    `useWindowActions().closeWindow` for the in-window teardown.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LuAppWindow } from 'react-icons/lu';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { WindowSystemProvider } from '@/shared/window-system/WindowSystemProvider';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { FredoApplicationClass } from '@/shared/classes';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import {
  getAppPresentation,
  resetAppPresentationStoreForTests,
} from '@/shared/window-system/appPresentationStore';
import {
  APP_PRESENTATION_CHANGE_CANCEL_LABEL,
  APP_PRESENTATION_CHANGE_CONFIRM_LABEL,
  APP_PRESENTATION_CHANGE_CONSEQUENCE,
  APP_PRESENTATION_CHANGE_TITLE,
  APP_PRESENTATION_SAVE_ERROR,
  APPS_EMPTY_HEADLINE,
  APPS_EMPTY_NEXT_ACTION,
  APPS_GROUP_DESCRIPTION,
  APPS_GROUP_TEST_ID,
  APPS_GROUP_TITLE,
  APPS_LOADING_LABEL,
  APPS_SECTION_DESCRIPTION,
  APPS_SECTION_TITLE,
  MULTI_WINDOW_NOTE,
  appPresentationResetLabel,
  appPresentationSuccessSentence,
  AppPresentationSettings,
} from '../AppPresentationSettings';

/** Minimal registered feature stub — only the metadata the section reads. */
class StubFeature extends FredoApplicationClass {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly icon = LuAppWindow;
  readonly showable: boolean;
  readonly isMultiWindow: boolean;

  constructor(
    id: string,
    name: string,
    opts: { showable?: boolean; isMultiWindow?: boolean; description?: string } = {},
  ) {
    super();
    this.id = id;
    this.name = name;
    this.description = opts.description ?? `What ${name} does.`;
    this.showable = opts.showable ?? true;
    this.isMultiWindow = opts.isMultiWindow ?? false;
  }

  render() {
    return <div data-testid={`stub-${this.id}`} />;
  }
}

/** Re-seeded in every `beforeEach` so each test owns a known registry. */
function stubFeatures(): StubFeature[] {
  return [
    new StubFeature('terminal', 'Terminal'),
    new StubFeature('doom', 'Doom'),
    new StubFeature('factory-app', 'Factory App', { isMultiWindow: true }),
    new StubFeature('hidden-app', 'Hidden App', { showable: false }),
  ];
}

let settings: Record<string, string> = {};
const saved: Array<{ key: string; value: string }> = [];
const commands: string[] = [];
let liveSessions: Array<{ status: string }> = [];
let rejectSave = false;
let deferSaves = false;
let releaseSave: (() => void) | null = null;

const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
  commands.push(command);
  // The presentation store now persists/reads the CONTROL plane (B-2/B-3).
  if (command === 'get_control_setting') return settings[String(args?.key)] ?? null;
  if (command === 'save_control_setting') {
    if (rejectSave) throw new Error('forced save failure');
    saved.push({ key: String(args?.key), value: String(args?.value) });
    if (deferSaves) {
      await new Promise<void>((resolve) => {
        releaseSave = resolve;
      });
    }
    return undefined;
  }
  if (command === 'get_setting') return settings[String(args?.key)] ?? null;
  if (command === 'save_setting') {
    saved.push({ key: String(args?.key), value: String(args?.value) });
    return undefined;
  }
  if (command === 'list_terminal_sessions') return liveSessions;
  if (command === 'close_app_window') return true;
  return undefined;
});

function renderSection() {
  return renderWithChakra(
    <WindowSystemProvider>
      <AppPresentationSettings />
    </WindowSystemProvider>,
  );
}

function radio(appId: string, mode: 'same-window' | 'new-window'): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(
    `[data-testid="app-presentation-mode-${appId}-${mode}"]`,
  );
}

function choose(appId: string, mode: 'same-window' | 'new-window') {
  const input = radio(appId, mode);
  if (!input) throw new Error(`no radio for ${appId}/${mode}`);
  fireEvent.click(input.closest('label') ?? input);
}

/** The persisted map value written for `app_window_presentation`, parsed. */
function persistedMap(): Record<string, string> {
  const entry = [...saved].reverse().find((s) => s.key === 'app_window_presentation');
  return entry ? JSON.parse(entry.value) : {};
}

beforeEach(() => {
  settings = {};
  saved.length = 0;
  commands.length = 0;
  liveSessions = [];
  rejectSave = false;
  deferSaves = false;
  releaseSave = null;
  resetApplicationRegistryForTests();
  for (const feature of stubFeatures()) registerApplication(feature);
  resetAppPresentationStoreForTests();
  localStorage.clear();
  adapterBridge.setInvoke(invoke as never);
  adapterBridge.setListen((async () => () => {}) as never);
});

afterEach(() => {
  cleanup();
  adapterBridge.setInvoke(undefined as never);
  adapterBridge.setListen(undefined as never);
  vi.clearAllMocks();
  localStorage.clear();
});

describe('Spec #3498 ST-1 — Settings → Apps copy contract', () => {
  it('pins the binding copy constants, success sentence and reset label verbatim', () => {
    expect(APPS_SECTION_TITLE).toBe('Apps');
    expect(APPS_SECTION_DESCRIPTION).toBe('Choose where each app opens. Changes apply immediately.');
    expect(APPS_GROUP_TITLE).toBe('Window presentation');
    expect(APPS_GROUP_DESCRIPTION).toBe(
      "Choose the main Fredo window or the app's own window where the app supports it.",
    );
    expect(APPS_GROUP_TEST_ID).toBe('apps-group-presentation');
    expect(APPS_EMPTY_HEADLINE).toBe('No apps can be configured yet.');
    expect(APPS_EMPTY_NEXT_ACTION).toBe(
      'Apps appear here once Fredo has loaded them. Reopen Settings if this stays empty.',
    );
    expect(APPS_LOADING_LABEL).toBe('Loading app window settings');
    expect(APP_PRESENTATION_SAVE_ERROR).toBe("Couldn't save that choice. Try again.");
    expect(MULTI_WINDOW_NOTE).toBe(
      "This app opens multiple independent views, so it can't share one window. It always opens in the main Fredo window.",
    );
    expect(APP_PRESENTATION_CHANGE_TITLE).toBe('Change where Terminal opens?');
    expect(APP_PRESENTATION_CHANGE_CONSEQUENCE).toBe(
      'Changing this ends your live terminal sessions. They stay resumable — you can reopen them from the previous-sessions list.',
    );
    expect(APP_PRESENTATION_CHANGE_CONFIRM_LABEL).toBe('Change and end sessions');
    expect(APP_PRESENTATION_CHANGE_CANCEL_LABEL).toBe('Cancel');
    expect(appPresentationSuccessSentence('Terminal', 'new-window')).toBe(
      'Terminal now opens in its own window.',
    );
    expect(appPresentationSuccessSentence('Terminal', 'same-window')).toBe(
      'Terminal now opens in the main window.',
    );
    expect(appPresentationResetLabel('Terminal')).toBe('Reset Terminal to default');
  });
});

describe('Spec #3498 ST-1 — Apps section on the shared section language', () => {
  it('renders the shared header, one group and one row per showable app (R-1.1)', async () => {
    renderSection();

    expect(await screen.findByTestId('app-presentation-settings')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    // Shared header: content-mode h2 + description, default hooks.
    const title = screen.getByTestId('settings-section-title');
    expect(title.tagName).toBe('H2');
    expect(title).toHaveTextContent('Apps');
    expect(screen.getByTestId('settings-section-description')).toHaveTextContent(
      APPS_SECTION_DESCRIPTION,
    );

    // One h3-headed group with the adjudicated description.
    const group = screen.getByTestId(APPS_GROUP_TEST_ID);
    expect(screen.getByRole('heading', { level: 3, name: APPS_GROUP_TITLE })).toBeTruthy();
    expect(group).toHaveTextContent(APPS_GROUP_TITLE);
    expect(group).toHaveTextContent(APPS_GROUP_DESCRIPTION);

    // One SettingsSettingRow per showable app; non-showable features excluded.
    expect(group).toContainElement(screen.getByTestId('app-presentation-row-terminal'));
    expect(screen.getByTestId('app-presentation-row-doom')).toBeTruthy();
    expect(screen.getByTestId('app-presentation-row-factory-app')).toBeTruthy();
    expect(screen.queryByTestId('app-presentation-row-hidden-app')).toBeNull();
  });

  it('shows a pre-hydration skeleton, then rows in place (R-3.1)', async () => {
    renderSection();

    // The hydration read is async — the very first paint is the shared skeleton.
    const loading = screen.getByTestId('app-presentation-loading');
    expect(loading).toHaveAttribute('role', 'status');
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(loading).toHaveAttribute('aria-label', APPS_LOADING_LABEL);
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());
    expect(screen.queryByTestId('app-presentation-loading')).toBeNull();
  });

  it('shows the shared empty state when no app is showable (R-3.1)', async () => {
    resetApplicationRegistryForTests();
    renderSection();

    const empty = await screen.findByTestId('app-presentation-empty');
    expect(empty).toHaveTextContent(APPS_EMPTY_HEADLINE);
    expect(empty).toHaveTextContent(APPS_EMPTY_NEXT_ACTION);
    expect(screen.queryByTestId(APPS_GROUP_TEST_ID)).toBeNull();
    expect(screen.queryByTestId('app-presentation-loading')).toBeNull();
    expect(screen.queryByTestId('app-presentation-status')).toBeNull();
  });

  it('defaults every app to "Main window" with the visible Main/Own labels', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    await waitFor(() =>
      expect(radio('terminal', 'same-window')).toHaveAttribute('aria-checked', 'true'),
    );
    expect(radio('terminal', 'new-window')).toHaveAttribute('aria-checked', 'false');
    expect(radio('doom', 'same-window')).toHaveAttribute('aria-checked', 'true');

    // Labels are the user-facing mode names, distinct from the wire values.
    expect(screen.getAllByText('Main window').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Own window').length).toBeGreaterThan(0);
  });

  it('writes the per-app map immediately, tears the superseded host down, and lands success in the row feedback slot (R-2.6)', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    choose('terminal', 'new-window');

    await waitFor(() => expect(persistedMap()).toEqual({ terminal: 'new-window' }));
    // Native host teardown dispatched (idempotent; true only when one existed).
    expect(commands).toContain('close_app_window');
    // The radio repaints from the optimistic store move.
    await waitFor(() =>
      expect(radio('terminal', 'new-window')).toHaveAttribute('aria-checked', 'true'),
    );
    // The ROW's feedback slot announces the change (the pane-level region is gone).
    const feedback = await screen.findByTestId('app-presentation-feedback-terminal');
    expect(feedback).toHaveAttribute('role', 'status');
    expect(feedback).toHaveTextContent('Terminal now opens in its own window.');
    expect(screen.queryByTestId('app-presentation-status')).toBeNull();
  });

  it('keeps the controls live and reports a rejected save in the row error slot (R-2.6)', async () => {
    rejectSave = true;
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    choose('terminal', 'new-window');

    const error = await screen.findByTestId('app-presentation-error-terminal');
    expect(error).toHaveAttribute('role', 'alert');
    expect(error).toHaveTextContent(APP_PRESENTATION_SAVE_ERROR);
    expect(screen.queryByTestId('app-presentation-feedback-terminal')).toBeNull();
    expect(screen.queryByTestId('app-presentation-status')).toBeNull();

    // The optimistic write was reverted; the controls stay live after the failure.
    await waitFor(() => expect(getAppPresentation('terminal')).toBe('same-window'));
    await waitFor(() =>
      expect(radio('terminal', 'same-window')).toHaveAttribute('aria-checked', 'true'),
    );
    expect(radio('terminal', 'new-window')).not.toBeDisabled();
    expect(radio('terminal', 'same-window')).not.toBeDisabled();

    // A later selection still succeeds and replaces the error with feedback.
    rejectSave = false;
    choose('terminal', 'new-window');
    await waitFor(() => expect(persistedMap()).toEqual({ terminal: 'new-window' }));
    const feedback = await screen.findByTestId('app-presentation-feedback-terminal');
    expect(feedback).toHaveTextContent('Terminal now opens in its own window.');
    expect(screen.queryByTestId('app-presentation-error-terminal')).toBeNull();
  });

  it('shows row feedback only for the app of the last successful commit', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-doom')).toBeTruthy());

    choose('doom', 'new-window');
    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-doom')).toHaveTextContent(
        'Doom now opens in its own window.',
      ),
    );

    choose('terminal', 'new-window');
    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-terminal')).toHaveTextContent(
        'Terminal now opens in its own window.',
      ),
    );
    expect(screen.queryByTestId('app-presentation-feedback-doom')).toBeNull();
    expect(screen.queryByTestId('app-presentation-error-doom')).toBeNull();
  });

  it('clears the prior row status as soon as a new selection starts', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-doom')).toBeTruthy());

    choose('doom', 'new-window');
    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-doom')).toHaveTextContent(
        'Doom now opens in its own window.',
      ),
    );

    deferSaves = true;
    choose('doom', 'same-window');
    // The new selection clears the prior status before its own write settles.
    await waitFor(() => expect(screen.queryByTestId('app-presentation-feedback-doom')).toBeNull());
    await waitFor(() => expect(releaseSave).not.toBeNull());
    await act(async () => {
      releaseSave?.();
    });
    deferSaves = false;
    releaseSave = null;

    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-doom')).toHaveTextContent(
        'Doom now opens in the main window.',
      ),
    );
  });

  it('mounts no pane-level status region; the row feedback slot is the one role="status" (R-4.3)', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    // Idle: no live region at all (the retired app-presentation-status is gone).
    expect(screen.queryByTestId('app-presentation-status')).toBeNull();
    expect(screen.queryAllByRole('status')).toHaveLength(0);

    choose('doom', 'new-window');
    const feedback = await screen.findByTestId('app-presentation-feedback-doom');
    expect(feedback).toHaveAttribute('role', 'status');
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('lists the factory app with a disabled "Own window" + note, selected on Main window, and a disabled reset (R-2.4)', async () => {
    renderSection();
    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-row-factory-app')).toBeTruthy(),
    );

    const note = screen.getByTestId('app-presentation-multi-window-note-factory-app');
    expect(note).toHaveTextContent(MULTI_WINDOW_NOTE);
    expect(radio('factory-app', 'new-window')).toBeDisabled();
    expect(radio('factory-app', 'same-window')).toHaveAttribute('aria-checked', 'true');

    const reset = screen.getByTestId('app-presentation-reset-factory-app');
    expect(reset).toHaveAttribute('aria-label', appPresentationResetLabel('Factory App'));
    expect(reset).toBeDisabled();
  });

  it('persists a non-Terminal app with no confirm dialog', async () => {
    liveSessions = [{ status: 'running' }];
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-doom')).toBeTruthy());

    choose('doom', 'new-window');

    await waitFor(() => expect(persistedMap()).toEqual({ doom: 'new-window' }));
    expect(screen.queryByTestId('app-presentation-change-confirm')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('gates the Terminal change behind the shared alertdialog when a live host exists; Cancel mutates nothing and returns focus to the pending mode radio input (R-2.3)', async () => {
    liveSessions = [{ status: 'running' }];
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    choose('terminal', 'new-window');

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toBe(screen.getByTestId('app-presentation-change-dialog'));
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    // Title (never a heading) labels the dialog; consequence copy is verbatim.
    const title = screen.getByTestId('app-presentation-change-title');
    expect(title).toHaveTextContent(APP_PRESENTATION_CHANGE_TITLE);
    expect(title.tagName).not.toMatch(/^H[1-6]$/);
    const labelledBy = dialog.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)).toBe(title);
    expect(screen.getByTestId('app-presentation-change-consequence')).toHaveTextContent(
      APP_PRESENTATION_CHANGE_CONSEQUENCE,
    );

    // Reversible — no acknowledgement checkbox.
    expect(screen.queryByRole('checkbox')).toBeNull();

    const cancel = screen.getByTestId('app-presentation-change-cancel');
    const confirm = screen.getByTestId('app-presentation-change-confirm');
    expect(cancel).toHaveTextContent(APP_PRESENTATION_CHANGE_CANCEL_LABEL);
    expect(confirm).toHaveTextContent(APP_PRESENTATION_CHANGE_CONFIRM_LABEL);
    await waitFor(() => expect(cancel).toHaveFocus());

    fireEvent.click(cancel);

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(getAppPresentation('terminal')).toBe('same-window');
    expect(persistedMap()).toEqual({});
    expect(commands).not.toContain('close_app_window');
    // Focus returns to the pending mode's RadioCard.ItemHiddenInput (not <body>/<h2>).
    await waitFor(() => expect(radio('terminal', 'new-window')).toHaveFocus());
    expect(document.activeElement).toBe(radio('terminal', 'new-window'));
  });

  it('Escape cancels the Terminal confirm without mutating anything and returns focus to the trigger (R-2.3)', async () => {
    const user = userEvent.setup();
    liveSessions = [{ status: 'running' }];
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    choose('terminal', 'new-window');
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('app-presentation-change-cancel')).toHaveFocus());

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(getAppPresentation('terminal')).toBe('same-window');
    expect(persistedMap()).toEqual({});
    expect(commands).not.toContain('close_app_window');
    await waitFor(() => expect(radio('terminal', 'new-window')).toHaveFocus());
  });

  it('Confirm applies the Terminal mode and tears the superseded host down (R-2.3)', async () => {
    liveSessions = [{ status: 'running' }];
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    choose('terminal', 'new-window');
    fireEvent.click(await screen.findByTestId('app-presentation-change-confirm'));

    await waitFor(() => expect(persistedMap()).toEqual({ terminal: 'new-window' }));
    expect(getAppPresentation('terminal')).toBe('new-window');
    expect(commands).toContain('close_app_window');
    await waitFor(() =>
      expect(radio('terminal', 'new-window')).toHaveAttribute('aria-checked', 'true'),
    );
    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-terminal')).toHaveTextContent(
        'Terminal now opens in its own window.',
      ),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('offers a per-row reset that is disabled at the default and restores the default through the selection path (R-2.4)', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-doom')).toBeTruthy());

    const reset = screen.getByTestId('app-presentation-reset-doom');
    expect(reset).toHaveAttribute('aria-label', 'Reset Doom to default');
    expect(reset).toHaveAttribute('title', 'Reset Doom to default');
    expect(reset).toBeDisabled();

    choose('doom', 'new-window');
    await waitFor(() => expect(persistedMap()).toEqual({ doom: 'new-window' }));
    await waitFor(() => expect(reset).not.toBeDisabled());

    fireEvent.click(reset);

    await waitFor(() => expect(persistedMap()).toEqual({ doom: 'same-window' }));
    await waitFor(() =>
      expect(radio('doom', 'same-window')).toHaveAttribute('aria-checked', 'true'),
    );
    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-doom')).toHaveTextContent(
        'Doom now opens in the main window.',
      ),
    );
    await waitFor(() => expect(reset).toBeDisabled());
  });

  it('gates the Terminal reset behind the live-host confirm (R-2.4 / R-2.3)', async () => {
    liveSessions = [{ status: 'running' }];
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    choose('terminal', 'new-window');
    fireEvent.click(await screen.findByTestId('app-presentation-change-confirm'));
    await waitFor(() => expect(persistedMap()).toEqual({ terminal: 'new-window' }));

    const reset = screen.getByTestId('app-presentation-reset-terminal');
    await waitFor(() => expect(reset).not.toBeDisabled());

    // Reset while a live host exists: confirm opens, nothing mutated yet.
    fireEvent.click(reset);
    await screen.findByRole('alertdialog');
    expect(getAppPresentation('terminal')).toBe('new-window');

    fireEvent.click(screen.getByTestId('app-presentation-change-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(getAppPresentation('terminal')).toBe('new-window');
    expect(persistedMap()).toEqual({ terminal: 'new-window' });

    // Confirm the reset: back to the main-window default.
    fireEvent.click(reset);
    fireEvent.click(await screen.findByTestId('app-presentation-change-confirm'));
    await waitFor(() => expect(persistedMap()).toEqual({ terminal: 'same-window' }));
    expect(getAppPresentation('terminal')).toBe('same-window');
  });

  it("renders each app's declared description, the label span id and the radio's aria-labelledby (Spec #3244, R-1c)", async () => {
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    // The description is the app's OWN declaration, rendered in this listing.
    expect(screen.getByTestId('app-presentation-description-terminal')).toHaveTextContent(
      'What Terminal does.',
    );
    expect(screen.getByTestId('app-presentation-description-factory-app')).toHaveTextContent(
      'What Factory App does.',
    );

    // The row label span is the radio group's accessible name target.
    const labelSpan = document.getElementById('app-presentation-row-terminal-label');
    expect(labelSpan).toBeTruthy();
    expect(labelSpan).toHaveTextContent('Terminal');
    expect(screen.getByTestId('app-presentation-mode-terminal')).toHaveAttribute(
      'aria-labelledby',
      'app-presentation-row-terminal-label',
    );
  });
});

describe('Spec #3526 ST-2 — Apps section-level reset (R-1.3, R-2.2, R-3.2)', () => {
  it('renders the section reset as the last row inside the Window presentation group, disabled at the default', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-terminal')).toBeTruthy());

    const reset = screen.getByTestId('app-presentation-section-reset');
    expect(reset).toHaveTextContent('Reset section to defaults');
    expect(reset).toHaveAttribute('title', 'Reset section to defaults');
    expect(reset).toBeDisabled();

    const group = screen.getByTestId(APPS_GROUP_TEST_ID);
    expect(group).toContainElement(reset);
    expect(group).toHaveTextContent('Section defaults');
    expect(group).toHaveTextContent('Set every app back to the main window.');

    // The section row comes after every app row (last row of the group).
    const rows = screen.getAllByTestId(/^app-presentation-row-/);
    const lastRow = rows[rows.length - 1];
    expect(
      lastRow.compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByTestId('app-presentation-status')).toBeNull();
  });

  it('resets every differing non-multi-window app to the main window and shows each affected row outcome', async () => {
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-doom')).toBeTruthy());

    choose('doom', 'new-window');
    await waitFor(() => expect(persistedMap()).toEqual({ doom: 'new-window' }));
    choose('terminal', 'new-window');
    await waitFor(() =>
      expect(persistedMap()).toEqual({ doom: 'new-window', terminal: 'new-window' }),
    );

    const reset = screen.getByTestId('app-presentation-section-reset');
    await waitFor(() => expect(reset).not.toBeDisabled());
    fireEvent.click(reset);

    await waitFor(() =>
      expect(persistedMap()).toEqual({ doom: 'same-window', terminal: 'same-window' }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-doom')).toHaveTextContent(
        'Doom now opens in the main window.',
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-terminal')).toHaveTextContent(
        'Terminal now opens in the main window.',
      ),
    );
    await waitFor(() => expect(reset).toBeDisabled());
    expect(screen.getByTestId('app-presentation-reset-doom')).toBeDisabled();
    expect(screen.getByTestId('app-presentation-reset-terminal')).toBeDisabled();
    // Multi-window app untouched.
    expect(persistedMap()).not.toHaveProperty('factory-app');
    expect(screen.getByTestId('app-presentation-reset-factory-app')).toBeDisabled();
    // No pane-level status region; no dialog for a non-Terminal reset set.
    expect(screen.queryByTestId('app-presentation-status')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('routes the Terminal row through the live-host confirm without acknowledgement; Cancel leaves Terminal non-default while other rows reset', async () => {
    liveSessions = [{ status: 'running' }];
    renderSection();
    await waitFor(() => expect(screen.getByTestId('app-presentation-row-doom')).toBeTruthy());

    // Doom commits with no dialog (non-Terminal).
    choose('doom', 'new-window');
    await waitFor(() => expect(persistedMap()).toEqual({ doom: 'new-window' }));

    // Terminal with a live host: confirm, then Confirm applies new-window.
    choose('terminal', 'new-window');
    fireEvent.click(await screen.findByTestId('app-presentation-change-confirm'));
    await waitFor(() =>
      expect(persistedMap()).toEqual({ doom: 'new-window', terminal: 'new-window' }),
    );

    const reset = screen.getByTestId('app-presentation-section-reset');
    await waitFor(() => expect(reset).not.toBeDisabled());
    fireEvent.click(reset);

    // Doom resets immediately; the Terminal change waits behind the confirm.
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toBe(screen.getByTestId('app-presentation-change-dialog'));
    expect(screen.getByTestId('app-presentation-change-title')).toHaveTextContent(
      APP_PRESENTATION_CHANGE_TITLE,
    );
    expect(screen.getByTestId('app-presentation-change-consequence')).toHaveTextContent(
      APP_PRESENTATION_CHANGE_CONSEQUENCE,
    );
    // No acknowledgement checkbox; Confirm enabled immediately.
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByTestId('app-presentation-change-confirm')).not.toBeDisabled();
    expect(getAppPresentation('terminal')).toBe('new-window');

    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-doom')).toHaveTextContent(
        'Doom now opens in the main window.',
      ),
    );
    expect(persistedMap()).toEqual({ doom: 'same-window', terminal: 'new-window' });

    // Cancel mutates nothing: Terminal stays non-default, the other row stays reset.
    fireEvent.click(screen.getByTestId('app-presentation-change-cancel'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(getAppPresentation('terminal')).toBe('new-window');
    expect(persistedMap()).toEqual({ doom: 'same-window', terminal: 'new-window' });
    expect(screen.getByTestId('app-presentation-feedback-doom')).toHaveTextContent(
      'Doom now opens in the main window.',
    );
    expect(screen.getByTestId('app-presentation-reset-terminal')).not.toBeDisabled();

    // Re-activate and Confirm: Terminal returns to the main window.
    fireEvent.click(reset);
    fireEvent.click(await screen.findByTestId('app-presentation-change-confirm'));
    await waitFor(() =>
      expect(persistedMap()).toEqual({ doom: 'same-window', terminal: 'same-window' }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('app-presentation-feedback-terminal')).toHaveTextContent(
        'Terminal now opens in the main window.',
      ),
    );
    await waitFor(() => expect(reset).toBeDisabled());
  });
});

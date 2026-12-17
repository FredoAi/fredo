/**
 * #3470 ST-4 — SettingsSurface navigation integration (row activation, focus
 * request, passive auto-activation, section/setting result activation).
 *
 * Covers:
 *  - R-1.4 / Q-6: default open is Companion (one `aria-current="page"` row,
 *    Companion content rendered, no focus theft on mount);
 *  - R-1.3 / Q-5 integration: activating a nav row (pointer, Enter, Space)
 *    makes exactly that row active, swaps the pane (previous section unmounted)
 *    and focuses the section's heading — the shell `<h2>` for shell-mode
 *    sections, the shipped content `<h2>` (made `tabIndex=-1`) for content-mode
 *    sections; activating the same section again re-focuses via a new token;
 *  - R-2.4 / Q-15: passive auto-activation — typing a query that matches
 *    another section makes the first match active with NO focus request (focus
 *    stays in the search field); a zero-match query keeps the active section
 *    rendered; clearing restores the full list without resetting the active
 *    section;
 *  - R-2.5 / Q-16/Q-17 integration: activating a section result opens the
 *    section, focuses the heading and keeps the query/filtered list; activating
 *    a setting-label sub-line scrolls+focuses the declared anchor or falls back
 *    to the section heading deterministically.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, cleanup, within, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LuActivity } from 'react-icons/lu';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';

interface RegistryFeature {
  id: string;
  name: string;
  icon?: unknown;
  hasSettings?: boolean;
  renderSettings?: () => unknown;
  settingsContribution?: unknown;
}

const registryState = vi.hoisted(() => ({
  features: [] as RegistryFeature[],
}));

// E-28 (ST-8): the Companion panel stub is configurable so a test can render
// the checking/setup heading first and swap to the ready heading asynchronously
// (default: ready heading synchronously, unchanged from the original stub).
const companionMockState = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = {
    ready: true,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setReady(value: boolean) {
      state.ready = value;
      for (const listener of Array.from(listeners)) listener();
    },
    reset() {
      state.ready = true;
      listeners.clear();
    },
  };
  return state;
});

vi.mock('@/applications/applicationRegistry', () => ({
  getApplications: () => registryState.features,
  dedupeByApplicationId: (features: Array<{ id: string }>) => {
    const seen = new Set<string>();
    const out: Array<{ id: string }> = [];
    for (const feature of features) {
      if (seen.has(feature.id)) continue;
      seen.add(feature.id);
      out.push(feature);
    }
    return out;
  },
}));

// ── Section stubs: content-mode panes ship their own <h2>; shell-mode stubs have none ──
vi.mock('@/shared/components/companion/CompanionSettingsPanel', async () => {
  const React = await import('react');
  return {
    CompanionSettingsPanel: () => {
      const ready = React.useSyncExternalStore(
        companionMockState.subscribe,
        () => companionMockState.ready,
      );
      return (
        <div data-testid="companion-settings">
          {ready ? (
            <div key="ready" data-testid="companion-ready-pane">
              <h2 data-testid="settings-section-title">Companion</h2>
            </div>
          ) : (
            <section key="setup" data-testid="companion-setup-pane">
              <h2 data-testid="settings-section-title">Set up Fredo Companion</h2>
            </section>
          )}
        </div>
      );
    },
  };
});
vi.mock('@/applications/home', () => ({
  TelemetrySettings: () => <div data-testid="telemetry-settings" />,
  BackgroundSettings: () => <div data-testid="background-settings" />,
}));
vi.mock('@/applications/ingest/IngestAutostartSettings', () => ({
  IngestAutostartSettings: () => <div data-testid="ingest-autostart-settings" />,
}));
vi.mock('@/applications/settings-app/components/AppPresentationSettings', () => ({
  AppPresentationSettings: () => <div data-testid="app-presentation-settings" />,
}));
vi.mock('@/applications/settings-app/components/InstalledAppsSettings', () => ({
  InstalledAppsSettings: () => (
    <div data-testid="installed-apps-settings">
      <h2 id="installed-apps-heading">Installed applications</h2>
      <button type="button" data-testid="installed-apps-install-button">
        Install application package
      </button>
    </div>
  ),
}));
vi.mock('@/applications/settings-app/components/LayoutSettings', () => ({
  LayoutSettings: () => <div data-testid="layout-settings" />,
  LAYOUT_NAV_ID: 'layout',
}));
vi.mock('@/applications/settings-app/components/PostgresSettings', () => ({
  PostgresSettings: () => <div data-testid="postgres-settings" />,
}));
vi.mock('@/applications/settings-app/credits/CreditsSettings', () => ({
  CreditsSettings: () => (
    <div data-testid="credits-settings">
      <h2 id="credits-heading">Credits</h2>
    </div>
  ),
}));

import { SettingsSurface } from '../SettingsSurface';

// jsdom does not implement Element#scrollIntoView — record calls on the prototype.
let scrollSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollSpy = vi.fn();
  (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = scrollSpy;
  registryState.features = [
    {
      id: 'database-client',
      name: 'SQL Studio',
      icon: LuActivity,
      hasSettings: false,
      settingsContribution: {
        id: 'database-client.preferences',
        title: 'SQL Studio',
        group: 'applications',
        placement: 'section',
        order: 0,
        keywords: [],
        saveSemantics: 'immediate',
        render: () => <div data-testid="database-client-settings" />,
      },
    },
    {
      id: 'terminal',
      name: 'Terminal',
      icon: LuActivity,
      hasSettings: false,
      settingsContribution: {
        id: 'terminal.defaults',
        title: 'Terminal',
        group: 'applications',
        placement: 'section',
        order: 1,
        keywords: [],
        saveSemantics: 'immediate',
        render: () => <div data-testid="terminal-settings" />,
      },
    },
    {
      id: 'theming',
      name: 'Theming',
      icon: LuActivity,
      hasSettings: false,
      settingsContribution: {
        id: 'theming.appearance',
        title: 'Theming',
        group: 'general',
        placement: 'in-section',
        targetSectionId: 'appearance',
        order: 0,
        keywords: [],
        saveSemantics: 'immediate',
        render: () => <div data-testid="theming-settings" />,
      },
    },
  ];
});

afterEach(() => {
  delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  cleanup();
  registryState.features = [];
  companionMockState.reset();
});

function sidebar(): HTMLElement {
  return screen.getByTestId('settings-sidebar');
}

function activeRows(): HTMLElement[] {
  return Array.from(sidebar().querySelectorAll<HTMLElement>('[aria-current="page"]'));
}

function searchInput(): HTMLInputElement {
  return screen.getByTestId('settings-search-input') as HTMLInputElement;
}

describe('SettingsSurface — default open (R-1.4, Q-6)', () => {
  it('opens on Companion: one aria-current="page" row, Companion content rendered, no focus theft on mount', () => {
    renderWithChakra(<SettingsSurface />);

    expect(activeRows()).toHaveLength(1);
    expect(screen.getByTestId('settings-nav-companion')).toHaveAttribute('aria-current', 'page');

    expect(screen.getByTestId('companion-settings')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Companion' })).toBeInTheDocument();

    // Content-heading mode (companion): no shell heading, region named by label.
    expect(screen.queryByTestId('settings-section-heading')).toBeNull();
    expect(screen.getByTestId('settings-section-region')).toHaveAttribute('aria-label', 'Companion');

    // Initial mount never steals focus.
    expect(document.activeElement).toBe(document.body);
  });

  it('returning to Companion after visiting another section re-activates it and re-renders its content', () => {
    renderWithChakra(<SettingsSurface />);

    fireEvent.click(screen.getByTestId('settings-nav-credits'));
    expect(screen.getByTestId('credits-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();

    fireEvent.click(screen.getByTestId('settings-nav-companion'));
    expect(screen.getByTestId('companion-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('credits-settings')).toBeNull();
    expect(activeRows()).toHaveLength(1);
    expect(screen.getByTestId('settings-nav-companion')).toHaveAttribute('aria-current', 'page');
  });
});

describe('SettingsSurface — nav row activation (R-1.3)', () => {
  it('pointer activation marks only that row active, swaps the pane and focuses the shell heading', () => {
    renderWithChakra(<SettingsSurface />);

    fireEvent.click(screen.getByTestId('settings-nav-layout'));

    expect(screen.getByTestId('layout-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();

    // Exactly one aria-current="page" row, and it is Layout.
    expect(activeRows()).toHaveLength(1);
    expect(screen.getByTestId('settings-nav-layout')).toHaveAttribute('aria-current', 'page');

    // Shell-mode heading focused, tabIndex -1, region labelled by it.
    const heading = screen.getByTestId('settings-section-heading');
    expect(heading.tagName).toBe('H2');
    expect(heading).toHaveTextContent('Layout');
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading).toHaveFocus();
    expect(screen.getByTestId('settings-section-region')).toHaveAttribute(
      'aria-labelledby',
      'layout-section-heading',
    );
    expect(screen.queryByRole('heading', { level: 2, name: 'Companion' })).toBeNull();
  });

  it('keyboard activation (Enter on Credits, Space on Installed applications) focuses the shipped content H2', async () => {
    const user = userEvent.setup();
    renderWithChakra(<SettingsSurface />);

    // Enter on Credits (content-heading mode).
    const creditsRow = screen.getByTestId('settings-nav-credits');
    creditsRow.focus();
    expect(creditsRow).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(screen.getByTestId('credits-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
    expect(activeRows()).toHaveLength(1);
    expect(screen.getByTestId('settings-nav-credits')).toHaveAttribute('aria-current', 'page');

    const creditsHeading = screen.getByRole('heading', { level: 2, name: 'Credits' });
    expect(creditsHeading).toHaveFocus();
    expect(creditsHeading).toHaveAttribute('tabindex', '-1');
    expect(screen.queryByTestId('settings-section-heading')).toBeNull();

    // Space on Installed applications (content-heading mode).
    const installedRow = screen.getByTestId('settings-nav-installed-apps');
    installedRow.focus();
    expect(installedRow).toHaveFocus();
    await user.keyboard(' ');

    expect(screen.getByTestId('installed-apps-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('credits-settings')).toBeNull();
    expect(activeRows()).toHaveLength(1);
    expect(screen.getByTestId('settings-nav-installed-apps')).toHaveAttribute(
      'aria-current',
      'page',
    );
    const installedHeading = screen.getByRole('heading', { level: 2, name: 'Installed applications' });
    expect(installedHeading).toHaveFocus();
    expect(installedHeading).toHaveAttribute('tabindex', '-1');
  });

  it('activating the same section twice re-focuses its heading via a new monotonic token', () => {
    renderWithChakra(<SettingsSurface />);

    fireEvent.click(screen.getByTestId('settings-nav-layout'));
    const heading = screen.getByTestId('settings-section-heading');
    expect(heading).toHaveFocus();

    // Move focus away, then activate the same row again.
    const input = searchInput();
    input.focus();
    expect(input).toHaveFocus();

    fireEvent.click(screen.getByTestId('settings-nav-layout'));
    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();
  });
});

describe('SettingsSurface — passive auto-activation without focus theft (R-2.4, Q-15)', () => {
  it('typing a query that matches another section activates the first match WITHOUT moving focus out of the search field', () => {
    renderWithChakra(<SettingsSurface />);

    const input = searchInput();
    input.focus();
    expect(input).toHaveFocus();

    fireEvent.change(input, { target: { value: 'port' } });

    // The first (and only) match — Database — becomes active.
    expect(screen.getByTestId('postgres-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
    expect(screen.getByTestId('settings-search-result-postgres')).toHaveAttribute(
      'aria-current',
      'page',
    );

    // No focus theft: focus stays in the search field, never on the heading.
    expect(input).toHaveFocus();
    expect(document.activeElement).toBe(input);
    expect(screen.getByTestId('settings-section-heading')).not.toHaveFocus();
  });

  it('a zero-match query keeps the active section rendered; clearing the query restores the full list and keeps that section', () => {
    renderWithChakra(<SettingsSurface />);
    const input = searchInput();
    input.focus();

    fireEvent.change(input, { target: { value: 'port' } });
    expect(screen.getByTestId('postgres-settings')).toBeInTheDocument();

    // Extend to a query that matches nothing: content never blanks.
    fireEvent.change(input, { target: { value: 'portzzz' } });
    expect(screen.getByTestId('settings-search-no-results')).toBeInTheDocument();
    expect(screen.getByTestId('postgres-settings')).toBeInTheDocument();
    expect(screen.getByTestId('settings-section-heading')).toHaveTextContent('Database');
    expect(input).toHaveFocus();

    // Clearing restores the idle list and does not reset the active section.
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.queryByTestId('settings-search-no-results')).toBeNull();
    expect(sidebar().querySelectorAll('[data-testid^="settings-nav-"]')).toHaveLength(11);
    expect(activeRows()).toHaveLength(1);
    expect(screen.getByTestId('settings-nav-postgres')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('postgres-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
  });

  it('rapid keystrokes settle on the final match and focus never leaves the search field', () => {
    renderWithChakra(<SettingsSurface />);
    const input = searchInput();
    input.focus();

    for (const value of ['p', 'po', 'por', 'port']) {
      fireEvent.change(input, { target: { value } });
      expect(input).toHaveFocus();
      expect(document.activeElement).toBe(input);
      // A shell heading may not exist yet (early tokens still match the active
      // Companion content-mode section); when it does, it must not hold focus.
      const heading = screen.queryByTestId('settings-section-heading');
      if (heading) expect(heading).not.toHaveFocus();
    }

    expect(screen.getByTestId('postgres-settings')).toBeInTheDocument();
    expect(screen.getByTestId('settings-search-result-postgres')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(document.activeElement).toBe(input);
  });

  it('a query that still matches the already-active section does not move focus', () => {
    renderWithChakra(<SettingsSurface />);

    fireEvent.click(screen.getByTestId('settings-nav-postgres'));
    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();

    const input = searchInput();
    input.focus();
    fireEvent.change(input, { target: { value: 'database' } });

    expect(screen.getByTestId('postgres-settings')).toBeInTheDocument();
    expect(screen.getByTestId('settings-search-result-postgres')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(input).toHaveFocus();
    expect(screen.getByTestId('settings-section-heading')).not.toHaveFocus();
  });
});

describe('SettingsSurface — section search result activation (R-2.5, Q-16)', () => {
  it('activating a section result opens the section, focuses its shell heading, and keeps the query and filtered list', () => {
    renderWithChakra(<SettingsSurface />);
    const input = searchInput();
    input.focus();

    fireEvent.change(input, { target: { value: 'appearance' } });

    // Filtered mode: result rows replace the nav rows; the first match is
    // passively active already (R-2.4) with focus still in the search field.
    expect(sidebar().querySelectorAll('[data-testid^="settings-nav-"]')).toHaveLength(0);
    const result = screen.getByTestId('settings-search-result-appearance');
    expect(result).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('background-settings')).toBeInTheDocument();
    expect(screen.getByTestId('settings-section-heading')).not.toHaveFocus();

    fireEvent.click(result);

    expect(screen.getByTestId('background-settings')).toBeInTheDocument();
    expect(screen.getByTestId('theming-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
    expect(screen.getByTestId('settings-section-heading')).toHaveTextContent('Appearance');
    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();

    // Activation does NOT clear the query; the filtered list persists.
    expect(input.value).toBe('appearance');
    expect(screen.getByTestId('settings-search-result-appearance')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(sidebar().querySelectorAll('[data-testid^="settings-nav-"]')).toHaveLength(0);
  });

  it('activating a content-mode result (Credits) focuses the shipped content H2', () => {
    renderWithChakra(<SettingsSurface />);
    const input = searchInput();
    input.focus();

    fireEvent.change(input, { target: { value: 'credits' } });
    fireEvent.click(screen.getByTestId('settings-search-result-credits'));

    expect(screen.getByTestId('credits-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
    const heading = screen.getByRole('heading', { level: 2, name: 'Credits' });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(input.value).toBe('credits');
  });

  it('keyboard activation of a result row (Enter from a fresh filter) opens the section and focuses the heading', async () => {
    const user = userEvent.setup();
    renderWithChakra(<SettingsSurface />);

    const input = searchInput();
    fireEvent.change(input, { target: { value: 'layout' } });
    const result = screen.getByTestId('settings-search-result-layout');
    result.focus();
    expect(result).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(screen.getByTestId('layout-settings')).toBeInTheDocument();
    expect(screen.getByTestId('settings-section-heading')).toHaveTextContent('Layout');
    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();
    expect(input.value).toBe('layout');
  });
});

describe('SettingsSurface — setting-label result activation (R-2.5, Q-17 integration)', () => {
  it('an anchored sub-line opens the section, scrolls into view and focuses the declared anchor', () => {
    renderWithChakra(<SettingsSurface />);
    const input = searchInput();
    input.focus();
    fireEvent.change(input, { target: { value: 'install' } });

    const anchor = screen.getByTestId('installed-apps-install-button');
    // Passive activation mounted the section, but no focus request was issued.
    expect(anchor).not.toHaveFocus();

    fireEvent.click(screen.getByTestId('settings-search-setting-installed-apps-0'));

    expect(screen.getByTestId('installed-apps-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
    expect(anchor).toHaveFocus();
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'center' });
    expect(scrollSpy.mock.instances[0]).toBe(anchor);

    const heading = screen.getByRole('heading', { level: 2, name: 'Installed applications' });
    expect(heading).not.toHaveFocus();
  });

  it('an unanchored setting label falls back deterministically to the shell heading', () => {
    renderWithChakra(<SettingsSurface />);
    const input = searchInput();
    input.focus();
    fireEvent.change(input, { target: { value: 'tracing' } });

    expect(screen.getByTestId('telemetry-settings')).toBeInTheDocument();
    expect(screen.getByTestId('settings-section-heading')).not.toHaveFocus();

    fireEvent.click(screen.getByTestId('settings-search-setting-telemetry-0'));

    expect(screen.getByTestId('telemetry-settings')).toBeInTheDocument();
    expect(screen.getByTestId('settings-section-heading')).toHaveTextContent('Telemetry');
    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();
    expect(scrollSpy).not.toHaveBeenCalled();
  });
});

describe('SettingsSurface — async Companion heading replacement (E-28, R-1.3)', () => {
  it('first activation of Companion focuses the final ready heading when the setup heading is replaced asynchronously (E-28)', async () => {
    companionMockState.setReady(false);
    renderWithChakra(<SettingsSurface />);

    // Default open on Companion, no focus request: focus stays on the document.
    expect(
      screen.getByRole('heading', { level: 2, name: 'Set up Fredo Companion' }),
    ).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);

    fireEvent.click(screen.getByTestId('settings-nav-credits'));
    expect(screen.getByTestId('credits-settings')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('settings-nav-companion'));
    const setupHeading = screen.getByRole('heading', { level: 2, name: 'Set up Fredo Companion' });
    expect(setupHeading).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);

    // The readiness probe resolves: the setup heading is replaced by the ready
    // heading with no new focus token.
    act(() => {
      companionMockState.setReady(true);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Companion' })).toHaveFocus();
    });
    const readyHeading = screen.getByRole('heading', { level: 2, name: 'Companion' });
    expect(readyHeading).toHaveAttribute('data-testid', 'settings-section-title');
    expect(readyHeading).toHaveAttribute('tabindex', '-1');
    expect(document.activeElement).not.toBe(document.body);
  });

  it('fresh open with the async Companion heading arriving after mount does not steal focus', async () => {
    companionMockState.setReady(false);
    renderWithChakra(<SettingsSurface />);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Set up Fredo Companion' }),
    ).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);

    act(() => {
      companionMockState.setReady(true);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Companion' })).toBeInTheDocument();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const readyHeading = screen.getByRole('heading', { level: 2, name: 'Companion' });
    expect(readyHeading).not.toHaveFocus();
    expect(readyHeading).not.toHaveAttribute('tabindex');
    expect(document.activeElement).toBe(document.body);
  });

  it('passive search auto-activation does not steal focus when a content heading is replaced asynchronously', async () => {
    companionMockState.setReady(false);
    renderWithChakra(<SettingsSurface />);

    fireEvent.click(screen.getByTestId('settings-nav-credits'));
    expect(screen.getByTestId('credits-settings')).toBeInTheDocument();

    const input = searchInput();
    input.focus();
    expect(input).toHaveFocus();

    // Passive auto-activation: a query matching Companion activates it with NO
    // focus request (R-2.4 / Q-15).
    fireEvent.change(input, { target: { value: 'companion' } });
    expect(screen.getByTestId('companion-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('credits-settings')).toBeNull();
    expect(document.activeElement).toBe(input);

    act(() => {
      companionMockState.setReady(true);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Companion' })).toBeInTheDocument();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const readyHeading = screen.getByRole('heading', { level: 2, name: 'Companion' });
    expect(readyHeading).not.toHaveFocus();
    expect(readyHeading).not.toHaveAttribute('tabindex');
    expect(input).toHaveFocus();
    expect(document.activeElement).toBe(input);
  });
});

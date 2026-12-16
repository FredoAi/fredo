/**
 * #3470 ST-4 — SettingsSurface grouped shell IA + legacy-discovery seam.
 *
 * Covers the grouped shell wiring in `SettingsSurface.tsx`:
 *  - R-1.1/R-1.2/R-3.4 static IA: the `<nav aria-label="Settings sections">`
 *    renders the five plain-text group labels in order with the nine static
 *    rows placed in exactly one group each (preserved ids/labels/testids);
 *  - R-1.6/R-3.1 retired/conditional labels: no `Fredo Setup`, no `Applications`
 *    heading, no heading element inside the sidebar;
 *  - QA Q-23/Q-24 registry-stub seam (stubbing `getApplications` and
 *    `dedupeByApplicationId` exactly as the shipped zero-section suite does):
 *    zero discovered contributors, non-contributing features
 *    (`hasSettings === false` with `renderSettings`, `hasSettings === true`
 *    without `renderSettings`), duplicate ids (first-wins), and registry-order
 *    discovered rows under the Applications group's "Application settings"
 *    sub-list — production supplies the live registry;
 *  - R-3.2 discovered pages render `renderSettings()` with a shell-owned `<h2>`;
 *    `theming` stays a direct in-section mount inside Appearance (no nav row).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, cleanup, within } from '@testing-library/react';
import { LuActivity } from 'react-icons/lu';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';

// ── Registry stub (vi.hoisted so the factory can read mutable per-test state) ──
interface RegistryFeature {
  id: string;
  name: string;
  icon?: unknown;
  hasSettings?: boolean;
  renderSettings?: () => unknown;
}

const registryState = vi.hoisted(() => ({
  features: [] as RegistryFeature[],
}));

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

// ── Section stubs — the shell composition is under test, not section internals ──
vi.mock('@/applications/theming', () => ({
  ThemingSettings: () => <div data-testid="theming-settings" />,
}));
vi.mock('@/applications/home', () => ({
  TelemetrySettings: () => <div data-testid="telemetry-settings" />,
  BackgroundSettings: () => <div data-testid="background-settings" />,
}));
vi.mock('@/applications/ingest/IngestAutostartSettings', () => ({
  IngestAutostartSettings: () => <div data-testid="ingest-autostart-settings" />,
}));
vi.mock('@/shared/components/companion/CompanionSettingsPanel', () => ({
  CompanionSettingsPanel: () => <div data-testid="companion-settings" />,
}));
vi.mock('@/applications/settings-app/components/AppPresentationSettings', () => ({
  AppPresentationSettings: () => <div data-testid="app-presentation-settings" />,
}));
vi.mock('@/applications/settings-app/components/InstalledAppsSettings', () => ({
  InstalledAppsSettings: () => <div data-testid="installed-apps-settings" />,
}));
vi.mock('@/applications/settings-app/components/LayoutSettings', () => ({
  LayoutSettings: () => <div data-testid="layout-settings" />,
  LAYOUT_NAV_ID: 'layout',
}));
vi.mock('@/applications/settings-app/components/PostgresSettings', () => ({
  PostgresSettings: () => <div data-testid="postgres-settings" />,
}));
vi.mock('@/applications/settings-app/credits/CreditsSettings', () => ({
  CreditsSettings: () => <div data-testid="credits-settings" />,
}));

import { SettingsSurface } from '../SettingsSurface';

afterEach(cleanup);
beforeEach(() => {
  registryState.features = [];
});

const GROUP_ORDER = ['general', 'companion', 'agent-data', 'applications', 'about'] as const;
const GROUP_LABELS: Record<(typeof GROUP_ORDER)[number], string> = {
  general: 'General',
  companion: 'Companion',
  'agent-data': 'Agent & data',
  applications: 'Applications',
  about: 'About',
};

function sidebar(): HTMLElement {
  return screen.getByTestId('settings-sidebar');
}

/** Group containers (`settings-group-<id>`, not the `-label-` testids) in DOM order. */
function groupContainerTestIds(): string[] {
  return Array.from(sidebar().querySelectorAll<HTMLElement>('[data-testid^="settings-group-"]'))
    .map((node) => node.getAttribute('data-testid')!)
    .filter((testId) => !testId.startsWith('settings-group-label-'));
}

/** Nav-row testids inside one group container, in DOM order. */
function rowsInGroup(groupId: string): string[] {
  const group = screen.getByTestId(`settings-group-${groupId}`);
  return Array.from(group.querySelectorAll<HTMLElement>('[data-testid^="settings-nav-"]')).map(
    (node) => node.getAttribute('data-testid')!,
  );
}

function makeContributor(
  id: string,
  name: string,
  testId: string,
): RegistryFeature {
  return {
    id,
    name,
    icon: LuActivity,
    hasSettings: true,
    renderSettings: () => <div data-testid={testId} />,
  };
}

describe('SettingsSurface — grouped shell IA (R-1.1, R-1.2, R-3.4)', () => {
  it('renders the nav landmark with five plain-text group labels in order and the nine static rows in their groups', () => {
    renderWithChakra(<SettingsSurface />);

    const nav = sidebar();
    expect(nav.tagName).toBe('NAV');
    expect(nav).toHaveAttribute('aria-label', 'Settings sections');

    // Five group containers in catalogue order.
    expect(groupContainerTestIds()).toEqual(GROUP_ORDER.map((id) => `settings-group-${id}`));
    for (const groupId of GROUP_ORDER) {
      const label = screen.getByTestId(`settings-group-label-${groupId}`);
      expect(label).toHaveTextContent(GROUP_LABELS[groupId]);
      expect(label.tagName).not.toMatch(/^H[1-6]$/);
    }

    // The nine static rows sit in exactly one group each, in catalogue order.
    expect(rowsInGroup('general')).toEqual(['settings-nav-appearance', 'settings-nav-layout']);
    expect(rowsInGroup('companion')).toEqual(['settings-nav-companion']);
    expect(rowsInGroup('agent-data')).toEqual([
      'settings-nav-telemetry',
      'settings-nav-ingest',
      'settings-nav-postgres',
    ]);
    expect(rowsInGroup('applications')).toEqual([
      'settings-nav-apps',
      'settings-nav-installed-apps',
    ]);
    expect(rowsInGroup('about')).toEqual(['settings-nav-credits']);

    // Nine static rows total, each once, labels unchanged.
    expect(nav.querySelectorAll('[data-testid^="settings-nav-"]')).toHaveLength(9);
    expect(screen.getByTestId('settings-nav-appearance')).toHaveTextContent('Appearance');
    expect(screen.getByTestId('settings-nav-layout')).toHaveTextContent('Layout');
    expect(screen.getByTestId('settings-nav-companion')).toHaveTextContent('Companion');
    expect(screen.getByTestId('settings-nav-telemetry')).toHaveTextContent('Telemetry');
    expect(screen.getByTestId('settings-nav-ingest')).toHaveTextContent('Background capture');
    expect(screen.getByTestId('settings-nav-postgres')).toHaveTextContent('Database');
    expect(screen.getByTestId('settings-nav-apps')).toHaveTextContent('Apps');
    expect(screen.getByTestId('settings-nav-installed-apps')).toHaveTextContent(
      'Installed applications',
    );
    expect(screen.getByTestId('settings-nav-credits')).toHaveTextContent('Credits');

    // Default section is Companion with a single aria-current row.
    expect(screen.getByTestId('settings-nav-companion')).toHaveAttribute('aria-current', 'page');
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(screen.getByTestId('companion-settings')).toBeInTheDocument();
  });

  it('retires Fredo Setup and the Applications heading: no heading element exists inside the sidebar', () => {
    registryState.features = [makeContributor('terminal', 'Terminal', 'terminal-settings')];
    renderWithChakra(<SettingsSurface />);

    const nav = sidebar();
    expect(within(nav).queryByText('Fredo Setup')).toBeNull();
    expect(screen.queryByTestId('settings-nav-plugin-setup')).toBeNull();
    // The old flat sidebar's "Settings" H2 and the "Applications" header are gone.
    expect(nav.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(0);
    const applicationsLabel = screen.getByTestId('settings-group-label-applications');
    expect(applicationsLabel).toHaveTextContent('Applications');
    expect(applicationsLabel.tagName).not.toMatch(/^H[1-6]$/);
  });
});

describe('SettingsSurface — registry-stub seam (Q-23, Q-24)', () => {
  it('Q-24 zero discovered contributors: no sub-list label, no discovered rows, five groups and nine static rows', () => {
    registryState.features = [];
    renderWithChakra(<SettingsSurface />);

    expect(screen.queryByTestId('settings-app-settings-sublist')).toBeNull();
    expect(screen.queryByTestId('settings-nav-terminal')).toBeNull();
    expect(screen.queryByTestId('settings-nav-database-client')).toBeNull();

    expect(groupContainerTestIds()).toEqual(GROUP_ORDER.map((id) => `settings-group-${id}`));
    for (const groupId of GROUP_ORDER) {
      expect(screen.getByTestId(`settings-group-label-${groupId}`)).toHaveTextContent(
        GROUP_LABELS[groupId],
      );
    }
    expect(sidebar().querySelectorAll('[data-testid^="settings-nav-"]')).toHaveLength(9);
    expect(rowsInGroup('applications')).toEqual(['settings-nav-apps', 'settings-nav-installed-apps']);
  });

  it('Q-24 non-contributing features only: hasSettings=false with renderSettings and hasSettings=true without renderSettings produce no rows', () => {
    registryState.features = [
      // Theming-shaped: hasSettings=false, renderSettings present — never discovered.
      {
        id: 'theming',
        name: 'Theming',
        hasSettings: false,
        renderSettings: () => <div data-testid="theming-discovered" />,
      },
      // hasSettings=true but no renderSettings — never a row.
      { id: 'broken', name: 'Broken', hasSettings: true },
    ];
    renderWithChakra(<SettingsSurface />);

    expect(screen.queryByTestId('settings-app-settings-sublist')).toBeNull();
    expect(screen.queryByTestId('settings-nav-theming')).toBeNull();
    expect(screen.queryByTestId('settings-nav-broken')).toBeNull();
    expect(sidebar().querySelectorAll('[data-testid^="settings-nav-"]')).toHaveLength(9);
    expect(rowsInGroup('applications')).toEqual(['settings-nav-apps', 'settings-nav-installed-apps']);
    expect(groupContainerTestIds()).toHaveLength(5);
  });

  it('Q-23 predicate filter: only hasSettings===true with a renderSettings function contribute, in registry order', () => {
    registryState.features = [
      makeContributor('database-client', 'SQL Studio', 'database-client-settings'),
      {
        id: 'theming',
        name: 'Theming',
        hasSettings: false,
        renderSettings: () => <div data-testid="theming-discovered" />,
      },
      { id: 'broken', name: 'Broken', hasSettings: true },
      makeContributor('terminal', 'Terminal', 'terminal-settings'),
    ];
    renderWithChakra(<SettingsSurface />);

    // Static Applications rows strictly precede the "Application settings" sub-list,
    // which precedes the discovered rows in registry order.
    expect(rowsInGroup('applications')).toEqual([
      'settings-nav-apps',
      'settings-nav-installed-apps',
      'settings-nav-database-client',
      'settings-nav-terminal',
    ]);
    const applicationsGroup = screen.getByTestId('settings-group-applications');
    const sublist = screen.getByTestId('settings-app-settings-sublist');
    expect(sublist).toHaveTextContent('Application settings');
    expect(applicationsGroup).toContainElement(sublist);
    expect(
      screen
        .getByTestId('settings-nav-installed-apps')
        .compareDocumentPosition(sublist) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      sublist.compareDocumentPosition(screen.getByTestId('settings-nav-database-client')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByTestId('settings-nav-database-client')).toHaveTextContent('SQL Studio');
    expect(screen.getByTestId('settings-nav-terminal')).toHaveTextContent('Terminal');

    // Non-contributors never produce a row.
    expect(screen.queryByTestId('settings-nav-theming')).toBeNull();
    expect(screen.queryByTestId('settings-nav-broken')).toBeNull();
  });

  it('Q-23 first-wins dedupe: a duplicate feature id yields ONE row, labelled by the first registration', () => {
    registryState.features = [
      makeContributor('terminal', 'Terminal', 'terminal-settings'),
      makeContributor('terminal', 'Terminal duplicate', 'terminal-duplicate-settings'),
      makeContributor('database-client', 'SQL Studio', 'database-client-settings'),
    ];
    renderWithChakra(<SettingsSurface />);

    // Dedupe first-wins: exactly one terminal row, in registry order.
    expect(screen.getAllByTestId('settings-nav-terminal')).toHaveLength(1);
    expect(screen.getByTestId('settings-nav-terminal')).toHaveTextContent('Terminal');
    expect(screen.getByTestId('settings-nav-terminal')).not.toHaveTextContent('duplicate');
    expect(rowsInGroup('applications')).toEqual([
      'settings-nav-apps',
      'settings-nav-installed-apps',
      'settings-nav-terminal',
      'settings-nav-database-client',
    ]);
    // Selecting the deduped row renders the FIRST feature's settings output.
    fireEvent.click(screen.getByTestId('settings-nav-terminal'));
    expect(screen.getByTestId('terminal-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('terminal-duplicate-settings')).toBeNull();
  });

  it('R-3.2 discovered rows mount renderSettings() with a shell-owned heading naming the feature', () => {
    registryState.features = [
      makeContributor('database-client', 'SQL Studio', 'database-client-settings'),
      makeContributor('terminal', 'Terminal', 'terminal-settings'),
    ];
    renderWithChakra(<SettingsSurface />);

    fireEvent.click(screen.getByTestId('settings-nav-terminal'));
    expect(screen.getByTestId('terminal-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
    const terminalHeading = screen.getByTestId('settings-section-heading');
    expect(terminalHeading.tagName).toBe('H2');
    expect(terminalHeading).toHaveTextContent('Terminal');
    expect(screen.getByTestId('settings-section-region')).toHaveAttribute(
      'aria-labelledby',
      'terminal-section-heading',
    );

    fireEvent.click(screen.getByTestId('settings-nav-database-client'));
    expect(screen.getByTestId('database-client-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('terminal-settings')).toBeNull();
    expect(screen.getByTestId('settings-section-heading')).toHaveTextContent('SQL Studio');
  });

  it('R-3.2 theming stays a direct in-section mount inside Appearance and never becomes a nav row', () => {
    registryState.features = [
      {
        id: 'theming',
        name: 'Theming',
        icon: LuActivity,
        hasSettings: false,
        renderSettings: () => <div data-testid="theming-discovered" />,
      },
      makeContributor('terminal', 'Terminal', 'terminal-settings'),
    ];
    renderWithChakra(<SettingsSurface />);

    // No nav row for theming; only the genuine contributor is discovered.
    expect(screen.queryByTestId('settings-nav-theming')).toBeNull();
    expect(screen.getByTestId('settings-nav-terminal')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('settings-nav-appearance'));
    // Appearance mounts BackgroundSettings then ThemingSettings in-section; the
    // filtered-out theming feature's renderSettings output never mounts.
    expect(screen.getByTestId('background-settings')).toBeInTheDocument();
    expect(screen.getByTestId('theming-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('theming-discovered')).toBeNull();
    expect(screen.getByTestId('settings-section-heading')).toHaveTextContent('Appearance');
  });
});

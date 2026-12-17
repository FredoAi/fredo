/**
 * #3470 ST-4 — SettingsSurface retention: the nine static sections, the
 * retained component mount map, legacy discovery under Applications, and the
 * retired save plumbing (inverted absence pin, #3487 ST-4).
 *
 * Covers:
 *  - R-3.1 / Q-21 (mount map, stubbed): every nav id mounts its retained
 *    component (`companion` → CompanionSettingsPanel; `appearance` →
 *    BackgroundSettings then ThemingSettings; `telemetry` → TelemetrySettings;
 *    `apps` → AppPresentationSettings; `ingest` → IngestAutostartSettings;
 *    `postgres` → PostgresSettings; `layout` → LayoutSettings via
 *    LAYOUT_NAV_ID; `installed-apps` → InstalledAppsSettings; `credits` →
 *    CreditsSettings), the previous pane unmounts, and the single padded
 *    `settings-section-region` holds the mounted content;
 *  - R-3.2 / Q-22 (structure, stubbed): the legacy
 *    `hasSettings` + `renderSettings()` contributors render as rows under the
 *    Applications group's "Application settings" sub-list after the static
 *    rows, in registry order, and each renders its `renderSettings()` output
 *    under a shell-owned heading;
 *  - R-3.1 / R-1.7 (#3487 ST-4, inverted per G-526): NO Save button and no
 *    save/footer testid node renders on any static or discovered section —
 *    every section applies immediately — plus source pins that the retired
 *    save plumbing is absent from `SettingsSurface.tsx` while the discovery
 *    filter, grouped sidebar, section shell and the
 *    `export const SettingsSurface` non-vacuity guard are kept.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, cleanup, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LuActivity } from 'react-icons/lu';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';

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

// ── Section stubs — one unique root testid per retained component ────────────
vi.mock('@/shared/components/companion/CompanionSettingsPanel', () => ({
  CompanionSettingsPanel: () => <div data-testid="companion-settings-panel" />,
}));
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

const SECTION_MOUNTS = [
  {
    nav: 'settings-nav-companion',
    label: 'Companion',
    heading: 'content',
    roots: ['companion-settings-panel'],
  },
  {
    nav: 'settings-nav-appearance',
    label: 'Appearance',
    heading: 'shell',
    roots: ['background-settings', 'theming-settings'],
  },
  {
    nav: 'settings-nav-telemetry',
    label: 'Telemetry',
    heading: 'shell',
    roots: ['telemetry-settings'],
  },
  {
    nav: 'settings-nav-apps',
    label: 'Apps',
    heading: 'content',
    roots: ['app-presentation-settings'],
  },
  {
    nav: 'settings-nav-ingest',
    label: 'Background capture',
    heading: 'shell',
    roots: ['ingest-autostart-settings'],
  },
  {
    nav: 'settings-nav-postgres',
    label: 'Database',
    heading: 'shell',
    roots: ['postgres-settings'],
  },
  {
    nav: 'settings-nav-layout',
    label: 'Layout',
    heading: 'shell',
    roots: ['layout-settings'],
  },
  {
    nav: 'settings-nav-installed-apps',
    label: 'Installed applications',
    heading: 'content',
    roots: ['installed-apps-settings'],
  },
  {
    nav: 'settings-nav-credits',
    label: 'Credits',
    heading: 'content',
    roots: ['credits-settings'],
  },
] as const;

const ALL_SECTION_ROOTS = SECTION_MOUNTS.flatMap((mount) => mount.roots);

function makeContributor(id: string, name: string, testId: string): RegistryFeature {
  return {
    id,
    name,
    icon: LuActivity,
    hasSettings: true,
    renderSettings: () => <div data-testid={testId} />,
  };
}

describe('SettingsSurface — retained component mount map (R-3.1, Q-21)', () => {
  it.each(SECTION_MOUNTS)(
    '$nav mounts its retained component under the single padded region',
    ({ nav, label, heading, roots }) => {
      renderWithChakra(<SettingsSurface />);

      const row = screen.getByTestId(nav);
      expect(row).toHaveTextContent(label);
      fireEvent.click(row);

      // The retained component mount(s) render inside the one section region.
      const region = screen.getByTestId('settings-section-region');
      expect(screen.getByTestId('settings-section-shell')).toContainElement(region);
      for (const root of roots) {
        expect(screen.getByTestId(root)).toBeInTheDocument();
        expect(region).toContainElement(screen.getByTestId(root));
      }
      // Every other section's retained component is unmounted.
      for (const other of ALL_SECTION_ROOTS) {
        if ((roots as readonly string[]).includes(other)) continue;
        expect(screen.queryByTestId(other)).toBeNull();
      }

      // Exactly one active row, and it is the activated one.
      const sidebar = screen.getByTestId('settings-sidebar');
      expect(sidebar.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
      expect(row).toHaveAttribute('aria-current', 'page');

      // Heading mode: shell-owned h2 for shell-mode sections; none for
      // content-mode sections (the shipped pane owns its h2).
      if (heading === 'shell') {
        const shellHeading = screen.getByTestId('settings-section-heading');
        expect(shellHeading.tagName).toBe('H2');
        expect(shellHeading).toHaveTextContent(label);
        expect(region).toHaveAttribute('aria-labelledby', `${nav.replace('settings-nav-', '')}-section-heading`);
      } else {
        expect(screen.queryByTestId('settings-section-heading')).toBeNull();
        expect(region).toHaveAttribute('aria-label', label);
      }
    },
  );

  it('appearance composes BackgroundSettings then ThemingSettings in that DOM order', () => {
    renderWithChakra(<SettingsSurface />);
    fireEvent.click(screen.getByTestId('settings-nav-appearance'));

    const background = screen.getByTestId('background-settings');
    const theming = screen.getByTestId('theming-settings');
    expect(
      background.compareDocumentPosition(theming) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe('SettingsSurface — legacy discovery under Applications (R-3.2, Q-22 structure)', () => {
  it('renders the discovered rows under the "Application settings" sub-list after the static Applications rows, in registry order', () => {
    registryState.features = [
      makeContributor('database-client', 'SQL Studio', 'discovered-database-client-settings'),
      // theming-shaped non-contributor (hasSettings=false + renderSettings): never a row.
      {
        id: 'theming',
        name: 'Theming',
        hasSettings: false,
        renderSettings: () => <div data-testid="theming-discovered" />,
      },
      makeContributor('terminal', 'Terminal', 'discovered-terminal-settings'),
    ];
    renderWithChakra(<SettingsSurface />);

    const applicationsGroup = screen.getByTestId('settings-group-applications');
    const sublist = within(applicationsGroup).getByTestId('settings-app-settings-sublist');
    expect(sublist).toHaveTextContent('Application settings');
    const staticApplications = within(applicationsGroup).getByTestId('settings-nav-apps');
    const installed = within(applicationsGroup).getByTestId('settings-nav-installed-apps');
    const sqlStudio = within(applicationsGroup).getByTestId('settings-nav-database-client');
    const terminal = within(applicationsGroup).getByTestId('settings-nav-terminal');

    // Order: Apps → Installed applications → sub-list → discovered (registry order).
    expect(
      staticApplications.compareDocumentPosition(installed) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      installed.compareDocumentPosition(sublist) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      sublist.compareDocumentPosition(sqlStudio) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      sqlStudio.compareDocumentPosition(terminal) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Labels come from the feature names; the non-contributor never appears.
    expect(sqlStudio).toHaveTextContent('SQL Studio');
    expect(terminal).toHaveTextContent('Terminal');
    expect(screen.queryByTestId('settings-nav-theming')).toBeNull();
    expect(screen.getAllByTestId(/^settings-nav-database-client$/)).toHaveLength(1);
    expect(screen.getAllByTestId(/^settings-nav-terminal$/)).toHaveLength(1);
    // Discovered rows live only under the Applications group.
    expect(screen.getByTestId('settings-group-about')).not.toContainElement(terminal);

    // Each discovered row renders its renderSettings() output under a shell heading.
    fireEvent.click(terminal);
    expect(screen.getByTestId('discovered-terminal-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings-panel')).toBeNull();
    expect(screen.getByTestId('settings-section-heading')).toHaveTextContent('Terminal');

    fireEvent.click(sqlStudio);
    expect(screen.getByTestId('discovered-database-client-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('discovered-terminal-settings')).toBeNull();
    expect(screen.getByTestId('settings-section-heading')).toHaveTextContent('SQL Studio');
  });
});

describe('SettingsSurface — no save action or footer (R-3.1 / R-1.7, #3487 ST-4; inverted per G-526)', () => {
  it('renders no Save button and no save/footer testid node on any static or discovered section', () => {
    registryState.features = [
      makeContributor('database-client', 'SQL Studio', 'discovered-database-client-settings'),
      makeContributor('terminal', 'Terminal', 'discovered-terminal-settings'),
    ];
    const { container } = renderWithChakra(<SettingsSurface />);

    const countSaveChrome = () => {
      const saveButtons = screen
        .queryAllByRole('button')
        .filter((button) => (button.textContent ?? '').replace(/\s+/g, ' ').trim() === 'Save');
      const saveNodes = container.querySelectorAll('[data-testid*="save"], [data-testid*="footer"]');
      return { saveButtons: saveButtons.length, saveNodes: saveNodes.length };
    };

    // The shell renders (non-vacuity: the sidebar rows are present).
    expect(screen.getByTestId('settings-sidebar')).toBeInTheDocument();

    // Default Companion section: no save chrome.
    expect(countSaveChrome()).toEqual({ saveButtons: 0, saveNodes: 0 });

    // All nine static sections: no save chrome.
    for (const { nav } of SECTION_MOUNTS) {
      fireEvent.click(screen.getByTestId(nav));
      expect(
        countSaveChrome(),
        `${nav} unexpectedly rendered save chrome`,
      ).toEqual({ saveButtons: 0, saveNodes: 0 });
    }

    // Discovered application-settings contributors apply immediately — the
    // retired save footer must not render for them either.
    fireEvent.click(screen.getByTestId('settings-nav-terminal'));
    expect(screen.getByTestId('discovered-terminal-settings')).toBeInTheDocument();
    expect(countSaveChrome()).toEqual({ saveButtons: 0, saveNodes: 0 });

    fireEvent.click(screen.getByTestId('settings-nav-database-client'));
    expect(screen.getByTestId('discovered-database-client-settings')).toBeInTheDocument();
    expect(countSaveChrome()).toEqual({ saveButtons: 0, saveNodes: 0 });
  });

  it('keeps the retired save plumbing out of SettingsSurface.tsx and retains the shell construction sites', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/applications/settings-app/components/SettingsSurface.tsx'),
      'utf8',
    );

    // 1. Inverted pin (G-526): the retired save plumbing is ABSENT from the shell.
    expect(source).not.toContain('SaveFooter');
    expect(source).not.toContain('SettingsSaveProvider');
    expect(source).not.toContain('useSettingsSave');
    expect(source).not.toContain('SettingsSaveContext');
    // 2. The legacy discovery filter is unchanged.
    expect(source).toContain('dedupeByApplicationId(getApplications()).filter(');
    expect(source).toContain('(f) => f.hasSettings && typeof f.renderSettings === \'function\'');
    // 3. The grouped shell is wired through the created modules.
    expect(source).toContain('<SettingsSidebar');
    expect(source).toContain('<SettingsSectionShell');
    // 4. The old flat row component and the per-section padding wrappers are gone
    //    (the section shell owns the single padded pane).
    expect(source).not.toContain('NavItem');
    expect(source).not.toMatch(/<Box[^>]*\bp=\{/);
    expect(source).not.toContain('thinScrollbar');
    expect(source).not.toContain('transition=');
    // Non-vacuity: the file is the real component.
    expect(source).toContain('export const SettingsSurface');
  });
});

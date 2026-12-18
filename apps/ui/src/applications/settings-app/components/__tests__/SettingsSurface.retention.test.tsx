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
 *  - R-3.2 / Q-22 (structure, stubbed): the section contributions render as
 *    rows under the Applications group's "Application settings" sub-list after
 *    the static rows, in resolver order, and each renders its `render()` output
 *    under a shell-owned heading; the theming contribution is in-section under
 *    Appearance after BackgroundSettings;
 *  - R-3.1 / R-1.7 (#3487 ST-4, inverted per G-526): NO Save button and no
 *    save/footer testid node renders on any static or discovered section —
 *    every section applies immediately — plus source pins that the retired
 *    save plumbing is absent from `SettingsSurface.tsx` while the contribution
 *    resolver wiring, grouped sidebar, section shell and the
 *    `export const SettingsSurface` non-vacuity guard are kept.
 *
 * #3489 ST-5 re-cut: fixtures declare `settingsContribution` descriptors and the
 * retired legacy discovery filter source pin is replaced by the resolver wiring
 * pin (the retired filter and the direct theming mount are asserted absent).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, cleanup, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LuActivity } from 'react-icons/lu';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { SETTINGS_SECTIONS } from '../../settingsCatalog';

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
    roots: ['background-settings'],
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

function makeContributor(
  id: string,
  name: string,
  testId: string,
  contributionId = `${id}.panel`,
  order = 0,
): RegistryFeature {
  return {
    id,
    name,
    icon: LuActivity,
    hasSettings: false,
    settingsContribution: {
      id: contributionId,
      title: name,
      group: 'applications',
      placement: 'section',
      order,
      keywords: [],
      saveSemantics: 'immediate',
      render: () => <div data-testid={testId} />,
    },
  };
}

function makeThemingContribution(): RegistryFeature {
  return {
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
      keywords: ['theme', 'accent'],
      saveSemantics: 'immediate',
      render: () => <div data-testid="theming-settings" />,
    },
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

  it('appearance composes BackgroundSettings then the in-section theming contribution in that DOM order', () => {
    registryState.features = [makeThemingContribution()];
    renderWithChakra(<SettingsSurface />);
    fireEvent.click(screen.getByTestId('settings-nav-appearance'));

    const background = screen.getByTestId('background-settings');
    const themingWrapper = screen.getByTestId('settings-contribution-theming.appearance');
    expect(themingWrapper).toHaveAttribute('data-placement', 'in-section');
    expect(themingWrapper).toContainElement(screen.getByTestId('theming-settings'));
    expect(
      background.compareDocumentPosition(themingWrapper) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe('SettingsSurface — section contributions under Applications (R-3.2, Q-22 structure)', () => {
  it('renders the section contributions under the "Application settings" sub-list after the static Applications rows, in resolver order', () => {
    registryState.features = [
      makeContributor('database-client', 'SQL Studio', 'discovered-database-client-settings', 'database-client.preferences', 0),
      // in-section theming contribution (targets appearance): never a nav row.
      makeThemingContribution(),
      makeContributor('terminal', 'Terminal', 'discovered-terminal-settings', 'terminal.defaults', 1),
    ];
    renderWithChakra(<SettingsSurface />);

    const applicationsGroup = screen.getByTestId('settings-group-applications');
    const sublist = within(applicationsGroup).getByTestId('settings-app-settings-sublist');
    expect(sublist).toHaveTextContent('Application settings');
    const staticApplications = within(applicationsGroup).getByTestId('settings-nav-apps');
    const installed = within(applicationsGroup).getByTestId('settings-nav-installed-apps');
    const sqlStudio = within(applicationsGroup).getByTestId('settings-nav-database-client.preferences');
    const terminal = within(applicationsGroup).getByTestId('settings-nav-terminal.defaults');

    // Order: Apps → Installed applications → sub-list → contributions (resolver order).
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

    // Labels come from the contribution titles; the in-section contribution never appears.
    expect(sqlStudio).toHaveTextContent('SQL Studio');
    expect(terminal).toHaveTextContent('Terminal');
    expect(screen.queryByTestId('settings-nav-theming.appearance')).toBeNull();
    expect(screen.getAllByTestId(/^settings-nav-database-client\.preferences$/)).toHaveLength(1);
    expect(screen.getAllByTestId(/^settings-nav-terminal\.defaults$/)).toHaveLength(1);
    // Section contribution rows live only under the Applications group.
    expect(screen.getByTestId('settings-group-about')).not.toContainElement(terminal);

    // Each contribution row renders its render() output under a shell heading.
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
      makeContributor('database-client', 'SQL Studio', 'discovered-database-client-settings', 'database-client.preferences', 0),
      makeContributor('terminal', 'Terminal', 'discovered-terminal-settings', 'terminal.defaults', 1),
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

    // Section contributions apply immediately — the retired save footer must not
    // render for them either.
    fireEvent.click(screen.getByTestId('settings-nav-terminal.defaults'));
    expect(screen.getByTestId('discovered-terminal-settings')).toBeInTheDocument();
    expect(countSaveChrome()).toEqual({ saveButtons: 0, saveNodes: 0 });

    fireEvent.click(screen.getByTestId('settings-nav-database-client.preferences'));
    expect(screen.getByTestId('discovered-database-client-settings')).toBeInTheDocument();
    expect(countSaveChrome()).toEqual({ saveButtons: 0, saveNodes: 0 });
  });

  it('keeps the retired save plumbing out of SettingsSurface.tsx and retains the shell construction sites', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/applications/settings-app/components/SettingsSurface.tsx'),
      'utf8',
    );
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

    // 1. Inverted pin (G-526): the retired save plumbing is ABSENT from the shell.
    expect(code).not.toContain('SaveFooter');
    expect(code).not.toContain('SettingsSaveProvider');
    expect(code).not.toContain('useSettingsSave');
    expect(code).not.toContain('SettingsSaveContext');
    // 2. #3489 ST-5 re-cut: the retired legacy discovery filter and the direct
    //    theming mount are GONE; the shell consumes the contribution resolver.
    expect(code).not.toContain('dedupeByApplicationId');
    expect(code).not.toContain('featureSettingsTabs');
    expect(code).not.toContain('hasSettings');
    expect(code).not.toContain('renderSettings');
    expect(code).not.toContain('ThemingSettings');
    expect(code).toContain('resolveSettingsContributions(getApplications())');
    expect(code).toContain('reportSettingsContributionRefusals');
    expect(code).toContain('toSettingsDiscoveredEntry');
    expect(code).toContain('<SettingsContributionBoundary');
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

// ── #3496 ST-5 — catalogue retention: Appearance + Layout entries are pinned ──

/**
 * X1.1 / X4.1 (#3496, retention-map row 24): the #3496 rewrite of the Appearance
 * and Layout sections must NOT move or rename a single catalogue label or
 * anchor. The five anchors stay byte-identical and continue to resolve on the
 * same control elements (the four Layout anchors ride the CONTROL via
 * `controlTestId` in the rewritten section, but the catalogue side — and
 * therefore this pin — is untouched).
 */
describe('SettingsSurface — catalogue retention, Appearance + Layout entries (X1.1 / X4.1, #3496 ST-5)', () => {
  const APPEARANCE_SETTING_LABELS = [
    { label: 'Desktop Background', anchorTestId: 'desktop-background-chooser' },
    { label: 'Theme Presets' },
    { label: 'Accent Colors' },
    { label: 'Backgrounds' },
    { label: 'Text' },
    { label: 'Status' },
    { label: 'Fonts' },
    { label: 'Reset to theme defaults' },
  ];

  const LAYOUT_SETTING_LABELS = [
    { label: 'Enable layout management', anchorTestId: 'layout-enabled-toggle' },
    { label: 'Active layout', anchorTestId: 'layout-active-select' },
    { label: 'Zone gap', anchorTestId: 'layout-gap-input' },
    { label: 'Activation chord', anchorTestId: 'layout-chord-select' },
    { label: 'Layouts' },
  ];

  it('keeps every Appearance setting label and anchor byte-identical', () => {
    const appearance = SETTINGS_SECTIONS.find((section) => section.id === 'appearance');
    expect(appearance).toBeDefined();
    expect(appearance?.settingLabels).toEqual(APPEARANCE_SETTING_LABELS);
    expect(appearance?.label).toBe('Appearance');
    expect(appearance?.heading).toBe('shell');
  });

  it('keeps every Layout setting label and anchor byte-identical', () => {
    const layout = SETTINGS_SECTIONS.find((section) => section.id === 'layout');
    expect(layout).toBeDefined();
    expect(layout?.settingLabels).toEqual(LAYOUT_SETTING_LABELS);
    expect(layout?.label).toBe('Layout');
    expect(layout?.heading).toBe('shell');
  });

  it('resolves the five Appearance + Layout catalogue anchors in declared order (A1.1 / L1.2 / X1.1)', () => {
    const anchors = SETTINGS_SECTIONS.filter(
      (section) => section.id === 'appearance' || section.id === 'layout',
    ).flatMap((section) =>
      section.settingLabels
        .map((settingLabel) => settingLabel.anchorTestId)
        .filter((anchorTestId): anchorTestId is string => anchorTestId !== undefined),
    );
    expect(anchors).toEqual([
      'desktop-background-chooser',
      'layout-enabled-toggle',
      'layout-active-select',
      'layout-gap-input',
      'layout-chord-select',
    ]);
  });
});

/**
 * #3489 ST-5 — the three migrated shipped contributors (QA row Q-19) and the
 * legacy adapter end-to-end in `SettingsSurface` (R-1.2 / R-3.2 / Q-5).
 *
 * Pins:
 *  - the shipped `database-client`, `terminal` and `theming` singletons declare
 *    the declarative `SettingsContribution` descriptors from the Binding Names
 *    Block verbatim (id, title, group, placement, targetSectionId, order,
 *    keywords sequence, `saveSemantics: 'immediate'`), with `render()` returning
 *    the owning panel component and the owning application's icon;
 *  - the three classes no longer carry a legacy `renderSettings` and their
 *    `hasSettings` is the inherited `false` (the legacy members remain on
 *    `FredoApplicationClass` for other applications);
 *  - resolving the REAL boot registry (`allApplications` → `getApplications()`)
 *    yields exactly 3 entries and 0 refusals; theming is the in-section
 *    `theming.appearance` contribution targeting `appearance` and contributes
 *    no nav row (its title/keywords fold into the static Appearance section);
 *  - a legacy-shaped application (`hasSettings` + `renderSettings()`, no
 *    `settingsContribution`) still renders end-to-end in `SettingsSurface`
 *    through the adapter (`settings-nav-<appId>.settings`, wrapper
 *    `settings-contribution-<appId>.settings`, shell heading = app name),
 *    beside a declarative contribution.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { LuActivity } from 'react-icons/lu';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { getApplications } from '../../applicationRegistry';

// Side-effect barrel: the REAL boot registry (all seven retained applications).
import '../../allApplications';

import { databaseClientFeature } from '../../database-client';
import { DatabaseClientSettings } from '../../database-client/components/DatabaseClientSettings';
import { terminalFeature } from '../../terminal';
import { TerminalSettings } from '../../terminal/components/TerminalSettings';
import { themingFeature } from '../../theming';
import { ThemingSettings } from '../../theming/components/ThemingSettings';
import {
  resolveSettingsContributions,
  toSettingsDiscoveredEntry,
} from '../settingsContributions';
import { searchSettings } from '../settingsCatalog';
import type { FredoApplicationClass } from '../../../shared/classes';

// ── Registry override for the legacy end-to-end fixture ──────────────────────
const registryOverride = vi.hoisted(() => ({ apps: null as null | FredoApplicationClass[] }));

vi.mock('@/applications/applicationRegistry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../applicationRegistry')>();
  return {
    ...actual,
    getApplications: () =>
      (registryOverride.apps ?? actual.getApplications()) as ReturnType<
        typeof actual.getApplications
      >,
  };
});

// ── Section stubs for the SettingsSurface end-to-end render ──────────────────
// (This file is a `.ts` spec per the plan's Files list — stubs use createElement.)
vi.mock('@/applications/home', () => ({
  TelemetrySettings: () => React.createElement('div', { 'data-testid': 'telemetry-settings' }),
  BackgroundSettings: () => React.createElement('div', { 'data-testid': 'background-settings' }),
}));
vi.mock('@/applications/ingest/IngestAutostartSettings', () => ({
  IngestAutostartSettings: () =>
    React.createElement('div', { 'data-testid': 'ingest-autostart-settings' }),
}));
vi.mock('@/shared/components/companion/CompanionSettingsPanel', () => ({
  CompanionSettingsPanel: () =>
    React.createElement('div', { 'data-testid': 'companion-settings' }),
}));
vi.mock('@/applications/settings-app/components/AppPresentationSettings', () => ({
  AppPresentationSettings: () =>
    React.createElement('div', { 'data-testid': 'app-presentation-settings' }),
}));
vi.mock('@/applications/settings-app/components/InstalledAppsSettings', () => ({
  InstalledAppsSettings: () =>
    React.createElement('div', { 'data-testid': 'installed-apps-settings' }),
}));
vi.mock('@/applications/settings-app/components/LayoutSettings', () => ({
  LayoutSettings: () => React.createElement('div', { 'data-testid': 'layout-settings' }),
  LAYOUT_NAV_ID: 'layout',
}));
vi.mock('@/applications/settings-app/components/PostgresSettings', () => ({
  PostgresSettings: () => React.createElement('div', { 'data-testid': 'postgres-settings' }),
}));
vi.mock('@/applications/settings-app/credits/CreditsSettings', () => ({
  CreditsSettings: () => React.createElement('div', { 'data-testid': 'credits-settings' }),
}));

import { SettingsSurface } from '../components/SettingsSurface';

afterEach(() => {
  cleanup();
  registryOverride.apps = null;
});

beforeEach(() => {
  registryOverride.apps = null;
});

// ── The three shipped descriptors (Binding Names Block verbatim) ─────────────

describe('#3489 ST-5 — the three migrated descriptors (R-3.2, Q-19)', () => {
  it('database-client declares database-client.preferences verbatim and renders DatabaseClientSettings', () => {
    const descriptor = databaseClientFeature.settingsContribution;
    expect(descriptor).toBeDefined();
    expect({
      id: descriptor!.id,
      title: descriptor!.title,
      group: descriptor!.group,
      placement: descriptor!.placement,
      order: descriptor!.order,
      keywords: [...descriptor!.keywords],
      saveSemantics: descriptor!.saveSemantics,
    }).toEqual({
      id: 'database-client.preferences',
      title: 'SQL Studio',
      group: 'applications',
      placement: 'section',
      order: 0,
      keywords: ['sql', 'database', 'query', 'row limit', 'page size', 'destructive'],
      saveSemantics: 'immediate',
    });
    expect('targetSectionId' in descriptor!).toBe(false);
    const element = descriptor!.render();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.type).toBe(DatabaseClientSettings);
  });

  it('terminal declares terminal.defaults verbatim and renders TerminalSettings', () => {
    const descriptor = terminalFeature.settingsContribution;
    expect(descriptor).toBeDefined();
    expect({
      id: descriptor!.id,
      title: descriptor!.title,
      group: descriptor!.group,
      placement: descriptor!.placement,
      order: descriptor!.order,
      keywords: [...descriptor!.keywords],
      saveSemantics: descriptor!.saveSemantics,
    }).toEqual({
      id: 'terminal.defaults',
      title: 'Terminal',
      group: 'applications',
      placement: 'section',
      order: 1,
      keywords: ['session', 'shell', 'working directory', 'terminal default', 'pty'],
      saveSemantics: 'immediate',
    });
    expect('targetSectionId' in descriptor!).toBe(false);
    const element = descriptor!.render();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.type).toBe(TerminalSettings);
  });

  it('theming declares theming.appearance in-section targeting appearance verbatim and renders ThemingSettings', () => {
    const descriptor = themingFeature.settingsContribution;
    expect(descriptor).toBeDefined();
    expect({
      id: descriptor!.id,
      title: descriptor!.title,
      group: descriptor!.group,
      placement: descriptor!.placement,
      targetSectionId: descriptor!.targetSectionId,
      order: descriptor!.order,
      keywords: [...descriptor!.keywords],
      saveSemantics: descriptor!.saveSemantics,
    }).toEqual({
      id: 'theming.appearance',
      title: 'Theming',
      group: 'general',
      placement: 'in-section',
      targetSectionId: 'appearance',
      order: 0,
      keywords: ['theme', 'themes', 'accent', 'font', 'preset', 'colour', 'color'],
      saveSemantics: 'immediate',
    });
    const element = descriptor!.render();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.type).toBe(ThemingSettings);
  });

  it('the three classes no longer declare the legacy renderSettings and keep hasSettings false', () => {
    for (const feature of [databaseClientFeature, terminalFeature, themingFeature]) {
      expect(feature.hasSettings, feature.id).toBe(false);
      expect(feature.renderSettings, feature.id).toBeUndefined();
      expect(feature.settingsContribution, feature.id).toBeDefined();
    }
    // The legacy members remain on the base class for other applications.
    expect('hasSettings' in databaseClientFeature).toBe(true);
  });
});

// ── Real boot registry resolution ────────────────────────────────────────────

describe('#3489 ST-5 — real registry resolution (R-1.1, Q-19)', () => {
  it('resolves the real boot registry to exactly the three migrated entries and zero refusals', () => {
    const registry = resolveSettingsContributions(getApplications());
    expect(registry.refusals).toEqual([]);
    expect(registry.entries.map((entry) => entry.id)).toEqual([
      'theming.appearance',
      'database-client.preferences',
      'terminal.defaults',
    ]);
    for (const entry of registry.entries) {
      expect(entry.legacy, entry.id).toBe(false);
      expect(entry.testId, entry.id).toBe(`settings-nav-${entry.id}`);
    }
  });

  it('carries the owning application icon and the panel render output for each entry', () => {
    const registry = resolveSettingsContributions(getApplications());
    const byId = new Map(registry.entries.map((entry) => [entry.id, entry]));

    expect(byId.get('database-client.preferences')!.icon).toBe(databaseClientFeature.icon);
    expect(byId.get('terminal.defaults')!.icon).toBe(terminalFeature.icon);
    expect(byId.get('theming.appearance')!.icon).toBe(themingFeature.icon);

    expect(byId.get('database-client.preferences')!.render().type).toBe(DatabaseClientSettings);
    expect(byId.get('terminal.defaults')!.render().type).toBe(TerminalSettings);
    expect(byId.get('theming.appearance')!.render().type).toBe(ThemingSettings);
  });

  it('theming is the in-section contribution under Appearance with no nav row; its keywords fold into the static section', () => {
    const registry = resolveSettingsContributions(getApplications());
    const theming = registry.entries.find((entry) => entry.id === 'theming.appearance')!;
    expect(theming.placement).toBe('in-section');
    expect(theming.targetSectionId).toBe('appearance');

    const discovered = registry.entries.map(toSettingsDiscoveredEntry);
    // Section-placement entries only (what SettingsSidebar receives): no theming row.
    const sectionEntries = discovered.filter((entry) => entry.placement === 'section');
    expect(sectionEntries.map((entry) => entry.id)).toEqual([
      'database-client.preferences',
      'terminal.defaults',
    ]);

    const accent = searchSettings('accent', discovered);
    expect(accent.matches.map((match) => match.sectionId)).toEqual(['appearance']);
    expect(accent.matches.some((match) => match.sectionId === 'theming.appearance')).toBe(false);
    expect(searchSettings('Theming', discovered).matches.map((match) => match.sectionId)).toEqual([
      'appearance',
    ]);
  });
});

// ── Legacy adapter end-to-end in SettingsSurface (Q-5) ───────────────────────

describe('#3489 ST-5 — legacy adapter end-to-end in SettingsSurface (R-1.2, Q-5)', () => {
  function legacyFixture(): FredoApplicationClass[] {
    return [
      {
        id: 'legacyapp',
        name: 'Legacy App',
        icon: LuActivity,
        hasSettings: true,
        renderSettings: () =>
          React.createElement('div', { 'data-testid': 'legacy-settings-panel' }),
      } as unknown as FredoApplicationClass,
      {
        id: 'modernapp',
        name: 'Modern App',
        icon: LuActivity,
        hasSettings: false,
        settingsContribution: {
          id: 'modernapp.panel',
          title: 'Modern Panel',
          group: 'applications',
          placement: 'section',
          order: 0,
          keywords: ['modern'],
          saveSemantics: 'immediate',
          render: () =>
            React.createElement('div', { 'data-testid': 'modern-settings-panel' }),
        },
      } as unknown as FredoApplicationClass,
    ];
  }

  it('renders a legacy-shaped app through the adapter under Applications beside a declarative contribution', () => {
    registryOverride.apps = legacyFixture();
    renderWithChakra(React.createElement(SettingsSurface));

    const apps = screen.getByTestId('settings-group-applications');
    const sublist = screen.getByTestId('settings-app-settings-sublist');
    expect(sublist).toHaveTextContent('Application settings');

    // Declarative entry (order 0) precedes the legacy adapter entry (order 100).
    const modernRow = screen.getByTestId('settings-nav-modernapp.panel');
    const legacyRow = screen.getByTestId('settings-nav-legacyapp.settings');
    expect(modernRow).toHaveTextContent('Modern Panel');
    expect(legacyRow).toHaveTextContent('Legacy App');
    expect(sublist.compareDocumentPosition(modernRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(modernRow.compareDocumentPosition(legacyRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(apps).toContainElement(legacyRow);

    // Activating the legacy row mounts its renderSettings() output under a
    // shell heading named by the application, inside the contribution wrapper.
    fireEvent.click(legacyRow);
    const wrapper = screen.getByTestId('settings-contribution-legacyapp.settings');
    expect(wrapper).toHaveAttribute('data-placement', 'section');
    expect(wrapper).toContainElement(screen.getByTestId('legacy-settings-panel'));
    const heading = screen.getByTestId('settings-section-heading');
    expect(heading.tagName).toBe('H2');
    expect(heading).toHaveTextContent('Legacy App');
    expect(screen.queryByTestId('companion-settings')).toBeNull();

    // Activating the declarative row mounts its own render() under its title.
    fireEvent.click(modernRow);
    expect(screen.getByTestId('modern-settings-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('legacy-settings-panel')).toBeNull();
    expect(screen.getByTestId('settings-contribution-modernapp.panel')).toHaveAttribute(
      'data-placement',
      'section',
    );
    expect(screen.getByTestId('settings-section-heading')).toHaveTextContent('Modern Panel');
  });

  it('a hasSettings-only application (no renderSettings) renders no row and no wrapper', () => {
    registryOverride.apps = [
      {
        id: 'brokenapp',
        name: 'Broken App',
        icon: LuActivity,
        hasSettings: true,
      } as unknown as FredoApplicationClass,
    ];
    renderWithChakra(React.createElement(SettingsSurface));

    expect(screen.queryByTestId('settings-nav-brokenapp.settings')).toBeNull();
    expect(screen.queryByTestId('settings-app-settings-sublist')).toBeNull();
    expect(screen.getByTestId('settings-nav-apps')).toBeInTheDocument();
    expect(screen.getByTestId('settings-nav-installed-apps')).toBeInTheDocument();
  });
});

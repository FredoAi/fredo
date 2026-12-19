/**
 * Spec #3147 ST-6 — the third-party apps pane is a STATIC section of the
 * live Settings shell (Spec #3503 ST-4 re-cut the visible label to the class it
 * manages; the `id` and the `settings-nav-installed-apps` hook are unchanged).
 *
 * Static (not a `featureSettingsTab`) is the point: the feature-tab memo is
 * built from the built-in registry, and an installed app must never join it.
 *
 * Spec #3470 ST-4 (Q-39 conversion) — the flat sidebar's "after
 * settings-nav-layout, before the Applications header" ordering is replaced by
 * the grouped IA: the section is the second static row of the
 * Applications group (after Apps), still STATIC and never part of the
 * registry-driven legacy discovery that renders under the "Application
 * settings" sub-list. The DOM-order check is kept with that rationale.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { LuActivity } from 'react-icons/lu';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';

const registryState = vi.hoisted(() => ({
  features: [] as Array<{
    id: string;
    name: string;
    icon?: unknown;
    hasSettings?: boolean;
    renderSettings?: () => unknown;
    settingsContribution?: unknown;
  }>,
}));

vi.mock('@/applications/applicationRegistry', () => ({
  getApplications: () => registryState.features,
  dedupeByApplicationId: (features: Array<{ id: string }>) => features,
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
/**
 * Spec #3503 ST-4 — the addon block's read. A STABLE reference (a fresh object
 * per call would make `useSyncExternalStore` loop) and NOT settled, so the block
 * renders only its Skeleton and claims no condition word (G-475c).
 */
const UNSETTLED_ADDON_READ = { status: null, loading: true, error: null };

vi.mock('@/shared/installed-apps/useInstalledApps', () => ({
  useInstalledAppsStatus: () => ({ entries: [], loading: false, settled: true, error: null }),
  useAddonFolder: () => UNSETTLED_ADDON_READ,
}));
vi.mock('@/shared/installed-apps/store', () => ({
  refreshInstalledApps: vi.fn(async () => {}),
  recordInstalledApp: vi.fn(),
  replaceInstalledApp: vi.fn(),
  forgetInstalledApp: vi.fn(),
  refreshAddonFolder: vi.fn(async () => {}),
  recordAddonFolder: vi.fn(),
  setAddonFolderBusy: vi.fn(),
  setAddonFolderError: vi.fn(),
}));

import { SettingsSurface } from '../SettingsSurface';

afterEach(cleanup);

describe('#3147 ST-6 — third-party apps static section wiring (grouped shell)', () => {
  it('is the second static Applications-group row (after Apps) and opens the pane', () => {
    registryState.features = [];
    renderWithChakra(<SettingsSurface />);

    const nav = screen.getByTestId('settings-nav-installed-apps');
    expect(nav).toHaveTextContent('Third-party apps');

    const applicationsGroup = screen.getByTestId('settings-group-applications');
    const apps = screen.getByTestId('settings-nav-apps');
    expect(applicationsGroup).toContainElement(apps);
    expect(applicationsGroup).toContainElement(nav);

    // Placed AFTER Apps in DOM order (the Applications group's static rows).
    expect(apps.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // ...and BEFORE the "Application settings" sub-list that follows the two
    // static rows when discovered contributors exist (none here).
    expect(within(applicationsGroup).queryByTestId('settings-app-settings-sublist')).toBeNull();

    fireEvent.click(nav);
    expect(screen.getByTestId('installed-apps-pane')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
  });

  it('is NOT a registry feature tab — it renders as a STATIC row with zero registered features', () => {
    registryState.features = [];
    renderWithChakra(<SettingsSurface />);
    // The "Application settings" sub-list only renders when a feature exposes
    // settings; the installed-apps static row is present regardless and lives in
    // the Applications group, not the discovered list.
    expect(screen.queryByTestId('settings-app-settings-sublist')).toBeNull();
    const applicationsGroup = screen.getByTestId('settings-group-applications');
    expect(applicationsGroup).toContainElement(screen.getByTestId('settings-nav-installed-apps'));
  });

  it('stays static (never a contribution) when a registry feature declares a section contribution', () => {
    registryState.features = [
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
          order: 0,
          keywords: [],
          saveSemantics: 'immediate',
          render: () => <div data-testid="terminal-settings" />,
        },
      },
    ];
    renderWithChakra(<SettingsSurface />);

    const applicationsGroup = screen.getByTestId('settings-group-applications');
    const installed = screen.getByTestId('settings-nav-installed-apps');
    const sublist = screen.getByTestId('settings-app-settings-sublist');
    const terminal = screen.getByTestId('settings-nav-terminal.defaults');

    // Static rows precede the sub-list, which precedes the contribution rows.
    expect(installed.compareDocumentPosition(sublist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sublist.compareDocumentPosition(terminal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(applicationsGroup).toContainElement(installed);
    expect(applicationsGroup).toContainElement(terminal);
  });
});

/**
 * #2868 ST-1 (G-138) — zero-section affordance for the Settings feature shell.
 *
 * AC-3 / R-3c: the "Application settings" sub-list label must render ONLY when
 * at least one registered feature exposes a settings section (`hasSettings` +
 * `renderSettings`). The shipped app always has ≥1 discovered section live
 * (G-138), so this unreachable empty state is exercised here by stubbing the
 * registry: no feature exposes settings → the static sections still render and
 * NO "Application settings" label appears.
 *
 * Spec #3468 ST-2 — the retired `Fredo Setup` static section is absent.
 *
 * Spec #3470 ST-4 (Q-39 conversion of the #2868 shell suite) — the grouped
 * `SettingsSidebar` renders the group label "Companion" (plain text) beside the
 * "Companion" nav row, and the Applications group label is always present, so
 * the old `getByText('Companion')` / `queryByText('Applications')` selectors are
 * converted to role/testid selectors: nav rows are addressed by role/testid
 * (`settings-nav-*`) and the conditional label is addressed as
 * `settings-app-settings-sublist` ("Application settings"). No assertion is
 * dropped or weakened.
 *
 * The section children are stubbed so the assertion targets the shell's
 * grouping logic (not section internals). This does NOT weaken any section
 * contract — those are owned by their own suites.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, cleanup, within } from '@testing-library/react';
import { LuActivity } from 'react-icons/lu';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';

// ── Registry stub (vi.hoisted so the factory can read mutable per-test state) ──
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

// ── Section stubs — the shell must compile the composition, not the sections ──
vi.mock('@/applications/home', () => ({
  TelemetrySettings: () => <div data-testid="telemetry-settings" />,
  BackgroundSettings: () => <div data-testid="background-settings" />,
}));
vi.mock('@/shared/components/companion/CompanionSettingsPanel', () => ({
  CompanionSettingsPanel: () => <div data-testid="companion-settings" />,
}));

import { SettingsSurface } from '../SettingsSurface';

afterEach(cleanup);

beforeEach(() => {
  registryState.features = [];
});

describe('#2868 ST-1 — SettingsSurface zero-section affordance (AC-3 / R-3c)', () => {
  it('renders the nine static rows and NO "Application settings" sub-list label when no feature exposes settings', () => {
    registryState.features = [
      // showable feature WITHOUT settings — must never create a nav item.
      { id: 'mission-monitor', name: 'Mission Monitor' },
      // hasSettings but no renderSettings — must never create a nav item.
      { id: 'broken', name: 'Broken', hasSettings: true },
    ];

    renderWithChakra(<SettingsSurface />);

    // The conditional sub-list label is ABSENT (no empty "Application settings" group).
    expect(screen.queryByTestId('settings-app-settings-sublist')).toBeNull();
    // Non-contributing features never produce a nav row.
    expect(screen.queryByTestId('settings-nav-mission-monitor')).toBeNull();
    expect(screen.queryByTestId('settings-nav-broken')).toBeNull();

    // The static rows render regardless (role + testid selectors: the group label
    // "Companion" is plain text, so the row is addressed as a button).
    expect(screen.getByRole('button', { name: 'Companion' })).toHaveAttribute(
      'data-testid',
      'settings-nav-companion',
    );
    expect(screen.getByTestId('settings-nav-appearance')).toHaveTextContent('Appearance');
    expect(screen.getByTestId('settings-nav-telemetry')).toHaveTextContent('Telemetry');
    expect(screen.queryByText('Fredo Setup')).toBeNull();

    // All nine static rows are present in the grouped sidebar.
    expect(
      document.querySelectorAll('[data-testid^="settings-nav-"]'),
    ).toHaveLength(9);

    // Default section is Companion.
    expect(screen.getByTestId('companion-settings')).toBeInTheDocument();
  });

  it('renders the "Application settings" sub-list + one nav item per settings-contributing app (positive control)', () => {
    registryState.features = [
      {
        id: 'wireframe',
        name: 'Wireframe',
        icon: LuActivity,
        hasSettings: false,
        settingsContribution: {
          id: 'wireframe.panel',
          title: 'Wireframe',
          group: 'applications',
          placement: 'section',
          order: 0,
          keywords: [],
          saveSemantics: 'immediate',
          render: () => <div data-testid="wireframe-settings" />,
        },
      },
    ];

    renderWithChakra(<SettingsSurface />);

    // The conditional sub-list label renders inside the Applications group.
    const applicationsGroup = screen.getByTestId('settings-group-applications');
    const sublist = screen.getByTestId('settings-app-settings-sublist');
    expect(sublist).toHaveTextContent('Application settings');
    expect(applicationsGroup).toContainElement(sublist);

    const navButton = screen.getByTestId('settings-nav-wireframe.panel');
    expect(navButton.tagName).toBe('BUTTON');
    expect(navButton).toHaveTextContent('Wireframe');
    expect(applicationsGroup).toContainElement(navButton);
    // The old plain "Applications" header is retired: the group label is a
    // separate plain-text element, never a heading.
    expect(within(applicationsGroup).getByTestId('settings-group-label-applications')).toHaveTextContent(
      'Applications',
    );
    expect(applicationsGroup.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(0);

    fireEvent.click(navButton);
    expect(screen.getByTestId('wireframe-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
  });
});

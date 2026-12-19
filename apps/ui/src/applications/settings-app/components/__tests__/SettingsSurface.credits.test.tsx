/**
 * Spec #3206 ST-3 — the Credits section is a STATIC section of the live Settings
 * shell.
 *
 * QA row F-1a / U-9. The "last" assertion is the discriminating one: inserting
 * the item before `installed-apps` fails it, and the full ordered testid list is
 * printed in the failure message so two empty readings cannot pass (G-469).
 *
 * Spec #3470 ST-4 (Q-39 conversion) — grouped shell: Credits is the About
 * group's only row and the LAST `settings-nav-*` row in the whole sidebar
 * (About is the last group). The retired "before the Applications header"
 * ordering claim is replaced by the grouped-IA claim: the About group follows
 * the Applications group, so Credits still follows the static Applications rows
 * and any discovered app-settings rows rendered under the "Application
 * settings" sub-list.
 *
 * Spec #3471 ST-4 — the pane now renders its section heading through the shared
 * `SettingsSectionHeader` (default `settings-section-title` /
 * `settings-section-description` hooks) and its groups through four
 * `SettingsSectionGroup`s: the synchronous-render pin reads the complete document
 * on the first paint after the click (no `await`/`findBy`) through those hooks.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LuFileText } from 'react-icons/lu';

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
  refreshAddonFolder: vi.fn(async () => {}),
  recordAddonFolder: vi.fn(),
  setAddonFolderBusy: vi.fn(),
  setAddonFolderError: vi.fn(),
}));
vi.mock('@/shared/utils/adapterBridge', () => ({
  adapterBridge: {
    invoke: vi.fn(),
    listen: vi.fn().mockResolvedValue(() => {}),
  },
}));

import { SettingsSurface } from '../SettingsSurface';
import {
  CREDITS_SUBTITLE,
  CREDITS_TITLE,
  canonicalSourceLine,
} from '../../credits/CreditsSettings';
import { CREDITS_SOURCE } from '../../credits/credits.generated';

afterEach(() => {
  cleanup();
  registryState.features = [];
});

function navTestIds(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="settings-nav-"]')).map(
    (node) => node.getAttribute('data-testid')!,
  );
}

describe('#3206 ST-3 — Credits is the last static Settings section', () => {
  it('is the LAST element matching [data-testid^="settings-nav-"] and sits in the About group', () => {
    registryState.features = [];
    renderWithChakra(<SettingsSurface />);

    const ids = navTestIds();
    // Non-vacuity: the list itself is printed, so an empty/blocked read is visible.
    expect(ids.length, `ordered nav testids: ${ids.join(', ')}`).toBe(9);
    expect(ids[ids.length - 1]).toBe('settings-nav-credits');
    expect(screen.getByTestId('settings-nav-credits')).toHaveTextContent('Credits');

    // Credits is the About group's row, and About is the last group.
    const aboutGroup = screen.getByTestId('settings-group-about');
    const credits = screen.getByTestId('settings-nav-credits');
    expect(aboutGroup).toContainElement(credits);
    expect(within(aboutGroup).getByTestId('settings-group-label-about')).toHaveTextContent('About');
    const applicationsGroup = screen.getByTestId('settings-group-applications');
    expect(
      applicationsGroup.compareDocumentPosition(aboutGroup) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // ...and it follows the last Applications-group static row.
    const installed = screen.getByTestId('settings-nav-installed-apps');
    expect(
      installed.compareDocumentPosition(credits) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('stays the last nav row when section contributions render under Applications', () => {
    registryState.features = [
      {
        id: 'wireframe',
        name: 'Wireframe',
        icon: LuFileText,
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

    const credits = screen.getByTestId('settings-nav-credits');
    const applicationsGroup = screen.getByTestId('settings-group-applications');
    const sublist = screen.getByTestId('settings-app-settings-sublist');
    const discovered = screen.getByTestId('settings-nav-wireframe.panel');

    // Applications group (static rows → "Application settings" sub-list →
    // contribution rows) precedes the About group's Credits row.
    expect(applicationsGroup).toContainElement(sublist);
    expect(applicationsGroup).toContainElement(discovered);
    expect(sublist).toHaveTextContent('Application settings');
    expect(
      discovered.compareDocumentPosition(credits) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(navTestIds()[navTestIds().length - 1]).toBe('settings-nav-credits');
  });

  it('opens the pane synchronously on click and unmounts the previously active pane', () => {
    registryState.features = [];
    renderWithChakra(<SettingsSurface />);

    expect(screen.getByTestId('companion-settings')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('settings-nav-credits'));

    expect(screen.getByTestId('credits-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
    // The section is NOT a registry tab and needs no async gate: the first
    // paint after the click already holds the whole document.
    expect(screen.getByRole('heading', { level: 2, name: 'Credits' })).toBeInTheDocument();
    expect(screen.getByTestId('credits-doom-trademark')).toBeInTheDocument();
  });

  it('renders the complete Credits document synchronously through the shared section header (REQ-1.1 / REQ-1.2)', () => {
    registryState.features = [];
    renderWithChakra(<SettingsSurface />);

    // One synchronous click — no `await`, no `findBy`: the first paint after the
    // click already holds every entry, the licence block, the trademark notice
    // and the canonical-source footer.
    fireEvent.click(screen.getByTestId('settings-nav-credits'));

    const pane = screen.getByTestId('credits-settings');
    const testIds = Array.from(pane.querySelectorAll<HTMLElement>('[data-testid]')).map(
      (node) => node.getAttribute('data-testid'),
    );
    // Non-vacuity: a blocked/empty read would print the list.
    expect(testIds.length, `pane testids: ${testIds.join(', ')}`).toBeGreaterThan(0);
    for (const id of ['llama-cpp', 'vulkan', 'ggml', 'neurodoom', 'doom1-wad', 'posable-doomguy']) {
      expect(testIds, `missing credits-entry-${id}`).toContain(`credits-entry-${id}`);
    }
    expect(screen.getByTestId('credits-fredo-licence')).toBeInTheDocument();
    expect(screen.getByTestId('credits-doom-trademark')).toBeInTheDocument();
    expect(pane).toHaveTextContent(canonicalSourceLine(CREDITS_SOURCE.docPath));

    // The pane's first heading is the shared section header's h2 (the shell's
    // content-mode heading), with the shared default testids.
    const firstHeading = pane.querySelector('h2, h3, h4');
    expect(firstHeading?.tagName).toBe('H2');
    expect(firstHeading?.getAttribute('data-testid')).toBe('settings-section-title');
    expect(firstHeading?.textContent).toBe(CREDITS_TITLE);
    const description = pane.querySelector('[data-testid="settings-section-description"]');
    expect(description, 'the shared header description node must render').not.toBeNull();
    expect(description).toHaveTextContent(CREDITS_SUBTITLE);

    // Static content: no loading gate, no empty state, no block error state and
    // no status/alert region in the pane.
    expect(pane.querySelector('[data-testid="settings-loading-skeleton"]')).toBeNull();
    expect(pane.querySelector('[data-testid="settings-empty-state"]')).toBeNull();
    expect(pane.querySelector('[data-testid="settings-error-state"]')).toBeNull();
    expect(within(pane).queryByRole('status')).toBeNull();
    expect(within(pane).queryByRole('alert')).toBeNull();
  });

  it('keeps the heading structure intact inside the shell (h2 → h3 → h4, no skips)', () => {
    registryState.features = [];
    renderWithChakra(<SettingsSurface />);
    fireEvent.click(screen.getByTestId('settings-nav-credits'));

    const pane = screen.getByTestId('credits-settings');
    const levels = Array.from(pane.querySelectorAll('h2, h3, h4')).map((node) =>
      Number(node.tagName.slice(1)),
    );
    expect(levels.length).toBeGreaterThan(0);
    for (let index = 1; index < levels.length; index += 1) {
      // A step may go DOWN any amount (h4 → h3 back to the next group) but a
      // heading may never skip a level on the way in.
      expect(levels[index]! - levels[index - 1]!).toBeLessThanOrEqual(1);
    }
    expect(levels[0]).toBe(2);
  });

  it('re-entering the section always opens collapsed (state dies with the mount)', async () => {
    const user = userEvent.setup();
    registryState.features = [];
    renderWithChakra(<SettingsSurface />);

    fireEvent.click(screen.getByTestId('settings-nav-credits'));
    const trigger = screen.getByTestId('credits-body-fredo-mit');
    await user.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Leave and come back — the shell keys the section provider by section, so
    // the pane remounts and the accordion state is gone by construction.
    fireEvent.click(screen.getByTestId('settings-nav-installed-apps'));
    expect(screen.queryByTestId('credits-settings')).toBeNull();

    fireEvent.click(screen.getByTestId('settings-nav-credits'));
    const reopened = within(screen.getByTestId('credits-settings')).getByTestId(
      'credits-body-fredo-mit',
    );
    expect(reopened.getAttribute('aria-expanded')).toBe('false');
  });
});

/**
 * Spec #3503 ST-4 — the Settings pane's addon-folder block (AC1/AC2; UI/UX
 * Surface 1) and the `origin`-keyed row (AC2's removal route).
 *
 * The harness mocks ONLY the wire (`shared/installed-apps/client`): the store,
 * the `useInstalledAppsStatus`/`useAddonFolder` hooks and the pane are the REAL
 * modules, so the block is driven through the same state machine the app uses —
 * a stubbed `getAddonFolder` settles the real store, and the block renders from
 * it (G-011: feed the live path, not a hand-built row).
 *
 * Pins: every accepted hook (`…-loading`, `-path`, `-choose`, `-clear`, `-state`,
 * `-apps`, `-invalid`, `-conflict`, `-shadowed`); the not-yet-settled node claims
 * NO condition word and NO count (G-475c, R-1.4c); a folder CONDITION renders a
 * plain sentence and never a refusal code; every invalid row renders the
 * FOLDER-context sentence with the frozen code on `data-refusal-code` (R-2.2a /
 * R-2.4a); the conflict row names the id, BOTH folders and the pick (R-3.3); the
 * shadow row names the folder and the frozen code (R-3.5); the two new controls
 * carry explicit 44px floors (A11Y-TARGET-SIZE); and an `origin: 'addon-folder'`
 * row paints no management control and no chip while keeping its data attributes.
 */

import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ChakraProvider, createSystem, defaultBaseConfig } from '@chakra-ui/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { system } from '@/app/theme/system';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import type { AddonFolderStatus, InstalledAppEntry } from '@/shared/installed-apps/types';

const clientMock = vi.hoisted(() => ({
  list: vi.fn(),
  getAddon: vi.fn(),
  setAddon: vi.fn(),
  clearAddon: vi.fn(),
}));

vi.mock('@/shared/installed-apps/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/installed-apps/client')>();
  return {
    ...actual,
    listInstalledApps: (...args: unknown[]) => clientMock.list(...args),
    getAddonFolder: (...args: unknown[]) => clientMock.getAddon(...args),
    setAddonFolder: (...args: unknown[]) => clientMock.setAddon(...args),
    clearAddonFolder: (...args: unknown[]) => clientMock.clearAddon(...args),
  };
});

import {
  ADDON_FOLDER_CHANGE_LABEL,
  ADDON_FOLDER_CHOOSE_LABEL,
  ADDON_FOLDER_CLEAR_LABEL,
  ADDON_FOLDER_CLEARED_LINE,
  ADDON_FOLDER_EMPTY_LINE,
  ADDON_FOLDER_HEADING,
  ADDON_FOLDER_MISSING_LINE,
  ADDON_FOLDER_UNREADABLE_LINE,
  ADDON_FOLDER_UNSET_HELP,
  ADDON_FOLDER_UNSET_LINE,
  ADDON_FOLDER_ZERO_LINE,
  ADDON_ROW_REMOVAL_GUIDANCE,
  INSTALL_BUTTON_LABEL,
  InstalledAppsSettings,
  addonFolderConflictSentence,
  addonFolderCountSentence,
  addonFolderSetSentence,
} from '../InstalledAppsSettings';
import { resetInstalledAppsStoreForTests } from '@/shared/installed-apps/store';
import { folderRefusalCopy } from '@/shared/installed-apps/refusals';

/**
 * The carrier's own source — the owning unit pin for the two #3498 style-only
 * additions (#3503 block carry): the loading skeleton's reduced-motion
 * suppression is a static `_motionReduce={{ animation: 'none' }}` (the same
 * instrument `SettingsSectionStates.test.tsx` uses for its skeleton rows).
 */
const INSTALLED_APPS_SOURCE = readFileSync(
  resolve(process.cwd(), 'src/applications/settings-app/components/InstalledAppsSettings.tsx'),
  'utf8',
);

/**
 * Radius-pin instrument (Spec #3498 ST-2 — the addon block's `borderRadius="md"`
 * style-only addition, mirroring the #3487/#3495 radius-pin pattern).
 *
 * `renderWithChakra`'s bare system carries no radii tokens, so `borderRadius="md"`
 * would compute as the raw token name. This token-only system LIFTS the radii
 * tokens from the app system (`system.token('radii.md')` / `radii.sm`, layers
 * disabled so no recipe is emitted): a `borderRadius="md"` control emits the same
 * `var(--chakra-radii-md)` reference the product `Provider` emits, resolved to
 * `0.375rem` (6 px) — never the stock `var(--chakra-radii-l2)` (4 px).
 */
const radiusPinSystem = createSystem({
  ...defaultBaseConfig,
  disableLayers: true,
  preflight: false,
  globalCss: {},
  theme: {
    tokens: {
      radii: {
        md: { value: system.token('radii.md') as string },
        sm: { value: system.token('radii.sm') as string },
      },
    },
  },
});

/** A settled addon status; `unset` carries NO `path` key (G-413). */
function addonStatus(over: Partial<AddonFolderStatus> = {}): AddonFolderStatus {
  return {
    state: 'unset',
    appCount: 0,
    apps: [],
    invalidFolders: [],
    conflicts: [],
    shadowed: [],
    ...over,
  };
}

function installedEntry(over: Partial<InstalledAppEntry> = {}): InstalledAppEntry {
  return {
    id: 'dev.example.tools',
    displayName: 'Example Tools',
    version: '1.2.0',
    enginesFredo: '^0.1.0',
    installedAt: '2026-01-01T00:00:00Z',
    windowLabel: 'installed-dev.example.tools',
    state: 'working',
    capabilities: { appId: 'dev.example.tools', declared: [], highRisk: [], consented: [] },
    mode: 'released',
    origin: 'installed',
    ...over,
  };
}

beforeEach(() => {
  resetInstalledAppsStoreForTests();
  clientMock.list = vi.fn(async () => []);
  clientMock.getAddon = vi.fn(async () => addonStatus());
  clientMock.setAddon = vi.fn(async () => addonStatus());
  clientMock.clearAddon = vi.fn(async () => addonStatus());
});

afterEach(cleanup);

describe('#3503 ST-4 — the addon-folder block: the first read claims nothing (R-1.4c)', () => {
  it('renders the -loading node and NO condition word and NO count before the first settled read', async () => {
    // A read that never settles — the only world in which this state exists.
    clientMock.getAddon = vi.fn(() => new Promise<AddonFolderStatus>(() => {}));

    renderWithChakra(<InstalledAppsSettings />);

    expect(await screen.findByTestId('settings-addon-folder-loading')).toBeInTheDocument();
    // The path row does not exist yet, so no state claim can be read off it.
    expect(screen.queryByTestId('settings-addon-folder-path')).toBeNull();
    expect(screen.queryByTestId('settings-addon-folder-state')).toBeNull();
    // NO condition word and NO count anywhere in the block (G-475c).
    const block = screen.getByTestId('settings-addon-folder-block');
    for (const word of ['unset', 'missing', 'unreadable', 'empty', 'app folder is readable']) {
      expect(block.textContent).not.toContain(word);
    }
    // …and the shipped surfaces are untouched by the pending read.
    expect(screen.getByTestId('installed-apps-install-button')).toHaveTextContent(INSTALL_BUTTON_LABEL);
    expect(screen.getByTestId('installed-apps-pane')).toBeInTheDocument();
  });
});

describe('#3498 ST-2 — the addon-folder block carried onto the shared section language', () => {
  it('is a SettingsSectionGroup: the block testid plus the h3 heading hook ADDON_FOLDER_HEADING, rendered unconditionally', async () => {
    // Unsettled read — the block still renders (never conditional).
    clientMock.getAddon = vi.fn(() => new Promise<AddonFolderStatus>(() => {}));
    renderWithChakra(<InstalledAppsSettings />);

    const block = await screen.findByTestId('settings-addon-folder-block');
    const heading = within(block).getByTestId('settings-addon-folder-heading');
    expect(heading.tagName).toBe('H3');
    expect(heading).toHaveTextContent(ADDON_FOLDER_HEADING);
    // The loading skeleton is inside the same group.
    expect(within(block).getByTestId('settings-addon-folder-loading')).toBeInTheDocument();
  });

  it('the loading skeleton carries the reduced-motion suppression (_motionReduce animation none)', () => {
    // The ONLY `animation: 'none'` suppression in the carrier is the addon
    // loading skeleton (the two #3498 style-only additions: this one and the
    // buttons' borderRadius="md", pinned on the rendered controls below).
    const suppression = /_motionReduce=\{\{ animation: 'none' \}\}/g;
    expect(INSTALLED_APPS_SOURCE.match(suppression) ?? []).toHaveLength(1);
  });
});

describe('#3503 ST-4 — the addon-folder block: the settled conditions', () => {
  it('unset: the resting line + help, Choose only (nothing to clear)', async () => {
    renderWithChakra(<InstalledAppsSettings />);

    const path = await screen.findByTestId('settings-addon-folder-path');
    expect(path).toHaveTextContent(ADDON_FOLDER_UNSET_LINE);
    expect(path).toHaveTextContent(ADDON_FOLDER_UNSET_HELP);
    expect(screen.getByTestId('settings-addon-folder-choose')).toHaveTextContent(
      ADDON_FOLDER_CHOOSE_LABEL,
    );
    expect(screen.queryByTestId('settings-addon-folder-clear')).toBeNull();
    // An `unset` folder is NOT a condition report.
    expect(screen.queryByTestId('settings-addon-folder-state')).toBeNull();
  });

  it('ok with N apps: the mono path, the count sentence and one -apps row per folder', async () => {
    clientMock.getAddon = vi.fn(async () =>
      addonStatus({
        state: 'ok',
        path: '/addons/apps',
        appCount: 2,
        apps: [
          { id: 'qa-valid', displayName: 'QA Valid', folder: 'qa-valid' },
          { id: 'qa-second', displayName: 'QA Second', folder: 'qa-second' },
        ],
      }),
    );

    renderWithChakra(<InstalledAppsSettings />);

    const path = await screen.findByTestId('settings-addon-folder-path');
    expect(path).toHaveTextContent('/addons/apps');
    expect(path).toHaveTextContent(addonFolderCountSentence(2));
    const rows = screen.getAllByTestId('settings-addon-folder-apps');
    expect(rows).toHaveLength(2);
    // Each row names the display name, the MANIFEST id and the folder.
    expect(rows[0]).toHaveTextContent('QA Valid');
    expect(rows[0]).toHaveTextContent('qa-valid');
    expect(screen.getByTestId('settings-addon-folder-choose')).toHaveTextContent(
      ADDON_FOLDER_CHANGE_LABEL,
    );
    expect(screen.getByTestId('settings-addon-folder-clear')).toHaveTextContent(
      ADDON_FOLDER_CLEAR_LABEL,
    );
  });

  it('ok with ZERO valid apps: the zero sentence (a claim about CONTENT), never a count', async () => {
    clientMock.getAddon = vi.fn(async () =>
      addonStatus({
        state: 'ok',
        path: '/addons/apps',
        appCount: 0,
        invalidFolders: [{ folder: 'broken', code: 'no_manifest', detail: 'no fredo-app.json' }],
      }),
    );

    renderWithChakra(<InstalledAppsSettings />);

    const path = await screen.findByTestId('settings-addon-folder-path');
    expect(path).toHaveTextContent(ADDON_FOLDER_ZERO_LINE);
    // No count sentence: `ok` with 0 apps must never read as a count.
    expect(path.textContent).not.toContain('app folder is readable here');
    expect(screen.getAllByTestId('settings-addon-folder-invalid')).toHaveLength(1);
  });

  it.each([
    ['missing', ADDON_FOLDER_MISSING_LINE],
    ['unreadable', ADDON_FOLDER_UNREADABLE_LINE],
    ['empty', ADDON_FOLDER_EMPTY_LINE],
  ] as const)('%s: the plain condition sentence, no refusal code', async (state, sentence) => {
    clientMock.getAddon = vi.fn(async () => addonStatus({ state, path: '/addons/apps' }));

    renderWithChakra(<InstalledAppsSettings />);

    const condition = await screen.findByTestId('settings-addon-folder-state');
    expect(condition).toHaveTextContent(sentence);
    // A condition is a STATE, never one of the frozen refusal codes.
    expect(condition.getAttribute('data-refusal-code')).toBeNull();
    expect(condition.textContent).not.toMatch(/^[a-z_]+$/);
  });
});

describe('#3503 ST-4 — the block rows: invalid, conflict and shadowed', () => {
  it('an invalid row renders the folder name, the FOLDER sentence and the frozen code', async () => {
    clientMock.getAddon = vi.fn(async () =>
      addonStatus({
        state: 'ok',
        path: '/addons/apps',
        appCount: 0,
        invalidFolders: [
          { folder: 'broken-no-manifest', code: 'no_manifest', detail: 'absent' },
          { folder: 'reserved-path', code: 'reserved_path', detail: 'a __fredo folder' },
        ],
      }),
    );

    renderWithChakra(<InstalledAppsSettings />);

    const rows = await screen.findAllByTestId('settings-addon-folder-invalid');
    expect(rows).toHaveLength(2);
    // The frozen code rides `data-refusal-code` unchanged…
    expect(rows[0]).toHaveAttribute('data-refusal-code', 'no_manifest');
    expect(rows[1]).toHaveAttribute('data-refusal-code', 'reserved_path');
    // …while the SENTENCE is the folder-context override (R-2.4a).
    expect(rows[0]).toHaveTextContent('broken-no-manifest');
    expect(rows[0]).toHaveTextContent(folderRefusalCopy('no_manifest'));
    expect(rows[1]).toHaveTextContent(folderRefusalCopy('reserved_path'));
    // Control: the shipped package sentence is NOT what a folder row reads.
    expect(rows[0].textContent).not.toContain('That package');
    expect(rows[1].textContent).not.toContain('writes to a path reserved for Fredo');
  });

  it('a conflict row names the id, BOTH folders and the picked one (R-3.3)', async () => {
    clientMock.getAddon = vi.fn(async () =>
      addonStatus({
        state: 'ok',
        path: '/addons/apps',
        appCount: 1,
        conflicts: [{ id: 'qa3503-conflict', folders: ['conflict-a', 'conflict-z'], picked: 'conflict-a' }],
      }),
    );

    renderWithChakra(<InstalledAppsSettings />);

    const row = await screen.findByTestId('settings-addon-folder-conflict');
    expect(row).toHaveTextContent('qa3503-conflict');
    expect(row).toHaveTextContent('conflict-a');
    expect(row).toHaveTextContent('conflict-z');
    expect(row).toHaveTextContent(
      addonFolderConflictSentence('qa3503-conflict', ['conflict-a', 'conflict-z'], 'conflict-a'),
    );
    expect(row).toHaveAttribute('data-picked', 'conflict-a');
  });

  it('a shadow row names the folder and the frozen already_installed code (R-3.5)', async () => {
    clientMock.getAddon = vi.fn(async () =>
      addonStatus({
        state: 'ok',
        path: '/addons/apps',
        appCount: 1,
        apps: [{ id: 'qa3147-valid', displayName: 'QA 3147', folder: 'shadowed-by-installed' }],
        shadowed: [
          { id: 'qa3147-valid', folder: 'shadowed-by-installed', code: 'already_installed' },
        ],
      }),
    );

    renderWithChakra(<InstalledAppsSettings />);

    const row = await screen.findByTestId('settings-addon-folder-shadowed');
    expect(row).toHaveAttribute('data-refusal-code', 'already_installed');
    expect(row).toHaveAttribute('data-app-id', 'qa3147-valid');
    expect(row).toHaveTextContent('shadowed-by-installed');
    // The auditable drop: the valid row AND the shadow row render together.
    expect(screen.getAllByTestId('settings-addon-folder-apps')).toHaveLength(1);
  });
});

describe('#3503 ST-4 — the block actions (set / clear)', () => {
  it('Choose runs setAddonFolder and renders the RETURNED status plus the action strip', async () => {
    renderWithChakra(<InstalledAppsSettings />);
    await screen.findByTestId('settings-addon-folder-path');

    clientMock.setAddon = vi.fn(async () => addonStatus({ state: 'ok', path: '/addons/apps', appCount: 0 }));
    fireEvent.click(screen.getByTestId('settings-addon-folder-choose'));

    await waitFor(() => expect(clientMock.setAddon).toHaveBeenCalledWith());
    // The strip reports the ACTION from the RETURNED path.
    const strip = await screen.findByTestId('settings-addon-folder-result');
    expect(strip).toHaveTextContent(addonFolderSetSentence('/addons/apps'));
    // …and the block now reads the returned status (Change + Clear appear).
    expect(screen.getByTestId('settings-addon-folder-choose')).toHaveTextContent(
      ADDON_FOLDER_CHANGE_LABEL,
    );
  });

  it('a DISMISSED picker (the unchanged unset status) claims no success', async () => {
    renderWithChakra(<InstalledAppsSettings />);
    await screen.findByTestId('settings-addon-folder-path');

    clientMock.setAddon = vi.fn(async () => addonStatus());
    fireEvent.click(screen.getByTestId('settings-addon-folder-choose'));

    await waitFor(() => expect(clientMock.setAddon).toHaveBeenCalled());
    // Nothing was set, so nothing is claimed — and the block stays unset.
    await waitFor(() => expect(screen.queryByTestId('settings-addon-folder-result')).toBeNull());
    expect(screen.getByTestId('settings-addon-folder-choose')).toHaveTextContent(
      ADDON_FOLDER_CHOOSE_LABEL,
    );
  });

  it('Clear returns the unset block, states the honest outcome and hands focus to Choose', async () => {
    clientMock.getAddon = vi.fn(async () => addonStatus({ state: 'ok', path: '/addons/apps' }));
    clientMock.clearAddon = vi.fn(async () => addonStatus());

    renderWithChakra(<InstalledAppsSettings />);
    const clear = await screen.findByTestId('settings-addon-folder-clear');

    fireEvent.click(clear);

    await waitFor(() => expect(clientMock.clearAddon).toHaveBeenCalled());
    const strip = await screen.findByTestId('settings-addon-folder-result');
    expect(strip).toHaveTextContent(ADDON_FOLDER_CLEARED_LINE);
    // The Clear control unmounted; focus is handed back to Choose (never <body>).
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('settings-addon-folder-choose')),
    );
    expect(screen.queryByTestId('settings-addon-folder-clear')).toBeNull();
  });

  it('a refused action renders the block\'s OWN refusal and keeps both controls live', async () => {
    clientMock.getAddon = vi.fn(async () => addonStatus({ state: 'ok', path: '/addons/apps' }));
    clientMock.clearAddon = vi.fn(async () => {
      throw { code: 'io_error', detail: 'the write failed' };
    });

    renderWithChakra(<InstalledAppsSettings />);
    const clear = await screen.findByTestId('settings-addon-folder-clear');

    fireEvent.click(clear);

    const refusal = await screen.findByTestId('settings-addon-folder-refusal');
    expect(refusal).toHaveAttribute('data-refusal-code', 'io_error');
    expect(screen.getByTestId('settings-addon-folder-clear')).not.toBeDisabled();
    expect(screen.getByTestId('settings-addon-folder-choose')).not.toBeDisabled();
  });
});

describe('#3503 ST-4 — focus and target size (the three A11Y rows)', () => {
  it('both new controls declare the 44px floor (A11Y-TARGET-SIZE)', async () => {
    clientMock.getAddon = vi.fn(async () => addonStatus({ state: 'ok', path: '/addons/apps' }));
    renderWithChakra(<InstalledAppsSettings />);

    for (const id of ['settings-addon-folder-choose', 'settings-addon-folder-clear']) {
      const control = await screen.findByTestId(id);
      const style = window.getComputedStyle(control);
      expect(style.minHeight, id).toBe('44px');
      expect(style.minWidth, id).toBe('44px');
    }
  });

  it('#3498 ST-2 — both controls carry borderRadius="md" (the md radii token, never the stock l2)', async () => {
    clientMock.getAddon = vi.fn(async () => addonStatus({ state: 'ok', path: '/addons/apps' }));
    render(
      <ChakraProvider value={radiusPinSystem}>
        <InstalledAppsSettings />
      </ChakraProvider>,
    );

    for (const id of ['settings-addon-folder-choose', 'settings-addon-folder-clear']) {
      const control = await screen.findByTestId(id);
      const radius = window.getComputedStyle(control).borderRadius;
      expect(radius, id).toBe('var(--chakra-radii-md)');
      expect(radius, id).not.toContain('l2');
      expect(radius, id).not.toBe('4px');
    }
  });
});

describe('#3503 ST-4 — the origin-keyed row (AC2)', () => {
  it('an addon-folder row paints NO management control and NO chip, keeping its data attributes', async () => {
    clientMock.list = vi.fn(async () => [
      installedEntry({ id: 'qa3503-addon-valid', displayName: 'Addon Valid', origin: 'addon-folder' }),
    ]);

    renderWithChakra(<InstalledAppsSettings />);

    const row = await screen.findByTestId('installed-apps-entry');
    expect(row).toHaveAttribute('data-app-state', 'working');
    expect(row).toHaveAttribute('data-app-mode', 'released');
    // No lifecycle chip, no mode node, no Turn off/Turn on, no Remove.
    expect(screen.queryByTestId('installed-apps-entry-state')).toBeNull();
    expect(screen.queryByTestId('installed-apps-entry-mode')).toBeNull();
    expect(screen.queryByTestId('installed-apps-disable')).toBeNull();
    expect(screen.queryByTestId('installed-apps-enable')).toBeNull();
    expect(screen.queryByTestId('installed-apps-remove')).toBeNull();
    // …and the removal route is stated in words instead.
    expect(screen.getByTestId('installed-apps-entry-addon-guidance')).toHaveTextContent(
      ADDON_ROW_REMOVAL_GUIDANCE,
    );
  });

  it('a REGISTRY row still paints its chip and both controls (the control)', async () => {
    clientMock.list = vi.fn(async () => [
      installedEntry({ id: 'dev.example.tools', displayName: 'Example Tools', origin: 'installed' }),
    ]);

    renderWithChakra(<InstalledAppsSettings />);

    const row = await screen.findByTestId('installed-apps-entry');
    expect(row).toHaveAttribute('data-app-state', 'working');
    expect(screen.getByTestId('installed-apps-entry-state')).toBeInTheDocument();
    expect(screen.getByTestId('installed-apps-disable')).toBeInTheDocument();
    expect(screen.getByTestId('installed-apps-remove')).toBeInTheDocument();
    expect(screen.queryByTestId('installed-apps-entry-addon-guidance')).toBeNull();
  });
});

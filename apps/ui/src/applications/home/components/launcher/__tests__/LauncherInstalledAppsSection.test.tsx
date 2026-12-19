/**
 * Spec #3147 ST-6 — the launcher's installed-apps shelf (UI/UX §3.2).
 *
 * Pins: it renders nothing when empty; it carries the named region + the
 * decorative heading; entries are real buttons named by `displayName` with the
 * `own window` line; activation calls `openInstalledApp(id)`; a refused open
 * renders the launcher alert with `data-refusal-code` and clears on the next
 * attempt; and the query filters on `displayName` only.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import type { InstalledAppEntry } from '@/shared/installed-apps/types';

const storeMock = vi.hoisted(() => ({
  entries: [] as InstalledAppEntry[],
  refresh: vi.fn(),
}));
const clientMock = vi.hoisted(() => ({ open: vi.fn() }));

vi.mock('@/shared/installed-apps/useInstalledApps', () => ({
  useInstalledApps: () => storeMock.entries,
}));
vi.mock('@/shared/installed-apps/store', () => ({
  refreshInstalledApps: () => storeMock.refresh(),
}));
vi.mock('@/shared/installed-apps/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/installed-apps/client')>();
  return { ...actual, openInstalledApp: (...args: unknown[]) => clientMock.open(...args) };
});

import {
  INSTALLED_APPS_HEADING,
  LauncherInstalledAppsSection,
  OWN_WINDOW_LABEL,
  SEND_FREDO_OVER_ACCESSIBLE_NAME,
  SEND_FREDO_OVER_TEXT,
  filterInstalledApps,
} from '../LauncherInstalledAppsSection';
import {
  appInventoryAccessibleName,
  buildAppInventory,
} from '@/shared/app-inventory/appInventory';
import type { AppInventoryEntry } from '@/shared/app-inventory/appInventory';
import { INSTALL_REFUSAL_COPY } from '@/shared/installed-apps/refusals';
import type { InstalledAppOpenOutcome } from '@/shared/installed-apps/types';

/**
 * Spec #3503 ST-3 — the ONE composer takes an inventory entry, so the helper
 * tests below project a listed row through the ONE projection (never a second
 * construction path).
 */
function thirdPartyEntry(row: InstalledAppEntry): AppInventoryEntry {
  return buildAppInventory([], [row])[0];
}

function entry(over: Partial<InstalledAppEntry> = {}): InstalledAppEntry {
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
    ...over,
  };
}

beforeEach(() => {
  storeMock.entries = [];
  storeMock.refresh = vi.fn(async () => {});
  clientMock.open = vi.fn(async () => 'opened' as InstalledAppOpenOutcome);
});

afterEach(cleanup);

describe('#3147 ST-6 — LauncherInstalledAppsSection', () => {
  it('renders NOTHING when there are no installed apps (no heading, no box)', () => {
    const { container } = renderWithChakra(<LauncherInstalledAppsSection query="" />);
    expect(screen.queryByTestId('launcher-installed-apps-section')).toBeNull();
    expect(container.textContent).not.toContain(INSTALLED_APPS_HEADING);
  });

  it('renders the named region and the decorative heading', () => {
    storeMock.entries = [entry()];
    renderWithChakra(<LauncherInstalledAppsSection query="" />);

    const section = screen.getByTestId('launcher-installed-apps-section');
    expect(section).toHaveAttribute('role', 'region');
    // Spec #3503 ST-3 (SWEEP-1): the band holds exactly the third-party class,
    // so both the region name and the heading were re-cut from the retired
    // `Installed apps` spelling.
    expect(section).toHaveAttribute('aria-label', 'Third-party apps');
    expect(section).toHaveTextContent(INSTALLED_APPS_HEADING);
    expect(INSTALLED_APPS_HEADING).toBe('| THIRD-PARTY APPS');
  });

  it('carries the third-party class badge on every entry (R-3.1)', () => {
    storeMock.entries = [entry({ id: 'a', displayName: 'Alpha' })];
    renderWithChakra(<LauncherInstalledAppsSection query="" />);
    expect(screen.getByTestId('app-source-badge-third-party').textContent).toBe('Third-party');
  });

  it('renders one button per entry, named by displayName + its class, with the own-window line', () => {
    storeMock.entries = [entry({ id: 'a', displayName: 'Alpha' }), entry({ id: 'b', displayName: 'Beta' })];
    renderWithChakra(<LauncherInstalledAppsSection query="" />);

    const buttons = screen.getAllByTestId('launcher-installed-app');
    expect(buttons).toHaveLength(2);
    // Spec #3503 ST-3 (R-3.1) — the class rides in the composed accessible name.
    const alpha = screen.getByRole('button', { name: 'Alpha, third-party app' });
    expect(alpha).toHaveAttribute('data-app-id', 'a');
    expect(alpha).toHaveAttribute('type', 'button');
    expect(alpha.textContent).toContain(OWN_WINDOW_LABEL);
    expect(alpha.textContent).toContain('1.2.0');
  });

  it('activation calls openInstalledApp with the entry id', async () => {
    storeMock.entries = [entry({ id: 'dev.example.tools' })];
    renderWithChakra(<LauncherInstalledAppsSection query="" />);

    fireEvent.click(screen.getByTestId('launcher-installed-app'));
    await waitFor(() => expect(clientMock.open).toHaveBeenCalledWith('dev.example.tools'));
  });

  it('is disabled + aria-busy while the open is in flight, cleared when it settles', async () => {
    storeMock.entries = [entry()];
    let release: (() => void) | undefined;
    clientMock.open = vi.fn(
      () =>
        new Promise<InstalledAppOpenOutcome>((resolve) => {
          release = () => resolve('opened');
        }),
    );

    renderWithChakra(<LauncherInstalledAppsSection query="" />);
    const button = screen.getByTestId('launcher-installed-app');

    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(button).toHaveAttribute('aria-busy', 'true');
    // The label survives the busy state (no spinner replaces the name).
    expect(button).toHaveTextContent(entry().displayName);

    release?.();
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(button.getAttribute('aria-busy')).toBeNull();
  });

  it('a refused open renders launcher-installed-app-error with the code, and clears next attempt', async () => {
    storeMock.entries = [entry()];
    clientMock.open = vi
      .fn()
      .mockRejectedValueOnce({ code: 'integrity_mismatch', detail: 'main.js changed' })
      .mockResolvedValueOnce('opened');

    renderWithChakra(<LauncherInstalledAppsSection query="" />);

    fireEvent.click(screen.getByTestId('launcher-installed-app'));

    const alert = await screen.findByTestId('launcher-installed-app-error');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveAttribute('data-refusal-code', 'integrity_mismatch');
    expect(alert).toHaveTextContent(INSTALL_REFUSAL_COPY.integrity_mismatch);

    // Not sticky: the next activation attempt clears it before its own call.
    fireEvent.click(screen.getByTestId('launcher-installed-app'));
    await waitFor(() =>
      expect(screen.queryByTestId('launcher-installed-app-error')).toBeNull(),
    );
  });

  it('#3503 R-2.4b: a vanished FOLDER app renders the folder-context sentence, keyed on the entry\'s origin', async () => {
    storeMock.entries = [
      entry({ id: 'qa3503-addon-valid', displayName: 'Addon Valid', origin: 'addon-folder' }),
    ];
    clientMock.open = vi.fn().mockRejectedValue({ code: 'id_not_installed', detail: 'gone' });

    renderWithChakra(<LauncherInstalledAppsSection query="" />);

    fireEvent.click(screen.getByTestId('launcher-installed-app'));

    const alert = await screen.findByTestId('launcher-installed-app-error');
    // The frozen code rides `data-refusal-code`; the SENTENCE is the folder one.
    expect(alert).toHaveAttribute('data-refusal-code', 'id_not_installed');
    expect(alert).toHaveTextContent('This app\'s folder is not in the addon folder any more.');
    // Control (mandatory, same round): the shipped install-tier sentence is NOT read.
    expect(alert.textContent).not.toContain("That application isn't installed any more.");
  });

  it('#3503 R-2.4b CONTROL: the same vanished id on a REGISTRY entry keeps the shipped sentence', async () => {
    storeMock.entries = [entry({ id: 'dev.example.tools', origin: 'installed' })];
    clientMock.open = vi.fn().mockRejectedValue({ code: 'id_not_installed', detail: 'gone' });

    renderWithChakra(<LauncherInstalledAppsSection query="" />);

    fireEvent.click(screen.getByTestId('launcher-installed-app'));

    const alert = await screen.findByTestId('launcher-installed-app-error');
    expect(alert).toHaveAttribute('data-refusal-code', 'id_not_installed');
    // The keying follows the ENTRY's origin — not the code, and not the surface.
    expect(alert).toHaveTextContent(INSTALL_REFUSAL_COPY.id_not_installed);
    expect(alert.textContent).not.toContain('not in the addon folder any more');
  });

  it('filters on displayName only (case-insensitive substring); an empty result renders nothing', () => {
    const entries = [entry({ id: 'a', displayName: 'Alpha Tool' }), entry({ id: 'b', displayName: 'Beta' })];
    expect(filterInstalledApps(entries, 'alpha')).toHaveLength(1);
    expect(filterInstalledApps(entries, 'BETA')).toHaveLength(1);
    // Matching the ID does NOT match — displayName only. `zzz-id` appears in no
    // displayName, so the id is invisible to the filter.
    expect(filterInstalledApps([entry({ id: 'zzz-id', displayName: 'Readable Name' })], 'zzz-id')).toHaveLength(0);
    expect(filterInstalledApps(entries, '')).toHaveLength(2);

    storeMock.entries = entries;
    renderWithChakra(<LauncherInstalledAppsSection query="nothing-matches" />);
    expect(screen.queryByTestId('launcher-installed-apps-section')).toBeNull();
  });

  it('#3144 — drops a turned-off app, but keeps a FAILING app openable', () => {
    const disabled = entry({ id: 'off', displayName: 'Off App', state: 'disabled' });
    const failing = entry({ id: 'bad', displayName: 'Bad App', state: 'failing' });
    const working = entry({ id: 'ok', displayName: 'Ok App', state: 'working' });

    // The filter drops ONLY `disabled`.
    const filtered = filterInstalledApps([disabled, failing, working], '');
    expect(filtered.map((e) => e.id)).toEqual(['bad', 'ok']);

    // A boot where the ONLY app is turned off renders nothing at all.
    storeMock.entries = [disabled];
    renderWithChakra(<LauncherInstalledAppsSection query="" />);
    expect(screen.queryByTestId('launcher-installed-apps-section')).toBeNull();
  });

  // ── Spec #3241 — S4, the mode on the launcher entry (R-3.4) ───────────────

  it('marks a development entry on BOTH channels: the painted chip and the accessible name', () => {
    storeMock.entries = [
      entry({ id: 'dev', displayName: 'Example Tools', mode: 'development' }),
    ];
    renderWithChakra(<LauncherInstalledAppsSection query="" />);

    const button = screen.getByTestId('launcher-installed-app');
    expect(button).toHaveAttribute('data-app-mode', 'development');

    // The PAINTED channel — the shared badge renders the token for development.
    const chip = screen.getByTestId('launcher-installed-app-mode');
    expect(chip.textContent).toBe('Development');

    // The SPOKEN channel — the entry's `aria-label` MASKS the subtree, so without
    // the composition the painted word would never be announced. Spec #3503 ST-3:
    // the class clause rides FIRST, the development clause THIRD.
    expect(button).toHaveAttribute('aria-label', 'Example Tools, third-party app, development build');
    // And the composed name is what the role query resolves.
    expect(
      screen.getByRole('button', { name: 'Example Tools, third-party app, development build' }),
    ).toBe(button);
  });

  it('leaves a RELEASED entry with NO mode mark, its name carrying only its class', () => {
    storeMock.entries = [entry({ id: 'a', displayName: 'Alpha', mode: 'released' })];
    renderWithChakra(<LauncherInstalledAppsSection query="" />);

    // The surface exists and shows the entry — absence against an empty shelf
    // would be vacuous (G-469 / UI/UX D-9a).
    const button = screen.getByTestId('launcher-installed-app');
    expect(button).toHaveTextContent('Alpha');

    // No chip node and no token in the subtree's text.
    expect(screen.queryByTestId('launcher-installed-app-mode')).toBeNull();
    expect(button.textContent).not.toContain('Development');

    // The attribute is ALWAYS present, so a missing one can never be read as
    // `released`.
    expect(button).toHaveAttribute('data-app-mode', 'released');

    // The name carries the class and NOTHING ELSE — no mode qualifier.
    expect(button).toHaveAttribute('aria-label', 'Alpha, third-party app');
    expect(screen.getByRole('button', { name: 'Alpha, third-party app' })).toBe(button);
    expect(
      screen.queryByRole('button', { name: 'Alpha, third-party app, development build' }),
    ).toBeNull();
  });

  it('installedAppEntryAccessibleName is RETIRED — the ONE composer is appInventoryAccessibleName', () => {
    // Spec #3503 ST-3 (G-412): the shipped helper is superseded by the ONE
    // composer in `shared/app-inventory`, which carries the class clause too.
    expect(
      appInventoryAccessibleName(
        thirdPartyEntry(entry({ displayName: 'Example Tools', mode: 'development' })),
      ),
    ).toBe('Example Tools, third-party app, development build');
    expect(
      appInventoryAccessibleName(
        thirdPartyEntry(entry({ displayName: 'Example Tools', mode: 'released' })),
      ),
    ).toBe('Example Tools, third-party app');

    // The case difference is DELIBERATE: painted `Development`, spoken
    // `development build` in lower case (an accessible name is a spoken sentence
    // where a mid-name capital can be spelled out). Do NOT "fix" it.
    const development = appInventoryAccessibleName(
      thirdPartyEntry(entry({ displayName: 'X', mode: 'development' })),
    );
    expect(development).toContain('development build');
    expect(development).not.toContain('Development build');
  });

  it('still marks a FAILING development build (broken and development are different facts)', () => {
    storeMock.entries = [
      entry({ id: 'bad', displayName: 'Bad App', state: 'failing', mode: 'development' }),
    ];
    renderWithChakra(<LauncherInstalledAppsSection query="" />);

    const button = screen.getByTestId('launcher-installed-app');
    expect(button).toHaveAttribute('data-app-mode', 'development');
    expect(screen.getByTestId('launcher-installed-app-mode')).toHaveTextContent('Development');
    expect(
      screen.getByRole('button', { name: 'Bad App, third-party app, development build' }),
    ).toBe(button);
  });

  // ── Spec #3383 ST-4 — the "send Fredo over this app" lever ──────────────────
  describe('the send-Fredo-over lever', () => {
    it('renders a text-bearing SIBLING control per entry with the shipped copy', () => {
      storeMock.entries = [entry({ id: 'dev.example.tools', displayName: 'Example Tools' })];
      renderWithChakra(<LauncherInstalledAppsSection query="" />);

      const lever = screen.getByTestId('launcher-installed-app-send-over');
      // Visible text (never icon-only)...
      expect(lever).toHaveTextContent(SEND_FREDO_OVER_TEXT);
      // ...and the composed accessible name.
      expect(lever).toHaveAttribute('aria-label', SEND_FREDO_OVER_ACCESSIBLE_NAME);
      expect(
        screen.getByRole('button', { name: SEND_FREDO_OVER_ACCESSIBLE_NAME }),
      ).toBe(lever);
      // It names the app it sends Fredo over.
      expect(lever).toHaveAttribute('data-app-id', 'dev.example.tools');
    });

    it('is a SIBLING of the row button, never nested (the row aria-label masks its subtree)', () => {
      storeMock.entries = [entry({ id: 'dev.example.tools' })];
      renderWithChakra(<LauncherInstalledAppsSection query="" />);

      const row = screen.getByTestId('launcher-installed-app');
      const lever = screen.getByTestId('launcher-installed-app-send-over');
      // Nesting would erase the lever's own accessible name under the row's
      // `aria-label`, so it must not be a descendant of the row.
      expect(row.contains(lever)).toBe(false);
      expect(lever.contains(row)).toBe(false);
    });
  });
});

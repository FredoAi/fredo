/**
 * Spec #3147 ST-6 — the settings pane's states and its absent-key render.
 * Spec #3146 — the consent section (`Extra permissions`).
 *
 * Pins the states UI/UX §3.1 fixes: loading (3 skeletons), empty (and the list
 * is NOT rendered), populated, refusal (with `data-refusal-code` + the copy
 * sentence), success, and `list-load-failed` (a verdict, never a blank pane and
 * never the empty state). Plus the two design-added hooks, the install button's
 * recovery after a refusal (R-3.5), and the absent-key wire shape (G-413).
 *
 * The #3146 half pins the consent contract: one row per application / one control
 * line per declared high-risk capability, keyed by `{appId, capability}`; a grant
 * that is CONFIRMED by the command's returned status (never optimistic); a grant
 * to one application never enabling another; an unrecognised capability shown
 * loudly with NO control; and the entry rows still carrying zero buttons.
 */

import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import type {
  CapabilityId,
  InstalledAppCapabilityStatus,
  InstalledAppEntry,
  InstalledAppSecurityReport,
} from '@/shared/installed-apps/types';

const storeMock = vi.hoisted(() => ({
  refresh: vi.fn(),
  record: vi.fn(),
  replace: vi.fn(),
  forget: vi.fn(),
  refreshAddon: vi.fn(async () => {}),
  recordAddon: vi.fn(),
  addonBusy: vi.fn(),
  addonError: vi.fn(),
  status: {
    entries: [] as InstalledAppEntry[],
    loading: false,
    settled: true,
    error: null as { code: string; detail: string } | null,
  },
}));

/**
 * Spec #3503 ST-4 — the addon-folder read the pane consumes. The default is the
 * NOT-YET-SETTLED state, so a test that does not care about the block sees the
 * `settings-addon-folder-loading` Skeleton and NO condition word (G-475c); the
 * block's own suite drives the settled states explicitly.
 */
const addonMock = vi.hoisted(() => ({
  read: { status: null, loading: true, error: null } as {
    status: null | Record<string, unknown>;
    loading: boolean;
    error: null | Record<string, unknown>;
  },
}));

const clientMock = vi.hoisted(() => ({
  checkSecurity: vi.fn(),
  install: vi.fn(),
  installDevelopment: vi.fn(),
  grant: vi.fn(),
  revoke: vi.fn(),
  disable: vi.fn(),
  enable: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('@/shared/installed-apps/store', () => ({
  refreshInstalledApps: () => storeMock.refresh(),
  recordInstalledApp: (entry: InstalledAppEntry) => storeMock.record(entry),
  replaceInstalledApp: (entry: InstalledAppEntry) => storeMock.replace(entry),
  forgetInstalledApp: (appId: string) => storeMock.forget(appId),
  refreshAddonFolder: () => storeMock.refreshAddon(),
  recordAddonFolder: (status: unknown) => storeMock.recordAddon(status),
  setAddonFolderBusy: (busy: boolean) => storeMock.addonBusy(busy),
  setAddonFolderError: (error: unknown) => storeMock.addonError(error),
}));

vi.mock('@/shared/installed-apps/useInstalledApps', () => ({
  useInstalledAppsStatus: () => storeMock.status,
  useAddonFolder: () => addonMock.read,
}));

vi.mock('@/shared/installed-apps/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/installed-apps/client')>();
  return {
    ...actual,
    checkInstalledAppSecurity: (...args: unknown[]) => clientMock.checkSecurity(...args),
    installPackage: (...args: unknown[]) => clientMock.install(...args),
    installDevelopmentPackage: (...args: unknown[]) => clientMock.installDevelopment(...args),
    grantCapabilityConsent: (...args: unknown[]) => clientMock.grant(...args),
    revokeCapabilityConsent: (...args: unknown[]) => clientMock.revoke(...args),
    disableInstalledApp: (...args: unknown[]) => clientMock.disable(...args),
    enableInstalledApp: (...args: unknown[]) => clientMock.enable(...args),
    removeInstalledApp: (...args: unknown[]) => clientMock.remove(...args),
  };
});

import {
  InstalledAppsSettings,
  ALLOW_BUTTON_TEXT,
  CONSENT_BLOCKED_LINE,
  CONSENT_ENABLED_LINE,
  CONSENT_SCOPE_LINE,
  CONSENT_SECTION_HEADING,
  CONSENT_SECTION_INTRO,
  CONSENT_STATE_ALLOWED,
  CONSENT_STATE_NOT_ALLOWED,
  DISABLED_HELPER_LINE,
  EMPTY_HEADLINE,
  EMPTY_NEXT_ACTION,
  GRANTS_EMPTY_LINE,
  HIGH_RISK_CLASS_TAG,
  INSTALL_BUTTON_LABEL,
  INSTALL_DEVELOPMENT_BUTTON_LABEL,
  INSTALL_ROW_CONTROLS_TEST_ID,
  INSTALL_ROW_LABEL,
  INSTALL_ROW_TEST_ID,
  LIMITATIONS_HEADING,
  LIMITATIONS_SENTENCE,
  MANAGEMENT_REFUSAL_COPY_OVERRIDES,
  NO_DESCRIPTION_MARKER,
  ORDINARY_CLASS_TAG,
  RETRY_BUTTON_LABEL,
  REVOKE_BUTTON_TEXT,
  STATE_LEGEND_LINE,
  STATE_WORDS,
  THIRD_PARTY_GROUP_ADD_TEST_ID,
  THIRD_PARTY_GROUP_ADD_TITLE,
  THIRD_PARTY_GROUP_INSTALLED_TEST_ID,
  THIRD_PARTY_GROUP_INSTALLED_TITLE,
  THIRD_PARTY_LIST_ERROR_MESSAGE,
  THIRD_PARTY_LIST_ERROR_NEXT_STEP,
  THIRD_PARTY_SECTION_DESCRIPTION,
  THIRD_PARTY_SECTION_TITLE,
  UNKNOWN_CAPABILITY_LINE,
  UNSIGNED_PACKAGE_NOTE,
  allowConsentLabel,
  removeLabel,
  revokeConsentLabel,
  turnOffLabel,
  turnOnLabel,
} from '../InstalledAppsSettings';
import {
  REMOVE_CANCEL_LABEL,
  REMOVE_CONFIRM_LABEL,
  removalDialogTitle,
  removalDisclosureSentence,
} from '../RemoveInstalledAppDialog';
import * as RemoveInstalledAppDialogModule from '../RemoveInstalledAppDialog';
import {
  THIRD_PARTY_INSTALL_DECLINED_SENTENCE,
  THIRD_PARTY_WARNING_BODY,
  THIRD_PARTY_WARNING_TITLE,
} from '@/shared/installed-apps/ThirdPartyWarningDialog';
import {
  SECURITY_REPORT_COULD_NOT_COMPLETE_LINE,
  SECURITY_REPORT_DECLINED_SENTENCE,
  SECURITY_REPORT_DECLINE_LABEL,
  SECURITY_REPORT_INSTALL_LABEL,
  SECURITY_REPORT_LEGEND,
  SECURITY_REPORT_NO_FINDINGS_LINE,
  SECURITY_REPORT_REASON_COPY,
  SECURITY_REPORT_RESULT_WORDS,
  SECURITY_REPORT_TITLE,
} from '@/shared/installed-apps/SecurityCheckReportDialog';
import { CAPABILITY_CONSENT_COPY, CAPABILITY_DECLARED_COPY } from '@/shared/installed-apps/capabilityRefusals';
import { installedAppFailureReason } from '@/shared/installed-apps/failureReasons';
import { INSTALL_REFUSAL_COPY } from '@/shared/installed-apps/refusals';

/** No declared reach — the fail-safe projection the backend always emits. */
function noCapabilities(appId: string): InstalledAppCapabilityStatus {
  return { appId, declared: [], highRisk: [], consented: [] };
}

const ENTRY: InstalledAppEntry = {
  id: 'dev.example.tools',
  displayName: 'Example Tools',
  version: '1.2.0',
  enginesFredo: '^0.1.0',
  installedAt: '2026-01-01T00:00:00Z',
  windowLabel: 'installed-dev.example.tools',
  description: 'A helpful tool.',
  state: 'working',
  capabilities: noCapabilities('dev.example.tools'),
  mode: 'released',
};

/** Spec #3531 — the resolved archive path the check report carries. */
const REPORT_ARCHIVE_PATH = 'C:\\packages\\example-tools-1.2.0.zip';

/** A wire-shaped security report; `pass` with zero findings unless overridden. */
function securityReport(
  overrides: Partial<InstalledAppSecurityReport> = {},
): InstalledAppSecurityReport {
  return {
    archivePath: REPORT_ARCHIVE_PATH,
    appId: ENTRY.id,
    displayName: ENTRY.displayName,
    version: ENTRY.version,
    result: 'pass',
    findings: [],
    ...overrides,
  };
}

/** A `{ kind: 'report', report }` check outcome. */
function reportOutcome(overrides: Partial<InstalledAppSecurityReport> = {}) {
  return { kind: 'report' as const, report: securityReport(overrides) };
}

const CAP_QUERY = 'high-risk.database-query';
const CAP_RESET = 'high-risk.database-reset';

/** An application declaring two high-risk capabilities. */
function declaredEntry(id = 'qa3146-app-a', displayName = 'QA3146 App A'): InstalledAppEntry {
  return {
    id,
    displayName,
    version: '1.0.0',
    enginesFredo: '>=0.0.0',
    installedAt: '2026-01-01T00:00:00Z',
    windowLabel: `installed-${id}`,
    state: 'working',
    capabilities: {
      appId: id,
      declared: ['high-risk.database-query', 'high-risk.database-reset'],
      highRisk: ['high-risk.database-query', 'high-risk.database-reset'],
      consented: [],
    },
    mode: 'released',
  };
}

/** The status a grant/revoke command returns for one consented pair. */
function consentedStatus(appId: string, capability: CapabilityId): InstalledAppCapabilityStatus {
  return {
    appId,
    declared: ['high-risk.database-query', 'high-risk.database-reset'],
    highRisk: ['high-risk.database-query', 'high-risk.database-reset'],
    consented: [capability],
  };
}

/**
 * Find a consent control by BOTH identity attributes.
 *
 * Selecting by position can grant the wrong capability — the single worst
 * outcome this surface can produce — so every click goes through both keys.
 */
function consentControl(
  kind: 'grant' | 'revoke',
  capability: string,
  appId: string,
): HTMLElement {
  const testId = `installed-apps-consent-${kind}`;
  const match = screen
    .queryAllByTestId(testId)
    .find(
      (candidate) =>
        candidate.getAttribute('data-capability') === capability &&
        candidate.getAttribute('data-app-id') === appId,
    );
  if (!match) throw new Error(`no ${testId} for ${appId} / ${capability}`);
  return match;
}

function consentRow(appId: string): HTMLElement {
  const row = screen
    .queryAllByTestId('installed-apps-consent-row')
    .find((candidate) => candidate.getAttribute('data-app-id') === appId);
  if (!row) throw new Error(`no consent row for ${appId}`);
  return row;
}

beforeEach(() => {
  storeMock.refresh = vi.fn(async () => {});
  storeMock.record = vi.fn();
  storeMock.replace = vi.fn();
  storeMock.forget = vi.fn();
  storeMock.refreshAddon = vi.fn(async () => {});
  storeMock.recordAddon = vi.fn();
  storeMock.addonBusy = vi.fn();
  storeMock.addonError = vi.fn();
  storeMock.status = { entries: [], loading: false, settled: true, error: null };
  // Spec #3503 ST-4 — the default addon read is NOT settled: tests that do not
  // drive the block see only the Skeleton and no condition word (G-475c).
  addonMock.read = { status: null, loading: true, error: null };
  clientMock.checkSecurity = vi.fn();
  clientMock.install = vi.fn();
  clientMock.installDevelopment = vi.fn();
  clientMock.grant = vi.fn();
  clientMock.revoke = vi.fn();
  clientMock.disable = vi.fn();
  clientMock.enable = vi.fn();
  clientMock.remove = vi.fn();
});

afterEach(cleanup);

describe('#3147 ST-6 — InstalledAppsSettings anatomy', () => {
  it('renders the header, the trust note, the install button and the limitations block', () => {
    renderWithChakra(<InstalledAppsSettings />);

    expect(screen.getByTestId('installed-apps-pane')).toBeInTheDocument();
    const button = screen.getByTestId('installed-apps-install-button');
    // The visible label IS the accessible name — three ASCII dots, no aria-label.
    expect(button).toHaveTextContent(INSTALL_BUTTON_LABEL);
    expect(button.getAttribute('aria-label')).toBeNull();

    expect(screen.getByText(UNSIGNED_PACKAGE_NOTE)).toBeInTheDocument();

    const limitations = screen.getByTestId('installed-apps-limitations');
    expect(limitations).toHaveTextContent(LIMITATIONS_HEADING);
    expect(limitations).toHaveTextContent(LIMITATIONS_SENTENCE);
    // Not a tab stop.
    expect(limitations.getAttribute('tabindex')).toBeNull();
  });

  it('asks the registry for the list on mount (nothing reads at startup)', () => {
    renderWithChakra(<InstalledAppsSettings />);
    expect(storeMock.refresh).toHaveBeenCalledTimes(1);
  });

  it('#3498 ST-2 — renders on the shared section language: one shared header, the four groups, the install row, and the limitations as a direct pane child', () => {
    storeMock.status = { entries: [declaredEntry()], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    const pane = screen.getByTestId('installed-apps-pane');

    // The content-mode h2 through SettingsSectionHeader — never a carrier-local Heading.
    const title = screen.getByTestId('settings-section-title');
    expect(title.tagName).toBe('H2');
    expect(title).toHaveTextContent(THIRD_PARTY_SECTION_TITLE);
    expect(THIRD_PARTY_SECTION_TITLE).toBe('Third-party apps');
    expect(screen.getByTestId('settings-section-description')).toHaveTextContent(
      THIRD_PARTY_SECTION_DESCRIPTION,
    );
    // Exactly one h2; the retired label never resurfaces.
    expect(within(pane).getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(pane.textContent ?? '').not.toContain('Installed applications');

    // Group 1 — the add group with one SettingsSettingRow holding both anchors on the controls.
    const addGroup = screen.getByTestId(THIRD_PARTY_GROUP_ADD_TEST_ID);
    expect(addGroup).toHaveTextContent(THIRD_PARTY_GROUP_ADD_TITLE);
    const addHeading = within(addGroup).getByRole('heading', { level: 3 });
    expect(addHeading).toHaveTextContent(THIRD_PARTY_GROUP_ADD_TITLE);
    const installRow = within(addGroup).getByTestId(INSTALL_ROW_TEST_ID);
    expect(installRow).toHaveTextContent(INSTALL_ROW_LABEL);
    expect(installRow).toHaveTextContent(UNSIGNED_PACKAGE_NOTE);
    const installControls = within(installRow).getByTestId(INSTALL_ROW_CONTROLS_TEST_ID);
    expect(
      within(installControls).getByTestId('installed-apps-install-button'),
    ).toBeInTheDocument();
    expect(
      within(installControls).getByTestId('installed-apps-install-development-button'),
    ).toBeInTheDocument();

    // Group 2 — the addon-folder group with its h3 hook.
    const addonGroup = screen.getByTestId('settings-addon-folder-block');
    expect(within(addonGroup).getByTestId('settings-addon-folder-heading').tagName).toBe('H3');

    // Group 3 — the installed group with its h3 heading.
    const installedGroup = screen.getByTestId(THIRD_PARTY_GROUP_INSTALLED_TEST_ID);
    const installedHeading = within(installedGroup).getByRole('heading', { level: 3 });
    expect(installedHeading).toHaveTextContent(THIRD_PARTY_GROUP_INSTALLED_TITLE);

    // Group 4 — the grants group with its heading hook.
    const consentGroup = screen.getByTestId('installed-apps-consent-section');
    const consentHeading = within(consentGroup).getByTestId('installed-apps-consent-heading');
    expect(consentHeading.tagName).toBe('H3');
    expect(consentHeading).toHaveTextContent(CONSENT_SECTION_HEADING);

    // The four groups and the limitations block are direct pane children (the
    // limitations block sits OUTSIDE every group).
    expect(addGroup.parentElement).toBe(pane);
    expect(addonGroup.parentElement).toBe(pane);
    expect(installedGroup.parentElement).toBe(pane);
    expect(consentGroup.parentElement).toBe(pane);
    expect(screen.getByTestId('installed-apps-limitations').parentElement).toBe(pane);
  });
});

describe('#3147 ST-6 — InstalledAppsSettings states', () => {
  it('loading: renders the shared skeleton (3 rows, role=status, aria-busy), no list and no empty state', () => {
    storeMock.status = { entries: [], loading: true, settled: false, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    const loading = screen.getByTestId('installed-apps-loading');
    expect(loading).toHaveAttribute('role', 'status');
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(loading).toHaveAttribute('aria-label', 'Loading third-party apps');
    // SettingsLoadingSkeleton rows={3}: one aria-hidden row per skeleton pair.
    expect(loading.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
    expect(screen.queryByTestId('installed-apps-list')).toBeNull();
    expect(screen.queryByTestId('installed-apps-empty')).toBeNull();
  });

  it('empty: renders the shared static empty block (NO role=status) and does NOT render the list', () => {
    renderWithChakra(<InstalledAppsSettings />);

    const empty = screen.getByTestId('installed-apps-empty');
    // SettingsEmptyState is a static inset block, not a live region (#3498 ST-2).
    expect(empty).not.toHaveAttribute('role', 'status');
    expect(empty.getAttribute('role')).toBeNull();
    expect(empty).toHaveTextContent(EMPTY_HEADLINE);
    expect(empty).toHaveTextContent(EMPTY_NEXT_ACTION);
    expect(empty.getAttribute('tabindex')).toBeNull();
    // The absence rule: never an empty <ul> beside an empty message.
    expect(screen.queryByTestId('installed-apps-list')).toBeNull();
  });

  it('populated: renders a list whose row carries its OWN controls — and no Open control', () => {
    storeMock.status = { entries: [ENTRY], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    const list = screen.getByTestId('installed-apps-list');
    expect(list).toHaveAttribute('role', 'list');

    const row = screen.getByTestId('installed-apps-entry');
    expect(row).toHaveAttribute('data-app-id', ENTRY.id);
    expect(row).toHaveTextContent(ENTRY.displayName);
    expect(row).toHaveTextContent(ENTRY.version);

    // #3144 (G-374): the row now legitimately carries its OWN management controls
    // — exactly the ones its state warrants, and NO OTHER button. The pane is
    // still a registry view, so there is STILL no Open control.
    const controls = within(row).getAllByRole('button');
    expect(controls.map((control) => control.getAttribute('data-testid')).sort()).toEqual([
      'installed-apps-disable',
      'installed-apps-remove',
    ]);
    expect(within(row).queryByText(/open/i)).toBeNull();

    // The state is carried as TEXT (never colour alone).
    expect(row).toHaveAttribute('data-app-state', 'working');
    expect(within(row).getByTestId('installed-apps-entry-state')).toHaveTextContent(
      STATE_WORDS.working,
    );
    expect(screen.queryByTestId('installed-apps-empty')).toBeNull();
  });

  it('absent description key: renders no description line and leaks no undefined/null (G-413)', () => {
    // The REAL wire shape: `description` is an ABSENT KEY when the manifest
    // omitted one — never `null`, never `undefined`.
    const wireShape = {
      id: 'no.desc',
      displayName: 'No Description App',
      version: '0.1.0',
      enginesFredo: '^0.1.0',
      installedAt: '2026-01-02T00:00:00Z',
      windowLabel: 'installed-no.desc',
      state: 'working',
      capabilities: noCapabilities('no.desc'),
      mode: 'released',
    } as InstalledAppEntry;
    expect('description' in wireShape).toBe(false);

    storeMock.status = { entries: [wireShape], loading: false, settled: true, error: null };
    const { container } = renderWithChakra(<InstalledAppsSettings />);

    const row = screen.getByTestId('installed-apps-entry');
    expect(row).toHaveTextContent('No Description App');
    // No `undefined`/`null` leaked into the rendered row.
    expect(row.textContent ?? '').not.toMatch(/undefined|null/);
    expect(container.textContent ?? '').not.toMatch(/undefined|NaN/);
  });

  it('list-load-failed: renders the shared SettingsErrorState with the frozen code + Retry, never the empty state or the verdict slot', () => {
    storeMock.status = {
      entries: [],
      loading: false,
      settled: true,
      error: { code: 'io_error', detail: 'the registry could not be read' },
    };
    renderWithChakra(<InstalledAppsSettings />);

    const errorState = screen.getByTestId('installed-apps-list-error');
    expect(errorState).toHaveAttribute('role', 'alert');
    expect(errorState).toHaveAttribute('aria-live', 'assertive');
    expect(errorState).toHaveAttribute('data-refusal-code', 'io_error');
    expect(errorState).toHaveTextContent(THIRD_PARTY_LIST_ERROR_MESSAGE);
    expect(errorState).toHaveTextContent(THIRD_PARTY_LIST_ERROR_NEXT_STEP);
    expect(errorState).toHaveTextContent('the registry could not be read');
    // A failed read is a verdict, NOT the empty state — and it is NOT mirrored
    // into the pane-level verdict slot (never the retired installed-apps-refusal).
    expect(screen.queryByTestId('installed-apps-empty')).toBeNull();
    expect(screen.queryByTestId('installed-apps-list')).toBeNull();
    expect(screen.queryByTestId('installed-apps-refusal')).toBeNull();
    expect(screen.queryByTestId('installed-apps-refusal-reason')).toBeNull();

    // Retry re-runs the list read.
    const retry = screen.getByTestId('installed-apps-list-error-retry');
    expect(retry).toHaveTextContent(RETRY_BUTTON_LABEL);
    expect(storeMock.refresh).toHaveBeenCalledTimes(1);
    fireEvent.click(retry);
    expect(storeMock.refresh).toHaveBeenCalledTimes(2);
  });
});

describe('#3147 ST-6 — install verdicts (R-3.5 recovery)', () => {
  it('refusal: renders data-refusal-code + the copy sentence and re-enables the button', async () => {
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.install = vi.fn(async () => {
      throw { code: 'no_manifest', detail: 'no fredo-app.json at the archive root' };
    });
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    // Spec #3463/#3531: warning → check → report; the install runs only on the
    // report dialog's explicit install action.
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));
    fireEvent.click(await screen.findByTestId('security-report-install'));

    const refusal = await screen.findByTestId('installed-apps-refusal');
    expect(refusal).toHaveAttribute('data-refusal-code', 'no_manifest');
    expect(screen.getByTestId('installed-apps-refusal-reason')).toHaveTextContent(
      INSTALL_REFUSAL_COPY.no_manifest,
    );

    // R-3.5: the install surface is never left wedged.
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-button')).not.toBeDisabled();
    });
  });

  it('success: records the entry and renders the polite success strip', async () => {
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));
    fireEvent.click(await screen.findByTestId('security-report-install'));

    const success = await screen.findByTestId('installed-apps-install-success');
    expect(success).toHaveAttribute('role', 'status');
    expect(success).toHaveAttribute('aria-live', 'polite');
    expect(success).toHaveTextContent(`${ENTRY.displayName} is installed.`);
    expect(storeMock.record).toHaveBeenCalledWith(ENTRY);
    expect(screen.queryByTestId('installed-apps-refusal')).toBeNull();
  });
});

// ── Spec #3146 — the consent section ────────────────────────────────────────

describe('#3146 — consent section presence (S0 / S6 / S7)', () => {
  it('S0 (RE-CUT — #3144, Adjudication 10.1): a zero-capability app still gets its OWN row, reading none + grants-empty', () => {
    storeMock.status = { entries: [ENTRY], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    // Adjudication 10.1: the section renders when the list is settled and non-empty
    // (the older "render only when some app declares high-risk" gate is WITHDRAWN
    // — it left `installed-apps-grants-empty` unreachable). EVERY entry gets a row.
    const section = screen.getByTestId('installed-apps-consent-section');
    const row = consentRow(ENTRY.id);
    expect(section.contains(row)).toBe(true);
    expect(row).toHaveAttribute('data-consent-state', 'none');
    expect(within(row).getByTestId('installed-apps-grants-empty')).toHaveTextContent(
      GRANTS_EMPTY_LINE,
    );
    // No high-risk line for a zero-capability app.
    expect(row.querySelector('[data-capability-class="high-risk"]')).toBeNull();

    // The pane is otherwise fully rendered, and the legend is absent (legend is
    // per-list, not per-row).
    expect(screen.getByTestId('installed-apps-list')).toBeInTheDocument();
    expect(screen.getByTestId('installed-apps-limitations').getAttribute('tabindex')).toBeNull();
  });

  it('S6: before the first read settles the section is absent (three states, never conflated)', () => {
    storeMock.status = {
      entries: [declaredEntry()],
      loading: true,
      settled: false,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    expect(screen.queryByTestId('installed-apps-consent-section')).toBeNull();
    expect(screen.getByTestId('installed-apps-loading')).toBeInTheDocument();
  });

  it('S7: a failed list read keeps describing the same snapshot the list still shows', () => {
    storeMock.status = {
      entries: [declaredEntry()],
      loading: false,
      settled: true,
      error: { code: 'io_error', detail: 'the registry could not be read' },
    };
    renderWithChakra(<InstalledAppsSettings />);

    // The list renders the kept snapshot, so the section MUST describe it too —
    // a list with no section beside it would read as "none of these ask for
    // anything", a false claim.
    expect(screen.getByTestId('installed-apps-list')).toBeInTheDocument();
    // #3498 ST-2 — the shared error state renders above the stale snapshot;
    // the empty state never renders while the error stands.
    expect(screen.getByTestId('installed-apps-list-error')).toHaveAttribute(
      'data-refusal-code',
      'io_error',
    );
    expect(screen.queryByTestId('installed-apps-empty')).toBeNull();
    expect(screen.getByTestId('installed-apps-consent-section')).toBeInTheDocument();
    expect(screen.getByTestId('installed-apps-consent-row')).toHaveAttribute(
      'data-app-id',
      'qa3146-app-a',
    );
  });

  it('renders its own section, outside every entry row — with the consent controls OUTSIDE the row (G-374 both directions)', () => {
    storeMock.status = { entries: [declaredEntry()], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    const section = screen.getByTestId('installed-apps-consent-section');
    // #3498 ST-2 — the grants group is a SettingsSectionGroup: the heading hook
    // is the group's h3 headingTestId; the element id + aria-labelledby form is
    // retired (the shared group exposes no heading element id).
    expect(section.tagName).not.toBe('SECTION');
    expect(section).not.toHaveAttribute('aria-labelledby');
    expect(document.getElementById('installed-apps-consent-heading')).toBeNull();
    const heading = screen.getByTestId('installed-apps-consent-heading');
    expect(heading.tagName).toBe('H3');
    expect(heading).toHaveTextContent(CONSENT_SECTION_HEADING);
    expect(section).toHaveTextContent(CONSENT_SECTION_HEADING);
    expect(section).toHaveTextContent(CONSENT_SECTION_INTRO);
    expect(section).toHaveTextContent(CONSENT_SCOPE_LINE);
    // CONSENT_SCOPE_LINE is the first child of the group body: it precedes the
    // first consent row in document order.
    const scopeLine = screen.getByText(CONSENT_SCOPE_LINE);
    const firstRow = screen.getByTestId('installed-apps-consent-row');
    expect(
      scopeLine.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const entryRow = screen.getByTestId('installed-apps-entry');
    expect(entryRow).not.toContainElement(section);
    // The RE-CUT direction A: the old "zero buttons" pin is gone; the row carries
    // exactly its state's management controls and nothing else.
    expect(
      within(entryRow)
        .getAllByRole('button')
        .map((control) => control.getAttribute('data-testid'))
        .sort(),
    ).toEqual(['installed-apps-disable', 'installed-apps-remove']);
    // The RE-CUT direction B (the property the old pin protected): every
    // grant/revoke control still lives OUTSIDE every entry row.
    for (const control of screen.getAllByTestId('installed-apps-consent-grant')) {
      expect(control.closest('[data-testid="installed-apps-entry"]')).toBeNull();
    }
    expect(section.contains(entryRow)).toBe(false);
  });
});

describe('#3146 — one control line per declared capability', () => {
  it('renders a control per capability, each keyed by {appId, capability}', () => {
    storeMock.status = { entries: [declaredEntry()], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    const row = consentRow('qa3146-app-a');
    expect(row).toHaveTextContent('QA3146 App A');
    expect(row).toHaveTextContent('qa3146-app-a');
    expect(row).toHaveAttribute('data-consent-state', 'not-allowed');

    // Exactly one control line per declared high-risk capability.
    const grants = within(row).getAllByTestId('installed-apps-consent-grant');
    expect(grants).toHaveLength(2);
    expect(grants.map((control) => control.getAttribute('data-capability')).sort()).toEqual([
      CAP_QUERY,
      CAP_RESET,
    ]);
    for (const control of grants) {
      expect(control).toHaveAttribute('data-app-id', 'qa3146-app-a');
      expect(control).toHaveTextContent(ALLOW_BUTTON_TEXT);
    }

    // The consequence sentence is the authored one, verbatim, per capability.
    expect(row).toHaveTextContent(CAPABILITY_CONSENT_COPY['high-risk.database-query'].consequence);
    expect(row).toHaveTextContent(CAPABILITY_CONSENT_COPY['high-risk.database-reset'].consequence);
    // The exact capability ids are readable before any click.
    expect(row).toHaveTextContent(CAP_QUERY);
    expect(row).toHaveTextContent(CAP_RESET);
    // Default state is neutral and named in words, never by colour alone.
    expect(within(row).getAllByText(CONSENT_STATE_NOT_ALLOWED)).toHaveLength(2);
    expect(row).toHaveTextContent(CONSENT_BLOCKED_LINE);

    // #3144 — every declared line is TAGGED high-risk and the tag is TEXT.
    const highRiskLines = row.querySelectorAll('[data-capability-class="high-risk"]');
    expect(highRiskLines).toHaveLength(2);
    expect(row.querySelectorAll('[data-capability-class="ordinary"]')).toHaveLength(0);
    expect(within(row).getAllByText(HIGH_RISK_CLASS_TAG)).toHaveLength(2);
  });

  it('accessible names carry the application and the consequence (label in name)', () => {
    storeMock.status = { entries: [declaredEntry()], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    const queryControl = consentControl('grant', CAP_QUERY, 'qa3146-app-a');
    expect(queryControl.getAttribute('aria-label')).toBe(
      allowConsentLabel('QA3146 App A', CAPABILITY_CONSENT_COPY['high-risk.database-query'].verb),
    );
    expect(queryControl.getAttribute('aria-label')).toContain(ALLOW_BUTTON_TEXT);
    expect(queryControl.getAttribute('aria-label')).toContain('QA3146 App A');

    // Not colour-only: the state word is text, and the line is announced politely.
    const row = consentRow('qa3146-app-a');
    const liveLines = within(row)
      .getAllByRole('status')
      .filter((node) => node.getAttribute('aria-live') === 'polite');
    expect(liveLines).toHaveLength(2);
    expect(row.querySelector('[aria-live="assertive"]')).toBeNull();
  });

  it('S8: an unrecognised high-risk id is shown loudly with NO control', () => {
    const unknownId = 'high-risk.everything' as unknown as CapabilityId;
    const entry: InstalledAppEntry = {
      ...declaredEntry('qa3146-future-host'),
      capabilities: {
        appId: 'qa3146-future-host',
        declared: [unknownId],
        highRisk: [unknownId],
        consented: [],
      },
    };
    storeMock.status = { entries: [entry], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    const row = consentRow('qa3146-future-host');
    expect(row).toHaveTextContent(UNKNOWN_CAPABILITY_LINE);
    // The raw id is shown — never filtered away.
    expect(row).toHaveTextContent(unknownId);
    expect(within(row).getByText(CONSENT_STATE_NOT_ALLOWED)).toBeInTheDocument();
    // It is still classified high-risk (the backend's own classification), so its
    // data-capability-class is high-risk even though its copy is unknown.
    expect(
      row.querySelector(`[data-capability="${unknownId}"]`)?.getAttribute('data-capability-class'),
    ).toBe('high-risk');
    expect(row).toHaveAttribute('data-consent-state', 'not-allowed');
    // No control: Fredo cannot honestly ask for a scope it cannot read.
    expect(row.querySelectorAll('button')).toHaveLength(0);
    expect(screen.queryByTestId('installed-apps-consent-grant')).toBeNull();
    expect(screen.queryByTestId('installed-apps-consent-revoke')).toBeNull();
  });
});

describe('#3146 — grant / revoke is confirmed, never optimistic', () => {
  it('grant flips ONLY that pair, from the command\u2019s returned status', async () => {
    storeMock.status = { entries: [declaredEntry()], loading: false, settled: true, error: null };
    clientMock.grant = vi.fn(async (appId: string, capability: CapabilityId) =>
      consentedStatus(appId, capability),
    );
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(consentControl('grant', CAP_QUERY, 'qa3146-app-a'));

    const revoke = await screen.findByTestId('installed-apps-consent-revoke');
    expect(revoke).toHaveAttribute('data-app-id', 'qa3146-app-a');
    expect(revoke).toHaveAttribute('data-capability', CAP_QUERY);
    expect(revoke).toHaveTextContent(REVOKE_BUTTON_TEXT);
    expect(clientMock.grant).toHaveBeenCalledWith('qa3146-app-a', CAP_QUERY);

    // The OTHER pair is untouched — the pair, not the row, is the unit.
    expect(consentControl('grant', CAP_RESET, 'qa3146-app-a')).toHaveTextContent(ALLOW_BUTTON_TEXT);

    const row = consentRow('qa3146-app-a');
    expect(within(row).getByText(CONSENT_STATE_ALLOWED)).toBeInTheDocument();
    expect(within(row).getByText(CONSENT_STATE_NOT_ALLOWED)).toBeInTheDocument();
    expect(row).toHaveTextContent(CONSENT_ENABLED_LINE);
    // No reconcile read: the list is not re-fetched after a write.
    expect(storeMock.refresh).toHaveBeenCalledTimes(1);
  });

  it('the chip stays Not allowed until the host write settles (Doherty via loading, not optimism)', async () => {
    storeMock.status = { entries: [declaredEntry()], loading: false, settled: true, error: null };

    let settle: (status: InstalledAppCapabilityStatus) => void = () => {};
    clientMock.grant = vi.fn(
      () =>
        new Promise<InstalledAppCapabilityStatus>((resolve) => {
          settle = resolve;
        }),
    );

    renderWithChakra(<InstalledAppsSettings />);
    const control = consentControl('grant', CAP_QUERY, 'qa3146-app-a');
    fireEvent.click(control);

    // Synchronous acknowledgement on THIS control only.
    await waitFor(() => expect(consentControl('grant', CAP_QUERY, 'qa3146-app-a')).toBeDisabled());
    // …and the security claim is NOT painted early.
    expect(within(consentRow('qa3146-app-a')).getAllByText(CONSENT_STATE_NOT_ALLOWED)).toHaveLength(
      2,
    );
    expect(screen.queryByTestId('installed-apps-consent-revoke')).toBeNull();
    // Every OTHER control stays live during the write.
    expect(consentControl('grant', CAP_RESET, 'qa3146-app-a')).not.toBeDisabled();

    settle(consentedStatus('qa3146-app-a', CAP_QUERY));

    await waitFor(() => {
      expect(consentControl('revoke', CAP_QUERY, 'qa3146-app-a')).toBeInTheDocument();
    });
    expect(within(consentRow('qa3146-app-a')).getByText(CONSENT_STATE_ALLOWED)).toBeInTheDocument();
  });

  it('a grant to one application never enables another (per-application consent)', async () => {
    storeMock.status = {
      entries: [declaredEntry('qa3146-app-a'), declaredEntry('qa3146-app-b', 'QA3146 App B')],
      loading: false,
      settled: true,
      error: null,
    };
    clientMock.grant = vi.fn(async (appId: string, capability: CapabilityId) =>
      consentedStatus(appId, capability),
    );
    renderWithChakra(<InstalledAppsSettings />);

    expect(screen.getAllByTestId('installed-apps-consent-row')).toHaveLength(2);
    fireEvent.click(consentControl('grant', CAP_QUERY, 'qa3146-app-a'));

    await waitFor(() => {
      expect(consentControl('revoke', CAP_QUERY, 'qa3146-app-a')).toBeInTheDocument();
    });

    // B declares the identical capability and stays refused on BOTH pairs.
    const rowB = consentRow('qa3146-app-b');
    expect(within(rowB).getAllByTestId('installed-apps-consent-grant')).toHaveLength(2);
    expect(rowB).toHaveAttribute('data-consent-state', 'not-allowed');
    expect(within(rowB).queryByText(CONSENT_STATE_ALLOWED)).toBeNull();
  });

  it('S4: a revoke returns the pair to the ordinary not-allowed state, with no extra chrome', async () => {
    const consentedEntry = declaredEntry();
    consentedEntry.capabilities = {
      ...consentedEntry.capabilities,
      consented: [CAP_QUERY],
    };
    storeMock.status = {
      entries: [consentedEntry],
      loading: false,
      settled: true,
      error: null,
    };
    clientMock.revoke = vi.fn(async (appId: string) => ({
      ...consentedStatus(appId, CAP_QUERY),
      consented: [],
    }));

    renderWithChakra(<InstalledAppsSettings />);
    expect(consentControl('revoke', CAP_QUERY, 'qa3146-app-a')).toBeInTheDocument();

    fireEvent.click(consentControl('revoke', CAP_QUERY, 'qa3146-app-a'));

    await waitFor(() => {
      expect(consentControl('grant', CAP_QUERY, 'qa3146-app-a')).toBeInTheDocument();
    });
    expect(clientMock.revoke).toHaveBeenCalledWith('qa3146-app-a', CAP_QUERY);

    const row = consentRow('qa3146-app-a');
    expect(within(row).getAllByText(CONSENT_STATE_NOT_ALLOWED)).toHaveLength(2);
    expect(row).toHaveTextContent(CONSENT_BLOCKED_LINE);
    // The state IS S1 — no sticky "revoked" badge, one fact one representation.
    expect(row.textContent ?? '').not.toMatch(/revoked/i);
  });

  it('S5: a refused command renders its own alert, changes no state, and re-enables the control', async () => {
    storeMock.status = { entries: [declaredEntry()], loading: false, settled: true, error: null };
    clientMock.grant = vi.fn(async () => {
      throw {
        code: 'manifest_invalid_field',
        detail: 'not a high-risk capability this application declared',
        field: 'capability',
      };
    });

    renderWithChakra(<InstalledAppsSettings />);
    fireEvent.click(consentControl('grant', CAP_QUERY, 'qa3146-app-a'));

    const refusal = await screen.findByTestId('installed-apps-consent-refusal');
    expect(refusal).toHaveAttribute('role', 'alert');
    expect(refusal).toHaveAttribute('data-refusal-code', 'manifest_invalid_field');
    expect(refusal).toHaveTextContent(INSTALL_REFUSAL_COPY.manifest_invalid_field);
    // The mono field chip, and the host's detail beside the sentence.
    const fieldChip = Array.from(refusal.querySelectorAll('span')).find(
      (node) => node.textContent?.trim() === 'capability',
    );
    expect(fieldChip).toBeDefined();
    expect(refusal).toHaveTextContent('not a high-risk capability this application declared');

    // Nothing was painted optimistically, so the row is unchanged.
    const row = consentRow('qa3146-app-a');
    expect(row).toHaveAttribute('data-consent-state', 'not-allowed');
    expect(within(row).getAllByText(CONSENT_STATE_NOT_ALLOWED)).toHaveLength(2);

    // Every control is live again.
    await waitFor(() =>
      expect(consentControl('grant', CAP_QUERY, 'qa3146-app-a')).not.toBeDisabled(),
    );

    // The refusal is the section's, not the install verdict slot's.
    expect(screen.queryByTestId('installed-apps-refusal')).toBeNull();
  });
});

// ── Spec #3144 — lifecycle state, management controls, the removal dialog ────

/** A minimal entry with a chosen state (empty capabilities unless overridden). */
function lifecycleEntry(over: Partial<InstalledAppEntry> = {}): InstalledAppEntry {
  return {
    id: 'qa3147-valid',
    displayName: 'QA3147 Valid',
    version: '1.0.0',
    enginesFredo: '>=0.0.0',
    installedAt: '2026-01-01T00:00:00Z',
    windowLabel: 'installed-qa3147-valid',
    state: 'working',
    capabilities: noCapabilities('qa3147-valid'),
    mode: 'released',
    ...over,
  };
}

describe('#3144 — the inventory state word, the legend and the failure line', () => {
  it('renders exactly one state WORD as text per row, agreeing with data-app-state', () => {
    storeMock.status = {
      entries: [
        lifecycleEntry({ id: 'a', displayName: 'A', state: 'working' }),
        lifecycleEntry({ id: 'b', displayName: 'B', state: 'failing', failureCode: 'io_error' }),
        lifecycleEntry({ id: 'c', displayName: 'C', state: 'disabled' }),
      ],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    const rows = screen.getAllByTestId('installed-apps-entry');
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      const state = row.getAttribute('data-app-state') ?? '';
      const word = STATE_WORDS[state as keyof typeof STATE_WORDS];
      const stateNode = within(row).getByTestId('installed-apps-entry-state');
      expect(stateNode).toHaveTextContent(word);
      expect(within(row).getAllByTestId('installed-apps-entry-state')).toHaveLength(1);
    }
  });

  it('renders the legend exactly once inside the inventory region, only when the list is non-empty', () => {
    storeMock.status = { entries: [lifecycleEntry()], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);
    const legends = screen.getAllByTestId('installed-apps-state-legend');
    expect(legends).toHaveLength(1);
    expect(legends[0]).toHaveTextContent(STATE_LEGEND_LINE);

    cleanup();
    storeMock.status = { entries: [], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);
    expect(screen.queryByTestId('installed-apps-state-legend')).toBeNull();
  });

  it('failure line: present iff failing, with the INVENTORY sentence + the witness code (never install copy)', () => {
    storeMock.status = {
      entries: [
        lifecycleEntry({ id: 'bad', state: 'failing', failureCode: 'integrity_record_corrupt' }),
        lifecycleEntry({ id: 'ok', state: 'working' }),
      ],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    const failure = screen.getByTestId('installed-apps-entry-failure');
    expect(failure).toHaveAttribute('data-failure-code', 'integrity_record_corrupt');
    expect(failure).toHaveTextContent(
      installedAppFailureReason('integrity_record_corrupt'),
    );
    // The install-time sentences NEVER render here (R-10.10's absence, quoted).
    expect(failure.textContent ?? '').not.toContain(INSTALL_REFUSAL_COPY.id_not_installed);
    expect(failure.textContent ?? '').not.toContain(INSTALL_REFUSAL_COPY.io_error);
    expect(screen.getAllByTestId('installed-apps-entry-failure')).toHaveLength(1);
  });

  it('a failing row carries its own turn-off + remove controls', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'bad', state: 'failing', failureCode: 'io_error' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);
    const row = screen.getByTestId('installed-apps-entry');
    expect(
      within(row)
        .getAllByRole('button')
        .map((control) => control.getAttribute('data-testid'))
        .sort(),
    ).toEqual(['installed-apps-disable', 'installed-apps-remove']);
  });

  it('a disabled row swaps the toggle to enable and shows the honest disabled helper', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'off', state: 'disabled' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);
    const row = screen.getByTestId('installed-apps-entry');
    expect(
      within(row)
        .getAllByRole('button')
        .map((control) => control.getAttribute('data-testid'))
        .sort(),
    ).toEqual(['installed-apps-enable', 'installed-apps-remove']);
    expect(row).toHaveTextContent(DISABLED_HELPER_LINE);
  });
});

describe('#3144 — the management controls and their accessible names (NFR-a11y)', () => {
  it('names the turn-off and remove controls with the application name', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'ok', displayName: 'Ok App', state: 'working' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);
    expect(screen.getByTestId('installed-apps-disable')).toHaveAttribute(
      'aria-label',
      turnOffLabel('Ok App'),
    );
    expect(screen.getByTestId('installed-apps-remove')).toHaveAttribute(
      'aria-label',
      removeLabel('Ok App'),
    );
  });

  it('names the enable control with the application name', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'off', displayName: 'Off App', state: 'disabled' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);
    expect(screen.getByTestId('installed-apps-enable')).toHaveAttribute(
      'aria-label',
      turnOnLabel('Off App'),
    );
  });

  it('turn off is CONFIRMED, not optimistic — the word holds until the host answers', async () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'ok', displayName: 'Ok App', state: 'working' })],
      loading: false,
      settled: true,
      error: null,
    };
    let settle: (entry: InstalledAppEntry) => void = () => {};
    clientMock.disable = vi.fn(
      () =>
        new Promise<InstalledAppEntry>((resolve) => {
          settle = resolve;
        }),
    );
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-disable'));
    await waitFor(() => expect(screen.getByTestId('installed-apps-disable')).toBeDisabled());
    // Not painted early: the state is still the host's record.
    expect(screen.getByTestId('installed-apps-entry')).toHaveAttribute('data-app-state', 'working');
    // The other management control stays live.
    expect(screen.getByTestId('installed-apps-remove')).not.toBeDisabled();

    const disabled = lifecycleEntry({ id: 'ok', displayName: 'Ok App', state: 'disabled' });
    settle(disabled);
    await waitFor(() => expect(storeMock.replace).toHaveBeenCalledWith(disabled));
  });

  it('a disabled app is enabled through the swapped control (same DOM slot)', async () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'off', displayName: 'Off App', state: 'disabled' })],
      loading: false,
      settled: true,
      error: null,
    };
    const enabled = lifecycleEntry({ id: 'off', displayName: 'Off App', state: 'working' });
    clientMock.enable = vi.fn(async () => enabled);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-enable'));
    await waitFor(() => expect(clientMock.enable).toHaveBeenCalledWith('off'));
    await waitFor(() => expect(storeMock.replace).toHaveBeenCalledWith(enabled));
  });

  it('a refused action renders installed-apps-action-refusal and leaves every control live', async () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'ok', displayName: 'Ok App', state: 'working' })],
      loading: false,
      settled: true,
      error: null,
    };
    clientMock.disable = vi.fn(async () => {
      throw { code: 'io_error', detail: 'the write failed' };
    });
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-disable'));

    const refusal = await screen.findByTestId('installed-apps-action-refusal');
    expect(refusal).toHaveAttribute('role', 'alert');
    expect(refusal).toHaveAttribute('data-refusal-code', 'io_error');
    // The honest management-context sentence — NOT the install-time one (R-10.10).
    expect(refusal).toHaveTextContent(MANAGEMENT_REFUSAL_COPY_OVERRIDES.io_error!);
    expect(refusal.textContent ?? '').not.toContain(INSTALL_REFUSAL_COPY.io_error);
    expect(refusal.textContent ?? '').not.toContain(INSTALL_REFUSAL_COPY.id_not_installed);
    // State unchanged, and nothing is left wedged (R-3.5 / F-9.19).
    expect(screen.getByTestId('installed-apps-entry')).toHaveAttribute('data-app-state', 'working');
    await waitFor(() => expect(screen.getByTestId('installed-apps-disable')).not.toBeDisabled());
    expect(screen.getByTestId('installed-apps-remove')).not.toBeDisabled();
  });

  it('an id_not_installed action refusal also never renders the install-time sentence', async () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'ok', displayName: 'Ok App', state: 'working' })],
      loading: false,
      settled: true,
      error: null,
    };
    clientMock.disable = vi.fn(async () => {
      throw { code: 'id_not_installed', detail: 'no such application' };
    });
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-disable'));

    const refusal = await screen.findByTestId('installed-apps-action-refusal');
    expect(refusal).toHaveAttribute('data-refusal-code', 'id_not_installed');
    expect(refusal).toHaveTextContent(MANAGEMENT_REFUSAL_COPY_OVERRIDES.id_not_installed!);
    // The lie constraint (a) names: an "isn't installed any more" sentence must
    // NEVER render here (R-10.10 quotes it verbatim).
    expect(refusal.textContent ?? '').not.toContain(INSTALL_REFUSAL_COPY.id_not_installed);
  });
});

describe('#3144 — the removable dialog (AC-3)', () => {
  it('opens through SettingsDestructiveConfirm as an alertdialog with the disclosure BEFORE any confirm; Cancel is the safe exit, removes nothing, and returns focus', async () => {
    const target = lifecycleEntry({ id: 'gone', displayName: 'Gone App' });
    storeMock.status = { entries: [target], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    expect(screen.queryByTestId('installed-apps-remove-dialog')).toBeNull();
    const removeButton = screen.getByTestId('installed-apps-remove');
    fireEvent.click(removeButton);

    const dialog = await screen.findByTestId('installed-apps-remove-dialog');
    // #3498 ST-3 — role=alertdialog via the shared destructive-confirm primitive.
    expect(dialog).toHaveAttribute('role', 'alertdialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    // The primitive generates the title id; the retired element id is gone.
    expect(dialog).not.toHaveAttribute('aria-labelledby', 'installed-apps-remove-dialog-heading');
    expect(document.getElementById('installed-apps-remove-dialog-heading')).toBeNull();
    expect(RemoveInstalledAppDialogModule).not.toHaveProperty('REMOVE_DIALOG_HEADING_ID');
    const title = screen.getByTestId('installed-apps-remove-title');
    expect(title).toHaveTextContent(removalDialogTitle('Gone App'));
    expect(title).toHaveTextContent('Remove Gone App?');
    expect(dialog).toHaveAttribute('aria-labelledby', title.id);

    const disclosure = screen.getByTestId('installed-apps-remove-disclosure');
    expect(disclosure).toHaveTextContent(removalDisclosureSentence(target));
    // The disclosure states the data is KEPT, and nothing happens yet.
    expect(disclosure).toHaveTextContent('kept');
    expect(clientMock.remove).not.toHaveBeenCalled();
    expect(screen.getByTestId('installed-apps-remove-confirm')).toHaveTextContent(
      REMOVE_CONFIRM_LABEL,
    );
    expect(screen.getByTestId('installed-apps-remove-cancel')).toHaveTextContent(
      REMOVE_CANCEL_LABEL,
    );
    // Initial focus is Cancel — never the destructive default.
    await waitFor(() => expect(screen.getByTestId('installed-apps-remove-cancel')).toHaveFocus());

    fireEvent.click(screen.getByTestId('installed-apps-remove-cancel'));
    await waitFor(() =>
      expect(screen.queryByTestId('installed-apps-remove-dialog')).toBeNull(),
    );
    expect(clientMock.remove).not.toHaveBeenCalled();
    expect(storeMock.forget).not.toHaveBeenCalled();
    // Focus returns to the Remove control that opened the dialog (triggerRef).
    await waitFor(() => expect(removeButton).toHaveFocus());
  });

  it('Escape cancels through the primitive and returns focus to the Remove trigger, removing nothing', async () => {
    const user = userEvent.setup();
    const target = lifecycleEntry({ id: 'gone', displayName: 'Gone App' });
    storeMock.status = { entries: [target], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    const removeButton = screen.getByTestId('installed-apps-remove');
    fireEvent.click(removeButton);
    await screen.findByTestId('installed-apps-remove-dialog');
    await waitFor(() => expect(screen.getByTestId('installed-apps-remove-cancel')).toHaveFocus());

    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(screen.queryByTestId('installed-apps-remove-dialog')).toBeNull(),
    );
    expect(clientMock.remove).not.toHaveBeenCalled();
    expect(storeMock.forget).not.toHaveBeenCalled();
    await waitFor(() => expect(removeButton).toHaveFocus());
  });

  it('confirm runs the removal and drops the row from the store', async () => {
    const target = lifecycleEntry({ id: 'gone', displayName: 'Gone App' });
    storeMock.status = { entries: [target], loading: false, settled: true, error: null };
    // Mirror the real store: a successful removal forgets the row.
    storeMock.forget = vi.fn((id: string) => {
      storeMock.status = {
        ...storeMock.status,
        entries: storeMock.status.entries.filter((entry) => entry.id !== id),
      };
    });
    clientMock.remove = vi.fn(async () => ({
      appId: 'gone',
      removed: true,
      dataKept: true,
      dataTables: [],
    }));
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-remove'));
    await screen.findByTestId('installed-apps-remove-dialog');
    await act(async () => {
      fireEvent.click(screen.getByTestId('installed-apps-remove-confirm'));
    });

    await waitFor(() => expect(clientMock.remove).toHaveBeenCalledWith('gone'));
    await waitFor(() => expect(storeMock.forget).toHaveBeenCalledWith('gone'));
    // Shipped post-removal rAF hand-off: the last row's removal lands on the
    // install control (the row's own trigger is gone from the list).
    await waitFor(() => expect(screen.getByTestId('installed-apps-install-button')).toHaveFocus());
  });

  it('confirm hands focus to the next row toggle after a successful removal', async () => {
    const first = lifecycleEntry({ id: 'a', displayName: 'A' });
    const second = lifecycleEntry({ id: 'b', displayName: 'B' });
    storeMock.status = { entries: [first, second], loading: false, settled: true, error: null };
    storeMock.forget = vi.fn((id: string) => {
      storeMock.status = {
        ...storeMock.status,
        entries: storeMock.status.entries.filter((entry) => entry.id !== id),
      };
    });
    clientMock.remove = vi.fn(async () => ({
      appId: 'a',
      removed: true,
      dataKept: true,
      dataTables: [],
    }));
    renderWithChakra(<InstalledAppsSettings />);

    const rows = screen.getAllByTestId('installed-apps-entry');
    fireEvent.click(within(rows[0]).getByTestId('installed-apps-remove'));
    await screen.findByTestId('installed-apps-remove-dialog');
    await act(async () => {
      fireEvent.click(screen.getByTestId('installed-apps-remove-confirm'));
    });

    await waitFor(() => expect(clientMock.remove).toHaveBeenCalledWith('a'));
    await waitFor(() => expect(storeMock.forget).toHaveBeenCalledWith('a'));
    const nextToggle = within(rows[1]).getByTestId('installed-apps-disable');
    await waitFor(() => expect(nextToggle).toHaveFocus());
  });

  it('SEAM PIN (R-2.2b) — with the parent rAF suppressed, a first-of-two removal settles on the next row toggle, never the section h2', async () => {
    // Spec #3498 ST-2/ST-3 (round 2). The parent's rAF hand-off is stubbed to a
    // no-op so the shared primitive's close return is the ONLY writer: it reads
    // `triggerRef.current`, which the carrier re-points to the connected next
    // control BEFORE closing. Reverting that re-point leaves the ref on the
    // removed row's detached Remove control, so the close effect falls back to
    // the pane `<h2>` (`settings-section-title`) and this pin reddens.
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
    try {
      const first = lifecycleEntry({ id: 'a', displayName: 'A' });
      const second = lifecycleEntry({ id: 'b', displayName: 'B', state: 'disabled' });
      storeMock.status = { entries: [first, second], loading: false, settled: true, error: null };
      storeMock.forget = vi.fn((id: string) => {
        storeMock.status = {
          ...storeMock.status,
          entries: storeMock.status.entries.filter((entry) => entry.id !== id),
        };
      });
      clientMock.remove = vi.fn(async () => ({
        appId: 'a',
        removed: true,
        dataKept: true,
        dataTables: [],
      }));
      renderWithChakra(<InstalledAppsSettings />);

      const rows = screen.getAllByTestId('installed-apps-entry');
      fireEvent.click(within(rows[0]).getByTestId('installed-apps-remove'));
      await screen.findByTestId('installed-apps-remove-dialog');
      await act(async () => {
        fireEvent.click(screen.getByTestId('installed-apps-remove-confirm'));
      });

      await waitFor(() => expect(storeMock.forget).toHaveBeenCalledWith('a'));
      const nextToggle = within(rows[1]).getByTestId('installed-apps-enable');
      await waitFor(() => expect(nextToggle).toHaveFocus());
      expect(document.activeElement).toBe(nextToggle);
      expect(document.activeElement).not.toBe(screen.getByTestId('settings-section-title'));
      expect(document.activeElement?.tagName).not.toBe('H2');
    } finally {
      rafSpy.mockRestore();
    }
  });

  it('SEAM PIN (R-2.2b, last row) — with the parent rAF suppressed, a last-row removal settles on installed-apps-install-button, never the section h2', async () => {
    // Spec #3498 ST-2/ST-3 (round 2). Same discriminating seam as the sibling
    // pin: the close effect alone must land on the connected fallback target
    // (the install control) — never the pane `<h2>`.
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
    try {
      const target = lifecycleEntry({ id: 'only', displayName: 'Only App' });
      storeMock.status = { entries: [target], loading: false, settled: true, error: null };
      storeMock.forget = vi.fn((id: string) => {
        storeMock.status = {
          ...storeMock.status,
          entries: storeMock.status.entries.filter((entry) => entry.id !== id),
        };
      });
      clientMock.remove = vi.fn(async () => ({
        appId: 'only',
        removed: true,
        dataKept: true,
        dataTables: [],
      }));
      renderWithChakra(<InstalledAppsSettings />);

      fireEvent.click(screen.getByTestId('installed-apps-remove'));
      await screen.findByTestId('installed-apps-remove-dialog');
      await act(async () => {
        fireEvent.click(screen.getByTestId('installed-apps-remove-confirm'));
      });

      await waitFor(() => expect(storeMock.forget).toHaveBeenCalledWith('only'));
      const installButton = screen.getByTestId('installed-apps-install-button');
      await waitFor(() => expect(installButton).toHaveFocus());
      expect(document.activeElement).toBe(installButton);
      expect(document.activeElement).not.toBe(screen.getByTestId('settings-section-title'));
      expect(document.activeElement?.tagName).not.toBe('H2');
    } finally {
      rafSpy.mockRestore();
    }
  });

  it('a removal refusal closes the dialog and reports in the ONE pane slot', async () => {
    const target = lifecycleEntry({ id: 'gone', displayName: 'Gone App' });
    storeMock.status = { entries: [target], loading: false, settled: true, error: null };
    clientMock.remove = vi.fn(async () => {
      throw { code: 'io_error', detail: 'a file is still open' };
    });
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-remove'));
    await screen.findByTestId('installed-apps-remove-dialog');
    fireEvent.click(screen.getByTestId('installed-apps-remove-confirm'));

    const refusal = await screen.findByTestId('installed-apps-action-refusal');
    expect(refusal).toHaveAttribute('data-refusal-code', 'io_error');
    await waitFor(() =>
      expect(screen.queryByTestId('installed-apps-remove-dialog')).toBeNull(),
    );
    // No second refusal hook inside the dialog (G-266 — one owner per hook).
    expect(screen.queryByTestId('installed-apps-remove-dialog-refusal')).toBeNull();
    expect(storeMock.forget).not.toHaveBeenCalled();
  });
});

describe('#3144 — the removal disclosure sentence', () => {
  it('names the data treatment specifically and never hedges the keep', () => {
    const withTables = lifecycleEntry({
      id: 'a',
      displayName: 'With Tables',
      capabilities: {
        appId: 'a',
        declared: ['data.tables'],
        highRisk: [],
        consented: [],
      },
    });
    expect(removalDisclosureSentence(withTables)).toBe(
      'Removing With Tables removes it from Fredo and from the launcher. Its stored data is kept, in the tables it declared.',
    );

    const noTables = lifecycleEntry({ id: 'b', displayName: 'No Tables' });
    expect(removalDisclosureSentence(noTables)).toBe(
      'Removing No Tables removes it from Fredo and from the launcher. Nothing of its own is removed. Its stored data is kept.',
    );
  });

  it('names the application in the dialog title (removalDialogTitle retained verbatim)', () => {
    expect(removalDialogTitle('Gone App')).toBe('Remove Gone App?');
    expect(removalDialogTitle('With Tables')).toBe('Remove With Tables?');
  });
});

describe('#3144 — the widened grants section (all declared capabilities)', () => {
  function ordinaryEntry(id = 'qa3146-app-a', displayName = 'QA3146 App A'): InstalledAppEntry {
    return lifecycleEntry({
      id,
      displayName,
      capabilities: { appId: id, declared: ['data.tables'], highRisk: [], consented: [] },
    });
  }

  it('shows an ordinary line with NO control, tagged ordinary, and reads data-consent-state none', () => {
    storeMock.status = { entries: [ordinaryEntry()], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);

    const row = consentRow('qa3146-app-a');
    expect(row).toHaveAttribute('data-consent-state', 'none');
    const line = row.querySelector('[data-capability="data.tables"]');
    expect(line).not.toBeNull();
    expect(line).toHaveAttribute('data-capability-class', 'ordinary');
    expect(line).toHaveTextContent(ORDINARY_CLASS_TAG);
    expect(line).toHaveTextContent(CAPABILITY_DECLARED_COPY['data.tables'].consequence);
    // Not presented as a grant: no chip, no control.
    expect(within(row).queryByText(CONSENT_STATE_ALLOWED)).toBeNull();
    expect(within(row).queryByText(CONSENT_STATE_NOT_ALLOWED)).toBeNull();
    expect(row.querySelectorAll('button')).toHaveLength(0);
  });

  it('a zero-capability row reads none, has no high-risk line, and renders grants-empty INSIDE it', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'qa3146-no-capabilities', displayName: 'No Caps' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    const row = consentRow('qa3146-no-capabilities');
    expect(row).toHaveAttribute('data-consent-state', 'none');
    expect(row.querySelector('[data-capability-class="high-risk"]')).toBeNull();
    expect(within(row).getByTestId('installed-apps-grants-empty')).toHaveTextContent(
      GRANTS_EMPTY_LINE,
    );
  });

  it('reports allowed / not-allowed / none per the adjudicated rule (10.2)', () => {
    const allConsented = lifecycleEntry({
      id: 'all',
      displayName: 'All',
      capabilities: {
        appId: 'all',
        declared: ['high-risk.database-query'],
        highRisk: ['high-risk.database-query'],
        consented: ['high-risk.database-query'],
      },
    });
    const someUnconsented = lifecycleEntry({
      id: 'some',
      displayName: 'Some',
      capabilities: {
        appId: 'some',
        declared: ['high-risk.database-query', 'high-risk.database-reset'],
        highRisk: ['high-risk.database-query', 'high-risk.database-reset'],
        consented: ['high-risk.database-query'],
      },
    });
    const noneHighRisk = lifecycleEntry({
      id: 'none',
      displayName: 'None',
      capabilities: { appId: 'none', declared: ['data.tables'], highRisk: [], consented: [] },
    });
    storeMock.status = {
      entries: [allConsented, someUnconsented, noneHighRisk],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    expect(consentRow('all')).toHaveAttribute('data-consent-state', 'allowed');
    expect(consentRow('some')).toHaveAttribute('data-consent-state', 'not-allowed');
    expect(consentRow('none')).toHaveAttribute('data-consent-state', 'none');
  });

  it('is present even when no application declares a high-risk capability (Adjudication 10.1)', () => {
    storeMock.status = { entries: [ordinaryEntry()], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);
    expect(screen.getByTestId('installed-apps-consent-section')).toBeInTheDocument();
    expect(screen.getAllByTestId('installed-apps-consent-row')).toHaveLength(1);
  });

  it('is absent when the list is empty (never an empty heading)', () => {
    storeMock.status = { entries: [], loading: false, settled: true, error: null };
    renderWithChakra(<InstalledAppsSettings />);
    expect(screen.queryByTestId('installed-apps-consent-section')).toBeNull();
    expect(screen.getByTestId('installed-apps-empty')).toBeInTheDocument();
  });
});

// ── Spec #3241 — S3, the mode badge on the settings row (R-3.3) ────────────

describe('#3241 — S3 the settings row carries the mode', () => {
  it('a development row carries data-app-mode, the badge, and the token as text', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ mode: 'development' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    const row = screen.getByTestId('installed-apps-entry');
    expect(row).toHaveAttribute('data-app-mode', 'development');

    // The shared badge — the ONE renderer, so this word cannot drift from S4's.
    const badge = screen.getByTestId('installed-apps-entry-mode');
    expect(badge.textContent).toBe('Development');

    // INV-4: the lifecycle vocabulary is untouched and SEPARATE.
    expect(row).toHaveAttribute('data-app-state', 'working');
    // Exactly one state chip per row — the badge is an ADJACENT SIBLING, so the
    // shipped cardinality assertion still holds.
    expect(screen.getAllByTestId('installed-apps-entry-state')).toHaveLength(1);
  });

  it('a released row carries data-app-mode="released", NO badge node and no token in its text', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ mode: 'released' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    // The surface exists and shows the released entry — absence against an empty
    // list would be vacuous (G-469 / UI/UX D-9a).
    const row = screen.getByTestId('installed-apps-entry');
    expect(row).toHaveTextContent('QA3147 Valid');

    // The attribute is ALWAYS present, so a missing one can never read as released.
    expect(row).toHaveAttribute('data-app-mode', 'released');
    expect(screen.queryByTestId('installed-apps-entry-mode')).toBeNull();
    expect(row.textContent).not.toContain('Development');
  });

  it('keeps the mode beside a TURNED-OFF state (two independent facts, not a contradiction)', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ mode: 'development', state: 'disabled' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    const row = screen.getByTestId('installed-apps-entry');
    expect(row).toHaveAttribute('data-app-state', 'disabled');
    expect(row).toHaveAttribute('data-app-mode', 'development');
    expect(screen.getByTestId('installed-apps-entry-mode')).toHaveTextContent('Development');
    expect(within(row).getByText(STATE_WORDS.disabled)).toBeTruthy();
  });

  it('keeps the mode beside a FAILING state (broken and development are different facts)', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ mode: 'development', state: 'failing', failureCode: 'integrity_mismatch' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    const row = screen.getByTestId('installed-apps-entry');
    expect(row).toHaveAttribute('data-app-state', 'failing');
    expect(row).toHaveAttribute('data-app-mode', 'development');
    expect(screen.getByTestId('installed-apps-entry-mode')).toHaveTextContent('Development');
  });

  it('leaves the shipped no-description slot byte-identical (Spec #3244 must survive)', () => {
    // The #3244 contract: an absent description renders the typed muted marker at
    // its own hook. The badge is added BESIDE the state chip, so it can never
    // displace this slot.
    storeMock.status = {
      entries: [lifecycleEntry({ mode: 'development', description: undefined })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);

    const noDescription = screen.getByTestId('installed-apps-entry-no-description');
    expect(noDescription.textContent).toBe(NO_DESCRIPTION_MARKER);
    // Both the marker and the mode badge are present — the badge did not replace it.
    expect(screen.getByTestId('installed-apps-entry-mode')).toBeTruthy();
  });
});

// ── Spec #3241 — the shipped way to load a development build (R-3.1 / R-3.7) ──

describe('#3241 — the development load control', () => {
  it('is a TEXT button whose visible label IS its accessible name', () => {
    renderWithChakra(<InstalledAppsSettings />);

    const button = screen.getByTestId('installed-apps-install-development-button');
    // Text button, never icon-only: its text content is the full label.
    expect(button.textContent).toBe(INSTALL_DEVELOPMENT_BUTTON_LABEL);
    expect(INSTALL_DEVELOPMENT_BUTTON_LABEL).toBe('Load development build...');
    // No `aria-label` override — the visible label is the name, so they cannot diverge.
    expect(button.getAttribute('aria-label')).toBeNull();
    expect(screen.getByRole('button', { name: 'Load development build...' })).toBe(button);
  });

  it('calls installDevelopmentPackage and records the returned entry', async () => {
    const developmentEntry: InstalledAppEntry = {
      ...ENTRY,
      id: 'dev.example.wip',
      displayName: 'Example WIP',
      mode: 'development',
    };
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.installDevelopment = vi.fn(async () => developmentEntry);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-development-button'));
    // Spec #3463/#3531: the development control opens the warning gate, then the
    // check, then the report dialog; the install runs only on the report's install.
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));

    // The SAME check ran (no archivePath — the picker opens once), and no install
    // wrapper is called before the user's install choice in the report dialog.
    await screen.findByTestId('security-report-dialog');
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(1);
    expect(clientMock.checkSecurity.mock.calls[0]).toEqual([]);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
    expect(clientMock.install).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('security-report-install'));

    await waitFor(() => expect(clientMock.installDevelopment).toHaveBeenCalledTimes(1));
    // R-3.2: the install uses the report's resolved archivePath — no second picker.
    expect(clientMock.installDevelopment).toHaveBeenCalledWith(REPORT_ARCHIVE_PATH);
    // The ordinary install is NOT the one that ran.
    expect(clientMock.install).not.toHaveBeenCalled();
    expect(storeMock.record).toHaveBeenCalledWith(developmentEntry);

    // The development sentence — NOT the shipped install sentence, which omits the
    // one fact the user just chose.
    const success = await screen.findByTestId('installed-apps-install-success');
    expect(success).toHaveTextContent(
      'Example WIP was loaded as a development build. Open it from the launcher, under Third-party apps.',
    );
    expect(success).not.toHaveTextContent('is installed.');
  });

  it('controls stay live after a refusal (R-3.5 applied to the new control)', async () => {
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.installDevelopment = vi.fn(async () => {
      throw { code: 'io_error', detail: 'disk full' };
    });
    renderWithChakra(<InstalledAppsSettings />);

    const button = screen.getByTestId('installed-apps-install-development-button');
    fireEvent.click(button);
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));
    fireEvent.click(await screen.findByTestId('security-report-install'));

    const refusal = await screen.findByTestId('installed-apps-refusal');
    expect(refusal).toHaveAttribute('data-refusal-code', 'io_error');

    // The refusal is DATA on screen, never a wedged surface: BOTH install controls
    // are live again, and the label survived (no spinner replaced it).
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-development-button')).not.toBeDisabled();
      expect(screen.getByTestId('installed-apps-install-button')).not.toBeDisabled();
    });
    expect(screen.getByTestId('installed-apps-install-development-button').textContent).toBe(
      INSTALL_DEVELOPMENT_BUTTON_LABEL,
    );
  });

  it('disables BOTH install controls while either load is in flight (one verdict slot)', async () => {
    let release: (() => void) | undefined;
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.installDevelopment = vi.fn(
      () =>
        new Promise<InstalledAppEntry>((resolve) => {
          release = () => resolve({ ...ENTRY, mode: 'development' });
        }),
    );
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-development-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));
    fireEvent.click(await screen.findByTestId('security-report-install'));

    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-development-button')).toBeDisabled();
      expect(screen.getByTestId('installed-apps-install-button')).toBeDisabled();
    });

    release?.();
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-development-button')).not.toBeDisabled();
    });
  });
});

// ── Spec #3463 — the third-party insecurity warning gate (R-2.1 … R-2.3) ──────

describe('#3463 — the Settings install flow is gated on the warning dialog', () => {
  it('F-3: activating the install control opens the dialog and calls NO install wrapper before acknowledge', async () => {
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));

    const dialog = await screen.findByTestId('third-party-warning-dialog');
    expect(dialog).toHaveAttribute('role', 'alertdialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('third-party-warning-title').textContent).toBe(
      THIRD_PARTY_WARNING_TITLE,
    );
    expect(screen.getByTestId('third-party-warning-body').textContent).toBe(
      THIRD_PARTY_WARNING_BODY,
    );
    expect(screen.getByTestId('third-party-warning-decline')).toBeInTheDocument();
    expect(screen.getByTestId('third-party-warning-acknowledge')).toBeInTheDocument();
    // Nothing is picked, checked or installed before the explicit acknowledge.
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(0);
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
    expect(screen.queryByTestId('security-report-dialog')).toBeNull();
    expect(screen.queryByTestId('installed-apps-install-success')).toBeNull();
    expect(screen.queryByTestId('installed-apps-refusal')).toBeNull();

    fireEvent.click(screen.getByTestId('third-party-warning-acknowledge'));

    // R-1.1: the check runs (no archivePath — the picker opens once) BEFORE any
    // install command, and its report opens the dialog; still no install call.
    const reportDialog = await screen.findByTestId('security-report-dialog');
    expect(reportDialog).toBeInTheDocument();
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(1);
    expect(clientMock.checkSecurity.mock.calls[0]).toEqual([]);
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
    await waitFor(() => expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull());

    // R-3.2: only the report dialog's install action calls the install wrapper,
    // with the report's resolved archivePath (no second picker).
    fireEvent.click(screen.getByTestId('security-report-install'));
    await waitFor(() => expect(clientMock.install).toHaveBeenCalledTimes(1));
    expect(clientMock.install).toHaveBeenCalledWith(REPORT_ARCHIVE_PATH);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
    expect(clientMock.checkSecurity.mock.invocationCallOrder[0]).toBeLessThan(
      clientMock.install.mock.invocationCallOrder[0],
    );
    await waitFor(() => expect(screen.queryByTestId('security-report-dialog')).toBeNull());
  });

  it('F-3: activating the development-load control opens the dialog and calls NO install wrapper before acknowledge', async () => {
    const developmentEntry: InstalledAppEntry = {
      ...ENTRY,
      id: 'dev.example.wip',
      displayName: 'Example WIP',
      mode: 'development',
    };
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.installDevelopment = vi.fn(async () => developmentEntry);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-development-button'));

    expect(await screen.findByTestId('third-party-warning-dialog')).toBeInTheDocument();
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(0);
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);

    fireEvent.click(screen.getByTestId('third-party-warning-acknowledge'));

    // R-5.6: the development path runs the SAME check and report dialog.
    await screen.findByTestId('security-report-dialog');
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(1);
    expect(clientMock.checkSecurity.mock.calls[0]).toEqual([]);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);

    fireEvent.click(screen.getByTestId('security-report-install'));
    await waitFor(() => expect(clientMock.installDevelopment).toHaveBeenCalledTimes(1));
    expect(clientMock.installDevelopment).toHaveBeenCalledWith(REPORT_ARCHIVE_PATH);
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.checkSecurity.mock.invocationCallOrder[0]).toBeLessThan(
      clientMock.installDevelopment.mock.invocationCallOrder[0],
    );
  });

  it('F-7/F-9: decline installs nothing and renders the role=alert decline strip', async () => {
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    await screen.findByTestId('third-party-warning-dialog');

    fireEvent.click(screen.getByTestId('third-party-warning-decline'));

    const strip = await screen.findByTestId('installed-apps-install-declined');
    expect(strip).toHaveAttribute('role', 'alert');
    expect(strip).toHaveTextContent(THIRD_PARTY_INSTALL_DECLINED_SENTENCE);
    expect(strip).toHaveTextContent(
      'Nothing was installed — you declined the third-party app warning.',
    );
    // Not a refusal code block.
    expect(strip).not.toHaveAttribute('data-refusal-code');
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
    expect(screen.queryByTestId('installed-apps-install-success')).toBeNull();
    expect(screen.queryByTestId('installed-apps-refusal')).toBeNull();
  });

  it('F-9: Escape dismissal declines (never acknowledges) and shows the decline strip', async () => {
    const user = userEvent.setup();
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-development-button'));
    await screen.findByTestId('third-party-warning-dialog');
    await waitFor(() =>
      expect(screen.getByTestId('third-party-warning-decline')).toHaveFocus(),
    );

    await user.keyboard('{Escape}');

    const strip = await screen.findByTestId('installed-apps-install-declined');
    expect(strip).toHaveAttribute('role', 'alert');
    expect(strip).toHaveTextContent(THIRD_PARTY_INSTALL_DECLINED_SENTENCE);
    await waitFor(() => expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull());
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
  });

  it('decline strip lifecycle: cleared when either install control reopens the gate, and on acknowledge', async () => {
    const developmentEntry: InstalledAppEntry = { ...ENTRY, mode: 'development' };
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.installDevelopment = vi.fn(async () => developmentEntry);
    renderWithChakra(<InstalledAppsSettings />);

    // No strip before any decline.
    expect(screen.queryByTestId('installed-apps-install-declined')).toBeNull();

    // Decline once.
    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    await screen.findByTestId('third-party-warning-dialog');
    fireEvent.click(screen.getByTestId('third-party-warning-decline'));
    await screen.findByTestId('installed-apps-install-declined');

    // Activating a control again clears the strip and reopens the gate.
    fireEvent.click(screen.getByTestId('installed-apps-install-development-button'));
    await screen.findByTestId('third-party-warning-dialog');
    expect(screen.queryByTestId('installed-apps-install-declined')).toBeNull();
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(0);
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);

    // Acknowledge closes the dialog, runs the check and opens the report; no
    // strip appears, and the install runs only on the report's install action.
    fireEvent.click(screen.getByTestId('third-party-warning-acknowledge'));
    await screen.findByTestId('security-report-dialog');
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('installed-apps-install-declined')).toBeNull();

    fireEvent.click(screen.getByTestId('security-report-install'));
    await waitFor(() => expect(clientMock.installDevelopment).toHaveBeenCalledTimes(1));
    expect(clientMock.installDevelopment).toHaveBeenCalledWith(REPORT_ARCHIVE_PATH);
    expect(screen.queryByTestId('installed-apps-install-declined')).toBeNull();
  });

  it('adds no Open control to the pane (registry view unchanged)', () => {
    storeMock.status = {
      entries: [lifecycleEntry({ id: 'ok', displayName: 'Ok App', state: 'working' })],
      loading: false,
      settled: true,
      error: null,
    };
    renderWithChakra(<InstalledAppsSettings />);
    expect(screen.queryByRole('button', { name: /^Open\b/i })).toBeNull();
  });

  /**
   * F-31 / E-4 — the Settings install flow owns a SYNCHRONOUS re-entrancy latch
   * (`installInFlightRef`): two activations of the acknowledge control inside
   * one task (a double-click) start at most ONE install flow and ONE native
   * picker. The two click events are dispatched inside a single `act` so no
   * re-render can flush between them — a state-only guard (`installing`) is
   * still `false` in the second handler's stale closure in that window.
   *
   * StrictMode / double-invoke consideration (FIX-2): the latch lives in the
   * event-handler path, is set synchronously BEFORE the first `await`, and is
   * released only when the install promise settles (`finally`). React's
   * StrictMode double-invokes renders and effects, not event handlers, and the
   * latch owns no effect state — so rendering under StrictMode cannot duplicate
   * the flow; it is included as a guard that exactly one `installPackage` call
   * still occurs.
   */
  it('F-31 / E-4: two synchronous activations of acknowledge start at most one install flow', async () => {
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(
      <React.StrictMode>
        <InstalledAppsSettings />
      </React.StrictMode>,
    );

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    await screen.findByTestId('third-party-warning-dialog');
    const acknowledge = screen.getByTestId('third-party-warning-acknowledge');

    await act(async () => {
      acknowledge.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      acknowledge.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    // The latch guards the CHECK step: one check (one picker), and the report
    // dialog opens — no install command is called until the user's install action.
    await waitFor(() => expect(clientMock.checkSecurity).toHaveBeenCalledTimes(1));
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull());
    expect(await screen.findByTestId('security-report-dialog')).toBeInTheDocument();
  });

  it('F-31: a refused install releases the latch so a later activation starts a fresh flow', async () => {
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.install = vi
      .fn()
      .mockRejectedValueOnce({ code: 'io_error', detail: 'disk full' })
      .mockResolvedValueOnce(ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    // Single activation runs the check once and the report's install wrapper
    // exactly once (control leg).
    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    await screen.findByTestId('third-party-warning-dialog');
    fireEvent.click(screen.getByTestId('third-party-warning-acknowledge'));
    fireEvent.click(await screen.findByTestId('security-report-install'));
    await waitFor(() => expect(clientMock.install).toHaveBeenCalledTimes(1));
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(1);
    expect(clientMock.installDevelopment).not.toHaveBeenCalled();

    // The refusal still renders in its slot and the controls stay live.
    const refusal = await screen.findByTestId('installed-apps-refusal');
    expect(refusal).toHaveAttribute('data-refusal-code', 'io_error');
    expect(screen.getByTestId('installed-apps-refusal-reason')).toHaveTextContent(
      INSTALL_REFUSAL_COPY.io_error,
    );
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-button')).not.toBeDisabled();
    });

    // Latch released: a fresh activation reopens the dialog, runs a fresh check
    // and the second install choice calls the wrapper again (count increments).
    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    await screen.findByTestId('third-party-warning-dialog');
    fireEvent.click(screen.getByTestId('third-party-warning-acknowledge'));
    fireEvent.click(await screen.findByTestId('security-report-install'));
    await waitFor(() => expect(clientMock.install).toHaveBeenCalledTimes(2));
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(2);
    expect(clientMock.installDevelopment).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull());
    expect(await screen.findByTestId('installed-apps-install-success')).toBeInTheDocument();
  });
});

// ── Spec #3531 — the Settings pane check → report → decision flow ─────────────

describe('#3531 — the advisory security-check report flow', () => {
  it('R-1.4: a cancelled check closes the flow silently — no report, no strip, no install, controls live', async () => {
    clientMock.checkSecurity = vi.fn(async () => ({ kind: 'cancelled' as const }));
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));

    await waitFor(() => expect(clientMock.checkSecurity).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-button')).not.toBeDisabled();
      expect(screen.getByTestId('installed-apps-install-development-button')).not.toBeDisabled();
    });
    expect(screen.queryByTestId('security-report-dialog')).toBeNull();
    expect(screen.queryByTestId('installed-apps-install-declined')).toBeNull();
    expect(screen.queryByTestId('installed-apps-security-declined')).toBeNull();
    expect(screen.queryByTestId('installed-apps-refusal')).toBeNull();
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
  });

  it('R-4.2 / R-5.2: a check rejection renders the existing refusal, opens no report and invokes no install (no_manifest)', async () => {
    clientMock.checkSecurity = vi.fn(async () => {
      throw { code: 'no_manifest', detail: 'no fredo-app.json at the archive root' };
    });
    clientMock.install = vi.fn(async () => ENTRY);
    clientMock.installDevelopment = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));

    const refusal = await screen.findByTestId('installed-apps-refusal');
    expect(refusal).toHaveAttribute('data-refusal-code', 'no_manifest');
    expect(screen.getByTestId('installed-apps-refusal-reason')).toHaveTextContent(
      INSTALL_REFUSAL_COPY.no_manifest,
    );
    expect(screen.queryByTestId('security-report-dialog')).toBeNull();
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-button')).not.toBeDisabled();
    });
  });

  it('R-4.2 / R-5.2: a check transport failure is the existing io_error refusal, no report, no install', async () => {
    clientMock.checkSecurity = vi.fn(async () => {
      throw { code: 'io_error', detail: 'the backend did not answer' };
    });
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-development-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));

    const refusal = await screen.findByTestId('installed-apps-refusal');
    expect(refusal).toHaveAttribute('data-refusal-code', 'io_error');
    expect(screen.queryByTestId('security-report-dialog')).toBeNull();
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-development-button')).not.toBeDisabled();
    });
  });

  it('R-3.3 / R-5.9: declining the report installs nothing and renders the report-decline strip, not the warning strip', async () => {
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));
    const reportDialog = await screen.findByTestId('security-report-dialog');
    expect(reportDialog).toHaveAttribute('role', 'dialog');
    expect(reportDialog).toHaveAttribute('aria-modal', 'true');

    fireEvent.click(screen.getByTestId('security-report-decline'));

    const strip = await screen.findByTestId('installed-apps-security-declined');
    expect(strip).toHaveAttribute('role', 'alert');
    expect(strip).toHaveTextContent(SECURITY_REPORT_DECLINED_SENTENCE);
    expect(strip).toHaveTextContent(
      'Nothing was installed — you chose not to install this package.',
    );
    expect(screen.queryByTestId('installed-apps-install-declined')).toBeNull();
    expect(screen.queryByTestId('security-report-dialog')).toBeNull();
    expect(clientMock.install).toHaveBeenCalledTimes(0);
    expect(clientMock.installDevelopment).toHaveBeenCalledTimes(0);
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-button')).not.toBeDisabled();
      expect(screen.getByTestId('installed-apps-install-development-button')).not.toBeDisabled();
    });
  });

  it('R-3.3: Escape on the report dialog routes to the decline path (same strip, no install)', async () => {
    const user = userEvent.setup();
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));
    await screen.findByTestId('security-report-dialog');
    await waitFor(() => expect(screen.getByTestId('security-report-decline')).toHaveFocus());

    await user.keyboard('{Escape}');

    const strip = await screen.findByTestId('installed-apps-security-declined');
    expect(strip).toHaveAttribute('role', 'alert');
    expect(strip).toHaveTextContent(SECURITY_REPORT_DECLINED_SENTENCE);
    await waitFor(() => expect(screen.queryByTestId('security-report-dialog')).toBeNull());
    expect(clientMock.install).toHaveBeenCalledTimes(0);
  });

  it('R-2.3 / R-3.1 / R-4.1 / R-4.3: a could-not-complete report is honest and never blocks — install still runs on the user choice', async () => {
    clientMock.checkSecurity = vi.fn(async () =>
      reportOutcome({
        result: 'could_not_complete',
        reason: 'companion_not_ready',
      }),
    );
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));
    const dialog = await screen.findByTestId('security-report-dialog');

    const resultWord = screen.getByTestId('security-report-result');
    expect(resultWord).toHaveTextContent(SECURITY_REPORT_RESULT_WORDS.could_not_complete);
    expect(resultWord).toHaveAttribute('data-result', 'could_not_complete');
    expect(resultWord.textContent).not.toBe('Pass');
    expect(screen.getByTestId('security-report-could-not-complete')).toHaveAttribute(
      'data-reason',
      'companion_not_ready',
    );
    expect(dialog).toHaveTextContent(SECURITY_REPORT_COULD_NOT_COMPLETE_LINE);
    expect(dialog).toHaveTextContent(SECURITY_REPORT_REASON_COPY.companion_not_ready);
    expect(screen.getByTestId('security-report-legend')).toHaveTextContent(SECURITY_REPORT_LEGEND);
    expect(screen.queryByTestId('security-report-finding')).toBeNull();

    // Advisory, never a gate: both actions are present and enabled.
    const installAction = screen.getByTestId('security-report-install');
    const declineAction = screen.getByTestId('security-report-decline');
    expect(installAction).toHaveTextContent(SECURITY_REPORT_INSTALL_LABEL);
    expect(declineAction).toHaveTextContent(SECURITY_REPORT_DECLINE_LABEL);
    expect(installAction).not.toBeDisabled();
    expect(declineAction).not.toBeDisabled();

    // R-3.5 / R-4.3: the user may still install; the normal command runs.
    fireEvent.click(installAction);
    await waitFor(() => expect(clientMock.install).toHaveBeenCalledTimes(1));
    expect(clientMock.install).toHaveBeenCalledWith(REPORT_ARCHIVE_PATH);
    expect(await screen.findByTestId('installed-apps-install-success')).toHaveTextContent(
      `${ENTRY.displayName} is installed.`,
    );
    await waitFor(() => expect(screen.queryByTestId('security-report-dialog')).toBeNull());
  });

  it('R-2.1 / R-2.4: a pass with zero findings shows the Pass word, the no-findings line and the legend', async () => {
    clientMock.checkSecurity = vi.fn(async () => reportOutcome({ result: 'pass', findings: [] }));
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));
    await screen.findByTestId('security-report-dialog');

    expect(screen.getByTestId('security-report-title')).toHaveTextContent(SECURITY_REPORT_TITLE);
    expect(screen.getByTestId('security-report-package')).toHaveTextContent(
      `${ENTRY.displayName} ${ENTRY.version}`,
    );
    expect(screen.getByTestId('security-report-result').textContent).toBe(
      SECURITY_REPORT_RESULT_WORDS.pass,
    );
    expect(screen.getByTestId('security-report-findings-empty')).toHaveTextContent(
      SECURITY_REPORT_NO_FINDINGS_LINE,
    );
    expect(screen.queryByTestId('security-report-finding')).toBeNull();
    expect(screen.getByTestId('security-report-legend')).toHaveTextContent(SECURITY_REPORT_LEGEND);
  });

  it('R-1.5 / R-5.8: while the check is in flight both install controls are busy and a second activation starts no second check', async () => {
    let release: ((outcome: ReturnType<typeof reportOutcome>) => void) | undefined;
    clientMock.checkSecurity = vi.fn(
      () =>
        new Promise<ReturnType<typeof reportOutcome>>((resolve) => {
          release = resolve;
        }),
    );
    clientMock.install = vi.fn(async () => ENTRY);
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    const acknowledge = await screen.findByTestId('third-party-warning-acknowledge');

    await act(async () => {
      acknowledge.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      acknowledge.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    // Both install controls are disabled and the active one is loading.
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-button')).toBeDisabled();
      expect(screen.getByTestId('installed-apps-install-development-button')).toBeDisabled();
    });
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(1);
    expect(clientMock.install).toHaveBeenCalledTimes(0);

    await act(async () => {
      release?.(reportOutcome());
    });

    await screen.findByTestId('security-report-dialog');
    await waitFor(() => {
      expect(screen.getByTestId('installed-apps-install-button')).not.toBeDisabled();
      expect(screen.getByTestId('installed-apps-install-development-button')).not.toBeDisabled();
    });
  });

  it('R-5.5 / R-5.9: a new install flow clears the report-decline strip and opens the warning first', async () => {
    clientMock.checkSecurity = vi.fn(async () => reportOutcome());
    renderWithChakra(<InstalledAppsSettings />);

    fireEvent.click(screen.getByTestId('installed-apps-install-button'));
    fireEvent.click(await screen.findByTestId('third-party-warning-acknowledge'));
    await screen.findByTestId('security-report-dialog');
    fireEvent.click(screen.getByTestId('security-report-decline'));
    await screen.findByTestId('installed-apps-security-declined');

    fireEvent.click(screen.getByTestId('installed-apps-install-development-button'));
    await screen.findByTestId('third-party-warning-dialog');
    expect(screen.queryByTestId('installed-apps-security-declined')).toBeNull();
    expect(screen.queryByTestId('security-report-dialog')).toBeNull();
    // Only the warning shows first; no check ran yet for the new flow.
    expect(clientMock.checkSecurity).toHaveBeenCalledTimes(1);
  });
});

// ── A11Y-REDUCED-MOTION — the consent Button and its loading Spinner (#3504 ST-6) ──

/**
 * The carrier's own source — the owning unit pin for the consent row's motion
 * suppression (A11Y-REDUCED-MOTION). Read with `readFileSync`, the same
 * instrument the addon-folder Skeleton pin uses
 * (`InstalledAppsSettings.addonFolder.test.tsx:185-191`).
 */
const INSTALLED_APPS_SOURCE = readFileSync(
  resolve(process.cwd(), 'src/applications/settings-app/components/InstalledAppsSettings.tsx'),
  'utf8',
);

describe('#3504 ST-6 — the consent Button and its loading Spinner carry the reduced-motion suppression', () => {
  const suppression = /_motionReduce=\{\{ transition: 'none', animation: 'none' \}\}/g;

  it('the consent Button and its loading Spinner carry the reduced-motion suppression (_motionReduce transition+animation none)', () => {
    // The suppression literal is the shipped SettingsSectionPrimitives form: the
    // Button's own default transition AND the loading Spinner's `animation: spin`
    // are each suppressed under `prefers-reduced-motion: reduce`. Exactly TWO
    // occurrences in the carrier — the Button prop and the Spinner in its
    // `spinner` prop (the addon-folder Skeleton/Buttons use the distinct
    // single-key literals and are untouched).
    expect(INSTALLED_APPS_SOURCE.match(suppression) ?? []).toHaveLength(2);

    // ... and BOTH live in the consent Button block (the Button prop + its
    // `spinner` prop's Spinner), not elsewhere in the carrier.
    const consentTestIdIndex = INSTALLED_APPS_SOURCE.indexOf("? 'installed-apps-consent-revoke'");
    expect(consentTestIdIndex).toBeGreaterThan(-1);
    const buttonStart = INSTALLED_APPS_SOURCE.lastIndexOf('<Button', consentTestIdIndex);
    const buttonEnd = INSTALLED_APPS_SOURCE.indexOf('</Button>', consentTestIdIndex);
    expect(buttonStart).toBeGreaterThan(-1);
    expect(buttonEnd).toBeGreaterThan(buttonStart);
    const consentButtonSource = INSTALLED_APPS_SOURCE.slice(
      buttonStart,
      buttonEnd + '</Button>'.length,
    );
    expect(consentButtonSource.match(suppression) ?? []).toHaveLength(2);
    expect(consentButtonSource).toContain(
      "_motionReduce={{ transition: 'none', animation: 'none' }}",
    );
    // The Button's default Spinner is replicated with its base props (mirrors
    // `@chakra-ui/react/dist/esm/components/loader/loader.js:11`) plus the same
    // suppression on the spinner element itself.
    expect(consentButtonSource).toContain(
      'spinner={<Spinner size="inherit" borderWidth="0.125em" color="inherit" _motionReduce={{ transition: \'none\', animation: \'none\' }} />}',
    );

    // Non-vacuity control: a synthetic consent Button WITHOUT the suppression
    // fails the same predicate (the count is 2, never 0).
    const synthetic = '<Button loading={busy} disabled={busy}>Allow</Button>';
    expect(synthetic.match(suppression) ?? []).toHaveLength(0);
    const unsuppressed = consentButtonSource.replaceAll(
      "_motionReduce={{ transition: 'none', animation: 'none' }}",
      '',
    );
    expect(unsuppressed).not.toBe(consentButtonSource);
    expect(unsuppressed.match(suppression) ?? []).toHaveLength(0);

    // Green-green control (G-522): the existing addon-folder Skeleton/Buttons
    // `_motionReduce` usages are untouched — 3 shipped + 2 new = 5 in the carrier.
    expect(INSTALLED_APPS_SOURCE.match(/_motionReduce=/g) ?? []).toHaveLength(5);
  });
});


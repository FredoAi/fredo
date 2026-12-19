/**
 * #3470 ST-1 — Settings catalogue + pure search matcher (QA rows Q-4, Q-12, Q-25).
 *
 * Pins the ONE data module the grouped Settings shell consumes:
 *  - Q-4 / Q-25: the catalogue contract — five `SETTINGS_GROUPS` in task order,
 *    the nine `SETTINGS_SECTIONS` entries' exact (id, group, order, heading,
 *    testId) table with the retained case-sensitive nav labels, the default
 *    section and the published constants.
 *  - Q-12: the pure `searchSettings(query, discovered?)` matcher — blank and
 *    whitespace-only queries, trimming, case-insensitivity, whitespace-split
 *    lowercased tokens, AND-of-substrings over label/keywords/setting labels,
 *    setting-label matches in declared order, section-placement discovered
 *    entries matching on `[label, ...keywords]`, in-section entries folding
 *    their label + keywords into their target static section (never their own
 *    row), candidate order (catalogue render order then discovered resolver
 *    order), and the no-match (`empty: true`) result.
 *
 * #3489 ST-5 re-cut: the discovered fixtures carry the new
 * `SettingsDiscoveredEntry` shape (`group`, `placement`, `targetSectionId?`,
 * non-empty `keywords`) and the matcher contract (keywords searchable;
 * in-section entries fold into their target static section).
 *
 * Pure module test — no DOM render, no mock, no fixture data from the app.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  LuActivity,
  LuAppWindow,
  LuBot,
  LuFileText,
  LuLayoutGrid,
  LuMonitorDot,
  LuPackageOpen,
  LuPalette,
  LuServer,
} from 'react-icons/lu';
import {
  APPLICATION_SETTINGS_SUBLIST_LABEL,
  DEFAULT_SETTINGS_SECTION_ID,
  SETTINGS_GROUPS,
  SETTINGS_NAV_ARIA_LABEL,
  SETTINGS_SEARCH_ARIA_LABEL,
  SETTINGS_SECTIONS,
  searchSettings,
  settingsAnchorAttributes,
} from '../settingsCatalog';
import type {
  SettingsAnchorProps,
  SettingsDiscoveredEntry,
  SettingsGroupId,
  SettingsHeadingMode,
} from '../settingsCatalog';

// ── Expected catalogue contract (the plan's binding table, verbatim) ─────────

const EXPECTED_GROUPS: ReadonlyArray<[SettingsGroupId, string]> = [
  ['general', 'General'],
  ['companion', 'Companion'],
  ['agent-data', 'Agent & data'],
  ['applications', 'Applications'],
  ['about', 'About'],
];

interface ExpectedSection {
  readonly id: string;
  readonly group: SettingsGroupId;
  readonly label: string;
  readonly order: number;
  readonly heading: SettingsHeadingMode;
  readonly testId: string;
}

const EXPECTED_SECTIONS: readonly ExpectedSection[] = [
  { id: 'appearance', group: 'general', label: 'Appearance', order: 0, heading: 'shell', testId: 'settings-nav-appearance' },
  { id: 'layout', group: 'general', label: 'Layout', order: 1, heading: 'shell', testId: 'settings-nav-layout' },
  { id: 'companion', group: 'companion', label: 'Companion', order: 0, heading: 'content', testId: 'settings-nav-companion' },
  { id: 'telemetry', group: 'agent-data', label: 'Telemetry', order: 0, heading: 'shell', testId: 'settings-nav-telemetry' },
  { id: 'ingest', group: 'agent-data', label: 'Background capture', order: 1, heading: 'shell', testId: 'settings-nav-ingest' },
  { id: 'postgres', group: 'agent-data', label: 'Database', order: 2, heading: 'shell', testId: 'settings-nav-postgres' },
  { id: 'apps', group: 'applications', label: 'Apps', order: 0, heading: 'content', testId: 'settings-nav-apps' },
  { id: 'installed-apps', group: 'applications', label: 'Third-party apps', order: 1, heading: 'content', testId: 'settings-nav-installed-apps' },
  { id: 'credits', group: 'about', label: 'Credits', order: 0, heading: 'content', testId: 'settings-nav-credits' },
];

/** QA row Q-25 — the retained nav labels, exact strings, case-sensitive. */
const RETAINED_LABELS: Readonly<Record<string, string>> = {
  companion: 'Companion',
  appearance: 'Appearance',
  telemetry: 'Telemetry',
  apps: 'Apps',
  ingest: 'Background capture',
  postgres: 'Database',
  layout: 'Layout',
  'installed-apps': 'Third-party apps',
  credits: 'Credits',
};

/** The declared setting labels + shipped anchor testids (R-2.5 anchor resolution data). */
const EXPECTED_SETTING_LABELS: Readonly<Record<string, ReadonlyArray<readonly [string, string | undefined]>>> = {
  appearance: [
    ['Desktop Background', 'desktop-background-chooser'],
    ['Theme Presets', undefined],
    ['Accent Colors', undefined],
    ['Backgrounds', undefined],
    ['Text', undefined],
    ['Status', undefined],
    ['Fonts', undefined],
    ['Reset to theme defaults', undefined],
  ],
  layout: [
    ['Enable layout management', 'layout-enabled-toggle'],
    ['Active layout', 'layout-active-select'],
    ['Zone gap', 'layout-gap-input'],
    ['Activation chord', 'layout-chord-select'],
    ['Layouts', undefined],
  ],
  companion: [
    ['Companion backend', 'companion-backend-mode'],
    ['Show Fredo Companion', undefined],
    ['Auto-return after inactivity', undefined],
    ['Sending while Fredo is replying', 'companion-send-during-reply'],
    ['Keep replies open after the pointer leaves', 'companion-reply-leave-grace'],
    ['Voice input', undefined],
  ],
  telemetry: [
    ['Tracing', undefined],
    ['Metrics', undefined],
    ['Logging', undefined],
    ['Retention', undefined],
    ['Min Log Level', undefined],
    ['Aggregation', undefined],
    ['Purge All Telemetry', undefined],
  ],
  ingest: [
    ['Start background capture when I sign in', 'settings-ingest-autostart-toggle'],
    ['Capture status', undefined],
  ],
  postgres: [
    ['Database password', 'settings-postgres-password'],
    ['Port mode', 'settings-postgres-port-mode'],
    ['Port', 'settings-postgres-port-input'],
    ['Log verbosity', 'settings-postgres-log-verbosity'],
    ['Apply', 'settings-postgres-apply'],
    ['Reset database', 'settings-postgres-reset'],
  ],
  apps: [
    ['Main window', undefined],
    ['Own window', undefined],
    ['Reset to default', undefined],
  ],
  'installed-apps': [
    ['Install application package', 'installed-apps-install-button'],
    ['Load development build', 'installed-apps-install-development-button'],
    ['Choose folder', 'settings-addon-folder-choose'],
    ['Change folder', 'settings-addon-folder-choose'],
    ['Clear', 'settings-addon-folder-clear'],
    ['Turn off', undefined],
    ['Turn on', undefined],
    ['Remove', undefined],
    ['Allow', undefined],
    ['Revoke', undefined],
  ],
  credits: [],
};

// ── Catalogue contract (Q-4, Q-25) ───────────────────────────────────────────

describe('#3470 ST-1 — Settings catalogue contract (Q-4, Q-25)', () => {
  it('publishes the five SETTINGS_GROUPS in task order with exact ids and labels', () => {
    expect(SETTINGS_GROUPS.map((group) => [group.id, group.label] as const)).toEqual(EXPECTED_GROUPS);
    expect(SETTINGS_GROUPS).toHaveLength(5);
  });

  it('publishes exactly nine SETTINGS_SECTIONS with the exact (id, group, order, heading, testId) contract table', () => {
    expect(SETTINGS_SECTIONS).toHaveLength(9);
    expect(
      SETTINGS_SECTIONS.map((entry) => ({
        id: entry.id,
        group: entry.group,
        label: entry.label,
        order: entry.order,
        heading: entry.heading,
        testId: entry.testId,
      })),
    ).toEqual(EXPECTED_SECTIONS);

    // Every id appears exactly once and every testId is unique.
    expect(new Set(SETTINGS_SECTIONS.map((entry) => entry.id)).size).toBe(9);
    expect(new Set(SETTINGS_SECTIONS.map((entry) => entry.testId)).size).toBe(9);
  });

  it('keeps every retained nav label unchanged — exact strings, case-sensitive (Q-25)', () => {
    const labelById = Object.fromEntries(SETTINGS_SECTIONS.map((entry) => [entry.id, entry.label]));
    expect(labelById).toEqual(RETAINED_LABELS);
  });

  it('opens on the companion section by default', () => {
    expect(DEFAULT_SETTINGS_SECTION_ID).toBe('companion');
    expect(SETTINGS_SECTIONS.some((entry) => entry.id === DEFAULT_SETTINGS_SECTION_ID)).toBe(true);
  });

  it('publishes the aria/sublist constants verbatim', () => {
    expect(APPLICATION_SETTINGS_SUBLIST_LABEL).toBe('Application settings');
    expect(SETTINGS_NAV_ARIA_LABEL).toBe('Settings sections');
    expect(SETTINGS_SEARCH_ARIA_LABEL).toBe('Search settings');
  });

  it('reuses the shipped react-icons/lu glyphs per section', () => {
    const iconById = Object.fromEntries(SETTINGS_SECTIONS.map((entry) => [entry.id, entry.icon]));
    expect(iconById).toEqual({
      companion: LuBot,
      appearance: LuPalette,
      telemetry: LuActivity,
      apps: LuAppWindow,
      ingest: LuMonitorDot,
      postgres: LuServer,
      layout: LuLayoutGrid,
      'installed-apps': LuPackageOpen,
      credits: LuFileText,
    });
  });

  it('declares the setting labels in declared order with their shipped anchor testids', () => {
    for (const entry of SETTINGS_SECTIONS) {
      expect(
        entry.settingLabels.map((settingLabel) => [settingLabel.label, settingLabel.anchorTestId] as const),
      ).toEqual(EXPECTED_SETTING_LABELS[entry.id]);
    }
  });

  it('indexes the Apps "Reset to default" label with the reset / reset to default keywords (R-4.2)', () => {
    const apps = SETTINGS_SECTIONS.find((entry) => entry.id === 'apps');
    expect(apps).toBeDefined();
    expect(apps?.keywords).toContain('reset');
    expect(apps?.keywords).toContain('reset to default');
    // The new label is appended after the two retained labels and carries no anchor.
    expect(
      apps?.settingLabels.map((settingLabel) => [settingLabel.label, settingLabel.anchorTestId] as const),
    ).toEqual([
      ['Main window', undefined],
      ['Own window', undefined],
      ['Reset to default', undefined],
    ]);
    // The keyword makes the apps section reachable by the reset vocabulary.
    expect(searchSettings('reset').matches.find((match) => match.sectionId === 'apps')).toEqual({
      sectionId: 'apps',
      matchedSettingLabels: ['Reset to default'],
    });
    expect(
      searchSettings('reset to default').matches.find((match) => match.sectionId === 'apps'),
    ).toEqual({ sectionId: 'apps', matchedSettingLabels: ['Reset to default'] });
  });
});

// ── searchSettings matcher (Q-12) ────────────────────────────────────────────

describe('#3470 ST-1 — searchSettings matcher (Q-12)', () => {
  it('returns the inactive result for a blank query', () => {
    expect(searchSettings('')).toEqual({ query: '', active: false, matches: [], empty: false });
  });

  it('treats a whitespace-only query as blank (trimmed first)', () => {
    expect(searchSettings('   \t \n  ')).toEqual({ query: '', active: false, matches: [], empty: false });
  });

  it('trims the query and reports the trimmed string', () => {
    const trimmed = searchSettings('  port  ');
    expect(trimmed.query).toBe('port');
    expect(trimmed.active).toBe(true);
    expect(trimmed.matches).toEqual(searchSettings('port').matches);
  });

  it('is case-insensitive (PORT, Port, pOrT give the identical matches; the reported query is the trimmed input)', () => {
    const expected = searchSettings('port').matches;
    expect(searchSettings('PORT').matches).toEqual(expected);
    expect(searchSettings('Port').matches).toEqual(expected);
    expect(searchSettings('pOrT').matches).toEqual(expected);
    // `query` is the trimmed input, case preserved (the no-results message echoes it).
    expect(searchSettings('  PoRt  ').query).toBe('PoRt');
  });

  it('matches on substrings — a token prefix matches too', () => {
    // 'tele' is a prefix of the Telemetry label.
    expect(searchSettings('tele').matches.map((match) => match.sectionId)).toEqual(['telemetry']);
    // 'buddy' matches only via a Companion keyword, with no setting label match.
    expect(searchSettings('buddy')).toEqual({
      query: 'buddy',
      active: true,
      matches: [{ sectionId: 'companion', matchedSettingLabels: [] }],
      empty: false,
    });
  });

  it('requires EVERY whitespace-split token to match at least one field of the same candidate', () => {
    // 'background capture' — both tokens match the ingest section (label/keywords).
    expect(searchSettings('background capture').matches.map((match) => match.sectionId)).toEqual(['ingest']);
    // 'database port' — one token via the label, the other via a keyword/setting label.
    expect(searchSettings('database port').matches.map((match) => match.sectionId)).toEqual(['postgres']);
    // Both tokens exist somewhere, but not in the same section → no match (AND, not OR).
    expect(searchSettings('background port')).toEqual({
      query: 'background port',
      active: true,
      matches: [],
      empty: true,
    });
  });

  it('returns matchedSettingLabels in declared order for labels matching EVERY query token', () => {
    expect(searchSettings('font').matches).toEqual([
      { sectionId: 'appearance', matchedSettingLabels: ['Fonts'] },
    ]);
    expect(searchSettings('theme').matches).toEqual([
      { sectionId: 'appearance', matchedSettingLabels: ['Theme Presets', 'Reset to theme defaults'] },
    ]);
    expect(searchSettings('install').matches).toEqual([
      { sectionId: 'installed-apps', matchedSettingLabels: ['Install application package'] },
    ]);
    expect(searchSettings('tracing').matches).toEqual([
      { sectionId: 'telemetry', matchedSettingLabels: ['Tracing'] },
    ]);
    // 'port' → the two postgres setting labels containing 'port', declared order.
    expect(searchSettings('port').matches).toEqual([
      { sectionId: 'postgres', matchedSettingLabels: ['Port mode', 'Port'] },
    ]);
    // 'zone gap' → both tokens must appear in each reported setting label.
    expect(searchSettings('zone gap').matches).toEqual([
      { sectionId: 'layout', matchedSettingLabels: ['Zone gap'] },
    ]);
  });

  it('populates no setting sub-lines for keyword-only matches', () => {
    expect(searchSettings('otlp').matches).toEqual([
      { sectionId: 'telemetry', matchedSettingLabels: [] },
    ]);
    expect(searchSettings('postgres').matches).toEqual([
      { sectionId: 'postgres', matchedSettingLabels: [] },
    ]);
  });

  it('returns active + empty for a zero-result query', () => {
    expect(searchSettings('zzzz-nothing')).toEqual({
      query: 'zzzz-nothing',
      active: true,
      matches: [],
      empty: true,
    });
  });

  it('matches section-placement discovered entries on label + keywords — empty settingLabels', () => {
    const discovered: readonly SettingsDiscoveredEntry[] = [
      {
        id: 'database-client.preferences',
        label: 'SQL Studio',
        icon: LuServer,
        order: 0,
        group: 'applications',
        placement: 'section',
        testId: 'settings-nav-database-client.preferences',
        heading: 'shell',
        keywords: ['sql', 'row limit'],
        settingLabels: [],
      },
      {
        id: 'terminal.defaults',
        label: 'Terminal',
        icon: LuServer,
        order: 1,
        group: 'applications',
        placement: 'section',
        testId: 'settings-nav-terminal.defaults',
        heading: 'shell',
        keywords: ['pty'],
        settingLabels: [],
      },
    ];

    // Label match → the discovered entry with no invented setting sub-lines.
    expect(searchSettings('terminal', discovered)).toEqual({
      query: 'terminal',
      active: true,
      matches: [{ sectionId: 'terminal.defaults', matchedSettingLabels: [] }],
      empty: false,
    });
    expect(searchSettings('sql studio', discovered).matches).toEqual([
      { sectionId: 'database-client.preferences', matchedSettingLabels: [] },
    ]);
    // Declared keywords are searchable on a section-placement entry.
    expect(searchSettings('row limit', discovered).matches).toEqual([
      { sectionId: 'database-client.preferences', matchedSettingLabels: [] },
    ]);
    expect(searchSettings('pty', discovered).matches).toEqual([
      { sectionId: 'terminal.defaults', matchedSettingLabels: [] },
    ]);
    // The discovered id is NOT a searchable field — title + keywords only.
    expect(searchSettings('database-client.preferences', discovered).empty).toBe(true);
  });

  it('folds an in-section discovered entry into its target static section and never yields its own row', () => {
    const discovered: readonly SettingsDiscoveredEntry[] = [
      {
        id: 'theming.appearance',
        label: 'Theming',
        icon: LuPalette,
        order: 0,
        group: 'general',
        placement: 'in-section',
        targetSectionId: 'appearance',
        testId: 'settings-nav-theming.appearance',
        heading: 'shell',
        keywords: ['accent', 'preset'],
        settingLabels: [],
      },
    ];
    // The folded title + keyword match the static appearance section only.
    expect(searchSettings('theming', discovered).matches.map((match) => match.sectionId)).toEqual([
      'appearance',
    ]);
    expect(searchSettings('accent', discovered).matches.map((match) => match.sectionId)).toEqual([
      'appearance',
    ]);
    expect(
      searchSettings('theming', discovered).matches.some(
        (match) => match.sectionId === 'theming.appearance',
      ),
    ).toBe(false);
  });

  it('orders candidates by catalogue render order (group order, then section order), then discovered registry order', () => {
    // 'app' matches appearance (general), postgres ('Apply', agent-data), then
    // apps and installed-apps (applications) — group order, not alphabetical.
    expect(searchSettings('app').matches.map((match) => match.sectionId)).toEqual([
      'appearance',
      'postgres',
      'apps',
      'installed-apps',
    ]);
    // 'window' matches layout (general) then apps (applications) — not alphabetical.
    expect(searchSettings('window').matches.map((match) => match.sectionId)).toEqual(['layout', 'apps']);
    // Discovered entries follow every static match, in supplied (resolver) order.
    const discovered: readonly SettingsDiscoveredEntry[] = [
      {
        id: 'terminal.defaults',
        label: 'App Terminal',
        icon: LuServer,
        order: 1,
        group: 'applications',
        placement: 'section',
        testId: 'settings-nav-terminal.defaults',
        heading: 'shell',
        keywords: [],
        settingLabels: [],
      },
      {
        id: 'database-client.preferences',
        label: 'App SQL Studio',
        icon: LuServer,
        order: 0,
        group: 'applications',
        placement: 'section',
        testId: 'settings-nav-database-client.preferences',
        heading: 'shell',
        keywords: [],
        settingLabels: [],
      },
    ];
    expect(searchSettings('app', discovered).matches.map((match) => match.sectionId)).toEqual([
      'appearance',
      'postgres',
      'apps',
      'installed-apps',
      'terminal.defaults',
      'database-client.preferences',
    ]);
  });

  it('is deterministic across repeated calls (no module-scoped state)', () => {
    expect(searchSettings('theme')).toEqual(searchSettings('theme'));
    expect(searchSettings('theme', [])).toEqual(searchSettings('theme'));
  });
});

// ── #3471 ST-1 — catalogue anchor hook (REQ-4.2, REQ-6.1) ────────────────────

describe('#3471 ST-1 — settingsAnchorAttributes anchor hook (REQ-4.2)', () => {
  it('returns data-testid + tabIndex -1 for a non-empty anchor testid', () => {
    const attrs = settingsAnchorAttributes('anchor-x');
    expect(attrs).toEqual({ 'data-testid': 'anchor-x', tabIndex: -1 });
    // Exact key set — no extra prop leaks onto the primitive root.
    expect(Object.keys(attrs).sort()).toEqual(['data-testid', 'tabIndex']);
    expect(attrs.tabIndex).toBe(-1);
  });

  it('returns an empty object for undefined and for the empty string', () => {
    expect(settingsAnchorAttributes(undefined)).toEqual({});
    expect(settingsAnchorAttributes()).toEqual({});
    expect(settingsAnchorAttributes('')).toEqual({});
    expect(Object.keys(settingsAnchorAttributes(''))).toHaveLength(0);
  });

  it('is the SettingsAnchorProps contract the shared primitives accept', () => {
    const props: SettingsAnchorProps = { anchorTestId: 'settings-anchor-probe' };
    expect(settingsAnchorAttributes(props.anchorTestId)).toEqual({
      'data-testid': 'settings-anchor-probe',
      tabIndex: -1,
    });
    const empty: SettingsAnchorProps = {};
    expect(settingsAnchorAttributes(empty.anchorTestId)).toEqual({});
  });

  it('keeps settingsCatalog.ts free of any React import (pure data module)', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/applications/settings-app/settingsCatalog.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"]react['"]/);
    expect(source).not.toMatch(/from\s+['"]react\//);
    expect(source).not.toMatch(/\brequire\(\s*['"]react/);
  });
});

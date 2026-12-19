/**
 * settingsCatalog — the ONE data module the Settings shell consumes (Spec #3470 ST-1).
 *
 * Publishes the grouped information architecture (five task groups, nine static
 * sections), the preserved nav ids/labels/testids, the search metadata (keywords
 * and setting labels with shipped anchor testids), and the pure, synchronous
 * `searchSettings` matcher. No I/O, no React import, no module-scoped mutable
 * state — every consumer (sidebar, section shell, surface) reads from here so
 * the section strings never live inside components.
 */

import type { IconType } from 'react-icons';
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
import type {
  SettingsContributionPlacement,
  SettingsGroupId,
} from '../../shared/classes';

/**
 * Re-exported for existing importers — the Settings contract declares
 * `SettingsGroupId` in `shared/classes/FredoApplicationClass.ts` (Spec #3489
 * ST-2); the import path from `settingsCatalog` is unchanged.
 */
export type { SettingsGroupId };

export interface SettingsGroup {
  readonly id: SettingsGroupId;
  readonly label: string;
}

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  { id: 'general', label: 'General' },
  { id: 'companion', label: 'Companion' },
  { id: 'agent-data', label: 'Agent & data' },
  { id: 'applications', label: 'Applications' },
  { id: 'about', label: 'About' },
];

export type SettingsSectionId =
  | 'companion'
  | 'appearance'
  | 'telemetry'
  | 'apps'
  | 'ingest'
  | 'postgres'
  | 'layout'
  | 'installed-apps'
  | 'credits';

/** Static SettingsSectionId plus discovered feature ids. */
export type SettingsNavId = string;

export type SettingsHeadingMode = 'shell' | 'content';

export const DEFAULT_SETTINGS_SECTION_ID: SettingsSectionId = 'companion';
export const APPLICATION_SETTINGS_SUBLIST_LABEL = 'Application settings';
export const SETTINGS_NAV_ARIA_LABEL = 'Settings sections';
export const SETTINGS_SEARCH_ARIA_LABEL = 'Search settings';

export interface SettingsSettingLabel {
  /** Visible setting/control label searched + shown as a result sub-line. */
  readonly label: string;
  /** Optional shipped data-testid of the control to focus/scroll. */
  readonly anchorTestId?: string;
}

/**
 * #3471 ST-1 — the catalogue-side anchor hook contract the shared section
 * primitives accept (`SettingsSettingRow` / `SettingsControlField`).
 */
export interface SettingsAnchorProps {
  /** Optional catalogue anchor testid attached to the primitive's root. */
  readonly anchorTestId?: string;
}

/**
 * #3471 ST-1 — props a shared primitive spreads on its root when a catalogue
 * anchor is attached.
 *
 * A non-empty string becomes the root's `data-testid` plus a programmatic
 * focus target (`tabIndex: -1`, never a Tab stop); an absent/empty value adds
 * nothing. Composes with `SettingsSectionShell`'s unchanged lookup of
 * `SETTINGS_SECTIONS[].settingLabels[].anchorTestId` and its
 * `querySelector('[data-testid="<anchorTestId>"]')` + `scrollIntoView` +
 * `focus` path.
 */
export function settingsAnchorAttributes(
  anchorTestId?: string,
): { 'data-testid'?: string; tabIndex?: -1 } {
  if (anchorTestId === undefined || anchorTestId.length === 0) {
    return {};
  }
  return { 'data-testid': anchorTestId, tabIndex: -1 };
}

export interface SettingsSectionEntry {
  readonly id: SettingsSectionId;
  readonly group: SettingsGroupId;
  /** Nav label + shell heading text. */
  readonly label: string;
  /** react-icons/lu icon (existing nav glyphs preserved). */
  readonly icon: IconType;
  /** Ascending within the group. */
  readonly order: number;
  readonly heading: SettingsHeadingMode;
  /** data-testid of the nav row button. */
  readonly testId: string;
  readonly keywords: readonly string[];
  readonly settingLabels: readonly SettingsSettingLabel[];
}

export interface SettingsDiscoveredEntry {
  /** contribution id (or legacy `<appId>.settings`) */
  readonly id: string;
  /** contribution title */
  readonly label: string;
  readonly icon: IconType;
  readonly order: number;
  /** declared group (Spec #3489 ST-2) */
  readonly group: SettingsGroupId;
  /** declared placement: `'section'` nav row or `'in-section'` inside its target */
  readonly placement: SettingsContributionPlacement;
  /** in-section target (present only for `placement: 'in-section'`) */
  readonly targetSectionId?: SettingsSectionId;
  /** `settings-nav-${id}` */
  readonly testId: string;
  readonly heading: 'shell';
  readonly keywords: readonly string[];
  readonly settingLabels: readonly [];
}

/** The nine static sections in catalogue render order (group order, then order ascending). */
export const SETTINGS_SECTIONS: readonly SettingsSectionEntry[] = [
  {
    id: 'appearance',
    group: 'general',
    label: 'Appearance',
    icon: LuPalette,
    order: 0,
    heading: 'shell',
    testId: 'settings-nav-appearance',
    keywords: [
      'theme', 'themes', 'colour', 'color', 'colors', 'appearance', 'font', 'fonts',
      'background', 'accent', 'preset', 'dark', 'light',
    ],
    settingLabels: [
      { label: 'Desktop Background', anchorTestId: 'desktop-background-chooser' },
      { label: 'Theme Presets' },
      { label: 'Accent Colors' },
      { label: 'Backgrounds' },
      { label: 'Text' },
      { label: 'Status' },
      { label: 'Fonts' },
      { label: 'Reset to theme defaults' },
    ],
  },
  {
    id: 'layout',
    group: 'general',
    label: 'Layout',
    icon: LuLayoutGrid,
    order: 1,
    heading: 'shell',
    testId: 'settings-nav-layout',
    keywords: [
      'window', 'windows', 'zone', 'zones', 'snap', 'grid', 'tile', 'arrangement',
      'chord', 'gap', 'layout',
    ],
    settingLabels: [
      { label: 'Enable layout management', anchorTestId: 'layout-enabled-toggle' },
      { label: 'Active layout', anchorTestId: 'layout-active-select' },
      { label: 'Zone gap', anchorTestId: 'layout-gap-input' },
      { label: 'Activation chord', anchorTestId: 'layout-chord-select' },
      { label: 'Layouts' },
    ],
  },
  {
    id: 'companion',
    group: 'companion',
    label: 'Companion',
    icon: LuBot,
    order: 0,
    heading: 'content',
    testId: 'settings-nav-companion',
    keywords: [
      'companion', 'buddy', 'avatar', 'engine', 'gpu', 'cpu', 'voice', 'dictation',
      'model', 'sending', 'reply', 'inactivity',
    ],
    settingLabels: [
      { label: 'Companion backend', anchorTestId: 'companion-backend-mode' },
      { label: 'Show Fredo Companion' },
      { label: 'Auto-return after inactivity' },
      { label: 'Sending while Fredo is replying', anchorTestId: 'companion-send-during-reply' },
      { label: 'Keep replies open after the pointer leaves', anchorTestId: 'companion-reply-leave-grace' },
      { label: 'Voice input' },
    ],
  },
  {
    id: 'telemetry',
    group: 'agent-data',
    label: 'Telemetry',
    icon: LuActivity,
    order: 0,
    heading: 'shell',
    testId: 'settings-nav-telemetry',
    keywords: [
      'telemetry', 'traces', 'tracing', 'spans', 'metrics', 'logs', 'logging',
      'retention', 'purge', 'otlp',
    ],
    settingLabels: [
      { label: 'Tracing' },
      { label: 'Metrics' },
      { label: 'Logging' },
      { label: 'Retention' },
      { label: 'Min Log Level' },
      { label: 'Aggregation' },
      { label: 'Purge All Telemetry' },
    ],
  },
  {
    id: 'ingest',
    group: 'agent-data',
    label: 'Background capture',
    icon: LuMonitorDot,
    order: 1,
    heading: 'shell',
    testId: 'settings-nav-ingest',
    keywords: [
      'background', 'capture', 'autostart', 'login', 'sign in', 'startup', 'ingest',
      'resident',
    ],
    settingLabels: [
      { label: 'Start background capture when I sign in', anchorTestId: 'settings-ingest-autostart-toggle' },
      { label: 'Capture status' },
    ],
  },
  {
    id: 'postgres',
    group: 'agent-data',
    label: 'Database',
    icon: LuServer,
    order: 2,
    heading: 'shell',
    testId: 'settings-nav-postgres',
    keywords: [
      'database', 'postgres', 'postgresql', 'store', 'sql', 'port', 'password',
      'cluster', 'verbosity',
    ],
    settingLabels: [
      { label: 'Database password', anchorTestId: 'settings-postgres-password' },
      { label: 'Port mode', anchorTestId: 'settings-postgres-port-mode' },
      { label: 'Port', anchorTestId: 'settings-postgres-port-input' },
      { label: 'Log verbosity', anchorTestId: 'settings-postgres-log-verbosity' },
      { label: 'Apply', anchorTestId: 'settings-postgres-apply' },
      { label: 'Reset database', anchorTestId: 'settings-postgres-reset' },
    ],
  },
  {
    id: 'apps',
    group: 'applications',
    label: 'Apps',
    icon: LuAppWindow,
    order: 0,
    heading: 'content',
    testId: 'settings-nav-apps',
    keywords: [
      'app', 'apps', 'window', 'presentation', 'main window', 'own window', 'per-app',
      'reset', 'reset to default',
    ],
    settingLabels: [{ label: 'Main window' }, { label: 'Own window' }, { label: 'Reset to default' }],
  },
  {
    id: 'installed-apps',
    group: 'applications',
    // Spec #3503 (AC3, the PO ruling): the section's IDENTITY is unchanged —
    // `id`, `settings-nav-installed-apps` and its position in the Applications
    // group — while the visible label names the class it manages. The pane's own
    // H2 says the same words, so the nav row and the heading cannot drift.
    label: 'Third-party apps',
    icon: LuPackageOpen,
    order: 1,
    heading: 'content',
    testId: 'settings-nav-installed-apps',
    keywords: [
      'installed', 'install', 'package', 'uninstall', 'remove', 'grants',
      'capabilities', 'applications', 'extensions',
      'third-party', 'addon', 'addon folder', 'folder', 'in-build',
    ],
    settingLabels: [
      { label: 'Install application package', anchorTestId: 'installed-apps-install-button' },
      { label: 'Load development build', anchorTestId: 'installed-apps-install-development-button' },
      { label: 'Choose folder', anchorTestId: 'settings-addon-folder-choose' },
      { label: 'Change folder', anchorTestId: 'settings-addon-folder-choose' },
      { label: 'Clear', anchorTestId: 'settings-addon-folder-clear' },
      { label: 'Turn off' },
      { label: 'Turn on' },
      { label: 'Remove' },
      { label: 'Allow' },
      { label: 'Revoke' },
    ],
  },
  {
    id: 'credits',
    group: 'about',
    label: 'Credits',
    icon: LuFileText,
    order: 0,
    heading: 'content',
    testId: 'settings-nav-credits',
    keywords: [
      'credits', 'licence', 'license', 'third-party', 'notices', 'acknowledgements',
      'trademarks', 'references',
    ],
    settingLabels: [],
  },
];

export interface SettingsSearchMatch {
  readonly sectionId: SettingsNavId;
  /** Label strings, declared order. */
  readonly matchedSettingLabels: readonly string[];
}

export interface SettingsSearchResult {
  /** Trimmed input. */
  readonly query: string;
  /** query.length > 0 */
  readonly active: boolean;
  /** Catalogue render order (group order, then section order, then discovered). */
  readonly matches: readonly SettingsSearchMatch[];
  /** active && matches.length === 0 */
  readonly empty: boolean;
}

function tokenMatches(text: string, token: string): boolean {
  return text.toLowerCase().includes(token);
}

function matchesEveryToken(searchable: readonly string[], tokens: readonly string[]): boolean {
  return tokens.every((token) => searchable.some((field) => tokenMatches(field, token)));
}

const GROUP_INDEX: ReadonlyMap<SettingsGroupId, number> = new Map(
  SETTINGS_GROUPS.map((group, index) => [group.id, index]),
);

/** `SETTINGS_SECTIONS` in group order, then `order` ascending — computed once (static data). */
const STATIC_SECTIONS_IN_RENDER_ORDER: readonly SettingsSectionEntry[] = [...SETTINGS_SECTIONS].sort(
  (a, b) => {
    const groupDelta =
      (GROUP_INDEX.get(a.group) ?? SETTINGS_GROUPS.length) -
      (GROUP_INDEX.get(b.group) ?? SETTINGS_GROUPS.length);
    return groupDelta !== 0 ? groupDelta : a.order - b.order;
  },
);

/**
 * Pure, synchronous, deterministic Settings matcher.
 *
 * Trim the query; an empty trimmed query returns
 * `{ query: '', active: false, matches: [], empty: false }`. Otherwise split on
 * whitespace into lowercase tokens. A static candidate matches iff EVERY token
 * is a substring of at least one of its searchable fields: its own `label`,
 * `keywords`, `settingLabels[].label`, AND the `label` + `keywords` of every
 * discovered contribution with `placement === 'in-section'` targeting that
 * static section. Setting-placement discovered entries match on
 * `[label, ...keywords]` and append after every static match in the supplied
 * (resolver-sorted) order; in-section entries never produce their own result
 * row. Matching settings sub-lines (`matchedSettingLabels`) stay scoped to the
 * static section's declared `settingLabels`.
 */
export function searchSettings(
  query: string,
  discovered: readonly SettingsDiscoveredEntry[] = [],
): SettingsSearchResult {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return { query: '', active: false, matches: [], empty: false };
  }

  const tokens = trimmed.toLowerCase().split(/\s+/);
  const matches: SettingsSearchMatch[] = [];

  // In-section contributions fold their label + keywords into their target
  // static section; they never produce a result row of their own.
  const inSectionByTarget = new Map<string, SettingsDiscoveredEntry[]>();
  for (const entry of discovered) {
    if (entry.placement !== 'in-section' || entry.targetSectionId === undefined) continue;
    const folded = inSectionByTarget.get(entry.targetSectionId);
    if (folded) folded.push(entry);
    else inSectionByTarget.set(entry.targetSectionId, [entry]);
  }

  for (const entry of STATIC_SECTIONS_IN_RENDER_ORDER) {
    const inSection = inSectionByTarget.get(entry.id) ?? [];
    const searchable: readonly string[] = [
      entry.label,
      ...entry.keywords,
      ...entry.settingLabels.map((settingLabel) => settingLabel.label),
      ...inSection.flatMap((contribution) => [contribution.label, ...contribution.keywords]),
    ];
    if (!matchesEveryToken(searchable, tokens)) continue;
    const matchedSettingLabels = entry.settingLabels
      .filter((settingLabel) => tokens.every((token) => tokenMatches(settingLabel.label, token)))
      .map((settingLabel) => settingLabel.label);
    matches.push({ sectionId: entry.id, matchedSettingLabels });
  }

  for (const entry of discovered) {
    if (entry.placement !== 'section') continue;
    if (!matchesEveryToken([entry.label, ...entry.keywords], tokens)) continue;
    matches.push({ sectionId: entry.id, matchedSettingLabels: [] });
  }

  return {
    query: trimmed,
    active: true,
    matches,
    empty: matches.length === 0,
  };
}

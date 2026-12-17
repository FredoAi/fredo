/**
 * #3470 ST-2 — grouped sidebar + Settings-local search UI (component-level).
 *
 * Renders `SettingsSidebar` directly with controlled props (it is presentational
 * — `query` / `searchResult` / `activeSectionId` are props; no store, no
 * registry mock needed) and pins the sidebar's own behaviour:
 *  - R-1.1/R-1.2: nav landmark, five plain-text group labels in order, the
 *    nine static rows placed in their groups with preserved testids/labels;
 *  - R-1.3 (row activation): single `aria-current="page"` row, click callback;
 *  - R-1.6/R-3.3: Applications "Application settings" sub-list only when
 *    discovered rows exist (never a heading); no group label without rows;
 *  - R-2.1/R-2.2: filtered mode renders from `searchResult.matches` — empty
 *    groups omitted, `settings-search-result-*` rows, sibling
 *    `settings-search-setting-*` sub-lines (never nested buttons);
 *  - R-2.3: inline no-results state with the quoted trimmed query and Clear
 *    search; Clear search clears and returns focus to the input;
 *  - R-2.6: Escape clears and keeps focus; no other key handling; native
 *    `<button type="button">` rows (no roving-arrow model);
 *  - R-4.4: nav landmark name, search field accessible name, button names.
 */

import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, fireEvent, cleanup, within } from '@testing-library/react';
import { LuActivity, LuAppWindow } from 'react-icons/lu';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { SETTINGS_SECTIONS, searchSettings } from '../../settingsCatalog';
import type {
  SettingsDiscoveredEntry,
  SettingsNavId,
  SettingsSearchResult,
} from '../../settingsCatalog';
import { SettingsSidebar } from '../SettingsSidebar';
import type { SettingsSidebarProps } from '../SettingsSidebar';

afterEach(cleanup);

/** Discovered fixture mirroring the shipped section contributions (resolver order). */
const DISCOVERED: readonly SettingsDiscoveredEntry[] = [
  {
    id: 'database-client.preferences',
    label: 'SQL Studio',
    icon: LuAppWindow,
    order: 0,
    group: 'applications',
    placement: 'section',
    testId: 'settings-nav-database-client.preferences',
    heading: 'shell',
    keywords: ['sql', 'database', 'query', 'row limit', 'page size', 'destructive'],
    settingLabels: [],
  },
  {
    id: 'terminal.defaults',
    label: 'Terminal',
    icon: LuActivity,
    order: 1,
    group: 'applications',
    placement: 'section',
    testId: 'settings-nav-terminal.defaults',
    heading: 'shell',
    keywords: ['session', 'shell', 'working directory', 'terminal default', 'pty'],
    settingLabels: [],
  },
];

function baseProps(overrides: Partial<SettingsSidebarProps> = {}): SettingsSidebarProps {
  const discoveredSections = overrides.discoveredSections ?? DISCOVERED;
  const query = overrides.query ?? '';
  return {
    staticSections: SETTINGS_SECTIONS,
    discoveredSections,
    activeSectionId: 'companion',
    query,
    searchResult: searchSettings(query, discoveredSections),
    onQueryChange: vi.fn(),
    onSelectSection: vi.fn(),
    ...overrides,
  };
}

/** Controlled harness mirroring SettingsSurface's query state ownership. */
const ControlledSidebar: React.FC<{
  discoveredSections?: readonly SettingsDiscoveredEntry[];
  activeSectionId?: SettingsNavId;
  onSelectSection?: (sectionId: SettingsNavId, settingLabel?: string | null) => void;
  onQueryChangeSpy?: (nextQuery: string) => void;
}> = ({
  discoveredSections = DISCOVERED,
  activeSectionId = 'companion',
  onSelectSection = vi.fn(),
  onQueryChangeSpy,
}) => {
  const [query, setQuery] = useState('');
  return (
    <SettingsSidebar
      staticSections={SETTINGS_SECTIONS}
      discoveredSections={discoveredSections}
      activeSectionId={activeSectionId}
      query={query}
      searchResult={searchSettings(query, discoveredSections)}
      onQueryChange={(next) => {
        setQuery(next);
        onQueryChangeSpy?.(next);
      }}
      onSelectSection={onSelectSection}
    />
  );
};

const GROUP_IDS = ['general', 'companion', 'agent-data', 'applications', 'about'] as const;
const GROUP_LABELS = ['General', 'Companion', 'Agent & data', 'Applications', 'About'] as const;

describe('SettingsSidebar — idle mode: grouped IA (R-1.1, R-1.2, R-1.6, R-3.3, R-4.4)', () => {
  it('renders the navigation landmark named "Settings sections" with no heading inside it', () => {
    renderWithChakra(<SettingsSidebar {...baseProps()} />);

    const sidebar = screen.getByTestId('settings-sidebar');
    expect(sidebar.tagName).toBe('NAV');
    expect(sidebar).toHaveAttribute('aria-label', 'Settings sections');
    expect(sidebar.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(0);
  });

  it('renders the five group containers and plain-text labels in render order', () => {
    renderWithChakra(<SettingsSidebar {...baseProps()} />);
    const sidebar = screen.getByTestId('settings-sidebar');

    const containers = GROUP_IDS.map((id) => screen.getByTestId(`settings-group-${id}`));
    for (let i = 1; i < containers.length; i += 1) {
      // eslint-disable-next-line no-bitwise
      expect(containers[i - 1].compareDocumentPosition(containers[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }

    GROUP_IDS.forEach((id, index) => {
      const label = screen.getByTestId(`settings-group-label-${id}`);
      expect(label).toHaveTextContent(GROUP_LABELS[index]);
      expect(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']).not.toContain(label.tagName);
      expect(label.tagName).toBe('P');
      expect(within(containers[index]).getByTestId(`settings-group-label-${id}`)).toBe(label);
    });
  });

  it('places every static row in exactly one group with preserved testid and label', () => {
    renderWithChakra(<SettingsSidebar {...baseProps({ discoveredSections: [] })} />);
    const sidebar = screen.getByTestId('settings-sidebar');

    const expected: Array<[string, string, string]> = [
      ['general', 'settings-nav-appearance', 'Appearance'],
      ['general', 'settings-nav-layout', 'Layout'],
      ['companion', 'settings-nav-companion', 'Companion'],
      ['agent-data', 'settings-nav-telemetry', 'Telemetry'],
      ['agent-data', 'settings-nav-ingest', 'Background capture'],
      ['agent-data', 'settings-nav-postgres', 'Database'],
      ['applications', 'settings-nav-apps', 'Apps'],
      ['applications', 'settings-nav-installed-apps', 'Installed applications'],
      ['about', 'settings-nav-credits', 'Credits'],
    ];

    for (const [groupId, testId, label] of expected) {
      const group = screen.getByTestId(`settings-group-${groupId}`);
      const row = within(group).getByTestId(testId);
      expect(row.tagName).toBe('BUTTON');
      expect(row).toHaveAttribute('type', 'button');
      expect(row).toHaveAccessibleName(label);
    }

    // Exactly nine static rows (discovered empty => no discovered rows).
    expect(sidebar.querySelectorAll('[data-testid^="settings-nav-"]')).toHaveLength(9);
  });

  it('marks only the active row with aria-current="page" and invokes onSelectSection on click', () => {
    const onSelectSection = vi.fn();
    renderWithChakra(
      <SettingsSidebar {...baseProps({ activeSectionId: 'companion', onSelectSection })} />,
    );
    const sidebar = screen.getByTestId('settings-sidebar');

    expect(sidebar.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(screen.getByTestId('settings-nav-companion')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('settings-nav-layout').getAttribute('aria-current')).toBeNull();

    fireEvent.click(screen.getByTestId('settings-nav-layout'));
    expect(onSelectSection).toHaveBeenCalledTimes(1);
    expect(onSelectSection).toHaveBeenCalledWith('layout');
  });

  it('renders discovered rows under Applications after a plain-text "Application settings" sub-list label', () => {
    renderWithChakra(<SettingsSidebar {...baseProps()} />);
    const apps = screen.getByTestId('settings-group-applications');

    const installed = within(apps).getByTestId('settings-nav-installed-apps');
    const sublist = within(apps).getByTestId('settings-app-settings-sublist');
    const sqlStudio = within(apps).getByTestId('settings-nav-database-client.preferences');
    const terminal = within(apps).getByTestId('settings-nav-terminal.defaults');

    expect(sublist).toHaveTextContent('Application settings');
    expect(sublist.tagName).toBe('P');
    expect(sqlStudio).toHaveAccessibleName('SQL Studio');
    expect(terminal).toHaveAccessibleName('Terminal');

    // Static Applications rows -> sub-list label -> discovered rows.
    expect(installed.compareDocumentPosition(sublist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sublist.compareDocumentPosition(sqlStudio) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sqlStudio.compareDocumentPosition(terminal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Discovered rows never leak into another group.
    for (const id of ['general', 'companion', 'agent-data', 'about']) {
      const group = screen.getByTestId(`settings-group-${id}`);
      expect(within(group).queryByTestId('settings-nav-database-client.preferences')).toBeNull();
      expect(within(group).queryByTestId('settings-nav-terminal.defaults')).toBeNull();
    }
  });

  it('omits the "Application settings" sub-list label and discovered rows when no app exposes settings (R-3.3)', () => {
    renderWithChakra(<SettingsSidebar {...baseProps({ discoveredSections: [] })} />);

    expect(screen.queryByTestId('settings-app-settings-sublist')).toBeNull();
    expect(screen.queryByTestId('settings-nav-database-client.preferences')).toBeNull();
    expect(screen.queryByTestId('settings-nav-terminal.defaults')).toBeNull();
    expect(screen.getByTestId('settings-nav-apps')).toBeInTheDocument();
    expect(screen.getByTestId('settings-nav-installed-apps')).toBeInTheDocument();
  });

  it('never nests a button inside another button (idle rows)', () => {
    renderWithChakra(<SettingsSidebar {...baseProps()} />);
    const sidebar = screen.getByTestId('settings-sidebar');
    for (const button of Array.from(sidebar.querySelectorAll('button'))) {
      expect(button.querySelector('button')).toBeNull();
    }
  });
});

describe('SettingsSidebar — search field (R-2.1, R-2.6)', () => {
  it('renders the controlled search field at the top of the sidebar with its accessible name', () => {
    renderWithChakra(<SettingsSidebar {...baseProps()} />);
    const sidebar = screen.getByTestId('settings-sidebar');
    const input = screen.getByTestId('settings-search-input') as HTMLInputElement;

    expect(input.tagName).toBe('INPUT');
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('aria-label', 'Search settings');
    expect(input).toHaveAttribute('placeholder', 'Search settings');
    expect(input.value).toBe('');

    // First control inside the sidebar, above the first group label.
    const firstGroupLabel = screen.getByTestId('settings-group-label-general');
    expect(input.compareDocumentPosition(firstGroupLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Search settings' })).toBe(input);
    expect(sidebar.contains(input)).toBe(true);
  });

  it('shows the query prop value in the controlled field (no internal query state)', () => {
    renderWithChakra(
      <SettingsSidebar {...baseProps({ query: 'port', searchResult: searchSettings('port', DISCOVERED) })} />,
    );
    const input = screen.getByTestId('settings-search-input') as HTMLInputElement;
    expect(input.value).toBe('port');
    // Filtered mode: the first surviving group label still renders below the field.
    const firstGroupLabel = screen.getByTestId('settings-group-label-agent-data');
    expect(input.compareDocumentPosition(firstGroupLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('forwards every keystroke to onQueryChange with the next value', () => {
    const onQueryChange = vi.fn();
    renderWithChakra(<SettingsSidebar {...baseProps({ onQueryChange })} />);
    fireEvent.change(screen.getByTestId('settings-search-input'), { target: { value: 'font' } });
    expect(onQueryChange).toHaveBeenCalledTimes(1);
    expect(onQueryChange).toHaveBeenCalledWith('font');
  });

  it('does not autofocus the search field on mount', () => {
    renderWithChakra(<SettingsSidebar {...baseProps()} />);
    expect(document.activeElement).not.toBe(screen.getByTestId('settings-search-input'));
  });

  it('Escape clears the query and keeps focus in the field; no other key is handled', () => {
    const onQueryChange = vi.fn();
    const onSelectSection = vi.fn();
    renderWithChakra(
      <SettingsSidebar
        {...baseProps({ query: 'port', onQueryChange, onSelectSection })}
      />,
    );
    const input = screen.getByTestId('settings-search-input');
    input.focus();
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onQueryChange).not.toHaveBeenCalled();
    expect(onSelectSection).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onQueryChange).toHaveBeenCalledTimes(1);
    expect(onQueryChange).toHaveBeenCalledWith('');
    expect(document.activeElement).toBe(input);
  });
});

describe('SettingsSidebar — filtered mode (R-2.2)', () => {
  it('renders only matching groups, the result row and its setting-label sub-line (query "font")', () => {
    renderWithChakra(
      <SettingsSidebar {...baseProps({ query: 'font', searchResult: searchSettings('font', DISCOVERED) })} />,
    );
    const sidebar = screen.getByTestId('settings-sidebar');

    expect(screen.getByTestId('settings-group-general')).toBeInTheDocument();
    expect(screen.getByTestId('settings-group-label-general')).toHaveTextContent('General');
    for (const id of ['companion', 'agent-data', 'applications', 'about']) {
      expect(screen.queryByTestId(`settings-group-${id}`)).toBeNull();
      expect(screen.queryByTestId(`settings-group-label-${id}`)).toBeNull();
    }

    const result = screen.getByTestId('settings-search-result-appearance');
    expect(result.tagName).toBe('BUTTON');
    expect(result).toHaveAttribute('type', 'button');
    expect(result).toHaveAccessibleName('Appearance');

    const subLine = screen.getByTestId('settings-search-setting-appearance-0');
    expect(subLine.tagName).toBe('BUTTON');
    expect(subLine).toHaveAttribute('type', 'button');
    expect(subLine).toHaveTextContent('Fonts');
    expect(subLine).toHaveAccessibleName('Fonts');

    // Sub-line is a sibling of the result row, never nested inside it.
    expect(result.contains(subLine)).toBe(false);
    expect(subLine.contains(result)).toBe(false);

    // Filtered mode swaps the hooks: NO settings-nav-* rows render.
    expect(sidebar.querySelectorAll('[data-testid^="settings-nav-"]')).toHaveLength(0);
  });

  it('renders setting-label sub-lines in declared order (query "theme")', () => {
    renderWithChakra(
      <SettingsSidebar {...baseProps({ query: 'theme', searchResult: searchSettings('theme', DISCOVERED) })} />,
    );

    const first = screen.getByTestId('settings-search-setting-appearance-0');
    const second = screen.getByTestId('settings-search-setting-appearance-1');
    expect(first).toHaveTextContent('Theme Presets');
    expect(second).toHaveTextContent('Reset to theme defaults');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('invokes onSelectSection(sectionId) for a result row and onSelectSection(sectionId, label) for a sub-line', () => {
    const onSelectSection = vi.fn();
    renderWithChakra(
      <SettingsSidebar
        {...baseProps({
          query: 'theme',
          searchResult: searchSettings('theme', DISCOVERED),
          activeSectionId: 'appearance',
          onSelectSection,
        })}
      />,
    );

    const result = screen.getByTestId('settings-search-result-appearance');
    expect(result).toHaveAttribute('aria-current', 'page');

    fireEvent.click(result);
    expect(onSelectSection).toHaveBeenCalledWith('appearance');

    fireEvent.click(screen.getByTestId('settings-search-setting-appearance-1'));
    expect(onSelectSection).toHaveBeenCalledWith('appearance', 'Reset to theme defaults');
  });

  it('renders a discovered match under Applications with the sub-list label and no setting sub-lines (query "terminal")', () => {
    renderWithChakra(
      <SettingsSidebar {...baseProps({ query: 'terminal', searchResult: searchSettings('terminal', DISCOVERED) })} />,
    );

    expect(screen.getByTestId('settings-group-applications')).toBeInTheDocument();
    expect(screen.getByTestId('settings-app-settings-sublist')).toHaveTextContent('Application settings');
    const result = screen.getByTestId('settings-search-result-terminal.defaults');
    expect(result).toHaveAccessibleName('Terminal');
    expect(screen.queryByTestId('settings-search-setting-terminal.defaults-0')).toBeNull();
    expect(screen.queryByTestId('settings-nav-terminal.defaults')).toBeNull();
  });

  it('orders static Applications matches before the sub-list label and discovered matches (query "a")', () => {
    renderWithChakra(
      <SettingsSidebar {...baseProps({ query: 'a', searchResult: searchSettings('a', DISCOVERED) })} />,
    );
    const apps = screen.getByTestId('settings-group-applications');

    const appsResult = within(apps).getByTestId('settings-search-result-apps');
    const installedResult = within(apps).getByTestId('settings-search-result-installed-apps');
    const sublist = within(apps).getByTestId('settings-app-settings-sublist');
    const terminalResult = within(apps).getByTestId('settings-search-result-terminal.defaults');

    expect(appsResult.compareDocumentPosition(installedResult) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(installedResult.compareDocumentPosition(sublist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sublist.compareDocumentPosition(terminalResult) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('never nests a button inside another button (results + sub-lines)', () => {
    renderWithChakra(
      <SettingsSidebar {...baseProps({ query: 'theme', searchResult: searchSettings('theme', DISCOVERED) })} />,
    );
    const sidebar = screen.getByTestId('settings-sidebar');
    for (const button of Array.from(sidebar.querySelectorAll('button'))) {
      expect(button.querySelector('button')).toBeNull();
    }
  });
});

describe('SettingsSidebar — no-results state (R-2.3)', () => {
  it('renders the polite status message with the quoted trimmed query and a labelled Clear search button', () => {
    const result: SettingsSearchResult = searchSettings('zzzz-nothing', DISCOVERED);
    renderWithChakra(
      <SettingsSidebar {...baseProps({ query: '  zzzz-nothing  ', searchResult: result })} />,
    );

    const noResults = screen.getByTestId('settings-search-no-results');
    expect(noResults).toHaveAttribute('role', 'status');
    expect(noResults).toHaveAttribute('aria-live', 'polite');
    expect(noResults).toHaveTextContent('No settings match "zzzz-nothing"');
    expect(within(noResults).getByText('No settings match "zzzz-nothing"')).toBeInTheDocument();

    const clear = within(noResults).getByTestId('settings-search-clear');
    expect(clear).toHaveAccessibleName('Clear search');
    expect(clear).toHaveTextContent('Clear search');

    // Result list and group labels are replaced by the inline state.
    expect(screen.queryByTestId('settings-group-general')).toBeNull();
    expect(screen.queryByTestId('settings-nav-companion')).toBeNull();
  });

  it('Clear search clears the query and returns focus to the search field', () => {
    renderWithChakra(<ControlledSidebar onQueryChangeSpy={() => undefined} />);
    const input = screen.getByTestId('settings-search-input');

    fireEvent.change(input, { target: { value: 'zzzz-nothing' } });
    expect(screen.getByTestId('settings-search-no-results')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('settings-search-clear'));

    // Query cleared => idle mode restores the five groups and nine static rows.
    expect(screen.queryByTestId('settings-search-no-results')).toBeNull();
    expect(screen.getByTestId('settings-group-general')).toBeInTheDocument();
    expect(screen.getByTestId('settings-nav-companion')).toBeInTheDocument();
    expect((input as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(input);
  });

  it('invokes onQueryChange("") on Clear search even with static props', () => {
    const onQueryChange = vi.fn();
    renderWithChakra(
      <SettingsSidebar
        {...baseProps({
          query: 'zzzz-nothing',
          searchResult: searchSettings('zzzz-nothing', DISCOVERED),
          onQueryChange,
        })}
      />,
    );
    const input = screen.getByTestId('settings-search-input');

    fireEvent.click(screen.getByTestId('settings-search-clear'));
    expect(onQueryChange).toHaveBeenCalledWith('');
    expect(document.activeElement).toBe(input);
  });

  it('treats a whitespace-only query as idle (never the no-results state)', () => {
    renderWithChakra(
      <SettingsSidebar {...baseProps({ query: '   ', searchResult: searchSettings('   ', DISCOVERED) })} />,
    );
    expect(screen.queryByTestId('settings-search-no-results')).toBeNull();
    expect(screen.getByTestId('settings-group-general')).toBeInTheDocument();
    expect(screen.getByTestId('settings-nav-appearance')).toBeInTheDocument();
  });
});

describe('SettingsSidebar — keyboard model and semantics (R-2.6, R-4.4)', () => {
  it('uses native button elements for every row/result/sub-line and exposes their labels as accessible names', () => {
    renderWithChakra(<ControlledSidebar />);
    const input = screen.getByTestId('settings-search-input');
    fireEvent.change(input, { target: { value: 'theme' } });

    const sidebar = screen.getByTestId('settings-sidebar');
    expect(sidebar).toHaveAttribute('aria-label', 'Settings sections');
    expect(screen.getByRole('navigation', { name: 'Settings sections' })).toBe(sidebar);

    const result = screen.getByRole('button', { name: 'Appearance' });
    expect(result).toHaveAttribute('type', 'button');
    const subLine = screen.getByRole('button', { name: 'Theme Presets' });
    expect(subLine).toHaveAttribute('type', 'button');
    expect(result.compareDocumentPosition(subLine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Every interactive element in filtered mode is a native button.
    const buttons = Array.from(sidebar.querySelectorAll('[data-testid^="settings-search-result-"], [data-testid^="settings-search-setting-"]'));
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    for (const button of buttons) {
      expect(button.tagName).toBe('BUTTON');
      expect(button.getAttribute('tabindex')).toBeNull();
    }
  });

  it('does not implement a roving-arrow model (ArrowDown on a row does not activate a section)', () => {
    const onSelectSection = vi.fn();
    renderWithChakra(<SettingsSidebar {...baseProps({ onSelectSection })} />);
    const row = screen.getByTestId('settings-nav-companion');
    row.focus();

    fireEvent.keyDown(row, { key: 'ArrowDown' });
    fireEvent.keyDown(row, { key: 'ArrowUp' });
    expect(onSelectSection).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(row);
  });

  it('keeps native Tab order: search field first, then nav rows in visual group/section order', () => {
    renderWithChakra(<SettingsSidebar {...baseProps()} />);
    const sidebar = screen.getByTestId('settings-sidebar');

    const focusable = Array.from(
      sidebar.querySelectorAll<HTMLElement>('input, button, [tabindex]'),
    );
    expect(focusable[0]).toBe(screen.getByTestId('settings-search-input'));

    const navIds = focusable
      .slice(1)
      .map((el) => el.getAttribute('data-testid'))
      .filter((id): id is string => id !== null && id.startsWith('settings-nav-'));
    expect(navIds).toEqual([
      'settings-nav-appearance',
      'settings-nav-layout',
      'settings-nav-companion',
      'settings-nav-telemetry',
      'settings-nav-ingest',
      'settings-nav-postgres',
      'settings-nav-apps',
      'settings-nav-installed-apps',
      'settings-nav-database-client.preferences',
      'settings-nav-terminal.defaults',
      'settings-nav-credits',
    ]);
  });
});

describe('SettingsSidebar — filtered rendering follows searchResult exactly', () => {
  it('omits a group when searchResult has no match in it and keeps catalogue order across groups', () => {
    renderWithChakra(
      <SettingsSidebar
        {...baseProps({ query: 'port', searchResult: searchSettings('port', DISCOVERED) })}
      />,
    );

    expect(screen.getByTestId('settings-group-agent-data')).toBeInTheDocument();
    expect(screen.getByTestId('settings-search-result-postgres')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-group-general')).toBeNull();
    expect(screen.queryByTestId('settings-group-about')).toBeNull();
  });
});

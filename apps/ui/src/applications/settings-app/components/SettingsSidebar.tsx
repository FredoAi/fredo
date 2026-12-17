/**
 * SettingsSidebar — grouped Settings sidebar + Settings-local search UI
 * (Spec #3470 ST-2).
 *
 * Presentational only: `query` and `searchResult` are props (owned by
 * `SettingsSurface`); the component holds no state of its own beyond the local
 * search-input ref (used by Clear search to return focus to the field). It
 * reads the shared catalogue constants and renders:
 *  - the `<nav aria-label="Settings sections">` landmark (no heading inside);
 *  - the Settings-local search field at the top (Escape clears the query and
 *    keeps focus in the field; no other key handling, no autofocus on mount);
 *  - idle mode: the five plain-text group labels with their section rows
 *    (never headings, ids/labels/testids preserved, `aria-current="page"` on
 *    the active row), followed by any section-placement settings contribution
 *    placed in its declared `group`; the Applications "Application settings"
 *    sub-list label sits before its contribution rows (only when at least one
 *    exists), other groups append their contribution rows after the static
 *    rows;
 *  - filtered mode: matching groups only (empty groups omitted), result rows
 *    and sibling setting-label sub-line buttons (never nested buttons);
 *    contribution matches group by their declared `group` with the same
 *    Applications sub-list label rule;
 *  - the inline no-results state with the query echoed and a Clear search
 *    button that clears the query and returns focus to the search field.
 *
 * No transition/animation is declared on any element (instant hover/active/
 * focus; reduced motion requires no override). Every colour is a theme CSS
 * variable or the shared `tint()` helper — no colour literal, no alpha-append
 * on a `var()` reference.
 */

import React, { useRef } from 'react';
import { Box, Button, HStack, Icon, Input, Text, VStack } from '@chakra-ui/react';
import { LuSearch } from 'react-icons/lu';
import { tint } from '../../../shared/utils/colorTint';
import {
  APPLICATION_SETTINGS_SUBLIST_LABEL,
  SETTINGS_GROUPS,
  SETTINGS_NAV_ARIA_LABEL,
  SETTINGS_SEARCH_ARIA_LABEL,
} from '../settingsCatalog';
import type {
  SettingsDiscoveredEntry,
  SettingsGroup,
  SettingsNavId,
  SettingsSearchMatch,
  SettingsSearchResult,
  SettingsSectionEntry,
} from '../settingsCatalog';

export interface SettingsSidebarProps {
  /** SETTINGS_SECTIONS */
  readonly staticSections: readonly SettingsSectionEntry[];
  /** section-placement settings contributions, resolver-sorted (declared group) */
  readonly discoveredSections: readonly SettingsDiscoveredEntry[];
  readonly activeSectionId: SettingsNavId;
  readonly query: string;
  /** searchSettings(query, discoveredSections) */
  readonly searchResult: SettingsSearchResult;
  readonly onQueryChange: (nextQuery: string) => void;
  readonly onSelectSection: (sectionId: SettingsNavId, settingLabel?: string | null) => void;
}

/** Thin scrollbar recipe (moved from the retired flat sidebar; local copy). */
const thinScrollbar = {
  '&::-webkit-scrollbar': { width: '5px', height: '5px' },
  '&::-webkit-scrollbar-track': { background: 'transparent' },
  '&::-webkit-scrollbar-thumb': {
    background: 'var(--scrollbar-thumb)',
    borderRadius: '3px',
  },
  '&::-webkit-scrollbar-thumb:hover': { background: 'var(--scrollbar-thumb-hover)' },
  '&::-webkit-scrollbar-corner': { background: 'transparent' },
} as const;

/**
 * Chakra's polymorphic `as` typing does not surface the intrinsic `type`
 * attribute for `HStack as="button"`; the spread keeps the rendered
 * `<button type="button">` contract without a per-site cast.
 */
const buttonTypeAttr = { type: 'button' } as const;

interface SidebarRowSource {
  readonly id: SettingsNavId;
  readonly label: string;
  readonly icon: React.ElementType;
  readonly testId: string;
}

// ── Group label / sub-list label (plain text — never a heading) ──────────────

const GroupLabel: React.FC<{ testId: string; children: React.ReactNode }> = ({ testId, children }) => (
  <Text
    data-testid={testId}
    fontSize="xs"
    fontWeight="700"
    color="var(--text-secondary)"
    textTransform="uppercase"
    letterSpacing="0.1em"
    px={5}
    pt={4}
    pb={1}
    userSelect="none"
  >
    {children}
  </Text>
);

// ── Nav row / search-result row button ───────────────────────────────────────

const SidebarRowButton: React.FC<{
  row: SidebarRowSource;
  testId: string;
  isActive: boolean;
  onSelect: () => void;
}> = ({ row, testId, isActive, onSelect }) => (
  <HStack
    as="button"
    {...buttonTypeAttr}
    data-testid={testId}
    gap={2}
    px={5}
    py={2}
    w="100%"
    minH="32px"
    textAlign="left"
    cursor="pointer"
    fontWeight={isActive ? '600' : '500'}
    color={isActive ? 'var(--text-primary)' : 'var(--text-secondary)'}
    bg={isActive ? tint('var(--accent-primary)', 12) : 'transparent'}
    borderLeft="3px solid"
    borderColor={isActive ? 'var(--accent-strong)' : 'transparent'}
    _hover={{
      color: 'var(--text-primary)',
      bg: isActive ? tint('var(--accent-primary)', 12) : 'var(--hover-bg)',
    }}
    _focusVisible={{ outline: '2px solid var(--accent-strong)', outlineOffset: '-2px' }}
    aria-current={isActive ? 'page' : undefined}
    onClick={onSelect}
  >
    <Icon as={row.icon as any} boxSize="14px" flexShrink={0} aria-hidden="true" />
    <Text as="span" fontSize="sm" fontWeight="inherit" lineHeight="short">
      {row.label}
    </Text>
  </HStack>
);

// ── Setting-label sub-line button (sibling of its result row, never nested) ──

const SettingSubLineButton: React.FC<{
  testId: string;
  label: string;
  onSelect: () => void;
}> = ({ testId, label, onSelect }) => (
  <HStack
    as="button"
    {...buttonTypeAttr}
    data-testid={testId}
    pl={8}
    pr={5}
    py={1}
    w="100%"
    minH="24px"
    textAlign="left"
    cursor="pointer"
    fontSize="xs"
    fontWeight={500}
    lineHeight="short"
    color="var(--text-secondary)"
    bg="transparent"
    borderLeft="3px solid transparent"
    _hover={{ color: 'var(--text-primary)', bg: 'var(--hover-bg)' }}
    _focusVisible={{ outline: '2px solid var(--accent-strong)', outlineOffset: '-2px' }}
    onClick={onSelect}
  >
    <Text as="span" fontSize="xs" fontWeight="inherit" lineHeight="short">
      {label}
    </Text>
  </HStack>
);

function rowSource(
  entry: SettingsSectionEntry | SettingsDiscoveredEntry,
): SidebarRowSource {
  return { id: entry.id, label: entry.label, icon: entry.icon, testId: entry.testId };
}

export const SettingsSidebar: React.FC<SettingsSidebarProps> = ({
  staticSections,
  discoveredSections,
  activeSectionId,
  query,
  searchResult,
  onQueryChange,
  onSelectSection,
}) => {
  const searchInputRef = useRef<HTMLInputElement>(null);

  const staticById = new Map<string, SettingsSectionEntry>(
    staticSections.map((entry) => [entry.id, entry]),
  );
  const discoveredById = new Map<string, SettingsDiscoveredEntry>(
    discoveredSections.map((entry) => [entry.id, entry]),
  );

  const handleClearSearch = () => {
    onQueryChange('');
    searchInputRef.current?.focus();
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      onQueryChange('');
    }
  };

  const renderNavRow = (row: SidebarRowSource, key: string) => (
    <SidebarRowButton
      key={key}
      row={row}
      testId={row.testId}
      isActive={activeSectionId === row.id}
      onSelect={() => onSelectSection(row.id)}
    />
  );

  const renderMatch = (match: SettingsSearchMatch) => {
    const entry = staticById.get(match.sectionId) ?? discoveredById.get(match.sectionId);
    if (!entry) return null;
    const row = rowSource(entry);
    return (
      <VStack key={match.sectionId} align="stretch" gap={0}>
        <SidebarRowButton
          row={row}
          testId={`settings-search-result-${match.sectionId}`}
          isActive={activeSectionId === match.sectionId}
          onSelect={() => onSelectSection(match.sectionId)}
        />
        {match.matchedSettingLabels.map((settingLabel, index) => (
          <SettingSubLineButton
            key={`${match.sectionId}-${index}`}
            testId={`settings-search-setting-${match.sectionId}-${index}`}
            label={settingLabel}
            onSelect={() => onSelectSection(match.sectionId, settingLabel)}
          />
        ))}
      </VStack>
    );
  };

  // Idle mode: static sections grouped in SETTINGS_GROUPS order, rows by
  // ascending catalogue `order`; section-placement contributions render in
  // their declared group after the static rows (resolver order preserved).
  const idleGroups: Array<{
    group: SettingsGroup;
    staticRows: SidebarRowSource[];
    contributionRows: SidebarRowSource[];
  }> = SETTINGS_GROUPS.map((group) => ({
    group,
    staticRows: staticSections
      .filter((entry) => entry.group === group.id)
      .sort((a, b) => a.order - b.order)
      .map(rowSource),
    contributionRows: discoveredSections
      .filter((entry) => entry.group === group.id)
      .map(rowSource),
  })).filter(({ staticRows, contributionRows }) => staticRows.length + contributionRows.length > 0);

  // Filtered mode: matches in searchResult order, grouped by the entry's
  // declared group; empty groups are omitted, static matches precede
  // contribution matches.
  const filteredGroups: Array<{
    group: SettingsGroup;
    staticMatches: SettingsSearchMatch[];
    contributionMatches: SettingsSearchMatch[];
  }> = SETTINGS_GROUPS.map((group) => {
    const groupMatches = searchResult.matches.filter((match) => {
      const staticEntry = staticById.get(match.sectionId);
      if (staticEntry) return staticEntry.group === group.id;
      const discoveredEntry = discoveredById.get(match.sectionId);
      return discoveredEntry !== undefined && discoveredEntry.group === group.id;
    });
    return {
      group,
      staticMatches: groupMatches.filter((match) => staticById.has(match.sectionId)),
      contributionMatches: groupMatches.filter((match) => discoveredById.has(match.sectionId)),
    };
  }).filter(({ staticMatches, contributionMatches }) => staticMatches.length + contributionMatches.length > 0);

  return (
    <VStack
      as="nav"
      aria-label={SETTINGS_NAV_ARIA_LABEL}
      data-testid="settings-sidebar"
      align="stretch"
      gap={0}
      w="220px"
      flexShrink={0}
      h="100%"
      bg="var(--header-bg)"
      borderRight="1px solid"
      borderColor="var(--border-strong)"
      overflowY="auto"
      overflowX="hidden"
      css={thinScrollbar}
    >
      {/* Settings-local search field */}
      <Box flexShrink={0} px={4} pt={4} pb={2} position="relative">
        <Icon
          as={LuSearch as any}
          boxSize="14px"
          color="var(--text-secondary)"
          aria-hidden="true"
          position="absolute"
          left="10px"
          top="50%"
          transform="translateY(-50%)"
          pointerEvents="none"
        />
        <Input
          ref={searchInputRef}
          data-testid="settings-search-input"
          aria-label={SETTINGS_SEARCH_ARIA_LABEL}
          placeholder="Search settings"
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={handleSearchKeyDown}
          h="32px"
          size="sm"
          pl={8}
          pr={2}
          bg="var(--card-bg)"
          border="1px solid"
          borderColor="var(--border-strong)"
          borderRadius="md"
          color="var(--text-primary)"
          fontSize="sm"
          _placeholder={{ color: 'var(--text-secondary)' }}
          _hover={{ borderColor: 'var(--accent-strong)' }}
          _focusVisible={{ outline: '2px solid var(--accent-strong)', outlineOffset: '-2px' }}
        />
      </Box>

      {searchResult.empty ? (
        /* Inline no-results state — replaces the result list; content pane untouched */
        <VStack
          data-testid="settings-search-no-results"
          role="status"
          aria-live="polite"
          align="flex-start"
          gap={2}
          px={5}
          py={4}
        >
          <Text fontSize="sm" color="var(--text-secondary)">
            No settings match &quot;{searchResult.query}&quot;
          </Text>
          <Button
            type="button"
            size="sm"
            h="32px"
            data-testid="settings-search-clear"
            borderRadius="sm"
            color="var(--text-primary)"
            bg="var(--card-bg)"
            border="1px solid"
            borderColor="var(--border-strong)"
            _hover={{ borderColor: 'var(--accent-strong)' }}
            _focusVisible={{ outline: '2px solid var(--accent-strong)', outlineOffset: '-2px' }}
            onClick={handleClearSearch}
          >
            Clear search
          </Button>
        </VStack>
      ) : searchResult.active ? (
        /* Filtered mode — matching groups only, result rows + sibling sub-lines */
        filteredGroups.map(({ group, staticMatches, contributionMatches }) => (
          <VStack key={group.id} data-testid={`settings-group-${group.id}`} align="stretch" gap={0}>
            <GroupLabel testId={`settings-group-label-${group.id}`}>{group.label}</GroupLabel>
            {staticMatches.map(renderMatch)}
            {contributionMatches.length > 0 && group.id === 'applications' && (
              <GroupLabel testId="settings-app-settings-sublist">
                {APPLICATION_SETTINGS_SUBLIST_LABEL}
              </GroupLabel>
            )}
            {contributionMatches.map(renderMatch)}
          </VStack>
        ))
      ) : (
        /* Idle mode — five plain-text group labels with their nav rows */
        idleGroups.map(({ group, staticRows, contributionRows }) => (
          <VStack key={group.id} data-testid={`settings-group-${group.id}`} align="stretch" gap={0}>
            <GroupLabel testId={`settings-group-label-${group.id}`}>{group.label}</GroupLabel>
            {staticRows.map((row) => renderNavRow(row, row.id))}
            {contributionRows.length > 0 && group.id === 'applications' && (
              <GroupLabel testId="settings-app-settings-sublist">
                {APPLICATION_SETTINGS_SUBLIST_LABEL}
              </GroupLabel>
            )}
            {contributionRows.map((row) => renderNavRow(row, row.id))}
          </VStack>
        ))
      )}
    </VStack>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, HStack } from '@chakra-ui/react';
import { CompanionSettingsPanel } from '../../../shared/components/companion/CompanionSettingsPanel';
import { TelemetrySettings, BackgroundSettings } from '../../home';
import { IngestAutostartSettings } from '../../ingest/IngestAutostartSettings';
import { getApplications } from '../../applicationRegistry';
import { AppPresentationSettings } from './AppPresentationSettings';
import { InstalledAppsSettings } from './InstalledAppsSettings';
import { LayoutSettings, LAYOUT_NAV_ID } from './LayoutSettings';
import { PostgresSettings } from './PostgresSettings';
import { CreditsSettings } from '../credits/CreditsSettings';
import { SettingsContributionBoundary } from './SettingsContributionBoundary';
import { SettingsSidebar } from './SettingsSidebar';
import { SettingsSectionShell } from './SettingsSectionShell';
import type { SettingsSectionFocusRequest } from './SettingsSectionShell';
import {
  DEFAULT_SETTINGS_SECTION_ID,
  SETTINGS_SECTIONS,
  searchSettings,
} from '../settingsCatalog';
import type {
  SettingsDiscoveredEntry,
  SettingsHeadingMode,
  SettingsNavId,
} from '../settingsCatalog';
import {
  reportSettingsContributionRefusals,
  resolveSettingsContributions,
  toSettingsDiscoveredEntry,
} from '../settingsContributions';
import type { SettingsContributionEntry } from '../settingsContributions';

/**
 * SettingsSurface — the inner Settings shell (Spec #2868 ST-1; grouped
 * sidebar + section shell wired in Spec #3470 ST-4).
 *
 * Moved verbatim from the retired modal's inner container (sidebar nav,
 * section composition), MINUS the `<Dialog.*>` chrome / `Dialog.Title` /
 * internal close button — the feature window frame now owns the title, icon,
 * and min/max/close controls. Section content is unchanged; only the container
 * moved.
 *
 * #3470 ST-4: the flat sidebar is replaced by the grouped `SettingsSidebar`
 * (five task groups + Settings-local search) and the per-section padded
 * wrappers by the single padded `SettingsSectionShell` pane.
 *
 * #3489 ST-3: the shell consumes the declarative `SettingsContribution`
 * contract through `resolveSettingsContributions(getApplications())` — the
 * legacy `hasSettings` + `renderSettings()` discovery filter and the direct
 * `<ThemingSettings />` mount inside Appearance are retired. Accepted entries
 * are placed by their declared `group` / `placement` (`section` = a nav row +
 * shell-heading pane behind `SettingsContributionBoundary`; `in-section` =
 * rendered inside the target static section after its static content), and
 * refused descriptors are reported once via `reportSettingsContributionRefusals`
 * while every accepted contribution and static section keeps rendering.
 *
 * #3487 ST-4: the shell renders no save action or footer; every section
 * applies its controls immediately with its own inline saved/saving/error
 * feedback, and no save registration exists.
 */

export const SettingsSurface: React.FC = () => {
  // Computed at render, never at module scope: the `allApplications` glob may
  // evaluate this module before later features register. The registry is
  // immutable after startup, so a single memo is stable for the app lifetime.
  const contributionRegistry = useMemo(
    () => resolveSettingsContributions(getApplications()),
    [],
  );
  const contributions = contributionRegistry.entries;

  // R-2.4 — each unique refusal message is reported once through the bounded
  // reporter; a refused descriptor renders nothing while every accepted
  // contribution and all nine static sections keep rendering.
  useEffect(() => {
    reportSettingsContributionRefusals(contributionRegistry.refusals);
  }, [contributionRegistry]);

  // Every accepted entry feeds Settings search (an in-section entry folds its
  // title + keywords into its target static section and never yields its own
  // result row); only section-placement entries become sidebar nav rows.
  const discoveredEntries = useMemo<SettingsDiscoveredEntry[]>(
    () => contributions.map(toSettingsDiscoveredEntry),
    [contributions],
  );
  const sectionDiscoveredEntries = useMemo<SettingsDiscoveredEntry[]>(
    () => discoveredEntries.filter((entry) => entry.placement === 'section'),
    [discoveredEntries],
  );

  const [activeSection, setActiveSection] = useState<SettingsNavId>(DEFAULT_SETTINGS_SECTION_ID);
  const [query, setQuery] = useState('');
  const [focusRequest, setFocusRequest] = useState<SettingsSectionFocusRequest | null>(null);
  const focusTokenRef = useRef(0);

  // In-section contributions targeting the active static section, in resolver
  // order — rendered after that section's static content (R-1.1).
  const inSectionContributions = useMemo<SettingsContributionEntry[]>(
    () => contributions.filter(
      (entry) => entry.placement === 'in-section' && entry.targetSectionId === activeSection,
    ),
    [contributions, activeSection],
  );

  const searchResult = useMemo(
    () => searchSettings(query, discoveredEntries),
    [query, discoveredEntries],
  );

  // R-2.4 — passive auto-activation: while a query is active and matches exist,
  // a section that is not among the matches yields to the first match with NO
  // focus request, so focus stays in the search field. A zero-match query
  // leaves the active section rendered.
  useEffect(() => {
    if (!searchResult.active || searchResult.matches.length === 0) return;
    if (searchResult.matches.some((match) => match.sectionId === activeSection)) return;
    const firstMatch = searchResult.matches[0];
    if (!firstMatch) return;
    setActiveSection(firstMatch.sectionId);
  }, [searchResult, activeSection]);

  const handleSelectSection = useCallback(
    (sectionId: SettingsNavId, settingLabel?: string | null) => {
      focusTokenRef.current += 1;
      setActiveSection(sectionId);
      setFocusRequest({
        sectionId,
        settingLabel: settingLabel ?? null,
        token: focusTokenRef.current,
      });
    },
    [],
  );

  const activeStaticEntry = SETTINGS_SECTIONS.find((entry) => entry.id === activeSection);
  const activeDiscoveredEntry = discoveredEntries.find((entry) => entry.id === activeSection);
  const activeLabel = activeStaticEntry?.label ?? activeDiscoveredEntry?.label ?? '';
  const activeHeading: SettingsHeadingMode =
    activeStaticEntry?.heading ?? activeDiscoveredEntry?.heading ?? 'shell';

  // One contribution pane: the pass-through wrapper carries only the two data
  // attributes (no padding/radius/font props) and the boundary contains a
  // throwing `render()` to the local error card.
  const renderContribution = (entry: SettingsContributionEntry) => (
    <Box
      key={entry.id}
      data-testid={`settings-contribution-${entry.id}`}
      data-placement={entry.placement}
    >
      <SettingsContributionBoundary contributionId={entry.id} render={entry.render} />
    </Box>
  );

  return (
    <HStack align="stretch" h="100%" gap={0}>

      {/* Left sidebar — grouped navigation + Settings-local search */}
      <SettingsSidebar
        staticSections={SETTINGS_SECTIONS}
        discoveredSections={sectionDiscoveredEntries}
        activeSectionId={activeSection}
        query={query}
        searchResult={searchResult}
        onQueryChange={setQuery}
        onSelectSection={handleSelectSection}
      />

      {/* Right content column */}
      <Box flex={1} display="flex" flexDirection="column" overflow="hidden" minW={0}>
        <SettingsSectionShell
          sectionId={activeSection}
          label={activeLabel}
          heading={activeHeading}
          focusRequest={focusRequest}
        >
          {activeSection === 'companion' && <CompanionSettingsPanel />}
          {activeSection === 'appearance' && (
            <>
              {/* Desktop background (Spec #2899 ST-4) — home-owned, rendered
                  FIRST so the headline control is discoverable without
                  scrolling; immediate write-through via the background store
                  (no Save-footer gating). Theming renders after it as the
                  in-section `theming.appearance` contribution (Spec #3489). */}
              <BackgroundSettings />
            </>
          )}
          {activeSection === 'telemetry' && <TelemetrySettings />}
          {activeSection === 'apps' && <AppPresentationSettings />}
          {activeSection === 'ingest' && <IngestAutostartSettings />}
          {activeSection === 'postgres' && <PostgresSettings />}
          {activeSection === LAYOUT_NAV_ID && <LayoutSettings />}
          {activeSection === 'installed-apps' && <InstalledAppsSettings />}
          {activeSection === 'credits' && <CreditsSettings />}
          {/* In-section contributions render inside the active static section's
              content, after that section's static content (R-1.1). */}
          {inSectionContributions.map((entry) => renderContribution(entry))}
          {/* Section-placement contributions render only when active; the shell
              heading text is the contribution title (`heading: 'shell'`). */}
          {contributions.map((entry) =>
            entry.placement === 'section' && activeSection === entry.id
              ? renderContribution(entry)
              : null,
          )}
        </SettingsSectionShell>
      </Box>

    </HStack>
  );
};

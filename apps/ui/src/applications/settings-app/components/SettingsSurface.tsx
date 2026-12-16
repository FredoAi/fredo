import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, HStack } from '@chakra-ui/react';
import { LuSave } from 'react-icons/lu';
import { CompanionSettingsPanel } from '../../../shared/components/companion/CompanionSettingsPanel';
import { SettingsSaveProvider, useSettingsSaveContext } from '../../settings/SettingsSaveContext';
import { ThemingSettings } from '../../theming';
import { TelemetrySettings, BackgroundSettings } from '../../home';
import { IngestAutostartSettings } from '../../ingest/IngestAutostartSettings';
import { getApplications, dedupeByApplicationId } from '../../applicationRegistry';
import { AppPresentationSettings } from './AppPresentationSettings';
import { InstalledAppsSettings } from './InstalledAppsSettings';
import { LayoutSettings, LAYOUT_NAV_ID } from './LayoutSettings';
import { PostgresSettings } from './PostgresSettings';
import { CreditsSettings } from '../credits/CreditsSettings';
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

/**
 * SettingsSurface — the inner Settings shell (Spec #2868 ST-1; grouped
 * sidebar + section shell wired in Spec #3470 ST-4).
 *
 * Moved verbatim from the retired modal's inner container (sidebar nav,
 * section composition, keyed Save provider, unified footer), MINUS the
 * `<Dialog.*>` chrome / `Dialog.Title` / internal close button — the feature
 * window frame now owns the title, icon, and min/max/close controls. Section
 * content is unchanged; only the container moved.
 *
 * #3470 ST-4: the flat sidebar is replaced by the grouped `SettingsSidebar`
 * (five task groups + Settings-local search) and the per-section padded
 * wrappers by the single padded `SettingsSectionShell` pane. The legacy
 * `hasSettings` + `renderSettings()` discovery filter, the `theming` direct
 * in-section mount inside Appearance, the `SettingsSaveProvider key=
 * {activeSection}` provider and the `<SaveFooter />` stay where they shipped.
 */

// ── Unified save footer — reads save fn from context ─────────────────────────
const SaveFooter: React.FC = () => {
  const { saveFn } = useSettingsSaveContext();
  const [saving, setSaving] = useState(false);

  if (!saveFn) return null;

  const handleSave = async () => {
    setSaving(true);
    try { await saveFn(); } finally { setSaving(false); }
  };

  return (
    <HStack
      px={5} py={3}
      borderTop="1px solid"
      borderColor="var(--border-color)"
      justify="flex-end"
      flexShrink={0}
      bg="var(--card-bg)"
    >
      <Button
        size="sm"
        loading={saving}
        onClick={handleSave}
        background="var(--accent-primary)"
        color="var(--accent-contrast)"
        _hover={{ opacity: 0.9 }}
      >
        <LuSave /> Save
      </Button>
    </HStack>
  );
};

export const SettingsSurface: React.FC = () => {
  // Computed at render, never at module scope: the `allApplications` glob may
  // evaluate this module before later features register. The registry is
  // immutable after startup, so a single memo is stable for the app lifetime.
  const featureSettingsTabs = useMemo(
    () => dedupeByApplicationId(getApplications()).filter(
      (f) => f.hasSettings && typeof f.renderSettings === 'function',
    ),
    [],
  );

  // Legacy app-settings discovery stays under the Applications group's
  // "Application settings" sub-list (R-3.2). `theming` (hasSettings = false)
  // is excluded by the filter above and remains a direct in-section mount
  // inside Appearance — it never becomes a nav row.
  const discoveredSections = useMemo<SettingsDiscoveredEntry[]>(
    () => featureSettingsTabs.map((feature, index) => ({
      id: feature.id,
      label: feature.name,
      icon: feature.icon,
      order: 2 + index,
      testId: `settings-nav-${feature.id}`,
      heading: 'shell',
      keywords: [],
      settingLabels: [],
    })),
    [featureSettingsTabs],
  );

  const [activeSection, setActiveSection] = useState<SettingsNavId>(DEFAULT_SETTINGS_SECTION_ID);
  const [query, setQuery] = useState('');
  const [focusRequest, setFocusRequest] = useState<SettingsSectionFocusRequest | null>(null);
  const focusTokenRef = useRef(0);

  const searchResult = useMemo(
    () => searchSettings(query, discoveredSections),
    [query, discoveredSections],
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
  const activeDiscoveredEntry = discoveredSections.find((entry) => entry.id === activeSection);
  const activeLabel = activeStaticEntry?.label ?? activeDiscoveredEntry?.label ?? '';
  const activeHeading: SettingsHeadingMode =
    activeStaticEntry?.heading ?? activeDiscoveredEntry?.heading ?? 'shell';

  return (
    <HStack align="stretch" h="100%" gap={0}>

      {/* Left sidebar — grouped navigation + Settings-local search */}
      <SettingsSidebar
        staticSections={SETTINGS_SECTIONS}
        discoveredSections={discoveredSections}
        activeSectionId={activeSection}
        query={query}
        searchResult={searchResult}
        onQueryChange={setQuery}
        onSelectSection={handleSelectSection}
      />

      {/* Right content column — provider resets on section change via key */}
      <SettingsSaveProvider key={activeSection}>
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
                    (no Save-footer gating). */}
                <BackgroundSettings />
                <ThemingSettings />
              </>
            )}
            {activeSection === 'telemetry' && <TelemetrySettings />}
            {activeSection === 'apps' && <AppPresentationSettings />}
            {activeSection === 'ingest' && <IngestAutostartSettings />}
            {activeSection === 'postgres' && <PostgresSettings />}
            {activeSection === LAYOUT_NAV_ID && <LayoutSettings />}
            {activeSection === 'installed-apps' && <InstalledAppsSettings />}
            {activeSection === 'credits' && <CreditsSettings />}
            {featureSettingsTabs.map((feature) =>
              activeSection === feature.id ? (
                <React.Fragment key={feature.id}>
                  {feature.renderSettings!() as React.ReactNode}
                </React.Fragment>
              ) : null,
            )}
          </SettingsSectionShell>
          <SaveFooter />
        </Box>
      </SettingsSaveProvider>

    </HStack>
  );
};

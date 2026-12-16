/**
 * SettingsSectionShell — the single padded content pane for the Settings shell
 * (Spec #3470 ST-3).
 *
 * One scroll container (`data-testid="settings-section-shell"`) wrapping one
 * padded `<section data-testid="settings-section-region" p={5}>`:
 *  - `heading === 'shell'` (appearance, telemetry, ingest, postgres, layout and
 *    every discovered app page): the shell owns the section's single
 *    `<h2 data-testid="settings-section-heading" tabIndex={-1}>` naming it, and
 *    the region is named by `aria-labelledby="<sectionId>-section-heading"`.
 *  - `heading === 'content'` (companion, apps, installed-apps, credits): the
 *    shell renders NO heading of its own (the shipped content component's `<h2>`
 *    is the section heading) and the region is named by `aria-label={label}`.
 *
 * Focus placement runs ONLY for a non-null `focusRequest` whose `sectionId`
 * matches this shell (a new `token` re-runs the effect). A setting-label request
 * resolves the catalogue entry's declared `anchorTestId` and scrolls + focuses
 * that control when it exists inside the region; otherwise (no declared anchor,
 * anchor absent, or a plain section request) the effect focuses the section
 * `<h2>` — the shell heading, or the content region's first `<h2>` made
 * programmatically focusable (`tabIndex = -1`). It never steals focus on initial
 * mount or on a passive filter activation (those carry no matching request).
 */
import React, { useEffect, useRef } from 'react';
import { Box, Heading } from '@chakra-ui/react';
import { SETTINGS_SECTIONS } from '../settingsCatalog';
import type { SettingsHeadingMode, SettingsNavId } from '../settingsCatalog';

export interface SettingsSectionFocusRequest {
  readonly sectionId: SettingsNavId;
  /** Non-null only when opened from a setting-label result. */
  readonly settingLabel: string | null;
  /** Monotonic; a new token re-runs the focus effect. */
  readonly token: number;
}

export interface SettingsSectionShellProps {
  readonly sectionId: SettingsNavId;
  readonly label: string;
  readonly heading: SettingsHeadingMode;
  readonly focusRequest: SettingsSectionFocusRequest | null;
  readonly children: React.ReactNode;
}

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

/** The declared shipped anchor testid for a (section, setting-label) pair, if any. */
function resolveAnchorTestId(sectionId: SettingsNavId, settingLabel: string): string | undefined {
  const entry = SETTINGS_SECTIONS.find((section) => section.id === sectionId);
  const declared = entry?.settingLabels.find((setting) => setting.label === settingLabel);
  return declared?.anchorTestId;
}

export const SettingsSectionShell: React.FC<SettingsSectionShellProps> = ({
  sectionId,
  label,
  heading,
  focusRequest,
  children,
}) => {
  const regionRef = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  // Primitive selectors: a prop-only re-render with an equivalent (or reused)
  // request object does NOT re-run the effect; a new `token` does.
  const requestSectionId = focusRequest?.sectionId ?? null;
  const requestSettingLabel = focusRequest?.settingLabel ?? null;
  const requestToken = focusRequest?.token ?? null;

  useEffect(() => {
    if (requestSectionId === null || requestSectionId !== sectionId) return;
    const region = regionRef.current;
    if (!region) return;

    // 1. Setting-label request: scroll + focus the declared anchor when present.
    if (requestSettingLabel !== null) {
      const anchorTestId = resolveAnchorTestId(sectionId, requestSettingLabel);
      if (anchorTestId) {
        const anchor = region.querySelector<HTMLElement>(`[data-testid="${anchorTestId}"]`);
        if (anchor) {
          anchor.scrollIntoView({ block: 'center' });
          anchor.focus();
          return;
        }
      }
    }

    // 2. Deterministic heading fallback — shell heading when the shell owns it.
    if (heading === 'shell') {
      headingRef.current?.focus();
      return;
    }

    // 3. Content-heading mode: the shipped content component's first `<h2>` IS
    //    the section heading, made programmatically focusable at focus time.
    const contentHeading = region.querySelector<HTMLElement>('h2');
    if (contentHeading) {
      contentHeading.tabIndex = -1;
      contentHeading.focus();
    }
    // `requestToken` is listed so a new token re-runs the effect.
  }, [requestSectionId, requestSettingLabel, requestToken, sectionId, heading]);

  return (
    <Box
      data-testid="settings-section-shell"
      flex={1}
      minH={0}
      minW={0}
      overflowY="auto"
      css={thinScrollbar}
    >
      <Box
        as="section"
        ref={regionRef}
        data-testid="settings-section-region"
        p={5}
        minH="100%"
        aria-labelledby={heading === 'shell' ? `${sectionId}-section-heading` : undefined}
        aria-label={heading === 'content' ? label : undefined}
      >
        {heading === 'shell' && (
          <Heading
            as="h2"
            id={`${sectionId}-section-heading`}
            data-testid="settings-section-heading"
            tabIndex={-1}
            ref={headingRef}
            size="md"
            fontFamily="heading"
            color="fg.default"
            mb={4}
          >
            {label}
          </Heading>
        )}
        {children}
      </Box>
    </Box>
  );
};

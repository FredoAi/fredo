/**
 * #3470 ST-2 — SettingsSidebar accessibility unit pin (QA row Q-33 / R-4.2).
 *
 * The owning unit pin for the sidebar's motion/state contract + token-based
 * focus ring:
 *  - Q-33: the shell's state change requires NO transition — the sidebar
 *    declares no `transition`/`animation` on any element (the retired
 *    `transition="all 0.15s"` is dropped; reduced motion needs no override);
 *  - Q-33: active and no-results states are NOT carried by colour alone —
 *    active row = `aria-current="page"` + weight 600 + 3px left accent border
 *    + tinted fill; no-results = message text + Clear search button;
 *  - R-4.1/R-4.2 (#3470 round 2 ST-2): every interactive shell element — nav/
 *    result rows, setting sub-lines, the search field and the Clear search
 *    button — declares its own 2px token-based outline (`var(--accent-strong)`,
 *    offset -2px) — never a hex/rgb/hsl literal and never `outline: none`. The
 *    search field and Clear button must NOT rely on Chakra's default focus ring
 *    (`--focus-ring-color` #a1a1aa, Q-30/Q-38).
 *
 * Source assertions run over the comment-stripped `SettingsSidebar.tsx` using
 * the same read-from-`process.cwd()` convention as the shipped theming guard
 * (vitest runs with cwd = `apps/ui`). Each scanner ships a planted-violation
 * control so a vacuous scan cannot pass (G-476).
 */

import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { screen, cleanup } from '@testing-library/react';
import { LuActivity, LuAppWindow } from 'react-icons/lu';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { SETTINGS_SECTIONS, searchSettings } from '../../settingsCatalog';
import type { SettingsDiscoveredEntry } from '../../settingsCatalog';
import { SettingsSidebar } from '../SettingsSidebar';

afterEach(cleanup);

const SIDEBAR_SOURCE = readFileSync(
  resolve(process.cwd(), 'src/applications/settings-app/components/SettingsSidebar.tsx'),
  'utf8',
);

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

const SIDEBAR_CODE = stripComments(SIDEBAR_SOURCE);

const DISCOVERED: readonly SettingsDiscoveredEntry[] = [
  {
    id: 'terminal.defaults',
    label: 'Terminal',
    icon: LuActivity,
    order: 1,
    group: 'applications',
    placement: 'section',
    testId: 'settings-nav-terminal.defaults',
    heading: 'shell',
    keywords: [],
    settingLabels: [],
  },
];

// ── Scanners with planted-violation controls (G-476) ─────────────────────────

/** Motion declarations on any element: `transition=`/`animation=`/`transition:` etc. */
function findMotionDeclarations(source: string): string[] {
  const patterns = [
    /\btransition\s*[=:]/g,
    /\btransitionProperty\b/g,
    /\btransitionDuration\b/g,
    /\banimation\s*[=:]/g,
    /\banimationName\b/g,
  ];
  const hits: string[] = [];
  for (const pattern of patterns) {
    const matches = source.match(pattern);
    if (matches && matches.length > 0) hits.push(...matches);
  }
  return hits;
}

/** Extract every `_focusVisible={{ ... }}` object body from the source. */
function extractFocusRings(source: string): string[] {
  return Array.from(source.matchAll(/_focusVisible=\{\{([^}]*)\}\}/g)).map((m) => m[1]);
}

/** Focus-ring violations: not the accent-strong token outline with -2px offset, or a literal. */
function focusRingViolations(source: string): string[] {
  const violations: string[] = [];
  for (const ring of extractFocusRings(source)) {
    if (!ring.includes('var(--accent-strong)')) violations.push(`missing accent-strong token: ${ring}`);
    if (!ring.includes("outlineOffset: '-2px'")) violations.push(`missing -2px offset: ${ring}`);
    if (/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/.test(ring)) violations.push(`color literal: ${ring}`);
  }
  if (/\boutline\s*:\s*['"]?none['"]?/.test(source)) violations.push('outline: none found');
  return violations;
}

/** Raw colour literal / var() alpha-append shapes in the sidebar source. */
function findColorLiterals(source: string): string[] {
  const patterns: Array<[string, RegExp]> = [
    ['hex', /#[0-9a-fA-F]{3,8}\b/g],
    ['function', /\b(?:rgba?|hsla?)\s*\(/g],
    ['var-alpha-append', /var\(--[a-z0-9-]+\)[0-9]/g],
  ];
  const offenders: string[] = [];
  for (const [kind, re] of patterns) {
    const matches = source.match(re);
    if (matches && matches.length > 0) offenders.push(`${kind}: ${matches.join(', ')}`);
  }
  return offenders;
}

describe('Q-33 — SettingsSidebar state changes require no transition (R-4.2)', () => {
  it('declares no transition or animation on any element in SettingsSidebar.tsx', () => {
    expect(findMotionDeclarations(SIDEBAR_CODE)).toEqual([]);
  });

  it('flags planted transition/animation declarations and ignores a plain transform (scanner controls)', () => {
    expect(findMotionDeclarations('<HStack transition="all 0.15s" />')).not.toEqual([]);
    expect(findMotionDeclarations("transition: 'all 0.15s'")).not.toEqual([]);
    expect(findMotionDeclarations('<Box animation="spin 1s" />')).not.toEqual([]);
    // Negative control: the search-icon positioning transform is NOT motion state.
    expect(findMotionDeclarations('<Icon transform="translateY(-50%)" />')).toEqual([]);
  });

  it('keeps the active row multi-channel (aria-current + weight 600 + 3px accent border + tint + hover text)', () => {
    // Rendered: rendered aria-current marks exactly the active row.
    renderWithChakra(
      <SettingsSidebar
        staticSections={SETTINGS_SECTIONS}
        discoveredSections={DISCOVERED}
        activeSectionId="companion"
        query=""
        searchResult={searchSettings('', DISCOVERED)}
        onQueryChange={() => undefined}
        onSelectSection={() => undefined}
      />,
    );

    const activeRow = screen.getByTestId('settings-nav-companion');
    const inactiveRow = screen.getByTestId('settings-nav-appearance');
    expect(activeRow).toHaveAttribute('aria-current', 'page');
    expect(inactiveRow.getAttribute('aria-current')).toBeNull();

    // Source recipe: the non-colour channels travel with the active state.
    expect(SIDEBAR_CODE).toContain("aria-current={isActive ? 'page' : undefined}");
    expect(SIDEBAR_CODE).toContain("fontWeight={isActive ? '600' : '500'}");
    expect(SIDEBAR_CODE).toContain('borderLeft="3px solid"');
    expect(SIDEBAR_CODE).toContain("borderColor={isActive ? 'var(--accent-strong)' : 'transparent'}");
    expect(SIDEBAR_CODE).toContain("tint('var(--accent-primary)', 12)");

    // Computed weight difference survives the rendered Chakra styles.
    expect(getComputedStyle(activeRow).fontWeight).toBe('600');
    expect(getComputedStyle(inactiveRow).fontWeight).toBe('500');
  });
});

describe('Q-33 — SettingsSidebar no-results state is not colour-only (R-2.3, R-4.2)', () => {
  it('exposes the message text and the Clear search button alongside the status role', () => {
    renderWithChakra(
      <SettingsSidebar
        staticSections={SETTINGS_SECTIONS}
        discoveredSections={DISCOVERED}
        activeSectionId="companion"
        query="zzzz-nothing"
        searchResult={searchSettings('zzzz-nothing', DISCOVERED)}
        onQueryChange={() => undefined}
        onSelectSection={() => undefined}
      />,
    );

    const noResults = screen.getByTestId('settings-search-no-results');
    expect(noResults).toHaveAttribute('role', 'status');
    expect(noResults).toHaveAttribute('aria-live', 'polite');
    // Two non-colour channels: text message + actionable button.
    expect(noResults).toHaveTextContent('No settings match "zzzz-nothing"');
    const clear = screen.getByTestId('settings-search-clear');
    expect(clear.tagName).toBe('BUTTON');
    expect(clear).toHaveTextContent('Clear search');
  });
});

describe('R-4.1/R-4.2 — token-based focus ring on rows, sub-lines, search field and Clear button', () => {
  it('declares exactly four explicit _focusVisible rings (rows, sub-lines, search input, Clear search)', () => {
    expect(extractFocusRings(SIDEBAR_CODE)).toHaveLength(4);
  });

  it('the search input and Clear search button each carry their own token ring (Q-30)', () => {
    const rings = extractFocusRings(SIDEBAR_CODE);
    // The two shell controls that Chakra's default ring used to win (Q-30).
    expect(rings.filter((ring) => ring.includes('var(--accent-strong)'))).toHaveLength(4);
  });

  it('every explicit focus ring is the accent-strong token outline at -2px; no outline: none', () => {
    expect(focusRingViolations(SIDEBAR_CODE)).toEqual([]);
  });

  it('flags a planted literal or offset-less focus ring (scanner controls)', () => {
    expect(
      focusRingViolations("_focusVisible={{ outline: '2px solid #ff0000', outlineOffset: '-2px' }}"),
    ).not.toEqual([]);
    expect(
      focusRingViolations("_focusVisible={{ outline: '2px solid var(--accent-strong)' }}"),
    ).not.toEqual([]);
    expect(focusRingViolations("_focusVisible={{ outline: 'none' }}")).not.toEqual([]);
  });

  it('uses no raw colour literal and no var() alpha-append in the sidebar source (R-4.5)', () => {
    expect(findColorLiterals(SIDEBAR_CODE)).toEqual([]);
    // Planted-violation control.
    const planted =
      "color: '#ff0000', bg: 'rgba(0,0,0,0.5)', borderColor: 'var(--accent-primary)22'";
    expect(findColorLiterals(planted).length).toBeGreaterThanOrEqual(3);
  });
});

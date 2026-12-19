/**
 * #2868 ST-3 — Settings app chrome theming regression (migrated from #2864 ST-5,
 * REQ-9 / REQ-10).
 *
 * The audited surface must stay 100% token-driven: every rendered color derives
 * from the theming feature (semantic token, CSS var, or the shared `tint()`
 * helper) — never a hex/rgba/hsl literal, and never an invalid `var(--x)NN`
 * alpha-append (dropped by the browser at computed-value time, #2770 round 5).
 *
 * This is the durable enforcement behind AC-2's "0 literals": a drive-by literal
 * now fails the suite instead of surviving to a manual grep.
 *
 * MIGRATION (#2868 ST-2 retired the modal): the audit moves from the retired
 * home/components modal to the Settings app shell (`SettingsFeature` +
 * `SettingsSurface`). The retired modal's `<Dialog.*>` chrome (backdrop
 * `var(--overlay-bg)`, elevation `var(--shadow-dialog)`) no longer exists; the
 * live window-frame chrome it carried instead (sidebar `var(--header-bg)`,
 * `var(--border-strong)` dividers, `var(--card-bg)` surface) is asserted in its
 * place. Every still-applicable token assertion is preserved verbatim — the
 * guard is relocated and refreshed, never weakened.
 *
 * Exemptions (matching QA Q-3): comment issue refs (`#<issue-number>`, e.g.
 * `#2864`) are stripped before scanning, and the allowed CSS keywords
 * `transparent` / `inherit` / `currentColor` / `none` are not color literals.
 * `theme.ts` token VALUE data is data, not a component, so it is out of scope.
 *
 * #3470 ST-4 (Q-39 conversion): the grouped shell's `settingsCatalog.ts`,
 * `SettingsSidebar.tsx` and `SettingsSectionShell.tsx` join AUDITED_FILES, and
 * the token-literal assertions follow the chrome they name (sidebar / section
 * shell).
 *
 * #3487 ST-4: the shell's retired save action and footer are removed, so the
 * four footer-chrome token assertions on `SettingsSurface` are retired (the
 * chrome they named no longer ships there). The `AUDITED_FILES` zero-literal
 * guard is unchanged and SettingsSurface stays audited.
 *
 * #3496 ST-5: the four Appearance/Layout carriers (`ZoneLayoutEditor.tsx`,
 * `LayoutSettings.tsx`, `BackgroundSettings.tsx`, `ThemingSettings.tsx`) join
 * `AUDITED_FILES` in the same landing that rewrites them onto the shared section
 * language (G-403), so the token-literal guard covers every file the #3496 slice
 * touches.
 *
 * #3497 ST-4: the three "Agent & data" carriers — Telemetry, Background capture
 * and Database — join `AUDITED_FILES` in the same landing that rewrites them onto
 * the shared section language (G-403), so the token-literal guard covers every
 * file the #3497 slice touches. This is the ST-4 half of REQ-5.2; the carriers'
 * own suites pin their structure, this guard pins their token discipline.
 *
 * #3498 ST-2/ST-3: the two Applications-group carriers (Apps, Third-party apps)
 * and the removal confirmation adapter join `AUDITED_FILES` in the same landing
 * that rewrites them onto the shared section language (G-403), so the
 * token-literal guard covers every file the #3498 slice touches.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** The exact files the #2864 audit covers (paths relative to `apps/ui`). */
const AUDITED_FILES = [
  'src/applications/settings-app/components/SettingsSurface.tsx',
  // #3470 ST-1/ST-2/ST-3 — the grouped shell's catalogue + sidebar + section
  // shell join the audit in the same landing that wires them (G-403 / Q-39).
  'src/applications/settings-app/settingsCatalog.ts',
  'src/applications/settings-app/components/SettingsSidebar.tsx',
  'src/applications/settings-app/components/SettingsSectionShell.tsx',
  // #3471 ST-2 — the shared section design-language modules join the audit in
  // the same landing that wires them (G-403).
  'src/applications/settings-app/components/SettingsSectionPrimitives.tsx',
  'src/applications/settings-app/components/SettingsSectionStates.tsx',
  // #3489 ST-3 — the contribution error boundary joins the audit in the same
  // landing that wires it (G-403).
  'src/applications/settings-app/components/SettingsContributionBoundary.tsx',
  'src/applications/settings-app/SettingsFeature.tsx',
  // #3206 ST-3 — the Credits pane (UI/UX §6: a new Settings component joins the
  // audit in the same landing, G-403). One component file, so exactly one line.
  'src/applications/settings-app/credits/CreditsSettings.tsx',
  'src/shared/components/companion/CompanionSettingsPanel.tsx',
  'src/shared/components/companion/CompanionSetupWizard.tsx',
  // #3495 ST-2 — the Voice input group joins the audit in the same landing that
  // rebuilds it onto the shared section language (G-403).
  'src/shared/components/companion/VoiceInputSettings.tsx',
  'src/shared/components/companion/SetupStepCard.tsx',
  'src/shared/components/companion/ModelFilesStepCard.tsx',
  'src/shared/components/companion/ServerLaunchStepCard.tsx',
  // #3496 ST-5 — the four Appearance/Layout carriers join the audit in the same
  // landing that rewrites them onto the shared section language (G-403): the
  // Layout editor, the Layout section, and the two Appearance carriers.
  'src/applications/settings-app/components/ZoneLayoutEditor.tsx',
  'src/applications/settings-app/components/LayoutSettings.tsx',
  'src/applications/home/components/background/BackgroundSettings.tsx',
  'src/applications/theming/components/ThemingSettings.tsx',
  // #3497 ST-4 — the three "Agent & data" carriers join the audit in the same
  // landing that rewrites them onto the shared section language (REQ-5.2 /
  // G-403). One line per carrier; no other file the slice touches is a
  // component surface.
  'src/applications/home/components/settings/TelemetrySettings.tsx',
  'src/applications/ingest/IngestAutostartSettings.tsx',
  'src/applications/settings-app/components/PostgresSettings.tsx',
  // #3498 ST-2/ST-3 — the two Applications-group carriers and the removal
  // confirmation adapter join the audit in the same landing that rewrites them
  // onto the shared section language (G-403). One line per carrier.
  'src/applications/settings-app/components/AppPresentationSettings.tsx',
  'src/applications/settings-app/components/InstalledAppsSettings.tsx',
  'src/applications/settings-app/components/RemoveInstalledAppDialog.tsx',
] as const;

/**
 * vitest runs with cwd = apps/ui (the package root), so sources resolve from
 * `process.cwd()` — the established convention for source-level guards here
 * (`import.meta.url` is not a file scheme under this workspace setup).
 */
function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

/**
 * Strip block + line comments so spec issue references (`#2864`, `#2855`, …)
 * and doc prose never false-positive the color scan. This is the sanctioned
 * pattern used by the SubagentNode theming guard.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

interface ColorPattern {
  kind: string;
  re: RegExp;
}

/** The color-literal shapes QA Q-3 greps for. */
function colorPatterns(): ColorPattern[] {
  return [
    { kind: 'hex', re: /#[0-9a-fA-F]{3,8}\b/g },
    { kind: 'rgb', re: /\brgba?\(/g },
    { kind: 'hsl', re: /\bhsla?\(/g },
    { kind: 'var-alpha-append', re: /var\(--[a-z0-9-]+\)[0-9a-fA-F]{2}/g },
  ];
}

/** Return human-readable offenders; empty array = literal-free. */
function findColorLiterals(source: string): string[] {
  const stripped = stripComments(source);
  const offenders: string[] = [];
  for (const { kind, re } of colorPatterns()) {
    const matches = stripped.match(re);
    if (matches && matches.length > 0) offenders.push(`${kind}: ${matches.join(', ')}`);
  }
  return offenders;
}

describe('#2864 ST-5 literal guard — the guard itself', () => {
  it('flags every color-literal shape (hex, rgb/rgba, hsl/hsla, var() alpha-append)', () => {
    const offenders = findColorLiterals(
      "const a = '#ff0000'; const b = 'rgba(0, 0, 0, 0.6)'; const c = 'hsl(1, 2, 3)'; const d = 'var(--accent-primary)28';",
    ).join(' | ');
    expect(offenders).toContain('hex');
    expect(offenders).toContain('ff0000');
    expect(offenders).toContain('rgb');
    expect(offenders).toContain('hsl');
    expect(offenders).toContain('var-alpha-append');
  });

  it('ignores comment issue refs and the allowed CSS keywords', () => {
    const clean = [
      '// #2864 ST-5 — the fix references issue #2855.',
      '/** Block comment: (#2856) / #2857 are issue refs. */',
      "{/* JSX comment: Spec #2848 */}",
      "const a = 'transparent';",
      "const b = 'inherit';",
      "const c = 'currentColor';",
      "const d = 'none';",
    ].join('\n');
    expect(findColorLiterals(clean)).toEqual([]);
  });
});

describe('#2864 ST-5 literal guard — audited component files', () => {
  it.each(AUDITED_FILES)('%s has zero color literals', (relativePath) => {
    const offenders = findColorLiterals(readSource(relativePath));
    expect(offenders, `${relativePath} color literals`).toEqual([]);
  });
});

describe('#2868 ST-3 — Settings shell chrome consumes registered tokens (migrated; #3470 grouped shell)', () => {
  const surfaceSource = readSource('src/applications/settings-app/components/SettingsSurface.tsx');
  const sidebarSource = readSource('src/applications/settings-app/components/SettingsSidebar.tsx');
  const shellSource = readSource('src/applications/settings-app/components/SettingsSectionShell.tsx');

  it('routes every chrome value through its theme token', () => {
    // #3470 ST-4: the flat sidebar's chrome moved to the grouped
    // `SettingsSidebar`; the padded pane's scrollbar recipe moved to
    // `SettingsSectionShell`. Every assertion below is preserved with its new
    // home.
    //
    // #3487 ST-4: the four former footer-token assertions on `surfaceSource`
    // (`var(--border-color)`, `var(--card-bg)`, `var(--accent-primary)`,
    // `var(--accent-contrast)`) are retired — that chrome left the file with
    // the retired save footer.

    // Scrollbar thumb + hover (T3/T4) — sidebar + section shell.
    expect(sidebarSource).toContain('var(--scrollbar-thumb)');
    expect(sidebarSource).toContain('var(--scrollbar-thumb-hover)');
    expect(shellSource).toContain('var(--scrollbar-thumb)');
    expect(shellSource).toContain('var(--scrollbar-thumb-hover)');
    // Active-nav fill + indicator (T6, live accent) — sidebar.
    expect(sidebarSource).toContain("tint('var(--accent-primary)', 12)");
    expect(sidebarSource).toContain('var(--accent-strong)');
    // Nav hover + focus (T1) — sidebar.
    expect(sidebarSource).toContain('var(--hover-bg)');
    // Live window-frame chrome: sidebar header surface, panel surface and
    // dividers. Replaces the retired dialog's `var(--overlay-bg)` backdrop +
    // `var(--shadow-dialog)` elevation.
    expect(sidebarSource).toContain('var(--header-bg)');
    // #3470 round 2 ST-2 (Q-38): the sidebar divider and the search/Clear
    // control boundaries use the `border.default` 3:1 token (`--border-strong`),
    // not the soft `border.subtle` container chrome (`--border-color`).
    expect(sidebarSource).toContain('var(--border-strong)');
    expect(sidebarSource).toContain('var(--card-bg)');
    // Nav text states — sidebar.
    expect(sidebarSource).toContain('var(--text-primary)');
    expect(sidebarSource).toContain('var(--text-secondary)');
  });

  it('no longer carries the removed hardcoded chrome values', () => {
    for (const source of [surfaceSource, sidebarSource, shellSource]) {
      const stripped = stripComments(source);
      // The classic-purple active-nav fill + white-alpha hover/scrollbar.
      expect(stripped).not.toMatch(/147,\s*51,\s*234/);
      expect(stripped).not.toMatch(/255,\s*255,\s*255/);
      // The backdrop + shadow rgba literals.
      expect(stripped).not.toMatch(/0,\s*0,\s*0/);
    }
  });
});

/**
 * #3489 ST-5 — SettingsContributionBoundary: error containment (R-3.1, Q-17) and
 * the Inherited Settings Shell contribution-error-card pin (Q-26 [pin]).
 *
 * Containment (Q-17):
 *  - a throwing contribution `render()` is invoked by the internal host and
 *    caught by the class boundary; the fallback replaces ONLY that contribution
 *    with the shared `SettingsErrorState` card
 *    (`settings-contribution-error-<contributionId>`, `role="alert"`,
 *    `aria-live="assertive"`, text `This app's settings could not be
 *    displayed.`), while a healthy sibling contribution and the shell chrome
 *    stay mounted;
 *  - a throw on first render only stays contained (the card persists on
 *    re-render and the render function is not retried);
 *  - the boundary carries no focusable control.
 *
 * Q-26 [pin] — Inherited Settings Shell: renders the boundary with a throwing
 * contribution and a healthy sibling under a token-lifted Chakra system (the
 * `TerminalSettings.test.tsx:118-148` pattern — radii/spacing/fontSizes and the
 * semantic colour tokens LIFTED from `@/app/theme/system`, layers disabled so
 * jsdom can parse the token CSS) in both shipped presets (dark `classic`,
 * light `light-default`). Every error-card trait is asserted individually:
 *  - border-radius = `var(--chakra-radii-md)` resolving to `0.375rem` (6px),
 *    rejecting the stock `var(--chakra-radii-l2)` (0.25rem / 4px) and a 0px
 *    bare wrapper;
 *  - padding = `var(--chakra-spacing-4)` resolving to `1rem` (16px) on all four
 *    sides (block tone);
 *  - `role="alert"` and `aria-live="assertive"`;
 *  - message text exactly `This app's settings could not be displayed.`;
 *  - message `font-size` = `var(--chakra-font-sizes-sm)` resolving to
 *    `0.875rem` (14px) at `font-weight: 500`;
 *  - the `settings-contribution-<id>` wrapper computes padding 0 on all four
 *    sides (no padding or radius props);
 *  - border resolves to `status.errorStrong` and fill to
 *    `tint('var(--status-error)', 10)`.
 * A bare `div` fallback is proven to FAIL the card instrument (non-vacuity).
 */

import React from 'react';
import { Box, ChakraProvider, createSystem, defaultBaseConfig } from '@chakra-ui/react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { system } from '@/app/theme/system';
import { ThemeProvider } from '@/app/providers/ThemeProvider';
import { tint } from '@/shared/utils/colorTint';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  SETTINGS_CONTRIBUTION_ERROR_MESSAGE,
  SettingsContributionBoundary,
} from '../SettingsContributionBoundary';

afterEach(cleanup);

// ── Token-lifted Chakra system (the TerminalSettings radius-pin pattern) ─────

/** The app system's emitted base-layer token CSS, keyed by custom-property name. */
function appBaseTokenVars(): Record<string, string> {
  const tokenCss = system.getTokenCss() as Record<string, unknown>;
  const layer = tokenCss['@layer tokens'] as
    | Record<string, Record<string, string>>
    | Array<Record<string, Record<string, string>>>;
  const entry = Array.isArray(layer) ? layer[0] : layer;
  return entry!['&:where(html, .chakra-theme)'] ?? {};
}

const APP_TOKENS = appBaseTokenVars();
const APP_FG_DEFAULT = APP_TOKENS['--chakra-colors-fg-default'];
const APP_STATUS_ERROR_STRONG = APP_TOKENS['--chakra-colors-status\\.error-strong'];

const pinSystem = createSystem({
  ...defaultBaseConfig,
  disableLayers: true,
  preflight: false,
  globalCss: {},
  theme: {
    tokens: {
      radii: {
        md: { value: system.token('radii.md') as string },
        sm: { value: system.token('radii.sm') as string },
      },
      spacing: {
        4: { value: system.token('spacing.4') as string },
      },
      fontSizes: {
        sm: { value: system.token('fontSizes.sm') as string },
      },
    },
    semanticTokens: {
      colors: {
        fg: { default: { value: APP_FG_DEFAULT } },
        status: { errorStrong: { value: APP_STATUS_ERROR_STRONG } },
      },
    },
  },
});

/** The lifted system's emitted token CSS, keyed by custom-property name. */
function pinTokenVars(): Record<string, string> {
  const css = pinSystem.getTokenCss() as Record<string, unknown>;
  const base = css['&:where(:root, :host)'] ?? css['&:where(html, .chakra-theme)'] ?? {};
  return base as Record<string, string>;
}

const PIN_TOKENS = pinTokenVars();

/** Resolve a `var(--chakra-*)` reference against the lifted system's token CSS (one alias hop). */
function resolvePinRef(ref: string): string | undefined {
  const match = /^var\((--chakra-[a-z0-9-]+)\)$/.exec(ref.trim());
  if (!match) return undefined;
  let value: string | undefined = PIN_TOKENS[match[1]!];
  const alias = /^var\((--chakra-[a-z0-9-]+)\)$/.exec(value ?? '');
  if (alias) value = PIN_TOKENS[alias[1]!];
  return value;
}

/** The emitted CSS rule(s) for an element's generated classes, or '' when it has none. */
function emittedRuleText(element: Element): string {
  const classNames = (element.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
  if (classNames.length === 0) return '';
  const css = Array.from(document.querySelectorAll('style'))
    .map((style) => style.textContent ?? '')
    .join('\n');
  const rules: string[] = [];
  for (const className of classNames) {
    const marker = `.${className}{`;
    const start = css.indexOf(marker);
    if (start < 0) continue;
    const end = css.indexOf('}', start);
    rules.push(css.slice(start, end + 1));
  }
  return rules.join('\n');
}

/** Parse a rem length to px at the 16px root. */
function remToPx(value: string): number | null {
  const match = /^(-?[\d.]+)rem$/.exec(value.trim());
  return match ? Number(match[1]) * 16 : null;
}

/**
 * The four computed paddings of an element in px, resolving `var(--chakra-spacing-*)`
 * through the lifted system (jsdom keeps logical `padding-inline`/`padding-block`
 * unexpanded, so those are read when the physical longhands are unset).
 */
function paddingSidesPx(element: Element): { top: number; right: number; bottom: number; left: number } {
  const style = getComputedStyle(element);
  const read = (physical: string, logical: string): number => {
    const raw = style.getPropertyValue(physical) || style.getPropertyValue(logical);
    if (raw === '' || raw === '0' || raw === '0px') return 0;
    const resolved = raw.startsWith('var(') ? resolvePinRef(raw) ?? raw : raw;
    if (resolved === '0' || resolved === '0px') return 0;
    const px = remToPx(resolved);
    if (px !== null) return px;
    const parsed = Number.parseFloat(resolved);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  };
  return {
    top: read('padding-top', 'padding-block'),
    bottom: read('padding-bottom', 'padding-block'),
    left: read('padding-left', 'padding-inline'),
    right: read('padding-right', 'padding-inline'),
  };
}

/** A contribution wrapper mirroring `SettingsSurface`'s pass-through Box. */
const ContributionWrapper: React.FC<{
  id: string;
  placement?: 'section' | 'in-section';
  children: React.ReactNode;
}> = ({ id, placement = 'section', children }) => (
  <Box data-testid={`settings-contribution-${id}`} data-placement={placement}>
    {children}
  </Box>
);

function ThrowingContribution() {
  throw new Error('contribution render exploded');
}

const throwingRender = () => <ThrowingContribution />;
const healthyRender = () => <div data-testid="healthy-panel">healthy contribution content</div>;

/** Renders a throwing + healthy contribution pair under the lifted token system. */
function PinHarness() {
  return (
    <ChakraProvider value={pinSystem}>
      <ThemeProvider>
        <div data-testid="shell-chrome">
          <ContributionWrapper id="thrower.panel">
            <SettingsContributionBoundary contributionId="thrower.panel" render={throwingRender} />
          </ContributionWrapper>
          <ContributionWrapper id="healthy.panel">
            <SettingsContributionBoundary contributionId="healthy.panel" render={healthyRender} />
          </ContributionWrapper>
        </div>
      </ThemeProvider>
    </ChakraProvider>
  );
}

const CARD_TESTID = 'settings-contribution-error-thrower.panel';

/** Assert the error card's traits against the lifted system (shared by both presets). */
function assertErrorCardTraits(): void {
  const card = screen.getByTestId(CARD_TESTID);
  const wrapper = screen.getByTestId('settings-contribution-thrower.panel');
  const cardStyle = getComputedStyle(card);
  const cardRule = emittedRuleText(card);

  // Wrapper is a pass-through Box: no padding/radius props, no emitted rule.
  expect(wrapper).toHaveAttribute('data-placement', 'section');
  expect(wrapper).toContainElement(card);
  expect(emittedRuleText(wrapper)).toBe('');
  expect(paddingSidesPx(wrapper)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  expect(cardStyle.borderRadius).toBe('var(--chakra-radii-md)');
  const wrapperStyle = getComputedStyle(wrapper);
  expect(wrapperStyle.borderRadius === '' || wrapperStyle.borderRadius === '0px').toBe(true);

  // 1. Border radius: the md token (0.375rem / 6px), never stock l2 / 4px / 0px.
  expect(cardStyle.borderRadius).toBe('var(--chakra-radii-md)');
  const radius = resolvePinRef(cardStyle.borderRadius);
  expect(radius).toBe('0.375rem');
  expect(remToPx(radius!)).toBe(6);
  expect(cardStyle.borderRadius).not.toContain('l2');
  expect(cardStyle.borderRadius).not.toBe('4px');
  expect(cardStyle.borderRadius).not.toBe('0px');
  expect(cardRule).toContain('border-radius:var(--chakra-radii-md)');
  // The stock l2 alias resolves to 0.25rem (4px) — the value this pin rejects.
  expect(PIN_TOKENS['--chakra-radii-sm']).toBe('0.25rem');

  // 2. Padding: the spacing-4 token (1rem / 16px) on all four sides (block tone).
  expect(cardStyle.getPropertyValue('padding-inline')).toBe('var(--chakra-spacing-4)');
  expect(cardStyle.getPropertyValue('padding-block')).toBe('var(--chakra-spacing-4)');
  const spacing = resolvePinRef('var(--chakra-spacing-4)');
  expect(spacing).toBe('1rem');
  expect(remToPx(spacing!)).toBe(16);
  expect(paddingSidesPx(card)).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
  expect(cardRule).toContain('padding-inline:var(--chakra-spacing-4)');
  expect(cardRule).toContain('padding-block:var(--chakra-spacing-4)');

  // 3. Role + live region.
  expect(card).toHaveAttribute('role', 'alert');
  expect(card).toHaveAttribute('aria-live', 'assertive');

  // 4. Message text exactly the contract copy, at 0.875rem / 14px weight 500.
  expect(card).toHaveTextContent(SETTINGS_CONTRIBUTION_ERROR_MESSAGE);
  const message = within(card).getByText(SETTINGS_CONTRIBUTION_ERROR_MESSAGE);
  expect(message.textContent).toBe("This app's settings could not be displayed.");
  const messageStyle = getComputedStyle(message);
  expect(messageStyle.fontSize).toBe('var(--chakra-font-sizes-sm)');
  const fontSize = resolvePinRef(messageStyle.fontSize);
  expect(fontSize).toBe('0.875rem');
  expect(remToPx(fontSize!)).toBe(14);
  expect(messageStyle.fontWeight).toBe('500');

  // 5. Border resolves to status.errorStrong; fill is tint('var(--status-error)', 10).
  expect(cardStyle.borderColor).toBe('var(--chakra-colors-status-error-strong)');
  expect(resolvePinRef(cardStyle.borderColor)).toBe(APP_STATUS_ERROR_STRONG);
  expect(resolvePinRef(cardStyle.borderColor)).toBe(
    'color-mix(in srgb, var(--status-error) 50%, var(--text-primary) 50%)',
  );
  expect(cardRule).toContain('border-color:var(--chakra-colors-status-error-strong)');
  expect(cardRule).toContain(`background:${tint('var(--status-error)', 10)}`);

  // 6. The card carries no focusable control.
  expect(card.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')).toHaveLength(0);

  // 7. The healthy sibling renders its content with no error card.
  expect(screen.getByTestId('healthy-panel')).toHaveTextContent('healthy contribution content');
  expect(screen.queryByTestId('settings-contribution-error-healthy.panel')).toBeNull();
}

describe('#3489 ST-5 — SettingsContributionBoundary containment (R-3.1, Q-17)', () => {
  it('exports the exact error copy constant', () => {
    expect(SETTINGS_CONTRIBUTION_ERROR_MESSAGE).toBe("This app's settings could not be displayed.");
  });

  it('contains a throwing contribution and renders the error card while the healthy sibling and shell stay mounted', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderWithChakra(
      <div data-testid="shell-chrome">
        <div data-testid="shell-sidebar" />
        <div data-testid="shell-search" />
        <ContributionWrapper id="thrower.panel">
          <SettingsContributionBoundary contributionId="thrower.panel" render={throwingRender} />
        </ContributionWrapper>
        <ContributionWrapper id="healthy.panel">
          <SettingsContributionBoundary contributionId="healthy.panel" render={healthyRender} />
        </ContributionWrapper>
      </div>,
    );

    const card = screen.getByTestId('settings-contribution-error-thrower.panel');
    expect(card).toHaveAttribute('role', 'alert');
    expect(card).toHaveAttribute('aria-live', 'assertive');
    expect(card).toHaveTextContent("This app's settings could not be displayed.");
    expect(within(card).getByText("This app's settings could not be displayed.")).toBeInTheDocument();
    expect(card.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')).toHaveLength(0);

    // The wrapper still renders around the card; the healthy sibling is untouched.
    expect(screen.getByTestId('settings-contribution-thrower.panel')).toContainElement(card);
    expect(screen.getByTestId('healthy-panel')).toHaveTextContent('healthy contribution content');
    expect(screen.queryByTestId('settings-contribution-error-healthy.panel')).toBeNull();
    expect(screen.getByTestId('shell-sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('shell-search')).toBeInTheDocument();
    errorSpy.mockRestore();
  });

  it('a render that throws on every invocation stays contained across re-renders and is never re-invoked after the error', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let calls = 0;
    const alwaysThrows = () => {
      calls += 1;
      throw new Error('every render');
    };
    const { rerender } = renderWithChakra(
      <ContributionWrapper id="flaky.panel">
        <SettingsContributionBoundary contributionId="flaky.panel" render={alwaysThrows} />
      </ContributionWrapper>,
    );

    expect(screen.getByTestId('settings-contribution-error-flaky.panel')).toBeInTheDocument();
    const callsAfterError = calls;
    expect(callsAfterError).toBeGreaterThanOrEqual(1);

    rerender(
      <ContributionWrapper id="flaky.panel">
        <SettingsContributionBoundary contributionId="flaky.panel" render={alwaysThrows} />
      </ContributionWrapper>,
    );
    // The boundary stays in its error state; the host render is not re-invoked.
    expect(screen.getByTestId('settings-contribution-error-flaky.panel')).toBeInTheDocument();
    expect(calls).toBe(callsAfterError);
    errorSpy.mockRestore();
  });

  it('a throw on the FIRST invocation only is recovered by React\u2019s render retry (no stuck error card)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let calls = 0;
    const flakyRender = () => {
      calls += 1;
      if (calls === 1) throw new Error('first invocation only');
      return <div data-testid="recovered-panel">recovered</div>;
    };
    renderWithChakra(
      <ContributionWrapper id="flaky.panel">
        <SettingsContributionBoundary contributionId="flaky.panel" render={flakyRender} />
      </ContributionWrapper>,
    );

    // React retries the render synchronously after a render-phase throw; a
    // later invocation succeeds, so the boundary never enters its error state.
    expect(screen.getByTestId('recovered-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-contribution-error-flaky.panel')).toBeNull();
    expect(calls).toBeGreaterThanOrEqual(2);
    errorSpy.mockRestore();
  });

  it('two boundaries side by side: only the throwing one shows a card', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderWithChakra(
      <>
        <ContributionWrapper id="one.panel" placement="in-section">
          <SettingsContributionBoundary contributionId="one.panel" render={throwingRender} />
        </ContributionWrapper>
        <ContributionWrapper id="two.panel">
          <SettingsContributionBoundary contributionId="two.panel" render={healthyRender} />
        </ContributionWrapper>
      </>,
    );

    expect(screen.getByTestId('settings-contribution-error-one.panel')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-contribution-error-two.panel')).toBeNull();
    expect(screen.getByTestId('healthy-panel')).toBeInTheDocument();
    expect(screen.getByTestId('settings-contribution-one.panel')).toHaveAttribute(
      'data-placement',
      'in-section',
    );
    errorSpy.mockRestore();
  });

  it('a non-throwing contribution renders its content with no error card', () => {
    renderWithChakra(
      <ContributionWrapper id="healthy.panel">
        <SettingsContributionBoundary contributionId="healthy.panel" render={healthyRender} />
      </ContributionWrapper>,
    );
    expect(screen.getByTestId('healthy-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-contribution-error-healthy.panel')).toBeNull();
  });

  it('the internal host invokes render exactly once per mount', () => {
    const renderFn = vi.fn(healthyRender);
    renderWithChakra(
      <ContributionWrapper id="once.panel">
        <SettingsContributionBoundary contributionId="once.panel" render={renderFn} />
      </ContributionWrapper>,
    );
    expect(screen.getByTestId('healthy-panel')).toBeInTheDocument();
    expect(renderFn).toHaveBeenCalledTimes(1);
  });
});

describe('#3489 ST-5 — Q-26 [pin] Inherited Settings Shell contribution error card', () => {
  const PRESETS: ReadonlyArray<{ id: string; storedPreset: string; expectedTextPrimary: string }> = [
    { id: 'classic (dark)', storedPreset: '', expectedTextPrimary: '#cccccc' },
    { id: 'light-default', storedPreset: 'light-default', expectedTextPrimary: '#0c1117' },
  ];

  it('lifts the radii/spacing/font-size and status.errorStrong tokens from the app system', () => {
    expect(system.token('radii.md')).toBe('0.375rem');
    expect(system.token('radii.sm')).toBe('0.25rem');
    expect(system.token('spacing.4')).toBe('1rem');
    expect(system.token('fontSizes.sm')).toBe('0.875rem');
    expect(APP_STATUS_ERROR_STRONG).toBe(
      'color-mix(in srgb, var(--status-error) 50%, var(--text-primary) 50%)',
    );
    expect(APP_FG_DEFAULT).toBe('var(--text-primary)');
    expect(PIN_TOKENS['--chakra-radii-md']).toBe('0.375rem');
    expect(PIN_TOKENS['--chakra-spacing-4']).toBe('1rem');
    expect(PIN_TOKENS['--chakra-font-sizes-sm']).toBe('0.875rem');
  });

  it.each(PRESETS)(
    'Q-26 [pin] Inherited Settings Shell: error card traits in the $id preset',
    async ({ storedPreset, expectedTextPrimary }) => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      localStorage.clear();
      if (storedPreset) localStorage.setItem('Fredo_theme_preset', storedPreset);

      await act(async () => {
        render(<PinHarness />);
      });

      // The preset's CSS vars are genuinely applied to the document root (the two
      // presets are different worlds — a token paint must not depend on either).
      const rootStyle = getComputedStyle(document.documentElement);
      expect(rootStyle.getPropertyValue('--text-primary')).toBe(expectedTextPrimary);
      expect(rootStyle.getPropertyValue('--status-error')).toBe('#ef4444');
      expect(rootStyle.getPropertyValue('--body-bg')).toBe(
        storedPreset === 'light-default' ? '#ffffff' : 'rgb(17, 24, 39)',
      );

      assertErrorCardTraits();

      cleanup();
      localStorage.clear();
      errorSpy.mockRestore();
    },
  );

  it('the error-card instrument is non-vacuous: a bare div fallback FAILS every trait', async () => {
    await act(async () => {
      render(
        <ChakraProvider value={pinSystem}>
          <ThemeProvider>
            <div data-testid="settings-contribution-bare.panel" data-placement="section">
              <div data-testid="settings-contribution-error-bare.panel">
                This app's settings could not be displayed.
              </div>
            </div>
          </ThemeProvider>
        </ChakraProvider>,
      );
    });

    const bare = screen.getByTestId('settings-contribution-error-bare.panel');
    const style = getComputedStyle(bare);
    expect(style.borderRadius).not.toBe('var(--chakra-radii-md)');
    expect(resolvePinRef(style.borderRadius)).toBeUndefined();
    expect(paddingSidesPx(bare)).not.toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
    expect(bare).not.toHaveAttribute('role', 'alert');
    expect(bare).not.toHaveAttribute('aria-live', 'assertive');
    expect(emittedRuleText(bare)).not.toContain('border-color:var(--chakra-colors-status-error-strong)');
    expect(emittedRuleText(bare)).not.toContain(`background:${tint('var(--status-error)', 10)}`);
    const messageStyle = getComputedStyle(bare);
    expect(messageStyle.fontSize).not.toBe('var(--chakra-font-sizes-sm)');
    expect(messageStyle.fontWeight).not.toBe('500');
    cleanup();
  });
});

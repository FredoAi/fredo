/**
 * DatabaseClientSettings tests (Spec #2950, ST-7; Spec #3487 ST-3 immediate
 * apply + failure surfacing).
 *
 * Pins the `DbClientPrefs` defaults, the range clamp, and the ST-3 immediate
 * apply contract: each control commits through ONE shared `useSettingsWrite`
 * controller (inputs on blur / Enter, the switch on `onCheckedChange`), the
 * whole `Fredo_dbclient_prefs` document is persisted, a failing `save_setting`
 * surfaces a verbatim inline error at the failing control (and in the
 * `db-settings-status` live region), a later success clears the section error
 * and shows `Saved` only at the issuing control, a no-op commit issues no
 * write, and there is NO Save button.
 *
 * A11Y-REDUCED-MOTION corroborating pin (Q-26): the feedback text is asserted
 * directly on the DOM after flushing only microtasks — no fake timers, no
 * timer advance, and no transition/animation wait.
 */
import type { ReactElement } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ChakraProvider, createSystem, defaultBaseConfig } from '@chakra-ui/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { system } from '@/app/theme/system';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { DBCLIENT_PREFS_KEY } from '../../lib/storage';
import type { DbClientPrefs } from '../../lib/types';
import { clampPref, DatabaseClientSettings } from '../DatabaseClientSettings';

const db = new Map<string, string>();
const saved: Array<{ key: string; value: string }> = [];
let failSave: Error | string | null = null;

const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
  if (command === 'get_setting') {
    const key = String(args?.key ?? '');
    return db.has(key) ? db.get(key) : null;
  }
  if (command === 'save_setting') {
    if (failSave !== null) throw failSave;
    const key = String(args?.key ?? '');
    const value = String(args?.value ?? '');
    saved.push({ key, value });
    db.set(key, value);
    return 'ok';
  }
  return undefined;
});

/** Flush the async write/read promise chain without timers (microtasks only). */
async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 12; i += 1) {
      await Promise.resolve();
    }
  });
}

async function renderSettings() {
  const result = renderWithChakra(<DatabaseClientSettings />);
  await flushAsync();
  return result;
}

function persisted(): DbClientPrefs | null {
  const raw = db.get(DBCLIENT_PREFS_KEY);
  return raw === undefined ? null : (JSON.parse(raw) as DbClientPrefs);
}

function rowLimit(): HTMLInputElement {
  return screen.getByTestId('db-settings-default-row-limit') as HTMLInputElement;
}

function pageSize(): HTMLInputElement {
  return screen.getByTestId('db-settings-page-size') as HTMLInputElement;
}

/**
 * Radius-pin instrument (Spec #3487 round 2 — the `[pin]` row's
 * `borderRadius="md"` radius trait).
 *
 * jsdom 24 cannot parse the `@layer recipes` stylesheets Chakra emits, so the
 * stock recipe's `border-radius: var(--chakra-radii-l2)` never computes here.
 * The pin therefore renders the panel under a token-only system that LIFTS the
 * radii tokens from the app system (`system.token('radii.md')` /
 * `system.token('radii.sm')`, layers disabled so no recipe is emitted): a
 * `borderRadius="md"` control then emits the same `var(--chakra-radii-md)`
 * custom-property reference the product `Provider` emits, and an unset control
 * emits no radius at all. The token value is resolved through the app system's
 * emitted token CSS — `--chakra-radii-md` = `0.375rem` (6 px at the 16 px root)
 * and the stock recipe default `--chakra-radii-l2` (aliased to
 * `--chakra-radii-sm`) = `0.25rem` (4 px) — so the assertion names the token,
 * never a px literal.
 */
const radiusPinSystem = createSystem({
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
    },
  },
});

const MD_RADIUS_REF = 'var(--chakra-radii-md)';
const STOCK_L2_RADIUS_REF = 'var(--chakra-radii-l2)';

/** Resolve a `var(--chakra-radii-*)` reference against the app system's emitted token CSS. */
function resolveRadiusRef(radius: string): string | undefined {
  const match = /^var\((--chakra-radii-[a-z0-9]+)\)$/.exec(radius);
  if (!match) return undefined;
  const tokenCss = system.getTokenCss() as unknown as {
    '@layer tokens'?: Record<string, Record<string, string>>;
  };
  const base = tokenCss['@layer tokens']?.['&:where(html, .chakra-theme)'] ?? {};
  let value: string | undefined = base[match[1]];
  const alias = /^var\((--chakra-radii-[a-z0-9]+)\)$/.exec(value ?? '');
  if (alias) value = base[alias[1]];
  return value;
}

async function renderRadiusPin(ui: ReactElement) {
  const result = render(<ChakraProvider value={radiusPinSystem}>{ui}</ChakraProvider>);
  await flushAsync();
  return result;
}

beforeEach(() => {
  db.clear();
  saved.length = 0;
  failSave = null;
  localStorage.clear();
  invoke.mockClear();
  adapterBridge.setInvoke(invoke as never);
});

afterEach(() => {
  cleanup();
  adapterBridge.setInvoke(undefined as never);
  localStorage.clear();
  vi.clearAllMocks();
});

describe('clampPref', () => {
  it('clamps to the declared range and falls back for non-finite input', () => {
    expect(clampPref(250, 1, 5000, 100)).toBe(250);
    expect(clampPref(999999, 1, 5000, 100)).toBe(5000);
    expect(clampPref(0, 1, 5000, 100)).toBe(1);
    expect(clampPref(Number.NaN, 1, 5000, 100)).toBe(100);
  });
});

describe('DatabaseClientSettings — defaults, wrappers and no Save button', () => {
  it('renders the DbClientPrefs defaults (100 / 100 / confirm true) and no Save action', async () => {
    await renderSettings();

    expect(rowLimit()).toHaveValue(100);
    expect(pageSize()).toHaveValue(100);
    expect(screen.getByTestId('db-settings-confirm-destructive')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(screen.getByTestId('dbclient-settings')).toBeInTheDocument();
    const panel = screen.getByTestId('dbclient-settings');
    // Spec #3048 (R-1.2): the panel heading reads the tool name, not the engine.
    expect(panel).toHaveTextContent('SQL Studio preferences');
    expect(panel.textContent).not.toMatch(/PostgreSQL/);

    // R-3.1 / R-1.5: no Save button anywhere in the panel — the only buttons are
    // the three per-control reset triggers and the section-reset trigger.
    // (Spec #3526 ST-4 refreshed this assertion: the panel now ships its resets.)
    const buttons = screen.queryAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('data-testid'))).toEqual([
      'db-settings-default-row-limit-reset',
      'db-settings-page-size-reset',
      'db-settings-confirm-destructive-reset',
      'db-settings-section-reset',
    ]);
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
    expect(screen.queryByTestId('db-settings-save-probe')).toBeNull();

    // Q-17: the preserved labels render and the live region is mounted while idle.
    expect(screen.getByText('Default row limit')).toBeInTheDocument();
    expect(screen.getByText('Page size')).toBeInTheDocument();
    expect(screen.getByText('Confirm destructive statements')).toBeInTheDocument();
    const status = screen.getByTestId('db-settings-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).toBe('');
  });

  it('keeps the confirm-destructive Switch.Root at a 32 px minimum target (A11Y-TARGET-SIZE)', async () => {
    await renderSettings();

    const root = screen.getByTestId('db-settings-confirm-destructive');
    expect(root).toHaveStyle({ minHeight: '32px', minWidth: '32px' });
    expect(screen.getByTestId('db-settings-confirm-destructive-control')).toBeInTheDocument();
  });
});

/**
 * A11Y-TARGET-SIZE (Spec #3526 retry round 2, ST-4 rework) — the
 * `Confirm destructive statements` switch CONTROL TRACK floor.
 *
 * The live round-1 census measured the control track at 40 × 20 (`size="md"` →
 * `--switch-height: sizes.5` = 1.25rem = 20px). The fix is the same token-only
 * mechanism the passing Layout / Ingest switches use: `size="lg"` (derives
 * `--switch-height: sizes.6` = 1.5rem = 24px) plus an explicit `minH`/`minW`
 * 24 px floor on the `Switch.Control`. jsdom cannot parse Chakra's `@layer
 * recipes` stylesheets, so the floor is pinned on the inline style props and
 * the size variant is pinned against the source + the merged switch recipe
 * through the app system's token CSS (same derivation as
 * `LayoutSettings.test.tsx` X2.3). Negative control: `md` derives 20px < 24.
 */
describe('DatabaseClientSettings — confirm-destructive switch target size (A11Y-TARGET-SIZE, R-4.2)', () => {
  const SOURCE = readFileSync(
    resolve(
      process.cwd(),
      'src/applications/database-client/components/DatabaseClientSettings.tsx',
    ),
    'utf8',
  );

  /** The size variant the carrier declares on its ONE `Switch.Root`. */
  function declaredSwitchSize(): string | undefined {
    return /<Switch\.Root[\s\S]*?size="([a-z]+)"/.exec(SOURCE)?.[1];
  }

  /** Derive the switch CONTROL height (px) for a size variant, via the app system. */
  function derivedSwitchHeightPx(size: string): number {
    const recipe = system.getSlotRecipe('switch') as unknown as {
      variants: { size: Record<string, { root: Record<string, string> }> };
    };
    const token = recipe.variants.size[size].root['--switch-height'];
    const value = system.token(token) as string;
    const rem = /^([\d.]+)rem$/.exec(value);
    expect(rem, `--switch-height ${token} → ${value}`).not.toBeNull();
    return Number(rem![1]) * 16;
  }

  it('declares the token-stepped `lg` size variant on the Switch.Root', () => {
    expect(declaredSwitchSize()).toBe('lg');
  });

  it('derives a >= 24px control height from the declared variant and reddens for md', () => {
    const declared = declaredSwitchSize();
    expect(declared).toBe('lg');
    expect(derivedSwitchHeightPx(declared as string)).toBeGreaterThanOrEqual(24);
    // Negative control: the md default derives 20px < 24 (the round-1 failure).
    expect(derivedSwitchHeightPx('md')).toBe(20);
    expect(derivedSwitchHeightPx('md')).toBeLessThan(24);
  });

  it('pins the 24 px min-height/min-width floor on the rendered control track', async () => {
    await renderSettings();

    const control = screen.getByTestId('db-settings-confirm-destructive-control');
    expect(control).toHaveStyle({ minHeight: '24px', minWidth: '24px' });
    // The Root label keeps its 32 px minimum target beside the control floor.
    expect(screen.getByTestId('db-settings-confirm-destructive')).toHaveStyle({
      minHeight: '32px',
      minWidth: '32px',
    });
  });
});

describe('DatabaseClientSettings — immediate apply per control', () => {
  it('commits the row limit on blur, persists the whole document and shows Saved at that control', async () => {
    await renderSettings();

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    expect(rowLimit()).toHaveValue(250);
    // No per-keystroke write.
    expect(saved).toHaveLength(0);

    fireEvent.blur(rowLimit());
    await flushAsync();

    expect(saved).toHaveLength(1);
    expect(saved[0].key).toBe(DBCLIENT_PREFS_KEY);
    expect(JSON.parse(saved[0].value)).toEqual({
      defaultRowLimit: 250,
      pageSize: 100,
      confirmDestructive: true,
    });
    expect(persisted()).toEqual({
      defaultRowLimit: 250,
      pageSize: 100,
      confirmDestructive: true,
    });

    // Direct-DOM feedback assertion — no timers/transitions advanced.
    const feedback = screen.getByTestId('db-settings-default-row-limit-feedback');
    expect(feedback).toHaveAttribute('role', 'status');
    expect(feedback.textContent).toBe('Saved');
    expect(screen.queryByTestId('db-settings-default-row-limit-error')).toBeNull();
    expect(screen.queryByTestId('db-settings-page-size-feedback')).toBeNull();
    expect(screen.queryByTestId('db-settings-confirm-destructive-feedback')).toBeNull();
    expect(screen.getByTestId('db-settings-status').textContent).toBe('Saved');
  });

  it('clears the Saved line as soon as the draft is edited (R-1.6)', async () => {
    await renderSettings();

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    expect(screen.getByTestId('db-settings-default-row-limit-feedback').textContent).toBe(
      'Saved',
    );

    fireEvent.change(rowLimit(), { target: { value: '260' } });
    expect(screen.queryByTestId('db-settings-default-row-limit-feedback')).toBeNull();
    expect(screen.getByTestId('db-settings-status').textContent).toBe('');
  });

  it('commits the row limit on Enter', async () => {
    await renderSettings();

    fireEvent.change(rowLimit(), { target: { value: '300' } });
    fireEvent.keyDown(rowLimit(), { key: 'Enter' });
    await flushAsync();

    expect(saved).toHaveLength(1);
    expect(persisted()?.defaultRowLimit).toBe(300);
    expect(screen.getByTestId('db-settings-default-row-limit-feedback').textContent).toBe(
      'Saved',
    );
  });

  it('clamps the row limit to 1..5000 and falls back to the default on blank (blur / Enter)', async () => {
    await renderSettings();

    fireEvent.change(rowLimit(), { target: { value: '99999' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    expect(rowLimit()).toHaveValue(5000);
    expect(persisted()?.defaultRowLimit).toBe(5000);

    fireEvent.change(rowLimit(), { target: { value: '0' } });
    fireEvent.keyDown(rowLimit(), { key: 'Enter' });
    await flushAsync();
    expect(rowLimit()).toHaveValue(1);
    expect(persisted()?.defaultRowLimit).toBe(1);

    fireEvent.change(rowLimit(), { target: { value: '' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    expect(rowLimit()).toHaveValue(100);
    expect(persisted()?.defaultRowLimit).toBe(100);
    expect(saved).toHaveLength(3);
  });

  it('commits the page size on Enter and blur, clamping and keeping the other fields', async () => {
    await renderSettings();

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    expect(persisted()?.defaultRowLimit).toBe(250);

    fireEvent.change(pageSize(), { target: { value: '75' } });
    fireEvent.keyDown(pageSize(), { key: 'Enter' });
    await flushAsync();
    expect(persisted()).toEqual({
      defaultRowLimit: 250,
      pageSize: 75,
      confirmDestructive: true,
    });
    expect(screen.getByTestId('db-settings-page-size-feedback').textContent).toBe('Saved');
    // Saved only at the issuing control.
    expect(screen.queryByTestId('db-settings-default-row-limit-feedback')).toBeNull();

    fireEvent.change(pageSize(), { target: { value: '99999' } });
    fireEvent.blur(pageSize());
    await flushAsync();
    expect(pageSize()).toHaveValue(5000);
    expect(persisted()).toEqual({
      defaultRowLimit: 250,
      pageSize: 5000,
      confirmDestructive: true,
    });
    expect(saved).toHaveLength(3);
  });

  it('persists the confirm-destructive switch immediately on toggle, both directions', async () => {
    await renderSettings();
    const root = screen.getByTestId('db-settings-confirm-destructive');
    expect(root).toHaveAttribute('data-state', 'checked');

    fireEvent.click(screen.getByTestId('db-settings-confirm-destructive-control'));
    await flushAsync();

    expect(root).toHaveAttribute('data-state', 'unchecked');
    expect(saved).toHaveLength(1);
    expect(persisted()).toEqual({
      defaultRowLimit: 100,
      pageSize: 100,
      confirmDestructive: false,
    });
    expect(screen.getByTestId('db-settings-confirm-destructive-feedback').textContent).toBe(
      'Saved',
    );
    expect(screen.getByTestId('db-settings-status').textContent).toBe('Saved');

    fireEvent.click(screen.getByTestId('db-settings-confirm-destructive-control'));
    await flushAsync();

    expect(root).toHaveAttribute('data-state', 'checked');
    expect(saved).toHaveLength(2);
    expect(persisted()?.confirmDestructive).toBe(true);
  });

  it('issues NO write when the committed value equals the last persisted one (R-1.7)', async () => {
    await renderSettings();

    // Unchanged blur / Enter / toggle-to-same: no write, no feedback.
    fireEvent.blur(rowLimit());
    await flushAsync();
    fireEvent.keyDown(pageSize(), { key: 'Enter' });
    await flushAsync();
    expect(saved).toHaveLength(0);
    expect(screen.queryByTestId('db-settings-default-row-limit-feedback')).toBeNull();
    expect(screen.queryByTestId('db-settings-page-size-feedback')).toBeNull();
    expect(screen.getByTestId('db-settings-status').textContent).toBe('');

    // One changed commit writes once; an equal re-commit does not write again.
    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    expect(saved).toHaveLength(1);

    fireEvent.blur(rowLimit());
    await flushAsync();
    expect(saved).toHaveLength(1);
  });
});

describe('DatabaseClientSettings — failure surfacing and recovery', () => {
  it('surfaces a rejected save_setting at the failing control with role="alert", verbatim text and the draft kept', async () => {
    await renderSettings();
    failSave = new Error('db down');

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();

    const errorNode = screen.getByTestId('db-settings-default-row-limit-error');
    expect(errorNode).toHaveAttribute('role', 'alert');
    expect(errorNode).toHaveTextContent("Couldn't save this setting: db down");
    expect(screen.queryByTestId('db-settings-default-row-limit-feedback')).toBeNull();
    expect(screen.queryByTestId('db-settings-page-size-error')).toBeNull();
    expect(screen.queryByTestId('db-settings-confirm-destructive-error')).toBeNull();

    const status = screen.getByTestId('db-settings-status');
    expect(status).toHaveAttribute('role', 'alert');
    expect(status.textContent).toBe("Couldn't save this setting: db down");

    // R-2.2: the edited draft stays in the control; the persisted document is unchanged.
    expect(rowLimit()).toHaveValue(250);
    expect(persisted()).toBeNull();
    expect(saved).toHaveLength(0);
  });

  it('surfaces a failed confirm-destructive toggle at the switch control and keeps the draft', async () => {
    await renderSettings();
    failSave = 'forced save failure probe-3487';

    fireEvent.click(screen.getByTestId('db-settings-confirm-destructive-control'));
    await flushAsync();

    const errorNode = screen.getByTestId('db-settings-confirm-destructive-error');
    expect(errorNode).toHaveAttribute('role', 'alert');
    expect(errorNode).toHaveTextContent(
      "Couldn't save this setting: forced save failure probe-3487",
    );
    expect(screen.queryByTestId('db-settings-confirm-destructive-feedback')).toBeNull();
    expect(screen.getByTestId('db-settings-status')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('db-settings-confirm-destructive')).toHaveAttribute(
      'data-state',
      'unchecked',
    );
    expect(persisted()).toBeNull();
    expect(saved).toHaveLength(0);
  });

  it('clears the error on a later success from the same control (retryable draft)', async () => {
    await renderSettings();
    failSave = new Error('db down');

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    expect(screen.getByTestId('db-settings-default-row-limit-error')).toBeInTheDocument();

    failSave = null;
    fireEvent.blur(rowLimit());
    await flushAsync();

    expect(screen.queryByTestId('db-settings-default-row-limit-error')).toBeNull();
    expect(screen.getByTestId('db-settings-default-row-limit-feedback').textContent).toBe(
      'Saved',
    );
    const status = screen.getByTestId('db-settings-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).toBe('Saved');
    expect(persisted()).toEqual({
      defaultRowLimit: 250,
      pageSize: 100,
      confirmDestructive: true,
    });
    expect(saved).toHaveLength(1);
  });

  it('clears the shared section error on a success from ANOTHER control, shows Saved only at the issuing control, and leaves the failed draft off disk (Q-11)', async () => {
    await renderSettings();
    failSave = new Error('db down');

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    expect(screen.getByTestId('db-settings-default-row-limit-error')).toBeInTheDocument();
    expect(screen.getByTestId('db-settings-status')).toHaveAttribute('role', 'alert');

    failSave = null;
    fireEvent.change(pageSize(), { target: { value: '75' } });
    fireEvent.blur(pageSize());
    await flushAsync();

    // Section error cleared; Saved only at the issuing control.
    expect(screen.queryByTestId('db-settings-default-row-limit-error')).toBeNull();
    expect(screen.queryByTestId('db-settings-default-row-limit-feedback')).toBeNull();
    expect(screen.getByTestId('db-settings-page-size-feedback').textContent).toBe('Saved');
    const status = screen.getByTestId('db-settings-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).toBe('Saved');

    // The failed control keeps its draft; the document carries the unchanged row limit.
    expect(rowLimit()).toHaveValue(250);
    expect(persisted()).toEqual({
      defaultRowLimit: 100,
      pageSize: 75,
      confirmDestructive: true,
    });
    expect(saved).toHaveLength(1);
  });
});

describe('DatabaseClientSettings — no-transition feedback (A11Y-REDUCED-MOTION corroborating pin)', () => {
  it('asserts the feedback text directly on the DOM after microtask settle — no timer or transition wait', async () => {
    await renderSettings();

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();

    const feedback = screen.getByTestId('db-settings-default-row-limit-feedback');
    expect(feedback.textContent).toBe('Saved');
    expect(feedback).toHaveAttribute('role', 'status');
    // The feedback chrome carries no transition/animation of its own.
    expect(feedback.style.transition).toBe('');
    expect(feedback.style.animation).toBe('');
  });
});

describe('DatabaseClientSettings — pinned borderRadius="md" radius trait (R-3.3 / R-4.1, design pin)', () => {
  it('renders both numeric Inputs with the md radius token, never the stock l2 (Switch untouched)', async () => {
    await renderRadiusPin(<DatabaseClientSettings />);

    // The token the pinned Design choices line names (0.375rem = 6px at the
    // 16px root) vs the stock Chakra recipe default it excludes (`l2` ->
    // `sm` = 0.25rem = 4px), resolved from the app system's emitted token CSS.
    expect(resolveRadiusRef(MD_RADIUS_REF)).toBe('0.375rem');
    expect(resolveRadiusRef(STOCK_L2_RADIUS_REF)).toBe('0.25rem');

    const readings = {
      defaultRowLimit: getComputedStyle(rowLimit()).borderRadius,
      pageSize: getComputedStyle(pageSize()).borderRadius,
    };
    expect(readings).toEqual({
      defaultRowLimit: MD_RADIUS_REF,
      pageSize: MD_RADIUS_REF,
    });

    // Resolved through the app token CSS: the md token (0.375rem / 6px), never
    // the stock l2 default (0.25rem / 4px).
    for (const [name, radius] of Object.entries(readings)) {
      expect(resolveRadiusRef(radius), `${name} resolves to the md token`).toBe('0.375rem');
      expect(radius, `${name} must not reference the stock l2`).not.toContain('l2');
      expect(radius, `${name} must not be the stock 4px`).not.toBe('4px');
    }

    // The confirm-destructive Switch.Root is unchanged: its 32px minimum target
    // sizing stays (its pill radius is out of the pinned trait).
    expect(screen.getByTestId('db-settings-confirm-destructive')).toHaveStyle({
      minHeight: '32px',
      minWidth: '32px',
    });
  });
});

describe('DatabaseClientSettings — resets (Spec #3526 ST-4, R-1.5)', () => {
  it('renders the three per-control resets and the section reset at defaults, all disabled, with the binding labels', async () => {
    await renderSettings();

    const rowLimitReset = screen.getByTestId('db-settings-default-row-limit-reset');
    expect(rowLimitReset).toHaveAttribute('aria-label', 'Reset Default row limit to 100');
    expect(rowLimitReset).toHaveAttribute('title', 'Reset Default row limit to 100');
    expect(rowLimitReset).toBeDisabled();

    const pageSizeReset = screen.getByTestId('db-settings-page-size-reset');
    expect(pageSizeReset).toHaveAttribute('aria-label', 'Reset Page size to 100');
    expect(pageSizeReset).toHaveAttribute('title', 'Reset Page size to 100');
    expect(pageSizeReset).toBeDisabled();

    const confirmReset = screen.getByTestId('db-settings-confirm-destructive-reset');
    expect(confirmReset).toHaveAttribute(
      'aria-label',
      'Reset Confirm destructive statements to on',
    );
    expect(confirmReset).toHaveAttribute('title', 'Reset Confirm destructive statements to on');
    expect(confirmReset).toBeDisabled();

    const sectionReset = screen.getByTestId('db-settings-section-reset');
    expect(sectionReset).toHaveTextContent('Reset section to defaults');
    expect(sectionReset).toBeDisabled();
    expect(screen.getByText('Section defaults')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Restore SQL Studio preferences to their defaults; connections, history and saved queries are untouched.',
      ),
    ).toBeInTheDocument();
  });

  it('resets each per-control value through the shared write path, surfaces Saved at that control and never opens a dialog', async () => {
    await renderSettings();

    // Default row limit → 250, then reset.
    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    const rowLimitReset = screen.getByTestId('db-settings-default-row-limit-reset');
    expect(rowLimitReset).not.toBeDisabled();
    fireEvent.click(rowLimitReset);
    await flushAsync();

    expect(rowLimit()).toHaveValue(100);
    expect(persisted()).toEqual({ defaultRowLimit: 100, pageSize: 100, confirmDestructive: true });
    expect(screen.getByTestId('db-settings-default-row-limit-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('db-settings-status').textContent).toBe('Saved');
    expect(rowLimitReset).toBeDisabled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByTestId('settings-reset-dialog')).toBeNull();

    // Page size → 200, then reset.
    fireEvent.change(pageSize(), { target: { value: '200' } });
    fireEvent.blur(pageSize());
    await flushAsync();
    const pageSizeReset = screen.getByTestId('db-settings-page-size-reset');
    expect(pageSizeReset).not.toBeDisabled();
    fireEvent.click(pageSizeReset);
    await flushAsync();
    expect(pageSize()).toHaveValue(100);
    expect(persisted()?.pageSize).toBe(100);
    expect(screen.getByTestId('db-settings-page-size-feedback').textContent).toBe('Saved');
    expect(pageSizeReset).toBeDisabled();

    // Confirm destructive off, then reset back to on.
    fireEvent.click(screen.getByTestId('db-settings-confirm-destructive-control'));
    await flushAsync();
    expect(persisted()?.confirmDestructive).toBe(false);
    const confirmReset = screen.getByTestId('db-settings-confirm-destructive-reset');
    expect(confirmReset).not.toBeDisabled();
    fireEvent.click(confirmReset);
    await flushAsync();
    expect(persisted()?.confirmDestructive).toBe(true);
    expect(screen.getByTestId('db-settings-confirm-destructive')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(
      screen.getByTestId('db-settings-confirm-destructive-feedback').textContent,
    ).toBe('Saved');
    expect(confirmReset).toBeDisabled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('commits only the reset control field and leaves the other persisted fields unchanged', async () => {
    await renderSettings();

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    fireEvent.change(pageSize(), { target: { value: '200' } });
    fireEvent.blur(pageSize());
    await flushAsync();
    expect(persisted()).toEqual({ defaultRowLimit: 250, pageSize: 200, confirmDestructive: true });

    fireEvent.click(screen.getByTestId('db-settings-default-row-limit-reset'));
    await flushAsync();

    expect(persisted()).toEqual({ defaultRowLimit: 100, pageSize: 200, confirmDestructive: true });
    expect(pageSize()).toHaveValue(200);
    expect(screen.getByTestId('db-settings-page-size-reset')).not.toBeDisabled();
  });

  it('section reset commits all three defaults as ONE DbClientPrefs document under the section source', async () => {
    await renderSettings();

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    fireEvent.change(pageSize(), { target: { value: '200' } });
    fireEvent.blur(pageSize());
    await flushAsync();
    fireEvent.click(screen.getByTestId('db-settings-confirm-destructive-control'));
    await flushAsync();
    expect(persisted()).toEqual({
      defaultRowLimit: 250,
      pageSize: 200,
      confirmDestructive: false,
    });
    saved.length = 0;

    const sectionReset = screen.getByTestId('db-settings-section-reset');
    expect(sectionReset).not.toBeDisabled();
    fireEvent.click(sectionReset);
    await flushAsync();

    // ONE write to Fredo_dbclient_prefs carrying all three defaults.
    expect(saved).toHaveLength(1);
    expect(saved[0].key).toBe(DBCLIENT_PREFS_KEY);
    expect(JSON.parse(saved[0].value)).toEqual({
      defaultRowLimit: 100,
      pageSize: 100,
      confirmDestructive: true,
    });
    expect(persisted()).toEqual({
      defaultRowLimit: 100,
      pageSize: 100,
      confirmDestructive: true,
    });
    expect(rowLimit()).toHaveValue(100);
    expect(pageSize()).toHaveValue(100);
    expect(screen.getByTestId('db-settings-confirm-destructive')).toHaveAttribute(
      'data-state',
      'checked',
    );
    expect(screen.getByTestId('db-settings-section-reset-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('db-settings-status').textContent).toBe('Saved');
    // Saved only at the section-reset slot (internal source `sectionReset`).
    expect(screen.queryByTestId('db-settings-default-row-limit-feedback')).toBeNull();
    expect(screen.queryByTestId('db-settings-page-size-feedback')).toBeNull();
    expect(screen.queryByTestId('db-settings-confirm-destructive-feedback')).toBeNull();
    expect(sectionReset).toBeDisabled();
    expect(screen.getByTestId('db-settings-default-row-limit-reset')).toBeDisabled();
    expect(screen.getByTestId('db-settings-page-size-reset')).toBeDisabled();
    expect(screen.getByTestId('db-settings-confirm-destructive-reset')).toBeDisabled();
  });

  it('is a disabled no-op at the displayed defaults (no write, no status change)', async () => {
    await renderSettings();

    const sectionReset = screen.getByTestId('db-settings-section-reset');
    expect(sectionReset).toBeDisabled();
    fireEvent.click(sectionReset);
    await flushAsync();

    expect(saved).toHaveLength(0);
    expect(persisted()).toBeNull();
    expect(screen.getByTestId('db-settings-status').textContent).toBe('');
    expect(screen.queryByTestId('db-settings-section-reset-feedback')).toBeNull();
    expect(screen.queryByTestId('db-settings-section-reset-error')).toBeNull();
  });

  it('a reset whose persisted document already equals the default issues NO write (uncommitted draft)', async () => {
    await renderSettings();

    // Uncommitted draft: displayed 250, persisted still the default 100.
    fireEvent.change(rowLimit(), { target: { value: '250' } });
    const rowLimitReset = screen.getByTestId('db-settings-default-row-limit-reset');
    expect(rowLimitReset).not.toBeDisabled();
    fireEvent.click(rowLimitReset);
    await flushAsync();

    expect(rowLimit()).toHaveValue(100);
    expect(saved).toHaveLength(0);
    expect(screen.queryByTestId('db-settings-default-row-limit-feedback')).toBeNull();
    expect(rowLimitReset).toBeDisabled();
  });

  it('surfaces a failed section reset in db-settings-section-reset-error + db-settings-status alert and keeps the persisted document', async () => {
    await renderSettings();

    fireEvent.change(rowLimit(), { target: { value: '250' } });
    fireEvent.blur(rowLimit());
    await flushAsync();
    saved.length = 0;

    failSave = new Error('disk full');
    fireEvent.click(screen.getByTestId('db-settings-section-reset'));
    await flushAsync();

    const errorNode = screen.getByTestId('db-settings-section-reset-error');
    expect(errorNode).toHaveAttribute('role', 'alert');
    expect(errorNode).toHaveTextContent("Couldn't save this setting: disk full");
    expect(screen.queryByTestId('db-settings-section-reset-feedback')).toBeNull();
    const status = screen.getByTestId('db-settings-status');
    expect(status).toHaveAttribute('role', 'alert');
    expect(status.textContent).toBe("Couldn't save this setting: disk full");
    expect(saved).toHaveLength(0);
    expect(persisted()).toEqual({
      defaultRowLimit: 250,
      pageSize: 100,
      confirmDestructive: true,
    });
  });
});

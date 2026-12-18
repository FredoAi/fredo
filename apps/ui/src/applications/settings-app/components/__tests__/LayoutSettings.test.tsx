/**
 * LayoutSettings DOM suite (Spec #2980 ST-2; Spec #3496 ST-3;
 * EARS L1.1–L1.9, X1.1, X2.1, X2.3, X4.1, X4.2; plan UI/UX §6–§8, §11).
 *
 * Integration through the live section: the description-only header (the shell
 * owns the single `<h2>`, so the retired duplicate `<h3>Layout</h3>` is gone),
 * the two `<h3>` groups, the ONE `Advanced` disclosure holding Zone gap +
 * Activation chord with their per-setting resets, the shared status region, the
 * ONE shared destructive confirmation and the explicit loading / ready / empty
 * / error states derived from `hydrateZoneLayout()`.
 *
 * Retention (X4.1) is pinned element-class-aware: the four catalogue anchors
 * (`layout-enabled-toggle`, `layout-active-select`, `layout-gap-input`,
 * `layout-chord-select`) live on the CONTROL itself (an `input` / `select`,
 * never a wrapper `div`), so the shell's `querySelector(...).focus()` still
 * lands on a focusable control.
 *
 * `settingsService` is delegated to the REAL implementation (spy-wrapped) so the
 * suite drives production's own read path — including the #3496 ST3-2 host
 * read-failure channel and the G-275 read lever (L1.7); the store is reset
 * between tests. `hydrateZoneLayout` is wrapped so the loading arm (L1.6) and the
 * rejection belt (L1.7) can be driven deterministically as well. The Ark `Switch`
 * `onCheckedChange` lands after the synchronous click, so the toggle test awaits
 * the store effect (the Hotkeys/Ingest precedent).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { system } from '@/app/theme/system';
import { scanComposition } from '@/app/theme/composition/scanComposition';
import { evaluateSurface } from '@/app/theme/composition/rules';
import { SETTINGS_READ_FAIL_GLOBAL } from '@/applications/settings';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import {
  buildTemplateZones,
  DEFAULT_ZONE_CHORD,
  DEFAULT_ZONE_GAP,
  type ZoneLayout,
} from '@/shared/window-system/zoneLayout';
import {
  assignWindowToZone,
  deleteZoneLayout,
  getZoneLayoutSnapshot,
  hydrateZoneLayout,
  resetZoneLayoutStoreForTests,
  saveZoneLayout,
  setActiveZoneLayout,
  setZoneChord,
  setZoneGap,
  setZoneLayoutEnabled,
} from '@/shared/window-system/zoneLayoutStore';

const registryState = vi.hoisted(() => ({
  features: [] as Array<{ id: string; name: string }>,
}));

vi.mock('@/applications/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/applications/settings')>();
  // Delegate to the REAL service (spy-wrapped) so the #3496 ST3-2 read-failure
  // channel + the G-275 read lever run against production's own read path.
  return {
    ...actual,
    settingsService: {
      get: vi.fn(actual.settingsService.get),
      set: vi.fn(actual.settingsService.set),
      remove: vi.fn(actual.settingsService.remove),
    },
  };
});

vi.mock('@/applications/applicationRegistry', () => ({
  getApplications: () => registryState.features,
  dedupeByApplicationId: (features: Array<{ id: string }>) => features,
}));

vi.mock('@/applications/home', () => ({
  TelemetrySettings: () => <div data-testid="telemetry-settings" />,
  BackgroundSettings: () => <div data-testid="background-settings" />,
}));
vi.mock('@/applications/ingest/IngestAutostartSettings', () => ({
  IngestAutostartSettings: () => <div data-testid="ingest-autostart-settings" />,
}));
vi.mock('@/shared/components/companion/CompanionSettingsPanel', () => ({
  CompanionSettingsPanel: () => <div data-testid="companion-settings" />,
}));

/**
 * Wrap `hydrateZoneLayout` so a test can drive the pending (L1.6) and rejected
 * (L1.7) arms; every other store export passes through unchanged.
 */
vi.mock('@/shared/window-system/zoneLayoutStore', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/shared/window-system/zoneLayoutStore')>();
  return { ...actual, hydrateZoneLayout: vi.fn(actual.hydrateZoneLayout) };
});

import { LayoutSettings } from '../LayoutSettings';
import { SettingsSurface } from '../SettingsSurface';

/** Clear/set the G-275 read lever (Spec #3496 ST3-2/ST3-4). */
function setReadLever(value: string | null): void {
  const w = window as unknown as Record<string, unknown>;
  if (value === null) delete w[SETTINGS_READ_FAIL_GLOBAL];
  else w[SETTINGS_READ_FAIL_GLOBAL] = value;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetZoneLayoutStoreForTests();
  registryState.features = [];
  localStorage.clear();
  setReadLever(null);
  // No Tauri host: the bridge resolves `undefined` (the jsdom / Vite dev-server
  // no-adapter signal), the real settingsService falls back to the shadow.
  adapterBridge.setInvoke((async () => undefined) as never);
});

afterEach(() => {
  resetZoneLayoutStoreForTests();
  cleanup();
  localStorage.clear();
  setReadLever(null);
  adapterBridge.setInvoke(undefined as never);
});

/** Seed a columns layout into the ST-1 store. */
function seedLayout(id: string, name: string, columns = 2): ZoneLayout {
  return saveZoneLayout({
    id,
    name,
    template: 'columns',
    zones: buildTemplateZones('columns', { columns }),
  });
}

/** Render the section and wait past the hydration skeleton (L1.6). */
async function renderSection() {
  const result = renderWithChakra(<LayoutSettings />);
  await screen.findByTestId('layout-enabled-toggle');
  return result;
}

/** Open the Layout `Advanced` disclosure (Zone gap + Activation chord). */
async function openAdvanced() {
  fireEvent.click(screen.getByTestId('layout-advanced-trigger'));
  await waitFor(() =>
    expect(screen.getByTestId('layout-advanced-trigger')).toHaveAttribute(
      'aria-expanded',
      'true',
    ),
  );
}

// ── 1. Section structure + hierarchy (L1.1) ───────────────────────────────────

describe('layout settings surface', () => {
  it('renders the pane, the description hook, the group heading and the empty state', async () => {
    await renderSection();

    expect(screen.getByTestId('layout-settings')).toBeInTheDocument();
    // L1.1 — the shell owns the `<h2>Layout</h2>`; the section renders its
    // description line and MUST NOT render a second local "Layout" heading.
    expect(screen.getByTestId('layout-section-description')).toHaveTextContent(
      'Arrange windows into zones by dragging them with an activation chord.',
    );
    expect(screen.queryByRole('heading', { level: 3, name: 'Layout' })).toBeNull();
    expect(screen.getByRole('heading', { level: 3, name: 'Layout management' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Layouts' })).toBeInTheDocument();
    expect(screen.getByTestId('layout-enabled-toggle')).toHaveAttribute(
      'aria-label',
      'Enable layout management',
    );
    expect(screen.getByTestId('layout-enabled-toggle')).not.toBeChecked();
    // Empty list → active picker disabled with the caption.
    expect(screen.getByTestId('layout-active-select')).toBeDisabled();
    expect(screen.getByText('Define a layout first')).toBeInTheDocument();
    // L1.5 — the empty state names the next step and offers the New-layout action.
    expect(screen.getByTestId('layout-list-empty')).toHaveTextContent('No layouts yet');
    expect(screen.getByTestId('layout-list-empty')).toHaveTextContent(
      'Create a layout to arrange windows into zones.',
    );
    expect(
      within(screen.getByTestId('layout-list-empty')).getByTestId('layout-new-button'),
    ).toBeInTheDocument();
  });

  it('renders exactly ONE layout-new-button in each list state (defect guard)', async () => {
    await renderSection();
    expect(screen.getAllByTestId('layout-new-button')).toHaveLength(1);
    cleanup();
    resetZoneLayoutStoreForTests();

    seedLayout('l1', 'Work');
    await renderSection();
    expect(screen.getAllByTestId('layout-new-button')).toHaveLength(1);
    expect(screen.queryByTestId('layout-list-empty')).toBeNull();
  });
});

// ── 2. Advanced disclosure: anchors on the control itself (L1.2 / X1.1) ──────

/**
 * X2.3 / D2 — the `Enable layout management` switch target size (Spec #3496 ST3-1).
 *
 * The BINDING receipt for this row is the LIVE `getBoundingClientRect` on the
 * served tree (the row is `live`): jsdom 24 cannot parse Chakra's `@layer recipes`
 * stylesheets, so the rendered switch resolves NO recipe style at all here (the
 * `Switch.Root` class carries only the carrier's own `flexShrink` declaration) and
 * the control measures 0×0. This pin therefore asserts the NAMED, token-driven
 * mechanism — the size variant the carrier declares — and DERIVES the height from
 * the merged Chakra switch recipe through the app system's token CSS:
 * `lg` → `--switch-height: sizes.6` → `1.5rem` = 24px (the `md` default is
 * `sizes.5` = 1.25rem = 20px, which the round-1 live census measured at 40×20).
 * Negative control: the SAME derivation for `md` yields 20px < 24, so this pin
 * REDDENS when the carrier is moved back to `size="md"`.
 */
describe('Layout management switch target size (X2.3 / Spec #3496 ST3-1)', () => {
  const SWITCH_SOURCE = readFileSync(
    resolve(process.cwd(), 'src/applications/settings-app/components/LayoutSettings.tsx'),
    'utf8',
  );

  /** The size variant the carrier declares on its ONE `Switch.Root`. */
  function declaredSwitchSize(): string | undefined {
    return /<Switch\.Root[\s\S]*?size="([a-z]+)"/.exec(SWITCH_SOURCE)?.[1];
  }

  /** Derive the switch CONTROL height (px) for a size variant, via the app system. */
  function derivedSwitchHeightPx(size: string): number {
    const recipe = system.getSlotRecipe('switch') as unknown as {
      variants: { size: Record<string, { root: Record<string, string> }> };
    };
    const token = recipe.variants.size[size].root['--switch-height'];
    const value = system.token(token) as string;
    // 1rem = 16px is the round-1 MEASURED premise (md 2.5rem×1.25rem = 40×20).
    const rem = /^([\d.]+)rem$/.exec(value);
    expect(rem, `--switch-height ${token} → ${value}`).not.toBeNull();
    return Number(rem![1]) * 16;
  }

  it('declares the token-stepped `lg` size variant on the one Switch.Root', () => {
    expect(declaredSwitchSize()).toBe('lg');
  });

  it('derives a >= 24px control height from the declared variant (the X2.3 floor)', () => {
    const declared = declaredSwitchSize();
    expect(declared).toBe('lg');
    expect(derivedSwitchHeightPx(declared as string)).toBeGreaterThanOrEqual(24);
  });

  it('REDDENS for the md default (negative control): md derives 20px < 24', () => {
    expect(derivedSwitchHeightPx('md')).toBe(20);
    expect(derivedSwitchHeightPx('md')).toBeLessThan(24);
    // The derivation discriminates the two variants (non-vacuous).
    expect(derivedSwitchHeightPx('lg')).not.toBe(derivedSwitchHeightPx('md'));
  });

  it('keeps the retained testid + accessible name on the hidden input (X4.1 non-goal)', async () => {
    await renderSection();
    const toggle = screen.getByTestId('layout-enabled-toggle');
    expect(toggle.tagName).toBe('INPUT');
    expect(toggle).toHaveAttribute('aria-label', 'Enable layout management');
    // The interactive control is the label wrapping the Chakra control slot.
    expect(toggle.closest('label')?.getAttribute('data-scope')).toBe('switch');
  });
});

describe('Advanced disclosure (L1.2)', () => {
  it('is collapsed by default and reveals gap/chord INSIDE the disclosure on activation', async () => {
    setZoneLayoutEnabled(true);
    await renderSection();

    // Collapsed by default. The shipped primitive keeps its content MOUNTED
    // (`hidden` + `aria-expanded=false`) rather than unmounting it — that is the
    // primitive's own pinned behaviour (SettingsSectionPrimitives.test.tsx:352-371),
    // so the collapse state is read from the trigger + the `hidden` attribute.
    const trigger = screen.getByTestId('layout-advanced-trigger');
    expect(trigger).toHaveTextContent('Advanced');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('layout-advanced-content')).toHaveAttribute('hidden');
    // The anchors resolve INSIDE the disclosure container, never at level 1.
    expect(
      within(screen.getByTestId('layout-advanced-content')).getByTestId('layout-gap-input'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('layout-advanced-content')).getByTestId('layout-chord-select'),
    ).toBeInTheDocument();

    await openAdvanced();

    expect(screen.getByTestId('layout-advanced-trigger')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('layout-advanced-content')).not.toHaveAttribute('hidden');
    // The four catalogue anchors ride the CONTROL (an input / select), so the
    // shell's `querySelector('[data-testid=...]').focus()` lands on a control.
    expect(screen.getByTestId('layout-gap-input').tagName).toBe('INPUT');
    expect(screen.getByTestId('layout-chord-select').tagName).toBe('SELECT');
    expect(screen.getByTestId('layout-active-select').tagName).toBe('SELECT');
    expect(screen.getByTestId('layout-enabled-toggle').tagName).toBe('INPUT');
    expect(screen.getByTestId('layout-gap-input')).toHaveValue(8);
    expect(screen.getByTestId('layout-chord-select')).toHaveValue('alt');
  });

  it('disables gap/chord while layout management is off, then enables them', async () => {
    await renderSection();
    await openAdvanced();

    expect(screen.getByTestId('layout-gap-input')).toBeDisabled();
    expect(screen.getByTestId('layout-chord-select')).toBeDisabled();

    fireEvent.click(screen.getByTestId('layout-enabled-toggle'));
    await waitFor(() => expect(getZoneLayoutSnapshot().enabled).toBe(true));
    await waitFor(() => expect(screen.getByTestId('layout-gap-input')).toBeEnabled());
    expect(screen.getByTestId('layout-chord-select')).toBeEnabled();
  });
});

// ── 3. Write-through controls + the shared status region (L1.3) ──────────────

describe('immediate write-through', () => {
  it('writes the enable toggle through and announces it in the shared status region', async () => {
    await renderSection();

    fireEvent.click(screen.getByTestId('layout-enabled-toggle'));

    await waitFor(() => expect(getZoneLayoutSnapshot().enabled).toBe(true));
    expect(screen.getByTestId('layout-save-status')).toHaveTextContent(
      'Layout management enabled.',
    );
  });

  it('writes the gap through, clamps out-of-range input on blur and acknowledges at the control', async () => {
    setZoneLayoutEnabled(true);
    await renderSection();
    await openAdvanced();

    const gap = screen.getByTestId('layout-gap-input');
    expect(gap).toBeEnabled();

    fireEvent.change(gap, { target: { value: '16' } });
    expect(getZoneLayoutSnapshot().gap).toBe(16);

    fireEvent.change(gap, { target: { value: '99' } });
    // The store clamps immediately to MAX_ZONE_GAP.
    expect(getZoneLayoutSnapshot().gap).toBe(32);

    fireEvent.blur(gap);
    // The out-of-range field reverts to the last committed (clamped) value.
    expect(gap).toHaveValue(32);
    // Visible acknowledgement at the control AND the full sentence in the region.
    expect(screen.getByTestId('layout-gap-feedback')).toHaveTextContent('Saved');
    expect(screen.getByTestId('layout-save-status')).toHaveTextContent('Zone gap: 32 px.');
  });

  it('writes the activation chord through, announces it and spells each option', async () => {
    setZoneLayoutEnabled(true);
    await renderSection();
    await openAdvanced();

    const select = screen.getByTestId('layout-chord-select');
    fireEvent.change(select, { target: { value: 'primary+alt' } });

    expect(getZoneLayoutSnapshot().chord).toBe('primary+alt');
    expect(screen.getByTestId('layout-chord-feedback')).toHaveTextContent('Saved');
    expect(screen.getByTestId('layout-save-status')).toHaveTextContent(
      'Activation chord: Ctrl+Alt.',
    );

    const option = select.querySelector('option[value="primary+alt"]');
    expect(option).not.toBeNull();
    expect(option).toHaveTextContent('Ctrl+Alt');
    expect(option).toHaveAttribute('aria-label', 'Control plus Alt');
    expect(select.querySelector('option[value="alt+shift"]')).toHaveAttribute(
      'aria-label',
      'Alt plus Shift',
    );
    expect(select.querySelectorAll('option')).toHaveLength(5);
  });
});

// ── 4. Per-setting resets (L1.8) ─────────────────────────────────────────────

describe('per-setting resets', () => {
  it('resets Zone gap to the shipped default through setZoneGap, announces it and disables at default', async () => {
    setZoneLayoutEnabled(true);
    setZoneGap(12);
    const seeded = seedLayout('l1', 'Work');
    setActiveZoneLayout('l1');
    assignWindowToZone('win1', seeded.zones[0].id);
    await renderSection();
    await openAdvanced();

    const reset = screen.getByTestId('layout-gap-reset');
    expect(reset).toHaveAttribute('aria-label', `Reset Zone gap to ${DEFAULT_ZONE_GAP} px`);
    expect(reset).toBeEnabled();

    fireEvent.click(reset);

    expect(getZoneLayoutSnapshot().gap).toBe(DEFAULT_ZONE_GAP);
    expect(screen.getByTestId('layout-save-status')).toHaveTextContent(
      `Zone gap: ${DEFAULT_ZONE_GAP} px.`,
    );
    // Disabled once back at its default (never silently discards).
    expect(screen.getByTestId('layout-gap-reset')).toBeDisabled();
    // The reset touches gap/chord ONLY — no layout or assignment changed.
    expect(getZoneLayoutSnapshot().layouts).toHaveLength(1);
    expect(getZoneLayoutSnapshot().activeLayoutId).toBe('l1');
    expect(getZoneLayoutSnapshot().assignments).toHaveLength(1);
  });

  it('resets Activation chord to the shipped default through setZoneChord, announces it and disables at default', async () => {
    setZoneLayoutEnabled(true);
    setZoneChord('primary+alt');
    await renderSection();
    await openAdvanced();

    const reset = screen.getByTestId('layout-chord-reset');
    expect(reset).toHaveAttribute('aria-label', 'Reset Activation chord to Alt');
    expect(reset).toBeEnabled();

    fireEvent.click(reset);

    expect(getZoneLayoutSnapshot().chord).toBe(DEFAULT_ZONE_CHORD);
    expect(screen.getByTestId('layout-save-status')).toHaveTextContent('Activation chord: Alt.');
    expect(screen.getByTestId('layout-chord-reset')).toBeDisabled();
    expect(getZoneLayoutSnapshot().layouts).toHaveLength(0);
  });
});

// ── 5. Active-layout picker ───────────────────────────────────────────────────

describe('active-layout picker', () => {
  it('stays disabled while management is off even with layouts defined, then enables', async () => {
    seedLayout('l1', 'Work');
    await renderSection();

    expect(screen.getByTestId('layout-active-select')).toBeDisabled();

    fireEvent.click(screen.getByTestId('layout-enabled-toggle'));
    await waitFor(() => expect(screen.getByTestId('layout-active-select')).toBeEnabled());
  });

  it('assigns the active layout from the picker', async () => {
    seedLayout('l1', 'Work');
    setZoneLayoutEnabled(true);
    await renderSection();

    fireEvent.change(screen.getByTestId('layout-active-select'), {
      target: { value: 'l1' },
    });

    expect(getZoneLayoutSnapshot().activeLayoutId).toBe('l1');
    expect(screen.getByTestId('layout-save-status')).toHaveTextContent('Active layout: Work.');
  });
});

// ── 6. Defined-layout list ────────────────────────────────────────────────────

describe('defined-layout list', () => {
  it('lists a defined layout with its zone/template summary', async () => {
    seedLayout('l1', 'Work', 3);
    await renderSection();

    const row = screen.getByTestId('layout-list-item-l1');
    expect(row).toHaveTextContent('Work');
    expect(row).toHaveTextContent('3 zones · columns');
    expect(screen.queryByTestId('layout-list-empty')).toBeNull();
  });

  it('marks the active row with aria-current + a text "Active" pill', async () => {
    seedLayout('l1', 'Work');
    setZoneLayoutEnabled(true);
    setActiveZoneLayout('l1');
    await renderSection();

    const row = screen.getByTestId('layout-list-item-l1');
    expect(row).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('layout-active-pill-l1')).toHaveTextContent('Active');
    expect(screen.getByTestId('layout-assign-l1')).toHaveAttribute('aria-disabled', 'true');
  });

  it('assigns a layout through the row "Use" button', async () => {
    seedLayout('l1', 'Work');
    setZoneLayoutEnabled(true);
    await renderSection();

    fireEvent.click(screen.getByTestId('layout-assign-l1'));

    expect(getZoneLayoutSnapshot().activeLayoutId).toBe('l1');
    expect(screen.getByTestId('layout-save-status')).toHaveTextContent('Active layout: Work.');
  });

  it('disables assign for a zero-zone layout and writes nothing', async () => {
    saveZoneLayout({ id: 'z1', name: 'Empty', template: 'custom', zones: [] });
    setZoneLayoutEnabled(true);
    await renderSection();

    const assign = screen.getByTestId('layout-assign-z1');
    expect(assign).toBeDisabled();
    expect(assign).toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(assign);
    expect(getZoneLayoutSnapshot().activeLayoutId).toBeNull();
  });
});

// ── 7. Delete through the ONE shared destructive confirm (L1.4) ───────────────

describe('destructive delete confirm', () => {
  it('opens the shared alertdialog (initial focus Cancel), cancels without change, confirms once', async () => {
    seedLayout('l1', 'Work');
    setZoneLayoutEnabled(true);
    setActiveZoneLayout('l1');
    await renderSection();

    const trigger = screen.getByTestId('layout-delete-l1');
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'layout-delete-dialog');
    expect(dialog).toHaveTextContent('Delete Work');
    expect(dialog).toHaveTextContent('Windows assigned to it return to free float.');
    const cancel = screen.getByTestId('layout-delete-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());

    // Cancel mutates nothing and returns focus to the delete trigger.
    fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(getZoneLayoutSnapshot().layouts).toHaveLength(1);

    // Confirm removes the layout and clears the active pointer.
    fireEvent.click(screen.getByTestId('layout-delete-l1'));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('layout-delete-confirm'));
    await waitFor(() => expect(screen.queryByTestId('layout-delete-dialog')).toBeNull());
    expect(getZoneLayoutSnapshot().layouts).toHaveLength(0);
    expect(getZoneLayoutSnapshot().activeLayoutId).toBeNull();
  });

  it('deletes at most once even when confirm is double-activated', async () => {
    seedLayout('l1', 'Work');
    setZoneLayoutEnabled(true);
    await renderSection();

    fireEvent.click(screen.getByTestId('layout-delete-l1'));
    await screen.findByRole('alertdialog');
    const confirm = screen.getByTestId('layout-delete-confirm');
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(screen.queryByTestId('layout-delete-dialog')).toBeNull());
    expect(getZoneLayoutSnapshot().layouts).toHaveLength(0);
    // A second delete of the same (now absent) id is a store no-op — nothing resurrects.
    deleteZoneLayout('l1');
    expect(getZoneLayoutSnapshot().layouts).toHaveLength(0);
  });
});

// ── 8. Explicit loading / error states (L1.6 / L1.7) ─────────────────────────

describe('hydration states', () => {
  it('renders the shared loading skeleton instead of the stored values while hydration is in flight (L1.6)', () => {
    vi.mocked(hydrateZoneLayout).mockImplementationOnce(() => new Promise<void>(() => {}));
    renderWithChakra(<LayoutSettings />);

    expect(screen.getByTestId('layout-settings-loading')).toBeInTheDocument();
    // No default value is shown as if it were persisted.
    expect(screen.queryByTestId('layout-gap-input')).toBeNull();
    expect(screen.queryByTestId('layout-enabled-toggle')).toBeNull();
  });

  it('renders the shared error state with a next step when hydration rejects (L1.7)', async () => {
    vi.mocked(hydrateZoneLayout).mockImplementationOnce(() =>
      Promise.reject(new Error('layout read failed')),
    );
    renderWithChakra(<LayoutSettings />);

    const error = await screen.findByTestId('layout-settings-load-error');
    expect(error).toHaveTextContent('Layouts could not be loaded.');
    expect(error).toHaveTextContent('Your layouts are unchanged; reload Settings to try again.');
    expect(screen.queryByTestId('layout-enabled-toggle')).toBeNull();
  });

  it('renders the error state when the store records a FAILED host read (L1.7 production seam, Spec #3496 ST3-3/ST3-4)', async () => {
    // The G-275 read lever short-circuits the host read BEFORE the once-only
    // guard's cached promise, so a re-mount re-reads with no app restart. This is
    // the SAME observation the live drive uses (the store records the detail and
    // the section reads `getZoneLayoutHydrationFailure()` after it settles).
    setReadLever('layout read failed');

    renderWithChakra(<LayoutSettings />);

    const error = await screen.findByTestId('layout-settings-load-error');
    expect(error).toHaveTextContent('Layouts could not be loaded.');
    expect(error).toHaveTextContent('Your layouts are unchanged; reload Settings to try again.');
    // The detail is disclosed (the harness's own instrument, surfaced verbatim).
    expect(error).toHaveTextContent('layout read failed');
    // No default value is shown as if it were persisted (AC3 — no silent failure).
    expect(screen.queryByTestId('layout-gap-input')).toBeNull();
    expect(screen.queryByTestId('layout-enabled-toggle')).toBeNull();
  });

  it('a successful retry after a recorded failure RECOVERS (the lever cleared → controls return)', async () => {
    setReadLever('layout read failed');
    const first = renderWithChakra(<LayoutSettings />);
    await screen.findByTestId('layout-settings-load-error');
    first.unmount();

    // The failed attempt released the once-only guard, so this re-mount re-reads
    // and — with the lever cleared — settles ready.
    setReadLever(null);
    renderWithChakra(<LayoutSettings />);
    expect(await screen.findByTestId('layout-enabled-toggle')).toBeInTheDocument();
    expect(screen.queryByTestId('layout-settings-load-error')).toBeNull();
  });
});

// ── 9. Editor entry (L1.9 host — internals owned by ST4) ─────────────────────

describe('editor entry', () => {
  it('opens the editor for a new layout and saves it into the list', async () => {
    await renderSection();
    fireEvent.click(screen.getByTestId('layout-new-button'));

    expect(screen.getByTestId('layout-editor-host')).toBeInTheDocument();
    expect(screen.getByTestId('layout-editor')).toBeInTheDocument();
    expect(screen.getByTestId('layout-editor-name')).toHaveValue('Untitled 1');

    fireEvent.click(screen.getByTestId('layout-template-columns'));
    fireEvent.change(screen.getByTestId('layout-editor-name'), { target: { value: 'Work' } });
    fireEvent.click(screen.getByTestId('layout-editor-confirm'));

    expect(screen.queryByTestId('layout-editor')).toBeNull();
    expect(getZoneLayoutSnapshot().layouts).toHaveLength(1);
    expect(getZoneLayoutSnapshot().layouts[0].name).toBe('Work');
    expect(screen.getByTestId(/^layout-list-item-/)).toBeInTheDocument();
    expect(screen.getByTestId('layout-save-status')).toHaveTextContent('Saved layout Work.');
  });

  it('opens the editor preloaded from an existing layout row', async () => {
    seedLayout('l1', 'Work', 3);
    await renderSection();

    fireEvent.click(screen.getByTestId('layout-edit-l1'));

    expect(screen.getByTestId('layout-editor-name')).toHaveValue('Work');
    expect(screen.queryAllByTestId(/^layout-editor-zone-/)).toHaveLength(3);

    fireEvent.click(screen.getByTestId('layout-editor-cancel'));
    expect(screen.queryByTestId('layout-editor')).toBeNull();
  });
});

// ── 10. Settings surface wiring ──────────────────────────────────────────────

describe('Settings surface wiring', () => {
  it('is reachable as a static Layout nav item and opens the pane', async () => {
    renderWithChakra(<SettingsSurface />);

    const nav = screen.getByTestId('settings-nav-layout');
    expect(nav).toHaveTextContent('Layout');
    // Existing static sections are untouched (testid selector: in the grouped
    // shell "Companion" is also a plain-text group label, #3470 ST-4 / Q-39).
    expect(screen.getByTestId('settings-nav-companion')).toHaveTextContent('Companion');

    fireEvent.click(nav);

    expect(await screen.findByTestId('layout-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('companion-settings')).toBeNull();
  });
});

// ── 11. Source audit — token-first chrome + duplicate closure + motion ───────

describe('LayoutSettings source audit', () => {
  const SOURCE = readFileSync(
    resolve(process.cwd(), 'src/applications/settings-app/components/LayoutSettings.tsx'),
    'utf8',
  );
  const code = SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('contains no hex / rgb() / hsl() colour literal', () => {
    expect([...code.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0])).toEqual([]);
    expect([...code.matchAll(/\b(?:rgba?|hsla?)\(/g)].map((m) => m[0])).toEqual([]);
  });

  it('contains no var(--x)NN alpha-append and uses the tint helper', () => {
    expect([...code.matchAll(/var\(--[a-z0-9-]+\)[0-9]/g)].map((m) => m[0])).toEqual([]);
    expect(code).toContain("tint('var(--accent-primary)'");
  });

  it('carries zero stock-palette focus overrides (X2.1) — the recipe layer paints the ring', () => {
    expect([...code.matchAll(/_focusVisible|focusRing|outlineColor/g)]).toEqual([]);
  });

  it('closes the duplicate chrome in the same change (X4.2)', () => {
    // The retired local heading + bespoke status markup + bespoke inline dialog:
    expect([...code.matchAll(/as="h3"/g)]).toEqual([]);
    expect([...code.matchAll(/role="alertdialog"/g)]).toEqual([]);
    // `layout-save-status` is passed to the shared status region exactly once.
    expect([...code.matchAll(/testId="layout-save-status"/g)]).toHaveLength(1);
  });

  it('owns no unguarded motion — every animated surface is a shared, _motionReduce-guarded one', () => {
    expect([...code.matchAll(/(?:^|\s)transition\s*[:=]/g)]).toEqual([]);
    expect([...code.matchAll(/\banimation\s*[:=]/g)]).toEqual([]);
  });

  it('trips NO composition rule — the redesign must not widen the composition set (CPG3496-1)', () => {
    // The real scanner + rule evaluator over this carrier's raw source (no
    // duplicated predicate): the redesign REPLACES one-off composition with the
    // shared primitives, so the carrier resolves clean on every one of the seven
    // rules (radii / shadows / gradients / spacing / heading / spinner).
    const hits = scanComposition([
      {
        path: 'apps/ui/src/applications/settings-app/components/LayoutSettings.tsx',
        source: SOURCE,
      },
    ]);
    expect(hits.length).toBeGreaterThan(0); // non-vacuous: the scanner sees the file
    expect(evaluateSurface(hits)).toEqual([]);
  });
});

/**
 * BackgroundSettings chooser tests (Spec #2899 ST-4).
 *
 * The Settings → Appearance "Desktop Background" gallery: it renders None + the
 * six procedural tiles + the engine-backed Life tile (Spec #2915), defaults to
 * None, writes through the module store on click and on keyboard selection, and
 * exposes the documented test hooks.
 *
 * `settingsService` is mocked (the established host-agnostic seam) so the real
 * store can run without a Tauri host. `selectBackground` is wrapped in a spy via
 * `vi.mock` + `importOriginal` so the assertions can prove the component calls
 * it — while the wrapped implementation stays the REAL store write (the DOM
 * `data-selected`/`aria-checked` assertions observe the same-tick re-render).
 *
 * Spec #3556 ST-4 re-cut the mock seam (`settingsService.set` now resolves the
 * `SettingsWriteResult` the component reads — `{ ok: true }`) and adds the
 * section reset row, the `desktop-background-status` region and the write-result
 * surfacing pins (QA Q-3, Q-8, Q-16).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';

vi.mock('../../../../settings', () => ({
  settingsService: {
    get: vi.fn().mockResolvedValue('none'),
    set: vi.fn().mockResolvedValue({ ok: true }),
  },
}));

vi.mock('../backgroundStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../backgroundStore')>();
  return { ...actual, selectBackground: vi.fn(actual.selectBackground) };
});

import { BackgroundSettings } from '../BackgroundSettings';
import { selectBackground, resetBackgroundStoreForTests } from '../backgroundStore';
import { settingsService } from '../../../../settings';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_SAVING_FEEDBACK,
  SETTINGS_WRITE_FAIL_GLOBAL,
  settingsWriteErrorText,
} from '../../../../settings/useSettingsWrite';

const selectBackgroundMock = selectBackground as unknown as ReturnType<typeof vi.fn>;
const getMock = settingsService.get as ReturnType<typeof vi.fn>;
const setMock = settingsService.set as ReturnType<typeof vi.fn>;

const PROCEDURAL_IDS = ['aurora', 'nebula', 'mesh', 'topography', 'constellation', 'halo'] as const;

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  resetBackgroundStoreForTests();
  getMock.mockResolvedValue('none');
  setMock.mockResolvedValue({ ok: true });
});

// The G-275 forced-failure lever is a GLOBAL marker — swept after EVERY test,
// not only inside the tests that set it (G-565).
afterEach(() => {
  delete (window as unknown as Record<string, unknown>)[SETTINGS_WRITE_FAIL_GLOBAL];
});

describe('BackgroundSettings — Desktop Background chooser (ST-4)', () => {
  it('renders a Desktop Background radiogroup with None + six procedural tiles + Life', () => {
    renderWithChakra(<BackgroundSettings />);

    const group = screen.getByTestId('desktop-background-chooser');
    expect(group).toHaveAttribute('role', 'radiogroup');
    // Accessible name comes from the visible "Desktop Background" label.
    expect(screen.getByRole('radiogroup', { name: 'Desktop Background' })).toBe(group);

    expect(screen.getAllByRole('radio')).toHaveLength(8);
    expect(screen.getByTestId('desktop-background-option-none')).toBeInTheDocument();
    // The singled-out None hook (alias of the None tile).
    expect(screen.getByTestId('desktop-background-none')).toHaveTextContent('None');
    for (const id of PROCEDURAL_IDS) {
      expect(screen.getByTestId(`desktop-background-option-${id}`)).toBeInTheDocument();
    }
    // #2915: the engine-backed Life tile is the 8th option, appended after Halo.
    expect(screen.getByTestId('desktop-background-option-life')).toBeInTheDocument();

    expect(
      screen.getByText('Renders behind your windows and never blocks clicks.'),
    ).toBeInTheDocument();
  });

  it('renders the Life tile with its accessible description + the always-visible licence notice', () => {
    renderWithChakra(<BackgroundSettings />);

    const life = screen.getByTestId('desktop-background-option-life');
    expect(life).toHaveAttribute('aria-label', 'Life');
    expect(life).toHaveAttribute('aria-description', "Living Conway's Game of Life");
    expect(life).toHaveAttribute('aria-describedby', 'desktop-background-life-attribution');

    // Not colour-only: the tile is a real radio button like the others.
    expect(life).toHaveAttribute('role', 'radio');
    expect(life).toHaveAttribute('aria-checked', 'false');

    // The notice always renders (independent of the current selection) and its
    // id IS the tile's aria-describedby target.
    const notice = screen.getByTestId('desktop-background-life-attribution');
    expect(notice).toHaveAttribute('id', 'desktop-background-life-attribution');
    expect(notice).toHaveTextContent('Patterns: Life Lexicon (Stephen Silver), CC BY-SA 3.0.');

    // No other tile gains a description (the radiogroup scan stays homogeneous).
    expect(screen.getByTestId('desktop-background-option-halo')).not.toHaveAttribute(
      'aria-description',
    );
  });

  it('keeps the Life chooser thumbnail STATIC — the automaton never runs in the chooser', () => {
    renderWithChakra(<BackgroundSettings />);

    const thumb = screen.getByTestId('desktop-background-life-thumb');
    expect(thumb).toHaveAttribute('data-life-preview', 'static');
    expect(thumb).toHaveAttribute('aria-hidden', 'true');

    // No engine, no canvas, no frame loop anywhere in the settings tree.
    expect(screen.queryByTestId('desktop-backdrop-life-canvas')).toBeNull();
    expect(document.querySelector('[data-background-layer="life-field"]')).toBeNull();

    // Token-only founder frame: the SHARED dimmed expression (ground + cell +
    // scrim) the live field paints — never a colour literal and never the stale
    // raw `--accent-primary` this preview used to carry.
    expect(thumb.innerHTML).toContain('var(--body-bg)');
    expect(thumb.innerHTML).toContain('var(--life-cell)');
    expect(thumb.innerHTML).toContain('var(--life-dim)');
    expect(thumb.innerHTML).not.toContain('var(--accent-primary)');
    expect(thumb.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(thumb.innerHTML).not.toMatch(/\brgba?\s*\(/);
    expect(thumb.innerHTML).not.toMatch(/\bhsla?\s*\(/);
  });

  it('defaults to None selected (aria-checked + data-selected + roving tabindex)', () => {
    renderWithChakra(<BackgroundSettings />);

    const none = screen.getByTestId('desktop-background-option-none');
    expect(none).toHaveAttribute('aria-checked', 'true');
    expect(none).toHaveAttribute('data-selected', 'true');
    expect(none).toHaveAttribute('tabindex', '0');

    const aurora = screen.getByTestId('desktop-background-option-aurora');
    expect(aurora).toHaveAttribute('aria-checked', 'false');
    expect(aurora).toHaveAttribute('data-selected', 'false');
    expect(aurora).toHaveAttribute('tabindex', '-1');
  });

  it('renders a live preview swatch (descriptor css) inside each tile', () => {
    renderWithChakra(<BackgroundSettings />);

    const aurora = screen.getByTestId('desktop-background-option-aurora');
    const swatch = aurora.querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(swatch).not.toBeNull();
    expect(getComputedStyle(swatch).pointerEvents).toBe('none');
  });

  it('selects on click, calls selectBackground, and moves the selected state', async () => {
    renderWithChakra(<BackgroundSettings />);

    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));

    expect(selectBackgroundMock).toHaveBeenCalledWith('aurora');
    await waitFor(() => {
      expect(screen.getByTestId('desktop-background-option-aurora')).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });

    // Selected state is never colour-only: the check glyph shows on the selected
    // tile and not on the deselected one.
    expect(screen.getByTestId('desktop-background-option-aurora').querySelector('svg')).not.toBeNull();
    expect(screen.getByTestId('desktop-background-option-none').querySelector('svg')).toBeNull();

    // The real store persisted the raw id through settingsService.
    expect(setMock).toHaveBeenCalledWith('Fredo_desktop_background', 'aurora');
  });

  it('keyboard: ArrowRight/ArrowLeft move + select; Home/End jump to the ends', async () => {
    renderWithChakra(<BackgroundSettings />);

    const none = screen.getByTestId('desktop-background-option-none');
    none.focus();
    fireEvent.keyDown(none, { key: 'ArrowRight' });
    expect(selectBackgroundMock).toHaveBeenLastCalledWith('aurora');
    await waitFor(() => {
      expect(screen.getByTestId('desktop-background-option-aurora')).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });
    // Focus follows selection.
    expect(document.activeElement).toBe(screen.getByTestId('desktop-background-option-aurora'));

    fireEvent.keyDown(screen.getByTestId('desktop-background-option-aurora'), { key: 'ArrowLeft' });
    expect(selectBackgroundMock).toHaveBeenLastCalledWith('none');

    fireEvent.keyDown(screen.getByTestId('desktop-background-option-none'), { key: 'End' });
    // The last option is now the engine-backed Life tile (#2915).
    expect(selectBackgroundMock).toHaveBeenLastCalledWith('life');
    await waitFor(() => {
      expect(screen.getByTestId('desktop-background-option-life')).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });

    fireEvent.keyDown(screen.getByTestId('desktop-background-option-life'), { key: 'Home' });
    expect(selectBackgroundMock).toHaveBeenLastCalledWith('none');
  });

  it('keyboard: Enter/Space activate the focused tile (native button)', async () => {
    const user = userEvent.setup();
    renderWithChakra(<BackgroundSettings />);

    const mesh = screen.getByTestId('desktop-background-option-mesh');
    mesh.focus();
    await user.keyboard('{Enter}');
    expect(selectBackgroundMock).toHaveBeenCalledWith('mesh');

    // Space re-selects the (now) selected tile — idempotent, no error.
    await user.keyboard(' ');
    expect(selectBackgroundMock).toHaveBeenLastCalledWith('mesh');
  });
});

/**
 * Spec #3496 ST1-1 — the Desktop Background tile honours reduced motion
 * (QA row A1.7 `A11Y-REDUCED-MOTION`).
 *
 * The tile `Box as="button"` carries `transition="border-color 120ms, box-shadow
 * 120ms"` and, since ST1-1, `_motionReduce={{ transition: 'none', animation:
 * 'none' }}`. Chakra compiles `_motionReduce` into an
 * `@media (prefers-reduced-motion: reduce)` rule scoped to a class the element
 * carries, so the ONLY observable in jsdom (no layout engine, no media-query
 * evaluation) is the emitted stylesheet text.
 *
 * REDDENING WITNESS: this pin goes RED when the `_motionReduce` prop is removed
 * from the tile — the tile's class list then matches NO reduce block, which is
 * exactly the round-1 `A11Y-REDUCED-MOTION` FAIL (the tile's rendered class
 * matched no reduce rule and its computed transition stayed
 * `border-color 0.12s, box-shadow 0.12s`). The round-1 reading is this
 * instrument's negative control.
 */

/** Extract every `@media (prefers-reduced-motion: reduce) { … }` block body (balanced braces). */
function reduceMotionBlocks(css: string): string[] {
  const marker = '@media (prefers-reduced-motion: reduce)';
  const blocks: string[] = [];
  let idx = css.indexOf(marker);
  while (idx >= 0) {
    const open = css.indexOf('{', idx);
    if (open < 0) break;
    let depth = 0;
    let end = css.length - 1;
    for (let i = open; i < css.length; i += 1) {
      const ch = css[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    blocks.push(css.slice(idx, end + 1));
    idx = css.indexOf(marker, end + 1);
  }
  return blocks;
}

/** The tile's own generated (emotion) classes. */
function tileCssClasses(tile: HTMLElement): string[] {
  return (tile.getAttribute('class') ?? '')
    .split(/\s+/)
    .filter((token) => token.startsWith('css-'));
}

/** All emitted stylesheet text (emotion injects one `<style>` per class/at-rule group). */
function emittedCss(): string {
  return Array.from(document.querySelectorAll('style'))
    .map((style) => style.textContent ?? '')
    .join('\n');
}

describe('#3496 ST1-1 — the Desktop Background tile honours reduced motion (A1.7)', () => {
  it('emits a reduce rule declaring transition:none + animation:none for the tile (reddens if _motionReduce is removed)', () => {
    renderWithChakra(<BackgroundSettings />);

    const tile = screen.getByTestId('desktop-background-option-none');
    const classes = tileCssClasses(tile);
    expect(classes.length).toBeGreaterThan(0);

    const blocks = reduceMotionBlocks(emittedCss());
    // The reduce media rule exists in the emitted stylesheet at all.
    expect(blocks.length).toBeGreaterThan(0);

    // At least one reduce block is scoped to a class the tile actually carries…
    const tileBlocks = blocks.filter((block) => {
      const compact = block.replace(/\s+/g, '');
      return classes.some((cls) => compact.includes(`.${cls}{`));
    });
    expect(tileBlocks.length).toBeGreaterThan(0);

    // …and that block neutralises BOTH transition and animation (the primitives' shape).
    const suppressed = tileBlocks.some((block) => {
      const compact = block.replace(/\s+/g, '');
      return compact.includes('transition:none') && compact.includes('animation:none');
    });
    expect(suppressed).toBe(true);
  });

  it('keeps the tile transition OUTSIDE the reduce preference (green–green: the fix must not delete it)', () => {
    renderWithChakra(<BackgroundSettings />);

    const tile = screen.getByTestId('desktop-background-option-none');
    const classes = tileCssClasses(tile);
    const compact = emittedCss().replace(/\s+/g, '');

    // The authored transition survives byte-for-byte (spacing-insensitive), scoped to
    // the tile's class — deleting the `transition` prop, not just guarding it, goes RED.
    expect(compact).toContain('transition:border-color120ms,box-shadow120ms');
    expect(classes.some((cls) => compact.includes(`.${cls}{`))).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Spec #3556 ST-4 — section reset + status region + write-result surfacing   */
/* (plan R-1.3 / R-1.4 / R-3.3 / R-3.4; QA Q-3, Q-8, Q-16)                    */
/*                                                                            */
/* The defect world these pins redden against: the shipped tree mounted NO    */
/* reset control and NO `SettingsStatusRegion`, and `selectBackground`         */
/* discarded the `SettingsWriteResult` inside a `catch` that could never fire  */
/* (`settingsService.set` never rejects), so a failed write read as a silent   */
/* success and no forced-failure lever was read.                              */
/* -------------------------------------------------------------------------- */

/** The forced-failure probe string (QA Required test data 2 shape). */
const PROBE = 'forced settings write failure probe-3556';

/** The G-275 lever hosts on `window`. */
function leverWindow(): Record<string, unknown> {
  return window as unknown as Record<string, unknown>;
}

/** The ONE section status region. */
const statusRegion = (): HTMLElement => screen.getByTestId('desktop-background-status');

/** `a` precedes `b` in document order. */
function precedes(a: Element, b: Element): boolean {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
}

/** The group's content stack — the ONE element that holds the group's children. */
function groupContentStack(): HTMLElement {
  const parent = statusRegion().parentElement;
  if (parent === null) throw new Error('status region has no parent element');
  return parent;
}

describe('#3556 ST-4 — the section status region is mounted from first paint (R-3.4 / Q-8)', () => {
  it('mounts desktop-background-status before any write: role=status, polite, atomic, empty, 1px clip-sized', () => {
    renderWithChakra(<BackgroundSettings />);

    const region = statusRegion();
    // Present on FIRST paint — never conditionally rendered, never unmounted.
    expect(region).toBeInTheDocument();
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveAttribute('aria-atomic', 'true');
    // Empty before any write (null/'' — the primitive renders '' for a null message).
    expect(region).toBeEmptyDOMElement();

    // Visually hidden but NOT `display: none` / `visibility: hidden` (both
    // silence a live region): the primitive's absolute 1px clip box.
    const style = getComputedStyle(region);
    expect(style.position).toBe('absolute');
    expect(style.width).toBe('1px');
    expect(style.height).toBe('1px');
    expect(style.overflow).toBe('hidden');
    expect(style.display).not.toBe('none');
    expect(style.visibility).not.toBe('hidden');
  });

  it('stays mounted and keeps exactly ONE status region after a write settles', async () => {
    renderWithChakra(<BackgroundSettings />);

    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));
    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVED_FEEDBACK));

    expect(screen.getAllByTestId('desktop-background-status')).toHaveLength(1);
    expect(statusRegion()).toBeInTheDocument();
  });
});

describe('#3556 ST-4 — the Desktop Background reset row (R-1.3 / R-1.4 / Q-3 / Q-16)', () => {
  it('renders the defaults row hosting the text reset with the pinned label, LAST in the group', () => {
    renderWithChakra(<BackgroundSettings />);

    const reset = screen.getByTestId('desktop-background-reset');
    expect(reset).toHaveTextContent('Reset Desktop Background to None');
    // The row copy (Copy appendix, verbatim).
    expect(screen.getByText('Desktop Background defaults')).toBeInTheDocument();
    expect(
      screen.getByText('Restore the desktop background to its default (None).'),
    ).toBeInTheDocument();

    // LAST row of the group: after the licence notice and the motion-status
    // line, and nothing but the status region follows it.
    const attribution = screen.getByTestId('desktop-background-life-attribution');
    const motionStatus = screen.getByTestId('desktop-background-motion-status');
    expect(precedes(attribution, reset)).toBe(true);
    expect(precedes(motionStatus, reset)).toBe(true);

    const children = Array.from(groupContentStack().children);
    const resetRow = children.find((child) => child.contains(reset));
    expect(resetRow, 'the reset button sits inside a group child (its SettingsSettingRow)').toBeDefined();
    expect(children[children.length - 1]).toBe(statusRegion());
    expect(children[children.length - 2]).toBe(resetRow);
    expect(precedes(motionStatus, reset)).toBe(true);
  });

  it('is disabled while the selection already IS the default, and enabled once it is not', async () => {
    renderWithChakra(<BackgroundSettings />);

    expect(screen.getByTestId('desktop-background-reset')).toBeDisabled();

    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));
    await waitFor(() => expect(screen.getByTestId('desktop-background-reset')).toBeEnabled());
  });

  it('restores the default: writes none, marks option-none the ONE selected tile, reports Saved', async () => {
    renderWithChakra(<BackgroundSettings />);

    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));
    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVED_FEEDBACK));
    setMock.mockClear();

    fireEvent.click(screen.getByTestId('desktop-background-reset'));

    // The module store's synchronous select-and-notify lands on 'none'.
    await waitFor(() =>
      expect(screen.getByTestId('desktop-background-option-none')).toHaveAttribute(
        'aria-checked',
        'true',
      ),
    );
    expect(screen.getByTestId('desktop-background-option-none')).toHaveAttribute(
      'data-selected',
      'true',
    );
    const checked = screen
      .getAllByRole('radio')
      .filter((tile) => tile.getAttribute('aria-checked') === 'true');
    expect(checked).toHaveLength(1);
    expect(checked[0]).toBe(screen.getByTestId('desktop-background-option-none'));

    // The default is written through the store's own `settingsService.set` path.
    expect(setMock).toHaveBeenCalledWith('Fredo_desktop_background', 'none');

    // The region reads Saved and the row's own feedback slot reads Saved.
    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVED_FEEDBACK));
    expect(statusRegion()).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('desktop-background-reset-feedback')).toHaveTextContent(
      SETTINGS_SAVED_FEEDBACK,
    );

    // Q-16: no default reset is a destructive action — no alertdialog, no ack.
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByTestId('desktop-background-reset-error')).toBeNull();

    // The reset is now at its default → disabled again.
    expect(screen.getByTestId('desktop-background-reset')).toBeDisabled();
  });

  it('never passes confirmLabel/acknowledgeLabel to the reset primitive (no confirmation dialog)', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/applications/home/components/background/BackgroundSettings.tsx'),
      'utf8',
    );
    // The reset trigger's own element carries none of the confirm props.
    const trigger = /<SettingsResetButton\b[\s\S]*?\/>/.exec(source)?.[0] ?? '';
    expect(trigger).toContain('testId="desktop-background-reset"');
    expect(trigger).not.toMatch(/confirmLabel|confirmMessage|acknowledgeLabel/);
    // …and the section never mounts the destructive confirm primitive.
    expect(source).not.toContain('SettingsDestructiveConfirm');
  });
});

describe('#3556 ST-4 — write-result surfacing on tile selection (R-3.4 / Q-8)', () => {
  it('reports Saving… in flight, then Saved on success (the real result, never optimistic)', async () => {
    let settle: (value: { ok: true }) => void = () => {};
    setMock.mockImplementationOnce(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          settle = resolve;
        }),
    );
    renderWithChakra(<BackgroundSettings />);

    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));

    // In flight: the region reads Saving… (and the tile already repainted —
    // the synchronous store move is preserved).
    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVING_FEEDBACK));
    expect(screen.getByTestId('desktop-background-option-aurora')).toHaveAttribute(
      'aria-checked',
      'true',
    );

    settle({ ok: true });
    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVED_FEEDBACK));
    expect(statusRegion()).toHaveAttribute('role', 'status');
  });

  it('reports the failure verbatim with tone=alert when the forced-failure lever is set (R-3.3)', async () => {
    renderWithChakra(<BackgroundSettings />);
    leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL] = PROBE;

    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));

    await waitFor(() =>
      expect(statusRegion()).toHaveTextContent(settingsWriteErrorText(PROBE)),
    );
    // tone="alert" → assertive role=alert (never the polite Saved wording).
    expect(statusRegion()).toHaveAttribute('role', 'alert');
    expect(statusRegion()).toHaveAttribute('aria-live', 'assertive');
    expect(statusRegion()).not.toHaveTextContent(SETTINGS_SAVED_FEEDBACK);

    // The lever short-circuits BEFORE the store moves — the selection did not
    // move optimistically and nothing was written.
    expect(screen.getByTestId('desktop-background-option-none')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(setMock).not.toHaveBeenCalled();
  });

  it('a later success clears the prior error and returns the region to tone=status (R-3.4)', async () => {
    renderWithChakra(<BackgroundSettings />);

    leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL] = PROBE;
    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));
    await waitFor(() => expect(statusRegion()).toHaveAttribute('role', 'alert'));

    delete leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL];
    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));

    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVED_FEEDBACK));
    expect(statusRegion()).toHaveAttribute('role', 'status');
    expect(statusRegion()).toHaveAttribute('aria-live', 'polite');
    expect(setMock).toHaveBeenCalledWith('Fredo_desktop_background', 'aurora');
  });

  it('reports a REAL failed write verbatim too (the result is never discarded)', async () => {
    setMock.mockResolvedValue({ ok: false, error: PROBE });
    renderWithChakra(<BackgroundSettings />);

    fireEvent.click(screen.getByTestId('desktop-background-option-mesh'));

    await waitFor(() => expect(statusRegion()).toHaveTextContent(settingsWriteErrorText(PROBE)));
    expect(statusRegion()).toHaveAttribute('role', 'alert');
    // A real failed write still moved the optimistic selection (the store has no
    // rollback); the region is what tells the user the value did not persist.
    expect(screen.getByTestId('desktop-background-option-mesh')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(setMock).toHaveBeenCalledWith('Fredo_desktop_background', 'mesh');
  });
});

describe('#3556 ST-4 — the reset write outcome is attributed to the reset row (R-1.3 / R-3.3)', () => {
  it('reports Saving… then Saved in the row feedback slot and the region on a successful reset', async () => {
    renderWithChakra(<BackgroundSettings />);

    // First move off the default so the reset is enabled.
    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));
    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVED_FEEDBACK));

    let settle: (value: { ok: true }) => void = () => {};
    setMock.mockImplementationOnce(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          settle = resolve;
        }),
    );

    fireEvent.click(screen.getByTestId('desktop-background-reset'));

    // In flight: the row's feedback slot and the region both read Saving….
    await waitFor(() =>
      expect(screen.getByTestId('desktop-background-reset-feedback')).toHaveTextContent(
        SETTINGS_SAVING_FEEDBACK,
      ),
    );
    expect(statusRegion()).toHaveTextContent(SETTINGS_SAVING_FEEDBACK);

    settle({ ok: true });

    await waitFor(() =>
      expect(screen.getByTestId('desktop-background-reset-feedback')).toHaveTextContent(
        SETTINGS_SAVED_FEEDBACK,
      ),
    );
    expect(statusRegion()).toHaveTextContent(SETTINGS_SAVED_FEEDBACK);
  });

  it('a failed reset shows the error verbatim in the row error slot AND the region (tone=alert)', async () => {
    renderWithChakra(<BackgroundSettings />);

    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));
    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVED_FEEDBACK));

    leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL] = PROBE;
    fireEvent.click(screen.getByTestId('desktop-background-reset'));

    await waitFor(() =>
      expect(screen.getByTestId('desktop-background-reset-error')).toHaveTextContent(
        settingsWriteErrorText(PROBE),
      ),
    );
    // The row's error slot is a `role="alert"` line (SettingsSettingRow).
    expect(screen.getByTestId('desktop-background-reset-error')).toHaveAttribute('role', 'alert');
    expect(statusRegion()).toHaveTextContent(settingsWriteErrorText(PROBE));
    expect(statusRegion()).toHaveAttribute('role', 'alert');
    // Never the saved wording for a failed write.
    expect(screen.queryByTestId('desktop-background-reset-feedback')).toBeNull();
    // The forced failure did not move the store: 'aurora' is still selected.
    expect(screen.getByTestId('desktop-background-option-aurora')).toHaveAttribute(
      'aria-checked',
      'true',
    );

    // Clearing the lever and re-driving persists and reports saved.
    delete leverWindow()[SETTINGS_WRITE_FAIL_GLOBAL];
    fireEvent.click(screen.getByTestId('desktop-background-reset'));
    await waitFor(() =>
      expect(screen.getByTestId('desktop-background-reset-feedback')).toHaveTextContent(
        SETTINGS_SAVED_FEEDBACK,
      ),
    );
    expect(screen.queryByTestId('desktop-background-reset-error')).toBeNull();
    expect(statusRegion()).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('desktop-background-option-none')).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('a tile write in flight does not paint the reset row’s own feedback slot', async () => {
    let settle: (value: { ok: true }) => void = () => {};
    setMock.mockImplementationOnce(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          settle = resolve;
        }),
    );
    renderWithChakra(<BackgroundSettings />);

    fireEvent.click(screen.getByTestId('desktop-background-option-aurora'));
    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVING_FEEDBACK));

    // source !== 'backgroundReset' → the row renders neither feedback nor error.
    expect(screen.queryByTestId('desktop-background-reset-feedback')).toBeNull();
    expect(screen.queryByTestId('desktop-background-reset-error')).toBeNull();

    settle({ ok: true });
    await waitFor(() => expect(statusRegion()).toHaveTextContent(SETTINGS_SAVED_FEEDBACK));
  });
});

/**
 * Spec #3246 C3 — the composer's region control (UI/UX §2 / §5 / §9).
 * Spec #3285 — re-pointed at the 3-band card: the control now shares the
 * ALWAYS-present CONTEXT row with the target chip (it was its own "subject row").
 *
 * What this suite binds:
 *
 *   1. the toggle is PRESENT whenever a placed app exists and ABSENT (never
 *      disabled) with no target — the banned dead control;
 *   2. its bound name + `aria-pressed` report the gesture's own state;
 *   3. an attached area shows the badge (CSS px, rounded for paint) + an
 *      icon-only Clear control that is REMOVED, not disabled, when no area is
 *      attached;
 *   4. the root carries `data-region-scope` ALWAYS (`'app'` in every non-selected
 *      state — the no-silent-no-op proof) and `data-region-rect` only when scoped;
 *   5. the context row is CHARGED into the card height ALWAYS (Q23 / G-253): the
 *      card never grows by a row it does not charge, so it can never be painted
 *      shorter than its measurement and cover Fredo.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  COMPANION_COMPOSER_NO_TARGET_COPY,
  COMPANION_COMPOSER_REGION_BADGE_TESTID,
  COMPANION_COMPOSER_REGION_CLEAR_TESTID,
  COMPANION_COMPOSER_REGION_LABEL,
  COMPANION_COMPOSER_REGION_TESTID,
  COMPANION_COMPOSER_TARGET_TESTID,
  COMPANION_COMPOSER_TESTID,
  REGION_RECT_ATTR,
  REGION_SCOPE_ATTR,
  CompanionComposer,
  composerBoxHeight,
} from '@/shared/components/companion/CompanionComposer';
import { ORDER_TICKER_ROW_H } from '@/shared/components/companion/replySurfaceLayout';
import type { CompanionTurnTarget } from '@/shared/companion/composerTarget';
import { REGION_CLEAR_LABEL } from '@/shared/app-intelligibility/regionCopy';
import { resetPendingRegionForTests } from '@/shared/app-intelligibility/regionStore';

const TARGET: CompanionTurnTarget = {
  appId: 'wireframe',
  appName: 'Wireframe',
  grounding: null,
  explicit: false,
};

const NO_TARGET: CompanionTurnTarget = {
  appId: null,
  appName: null,
  grounding: null,
  explicit: false,
};

interface RenderOptions {
  readonly target?: CompanionTurnTarget;
  readonly region?: { x: number; y: number; width: number; height: number } | null;
  readonly pointing?: boolean;
  readonly onTogglePointing?: () => void;
  readonly onClearRegion?: () => void;
  readonly onSubmit?: (text: string) => void;
}

function renderComposer(options: RenderOptions = {}) {
  const onTogglePointing = options.onTogglePointing ?? vi.fn();
  const onClearRegion = options.onClearRegion ?? vi.fn();
  const view = renderWithChakra(
    <CompanionComposer
      surface="overlay"
      focusNonce={0}
      avatarRect={{ left: 400, top: 400, right: 480, bottom: 500, width: 80, height: 100 }}
      avoidRect={null}
      viewport={{ width: 1024, height: 768 }}
      target={options.target ?? TARGET}
      onSubmit={options.onSubmit ?? vi.fn()}
      onDismiss={vi.fn()}
      {...(options.region !== undefined ? { region: options.region } : {})}
      {...(options.pointing !== undefined ? { pointing: options.pointing } : {})}
      onTogglePointing={onTogglePointing}
      onClearRegion={onClearRegion}
    />,
  );
  const root = view.getByTestId(COMPANION_COMPOSER_TESTID);
  return { ...view, root, onTogglePointing, onClearRegion };
}

beforeEach(() => {
  resetPendingRegionForTests();
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 80 });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 100 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the toggle is present-and-refusable, never dead (UI/UX D-3)', () => {
  it('is ABSENT (not disabled) when there is no placed app', () => {
    const { queryByTestId, root, getByTestId } = renderComposer({ target: NO_TARGET });

    expect(queryByTestId(COMPANION_COMPOSER_REGION_TESTID)).toBeNull();
    // The no-target chip still names the state honestly.
    expect(root.textContent).toContain(COMPANION_COMPOSER_NO_TARGET_COPY);
    // The scope hook is STILL present — a missing attribute would be a silent no-op.
    expect(getByTestId(COMPANION_COMPOSER_TESTID).getAttribute(REGION_SCOPE_ATTR)).toBe('app');
  });

  it('is PRESENT with its bound name and reports the gesture state', () => {
    const { getByTestId } = renderComposer();
    const toggle = getByTestId(COMPANION_COMPOSER_REGION_TESTID);
    expect(toggle.getAttribute('aria-label')).toBe(COMPANION_COMPOSER_REGION_LABEL);
    expect(toggle.textContent).toContain('Point at an area');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector(`[${REGION_RECT_ATTR}]`)).toBeNull();
  });

  it('reads aria-pressed=true while point mode is armed', () => {
    const { getByTestId } = renderComposer({ pointing: true });
    expect(getByTestId(COMPANION_COMPOSER_REGION_TESTID).getAttribute('aria-pressed')).toBe('true');
  });

  it('calls the entity’s toggle handler on click', () => {
    const { getByTestId, onTogglePointing } = renderComposer();
    fireEvent.click(getByTestId(COMPANION_COMPOSER_REGION_TESTID));
    expect(onTogglePointing).toHaveBeenCalledTimes(1);
  });
});

describe('an attached area replaces the toggle with the badge + Clear', () => {
  const REGION = { x: 120, y: 60, width: 240, height: 180 };

  it('shows the rounded CSS size, named with the app', () => {
    const { getByTestId, queryByTestId } = renderComposer({ region: REGION });

    const badge = getByTestId(COMPANION_COMPOSER_REGION_BADGE_TESTID);
    expect(badge.textContent).toBe('240 × 180');
    // The app is in the accessible name: the chip that names it is another node.
    expect(badge.getAttribute('aria-label')).toBe('Area in Wireframe, 240 by 180 pixels');
    // One control per row: the toggle is replaced, not stacked.
    expect(queryByTestId(COMPANION_COMPOSER_REGION_TESTID)).toBeNull();
  });

  it('publishes the scope + rect on the root, in CSS px', () => {
    const { root } = renderComposer({ region: REGION });
    expect(root.getAttribute(REGION_SCOPE_ATTR)).toBe('region');
    expect(root.getAttribute(REGION_RECT_ATTR)).toBe('120,60,240,180');
  });

  it('offers a NAMED icon-only Clear control that calls the entity', () => {
    const { getByTestId, onClearRegion } = renderComposer({ region: REGION });
    const clear = getByTestId(COMPANION_COMPOSER_REGION_CLEAR_TESTID);
    expect(clear.getAttribute('aria-label')).toBe(REGION_CLEAR_LABEL);
    expect(clear.getAttribute('aria-label')).toBe('Clear the selected area');
    fireEvent.click(clear);
    expect(onClearRegion).toHaveBeenCalledTimes(1);
  });

  it('REMOVES Clear when no area is attached — never rendered-but-disabled', () => {
    const { queryByTestId } = renderComposer({ region: null });
    expect(queryByTestId(COMPANION_COMPOSER_REGION_CLEAR_TESTID)).toBeNull();
  });

  it('rounds a sub-pixel region for paint while the store keeps the exact value', () => {
    const { root, getByTestId } = renderComposer({
      region: { x: 120.4, y: 60.6, width: 239.5, height: 179.4 },
    });
    // 120.4 → 120, 60.6 → 61, 239.5 → 240, 179.4 → 179
    expect(root.getAttribute(REGION_RECT_ATTR)).toBe('120,61,240,179');
    expect(getByTestId(COMPANION_COMPOSER_REGION_BADGE_TESTID).textContent).toBe('240 × 179');
  });
});

describe('the 3-band card: the context row hosts the chip and the region control (spec #3285)', () => {
  it('keeps the chip and the region toggle on the SAME first band', () => {
    const { getByTestId, root } = renderComposer();
    const chip = getByTestId(COMPANION_COMPOSER_TARGET_TESTID);
    const toggle = getByTestId(COMPANION_COMPOSER_REGION_TESTID);
    // Same parent ⇒ same row; the region control now sits beside the chip.
    expect(chip.parentElement).toBe(toggle.parentElement);
    // The context row is the card's FIRST band (DOM order: context → input → order).
    expect(root.firstElementChild).toBe(chip.parentElement);
  });

  it('charges the always-present context row even with no target (same band count)', () => {
    // The defect world this rejects: the context row is painted AND charged only
    // when a target resolves, so a NO_TARGET card lays out one band shorter. The
    // row is charged unconditionally ⇒ the two cards render the SAME band count
    // (jsdom cannot read the Chakra-applied height, so the rendered STRUCTURE is
    // the oracle; `composerBoxHeight` proves a present band adds its row + gap).
    const targeted = renderComposer(); // default TARGET
    const targetedBands = targeted.root.children.length;
    expect(targetedBands).toBe(2); // context + input, no order row
    cleanup();
    const untargeted = renderComposer({ target: NO_TARGET });
    expect(untargeted.root.children.length).toBe(targetedBands);
    expect(untargeted.root.firstElementChild).toBe(
      untargeted.getByTestId(COMPANION_COMPOSER_TARGET_TESTID).parentElement,
    );
  });
});

describe('the context row is charged into the card height (Q23 / G-253)', () => {
  it('charges one row + one gap for the subject row', () => {
    const without = composerBoxHeight({ textHeight: 32, hasSubjectRow: false, hasTicker: false });
    const withRow = composerBoxHeight({ textHeight: 32, hasSubjectRow: true, hasTicker: false });

    // A row painted but not charged makes this delta 0 — the exact defect that
    // lays the card out shorter than its content and lets it cover Fredo.
    expect(withRow - without).toBe(ORDER_TICKER_ROW_H + 4);
  });

  it('charges one row + one gap per present extra row, in every combination', () => {
    const base = composerBoxHeight({ textHeight: 32, hasSubjectRow: false, hasTicker: false });
    expect(base).toBe(32 + 4 * 2);
    expect(composerBoxHeight({ textHeight: 32, hasSubjectRow: false, hasTicker: true })).toBe(
      base + ORDER_TICKER_ROW_H + 4,
    );
    expect(composerBoxHeight({ textHeight: 32, hasSubjectRow: true, hasTicker: true })).toBe(
      base + 2 * (ORDER_TICKER_ROW_H + 4),
    );
  });

  it('grows with the field text — the rows are additive, not a ceiling', () => {
    const short = composerBoxHeight({ textHeight: 32, hasSubjectRow: true, hasTicker: false });
    const tall = composerBoxHeight({ textHeight: 60, hasSubjectRow: true, hasTicker: false });
    expect(tall - short).toBe(28);
  });
});

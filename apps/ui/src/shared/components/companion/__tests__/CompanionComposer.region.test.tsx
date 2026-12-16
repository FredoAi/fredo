/**
 * Spec #3465 ST-3 — the CLEAN teleported composer: ABSENCE suite (re-cuts the
 * #3246 region-affordance suite).
 *
 * What this suite binds (AC2):
 *
 *   1. the retired context-row controls are ABSENT from the DOM — never
 *      rendered-but-disabled: no target chip, no bound-scope badge, no region
 *      toggle, no attached-area badge, no Clear control;
 *   2. the retired hooks are ABSENT from the root (`data-region-scope`,
 *      `data-region-rect`, `data-companion-bound-hosting`) and no removed copy
 *      (`for <app>`, `bound to <app>`, `No app in front of Fredo`,
 *      `Point at an area`) appears in the visible text;
 *   3. a positive non-vacuity control: the retained controls (input, Send,
 *      Close) render, in the retained DOM order, with the conditional ticker,
 *      and `composerBoxHeight` derives from the field + ticker only (the retired
 *      context term is gone: resting 64 px, 92 px with a ticker).
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  COMPANION_COMPOSER_DISMISS_TESTID,
  COMPANION_COMPOSER_INPUT_TESTID,
  COMPANION_COMPOSER_SUBMIT_TESTID,
  COMPANION_COMPOSER_TESTID,
  CompanionComposer,
  composerBoxHeight,
} from '@/shared/components/companion/CompanionComposer';
import { ORDER_TICKER_ROW_H } from '@/shared/components/companion/replySurfaceLayout';
import type { CompanionTurnTarget } from '@/shared/companion/composerTarget';
import type { OrderFlight } from '@/shared/order/orderFlight';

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

const TICKER: OrderFlight = {
  orderId: 'order-3465',
  appId: 'wireframe',
  appName: 'Wireframe',
  placementId: '',
  state: 'running',
  text: '',
  seq: 1,
};

interface RenderOptions {
  readonly target?: CompanionTurnTarget;
  readonly orderFlight?: OrderFlight | null;
}

function renderComposer(options: RenderOptions = {}) {
  const view = renderWithChakra(
    <CompanionComposer
      surface="overlay"
      focusNonce={0}
      avatarRect={{ left: 400, top: 400, right: 480, bottom: 480, width: 80, height: 80 }}
      avoidRect={null}
      viewport={{ width: 1024, height: 768 }}
      target={options.target ?? TARGET}
      onSubmit={vi.fn()}
      onDismiss={vi.fn()}
      orderFlight={options.orderFlight ?? null}
    />,
  );
  const root = view.getByTestId(COMPANION_COMPOSER_TESTID);
  return { ...view, root };
}

/** Every `data-testid` in the composer subtree (root excluded). */
function testIds(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-testid]'))
    .map((el) => el.getAttribute('data-testid') ?? '')
    .sort();
}

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the clean composer renders NO retired context-row control (AC2 / #3465 ST-3)', () => {
  it('exposes only the retained controls, for a target AND with no target', () => {
    const targeted = renderComposer();
    expect(testIds(targeted.root)).toEqual(
      [
        COMPANION_COMPOSER_INPUT_TESTID,
        COMPANION_COMPOSER_SUBMIT_TESTID,
        COMPANION_COMPOSER_DISMISS_TESTID,
      ].sort(),
    );
    cleanup();

    const untargeted = renderComposer({ target: NO_TARGET });
    expect(testIds(untargeted.root)).toEqual(
      [
        COMPANION_COMPOSER_INPUT_TESTID,
        COMPANION_COMPOSER_SUBMIT_TESTID,
        COMPANION_COMPOSER_DISMISS_TESTID,
      ].sort(),
    );
  });

  it('carries none of the retired root hooks', () => {
    const { root } = renderComposer();
    const attributes = Array.from(root.attributes).map((attr) => attr.name);
    expect(attributes.some((name) => name.startsWith('data-region'))).toBe(false);
    expect(attributes.some((name) => name.startsWith('data-companion-bound'))).toBe(false);
    // The retained root hooks are still present (non-vacuity control).
    expect(root.getAttribute('data-composer-placement')).toBe('below');
    expect(Number(root.getAttribute('data-composer-clearance'))).toBeGreaterThanOrEqual(14);
    expect(root.getAttribute('data-composer-box')).toBe('400x64');
    expect(root.getAttribute('data-composer-surface')).toBe('overlay');
    expect(root.getAttribute('data-order-capture')).toBe('idle');
  });

  it('renders none of the removed claim/context text', () => {
    for (const options of [{}, { target: NO_TARGET }]) {
      const { root } = renderComposer(options);
      const text = root.textContent ?? '';
      expect(text).not.toMatch(/\bfor /);
      expect(text).not.toMatch(/bound to /i);
      expect(text).not.toContain('No app in front of Fredo');
      expect(text).not.toContain('Point at an area');
      expect(text.trim()).toBe('');
      cleanup();
    }
  });

  it('keeps the retained DOM order: input row (textarea → Send → Close), then the ticker', () => {
    const { root, getByTestId } = renderComposer({ orderFlight: TICKER });
    expect(root.children).toHaveLength(2);
    const inputRow = root.children[0] as HTMLElement;
    const tickerRow = root.children[1] as HTMLElement;
    const input = getByTestId(COMPANION_COMPOSER_INPUT_TESTID);
    const send = getByTestId(COMPANION_COMPOSER_SUBMIT_TESTID);
    const close = getByTestId(COMPANION_COMPOSER_DISMISS_TESTID);
    expect(inputRow).toContainElement(input);
    expect(inputRow).toContainElement(send);
    expect(inputRow).toContainElement(close);
    // Siblings in the input row, in focus/DOM order textarea → Send → Close.
    const order = Array.from(inputRow.querySelectorAll<HTMLElement>('textarea, button'));
    expect(order).toEqual([input, send, close]);
    expect(tickerRow).not.toBe(inputRow);
  });
});

describe('composerBoxHeight derives from the field + ticker only (the retired row is not charged)', () => {
  it('resting = textHeight + padding; one row + one gap for the ticker', () => {
    const resting = composerBoxHeight({ textHeight: 32, hasTicker: false });
    expect(resting).toBe(32 + 4 * 2);
    const withTicker = composerBoxHeight({ textHeight: 32, hasTicker: true });
    expect(withTicker).toBe(resting + ORDER_TICKER_ROW_H + 4);
  });

  it('grows with the field text — the ticker row is additive, not a ceiling', () => {
    const short = composerBoxHeight({ textHeight: 32, hasTicker: true });
    const tall = composerBoxHeight({ textHeight: 60, hasTicker: true });
    expect(tall - short).toBe(28);
  });

  it('the rendered resting box is 400x64 and 400x92 with a ticker', () => {
    const resting = renderComposer();
    expect(resting.root.getAttribute('data-composer-box')).toBe('400x64');
    cleanup();
    const ticked = renderComposer({ orderFlight: TICKER });
    expect(ticked.root.getAttribute('data-composer-box')).toBe('400x92');
  });
});

/**
 * Spec #3383 ST-3R-12 — the LIVE-stamp pin for the composer's reported box.
 *
 * The box the overlay reports is `data-composer-box`, stamped from the composer's
 * CURRENT `textHeight`. A pin that feeds precomputed box-model constants cannot
 * see the defect this row exists for: at the overlay's 96 × 96 floor the card is
 * width-clamped to ~80 px, which starves the field to a near-zero content box;
 * its `overflow-wrap: break-word` then stacks the placeholder one character per
 * line and `scrollHeight` latches to the cap — so the stamp reported the LATCHED
 * `400x188` (box beyond the host's ceiling) with an EMPTY field.
 *
 * This pin mounts the REAL `CompanionComposer` and reads the stamp, with an
 * `HTMLTextAreaElement.prototype.scrollHeight` oracle that models the browser in
 * jsdom: (i) the starved-width placeholder stack (far above the cap) whenever the
 * composer card's applied width is below `COMPOSER_W`, and (ii) the intrinsic
 * content height at the requested width, under the browser's
 * `max(clientHeight, intrinsic)` floor while a height clamp is applied.
 *
 * Rows (Spec #3465 ST-3 re-cut — the retired context row is no longer charged,
 * so the resting box is 64 px and a ticker adds one 24 px row + 4 px gap):
 *   (a) at the 96 × 96 stacked floor the stamp is `400x64` — RED on the pre-fix
 *       tree (`400x188`);
 *   (b) at the 416 × 174 composer-only box it stays `400x64`;
 *   (c) a long value stamps `400x160` — the non-vacuity control (growth works);
 *   (d) with an order flight present the resting stamp is `400x92` — the ticker
 *       row is still charged.
 *
 * It pins the composer's REQUESTED box; it is NOT evidence for a focus indicator
 * or a control's rendered size (those remain QA-owned suite gaps).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  COMPANION_COMPOSER_INPUT_TESTID,
  COMPANION_COMPOSER_TESTID,
  CompanionComposer,
} from '@/shared/components/companion/CompanionComposer';
import { COMPOSER_W } from '@/shared/components/companion/replySurfaceLayout';
import type { CompanionTurnTarget } from '@/shared/companion/composerTarget';
import type { OrderFlight } from '@/shared/order/orderFlight';

const TARGET: CompanionTurnTarget = {
  appId: 'wireframe',
  appName: 'Wireframe',
  grounding: null,
  explicit: false,
};

/** A running order flight — the ticker's own row must still be charged. */
const TICKER: OrderFlight = {
  orderId: 'order-qa3383',
  appId: 'wireframe',
  appName: 'Wireframe',
  placementId: '',
  state: 'running',
  text: '',
  seq: 1,
};

/** The long-value intrinsic height (above the composer's auto-grow cap). */
const LONG_INTRINSIC = 152;
/** The empty-value intrinsic content height. */
const EMPTY_INTRINSIC = 30;
/** The starved-width placeholder stack: one character per line, far above the cap. */
const STARVED_STACK = 450;

/**
 * Install the `scrollHeight` oracle (removed in `afterEach`). It branches on the
 * composer CARD's applied width during the read — the discrimination the plan
 * names: a build that reads the intrinsic height at both widths would not show
 * the latch, so the oracle must see the width release itself.
 */
function installScrollHeightOracle(): void {
  Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLTextAreaElement) {
      const card = this.closest<HTMLElement>(
        `[data-testid="${COMPANION_COMPOSER_TESTID}"]`,
      );
      const releasedWidth = Number.parseFloat(card?.style.width ?? '');
      const widthReleased =
        Number.isFinite(releasedWidth) && releasedWidth >= COMPOSER_W;
      if (!widthReleased) {
        // The card is width-clamped: the field is starved and the placeholder
        // stacks one character per line (the launcher's documented mechanism).
        return STARVED_STACK;
      }
      const intrinsic =
        this.value.trim().length > 40 ? LONG_INTRINSIC : EMPTY_INTRINSIC;
      // The browser's scroll floor: `max(clientHeight, intrinsic)`. While the
      // component releases the height for its read (`height: auto`) there is no
      // applied height, so the intrinsic is reported as-is.
      const appliedHeight = Number.parseFloat(this.style.height);
      return Number.isFinite(appliedHeight)
        ? Math.max(appliedHeight, intrinsic)
        : intrinsic;
    },
  });
}

function setViewport(width: number, height: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: height });
}

function renderComposer(over: { orderFlight?: OrderFlight | null } = {}) {
  return renderWithChakra(
    <CompanionComposer
      surface="overlay"
      focusNonce={0}
      avatarRect={{ left: 8, top: 8, right: 88, bottom: 88, width: 80, height: 80 }}
      avoidRect={null}
      viewport={{ width: window.innerWidth, height: window.innerHeight }}
      target={TARGET}
      onSubmit={vi.fn()}
      onDismiss={vi.fn()}
      orderFlight={over.orderFlight ?? null}
    />,
  );
}

const stamp = (card: HTMLElement): string | null => card.getAttribute('data-composer-box');

beforeEach(() => {
  installScrollHeightOracle();
  setViewport(96, 96);
});

afterEach(() => {
  cleanup();
  // Restore the inherited jsdom property (the oracle shadowed it on the subclass).
  delete (HTMLTextAreaElement.prototype as unknown as Record<string, unknown>).scrollHeight;
  vi.restoreAllMocks();
});

describe('composer requested-box stamp at the overlay floor (Spec #3383 ST-3R-12)', () => {
  it('(a) at a 96 × 96 viewport the stamp is the RESTING box, never the latched cap', async () => {
    setViewport(96, 96);
    const { getByTestId } = renderComposer();
    const card = getByTestId(COMPANION_COMPOSER_TESTID);

    await waitFor(() => expect(stamp(card)).toBe('400x64'));
    // The pre-fix tree stamped `400x188` here (the starved-width latch).
    expect(stamp(card)).not.toBe('400x188');
  });

  it('(b) at a 416 × 174 viewport (composer-only stacked box) it stays the resting box', async () => {
    setViewport(416, 174);
    const { getByTestId } = renderComposer();
    const card = getByTestId(COMPANION_COMPOSER_TESTID);

    await waitFor(() => expect(stamp(card)).toBe('400x64'));
  });

  it('(c) a long value still GROWS the field (the non-vacuity control)', async () => {
    setViewport(96, 96);
    const { getByTestId } = renderComposer();
    const card = getByTestId(COMPANION_COMPOSER_TESTID);
    await waitFor(() => expect(stamp(card)).toBe('400x64'));

    fireEvent.change(getByTestId(COMPANION_COMPOSER_INPUT_TESTID), {
      target: { value: 'x'.repeat(120) },
    });

    await waitFor(() => expect(stamp(card)).toBe('400x160'));
  });

  it('(d) an order flight still charges the ticker row', async () => {
    setViewport(96, 96);
    const { getByTestId } = renderComposer({ orderFlight: TICKER });
    const card = getByTestId(COMPANION_COMPOSER_TESTID);

    await waitFor(() => expect(stamp(card)).toBe('400x92'));
  });
});

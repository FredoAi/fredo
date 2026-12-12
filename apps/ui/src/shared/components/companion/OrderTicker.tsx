/**
 * Spec #3243 ST-8 — the ONE order ticker, extracted in spec #3295 (R2-C).
 *
 * It is the durable RECORD of an order — the answer for a user who looks back
 * after moving to another app — never a notification. It is STATIC text in the
 * accessibility tree: making it a live region "so the states are easy to
 * observe" would announce on every state change, which is exactly the defect
 * AC-3 forbids (the ONE polite region stays `CompanionEntity`'s).
 *
 * # Why it is its own component (#3295 R2-C / F-13)
 *
 * The ticker used to be an inline block inside `CompanionComposer`, and the
 * composer mounts ONLY on the away overlay (`CompanionEntity` renders it behind
 * `surface === 'overlay'`). The platform-default shape is the in-window SEAT,
 * so the row's named durable surface did not exist where most users are: a
 * refusal left its flight state in the store and nothing on screen. The
 * vocabulary and the markup therefore live HERE and both surfaces mount them —
 * the composer's in-card row and the seat's record line are one component, one
 * set of literals, one layout (the composer's card-height arithmetic in
 * `composerBoxHeight` still charges `ORDER_TICKER_ROW_H` for this row).
 *
 * The constants are re-exported from `CompanionComposer` so every existing
 * importer and every row's literal stays valid — there is no second copy of the
 * `data-order-*` vocabulary anywhere.
 */

import React from 'react';
import { Box, Text, chakra } from '@chakra-ui/react';

import { ORDER_TICKER_ROW_H, REPLY_MARGIN } from './replySurfaceLayout';
import type { ReplyAvatarRect } from './replySurfaceLayout';
import type { OrderFlight } from '../../order/orderFlight';

/**
 * The ticker ROW root. It is STATIC text in the accessibility tree, never a live
 * region: its appearance is not an announcement. Making it live "so the states
 * are easy to observe" would violate AC-3 on its own — the ONE polite region
 * stays `CompanionEntity`'s, and this row is the durable *record* of an order
 * (recognition over recall), not a notification.
 */
export const ORDER_TICKER_TESTID = 'fredo-order-ticker';
/**
 * The `data-order-state` attribute: the published states, read without parsing
 * prose — `running`, `needs-confirmation`, `done`, `failed`, `refused`, and
 * `needs-clarification` (Spec #3245 ST-2: the ask — Fredo asked which action was
 * meant and is waiting for the answer; the row text is the QUESTION itself, never
 * the `Working in <App>…` fallback, which would claim work while Fredo waits).
 */
export const ORDER_TICKER_STATE_ATTR = 'data-order-state';
/**
 * The app the ORDER runs in — the app resolved at SUBMIT, NOT the app the user
 * is in now. After a move the target chip names the new app while this keeps
 * naming the original one: two claims, one subject each (G-475b).
 */
export const ORDER_TICKER_TARGET_APP_ATTR = 'data-order-target-app';
/** The Undo control. REMOVED from the tree when its record is gone — never disabled. */
export const ORDER_UNDO_TESTID = 'fredo-order-undo';
/**
 * Spec #3295 R2-C — the in-window SEAT's anchor for the ticker row.
 *
 * The seat mounts the ticker as a sibling of the reply wrapper (never inside it:
 * that wrapper is `aria-hidden` while no reply is on screen, so a record nested
 * there would be invisible to assistive tech), pinned BESIDE the avatar. The
 * anchor is a separate node so the component itself stays layout-identical at
 * both seats and the placement decision lives where the seat geometry does.
 */
export const ORDER_TICKER_SEAT_ANCHOR_TESTID = 'fredo-order-ticker-seat';

/**
 * Spec #3295 R3-C (F-13) — the SEAT anchor's gap (px) between the ticker row's
 * right edge and the avatar's box.
 *
 * EXTRACTED, not changed: the shipped anchor pinned `right: calc(100% + 12px)`
 * inside the 160 px seat slot, so the painted distance is identical. It is a
 * NUMBER here because the R3-C anchor is portalled (see `CompanionEntity`), and a
 * portal has no seat-slot containing block for a percentage to resolve against —
 * the placement is numbers derived from `avatarRect`.
 */
export const ORDER_TICKER_SEAT_GAP = 12;

/**
 * The seat ticker row's width (px) — the shipped `width: '240px'` on the anchor,
 * named because `seatTickerRect` needs it as a NUMBER to clamp with.
 */
export const ORDER_TICKER_SEAT_WIDTH = 240;

/**
 * Spec #3295 R3-C (F-13) — the seat ticker's LAYER.
 *
 * The seat ticker is a durable RECORD, not decoration: AC3/AC4 require a refusal
 * to be user-observable in the platform-default shape, which is an app frame OPEN
 * over the desktop. Round 2 left the anchor at `z-index: auto` inside `Home.tsx`'s
 * transformed desktop box (`style={{ transform: 'translateZ(0)' }}`, Home.tsx:282)
 * — the SAME stacking context that holds the window frames (`windowStore` assigns
 * them 1..N) — so a maximised frame painted straight over it.
 *
 * 1300 is read from the tree, never chosen by taste: frames sit at 1..N
 * (`windowStore.ts:22,108-110`), the launcher chrome overlay is 1200
 * (`LauncherChrome.tsx:304`), the composer card is 103/120
 * (`CompanionComposer.tsx:966`), and the confirmation dialog is Chakra's `modal`
 * step (`OrderConfirmation.tsx:334`). The contract is
 * **`max(frameZ) < 1300 < dialogZ`** — above every window frame, still below the
 * dialog that must cover the record.
 *
 * `banner` is explicitly NOT the answer: it is the 1200 step and would TIE with
 * the launcher chrome overlay, leaving the paint order to DOM position.
 */
export const ORDER_TICKER_SEAT_Z = 1300;

/** The viewport `seatTickerRect` clamps into (CSS px). */
export interface OrderTickerViewport {
  readonly width: number;
  readonly height: number;
}

/**
 * Spec #3295 R3-C (F-13) — the seat anchor's VIEWPORT placement, pure.
 *
 * A portal loses the CSS containing block, so the shipped
 * `right: calc(100% + 12px)` cannot survive the move: with `position: fixed` that
 * percentage resolves against the viewport, not the avatar. The replacement input
 * is the entity's own `avatarRect` — a viewport LAYOUT rect derived from the
 * offset chain (transform-immune) and already the value `SpeechBubble` consumes —
 * so there is no second measurement and no second source of truth. This function
 * is the ONE copy of the arithmetic, so the component and its unit legs cannot
 * disagree.
 *
 * The side stays LEFT by decision: the whole band directly ABOVE the avatar
 * belongs to the speech bubble (`SEAT_SIDES` is `['above','right','left']` and the
 * seat passes `allowBelow: false`), so `left` is the side the record can take. A
 * seat near the viewport's left edge is CLAMPED, never flipped — a flip would move
 * the record into the bubble's band.
 *
 * Both axes are clamped inside `REPLY_MARGIN` (8, the shipped viewport inset —
 * reused, never re-invented). When the viewport is narrower/shorter than the row
 * plus both insets, the LEADING inset wins (`Math.max` outside) so the row keeps
 * its left/top edge on screen instead of being pushed off it.
 */
export function seatTickerRect(
  avatarRect: ReplyAvatarRect,
  viewport: OrderTickerViewport,
  width: number = ORDER_TICKER_SEAT_WIDTH,
  rowH: number = ORDER_TICKER_ROW_H,
): { left: number; top: number } {
  const clampIn = (value: number, max: number): number =>
    Math.max(REPLY_MARGIN, Math.min(value, max));

  return {
    left: clampIn(
      avatarRect.left - ORDER_TICKER_SEAT_GAP - width,
      viewport.width - width - REPLY_MARGIN,
    ),
    top: clampIn(
      avatarRect.top + avatarRect.height / 2 - rowH / 2,
      viewport.height - rowH - REPLY_MARGIN,
    ),
  };
}

/** `Undo <label>` — the control's own name, bound to the record's label. */
export function orderUndoLabel(actionLabel: string): string {
  return `Undo ${actionLabel}`;
}

/** The order ticker's own copy for the `running` state (see `orderReply.ts` for the rest). */
export const ORDER_TICKER_WORKING_COPY = 'Working in {app}…';

/** Format the running ticker text with the ORIGINAL app's name. */
export function orderTickerWorkingText(appName: string): string {
  return ORDER_TICKER_WORKING_COPY.replace('{app}', appName);
}

export interface OrderTickerProps {
  /** The in-flight record to render. The ticker renders it; it does not own it. */
  readonly orderFlight: OrderFlight;
  /** The newest undo record's label, for the control's accessible name. */
  readonly undoLabel?: string | null;
  /** Activate the Undo control (the caller owns the execution + its copy). */
  readonly onUndoOrder?: () => void;
}

/**
 * The order ticker ROW. Layout-identical at both seats: a 24 px, full-width,
 * one-clamped-row line at 11 px `fg.muted`, carrying the FULL sentence in the
 * text node (CSS `lineClamp` clips paint, never the accessible name) and the
 * same full sentence in `title` for the sighted hover.
 */
export const OrderTicker: React.FC<OrderTickerProps> = ({ orderFlight, undoLabel, onUndoOrder }) => {
  const line =
    orderFlight.text !== '' ? orderFlight.text : orderTickerWorkingText(orderFlight.appName);

  return (
    <Box
      data-testid={ORDER_TICKER_TESTID}
      {...{ [ORDER_TICKER_STATE_ATTR]: orderFlight.state }}
      {...{ [ORDER_TICKER_TARGET_APP_ATTR]: orderFlight.appId }}
      display="flex"
      alignItems="center"
      gap="1"
      height={`${ORDER_TICKER_ROW_H}px`}
      minWidth={0}
    >
      <Text
        flex="1"
        minWidth={0}
        color="fg.muted"
        fontSize="11px"
        lineHeight={`${ORDER_TICKER_ROW_H}px`}
        lineClamp={1}
        // The sighted hover fallback; the accessible text is the full node.
        title={line}
      >
        {line}
      </Text>
      {/* The Undo control is REMOVED from the tree once its record is gone —
          never left rendered-but-disabled, which would be a dead control. */}
      {orderFlight.state === 'done' && undoLabel !== undefined && undoLabel !== null && onUndoOrder !== undefined && (
        <chakra.button
          type="button"
          data-testid={ORDER_UNDO_TESTID}
          aria-label={orderUndoLabel(undoLabel)}
          onClick={onUndoOrder}
          flexShrink={0}
          px="2"
          height="24px"
          borderRadius="sm"
          fontSize="11px"
          color="fg.muted"
          bg="transparent"
          cursor="pointer"
          _hover={{ bg: 'bg.hover', color: 'fg.default' }}
          _focusVisible={{ outline: '2px solid', outlineColor: 'accent.focusRing', outlineOffset: '2px' }}
        >
          Undo
        </chakra.button>
      )}
    </Box>
  );
};

OrderTicker.displayName = 'OrderTicker';

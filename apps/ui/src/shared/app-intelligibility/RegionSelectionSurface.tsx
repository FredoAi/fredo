/**
 * Spec #3246 C3 — the point-at-a-region surface: the gesture that makes a
 * rectangle of the PLACED APP the subject of the next order (AC1).
 *
 * # What this is, and what it is not
 *
 * A transient, `position: fixed` layer clipped to the placed app's own frame
 * (`[data-fredo-app-id]` root's `getBoundingClientRect()`, viewport CSS px — the
 * same space `ScreenOutlineNode.bbox` (`screenOutline.ts:51-62`) uses; the
 * projector that owns it is RETAINED by spec #3290 as the region leg). It owns
 * the POINTER GESTURE only:
 *
 *   - drag a rectangle (live-clamped to the frame, so a selection can never
 *     describe coordinates outside the app — the affirmative half of AC3);
 *   - commit on release, REFUSING a refusable selection at commit
 *     (`classifyRegionCapture`, UI/UX D-2) so no typed instruction is destroyed
 *     by a submit-time refusal;
 *   - Escape cancels from this surface's OWN focused handler.
 *
 * It is NOT a key surface: no document/window keydown listener, no new platform
 * chord, and no keyboard rectangle builder (a declared limitation, disclosed by
 * the instruction text). It is NOT a second source of truth for "which area":
 * while an area is attached the surface renders it, and it unmounts when the
 * attachment ends — exactly one lifetime.
 *
 * # Why the frame is the geometry source
 *
 * The rect being drawn is a rect OF THE PLACED APP. Measuring the app root is
 * what anchors the region to the app rather than to the viewport/window origin
 * (R-3.1), and re-measuring on window resize AND on the frame's own resize means
 * a moved app cannot leave a rect describing where it used to be.
 *
 * # Tokens only
 *
 * The wash is `overlay.scrim` (a theme token mapped to `--overlay-bg`), the rect
 * and its corner ticks are `accent.strong`, the label is `bg.surface` /
 * `fg.default` / `accent.border`. The outside-of-rect dim is the theme's own
 * scrim via a 9999 px shadow spread — no literal `rgba()`, no alpha-append onto
 * a `var()` (invalid CSS), and a user accent/theme change re-tints every layer.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text } from '@chakra-ui/react';

import { findInWindowAppRoot } from './screenContext';
import {
  REGION_SELECTION_INSTRUCTION,
  regionSelectionLabel,
  regionTooSmallReply,
  regionUnavailableReply,
  regionUnsupportedReply,
} from './regionCopy';
import {
  classifyRegionCapture,
  clampRegionToFrame,
  type DOMRectLike,
  type DragRect,
  type ScreenRegion,
} from './regionSelection';
import { locateAppDescriptionSource } from './description';

/** The surface root — the ONE QA hook for the overlaid selection. */
export const REGION_SELECTION_OVERLAY_TESTID = 'fredo-region-selection-overlay';
/**
 * The surface's structural state (`selecting` | `selected` | `refused`). ALWAYS
 * present while the surface is mounted, so "the gesture is armed" is readable
 * without parsing pixels.
 */
export const REGION_SELECTION_ATTR = 'data-region-selection';
/** The visually-hidden instruction the root's `aria-describedby` points at. */
export const REGION_SELECTION_INSTRUCTION_ID = 'fredo-region-selection-instruction';
/** The 2 px rect that marks the enclosed area (SIZE is the assertion surface). */
export const REGION_SELECTION_RECT_TESTID = 'fredo-region-selection-rect';

/** Below the composer (103 at the overlay seat) and above app content. */
const REGION_SELECTION_Z_INDEX = 90;
/** The corner ticks' side, in px — a second channel beside the 2 px boundary. */
const TICK_SIZE_PX = 6;
/** The label's own height, used to decide inside/outside placement. */
const LABEL_HEIGHT_PX = 20;

export type RegionSelectionState = 'selecting' | 'selected' | 'refused';

export interface RegionSelectionSurfaceProps {
  /** The placed app whose frame this surface covers. */
  readonly appId: string;
  /** Its display name — the label names the app the area belongs to (AC3). */
  readonly appName: string;
  /**
   * `selecting` while the gesture is armed; `selected` while it merely renders
   * the ATTACHED region (no pointer interaction — the frame is the persistent
   * subject indicator).
   */
  readonly mode: 'selecting' | 'selected';
  /** The attached region (CSS px, viewport-relative) — present iff `selected`. */
  readonly region?: ScreenRegion;
  /** A valid selection was released: commit it as the turn's subject. */
  readonly onCommit: (region: ScreenRegion) => void;
  /** Escape / re-press: leave point mode. The attached area is UNCHANGED. */
  readonly onCancel: () => void;
  /** The released rectangle was degenerate: refuse visibly, stay armed. */
  readonly onTooSmall: () => void;
  /**
   * The released selection was refusable (`separateWebview` / `notMounted` /
   * `notFrontmost`): the caller renders this typed sentence on the reply
   * surface. No region is committed.
   */
  readonly onUnavailable: (copy: string) => void;
}

/** Measure the placed app's frame, in viewport CSS px. `null` when unmounted. */
function measureFrame(appId: string): DOMRectLike | null {
  const root = findInWindowAppRoot(appId);
  if (root === null) return null;
  const rect = root.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

export function RegionSelectionSurface(props: RegionSelectionSurfaceProps): React.ReactElement | null {
  const { appId, appName, mode, region, onCommit, onCancel, onTooSmall, onUnavailable } = props;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ readonly x: number; readonly y: number } | null>(null);
  const [frame, setFrame] = useState<DOMRectLike | null>(() => measureFrame(appId));
  const [drag, setDrag] = useState<DragRect | null>(null);
  const [refused, setRefused] = useState(false);

  // The frame is the geometry source of truth (R-3.1): re-measure when the
  // window changes shape AND when the app frame itself moves/resizes, so a rect
  // can never describe where the app used to be.
  useEffect(() => {
    const measure = () => setFrame(measureFrame(appId));
    measure();
    window.addEventListener('resize', measure);
    const root = findInWindowAppRoot(appId);
    const observer = new ResizeObserver(() => measure());
    if (root !== null) observer.observe(root);
    return () => {
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [appId]);

  // The gesture owns the keyboard while it is armed: Escape must reach THIS
  // surface's handler, which is why focus moves here on entry (§4).
  useEffect(() => {
    if (mode !== 'selecting') return;
    setRefused(false);
    setDrag(null);
    rootRef.current?.focus();
  }, [mode]);

  const painted = useMemo<ScreenRegion | null>(() => {
    if (mode === 'selected' && region !== undefined) return region;
    if (drag === null || frame === null) return null;
    return clampRegionToFrame(frame, drag);
  }, [mode, region, drag, frame]);

  const endPointerCapture = useCallback((pointerId: number | undefined) => {
    const element = rootRef.current;
    if (element === null || pointerId === undefined) return;
    if (typeof element.releasePointerCapture !== 'function') return;
    try {
      element.releasePointerCapture(pointerId);
    } catch {
      // The capture was already released (or never taken) — a lost pointer is
      // not a failure of the gesture.
    }
  }, []);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (mode !== 'selecting' || frame === null) return;
      event.preventDefault();
      dragStartRef.current = { x: event.clientX, y: event.clientY };
      setRefused(false);
      setDrag({
        startX: event.clientX,
        startY: event.clientY,
        endX: event.clientX,
        endY: event.clientY,
      });
      const element = rootRef.current;
      if (element !== null && typeof element.setPointerCapture === 'function') {
        try {
          element.setPointerCapture(event.pointerId);
        } catch {
          // jsdom has no capture; the handlers still receive the moves.
        }
      }
    },
    [mode, frame],
  );

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const start = dragStartRef.current;
    if (start === null) return;
    setDrag({ startX: start.x, startY: start.y, endX: event.clientX, endY: event.clientY });
  }, []);

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const start = dragStartRef.current;
      if (start === null) return;
      dragStartRef.current = null;
      endPointerCapture(event.pointerId);
      if (frame === null) {
        setDrag(null);
        return;
      }
      const candidate = clampRegionToFrame(frame, {
        startX: start.x,
        startY: start.y,
        endX: event.clientX,
        endY: event.clientY,
      });
      setDrag(null);
      if (candidate === null) {
        // UI/UX state 5 — refused VISIBLY, the mode stays armed so the next drag
        // retries, and nothing is committed.
        setRefused(true);
        onTooSmall();
        return;
      }
      // UI/UX D-2 — the commit-time refusal (the brace). The environment is read
      // HERE and injected into the pure classifier, exactly as the submit-time
      // belt does in `buildTurnScreenContext`.
      const refusal = classifyRegionCapture(candidate, {
        origin: locateAppDescriptionSource(appId)?.origin === 'installed' ? 'installed' : 'built-in',
        // The frame exists (we are mounted over it), so the app IS mounted here.
        mounted: true,
        webviewFocused: typeof document === 'undefined' ? false : document.hasFocus(),
      });
      if (refusal !== null) {
        setRefused(false);
        onUnavailable(
          refusal === 'separateWebview'
            ? regionUnsupportedReply(appName)
            : regionUnavailableReply(appName),
        );
        return;
      }
      setRefused(false);
      onCommit(candidate);
    },
    [appId, appName, endPointerCapture, frame, onCommit, onTooSmall, onUnavailable],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Escape') return;
      if (mode !== 'selecting') return;
      // The surface's OWN focused handler — never a document-level listener. The
      // second Escape then reaches the field and closes the composer as shipped.
      event.preventDefault();
      endPointerCapture(undefined);
      dragStartRef.current = null;
      setDrag(null);
      setRefused(false);
      onCancel();
    },
    [endPointerCapture, mode, onCancel],
  );

  if (frame === null) return null;

  const state: RegionSelectionState =
    mode === 'selected' ? 'selected' : refused ? 'refused' : 'selecting';

  const labelText = refused
    ? regionTooSmallReply()
    : painted === null
      ? ''
      : regionSelectionLabel(appName, painted.width, painted.height);

  // The rect's box, relative to the surface root (which sits ON the frame).
  const rectBox =
    painted === null
      ? null
      : {
          left: painted.x - frame.left,
          top: painted.y - frame.top,
          width: painted.width,
          height: painted.height,
        };

  // The label rides 2 px outside the rect's top-left, flipping INSIDE when there
  // is less than one label of headroom above it (§3).
  const labelAbove = rectBox !== null && rectBox.top >= LABEL_HEIGHT_PX + 2;
  const labelTop = rectBox === null ? 0 : labelAbove ? rectBox.top - LABEL_HEIGHT_PX - 2 : rectBox.top + 2;

  const interactive = mode === 'selecting';

  return (
    <Box
      ref={rootRef}
      role="group"
      tabIndex={-1}
      aria-label={`Point at an area in ${appName}`}
      aria-describedby={interactive ? REGION_SELECTION_INSTRUCTION_ID : undefined}
      data-testid={REGION_SELECTION_OVERLAY_TESTID}
      {...{ [REGION_SELECTION_ATTR]: state }}
      position="fixed"
      left={`${frame.left}px`}
      top={`${frame.top}px`}
      width={`${frame.width}px`}
      height={`${frame.height}px`}
      overflow="hidden"
      borderRadius="sm"
      zIndex={REGION_SELECTION_Z_INDEX}
      pointerEvents={interactive ? 'auto' : 'none'}
      // A live crosshair is the ordinary resize affordance for a drag surface.
      cursor={interactive ? 'crosshair' : 'default'}
      outline="none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onKeyDown={handleKeyDown}
    >
      {/* The visually-hidden instruction (a description, never a live region). */}
      <Box
        id={REGION_SELECTION_INSTRUCTION_ID}
        position="absolute"
        width="1px"
        height="1px"
        padding="0"
        margin="-1px"
        overflow="hidden"
        clipPath="inset(50%)"
        whiteSpace="nowrap"
        borderWidth="0"
      >
        {REGION_SELECTION_INSTRUCTION}
      </Box>

      {/* The wash dims everything that is NOT the subject. It is removed once a
          rect exists, because the rect's own shadow spread is the dim then —
          stacking both would double-dim the frame. */}
      {painted === null && (
        <Box position="absolute" inset="0" bg="overlay.scrim" aria-hidden="true" />
      )}

      {rectBox !== null && (
        <>
          <Box
            data-testid={REGION_SELECTION_RECT_TESTID}
            position="absolute"
            left={`${rectBox.left}px`}
            top={`${rectBox.top}px`}
            width={`${rectBox.width}px`}
            height={`${rectBox.height}px`}
            border="2px solid accent.strong"
            // The app shows THROUGH the rect (a filled box would hide the very
            // content the user is choosing); the huge spread dims outside it.
            bg="transparent"
            boxShadow="0 0 0 9999px var(--overlay-bg)"
            borderRadius="2px"
            pointerEvents="none"
            aria-hidden="true"
          />
          {/* Four corner ticks — a second channel for "this is the committed
              rect" (shape + boundary, never colour alone, §8). */}
          {(
            [
              { left: rectBox.left, top: rectBox.top },
              { left: rectBox.left + rectBox.width - TICK_SIZE_PX, top: rectBox.top },
              { left: rectBox.left, top: rectBox.top + rectBox.height - TICK_SIZE_PX },
              {
                left: rectBox.left + rectBox.width - TICK_SIZE_PX,
                top: rectBox.top + rectBox.height - TICK_SIZE_PX,
              },
            ] as const
          ).map((corner, index) => (
            <Box
              key={index}
              position="absolute"
              left={`${corner.left}px`}
              top={`${corner.top}px`}
              width={`${TICK_SIZE_PX}px`}
              height={`${TICK_SIZE_PX}px`}
              bg="accent.strong"
              pointerEvents="none"
              aria-hidden="true"
            />
          ))}
        </>
      )}

      {labelText !== '' && (
        <Text
          position="absolute"
          left={
            rectBox === null
              ? '2px'
              : `${Math.max(2, Math.min(rectBox.left, Math.max(2, frame.width - 2)))}px`
          }
          top={`${Math.max(2, labelTop)}px`}
          px="2"
          py="0"
          height={`${LABEL_HEIGHT_PX}px`}
          display="flex"
          alignItems="center"
          bg="bg.surface"
          color="fg.default"
          border="1px solid"
          borderColor="accent.border"
          borderRadius="sm"
          boxShadow="dialog"
          fontSize="11px"
          lineHeight="16px"
          // The label records the subject; the ONE polite live region announces.
          pointerEvents="none"
          aria-hidden="true"
        >
          {labelText}
        </Text>
      )}
    </Box>
  );
}

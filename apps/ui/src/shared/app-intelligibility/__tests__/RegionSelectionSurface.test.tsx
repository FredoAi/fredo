/**
 * Spec #3246 C3 — the point-at-a-region surface (R-1.5, R-3.1, R-3.2, UI/UX D-2).
 *
 * This suite drives the real component over a synthetic app frame:
 *
 *   1. it mounts ON the placed app's frame (the geometry source, R-3.1) and
 *      publishes its state;
 *   2. a drag paints a clamped rect and the label names the app + live size;
 *   3. a drag that leaves the frame is CLAMPED — the rect can never describe
 *      coordinates outside the app;
 *   4. a degenerate release is REFUSED visibly (`refused`, C-6) with no commit and
 *      the mode stays armed;
 *   5. a release the classifier refuses surfaces the typed copy and commits
 *      NOTHING (UI/UX D-2: the refusal fires at COMMIT, before any typed text is
 *      destroyed);
 *   6. Escape cancels from the surface's own focused handler;
 *   7. a `selected` surface renders the attached rect and takes NO pointer input.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  REGION_SELECTION_ATTR,
  REGION_SELECTION_INSTRUCTION_ID,
  REGION_SELECTION_OVERLAY_TESTID,
  REGION_SELECTION_RECT_TESTID,
  RegionSelectionSurface,
} from '@/shared/app-intelligibility/RegionSelectionSurface';
import { regionTooSmallReply, regionUnavailableReply } from '@/shared/app-intelligibility/regionCopy';

const FRAME = { left: 100, top: 50, width: 200, height: 100 };

/**
 * jsdom has no `PointerEvent`, and the fallback event drops `clientX/Y` — which
 * would silently turn every synthetic drag into a zero-size one (the clamp would
 * refuse it and the suite would "pass" for the wrong reason). A minimal stub
 * built on `MouseEvent` keeps the gesture's real coordinates.
 */
if (typeof (window as unknown as { PointerEvent?: unknown }).PointerEvent === 'undefined') {
  class PointerEventStub extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  Object.defineProperty(window, 'PointerEvent', {
    configurable: true,
    writable: true,
    value: PointerEventStub,
  });
}

function mountAppRoot(appId: string, rect = FRAME): HTMLElement {
  const root = document.createElement('div');
  root.setAttribute('data-fredo-app-id', appId);
  root.getBoundingClientRect = () =>
    ({
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(root);
  return root;
}

interface Harness {
  readonly view: ReturnType<typeof renderWithChakra>;
  readonly root: HTMLElement;
  readonly onCommit: ReturnType<typeof vi.fn>;
  readonly onCancel: ReturnType<typeof vi.fn>;
  readonly onTooSmall: ReturnType<typeof vi.fn>;
  readonly onUnavailable: ReturnType<typeof vi.fn>;
}

function renderSurface(
  overrides: Partial<{
    mode: 'selecting' | 'selected';
    region: { x: number; y: number; width: number; height: number };
    appId: string;
    appName: string;
  }> = {},
): Harness {
  const onCommit = vi.fn();
  const onCancel = vi.fn();
  const onTooSmall = vi.fn();
  const onUnavailable = vi.fn();
  const view = renderWithChakra(
    <RegionSelectionSurface
      appId={overrides.appId ?? 'wireframe'}
      appName={overrides.appName ?? 'Wireframe'}
      mode={overrides.mode ?? 'selecting'}
      {...(overrides.region !== undefined ? { region: overrides.region } : {})}
      onCommit={onCommit}
      onCancel={onCancel}
      onTooSmall={onTooSmall}
      onUnavailable={onUnavailable}
    />,
  );
  const root = view.getByTestId(REGION_SELECTION_OVERLAY_TESTID);
  return { view, root, onCommit, onCancel, onTooSmall, onUnavailable };
}

/** One complete drag gesture, in viewport CSS px. */
function drag(root: HTMLElement, from: [number, number], to: [number, number]): void {
  fireEvent.pointerDown(root, { clientX: from[0], clientY: from[1], pointerId: 1, bubbles: true });
  fireEvent.pointerMove(root, { clientX: to[0], clientY: to[1], pointerId: 1, bubbles: true });
  fireEvent.pointerUp(root, { clientX: to[0], clientY: to[1], pointerId: 1, bubbles: true });
}

/** The drag without the release — the phase where the rect is PAINTED. */
function dragWithoutRelease(root: HTMLElement, from: [number, number], to: [number, number]): void {
  fireEvent.pointerDown(root, { clientX: from[0], clientY: from[1], pointerId: 1, bubbles: true });
  fireEvent.pointerMove(root, { clientX: to[0], clientY: to[1], pointerId: 1, bubbles: true });
}

beforeEach(() => {
  Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true });
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('the surface sits ON the placed app frame (R-3.1)', () => {
  it('measures the app root and publishes `selecting` + the instruction', () => {
    mountAppRoot('wireframe');
    const { root } = renderSurface();

    // The frame is measured, not assumed: the surface exists only because the
    // app root does, and the label names the app whose frame it covers.
    expect(root.getAttribute(REGION_SELECTION_ATTR)).toBe('selecting');
    expect(root.getAttribute('aria-label')).toBe('Point at an area in Wireframe');
    expect(root.getAttribute('aria-describedby')).toBe(REGION_SELECTION_INSTRUCTION_ID);
    // The instruction does not promise a keyboard rectangle builder (§6).
    expect(document.getElementById(REGION_SELECTION_INSTRUCTION_ID)?.textContent).toBe(
      'Drag over the part you mean. Escape cancels.',
    );
    // Nothing is painted before the user drags.
    expect(root.querySelector(`[data-testid="${REGION_SELECTION_RECT_TESTID}"]`)).toBeNull();
  });

  it('renders NOTHING when the app frame is not mounted (no blind overlay)', () => {
    const { view } = (() => {
      const onCommit = vi.fn();
      return {
        view: renderWithChakra(
          <RegionSelectionSurface
            appId="wireframe"
            appName="Wireframe"
            mode="selecting"
            onCommit={onCommit}
            onCancel={vi.fn()}
            onTooSmall={vi.fn()}
            onUnavailable={vi.fn()}
          />,
        ),
      };
    })();
    expect(view.queryByTestId(REGION_SELECTION_OVERLAY_TESTID)).toBeNull();
  });
});

describe('the drag encloses a rectangle clamped to the frame (R-1.5 / R-3.1)', () => {
  it('commits the enclosed region and paints it with the app-named label', () => {
    mountAppRoot('wireframe');
    const { root, onCommit } = renderSurface();

    // During the drag the rect is PAINTED (no easing) — the label names the app
    // and the live size while the user is still dragging.
    dragWithoutRelease(root, [110, 60], [170, 120]);
    expect(root.querySelector(`[data-testid="${REGION_SELECTION_RECT_TESTID}"]`)).not.toBeNull();
    expect(root.textContent).toContain('Area in Wireframe · 60 × 60');

    fireEvent.pointerUp(root, { clientX: 170, clientY: 120, pointerId: 1, bubbles: true });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0]![0]).toEqual({ x: 110, y: 60, width: 60, height: 60 });
  });

  it('CLAMPS a drag that leaves the frame — the rect never crosses the app edge', () => {
    mountAppRoot('wireframe');
    const { root, onCommit } = renderSurface();

    dragWithoutRelease(root, [110, 60], [500, 500]);
    // Right edge = frame.left + frame.width (300), bottom = 50 + 100 (150).
    expect(root.textContent).toContain('Area in Wireframe · 190 × 90');

    fireEvent.pointerUp(root, { clientX: 500, clientY: 500, pointerId: 1, bubbles: true });
    expect(onCommit.mock.calls[0]![0]).toEqual({ x: 110, y: 60, width: 190, height: 90 });
  });

  it('normalises a reverse drag into the same enclosed rectangle', () => {
    mountAppRoot('wireframe');
    const { root, onCommit } = renderSurface();

    drag(root, [170, 120], [110, 60]);

    expect(onCommit.mock.calls[0]![0]).toEqual({ x: 110, y: 60, width: 60, height: 60 });
  });
});

describe('a degenerate release is refused visibly and commits nothing (R-1.5)', () => {
  it('shows `refused` with the C-6 sentence, stays armed, and never commits', () => {
    mountAppRoot('wireframe');
    const { root, onCommit, onTooSmall } = renderSurface();

    drag(root, [110, 60], [111, 61]);

    expect(onCommit).not.toHaveBeenCalled();
    expect(onTooSmall).toHaveBeenCalledTimes(1);
    expect(root.getAttribute(REGION_SELECTION_ATTR)).toBe('refused');
    // The too-small sentence is interpolated from MIN_REGION_SIDE_PX (24), not typed.
    expect(root.textContent).toContain(regionTooSmallReply());
    expect(root.textContent).toContain('Drag at least 24 by 24 pixels');
  });

  it('leaves the mode ARMED — a following valid drag commits (state 5)', () => {
    mountAppRoot('wireframe');
    const { root, onCommit } = renderSurface();

    drag(root, [110, 60], [111, 61]);
    drag(root, [120, 70], [180, 130]);

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(root.getAttribute(REGION_SELECTION_ATTR)).not.toBe('refused');
  });
});

describe('the commit-time refusal is the brace (UI/UX D-2, R-3.2)', () => {
  it('refuses an UNFOCUSED target with the typed C-9 copy and commits nothing', () => {
    mountAppRoot('wireframe');
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    const { root, onCommit, onUnavailable } = renderSurface();

    drag(root, [110, 60], [170, 120]);

    expect(onCommit).not.toHaveBeenCalled();
    expect(onUnavailable).toHaveBeenCalledWith(regionUnavailableReply('Wireframe'));
  });

  it('is not a silent no-op: the surface does not claim a selection it refused', () => {
    mountAppRoot('wireframe');
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    const { root } = renderSurface();

    drag(root, [110, 60], [170, 120]);

    expect(root.querySelector(`[data-testid="${REGION_SELECTION_RECT_TESTID}"]`)).toBeNull();
  });
});

describe('Escape is the surface’s OWN handler (no document listener)', () => {
  it('cancels the gesture without committing', () => {
    mountAppRoot('wireframe');
    const { root, onCancel, onCommit } = renderSurface();

    fireEvent.keyDown(root, { key: 'Escape' });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('does not consume a Tab key (focus is never trapped)', () => {
    mountAppRoot('wireframe');
    const { root, onCancel } = renderSurface();

    fireEvent.keyDown(root, { key: 'Tab' });

    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('the selected surface is a record, not a control (state 8)', () => {
  const REGION = { x: 120, y: 60, width: 40, height: 20 };

  it('paints the ATTACHED region and takes no pointer input', () => {
    mountAppRoot('wireframe');
    const { root, onCommit } = renderSurface({ mode: 'selected', region: REGION });

    expect(root.getAttribute(REGION_SELECTION_ATTR)).toBe('selected');
    expect(root.querySelector(`[data-testid="${REGION_SELECTION_RECT_TESTID}"]`)).not.toBeNull();
    expect(root.textContent).toContain('Area in Wireframe · 40 × 20');

    drag(root, [110, 60], [170, 120]);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('leaves no interactive scrim behind the attached rect', () => {
    mountAppRoot('wireframe');
    const selecting = renderSurface();
    // While the gesture is armed, ONE wash is the drag target (the scrim).
    expect(selecting.root.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
    cleanup();
    // The selected surface paints the record only: rect + 4 corner ticks + label.
    const selected = renderSurface({ mode: 'selected', region: REGION });
    expect(selected.root.querySelectorAll('[aria-hidden="true"]')).toHaveLength(6);
  });
});

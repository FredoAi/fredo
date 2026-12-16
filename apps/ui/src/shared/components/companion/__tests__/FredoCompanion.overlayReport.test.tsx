/**
 * Spec #3383 ST-3R-4 — the overlay surface report (`companion_overlay_ready`).
 *
 * The overlay holds no `core:window:*` grant, so it reports FACTS (painted box +
 * presence) and the host decides visibility. These rows pin the ONE production
 * call site in `FredoCompanion`:
 *   (a) the overlay route's `generation` is reported AFTER the teleport listener
 *       resolves — exactly one report, carrying that generation;
 *   (b) an absent/invalid generation fails CLOSED (no report at all);
 *   (c) the `auto-hidden` transition reports `present: false`;
 *   (d) a NON-overlay window never reports.
 *
 * The Tauri branch is forced with a functional `__TAURI_INTERNALS__` stub before
 * the companion modules are evaluated (the same contract
 * `FredoCompanion.crossWindow.test.tsx` carries), because the companion plumbing
 * fires-and-forgets dynamic `@tauri-apps/api` imports whose continuations must
 * resolve harmlessly rather than reject.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { FredoCompanion } from '@/shared/components/companion';
import {
  COMPANION_OVERLAY_READY_COMMAND,
  overlayGenerationFromSearch,
} from '@/applications/companion-overlay/overlaySurfaceReport';
import { resetHostingWebviewIdForTests } from '@/shared/window-system/windowIdentity';
import { adapterBridge } from '@/shared/utils/adapterBridge';

vi.hoisted(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    invoke: async () => undefined,
    transformCallback: (cb: unknown, once = false) => {
      const id = Math.floor(Math.random() * 1_000_000_000);
      const key = `_${id}`;
      (window as unknown as Record<string, unknown>)[key] = (payload: unknown) => {
        if (once) delete (window as unknown as Record<string, unknown>)[key];
        (cb as (p: unknown) => void)(payload);
      };
      return id;
    },
    convertFileSrc: (filePath: string) => filePath,
    metadata: {},
  };
  (window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: () => {},
  };
});

const tauri = vi.hoisted(() => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
  emit: vi.fn(() => Promise.resolve()),
}));

vi.mock('@tauri-apps/api/event', () => ({ listen: tauri.listen, emit: tauri.emit }));

const motionMock = vi.hoisted(() => {
  let react: { createElement: (tag: string, props: unknown, ...children: unknown[]) => unknown } | null = null;
  const cache = new Map<string, (props: Record<string, unknown>) => unknown>();
  const motion = new Proxy(
    {},
    {
      get: (_target, tag: string) => {
        let comp = cache.get(tag);
        if (!comp) {
          comp = (props: Record<string, unknown>) => {
            if (!react) throw new Error('framer-motion mock: React not set yet');
            const { initial: _i, animate: _a, exit: _e, transition: _t, ...rest } = props ?? {};
            const children = (props as { children?: unknown }).children;
            if (children !== undefined) return react.createElement(tag, { ...rest }, children);
            return react.createElement(tag, { ...rest });
          };
          cache.set(tag, comp);
        }
        return comp;
      },
    },
  );
  return {
    setReact(r: typeof react) { react = r; },
    motion,
    AnimatePresence: ({ children }: { children?: unknown }) => children ?? null,
  };
});

vi.mock('framer-motion', () => ({
  AnimatePresence: motionMock.AnimatePresence,
  motion: motionMock.motion,
  useReducedMotion: () => false,
}));

motionMock.setReact(React);

type CompanionApi = ReturnType<typeof useCompanion>;
let api: CompanionApi;

function ApiProbe() {
  api = useCompanion();
  return null;
}

/** The floor box the overlay window is created at (96 × 96 logical px, #3465 ST-2). */
const FLOOR_WIDTH = 96;
const FLOOR_HEIGHT = 96;

/** The floor seat inside the reported stacked box — `(REPLY_MARGIN, REPLY_MARGIN)`. */
const FLOOR_SEAT = { avatarSeatX: 8, avatarSeatY: 8 };

/** The reply text the mounted surface fixture carries (its length is reported). */
const FIXTURE_REPLY = 'a reply';

/**
 * The mounted overlay DOM the rendered-facts report reads.
 *
 * In the shipped overlay these nodes are the away surface and the composer; here
 * they are a fixture so the report's DOM reads are deterministic in jsdom (the
 * avatar's rect is jsdom's zero rect — the row asserts the field is a MEASURED
 * rect, never that jsdom lays out pixels).
 */
function OverlayDomFixture() {
  return (
    <div>
      <div data-testid="fredo-companion-surface">{FIXTURE_REPLY}</div>
      <div className="fredo-companion-avatar" />
      <span data-testid="fredo-companion-composer-hint-sr">Hold Space to speak</span>
      <div data-testid="fredo-order-confirmation" />
    </div>
  );
}

/** Point the dev-server identity derivation at a route (the shipped build reads the real label). */
function setRoute(view: string, extra = ''): void {
  window.history.replaceState(null, '', `/?view=${view}${extra}`);
  resetHostingWebviewIdForTests();
}

let invoke: ReturnType<typeof vi.fn>;

function renderCompanion() {
  localStorage.setItem('Fredo_companion_visible', 'true');
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
  return renderWithChakra(
    <CompanionProvider>
      <FredoCompanion />
      <OverlayDomFixture />
      <ApiProbe />
    </CompanionProvider>,
  );
}

const overlayReports = () =>
  invoke.mock.calls.filter(([command]) => command === COMPANION_OVERLAY_READY_COMMAND);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  tauri.listen.mockClear();
  tauri.emit.mockClear();
  localStorage.clear();

  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: FLOOR_WIDTH });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: FLOOR_HEIGHT });
  // The rendered-facts reads: the overlay's body must be transparent while the
  // `--body-bg` token stays set on the documentElement (the design pin's two
  // halves, Spec #3383 UI/UX §1.1).
  document.body.style.backgroundColor = 'rgba(0, 0, 0, 0)';
  document.documentElement.style.setProperty('--body-bg', ' #101010 ');

  invoke = vi.fn(async () => undefined);
  adapterBridge.setInvoke(invoke as unknown as (command: string, args?: Record<string, unknown>) => Promise<unknown>);
  adapterBridge.setListen(() => Promise.resolve(() => {}));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  resetHostingWebviewIdForTests();
});

describe('overlay surface report (Spec #3383 ST-3R-4)', () => {
  it('(a) the overlay reports exactly once, with the route generation and the RENDERED facts, AFTER the teleport listener resolves', async () => {
    setRoute('overlay', '&generation=3');
    renderCompanion();

    await waitFor(() => expect(overlayReports()).toHaveLength(1));
    // The listener registration resolved BEFORE the report was sent.
    expect(tauri.listen.mock.calls.some(([event]) => event === 'companion-teleport')).toBe(true);

    const payload = overlayReports()[0][1] as {
      generation: number;
      width: number;
      height: number;
      present: boolean;
      rendered: {
        bodyBackground: string;
        bodyBgToken: string;
        avatarRect: { x: number; y: number; width: number; height: number } | null;
        regionControl: boolean;
        micControl: boolean;
        orderConfirm: boolean;
        replyTextLength: number;
        activeElement: string | null;
      };
      avatarSeatX: number;
      avatarSeatY: number;
    };
    expect(payload).toMatchObject({
      generation: 3,
      width: FLOOR_WIDTH,
      height: FLOOR_HEIGHT,
      present: true,
      ...FLOOR_SEAT,
    });
    // The seat fields are REQUIRED numbers on every report (#3465 ST-2).
    expect(payload.avatarSeatX).toBe(8);
    expect(payload.avatarSeatY).toBe(8);

    // The RENDERED facts the Tester reads from the host's log — the values the
    // MCP bridge cannot reach in a runtime-created webview.
    expect(payload.rendered.bodyBackground).toBe('rgba(0, 0, 0, 0)');
    expect(payload.rendered.bodyBgToken).toBe('#101010');
    // jsdom lays out no pixels: the avatar IS mounted, so the field is a measured
    // rect (jsdom's zero rect), never `null`.
    expect(payload.rendered.avatarRect).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    // Spec #3465 ST-3 — the clean away composer renders NO region control: the
    // probe still reports the absence fact truthfully.
    expect(payload.rendered.regionControl).toBe(false);
    expect(payload.rendered.micControl).toBe(true);
    expect(payload.rendered.orderConfirm).toBe(true);
    expect(payload.rendered.replyTextLength).toBe(FIXTURE_REPLY.length);
    // Nothing is focused at mount: `body` reads as `null`, never a tag name.
    expect(payload.rendered.activeElement).toBeNull();
  });

  it('(b) an absent generation fails CLOSED — no report at all', async () => {
    setRoute('overlay');
    renderCompanion();

    // Let the listener registration settle, then prove no report followed.
    await waitFor(() => expect(tauri.listen.mock.calls.some(([event]) => event === 'companion-teleport')).toBe(true));
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    });
    expect(overlayReports()).toHaveLength(0);
  });

  it('(c) the auto-hidden transition reports present:false', async () => {
    setRoute('overlay', '&generation=5');
    renderCompanion();
    await waitFor(() => expect(overlayReports()).toHaveLength(1));
    expect(overlayReports()[0][1]).toMatchObject({ generation: 5, present: true });

    act(() => {
      api.confirmAutoReturn();
    });

    await waitFor(() =>
      expect(
        overlayReports().some(
          ([, args]) => (args as { present?: boolean }).present === false,
        ),
      ).toBe(true),
    );
    const last = overlayReports().at(-1)?.[1] as {
      generation: number;
      present: boolean;
      rendered: { regionControl: boolean; replyTextLength: number };
    };
    expect(last.generation).toBe(5);
    expect(last.present).toBe(false);
    // The auto-hidden report still carries the rendered facts (the Tester reads
    // them from the host's log line, which this report produces).
    expect(last.rendered.regionControl).toBe(false);
    expect(last.rendered.replyTextLength).toBe(FIXTURE_REPLY.length);
  });

  it('(d) a NON-overlay window never reports', async () => {
    setRoute('terminal');
    renderCompanion();

    await waitFor(() => expect(tauri.listen.mock.calls.some(([event]) => event === 'companion-teleport')).toBe(true));
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    });
    expect(overlayReports()).toHaveLength(0);
  });

  // Spec #3383 ST-3R-7 / ST-3R-9, re-cut by Spec #3465 ST-2 — opening the composer
  // re-reports the INTRINSIC stacked client-area box (not the window echo), the
  // REQUIRED avatar seat fields and the `composerOpen` focus edge.
  it('(e) opening the composer re-reports the intrinsic box and composerOpen:true; closing returns to the floor', async () => {
    setRoute('overlay', '&generation=9');
    renderCompanion();

    await waitFor(() => expect(overlayReports()).toHaveLength(1));
    expect(overlayReports()[0][1]).toMatchObject({
      width: FLOOR_WIDTH,
      height: FLOOR_HEIGHT,
      composerOpen: false,
      ...FLOOR_SEAT,
    });

    // The user opens the clean composer: the card mounts with its REQUESTED box.
    // Spec #3465 ST-3 — the resting clean card is 400 × 64 (no context row), so
    // the stacked box = 8 + 80 + (14 + 64) + 8 = 174 high, max(80, 400) + 16 = 416 wide.
    const card = document.createElement('div');
    card.setAttribute('data-testid', 'fredo-companion-composer');
    card.setAttribute('data-composer-box', '400x64');
    await act(async () => {
      document.body.appendChild(card);
    });

    await waitFor(() => expect(overlayReports()).toHaveLength(2));
    expect(overlayReports()[1][1]).toMatchObject({
      width: 416,
      height: 174,
      present: true,
      composerOpen: true,
      ...FLOOR_SEAT,
    });

    // Closing it returns to the resting floor box.
    await act(async () => {
      card.remove();
    });
    await waitFor(() => expect(overlayReports()).toHaveLength(3));
    expect(overlayReports()[2][1]).toMatchObject({
      width: FLOOR_WIDTH,
      height: FLOOR_HEIGHT,
      composerOpen: false,
      ...FLOOR_SEAT,
    });
  });

  // Spec #3383 observability follow-up — the round-7 instrument's next question:
  // is the TEXTAREA the focused ELEMENT? The report names whatever holds DOM
  // focus, so the Tester can tell "the overlay has OS focus" from "the keystroke
  // target is focused".
  it('(f) the rendered facts name the FOCUSED element (testid, else role, else tag)', async () => {
    setRoute('overlay', '&generation=11');
    renderCompanion();

    await waitFor(() => expect(overlayReports()).toHaveLength(1));
    const first = overlayReports()[0][1] as { rendered: { activeElement: string | null } };
    // Nothing is focused at mount: `body` reads as `null`.
    expect(first.rendered.activeElement).toBeNull();

    // Focus a real element, then force a fresh report (the auto-hidden transition
    // is the one input the report effect re-runs on).
    const input = document.createElement('textarea');
    input.setAttribute('data-testid', 'qa-active-element');
    await act(async () => {
      document.body.appendChild(input);
      input.focus();
      api.confirmAutoReturn();
    });

    await waitFor(() => expect(overlayReports().length).toBeGreaterThanOrEqual(2));
    const last = overlayReports().at(-1)?.[1] as { rendered: { activeElement: string | null } };
    expect(last.rendered.activeElement).toBe('qa-active-element');
  });
});

describe('overlayGenerationFromSearch (pure)', () => {
  it('reads a positive integer generation and fails closed on anything else', () => {
    expect(overlayGenerationFromSearch('?view=overlay&generation=3')).toBe(3);
    expect(overlayGenerationFromSearch('?view=overlay&generation=17')).toBe(17);
    expect(overlayGenerationFromSearch('?view=overlay')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=0')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=-2')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=abc')).toBeNull();
    expect(overlayGenerationFromSearch('?view=overlay&generation=1.5')).toBeNull();
  });
});

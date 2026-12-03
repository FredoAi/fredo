/**
 * Spec #3283 ST-3 — the THIRD surface: the companion-OFF decorative mascot (F-AM-9 (c)).
 *
 * Home with the companion switched off renders the SAME 3D clip through the SAME
 * renderer inside `.fredo-avatar-idle`, so without this gate "one animator" would
 * hold only while the companion is switched on. Two halves are pinned:
 *
 *  1. the stylesheet contract, read as TEXT (jsdom cannot resolve the shipped
 *     stylesheet, so a computed read here would be a false pin): the
 *     unconditional bob/glow rule, the three state rules and the four
 *     reduced-motion selectors all carry `[data-avatar-anim='css']`, and the two
 *     keyframes this file owns are still declared (gated, never deleted);
 *  2. the DOM: the mascot wrapper carries `data-avatar-anim` — `"css"` before the
 *     first report, `"renderer"` once the 3D renderer is live and playing.
 */

import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { setPerformanceGateActive } from '@/shared/doom-mode';
import { resetAvatarAssetCacheForTests } from '@/shared/components/fredo-avatar/avatarAsset';
import {
  AVATAR_HOME_SEAT_CSS,
  AVATAR_SM_CSS,
} from '@/shared/components/fredo-avatar/fredoAvatarSizes';
import {
  setAvatarRendererFactoryForTests,
  type AvatarRenderer,
} from '@/shared/components/fredo-avatar/three/avatarRenderer';
import { LauncherShell } from '../LauncherShell';

vi.mock('@/shared/contexts/StreamContext', () => ({
  useConnectionStatus: () => ({ isConnected: true }),
  useStreamHealth: () => ({ health: 'healthy', isConnected: true }),
}));

const companionMock = vi.hoisted(() => ({
  current: {
    state: { isVisible: false, isAway: false, isAutoHidden: false, isInUse: false },
    voiceEnabled: true,
    replyInFlight: false,
    queuedSendCount: 0,
  },
}));
vi.mock('@/shared/contexts/CompanionContext', () => ({
  useCompanion: () => companionMock.current,
}));

vi.mock('../LauncherCommandBar', () => ({
  LauncherCommandBar: () => null,
}));

const IDLE_CSS = 'src/shared/components/fredo-avatar/fredoAvatarIdle.css';

const readSource = (relativePath: string): string =>
  readFileSync(resolve(process.cwd(), relativePath), 'utf8');

const mascot = (container: HTMLElement): HTMLElement => {
  const node = container.querySelector<HTMLElement>('.fredo-avatar-idle');
  expect(node, 'the companion-OFF mascot wrapper must be rendered').not.toBeNull();
  return node as HTMLElement;
};

function installLiveRig(): { factory: ReturnType<typeof vi.fn> } {
  let onClipChange: ((clip: string) => void) | null = null;
  const renderer = {
    setState: vi.fn((state: string) => onClipChange?.(state)),
    setStreaming: vi.fn(),
    setMotion: vi.fn(),
    setPalette: vi.fn(),
    setDoomPerformance: vi.fn(),
    getAppliedClip: vi.fn(() => 'idle'),
    getAppliedBodyColor: vi.fn(() => ''),
    dispose: vi.fn(),
  } as unknown as AvatarRenderer;
  const factory = vi.fn(
    async (
      _canvas: HTMLCanvasElement,
      _asset: ArrayBuffer,
      opts: { onReady: () => void; onClipChange: (clip: string) => void },
    ) => {
      onClipChange = opts.onClipChange as (clip: string) => void;
      opts.onReady();
      return renderer;
    },
  );
  setAvatarRendererFactoryForTests(factory as never);
  return { factory };
}

beforeEach(() => {
  setPerformanceGateActive(false);
  companionMock.current = {
    state: { isVisible: false, isAway: false, isAutoHidden: false, isInUse: false },
    voiceEnabled: true,
    replyInFlight: false,
    queuedSendCount: 0,
  };
  adapterBridge.setInvoke((async () => undefined) as never);
  adapterBridge.setListen((async () => () => {}) as never);
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
  Element.prototype.scrollIntoView = vi.fn();

  vi.stubGlobal('WebGL2RenderingContext', class WebGL2RenderingContextStub {});
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(new ArrayBuffer(8), { status: 200 })));
  resetAvatarAssetCacheForTests();
  installLiveRig();
});

afterEach(() => {
  cleanup();
  setPerformanceGateActive(false);
  setAvatarRendererFactoryForTests(null);
  resetAvatarAssetCacheForTests();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('#3283 fredoAvatarIdle.css — the mascot motion is gated on data-avatar-anim', () => {
  const css = readSource(IDLE_CSS);
  const reduceStart = css.indexOf('@media (prefers-reduced-motion: reduce)');
  const outsideReduce = reduceStart === -1 ? css : css.slice(0, reduceStart);
  const reduceBlock = reduceStart === -1 ? '' : css.slice(reduceStart);

  it('gates the unconditional bob/glow rule and the three state rules', () => {
    expect(reduceStart, 'fredoAvatarIdle.css must keep its reduced-motion block').toBeGreaterThan(-1);

    // Mutation that must redden: leaving the unconditional rule un-gated (the
    // mascot would keep bobbing over the live mixer), or gating only two of the
    // three state rules.
    expect(outsideReduce).toMatch(/\.fredo-avatar-idle\[data-avatar-anim='css'\]\s*\{/);
    for (const state of ['thinking', 'happy', 'playful']) {
      expect(outsideReduce, `${state} state rule must be gated`).toMatch(
        new RegExp(`\\.fredo-avatar-idle\\[data-avatar-anim='css'\\]\\[data-state='${state}'\\]\\s*\\{`),
      );
    }
  });

  it('gates all FOUR reduced-motion selectors and still declares both owned keyframes', () => {
    const gated = reduceBlock.match(/\.fredo-avatar-idle\[data-avatar-anim='css'\]/g) ?? [];
    // The base selector + thinking + happy + playful.
    expect(gated.length).toBe(4);
    expect(reduceBlock).toMatch(/animation:\s*none;/);

    // Mutation that must redden: deleting the keyframes to "remove the double
    // motion" — the poster / still presentation would then have no animator.
    expect(css).toMatch(/@keyframes\s+fredo-idle-bob/);
    expect(css).toMatch(/@keyframes\s+fredo-idle-glow/);
  });
});

describe('#3283 companion-OFF mascot — the wrapper reports the applied source', () => {
  it('carries data-avatar-anim: "css" before the first report, then "renderer"', async () => {
    const { container } = renderWithChakra(<LauncherShell showableFeatures={[]} onOpenFeature={vi.fn()} />);

    const node = mascot(container);
    // Mutation that must redden: an initial value other than "css".
    expect(node.getAttribute('data-avatar-anim')).toBe('css');
    expect(node.getAttribute('data-state')).toBe('idle');

    await waitFor(() =>
      expect(mascot(container).getAttribute('data-avatar-anim')).toBe('renderer'),
    );
    // The pair is read from the SAME element.
    expect(mascot(container).getAttribute('data-state')).toBe('idle');
  });

  /**
   * #3284 AC1/R1 (round 2) — the reading the OFF state could not satisfy before
   * the fix. The seat SLOT was already re-pointed to `AVATAR_HOME_SEAT_CSS`, which
   * is exactly why a slot-only read passed while the AC failed: the painted root
   * comes from the CHILD's own `size` prop (`FredoAvatar` writes `AVATAR_SIZE[size]`
   * as an inline box), so `size="sm"` painted the 80×100 overlay box inside a
   * 160×160 slot — 40 px left of the slot centre.
   *
   * Mutation that must redden: reverting the OFF branch's `size` to `"sm"`.
   */
  it('paints the Home seat box on the OFF mascot root, not the overlay box (AC1)', () => {
    const { container } = renderWithChakra(<LauncherShell showableFeatures={[]} onOpenFeature={vi.fn()} />);

    const painted = container.querySelector<HTMLElement>('.fredo-avatar-idle .fredo-avatar');
    expect(painted, 'the OFF branch must paint a `FredoAvatar` inside the idle wrapper').not.toBeNull();

    // No second literal: the painted inline box IS the Home seat's declared pair.
    expect(AVATAR_HOME_SEAT_CSS).toEqual({ width: '160px', height: '160px' });
    expect(painted!.style.width).toBe(AVATAR_HOME_SEAT_CSS.width);
    expect(painted!.style.height).toBe(AVATAR_HOME_SEAT_CSS.height);
    // The overlay box stays the OVERLAY's (AC5) — the mascot must never paint it.
    expect(painted!.style.width).not.toBe(AVATAR_SM_CSS.width);
    expect(painted!.style.height).not.toBe(AVATAR_SM_CSS.height);
  });
});

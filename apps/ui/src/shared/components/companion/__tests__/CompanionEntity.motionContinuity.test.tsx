/**
 * Spec #3283 ST-2 — F-AM-8: the companion wrapper's `data-avatar-anim` contract.
 *
 * The wrapper (`.fredo-companion-avatar`) is the seat AND the away overlay — one
 * code path. What is pinned here:
 *   - `"css"` BEFORE the first report (a mount starts on the poster);
 *   - `"renderer"` once the shell reports `render === 'live' && motion === 'play'`;
 *   - `"css"` under reduced motion;
 *   - `"css"` for `talk` while the assistant is NOT streaming (the live-but-still
 *     presentation: the canvas is frozen, so the wrapper keyframe is the only
 *     animator);
 *   - the `data-state` + `data-avatar-anim` pair is read from the SAME element,
 *     and the wrapper NODE survives a state change (the remount this spec removes
 *     would replace it).
 *
 * `animationName` is deliberately NOT asserted here: jsdom does not resolve the
 * shipped stylesheets, so a computed-style read would be a false pin. The
 * selector contract is `avatarAnimationSource.test.ts`; the computed read is the
 * tester's live row. The rig is the shipped factory seam plus the WebGL2 stub the
 * Doom suite established (`fredoAvatarDoom.test.tsx`).
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, waitFor } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { CompanionEntity } from '@/shared/components/companion';
import type { AvatarRenderedClip } from '@/shared/components/fredo-avatar/doomClips';
import { resetAvatarAssetCacheForTests } from '@/shared/components/fredo-avatar/avatarAsset';
import {
  setAvatarRendererFactoryForTests,
  type AvatarRenderer,
} from '@/shared/components/fredo-avatar/three/avatarRenderer';
import { DevAdapter } from '@/app/adapters/DevAdapter';
import { adapterBridge } from '@/shared/utils/adapterBridge';

// The framer-motion mock needs React.createElement at render time; it is obtained
// from the test file's React import (evaluated before any test renders).
motionMock.setReact(React);

const tauriEvent = vi.hoisted(() => ({ emit: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ emit: tauriEvent.emit, listen: tauriEvent.listen }));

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
            const { initial: _initial, animate: _animate, exit: _exit, transition: _transition, ...rest } = props ?? {};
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

/** A real context `showMessage` drive: the ambient beat then falls through to `talk`. */
function MessageDriver({ text }: { text: string }) {
  const { showMessage } = useCompanion();
  React.useEffect(() => {
    showMessage(text, 4000);
  }, [showMessage, text]);
  return null;
}

/** The one wrapper both surfaces share. */
const wrapper = (container: HTMLElement): HTMLElement => {
  const node = container.querySelector<HTMLElement>('.fredo-companion-avatar');
  expect(node, 'the companion wrapper must be rendered').not.toBeNull();
  return node as HTMLElement;
};

function installLiveRig(): void {
  let onClipChange: ((clip: AvatarRenderedClip) => void) | null = null;
  const renderer: AvatarRenderer = {
    setState: vi.fn((state: string) => onClipChange?.(state as AvatarRenderedClip)),
    setStreaming: vi.fn(),
    setMotion: vi.fn(),
    setPalette: vi.fn(),
    setDoomPerformance: vi.fn(),
    getAppliedClip: vi.fn(() => 'idle' as AvatarRenderedClip),
    getAppliedBodyColor: vi.fn(() => ''),
    dispose: vi.fn(),
  };
  const factory = vi.fn(
    async (
      _canvas: HTMLCanvasElement,
      _asset: ArrayBuffer,
      opts: { onReady: () => void; onClipChange: (clip: AvatarRenderedClip) => void },
    ) => {
      onClipChange = opts.onClipChange;
      opts.onReady();
      return renderer;
    },
  );
  setAvatarRendererFactoryForTests(factory as never);
}

function stubReducedMotion(matches: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? matches : false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

beforeEach(() => {
  localStorage.setItem('Fredo_companion_visible', 'true');
  // #3287 — suppress the first-run welcome (a returning user); these rows assert
  // unrelated motion-continuity behaviour with the companion visible.
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  // The capability probe short-circuits on a missing WebGL2 global; the stub is
  // what makes the shell mount its canvas at all (never a `getContext` call).
  vi.stubGlobal('WebGL2RenderingContext', class WebGL2RenderingContextStub {});
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(new ArrayBuffer(8), { status: 200 })));
  resetAvatarAssetCacheForTests();
  installLiveRig();

  const devAdapter = new DevAdapter();
  adapterBridge.setInvoke(devAdapter.invoke.bind(devAdapter));
  adapterBridge.setLlmChat(devAdapter.llmChat.bind(devAdapter));
  adapterBridge.setLlmChatWithImage(devAdapter.llmChatWithImage.bind(devAdapter));
  adapterBridge.setLlmChatWithStatus(devAdapter.llmChatWithStatus.bind(devAdapter));
  adapterBridge.setListen(() => Promise.resolve(() => {}));
});

afterEach(() => {
  cleanup();
  setAvatarRendererFactoryForTests(null);
  resetAvatarAssetCacheForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('#3283 companion wrapper — data-avatar-anim across the three presentations', () => {
  it('is "css" before the first report and "renderer" once live + playing', async () => {
    const { container } = renderWithChakra(
      <CompanionProvider>
        <CompanionEntity surface="seat" />
      </CompanionProvider>,
    );

    // Mutation that must redden: an initial value other than "css" (the mount
    // starts on the poster, so the CSS keyframes are the animator).
    expect(wrapper(container).getAttribute('data-avatar-anim')).toBe('css');

    const node = wrapper(container);
    await waitFor(() => expect(node.getAttribute('data-avatar-anim')).toBe('renderer'));
    // The pair is read from the SAME element, never from two nodes.
    expect(node.getAttribute('data-state')).toBe('idle');
  });

  it('keeps the wrapper NODE across a state change and reports the live-still talk case', async () => {
    const { container } = renderWithChakra(
      <CompanionProvider>
        <CompanionEntity surface="seat" />
        <MessageDriver text="At your service." />
      </CompanionProvider>,
    );

    const node = wrapper(container);
    await waitFor(() => expect(node.getAttribute('data-avatar-anim')).toBe('renderer'));

    // A real state change (the bounded ambient beat → `greeting`). Mutation that
    // must redden: a `key`/remount in the state-change path — the node would be
    // replaced and `data-avatar-render` would fall back to the poster.
    await waitFor(() => expect(wrapper(container).getAttribute('data-state')).toBe('greeting'));
    expect(wrapper(container)).toBe(node);
    expect(wrapper(container).getAttribute('data-avatar-anim')).toBe('renderer');

    // After the ≈1.5 s beat the SAME ambient message falls through to the base
    // `talk` flow. `talk` with no stream is a live-but-STILL canvas: the mixer is
    // frozen, so the wrapper keyframe is the only animator → "css".
    await waitFor(
      () => expect(wrapper(container).getAttribute('data-state')).toBe('talk'),
      { timeout: 4000 },
    );
    expect(wrapper(container)).toBe(node);
    expect(wrapper(container).getAttribute('data-avatar-anim')).toBe('css');
  });

  it('is "css" under reduced motion even while the renderer is live', async () => {
    stubReducedMotion(true);
    const { container } = renderWithChakra(
      <CompanionProvider>
        <CompanionEntity surface="seat" />
      </CompanionProvider>,
    );

    const node = wrapper(container);
    // Wait for the live renderer (the shell's own phase) and then assert the
    // source: motion resolves to `still` under reduce, so no wrapper keyframe is
    // ever gated on.
    await waitFor(() =>
      expect(node.querySelector('[data-avatar-render]')?.getAttribute('data-avatar-render')).toBe('live'),
    );
    expect(node.getAttribute('data-avatar-anim')).toBe('css');
    expect(node.querySelector('[data-avatar-render]')?.getAttribute('data-avatar-motion')).toBe('still');
  });
});

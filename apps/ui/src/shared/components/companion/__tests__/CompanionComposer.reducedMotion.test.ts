/**
 * Spec #3285 FIX-2 (F-337, A11Y-REDUCED-MOTION) — the no-new-motion PRODUCT-UNIT pin.
 *
 * The #3285 composer redesign adds NO new motion: the away-mode command card is
 * static at rest and inherits no transition/animation. The plan's F-337 row
 * declares a fail-closed pin the owning sub-task must carry — the live leg
 * (`matchMedia('(prefers-reduced-motion: reduce)')`) is NOT drivable on this host
 * (G-053: the MCP driver cannot flip the media feature), so this pin asserts the
 * SOURCE + RENDERED-DOM contract instead, and FAILS CLOSED the moment any motion
 * is introduced. Precedent for the source-leg shape:
 * `companion.cursorReducedMotion.test.ts` (a product-unit source pin).
 *
 *   - Leg A (source, fail-closed): read `CompanionComposer.tsx` as text and assert
 *     ZERO motion tokens — no `animation`, `transition`, `@keyframes`, and no
 *     framer-motion primitive (`framer-motion`, `motion.`, `AnimatePresence`,
 *     `useAnimation`). A `_hover={{ transition: … }}`, a `motion.div` wrapper or an
 *     `@keyframes` block reddens this leg.
 *   - Leg B (rendered DOM): render the composer (same `AppRoot`/`OverlayHarness`
 *     harness pattern as `CompanionComposer.test.tsx`) and assert no element in the
 *     `fredo-companion-composer` subtree carries a non-empty INLINE
 *     `style.animation` / `animationName` / `transition` / `transitionDuration`.
 *     An inline `style={{ transition: … }}` reddens this leg.
 *
 * It is NOT a live reduced-motion claim; the live `matchMedia` flip is a NAMED
 * limitation carried by the Tester's `## Tests Runs`.
 */

import React, { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// ── framer-motion (SpeechBubble / avatar) mock — same shape the shipped companion suites use.
// The composer itself carries no framer-motion import; the mock keeps the host render
// (CompanionEntity → SpeechBubble) faithful to the suite family.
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

motionMock.setReact(React);

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { CompanionProvider, useCompanion } from '@/shared/contexts/CompanionContext';
import { CompanionEntity } from '@/shared/components/companion';
import { getActiveCompanionEntity } from '@/shared/components/companion/CompanionEntity';
import { COMPANION_COMPOSER_TESTID } from '@/shared/components/companion/CompanionComposer';
import {
  requestCompanionComposerOpen,
  resetCompanionComposerBridgeForTests,
} from '@/shared/companion/composerBridge';
import {
  registerApplication,
  resetApplicationRegistryForTests,
} from '@/applications/applicationRegistry';
import type { FredoApplicationClass } from '@/shared/classes';
import {
  COMPANION_GROUNDING_VERSION,
  registerCompanionGrounding,
  resetCompanionGroundingForTests,
} from '@/shared/companion/grounding';
import type { CompanionGrounding } from '@/shared/companion/grounding';
import {
  openWindow,
  resetWindowStoreForTests,
} from '@/shared/window-system/windowStore';
import { DevAdapter } from '@/app/adapters/DevAdapter';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { AVATAR_SM } from '@/shared/components/fredo-avatar/fredoAvatarSizes';

// ── environment pins (jsdom has no layout) ───────────────────────────────────
Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
  configurable: true,
  get: () => AVATAR_SM.width,
});
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
  configurable: true,
  get: () => AVATAR_SM.height,
});
Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 });

// ── Leg A — the source pin ───────────────────────────────────────────────────

const COMPOSER_SOURCE_PATH = 'src/shared/components/companion/CompanionComposer.tsx';

/**
 * The motion vocabulary the composer must never acquire. Substring matching is
 * deliberate (fail-closed): `animation` also catches `animationName` /
 * `animationDuration`, and `motion.` catches `motion.div`.
 */
const MOTION_TOKENS: readonly string[] = [
  'animation',
  'transition',
  '@keyframes',
  'framer-motion',
  'motion.',
  'AnimatePresence',
  'useAnimation',
];

/** vitest runs with cwd = apps/ui (the package root) — same pattern as the cursor pin. */
function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

// ── Leg B — the rendered-DOM pin ─────────────────────────────────────────────

const MOTION_STYLE_PROPS = ['animation', 'animationName', 'transition', 'transitionDuration'] as const;

/** Every element in `root`'s subtree (root included) carrying a non-empty inline motion style. */
function inlineMotionOffenders(root: HTMLElement): string[] {
  const offenders: string[] = [];
  const nodes: HTMLElement[] = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))];
  for (const el of nodes) {
    for (const prop of MOTION_STYLE_PROPS) {
      const value = el.style[prop];
      if (value.trim() !== '') {
        const id = el.getAttribute('data-testid') ?? '-';
        offenders.push(`${el.tagName.toLowerCase()}[${id}] {${prop}: ${value}}`);
      }
    }
  }
  return offenders;
}

// ── harnesses (React.createElement — this pin is a `.ts` file, no JSX) ─────────

function groundingFor(appId: string, appName: string): CompanionGrounding {
  return {
    version: COMPANION_GROUNDING_VERSION,
    appId,
    appName,
    selection: { count: 1, kinds: ['card'], label: 'Card', ids: ['el-1'] },
    dirty: false,
  };
}

const WIREFRAME_GROUNDING = groundingFor('wireframe', 'Wireframe');

function fakeApp(id: string, name: string, showable = true): FredoApplicationClass {
  return {
    id,
    name,
    description: `${name} is a test application.`,
    showable,
    icon: (() => null),
    render: () => null,
  } as unknown as FredoApplicationClass;
}

function AppRoot() {
  return React.createElement('div', {
    'data-testid': 'app-root',
    'data-fredo-app-id': 'wireframe',
    tabIndex: -1,
  });
}

/** A provider already hosting the away overlay (no teleport choreography). */
function OverlayHarness() {
  const { state, setHosting, teleport, visibleLoaded } = useCompanion();
  useEffect(() => {
    // #3287 — `state.isVisible` is true on the FIRST paint (the new default seed);
    // a real teleport follows the settings load. Gate on `visibleLoaded`.
    if (!visibleLoaded || !state.isVisible || state.isAway) return;
    setHosting(true);
    teleport(500, 400);
  }, [visibleLoaded, state.isVisible, state.isAway, setHosting, teleport]);
  if (!state.isVisible || !state.isAway || !state.isHosting || state.isAutoHidden) return null;
  return React.createElement(CompanionEntity, { surface: 'overlay' });
}

function companionTree() {
  return React.createElement(
    CompanionProvider,
    null,
    React.createElement(AppRoot),
    React.createElement(OverlayHarness),
  );
}

let consoleError: ReturnType<typeof vi.spyOn>;
let disposeGrounding: Array<() => void> = [];

beforeEach(() => {
  vi.restoreAllMocks();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  localStorage.clear();
  localStorage.setItem('Fredo_companion_visible', 'true');
  // #3287 — seed the "already greeted" flag so the first-run welcome does not
  // fire; these rows assert unrelated composer/overlay behaviour with the
  // companion visible (a returning user's state).
  localStorage.setItem('Fredo_companion_welcome_seen', 'true');

  resetApplicationRegistryForTests();
  resetCompanionComposerBridgeForTests();
  resetCompanionGroundingForTests();
  resetWindowStoreForTests();
  disposeGrounding = [];

  registerApplication(fakeApp('wireframe', 'Wireframe'));
  registerGrounding('wireframe', WIREFRAME_GROUNDING);
  openWindow({ id: 'wireframe', title: 'Wireframe', icon: null, component: null });

  const devAdapter = new DevAdapter();
  adapterBridge.setInvoke(devAdapter.invoke.bind(devAdapter));
  adapterBridge.setLlmChat(devAdapter.llmChat.bind(devAdapter));
  adapterBridge.setLlmChatWithImage(devAdapter.llmChatWithImage.bind(devAdapter));
  adapterBridge.setLlmChatWithStatus(devAdapter.llmChatWithStatus.bind(devAdapter));
  adapterBridge.setListen(() => Promise.resolve(() => {}));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetApplicationRegistryForTests();
  resetCompanionComposerBridgeForTests();
  resetCompanionGroundingForTests();
  resetWindowStoreForTests();
  for (const dispose of disposeGrounding) dispose();
  disposeGrounding = [];
  localStorage.clear();
});

function registerGrounding(appId: string, grounding: CompanionGrounding): void {
  disposeGrounding.push(registerCompanionGrounding(appId, () => grounding));
}

describe('#3285 FIX-2 (F-337) — the composer introduces NO new motion', () => {
  it('Leg A — the composer source carries zero motion tokens (fail-closed)', () => {
    const source = readSource(COMPOSER_SOURCE_PATH);
    const present = MOTION_TOKENS.filter((token) => source.includes(token));
    expect(
      present,
      `the composer source introduced motion token(s): ${present.join(', ')}`,
    ).toEqual([]);
  });

  it('Leg B — no element in the rendered composer subtree carries an inline motion style', async () => {
    const { getByTestId, queryByTestId } = renderWithChakra(companionTree());
    await waitFor(() => expect(document.querySelector('.fredo-companion-avatar')).not.toBeNull());
    await waitFor(() => expect(getActiveCompanionEntity()?.surface).toBe('overlay'));

    act(() => {
      requestCompanionComposerOpen({ source: 'command-bar-ask', appId: 'wireframe', focus: true });
    });
    await waitFor(() => expect(queryByTestId(COMPANION_COMPOSER_TESTID)).not.toBeNull());

    const root = getByTestId(COMPANION_COMPOSER_TESTID) as HTMLElement;
    const offenders = inlineMotionOffenders(root);
    expect(
      offenders,
      `the rendered composer introduced inline motion style(s): ${offenders.join('; ')}`,
    ).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

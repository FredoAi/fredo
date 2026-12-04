/**
 * Spec #3345 Landing B, ST-6 — the window-identity addressability pin (R-2c, R-2e
 * addressability half).
 *
 * AC6's addressability half: the companion names the window it is asking about by a
 * STABLE identity, DISTINCT per window, and NOT `'main'` for an app window. This
 * suite pins the two halves:
 *
 *   - the PURE resolver (`hostingIdFromLabel`) over the shipped label vocabulary —
 *     `app-wireframe === 'app-wireframe'`, `!== 'main'`, distinct across two app
 *     windows — plus a REDDENING CONTROL that reproduces today's `MY_WINDOW`
 *     behaviour (every app window collapses onto `'main'`) and shows the
 *     addressability predicate FAILS under it;
 *   - the RUNTIME reader (`readHostingWebviewId`) — the Tauri label through the
 *     `adapterBridge` seam, the `?view=` fallback when Tauri is absent, and the
 *     module-scoped cache.
 *
 * `MY_WINDOW` is deliberately NOT touched (it is a preservation invariant, G-514);
 * this suite asserts the NEW identity, never the old one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adapterBridge } from '../../utils/adapterBridge';
import {
  hostingIdFromLabel,
  readHostingWebviewId,
  resetHostingWebviewIdForTests,
} from '../windowIdentity';

const BRIDGE = window as unknown as Record<string, unknown>;

/** The addressability predicate: no identity is `main`, and all are distinct. */
function addressabilityHolds(ids: readonly string[]): boolean {
  return ids.every((id) => id !== 'main') && new Set(ids).size === ids.length;
}

describe('#3345 ST-6 — window identity (AC6 addressability)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    delete BRIDGE.__TAURI_INTERNALS__;
    window.history.replaceState({}, '', '/');
    resetHostingWebviewIdForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete BRIDGE.__TAURI_INTERNALS__;
    window.history.replaceState({}, '', '/');
    resetHostingWebviewIdForTests();
  });

  describe('hostingIdFromLabel — the pure addressability resolver', () => {
    it('R-2c: an app-window label resolves to itself and NEVER to "main"', () => {
      expect(hostingIdFromLabel('app-wireframe')).toBe('app-wireframe');
      expect(hostingIdFromLabel('app-wireframe')).not.toBe('main');
    });

    it('R-2c: two distinct app windows resolve to DISTINCT identities', () => {
      expect(hostingIdFromLabel('app-mission-monitor')).toBe('app-mission-monitor');
      expect(hostingIdFromLabel('app-wireframe')).not.toBe(
        hostingIdFromLabel('app-mission-monitor'),
      );
    });

    it('resolves the full Tauri label vocabulary by identity', () => {
      for (const label of [
        'main',
        'terminal',
        'doom',
        'app-wireframe',
        'installed-qa3244-untaught',
      ]) {
        expect(hostingIdFromLabel(label)).toBe(label);
      }
      // A blank label is the only window without a distinct identity → main.
      expect(hostingIdFromLabel('   ')).toBe('main');
    });

    it('R-2c REDDENING CONTROL: collapsing app windows onto "main" FAILS addressability', () => {
      // The shipped resolver satisfies the addressability predicate...
      const shipped = [
        hostingIdFromLabel('app-wireframe'),
        hostingIdFromLabel('app-mission-monitor'),
      ];
      expect(addressabilityHolds(shipped)).toBe(true);

      // ...and the DEFECT reddens it. Today's `MY_WINDOW` reports `'main'` for every
      // `app-*` window (it only inspects `?view=terminal`), collapsing two distinct
      // windows onto one non-distinct, `'main'` identity.
      const myWindow = (_label: string): string => 'main';
      const defective = [
        myWindow('app-wireframe'),
        myWindow('app-mission-monitor'),
      ];
      expect(addressabilityHolds(defective)).toBe(false);
    });
  });

  describe('readHostingWebviewId — the runtime reader', () => {
    it('reads the Tauri window label through the adapterBridge seam', () => {
      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue('app-wireframe');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('app-wireframe');
    });

    it('falls back to ?view= when Tauri is absent (app window)', () => {
      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue(null);
      window.history.replaceState({}, '', '?view=app&id=wireframe');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('app-wireframe');
    });

    it('falls back to main / terminal / doom from ?view=', () => {
      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue(null);

      window.history.replaceState({}, '', '/');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('main');

      window.history.replaceState({}, '', '?view=terminal');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('terminal');

      window.history.replaceState({}, '', '?view=doom');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('doom');
    });

    it('caches the identity module-scoped after the first resolve', () => {
      const spy = vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue('app-wireframe');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('app-wireframe');
      // A later label change does not move the cached identity (a window is stable).
      spy.mockReturnValue('app-something-else');
      expect(readHostingWebviewId()).toBe('app-wireframe');
    });

    it('adapterBridge.getWindowLabel reads the runtime-injected Tauri label (no static import)', () => {
      BRIDGE.__TAURI_INTERNALS__ = { metadata: { currentWebview: { label: 'app-probe' } } };
      expect(adapterBridge.getWindowLabel()).toBe('app-probe');

      BRIDGE.__TAURI_INTERNALS__ = { metadata: { currentWindow: { label: 'main' } } };
      expect(adapterBridge.getWindowLabel()).toBe('main');

      delete BRIDGE.__TAURI_INTERNALS__;
      expect(adapterBridge.getWindowLabel()).toBeNull();
    });
  });

  describe('the no-static-import invariant (engineering rule)', () => {
    const HERE = path.dirname(fileURLToPath(import.meta.url));
    const WINDOW_IDENTITY = path.resolve(HERE, '..', 'windowIdentity.ts');
    const TAURI_ADAPTER = path.resolve(HERE, '..', '..', '..', 'app', 'adapters', 'TauriAdapter.ts');
    // Built from parts so this pin never contains the bare module id as a plain token.
    const STATIC_IMPORT = new RegExp("^\\s*import\\s[^;]*?from\\s*['\"]@tauri-apps/api", 'm');

    it('windowIdentity.ts and TauriAdapter.ts carry no STATIC @tauri-apps/api import', () => {
      expect(readFileSync(WINDOW_IDENTITY, 'utf8')).not.toMatch(STATIC_IMPORT);
      expect(readFileSync(TAURI_ADAPTER, 'utf8')).not.toMatch(STATIC_IMPORT);
      // Non-vacuity: the detector matches a planted static import.
      expect("import { getCurrentWindow } from '@tauri-apps/api/window';").toMatch(STATIC_IMPORT);
    });
  });
});

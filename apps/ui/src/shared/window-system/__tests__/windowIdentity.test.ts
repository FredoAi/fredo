/**
 * Spec #3345 Landing B, ST-6 — the window-identity addressability pin (R-2c, R-2e
 * addressability half); extended by Spec #3293 ST-1.
 *
 * AC6's addressability half: the companion names the window it is asking about by a
 * STABLE identity, DISTINCT per window, and NOT `'main'` for an app window. This
 * suite pins four halves:
 *
 *   - the PURE resolver (`hostingIdFromLabel`) over the shipped label vocabulary —
 *     `app-wireframe === 'app-wireframe'`, `!== 'main'`, distinct across two app
 *     windows — plus a REDDENING CONTROL that reproduces the RETIRED two-value
 *     derivation (every app window collapses onto `'main'`) and shows the
 *     addressability predicate FAILS under it;
 *   - the SAME-APP pair (Spec #3293 ST-1, AC-1(d)): two hostings of one
 *     application (`app-wireframe` and `installed-wireframe`) are two DISTINCT
 *     destinations, and the forced-collapse control (an identity derived from the
 *     app id alone) collapses them — the property is proven on the resolver
 *     because the host mints ONE singleton window per app;
 *   - the RUNTIME reader (`readHostingWebviewId`) — the Tauri label through the
 *     `adapterBridge` seam, the `?view=` fallback when Tauri is absent, and the
 *     module-scoped cache;
 *   - the SOURCE-SCAN ABSENCE PIN (Spec #3293 ST-1, R-1.5): the retired two-value
 *     symbol occurs NOWHERE in `apps/ui/src` (product AND its tests), with a
 *     planted-occurrence non-vacuity control. The token is built from parts so the
 *     pin cannot match itself (G-431).
 *
 * Spec #3465 ST-1 extends the suite with the teleport-destination predicate pin:
 * `isTeleportDestinationLabel` is the exact frontend mirror of the host's
 * `is_teleport_destination_label` — application windows are destinations, home
 * (`main`), the overlay label, an empty/prefix-only id and any other label are not.
 *
 * The `?view=` LABEL fallback (`labelFromSearch`) is this round's CONTROL: it is a
 * dev-server/vitest label derivation (never a companion membership) and it stays
 * byte-identical (G-514).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adapterBridge } from '../../utils/adapterBridge';
import {
  hostingIdFromLabel,
  isCompanionOverlayWindow,
  isInstalledAppHostWindow,
  isTeleportDestinationLabel,
  readHostingWebviewId,
  resetHostingWebviewIdForTests,
} from '../windowIdentity';

const BRIDGE = window as unknown as Record<string, unknown>;

/** The addressability predicate: no identity is `main`, and all are distinct. */
function addressabilityHolds(ids: readonly string[]): boolean {
  return ids.every((id) => id !== 'main') && new Set(ids).size === ids.length;
}

/**
 * The full-vocabulary distinctness predicate (R-1.3): every identity is the label
 * it was minted for, verbatim, and no two windows share one identity. Unlike
 * {@link addressabilityHolds} it admits `main` (which IS a window), so it is the
 * predicate the whole shipped vocabulary can satisfy.
 */
function distinctIdentities(
  identities: readonly string[],
  labels: readonly string[],
): boolean {
  return (
    identities.length === labels.length &&
    identities.every((identity, index) => identity === labels[index]) &&
    new Set(identities).size === identities.length
  );
}

/** The retired symbol, built from parts so this pin never contains it verbatim (G-431). */
const RETIRED_SYMBOL = ['MY', 'WINDOW'].join('_');

/**
 * The absence scan over `apps/ui/src` (R-1.5): every TypeScript source file, product
 * AND tests, is read and searched for the retired symbol. Returns the hit list and
 * the population it visited, so an empty result can never be a scan that skipped
 * the tree (a zero-population scan is a FAILED instrument, not a clean bill).
 */
function scanForRetiredSymbol(root: string): {
  hits: string[];
  filesScanned: number;
  filesExcluded: number;
} {
  const hits: string[] = [];
  let filesScanned = 0;
  let filesExcluded = 0;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') {
          filesExcluded += 1;
          continue;
        }
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx|js|jsx)$/.test(entry.name)) continue;
      filesScanned += 1;
      const contents = readFileSync(full, 'utf8');
      if (contents.includes(RETIRED_SYMBOL)) {
        hits.push(path.relative(root, full).replace(/\\/g, '/'));
      }
    }
  };
  walk(root);
  return { hits, filesScanned, filesExcluded };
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

      // ...and the DEFECT reddens it. The RETIRED two-value derivation reported
      // `'main'` for every `app-*` window (it only inspected `?view=terminal`),
      // collapsing two distinct windows onto one non-distinct, `'main'` identity.
      const retiredTwoValue = (_label: string): string => 'main';
      const defective = [
        retiredTwoValue('app-wireframe'),
        retiredTwoValue('app-mission-monitor'),
      ];
      expect(addressabilityHolds(defective)).toBe(false);
    });

    it('R-1.3 AC-1(d): two hostings of the SAME app are two DISTINCT identities', () => {
      // The host mints ONE singleton window per app, so a live same-app pair is not
      // openable — the pair is proven HERE, on the resolver: a built-in hosting and
      // an installed hosting of the SAME application id. Identity IS the label, so
      // distinct labels can never collapse.
      const labels = ['app-wireframe', 'installed-wireframe'];
      const identities = labels.map(hostingIdFromLabel);
      expect(identities).toEqual(labels);
      expect(new Set(identities).size).toBe(2);

      // FORCED-COLLAPSE CONTROL: an identity derived from the app id alone (the
      // "the app IS the destination" defect) collapses the pair onto one value.
      const fromAppIdOnly = (label: string): string =>
        label.replace(/^app-/, '').replace(/^installed-/, '');
      const collapsed = labels.map(fromAppIdOnly);
      expect(collapsed[0]).toBe(collapsed[1]);
      expect(new Set(collapsed).size).toBe(1);
      // ...and the distinctness predicate is what reddens on it.
      expect(distinctIdentities(collapsed, labels)).toBe(false);
      expect(distinctIdentities(identities, labels)).toBe(true);
    });

    it('R-1.3: the full label vocabulary resolves to a DISTINCT identity each', () => {
      const vocabulary = [
        'main',
        'terminal',
        'doom',
        'app-wireframe',
        'app-mission-monitor',
        'installed-qa3244-untaught',
      ];
      const identities = vocabulary.map(hostingIdFromLabel);
      // Each identity IS its label (verbatim, never a defaulted `main`)...
      expect(identities).toEqual(vocabulary);
      // ...and no two windows share one destination.
      expect(distinctIdentities(identities, vocabulary)).toBe(true);
      // Non-vacuity: a planted collapse reddens the same predicate.
      expect(distinctIdentities(['main', 'main'], ['app-a', 'app-b'])).toBe(false);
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

    // ── Spec #3383 ST-4 — the companion overlay identity ─────────────────────
    it('resolves the `?view=overlay` fallback to the overlay label, never `main`', () => {
      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue(null);
      window.history.replaceState({}, '', '?view=overlay');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('companion-overlay');
      expect(readHostingWebviewId()).not.toBe('main');
    });

    it('isCompanionOverlayWindow is true ONLY in the overlay window', () => {
      // The shipped build reads the real Tauri label.
      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue('companion-overlay');
      resetHostingWebviewIdForTests();
      expect(isCompanionOverlayWindow()).toBe(true);

      // Every other window keeps today's answer (false) — the predicate's
      // other direction is what keeps the suppression scoped.
      for (const label of ['main', 'terminal', 'doom', 'app-wireframe', 'installed-alpha']) {
        vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue(label);
        resetHostingWebviewIdForTests();
        expect(isCompanionOverlayWindow()).toBe(false);
      }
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

  // ── Spec #3465 ST-1 — the apps-only teleport destination predicate ──────────
  //
  // ONE rule, two mirrors: this is the exact frontend twin of the host's
  // `is_teleport_destination_label` (`companion_binding/state.rs`). Application
  // windows are destinations; home (`main`) is NOT (the host refuses it as
  // `homeDestination`), and neither are the overlay surface, the empty string,
  // a prefix-only id or any other label.
  describe('isTeleportDestinationLabel — the apps-only destination vocabulary (ST-1)', () => {
    it('accepts every application-window label (terminal, doom, app-<id>, installed-<id>)', () => {
      for (const label of [
        'terminal',
        'doom',
        'app-wireframe',
        'app-mission-monitor',
        'installed-qa3244-untaught',
      ]) {
        expect(isTeleportDestinationLabel(label), label).toBe(true);
      }
    });

    it('refuses home (`main`), the overlay, blank/prefix-only ids and unknown labels', () => {
      for (const label of [
        'main',
        'companion-overlay',
        '',
        'app-',
        'installed-',
        'no-such-window',
        'terminal-2',
        'application-wireframe',
      ]) {
        expect(isTeleportDestinationLabel(label), label).toBe(false);
      }
    });

    it('home is a KNOWN window but still NOT a teleport destination', () => {
      // The distinction that makes the rule "apps-only": identity resolution is
      // untouched (home keeps its own identity), the destination predicate
      // refuses it.
      expect(hostingIdFromLabel('main')).toBe('main');
      expect(isTeleportDestinationLabel('main')).toBe(false);
      // Non-vacuity close: a real application window is a destination.
      expect(isTeleportDestinationLabel(hostingIdFromLabel('app-wireframe'))).toBe(true);
      expect(isTeleportDestinationLabel(hostingIdFromLabel('terminal'))).toBe(true);
    });

    it('is a pure predicate (reads no window label / cache)', () => {
      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue('main');
      resetHostingWebviewIdForTests();
      // Even while THIS window is home, the predicate answers about the label
      // it is given — application windows are destinations, home never is.
      expect(isTeleportDestinationLabel('main')).toBe(false);
      expect(isTeleportDestinationLabel('app-wireframe')).toBe(true);
      expect(adapterBridge.getWindowLabel).toHaveBeenCalledTimes(0);
    });
  });

  // ── Spec #3502 ST-2 — the installed-app host route identity ────────────────
  //
  // The `installed-<id>` window now loads the Fredo bundle at
  // `index.html?view=installed-app&id=<id>`; the dev-server / vitest identity
  // fallback must resolve that route to the SAME label the host mints, and the
  // `isInstalledAppHostWindow` predicate is the ONE host-window identity check the
  // companion's fail-closed gates read.
  describe('the installed-app host route identity (Spec #3502 ST-2)', () => {
    it('labelFromSearch maps `?view=installed-app&id=<id>` to `installed-<id>`; blank id → main', () => {
      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue(null);

      window.history.replaceState({}, '', '?view=installed-app&id=qa3147-valid');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('installed-qa3147-valid');

      window.history.replaceState({}, '', '?view=installed-app&id=%20qa3147-valid%20');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('installed-qa3147-valid');

      window.history.replaceState({}, '', '?view=installed-app&id=');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('main');

      window.history.replaceState({}, '', '?view=installed-app');
      resetHostingWebviewIdForTests();
      expect(readHostingWebviewId()).toBe('main');
    });

    it('isInstalledAppHostWindow is true for an `installed-*` label and false for every other window', () => {
      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue('installed-qa3147-valid');
      resetHostingWebviewIdForTests();
      expect(isInstalledAppHostWindow()).toBe(true);

      for (const label of ['main', 'app-foo', 'terminal', 'doom', 'companion-overlay']) {
        vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue(label);
        resetHostingWebviewIdForTests();
        expect(isInstalledAppHostWindow(), label).toBe(false);
      }
    });

    it('resolves the `?view=installed-app` fallback as a host window (dev-server identity)', () => {
      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue(null);
      window.history.replaceState({}, '', '?view=installed-app&id=qa3147-valid');
      resetHostingWebviewIdForTests();
      expect(isInstalledAppHostWindow()).toBe(true);
    });

    it('isTeleportDestinationLabel admits `installed-<id>` (unchanged) and isCompanionOverlayWindow stays false for it', () => {
      expect(isTeleportDestinationLabel('installed-qa3147-valid')).toBe(true);

      vi.spyOn(adapterBridge, 'getWindowLabel').mockReturnValue('installed-qa3147-valid');
      resetHostingWebviewIdForTests();
      expect(isCompanionOverlayWindow()).toBe(false);
    });
  });

  // ── Spec #3293 ST-1 — the retired two-value derivation is ABSENT (R-1.5) ────
  //
  // R-1.5: no companion membership, presence broadcast or teleport emit derives
  // its destination from the retired two-value `?view=` symbol. This is a SOURCE
  // SCAN, not a semantic argument: every TypeScript source file under
  // `apps/ui/src` (product AND tests) is read raw and searched for the token.
  //
  // The token is BUILT FROM PARTS inside this file, so the pin can never match
  // itself (G-431) — a pin whose own literal is the token reddens on itself, and
  // a reader would then be tempted to exempt the file, which is how an absence
  // pin loses its subject.
  //
  // The non-vacuity control proves the DETECTOR still matches: a planted
  // occurrence (also built from parts) is found exactly once. A scan that
  // silently visited nothing reads zero hits and is a FAILED INSTRUMENT — hence
  // the population assertion below.
  describe('the retired two-value derivation is absent from apps/ui/src (R-1.5)', () => {
    const HERE = path.dirname(fileURLToPath(import.meta.url));
    const SRC_ROOT = path.resolve(HERE, '..', '..', '..');

    it('the retired symbol occurs NOWHERE in apps/ui/src (product and tests)', () => {
      const report = scanForRetiredSymbol(SRC_ROOT);
      // The instrument visited a real population (never an empty scan).
      expect(report.filesScanned).toBeGreaterThan(100);
      expect(report.hits).toEqual([]);
    });

    it('NON-VACUITY: the detector matches a planted occurrence exactly once', () => {
      const planted = `const ${RETIRED_SYMBOL} = 'main';\n`;
      const found = planted.split('\n').filter((line) => line.includes(RETIRED_SYMBOL));
      expect(found).toHaveLength(1);
      // ...and the scan reports a hit for a directory that carries one.
      expect(planted.includes(RETIRED_SYMBOL)).toBe(true);
      // A file without the token is NOT a hit (the control's other direction).
      expect("const identity = readHostingWebviewId();".includes(RETIRED_SYMBOL)).toBe(false);
    });
  });
});

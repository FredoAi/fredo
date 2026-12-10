/**
 * Window identity — the stable per-window hosting identity (Spec #3345, Landing B,
 * ST-6).
 *
 * AC6's addressability half needs the companion to NAME the window it is asking
 * about by a STABLE identity, DISTINCT per window, and NOT `'main'` for an
 * application window. That identity is the **Tauri window label** — minted by Tauri,
 * unique per window, and the same value #3293 will use as a teleport destination.
 *
 * Label vocabulary (Tauri mints every one of these):
 *   `main` | `terminal` | `doom` | `app-<appId>` | `installed-<id>`
 *
 * # No static `@tauri-apps/api` import (engineering rule)
 *
 * The label is read through the `adapterBridge` seam (`getWindowLabel`), whose Tauri
 * adapter reads the RUNTIME-INJECTED `__TAURI_INTERNALS__.metadata` that Tauri
 * installs — the exact value `@tauri-apps/api`'s `getCurrentWebviewWindow().label`
 * returns. It is read directly (never a static `@tauri-apps/api` import, which would
 * break every non-Tauri build) and SYNCHRONOUSLY, so the identity contract stays
 * synchronous. When no Tauri label is available (the dev server / vitest), the
 * identity is derived from `?view=` (`main` | `terminal` | `doom` | `app-<appId>`).
 *
 * # The companion membership reads THIS identity (Spec #3293 ST-1)
 *
 * The two-value `?view=` derivation the companion used to own (two copies, one in
 * `components/companion/CompanionEntity.tsx` and one in
 * `contexts/CompanionContext.tsx`) is RETIRED: it derived from `?view=terminal`
 * alone and therefore reported `'main'` for an `app-*` window — the defect this
 * module's identity exists to fix. #3293 re-pointed every companion consumer
 * (teleport membership, presence `from`, teleport emit) onto
 * {@link readHostingWebviewId}, so the identity a teleport addresses IS the label
 * the host minted. No two-value derivation exists anywhere in `apps/ui/src`; the
 * absence is pinned by `__tests__/windowIdentity.test.ts` (a source scan plus a
 * planted-occurrence non-vacuity control).
 *
 * The `?view=` fallback below is a LABEL derivation for the dev server / vitest,
 * never a companion membership: it already resolves `app-<appId>` and it is this
 * round's CONTROL (byte-identical, G-514).
 */
import { adapterBridge } from '../utils/adapterBridge';

/**
 * The stable per-window identity — the Tauri window label.
 *
 * `'main' | 'terminal' | 'doom' | 'app-<appId>' | 'installed-<id>'`. Distinct per
 * window by construction (Tauri mints the label); NEVER `'main'` for an app window.
 */
export type HostingWebviewId = string;

/** The main webview's label — the identity a window with no other label resolves to. */
const MAIN_HOSTING_ID = 'main';

/**
 * Resolve a window label to its hosting identity (pure — the addressability pin).
 *
 * The Tauri label scheme already IS the identity vocabulary (`app-<appId>` is both
 * the label and the identity), so this resolver is the ONE normalization point for a
 * raw label: an empty/blank label resolves to `'main'` (the only window without a
 * distinct label), every real label resolves to itself. Keeping it a single function
 * means a future label-scheme change has exactly one place to land.
 */
export function hostingIdFromLabel(label: string): HostingWebviewId {
  const trimmed = label.trim();
  return trimmed.length > 0 ? trimmed : MAIN_HOSTING_ID;
}

/**
 * Derive a label from the `?view=` query when Tauri is absent (dev server / vitest):
 *   `?view=terminal`        → `terminal`
 *   `?view=doom`            → `doom`
 *   `?view=app&id=<appId>`  → `app-<appId>`
 *   anything else / no view → `main`
 *
 * Mirrors `Router.tsx`'s route resolution and `StandaloneAppWindow.readStandaloneAppId`
 * (the `?view=app&id=<appId>` app window Tauri builds with label `app-<appId>`).
 */
function labelFromSearch(search: string): string {
  const params = new URLSearchParams(search);
  const view = params.get('view');
  if (view === 'terminal') return 'terminal';
  if (view === 'doom') return 'doom';
  if (view === 'app') {
    const id = params.get('id')?.trim();
    return id ? `app-${id}` : MAIN_HOSTING_ID;
  }
  return MAIN_HOSTING_ID;
}

/**
 * The module-scoped cache. The identity is stable for the life of the webview (a
 * window's label never changes), so it is resolved once and reused — the same
 * identity is reported on every read (a `gatherHostingSnapshots` request reads it
 * per call; the cache keeps the answer constant).
 */
let cachedHostingId: HostingWebviewId | null = null;

/**
 * The CURRENT window's identity.
 *
 * Primary: the Tauri window label, read through the `adapterBridge` seam (the
 * runtime-injected label — never a static `@tauri-apps/api` import). Cached
 * module-scoped after the first resolve.
 *
 * Fallback (Tauri absent — dev server / vitest): derived from `?view=`.
 */
export function readHostingWebviewId(): HostingWebviewId {
  if (cachedHostingId !== null) return cachedHostingId;
  const tauriLabel = adapterBridge.getWindowLabel();
  const label = tauriLabel !== null ? tauriLabel : labelFromSearch(window.location.search);
  cachedHostingId = hostingIdFromLabel(label);
  return cachedHostingId;
}

/**
 * Test-only: drop the module-scoped cache so a test can re-resolve the identity
 * under a different `?view=` / mocked label. Production never resets it — a
 * window's identity is stable for its lifetime.
 */
export function resetHostingWebviewIdForTests(): void {
  cachedHostingId = null;
}

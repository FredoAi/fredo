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
 *   `main` | `terminal` | `doom` | `app-<appId>` | `installed-<id>` | `companion-overlay`
 *
 * # No static `@tauri-apps/api` import (engineering rule)
 *
 * The label is read through the `adapterBridge` seam (`getWindowLabel`), whose Tauri
 * adapter reads the RUNTIME-INJECTED `__TAURI_INTERNALS__.metadata` that Tauri
 * installs — the exact value `@tauri-apps/api`'s `getCurrentWebviewWindow().label`
 * returns. It is read directly (never a static `@tauri-apps/api` import, which would
 * break every non-Tauri build) and SYNCHRONOUSLY, so the identity contract stays
 * synchronous. When no Tauri label is available (the dev server / vitest), the
 * identity is derived from `?view=` (`main` | `terminal` | `doom` | `app-<appId>` | `installed-<id>` | `companion-overlay`).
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
 * `'main' | 'terminal' | 'doom' | 'app-<appId>' | 'installed-<id>' | 'companion-overlay'`. Distinct per
 * window by construction (Tauri mints the label); NEVER `'main'` for an app window.
 */
export type HostingWebviewId = string;

/** The main webview's label — the identity a window with no other label resolves to. */
const MAIN_HOSTING_ID = 'main';

/**
 * The companion OVERLAY window's label (Spec #3383 ST-4).
 *
 * The overlay is a THIRD window class, not a built-in `app-*` label: it is the
 * always-on-top surface Fredo is drawn over a third-party window in. It loads
 * Fredo's OWN bundle at `index.html?view=overlay`, and it holds a dedicated
 * least-privilege capability — so it may emit no global event and owns no
 * capture/order grant. This constant is the ONE source of the label on the
 * frontend (the host mints it in `infrastructure/companion_overlay.rs`).
 */
export const COMPANION_OVERLAY_WINDOW_LABEL = 'companion-overlay';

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
 *   `?view=terminal`                        → `terminal`
 *   `?view=doom`                            → `doom`
 *   `?view=app&id=<appId>`                  → `app-<appId>`
 *   `?view=installed-app&id=<id>`           → `installed-<id>`
 *   `?view=overlay`                         → `companion-overlay`
 *   anything else / no view                 → `main`
 *
 * Mirrors `Router.tsx`'s route resolution and `StandaloneAppWindow.readStandaloneAppId`
 * (the `?view=app&id=<appId>` app window Tauri builds with label `app-<appId>`).
 * The `overlay` branch (Spec #3383 ST-4) keeps the dev-server / vitest identity
 * honest: without it the overlay window would resolve to `main` there, while the
 * shipped build reads the real Tauri label (`readHostingWebviewId`, below).
 * The `installed-app` branch (Spec #3502 ST-2) does the same for the installed-app
 * host window (`?view=installed-app&id=<id>`, label `installed-<id>`; a blank id
 * resolves to `main`).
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
  if (view === 'installed-app') {
    const id = params.get('id')?.trim();
    return id ? `installed-${id}` : MAIN_HOSTING_ID;
  }
  if (view === 'overlay') return COMPANION_OVERLAY_WINDOW_LABEL;
  return MAIN_HOSTING_ID;
}

/**
 * Is THIS window the companion OVERLAY (Spec #3383 ST-4)?
 *
 * The ONE identity predicate every overlay consumer reads — the route/Toaster
 * gates, the opaque-body suppression, the presence suppression, the composer's
 * region control, the order confirmation, the avatar title and the teleport
 * gesture. One source, so "which window is the overlay" can never drift between
 * five call sites.
 */
export function isCompanionOverlayWindow(): boolean {
  return readHostingWebviewId() === COMPANION_OVERLAY_WINDOW_LABEL;
}

/**
 * Is THIS window an installed third-party app HOST window (Spec #3502 ST-2)?
 *
 * True iff the hosting identity starts with `installed-` — the label the host
 * mints for an installed application's window (`installed-<id>`). The companion
 * reads this predicate to fail closed on the affordances the `installed-*` named
 * capability set cannot serve (no voice hold-to-talk promise, no order
 * confirmation control), the same treatment the overlay window has. False in
 * every built-in window (`main`, `app-<id>`, `terminal`, `doom`) and in the
 * overlay.
 */
export function isInstalledAppHostWindow(): boolean {
  return readHostingWebviewId().startsWith('installed-');
}

/**
 * Is `label` a window Fredo may TELEPORT to (Spec #3465 ST-1)?
 *
 * The exact frontend mirror of the host predicate
 * `is_teleport_destination_label` in
 * `apps/tauri/src-tauri/src/applications/companion_binding/state.rs` — ONE rule,
 * two mirrors, so the emitters/listener and the host authority agree.
 *
 * True iff `label` is a built-in single-application window (`terminal`, `doom`)
 * or a non-empty `app-<appId>` / `installed-<id>` label. HOME (`main`) is NOT a
 * destination (the host refuses it as `homeDestination`), and neither is the
 * companion overlay's own label (`companion-overlay`), the empty string, or any
 * other label.
 */
export function isTeleportDestinationLabel(label: string): boolean {
  return (
    label === 'terminal' ||
    label === 'doom' ||
    (label.startsWith('app-') && label.length > 'app-'.length) ||
    (label.startsWith('installed-') && label.length > 'installed-'.length)
  );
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

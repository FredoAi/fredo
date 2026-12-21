/**
 * installedAppRelay — the HOST half of the installed-app host→frame relay
 * (Spec #3564 ST-2).
 *
 * The Rust eval statements (`theme_push.rs` `apply_theme_statement`; `beacon.rs`
 * `report_agent_statement` / `run_order_statement`) land in the host-bundle
 * document (`InstalledAppHost` route). The third-party app itself is framed in a
 * cross-origin `fredoapp` `<iframe>` the parent document cannot script, so this
 * installer gives the host document the relay global those statements call:
 *
 *     window.__FREDO_HOST_RELAY__ = {
 *       applyTheme(payload),
 *       reportAgent(nonce, maxNodes),
 *       runOrder(nonce, stepsJson, maxNodes),
 *     }
 *
 * Each method posts ONE of three `window.postMessage` envelopes to the framed
 * document at its EXACT origin (`targetOrigin = frameOrigin`, never `'*'`):
 *
 *     fredo-relay:theme         { type, payload }
 *     fredo-relay:report-agent  { type, nonce, maxNodes }
 *     fredo-relay:run-order     { type, nonce, stepsJson, maxNodes }
 *
 * The frame-side listener (`installed_apps/relay.js`, ST-1) validates source,
 * origin and the exact field set, then dispatches to the frame's existing seam
 * globals (`__FREDO_APPLY_THEME__` / `__FREDO_REPORT_AGENT__` /
 * `__FREDO_RUN_ORDER__`). No envelope carries an optional field.
 *
 * # Lifecycle
 *
 * `InstalledAppHost` installs the relay in an effect keyed on the app id and
 * removes it on cleanup. Messages posted before the iframe has fired `load` are
 * HELD — at most ONE per envelope type (latest wins) — and flushed in one pass
 * on the load event. A method returns `true` when the envelope was posted or
 * queued, and `false` when there is no frame / `contentWindow` (or the target
 * origin is not postable); it never throws.
 *
 * No new global beyond the relay itself, no DOM node, no Tauri command, event,
 * permission, capability or CSP directive: the relay is a `postMessage`
 * exchange between two documents that already share the window's named
 * capability set.
 */

/** The host-bundle document global the Rust eval statements call (`HOST_RELAY_GLOBAL`). */
export const HOST_RELAY_GLOBAL = '__FREDO_HOST_RELAY__';

/** The relay method the theme statement calls (`HOST_RELAY_APPLY_THEME`). */
export const HOST_RELAY_APPLY_THEME = 'applyTheme';

/** The relay method the agent-snapshot statement calls (`HOST_RELAY_REPORT_AGENT`). */
export const HOST_RELAY_REPORT_AGENT = 'reportAgent';

/** The relay method the order-run statement calls (`HOST_RELAY_RUN_ORDER`). */
export const HOST_RELAY_RUN_ORDER = 'runOrder';

/** The theme envelope `type` (`RELAY_TYPE_THEME`). */
export const RELAY_TYPE_THEME = 'fredo-relay:theme';

/** The agent-snapshot envelope `type` (`RELAY_TYPE_REPORT_AGENT`). */
export const RELAY_TYPE_REPORT_AGENT = 'fredo-relay:report-agent';

/** The order-run envelope `type` (`RELAY_TYPE_RUN_ORDER`). */
export const RELAY_TYPE_RUN_ORDER = 'fredo-relay:run-order';

/**
 * The host relay contract the backend statements call. Every method returns
 * `true` when the envelope was posted or queued, `false` otherwise.
 */
export interface InstalledAppHostRelay {
  applyTheme(payload: string): boolean;
  reportAgent(nonce: string, maxNodes: number): boolean;
  runOrder(nonce: string, stepsJson: string, maxNodes: number): boolean;
}

/** The three exact envelopes — each carries ONLY its declared fields. */
type ThemeRelayEnvelope = { type: typeof RELAY_TYPE_THEME; payload: string };
type ReportAgentRelayEnvelope = {
  type: typeof RELAY_TYPE_REPORT_AGENT;
  nonce: string;
  maxNodes: number;
};
type RunOrderRelayEnvelope = {
  type: typeof RELAY_TYPE_RUN_ORDER;
  nonce: string;
  stepsJson: string;
  maxNodes: number;
};
type RelayEnvelope = ThemeRelayEnvelope | ReportAgentRelayEnvelope | RunOrderRelayEnvelope;

/**
 * Is the target origin usable for `postMessage`? A blank origin and the
 * wildcard `'*'` are refused — the relay only ever addresses the framed
 * document's exact origin (`installedAppOrigin(protocol)`).
 */
function isPostableOrigin(origin: string): boolean {
  if (typeof origin !== 'string') return false;
  const trimmed = origin.trim();
  return trimmed.length > 0 && trimmed !== '*';
}

/**
 * Install the host relay for ONE framed installed-app document and return the
 * cleanup that removes it.
 *
 * @param iframe      the framed document element (or `null` on the unknown-id
 *                    fallback route — the relay is still installed so an eval is
 *                    a harmless `false`, never a throw)
 * @param frameOrigin the framed document's exact origin; used as `targetOrigin`
 *                    on every post and never replaced with `'*'`
 * @returns cleanup — deletes the global and clears the pending queue
 */
export function installInstalledAppHostRelay(
  iframe: HTMLIFrameElement | null,
  frameOrigin: string,
): () => void {
  /** Latest envelope per type, held until the frame fires `load`. */
  const pending = new Map<string, RelayEnvelope>();
  let frameLoaded = false;

  /** The frame's window, or `null` when absent/unreadable (never throws). */
  const frameWindow = (): Window | null => {
    if (!iframe) return null;
    try {
      return iframe.contentWindow;
    } catch {
      return null;
    }
  };

  /** Post one envelope to the exact frame origin; `false` if it cannot post. */
  const post = (envelope: RelayEnvelope): boolean => {
    const target = frameWindow();
    if (!target) return false;
    try {
      target.postMessage(envelope, frameOrigin);
      return true;
    } catch {
      return false;
    }
  };

  /** Post now when the frame is loaded, else hold it (latest per type). */
  const send = (envelope: RelayEnvelope): boolean => {
    if (!isPostableOrigin(frameOrigin)) return false;
    if (!frameWindow()) return false;
    if (!frameLoaded) {
      pending.set(envelope.type, envelope);
      return true;
    }
    return post(envelope);
  };

  /** On `load`, the frame is ready: flush the held envelopes (latest per type). */
  const onLoad = (): void => {
    frameLoaded = true;
    const queued = Array.from(pending.values());
    pending.clear();
    for (const envelope of queued) {
      post(envelope);
    }
  };

  if (iframe) {
    try {
      iframe.addEventListener('load', onLoad);
    } catch {
      // A frame stub that is not an event target simply never flushes a held
      // envelope; posts still work once it reports loaded. Never throw.
    }
  }

  const relay: InstalledAppHostRelay = {
    applyTheme(payload: string): boolean {
      return send({ type: RELAY_TYPE_THEME, payload });
    },
    reportAgent(nonce: string, maxNodes: number): boolean {
      return send({ type: RELAY_TYPE_REPORT_AGENT, nonce, maxNodes });
    },
    runOrder(nonce: string, stepsJson: string, maxNodes: number): boolean {
      return send({ type: RELAY_TYPE_RUN_ORDER, nonce, stepsJson, maxNodes });
    },
  };

  const host = window as unknown as Record<string, unknown>;
  host[HOST_RELAY_GLOBAL] = relay;

  return () => {
    pending.clear();
    frameLoaded = false;
    if (iframe) {
      try {
        iframe.removeEventListener('load', onLoad);
      } catch {
        // Removing from a non-event-target stub is a no-op. Never throw.
      }
    }
    const cleanupHost = window as unknown as Record<string, unknown>;
    if (cleanupHost[HOST_RELAY_GLOBAL] === relay) {
      delete cleanupHost[HOST_RELAY_GLOBAL];
    }
  };
}

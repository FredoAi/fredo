/**
 * The host-mediated cross-webview gather (Spec #3345, Landing B, ST-5).
 *
 * AC6 requires an application's agent snapshot to be obtainable in EVERY webview
 * it renders in — the main webview, its own `app-<appId>` window, and a
 * third-party `installed-<id>` webview — and reported per application AND per
 * hosting webview. A single bundle's module-scoped seam (`readAppSnapshot`,
 * `index.ts`) can only see the apps registered in ITS OWN webview, so a
 * cross-webview read needs a mediator.
 *
 * The host is that mediator, and it is the ONLY authority that sees every webview:
 * it enumerates the EXPECTED hosting set (so an ABSENT webview reads
 * not-obtained, never silently absent — G-520), pulls each bundle webview over the
 * already-granted event channel (`default.json` `core:event:allow-emit` /
 * `allow-listen`), and reads each installed webview through ST-4's beacon seam.
 * This module is the frontend half: it emits the gather request and resolves the
 * host's merged reply.
 *
 * No new command and no new capability: the request/reply ride the event channel
 * the built-in windows already hold.
 */
import type { AppSnapshot } from './index';
import type { HostingWebviewId } from '../window-system/windowIdentity';
import { adapterBridge } from '../utils/adapterBridge';

/** One hosting webview's reading of one application. */
export interface HostingSnapshot {
  /** The answering window's `readHostingWebviewId()` (ST-6) — never `'main'` for an app window. */
  readonly hostingId: HostingWebviewId;
  /** The application the reading is for. */
  readonly appId: string;
  /**
   * The reading — `null` is the typed gap (this hosting cannot read the app:
   * unregistered here, not open, or silent). `null` is NEVER an empty snapshot
   * pretending to be a reading.
   */
  readonly snapshot: AppSnapshot | null;
}

/**
 * The frontend→host gather request. A separate channel from the installed-tier
 * outline/agent request events; it rides the already-granted event channel.
 */
export const HOSTING_GATHER_REQUEST_EVENT = 'fredo:app-agent:gather:request';

/** The host→frontend merged reply, correlated by `requestId`. */
export const HOSTING_GATHER_REPLY_EVENT = 'fredo:app-agent:gather:reply';

/** How long this seam waits for the host's merged reply before giving up (ms). */
export const HOSTING_GATHER_TIMEOUT_MS = 4000;

/** The request payload the frontend emits. */
export interface HostingGatherRequest {
  readonly requestId: string;
  readonly appIds: readonly string[];
}

/** The host's merged reply shape. */
export interface HostingGatherReply {
  readonly requestId: string;
  readonly snapshots: readonly HostingSnapshot[];
}

/**
 * Gather one snapshot per (application, hosting webview) from every window that
 * renders the sampled applications (Spec #3345 ST-5).
 *
 * The host is the authority on the expected hosting set, so this call names only
 * the applications to sample: the host enumerates the hostings, pulls the bundle
 * windows, reads the installed windows through ST-4's seam, and merges. An empty
 * array is a legitimate "nothing gathered" the caller reports; it is never a
 * silent success.
 */
export function gatherHostingSnapshots(
  appIds: readonly string[],
): Promise<readonly HostingSnapshot[]> {
  const requestId = crypto.randomUUID();

  return new Promise<readonly HostingSnapshot[]>((resolve) => {
    let settled = false;
    let unlisten: (() => void) | undefined;

    const finish = (value: readonly HostingSnapshot[]): void => {
      if (settled) return;
      settled = true;
      if (unlisten) {
        unlisten();
      }
      clearTimeout(timer);
      resolve(value);
    };

    const timer = setTimeout(() => finish([]), HOSTING_GATHER_TIMEOUT_MS);

    void adapterBridge
      .listen<HostingGatherReply>(HOSTING_GATHER_REPLY_EVENT, (payload) => {
        if (!payload || payload.requestId !== requestId) return;
        finish(Array.isArray(payload.snapshots) ? payload.snapshots : []);
      })
      .then((stop) => {
        unlisten = stop;
        // ARM BEFORE ASK (Fix Plan round 6, ST-R6-1 — the round-5 carrier pattern).
        // `listen` returns a promise, so the handler is registered only in the
        // microtask after the call: an ask issued on the next statement leaves before
        // the handler exists, and a host reply faster than that registration is
        // dropped — leaving only the backstop, which reads exactly like "nothing
        // gathered".
        if (settled) {
          stop();
          return;
        }
        void adapterBridge.emit(HOSTING_GATHER_REQUEST_EVENT, {
          requestId,
          appIds,
        } satisfies HostingGatherRequest);
      })
      .catch(() => {
        // A registration that FAILED means the ask was never sent: settle this site's
        // existing fallback value (`:93`) rather than letting the backstop decide.
        // This site's result carries no token channel, so there is no token to widen
        // here — see the round-6 verification comment's reported disagreement.
        finish([]);
      });
  });
}

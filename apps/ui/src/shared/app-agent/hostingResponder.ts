/**
 * The BUNDLE-WINDOW hosting responder (Spec #3345, Landing B, ST-5).
 *
 * When the host gathers an application's agent snapshot across every webview it
 * renders in, a bundle webview (the main webview, or an `app-<appId>` window —
 * both run Fredo's own bundle) answers by reading its OWN `readAppSnapshot` and
 * naming itself with `readHostingWebviewId()` (ST-6). The host cannot read a
 * bundle's module-scoped app map from outside, so the bundle reports it.
 *
 * The host emits a pull event (broadcast; each answering bundle names its own
 * hosting); this module listens and replies on the request/reply pair. Both ride
 * the already-granted event channel — NO new command and NO new capability.
 *
 * Exactly ONE production call site per entry (`apps/tauri/src/main.tsx` — the
 * SERVED entry — and `apps/ui/src/main.tsx` — the dev entry): a second call in
 * one bundle would register a second listener and answer the same pull twice.
 */
import { adapterBridge } from '../utils/adapterBridge';
import { readAppSnapshot } from './index';
import type { AppSnapshot } from './index';
import { readHostingWebviewId } from '../window-system/windowIdentity';

/** The host→bundle-window pull event (one per gather). */
export const HOSTING_GATHER_PULL_EVENT = 'fredo:app-agent:gather:pull';

/** The bundle-window→host response event, correlated by `requestId`. */
export const HOSTING_GATHER_RESPOND_EVENT = 'fredo:app-agent:gather:respond';

/** The pull payload the host broadcasts. */
export interface HostingPullRequest {
  readonly requestId: string;
  readonly appIds: readonly string[];
}

/** One application's reading from this bundle window. */
export interface HostingResponderSnapshot {
  readonly appId: string;
  readonly snapshot: AppSnapshot | null;
}

/** The response this bundle window emits back to the host. */
export interface HostingResponderReply {
  readonly requestId: string;
  /** This window's `readHostingWebviewId()` (ST-6) — the host keys rows on it. */
  readonly hostingId: string;
  readonly snapshots: readonly HostingResponderSnapshot[];
}

/**
 * Install this bundle window's hosting responder (Spec #3345 ST-5).
 *
 * A pull from the host is answered with this window's identity and a per-app
 * snapshot read from THIS bundle's seam. `readAppSnapshot` returns `null` for an
 * app not registered here (the typed gap), so the host reports a not-obtained
 * row rather than a false reading.
 */
export function installHostingResponder(): void {
  void adapterBridge.listen<HostingPullRequest>(HOSTING_GATHER_PULL_EVENT, (payload) => {
    if (!payload || typeof payload.requestId !== 'string' || !Array.isArray(payload.appIds)) {
      return;
    }
    const hostingId = readHostingWebviewId();
    const snapshots: HostingResponderSnapshot[] = payload.appIds.map((appId) => ({
      appId,
      snapshot: readAppSnapshot(appId),
    }));
    void adapterBridge.emit(HOSTING_GATHER_RESPOND_EVENT, {
      requestId: payload.requestId,
      hostingId,
      snapshots,
    } satisfies HostingResponderReply);
  });
}

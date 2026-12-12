/**
 * The ONE Fredo-owned seam over the committed agent-readable app surface
 * (Spec #3289, Landing A, ST-1 + ST-2).
 *
 * This module is the ONLY place in the repo that imports `@ui-sdk/*`. It exists so
 * that every application is read through one committed interface: `registerAppAgent`
 * gives the host a way to reach an application's agent-readable components,
 * `readAppSnapshot` reads them back, and `SDK_VERSION` mirrors the ONE pinned
 * dependency version.
 *
 * # ST-1's flag, resolved (ST-2)
 *
 * The dependency's bridge (`createAgent()` / `agent.snapshot()`) only registers
 * components built from `@ui-sdk/*` primitives. Fredo's applications are built with
 * Chakra UI and R-12 forbids ANY application — or the seam — from rendering a second
 * framework behind the adapter: only this seam may import `@ui-sdk/*`, and AC4 says a
 * second framework behind the adapter is a criterion failure. So an application
 * cannot expose components to the bridge by rendering SDK primitives; the bridge's
 * page snapshot reads `componentCount:0` for a Chakra app.
 *
 * The resolution sanctioned by the plan/brief is therefore taken: `AgentSource`
 * carries the application's OWN component provider. The app-author contract
 * (`FredoApplicationClass.agentComponents`, re-exported through the ONE registration
 * site `registerAppAgents`) is the single read route; this seam re-shapes each
 * declared entry into Fredo's committed `AgentComponent` (a strict projection of the
 * bridge's `AgentComponent`, so a pin bump that changes the shape fails `tsc`).
 *
 * It is a SEAM, not a second framework: it re-implements no SDK behaviour and no
 * styling, adds no command/capability, and touches no ACL.
 *
 * The pin below is the ONE version declaration the interface was written against. It
 * is enforced by `apps/ui/scripts/sdk-pin-guard.mjs` (R-10/R-11), which fails the
 * build when the resolved `@ui-sdk/*` version differs, when a second declaration
 * exists (R-13), or when anything outside this module imports `@ui-sdk/*` (R-12).
 *
 * # Spec #3291 ST-3 — the installed ORDER declarations ride the same pair
 *
 * The module also carries the installed tier's DECLARATION read: `orders` on the
 * existing reply, projected into the shipped order registry through ST-4's ONE
 * registrar (`registerInstalledOrderSurface`, imported from `../order`), and the
 * population enumerator (`readInstalledOrderPopulation`) that reports ONE
 * observation to the coverage census. It is a CALLER of the order module, never a
 * second writer into it: the census module must stay synchronous and IPC-free, and
 * a direct write into its registry from here is exactly the shape the barrel's own
 * rule forbids (`shared/order/index.ts`).
 */
import type { AgentComponent as BridgeAgentComponent } from '@ui-sdk/react/agent';
import { adapterBridge } from '../utils/adapterBridge';
import { listInstalledApps } from '../installed-apps/client';
import {
  readOrderCoverage,
  recordInstalledOrderPopulation,
  registerInstalledOrderSurface,
  type InstalledOrderActionRecord,
  type InstalledOrderPopulationFailure,
  type OrderCoverageReport,
} from '../order';

/**
 * The exact `@ui-sdk/*` beta this interface was written against.
 *
 * This is the ONE pinned version declaration (R-10). The matching dependency line in
 * `apps/ui/package.json` must carry this exact version with no floating range, and the
 * resolved install must match — otherwise the build guard fails (R-11).
 */
export const SDK_VERSION = '0.1.0-beta.24';

/**
 * The application-declared component shape — the bridge's `AgentComponent`, the
 * source of truth for what an application exposes (Spec #3289).
 *
 * Applications declare their agent-readable components in this shape through
 * `FredoApplicationClass.agentComponents()`. Only `ref`, `component` and `actions`
 * are required by the bridge's contract; `label` names the component (a `label` is
 * what makes it "named" for the conformance check), and `value` carries its current
 * value as text.
 */
export type AgentSurfaceComponent = BridgeAgentComponent;

/**
 * One application component as an agent reads it (Fredo's committed interface).
 *
 * A thin projection of the bridge's snapshot entry: the identity (`ref`,
 * `component`), the named label, the current value as text, and the actions an agent
 * may invoke (invocation itself is out of scope for Landing A — see #3291).
 */
export interface AgentComponent {
  /** Stable component reference while the component stays on the page. */
  readonly ref: string;
  /** The component kind, e.g. `"select"`. */
  readonly component: string;
  /** The component's accessible name, or `''` when it has none. */
  readonly label: string;
  /** The component's current value as text, or `''` when it has none. */
  readonly value: string;
  /** Action ids the component exposes to an agent. */
  readonly actions: readonly string[];
}

/** An application's agent-readable snapshot. */
export interface AppSnapshot {
  /** The application id the snapshot was read for. */
  readonly appId: string;
  /** The application's components; `[]` is a legal answer (the app exposes none). */
  readonly components: readonly AgentComponent[];
}

/**
 * An application's registration source: the app-author contract's agent-readable
 * components, reached through this ONE seam.
 *
 * The provider is a getter (rather than a resolved list) so an application may
 * register before its components exist and is re-read on every snapshot.
 */
export interface AgentSource {
  /** The application's agent-readable components. */
  readonly components: () => readonly AgentSurfaceComponent[];
}

/** Registered applications, keyed by application id. */
const sources = new Map<string, AgentSource>();

/**
 * Register an application's agent-readable surface (app-side call).
 *
 * Idempotent per id: a later registration replaces the earlier one, so a re-mount
 * does not stack registrations.
 */
export function registerAppAgent(appId: string, source: AgentSource): void {
  sources.set(appId, source);
}

/**
 * Read an application's snapshot (host-side call).
 *
 * Returns `null` — the typed gap, never a throw — when the app is not registered in
 * this webview. An EMPTY component list is a legal answer (the app exposes none); the
 * caller reports that as "exposes none".
 */
export function readAppSnapshot(appId: string): AppSnapshot | null {
  const source = sources.get(appId);
  if (!source) return null;
  return { appId, components: source.components().map(toAgentComponent) };
}

/** Project a bridge-shaped component entry into the committed `AgentComponent`. */
function toAgentComponent(entry: BridgeAgentComponent): AgentComponent {
  const value = entry.value;
  return {
    ref: entry.ref,
    component: entry.component,
    label: typeof entry.label === 'string' ? entry.label : '',
    value: typeof value === 'string' ? value : value == null ? '' : String(value),
    actions: Array.isArray(entry.actions) ? entry.actions : [],
  };
}

/**
 * The frontend→host request event for an installed app's AGENT SNAPSHOT
 * (Spec #3345 ST-4). Mirrors `beacon::AGENT_REQUEST_EVENT`.
 *
 * This is the ONLY installed-tier read channel (Spec #3350 ST-6 retired the
 * parallel outline read pair, so there is no second request event to disambiguate
 * the reply shape from); it rides the already-granted event channel — NO new
 * command and NO new capability.
 */
export const INSTALLED_SNAPSHOT_REQUEST_EVENT = 'fredo:installed-agent:request';

/** The host→frontend correlated reply event (mirrors `beacon::AGENT_REPLY_EVENT`). */
export const INSTALLED_SNAPSHOT_REPLY_EVENT = 'fredo:installed-agent:reply';

/** How long this seam waits for the host's reply before giving up (ms). */
export const INSTALLED_SNAPSHOT_TIMEOUT_MS = 4000;

/** The host's correlated reply shape (mirrors `beacon::AgentReply`). */
export interface InstalledSnapshotReply {
  readonly requestId: string;
  readonly ok: boolean;
  /** The `AppSnapshot`-shaped snapshot the installed seam delivered. */
  readonly snapshot?: AppSnapshot;
  readonly reason?: string;
  /**
   * Spec #3291 ST-3 — the host-read order declarations from the package MANIFEST.
   *
   * An **ABSENT KEY** when nothing is declared (an empty declared set and an absent
   * `capabilities.orderActions` resolve to the same wire, G-413) — NEVER `null` and
   * never `[]`. Present on a reply whose snapshot leg failed: a closed window can
   * still declare.
   */
  readonly orders?: readonly InstalledOrderActionRecord[];
}

/**
 * Read an installed application's agent snapshot through the host (Spec #3345
 * ST-4).
 *
 * An installed application renders in a SEPARATE `fredoapp`-origin webview that
 * runs no Fredo bundle and holds no `core:*` grant, so its snapshot cannot be
 * read from this webview's registry (`readAppSnapshot` returns `null` for it).
 * The host `eval`s a host-authored seam into that window, which delivers the
 * snapshot back over the host's OWN `/__fredo/beacon` ingress; this seam emits
 * the request event and returns the correlated reply.
 *
 * Spec #3350 ST-5 — the FIRST production caller is the whole-app turn's installed
 * structured leg (`shared/app-intelligibility/screenContext.ts`): an installed
 * application is READ through this seam rather than exempted, and the turn's
 * receipt names the `snapshot` leg.
 *
 * Resolves the snapshot, or `null` — the typed gap, never a throw — when the app
 * is not open, the seam did not deliver within the window, or the reply timeout
 * elapses. A `null` is a legitimate "nothing to read" the caller reports; it is
 * never an empty snapshot pretending to be a reading.
 */
export async function readInstalledAppSnapshot(appId: string): Promise<AppSnapshot | null> {
  const requestId = crypto.randomUUID();

  return new Promise<AppSnapshot | null>((resolve) => {
    let settled = false;
    let unlisten: (() => void) | undefined;

    const finish = (value: AppSnapshot | null): void => {
      if (settled) return;
      settled = true;
      if (unlisten) {
        unlisten();
      }
      clearTimeout(timer);
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), INSTALLED_SNAPSHOT_TIMEOUT_MS);

    void adapterBridge
      .listen<InstalledSnapshotReply>(INSTALLED_SNAPSHOT_REPLY_EVENT, (payload) => {
        if (!payload || payload.requestId !== requestId) return;
        finish(payload.ok && payload.snapshot ? payload.snapshot : null);
      })
      .then((stop) => {
        unlisten = stop;
        if (settled) stop();
      });

    void adapterBridge.emit(INSTALLED_SNAPSHOT_REQUEST_EVENT, { requestId, appId });
  });
}

/* ------------------------------------------------------------------------- */
/* Spec #3291 ST-3 — the installed ORDER declarations, over the SAME pair      */
/* ------------------------------------------------------------------------- */

/**
 * A reply never arrived inside the window.
 *
 * A typed token rather than a silent zero: "the host could not answer" and "the
 * app declares nothing" are different facts, and the population receipt must be
 * able to say which one it holds (Spec #3291 F-8).
 */
export const INSTALLED_ORDER_REPLY_UNAVAILABLE = 'reply-unavailable';

/** The installed listing itself could not be read. */
export const INSTALLED_ORDER_LISTING_UNAVAILABLE = 'installed-listing-unavailable';

/** One installed application whose order declarations could not be read. */
export interface InstalledOrderDeclarationRead {
  /** The installed application the read was made for. */
  readonly appId: string;
  /**
   * The reply's `orders`, or `null` for the ABSENT key.
   *
   * `null` is the legitimate "declares nothing" answer — the wire rule carries an
   * EMPTY declared set as an absent key (G-413), so `null` never means "the read
   * failed". A failed read is `failure !== ''`, and `records` is then `null`.
   */
  readonly records: readonly InstalledOrderActionRecord[] | null;
  /** `''` when a reply arrived; a typed token when one did not. */
  readonly failure: string;
}

/**
 * Read ONE installed application's declared order actions through the host, and
 * REGISTER them through the shipped registry (Spec #3291 ST-3).
 *
 * The declaration lives in the package MANIFEST, which the host already re-reads
 * per call, so it rides the EXISTING request/reply pair the snapshot leg uses —
 * `orders` on the same reply, host-filled, independent of whether the snapshot leg
 * succeeded (a closed window can still declare). No new command, no new event, no
 * new capability.
 *
 * The reply's records go to `registerInstalledOrderSurface()` (ST-4) — the ONE
 * introduced registrar, imported from `../order` (the ONE import site). This module
 * deliberately writes NO census internals: a direct write into the declaration
 * registry or the executor census from here is the shape the barrel's own rule
 * forbids (`shared/order/index.ts` — *"only an app's own mount publishes into it"*),
 * and the registrar's one-record-set contract is what keeps the surface and its
 * census from describing different populations.
 *
 * A reply whose `orders` key is ABSENT registers NOTHING and is not a failure. A
 * record set the declarability rule refuses registers nothing and is recorded by
 * the REGISTRAR as a population failure — never dropped here.
 */
export async function readInstalledOrderDeclarations(
  appId: string,
): Promise<InstalledOrderDeclarationRead> {
  // Normalise WITHOUT an application-id equality comparison: the seam carries no
  // per-app enablement branch, and `censusPerAppBranches` bans that token shape on
  // this read path (conformance.ts). A non-string id here is a broken caller only.
  const key = `${appId ?? ''}`.trim();
  if (key === '') {
    return { appId: '', records: null, failure: 'installed-order-needs-an-app-id' };
  }
  const requestId = crypto.randomUUID();

  return new Promise<InstalledOrderDeclarationRead>((resolve) => {
    let settled = false;
    let unlisten: (() => void) | undefined;

    const finish = (
      records: readonly InstalledOrderActionRecord[] | null,
      failure: string,
    ): void => {
      if (settled) return;
      settled = true;
      if (unlisten) {
        unlisten();
      }
      clearTimeout(timer);
      if (failure === '' && records !== null) {
        // ONE record set -> the surface AND its executor census (ST-4's registrar).
        registerInstalledOrderSurface(key, records);
      }
      resolve({ appId: key, records, failure });
    };

    const timer = setTimeout(() => finish(null, INSTALLED_ORDER_REPLY_UNAVAILABLE), INSTALLED_SNAPSHOT_TIMEOUT_MS);

    void adapterBridge
      .listen<InstalledSnapshotReply>(INSTALLED_SNAPSHOT_REPLY_EVENT, (payload) => {
        if (!payload || payload.requestId !== requestId) return;
        // The ABSENT key is the wire's "nothing is declared" — never a failure, and
        // never an empty surface (which would change every count for nothing).
        const orders = Array.isArray(payload.orders) ? payload.orders : null;
        finish(orders, '');
      })
      .then((stop) => {
        unlisten = stop;
        if (settled) stop();
      });

    void adapterBridge.emit(INSTALLED_SNAPSHOT_REQUEST_EVENT, { requestId, appId: key });
  });
}

/**
 * Enumerate the INSTALLED application population and report ONE observation to the
 * coverage census (Spec #3291 ST-3 / R-1c).
 *
 * This is the capsule's only IPC, and it lives HERE rather than beside the census
 * because the census module must stay synchronous, pure and IPC-free. The shape is
 * the two edges it owns: `listInstalledApps()` (the ONE installed listing) and the
 * reply pair above, one request per app.
 *
 * Three properties the marker exists for:
 *   - a ZERO installed population READS as `'observed'` — the observation ran and
 *     found nothing, which is a reading;
 *   - an app whose declarations could not be read is a FAILURE entry naming the app
 *     and the reason, never a zero (a zero is "declares nothing");
 *   - an enumeration that could not start (`listInstalledApps()` refused) is
 *     `observed: false`, with the refusal retained as the failure's reason.
 */
export async function readInstalledOrderPopulation(): Promise<OrderCoverageReport> {
  const failures: InstalledOrderPopulationFailure[] = [];
  let observed = false;
  let complete = false;

  try {
    const apps = await listInstalledApps();
    observed = true;
    const appIds: string[] = [];
    for (const entry of apps) {
      const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
      if (id === '') {
        failures.push({ appId: '', reason: 'malformed-installed-app-entry' });
        continue;
      }
      appIds.push(id);
    }
    for (const appId of appIds) {
      const read = await readInstalledOrderDeclarations(appId);
      if (read.failure !== '') failures.push({ appId, reason: read.failure });
    }
    complete = true;
  } catch (error) {
    failures.push({
      appId: '',
      reason:
        error instanceof Error && error.message.trim() !== ''
          ? error.message
          : INSTALLED_ORDER_LISTING_UNAVAILABLE,
    });
  }

  recordInstalledOrderPopulation({ complete, observed, failures });
  return readOrderCoverage();
}

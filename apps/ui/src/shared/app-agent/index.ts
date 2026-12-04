/**
 * The ONE Fredo-owned seam over the `@ui-sdk/*` agent bridge (Spec #3289, Landing A, ST-1).
 *
 * This module is the ONLY place in the repo that imports `@ui-sdk/*`. It exists so that
 * every application is read through one committed interface — `registerAppAgent` gives the
 * host a way to reach an application's components, `readAppSnapshot` reads them back, and
 * `SDK_VERSION` mirrors the ONE pinned dependency version.
 *
 * It is a SEAM, not a second framework: it re-implements no SDK behaviour and no styling.
 * All reading is delegated to the `@ui-sdk/react/agent` bridge (`createAgent()` /
 * `agent.snapshot()`); this module only registers applications, scopes the bridge's page
 * snapshot to an application's DOM root, and re-shapes each entry into Fredo's committed
 * `AgentComponent` contract.
 *
 * The pin below is the ONE version declaration the interface was written against. It is
 * enforced by `apps/ui/scripts/sdk-pin-guard.mjs` (R-10/R-11), which fails the build when
 * the resolved `@ui-sdk/*` version differs, when a second declaration exists (R-13), or
 * when anything outside this module imports `@ui-sdk/*` (R-12).
 */
import { createAgent } from '@ui-sdk/react/agent';
import { elementOf } from '@ui-sdk/react/observe';
import type { AgentComponent as UiSdkAgentComponent } from '@ui-sdk/react/agent';

/**
 * The exact `@ui-sdk/*` beta this interface was written against.
 *
 * This is the ONE pinned version declaration (R-10). The matching dependency line in
 * `apps/ui/package.json` must carry this exact version with no floating range, and the
 * resolved install must match — otherwise the build guard fails (R-11).
 */
export const SDK_VERSION = '0.1.0-beta.24';

/**
 * One application component as an agent reads it (the committed interface).
 *
 * A thin projection of the SDK bridge's snapshot entry: the identity (`ref`,
 * `component`), the named label, the current value as text, and the actions an agent may
 * invoke (invocation itself is out of scope for Landing A — see #3291).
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
 * An application's registration source: how the host locates the app's DOM root.
 *
 * An app's components are the bridge components rendered inside this root. The getter is
 * used (rather than a resolved element) so an application may register before it mounts.
 */
export interface AgentSource {
  /** The DOM root the application renders into, or `null` when it is not mounted here. */
  readonly root: () => Element | null;
}

/**
 * The one bridge for the host document, created lazily on first read.
 *
 * `createAgent()` finds the components already on the page when it is created and hears
 * new ones as they are made, so lazily creating it on first read still sees mounted
 * components. Importing this module alone starts no registration.
 */
let bridge: ReturnType<typeof createAgent> | null = null;
function agentBridge(): ReturnType<typeof createAgent> {
  return (bridge ??= createAgent());
}

/** Registered applications, keyed by application id. */
const sources = new Map<string, AgentSource>();

/**
 * Register an application's agent-readable surface (app-side call).
 *
 * Idempotent per id: a later registration replaces the earlier one, so a re-mount does
 * not stack registrations.
 */
export function registerAppAgent(appId: string, source: AgentSource): void {
  sources.set(appId, source);
}

/**
 * Read an application's snapshot (host-side call).
 *
 * Returns `null` — the typed gap, never a throw — when the app is not registered, is not
 * mounted in this webview, or there is no DOM to read. An EMPTY component list is a legal
 * answer (the app exposes no components); the caller reports that as "exposes none".
 */
export function readAppSnapshot(appId: string): AppSnapshot | null {
  if (typeof document === 'undefined') return null;
  const source = sources.get(appId);
  if (!source) return null;
  const root = source.root();
  if (!root) return null;

  const components = agentBridge()
    .snapshot()
    .filter((entry) => withinRoot(entry.ref, root))
    .map(toAgentComponent);

  return { appId, components };
}

/** Whether the bridge component `ref` renders inside `root`. */
function withinRoot(ref: string, root: Element): boolean {
  let el: Element | undefined;
  try {
    el = elementOf(ref);
  } catch {
    // A component the bridge no longer tracks is not inside any app root.
    return false;
  }
  return !!el && (root === el || root.contains(el));
}

/** Project a bridge snapshot entry into the committed `AgentComponent` contract. */
function toAgentComponent(entry: UiSdkAgentComponent): AgentComponent {
  const value = entry.value;
  return {
    ref: entry.ref,
    component: entry.component,
    label: typeof entry.label === 'string' ? entry.label : '',
    value: typeof value === 'string' ? value : value == null ? '' : String(value),
    actions: Array.isArray(entry.actions) ? entry.actions : [],
  };
}

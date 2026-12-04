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
 */
import type { AgentComponent as BridgeAgentComponent } from '@ui-sdk/react/agent';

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

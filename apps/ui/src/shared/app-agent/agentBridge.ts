/**
 * Spec #3466 ST-2 — the ui-sdk-style agent-bridge facade over the shipped
 * `shared/app-agent` seam and `shared/order` action layer.
 *
 * The facade exposes ONE bound application through three typed channels:
 *
 *   - `snapshot()` — the bound app's observation (`{ appId, components,
 *     catalogue, observeOnly }`), or `null` for the shipped typed gap when this
 *     webview holds no app source for the id; `components` is the hidden/secret
 *     filtered projection;
 *   - `query(request)` — the typed read answer for `catalogue` / `components` /
 *     `grounding` / `act-allowed` / `app-mode`; reads change NOTHING;
 *   - `act(steps)` — converts each `{ actionId, args }` to the shipped selection
 *     shape `{ action, arguments }` and delegates to the ONE dispatcher
 *     (`dispatchOrderSelections(..., { source: 'agent', observeOnly })`). There
 *     is NO second gate, registry or executor path in this module.
 *
 * Observe-only (R-1d, PO Decision 1): `AgentBridgeOptions.observeOnly`, else the
 * Vite build-time flag `VITE_FREDO_AGENT_BRIDGE_OBSERVE_ONLY=1` (read by
 * `readAgentBridgeObserveOnly()`). While observe-only, `snapshot()`/`query()`
 * remain permitted and EVERY `act(steps)` call is refused by the dispatcher's
 * FIRST check with `orderObserveOnlyRefusedReply(appName)`.
 *
 * The SDK dependency stays imported only by `./index.ts`; this module imports
 * none of it (the import census is a raw text scan and a literal would redden it).
 */

import { readAppSnapshot, type AgentComponent, type AppSnapshot } from './index';
import { readCompanionGrounding, type CompanionGrounding } from '../companion/grounding';
import { buildOrderCatalogue, type OrderCatalogue } from '../order/orderCatalogue';
import { dispatchOrderSelections, type OrderDispatchOutcome } from '../order/orderDispatch';
import { locateAppDescriptionSource } from '../app-intelligibility/description';
import { readAppModeTurnData, type AppModeTurnData } from './appMode';

/** The Vite build-time observe-only lever's env key (`'1'` enables observe-only). */
export const AGENT_BRIDGE_OBSERVE_ONLY_FLAG = 'VITE_FREDO_AGENT_BRIDGE_OBSERVE_ONLY';

/**
 * Whether the build-time observe-only lever is on. True ONLY for the value
 * `'1'` — `'0'`, `'true'`, blank and unset are all off (fail closed).
 */
export function readAgentBridgeObserveOnly(): boolean {
  return import.meta.env.VITE_FREDO_AGENT_BRIDGE_OBSERVE_ONLY === '1';
}

/** Construction options for `agentBridgeFor` (an explicit value overrides the flag). */
export interface AgentBridgeOptions {
  readonly observeOnly?: boolean;
}

/** One step the bridge asks the ONE dispatcher to carry out. */
export interface AgentBridgeStep {
  readonly actionId: string;
  readonly args: Readonly<Record<string, string>>;
}

/**
 * The bound application's observation. Extends the shipped `AppSnapshot`
 * (`appId` + hidden/secret-filtered `components`) with the catalogue and the
 * observe-only state.
 */
export interface AgentBridgeSnapshot extends AppSnapshot {
  readonly appId: string;
  readonly components: readonly AgentComponent[];
  readonly catalogue: OrderCatalogue;
  readonly observeOnly: boolean;
}

/** The typed read requests. */
export type AgentBridgeQueryRequest =
  | { readonly kind: 'catalogue' }
  | { readonly kind: 'components' }
  | { readonly kind: 'grounding' }
  | { readonly kind: 'act-allowed' }
  | { readonly kind: 'app-mode' };

/**
 * The typed read answers. `reason` is present ONLY on the observe-only
 * `act-allowed` answer or on `not-bound` — it is an ABSENT key otherwise
 * (G-413).
 */
export type AgentBridgeQueryResult =
  | { readonly ok: true; readonly kind: 'catalogue'; readonly catalogue: OrderCatalogue }
  | {
      readonly ok: true;
      readonly kind: 'components';
      readonly components: readonly AgentComponent[];
    }
  | {
      readonly ok: true;
      readonly kind: 'grounding';
      readonly appId: string;
      readonly grounding: CompanionGrounding | null;
    }
  | { readonly ok: true; readonly kind: 'act-allowed'; readonly allowed: boolean; readonly reason?: 'observe-only' }
  | {
      readonly ok: true;
      readonly kind: 'app-mode';
      readonly appMode: AppModeTurnData | null;
    }
  | { readonly ok: false; readonly reason: 'not-bound' };

/** The act channel's outcome is the ONE dispatcher's outcome, unchanged. */
export type AgentBridgeActOutcome = OrderDispatchOutcome;

/** The bound application's agent-bridge facade. */
export interface AgentBridge {
  readonly appId: string;
  readonly observeOnly: boolean;
  snapshot(): AgentBridgeSnapshot | null;
  query(request: AgentBridgeQueryRequest): AgentBridgeQueryResult;
  act(steps: readonly AgentBridgeStep[]): AgentBridgeActOutcome;
}

/**
 * The bound app's display name, from the ONE description-source resolver, else
 * the id itself (the typed fallback — never a fabricated label).
 */
function appNameFor(appId: string): string {
  const source = locateAppDescriptionSource(appId);
  if (source === null) return appId;
  const name = source.origin === 'built-in' ? source.feature.name : source.entry.displayName;
  const trimmed = typeof name === 'string' ? name.trim() : '';
  return trimmed === '' ? appId : trimmed;
}

/**
 * Create the agent-bridge facade for `appId`.
 *
 * `observeOnly` is the explicit option when supplied, else the Vite flag read at
 * construction time. A blank (or whitespace-only) id yields a bridge whose
 * reads answer `{ ok: false, reason: 'not-bound' }` and never throw.
 */
export function agentBridgeFor(appId: string, options?: AgentBridgeOptions): AgentBridge {
  const key = typeof appId === 'string' ? appId.trim() : '';
  const observeOnly = options?.observeOnly ?? readAgentBridgeObserveOnly();

  const snapshot = (): AgentBridgeSnapshot | null => {
    const base = readAppSnapshot(key);
    if (base === null) return null;
    return {
      appId: base.appId,
      components: base.components,
      catalogue: buildOrderCatalogue(key, appNameFor(key)),
      observeOnly,
    };
  };

  const query = (request: AgentBridgeQueryRequest): AgentBridgeQueryResult => {
    if (key === '') return { ok: false, reason: 'not-bound' };
    const kind = request?.kind;
    if (kind === 'catalogue') {
      return { ok: true, kind: 'catalogue', catalogue: buildOrderCatalogue(key, appNameFor(key)) };
    }
    if (kind === 'components') {
      const base = readAppSnapshot(key);
      return { ok: true, kind: 'components', components: base === null ? [] : base.components };
    }
    if (kind === 'grounding') {
      return { ok: true, kind: 'grounding', appId: key, grounding: readCompanionGrounding(key) };
    }
    if (kind === 'act-allowed') {
      return observeOnly
        ? { ok: true, kind: 'act-allowed', allowed: false, reason: 'observe-only' }
        : { ok: true, kind: 'act-allowed', allowed: true };
    }
    if (kind === 'app-mode') {
      return { ok: true, kind: 'app-mode', appMode: readAppModeTurnData(key) };
    }
    // Structural fail-closed for a malformed runtime request: never throw.
    return { ok: false, reason: 'not-bound' };
  };

  const act = (steps: readonly AgentBridgeStep[]): AgentBridgeActOutcome => {
    const selections = (Array.isArray(steps) ? steps : []).map((step) => ({
      action: step.actionId,
      arguments: step.args,
    }));
    return dispatchOrderSelections(selections, { source: 'agent', observeOnly });
  };

  return { appId: key, observeOnly, snapshot, query, act };
}

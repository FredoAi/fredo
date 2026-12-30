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
 *
 * # Spec #3433 ST-6 — the ACT leg rides the SAME pair
 *
 * The module also carries the installed tier's RUN: `runInstalledOrderSteps` emits
 * the request with the run's `steps` key and reads the correlated reply's
 * `outcomes` + `snapshotBound`, so one ordered run crosses into an installed
 * document and its per-step results come back over the beacon the read leg already
 * uses. It adds NO event, NO command and NO capability; the `steps` key's presence
 * is what selects the host's run branch, so the read leg's wire is untouched.
 *
 * # Spec #3572 ST-2 — the installed APP-MODE read rides the SAME pair
 *
 * The module also carries the installed tier's app-mode read: `readInstalledAppMode`
 * reads the reply's additive `appMode` key (`{ prompt, context? }`) and REGISTERS it
 * through the ONE #3508 seam (`registerAppMode` / `readAppModeTurnData`, imported from
 * `./appMode`) so the existing bound-turn `query({ kind: 'app-mode' })` resolves a
 * third-party app's declaration, fresh per read. It is a CALLER of that seam, never a
 * second registry: the caps, the hidden/secret filter and the per-turn serialization
 * stay in `appMode.ts` unchanged. No new event, command, capability or transport.
 */
import type { AgentComponent as BridgeAgentComponent } from '@ui-sdk/react/agent';
import { adapterBridge } from '../utils/adapterBridge';
import { listInstalledApps } from '../installed-apps/client';
import {
  APP_MODE_CONTEXT_MAX_BYTES,
  APP_MODE_PROMPT_MAX_BYTES,
  APP_MODE_VERSION,
  readAppModeTurnData,
  registerAppMode,
} from './appMode';
import type { AppModeContext, AppModeContextEntry, AppModeTurnData } from './appMode';
import { utf8ByteLength } from '../app-intelligibility/screenOutline';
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
export type AgentSurfaceComponent = BridgeAgentComponent & {
  /**
   * Spec #3466 ST-2 — an entry the bridge must EXCLUDE from every snapshot
   * observation (R-1c). OPTIONAL and absent unless the declaration says `true`.
   */
  readonly hidden?: boolean;
  /**
   * Spec #3466 ST-2 — secret content the bridge must EXCLUDE from every snapshot
   * observation (R-1c). OPTIONAL and absent unless the declaration says `true`.
   */
  readonly secret?: boolean;
};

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
  /**
   * Spec #3466 ST-2 — present only as `hidden: true` when a declared entry was
   * flagged hidden; the key is ABSENT otherwise (G-413). A `readAppSnapshot`
   * result never carries a hidden entry — the filter runs before projection —
   * so this member is the projection's own documentation of the flag it copies.
   */
  readonly hidden?: boolean;
  /** Spec #3466 ST-2 — present only as `secret: true`; key ABSENT otherwise. */
  readonly secret?: boolean;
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
  // Spec #3466 ST-2 (R-1c): an entry flagged `hidden: true` or `secret: true` is
  // EXCLUDED (with its label/value) from every observation — filtered BEFORE
  // projection, so its content never reaches the returned snapshot.
  return {
    appId,
    components: source
      .components()
      .filter((entry) => entry.hidden !== true && entry.secret !== true)
      .map(toAgentComponent),
  };
}

/**
 * Project a bridge-shaped component entry into the committed `AgentComponent`.
 *
 * Spec #3466 ST-2: `hidden`/`secret` are copied ONLY when the declared entry
 * carries `=== true`; otherwise both keys are ABSENT, so an unflagged entry
 * serializes byte-identically to `{ref, component, label, value, actions}`.
 */
function toAgentComponent(entry: AgentSurfaceComponent): AgentComponent {
  const value = entry.value;
  return {
    ref: entry.ref,
    component: entry.component,
    label: typeof entry.label === 'string' ? entry.label : '',
    value: typeof value === 'string' ? value : value == null ? '' : String(value),
    actions: Array.isArray(entry.actions) ? entry.actions : [],
    ...(entry.hidden === true ? { hidden: true as const } : {}),
    ...(entry.secret === true ? { secret: true as const } : {}),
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

/**
 * The installed app's app-mode declaration as it crosses the reply wire
 * (Spec #3572 ST-1's additive `appMode` key — mirrors `beacon::InstalledAppMode`).
 *
 * App-supplied data, re-validated on the host and again here: `prompt` is a
 * non-blank string of at most `APP_MODE_PROMPT_MAX_BYTES` (4096) UTF-8 bytes; the
 * optional `context` is the serialized `{ version: 1, appId, entries }` payload of
 * at most `APP_MODE_CONTEXT_MAX_BYTES` (8192) UTF-8 bytes and is an **ABSENT KEY**
 * when the app declares none, when it is malformed, or when it is over cap (G-413)
 * — never `null`, never truncated.
 */
export interface InstalledAppMode {
  readonly prompt: string;
  /** ABSENT when none / malformed / over-cap (G-413). */
  readonly context?: string;
}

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
  /**
   * Spec #3433 ST-5/ST-6 — the RUN leg's per-step outcomes.
   *
   * An **ABSENT KEY** on a read reply and on a failed run leg (G-413) — never
   * `null`, never `[]`. The host stops at the first step that did not settle
   * `performed`/`unchanged`, so a halted run carries one outcome per DISPATCHED
   * step only; mapping the missing indices to `not-run` entries is the caller's.
   */
  readonly outcomes?: readonly InstalledOrderStepOutcome[];
  /**
   * Spec #3433 ST-5/ST-6 — the component bound the reply's snapshot was projected
   * to (`beacon::RUN_REPORT_MAX_NODES`, 24).
   *
   * Present **IFF** the snapshot came from a run report, so a bounded post-act
   * observation is READ rather than claimed; absent on a read reply, where the
   * snapshot is the projector's own unlimited one.
   */
  readonly snapshotBound?: number;
  /**
   * Spec #3572 ST-1 — the installed app's app-mode declaration, read leg only.
   *
   * An **ABSENT KEY** when the app declares none, when the host dropped a malformed
   * or over-cap value, on a failed leg and on the run leg (G-413) — never `null`.
   */
  readonly appMode?: InstalledAppMode;
}

/**
 * Read an installed application's agent snapshot through the host (Spec #3345
 * ST-4).
 *
 * An installed application opens in its `installed-<id>` host window, which
 * loads Fredo's own bundle at the host route and frames the third-party
 * `fredoapp` document in a full-viewport cross-origin iframe; the window holds
 * the ordered eight-entry named companion-host permission set (the three
 * `core:event` entries plus `allow-companion-binding-get`,
 * `allow-companion-binding-teleport`, `allow-installed-apps-list`,
 * `allow-llm-chat-with-status` and `allow-installed-app-invoke`), shared with
 * the framed document, and everything outside that named set stays ACL-refused.
 * Its snapshot therefore cannot be read from this webview's registry
 * (`readAppSnapshot` returns `null` for it). The host `eval`s a host-authored
 * seam into the host bundle document; since Spec #3564 the host document's
 * relay (`window.__FREDO_HOST_RELAY__`) forwards it to the framed `fredoapp`
 * document, and the snapshot returns over the host's OWN `/__fredo/beacon`
 * ingress; this seam emits the request event and returns the correlated reply.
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
        // ARM BEFORE ASK (Fix Plan round 6, ST-R6-1 — the round-5 carrier pattern).
        // `listen` returns a promise, so this handler is registered only in the
        // microtask after the call: an ask issued on the next statement leaves before
        // the handler exists, and a host reply faster than that registration is
        // dropped — leaving only the backstop, which reads exactly like a slow app.
        if (settled) {
          stop();
          return;
        }
        void adapterBridge.emit(INSTALLED_SNAPSHOT_REQUEST_EVENT, { requestId, appId });
      })
      .catch(() => {
        // A registration that FAILED means the ask was never sent: settle this site's
        // existing typed gap (`null`) rather than letting the backstop name a timeout
        // nothing was addressed to. No new vocabulary.
        finish(null);
      });
  });
}

/* ------------------------------------------------------------------------- */
/* Spec #3433 ST-6 — the ACT leg: a run of ordered steps, over the SAME pair   */
/* ------------------------------------------------------------------------- */

/**
 * How long the ACT leg waits for a run's per-step report (Spec #3433 ST-6).
 *
 * Deliberately longer than the read leg's {@link INSTALLED_SNAPSHOT_TIMEOUT_MS}:
 * one run crosses the boundary ONCE and reports every step back over the same
 * beacon, so an 8-step run legitimately takes longer than a single snapshot read.
 * The host's own carrier bound stays `beacon::BEACON_TIMEOUT_MS` (2000 ms) for
 * BOTH legs, so the host always settles first with a typed reason and this await
 * is never the deciding timer.
 */
export const INSTALLED_ORDER_RUN_TIMEOUT_MS = 8000;

/**
 * A run that never reported settles as this RECORD token (R-4d) — never as a
 * silent zero, which an `outcomes: []` would be indistinguishable from.
 */
export const INSTALLED_ORDER_RUN_STEP_TIMEOUT = 'step-timeout';

/**
 * A report over the ingress cap settles as this RECORD token.
 *
 * The host refuses the report AHEAD of the timeout (`BeaconFailure::Oversize`,
 * reason prefix `oversize`) rather than dropping it, so the cap surfaces as a
 * named failure instead of a silent `step-timeout`.
 */
export const INSTALLED_ORDER_RUN_REPORT_OVERSIZE = 'report-oversize';

/**
 * A report that answered but could not be read settles as this RECORD token.
 *
 * Covers the host's `invalid-report` refusal (an outcome for a step it never
 * dispatched, a non-array `outcomes` key, an undeclared action id) and a reply
 * that carries no outcome at all. The host's own NAMING tail travels verbatim in
 * {@link InstalledOrderRunResult.reason}, so no detail is lost.
 */
export const INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE = 'report-unavailable';

/**
 * One step the frontend asks the host to carry out (mirrors
 * `beacon::RequestedOrderStep`).
 *
 * Deliberately NO routing key and NO mode: `hostAction` and `mode` are resolved by
 * the host from the application's OWN DECLARATION, read per call, so a caller can
 * never route a step by naming a host action in the payload.
 */
export interface InstalledOrderRunStep {
  readonly actionId: string;
  readonly args: Readonly<Record<string, string>>;
}

/**
 * One step's outcome as the host reports it back (mirrors
 * `beacon::InstalledOrderStepOutcome`).
 */
export interface InstalledOrderStepOutcome {
  /** 0-based position in the ordered list the run carried. */
  readonly index: number;
  readonly actionId: string;
  readonly status: 'performed' | 'unchanged' | 'failed' | 'refused';
  /**
   * The installed tier's SHIPPED refusal code (`consent_required`, …) when the
   * TIER refused the step. An **ABSENT KEY** otherwise (G-413) — never `null`.
   */
  readonly detail?: string;
}

/**
 * What one run across the installed boundary answered (Spec #3433 ST-6).
 *
 * `failure` is `''` when the host answered, and a typed RECORD token when it did
 * not — so "the run reported nothing" and "the run reported nothing CHANGED" are
 * different readings, which is what keeps an empty success impossible. Every
 * token here is the plan's record vocabulary, never a new refusal code: the six
 * `CapabilityRefusalCode`s travel verbatim in an outcome's `detail`.
 */
export interface InstalledOrderRunResult {
  readonly appId: string;
  /** True iff the host's run leg succeeded (the reply's `ok`). */
  readonly ok: boolean;
  /**
   * The report's SNAPSHOT half — `AppSnapshot`-shaped, with the run-only outcomes
   * key removed host-side — or `null` when the reply carried none.
   */
  readonly snapshot: AppSnapshot | null;
  /**
   * The component bound the snapshot was projected to, or `null` for the ABSENT
   * key (a read-shaped snapshot; the TS `null` is this module's representation of
   * an absent wire key, as `records` above is for `orders`).
   */
  readonly snapshotBound: number | null;
  /** Outcomes in the host's own order; `[]` when the reply carried none. */
  readonly outcomes: readonly InstalledOrderStepOutcome[];
  /** `''` when the host answered; a typed RECORD token when it did not. */
  readonly failure: string;
  /** The host's own reason, verbatim (its token plus any NAMING tail); `''` when none. */
  readonly reason: string;
}

/** The RECORD token for a reply whose reason the host reported (Spec #3433 ST-6). */
function runFailureToken(reason: string): string {
  // The host appends a NAMING tail AFTER the token, so match by PREFIX — the tail
  // is preserved verbatim in the result's `reason`.
  const token = reason.trim().toLowerCase();
  if (token.startsWith('oversize')) return INSTALLED_ORDER_RUN_REPORT_OVERSIZE;
  // The host's own wait (`beacon::BEACON_TIMEOUT_MS`) and this seam's own await
  // are the SAME fact to a caller: the run never reported.
  if (token.startsWith('timeout')) return INSTALLED_ORDER_RUN_STEP_TIMEOUT;
  // `invalid-report`, `not-open`, `eval-failed`, `invalid-app` — the report did not
  // answer readably. ONE token: the distinction is the host's naming tail, which
  // travels in `reason`, so the vocabulary is not widened here.
  return INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE;
}

/** A run that never reached the wire — the typed gap, never a throw. */
function unrunnableResult(appId: string, failure: string): InstalledOrderRunResult {
  return {
    appId,
    ok: false,
    snapshot: null,
    snapshotBound: null,
    outcomes: [],
    failure,
    reason: '',
  };
}

/**
 * Carry a RUN of ordered steps into one installed application (Spec #3433 ST-6).
 *
 * This is the first PRODUCTION caller of the host's act carrier (Spec #3433 ST-5):
 * it emits the request on the EXISTING `fredo:installed-agent:request` event with
 * the run's `steps` key, and reads the correlated reply — the outcomes under their
 * own key, beside the report's snapshot half. **No new command, no new event pair,
 * no new capability:** the run rides the one pair the read leg already uses, and
 * `steps` is what selects the host's run branch (`beacon.rs` → the listener's
 * `request.steps` match).
 *
 * The read leg is untouched: `readInstalledAppSnapshot` /
 * `readInstalledOrderDeclarations` still emit `{ requestId, appId }` with NO
 * `steps` key, so their wire stays byte-identical (F-20(a)).
 *
 * Resolves — never throws — with the typed result above. A run that never
 * reported is `failure: 'step-timeout'` at
 * {@link INSTALLED_ORDER_RUN_TIMEOUT_MS}; the app not being open, the report
 * over the ingress cap and an unreadable report are each a named token, so
 * "nothing was carried out" can never read as success.
 */
export async function runInstalledOrderSteps(
  appId: string,
  steps: readonly InstalledOrderRunStep[],
): Promise<InstalledOrderRunResult> {
  // Normalise WITHOUT an application-id equality comparison: this path carries no
  // per-app enablement branch either (`censusPerAppBranches`, conformance.ts).
  const key = `${appId ?? ''}`.trim();
  if (key === '') {
    // The sibling declaration read's own caller-error token (this module's ONE
    // spelling for a caller that supplied no application): nothing was emitted, so
    // no report token can describe it.
    return unrunnableResult('', 'installed-order-needs-an-app-id');
  }
  const requestId = crypto.randomUUID();
  const carried: InstalledOrderRunStep[] = (Array.isArray(steps) ? steps : []).map((step) => ({
    actionId: typeof step?.actionId === 'string' ? step.actionId : '',
    args: step?.args ?? {},
  }));

  return new Promise<InstalledOrderRunResult>((resolve) => {
    let settled = false;
    let unlisten: (() => void) | undefined;

    const finish = (result: InstalledOrderRunResult): void => {
      if (settled) return;
      settled = true;
      if (unlisten) {
        unlisten();
      }
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(
      () => finish(unrunnableResult(key, INSTALLED_ORDER_RUN_STEP_TIMEOUT)),
      INSTALLED_ORDER_RUN_TIMEOUT_MS,
    );

    void adapterBridge
      .listen<InstalledSnapshotReply>(INSTALLED_SNAPSHOT_REPLY_EVENT, (payload) => {
        if (!payload || payload.requestId !== requestId) return;
        const reason = typeof payload.reason === 'string' ? payload.reason : '';
        const outcomes = Array.isArray(payload.outcomes) ? payload.outcomes : [];
        const snapshotBound =
          typeof payload.snapshotBound === 'number' ? payload.snapshotBound : null;
        if (!payload.ok) {
          finish({
            appId: key,
            ok: false,
            snapshot: null,
            snapshotBound: null,
            outcomes: [],
            failure: runFailureToken(reason),
            reason,
          });
          return;
        }
        finish({
          appId: key,
          ok: true,
          snapshot: payload.snapshot ?? null,
          snapshotBound,
          outcomes,
          // An `ok` reply that carries no outcome at all is the empty success the
          // design forbids: the run reported nothing, so it is a failure — never
          // a zero that reads as "nothing changed".
          failure: outcomes.length === 0 ? INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE : '',
          reason,
        });
      })
      .then((stop) => {
        unlisten = stop;
        // ARM BEFORE ASK (Fix Plan round 5, ST-R5-1). `listen` returns a promise, so
        // this handler is not registered with the bridge until the microtask after
        // `listen()` was called. The host answers a refusal in the SAME millisecond
        // it is asked (`{ok:false, reason:'not-open'}`), so an ask issued on the next
        // statement leaves before the handler exists, the reply is dropped by the
        // event plumbing, and only the backstop below can settle the run — naming a
        // timeout the host never had. The `settled` guard keeps a stop after the
        // backstop already fired from asking into a closed run.
        if (settled) {
          stop();
          return;
        }
        void adapterBridge.emit(INSTALLED_SNAPSHOT_REQUEST_EVENT, {
          requestId,
          appId: key,
          steps: carried,
        });
      })
      .catch(() => {
        // A registration that FAILED means the ask was never sent: settle as the
        // typed no-report failure (never a throw, never a silent wait for the
        // backstop to name a timeout nothing was addressed to).
        finish(unrunnableResult(key, INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE));
      });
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
        // ARM BEFORE ASK (Fix Plan round 6, ST-R6-1). This is the site that FIRED AT
        // BOOT: the host resolves the declaration from the canonical manifest BEFORE
        // any leg runs and always puts `orders` on the reply, so its answer does not
        // wait on the document at all — the fastest reply in the population, and the
        // one a next-statement ask loses. A lost reply left the app unregistered and
        // the first run refused `refused-unknown`.
        if (settled) {
          stop();
          return;
        }
        void adapterBridge.emit(INSTALLED_SNAPSHOT_REQUEST_EVENT, { requestId, appId: key });
      })
      .catch(() => {
        // A registration that FAILED means the ask was never sent: settle this site's
        // OWN timer token (`:611`) rather than waiting out a bound nothing addressed.
        finish(null, INSTALLED_ORDER_REPLY_UNAVAILABLE);
      });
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

/* ------------------------------------------------------------------------- */
/* Spec #3572 ST-2 — the installed APP-MODE read, over the SAME pair           */
/* ------------------------------------------------------------------------- */

/**
 * An installed app-mode read that could not settle (Spec #3572 ST-2 / R-5a).
 *
 * A typed token rather than a silent zero: "the host could not answer" and "the app
 * declares no app mode" are different facts, and the bound turn's receipt must be
 * able to say which one it holds.
 */
export const INSTALLED_APP_MODE_UNAVAILABLE = 'app-mode-unavailable';

/**
 * What one installed app-mode read answered (Spec #3572 ST-2).
 *
 * `appMode` is the FRESH `AppModeTurnData` the registered declaration resolves to, or
 * `null` when the app declares none (or the read could not settle). `failure` is `''`
 * when a reply settled (a declaration, or an honest absent), and
 * {@link INSTALLED_APP_MODE_UNAVAILABLE} when the host refused, timed out or could
 * not be listened to; `reason` carries the host's own reason verbatim on `ok: false`.
 */
export interface InstalledAppModeRead {
  readonly appId: string;
  readonly appMode: AppModeTurnData | null;
  readonly failure: string;
  readonly reason: string;
}

/**
 * The installed registrations' disposers, keyed by app id (Spec #3572 ST-2).
 *
 * Module-scoped per webview, never persisted: ONE entry per `appId`, replaced on every
 * settled read so the previous installed declaration is disposed BEFORE the new one is
 * registered (`registerAppMode`'s disposer is identity-guarded, so disposing a stale
 * entry can never remove a newer registration).
 */
const installedAppModeDisposers = new Map<string, () => void>();

/** Dispose the installed registration for `key`, if this module holds one. */
function disposeInstalledAppMode(key: string): void {
  const dispose = installedAppModeDisposers.get(key);
  if (dispose === undefined) return;
  installedAppModeDisposers.delete(key);
  dispose();
}

/** Test-only: dispose and drop every installed app-mode registration. */
export function resetInstalledAppModeForTests(): void {
  for (const dispose of installedAppModeDisposers.values()) {
    dispose();
  }
  installedAppModeDisposers.clear();
}

/**
 * The wire's `appMode.context` parsed back into the shipped `AppModeContext` shape,
 * or `null` when it is absent, malformed or over cap (G-413).
 *
 * Mirrors `appMode.ts`'s `resolveContext` rules exactly — hidden/secret entries are
 * excluded before serialization, a malformed payload degrades the whole context, and
 * the re-serialized filtered context is bounded by `APP_MODE_CONTEXT_MAX_BYTES` — so
 * the provider below hands `resolveContext` a payload it re-validates and re-serializes
 * IDEMPOTENTLY (the turn data is prompt-only whenever this returns `null`, never a
 * truncated context and never the built-in over-cap marker on the installed path).
 */
function parseInstalledAppModeContext(key: string, value: unknown): AppModeContext | null {
  if (typeof value !== 'string') return null;
  if (value.trim() === '') return null;
  if (utf8ByteLength(value) > APP_MODE_CONTEXT_MAX_BYTES) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return null;
  }
  if (raw === null || typeof raw !== 'object') return null;
  const candidate = raw as Partial<AppModeContext>;
  if (candidate.version !== APP_MODE_VERSION) return null;
  if (!Array.isArray(candidate.entries)) return null;

  const entries: AppModeContextEntry[] = [];
  for (const item of candidate.entries as readonly unknown[]) {
    if (item === null || typeof item !== 'object') return null;
    const entry = item as Partial<AppModeContextEntry>;
    if (entry.hidden === true || entry.secret === true) continue;
    if (typeof entry.key !== 'string' || typeof entry.value !== 'string') return null;
    // Only `{ key, value }` survives: no `hidden`/`secret` key is carried.
    entries.push({ key: entry.key, value: entry.value });
  }
  if (entries.length === 0) return null;

  const serialized = JSON.stringify({ version: APP_MODE_VERSION, appId: key, entries });
  if (utf8ByteLength(serialized) > APP_MODE_CONTEXT_MAX_BYTES) return null;
  return { version: APP_MODE_VERSION, appId: key, entries };
}

/** A validated, normalised `appMode` declaration from the reply wire. */
interface InstalledAppModeDeclaration {
  readonly prompt: string;
  readonly context: AppModeContext | null;
}

/**
 * Validate the reply's app-supplied `appMode` (untrusted data — re-validated here as
 * the consumer-side belt to the host's own validation).
 *
 * `null` for anything that is not a valid declaration: an absent or `null` key, a
 * non-object, a missing/blank prompt, a prompt over `APP_MODE_PROMPT_MAX_BYTES` UTF-8
 * bytes. An absent, `null`, non-string, malformed or over-cap `context` keeps the
 * prompt and degrades to prompt-only (never a throw).
 */
function normalizeInstalledAppMode(
  key: string,
  value: unknown,
): InstalledAppModeDeclaration | null {
  if (value === null || typeof value !== 'object') return null;
  const declared = value as Partial<InstalledAppMode>;
  const prompt = typeof declared.prompt === 'string' ? declared.prompt : '';
  if (prompt.trim() === '') return null;
  if (utf8ByteLength(prompt) > APP_MODE_PROMPT_MAX_BYTES) return null;
  return { prompt, context: parseInstalledAppModeContext(key, declared.context) };
}

/**
 * Read ONE installed application's app-mode declaration through the host, and
 * REGISTER it through the ONE #3508 app-mode seam (Spec #3572 ST-2).
 *
 * The declaration lives in the app document and reaches the host over the shipped
 * installed-agent carrier (`appMode` on the SAME reply the snapshot leg already uses),
 * so no new event, command, capability or transport is added. This module is a CALLER
 * of `registerAppMode` / `readAppModeTurnData` — never a second registry — so the
 * existing bound-turn `query({ kind: 'app-mode' })` resolves it and the shipped caps,
 * exclusions and per-turn serialization are unchanged.
 *
 * Fresh per read: the previous installed registration for `appId` is disposed BEFORE
 * the new declaration is registered, and a reply with no (or an invalid) `appMode`
 * disposes it and registers nothing (no stale app mode across turns).
 *
 * Never throws — the promise always resolves. A blank id answers the caller-error
 * token with NO request emitted; `ok: false`, a timeout past
 * {@link INSTALLED_SNAPSHOT_TIMEOUT_MS} and a listen failure each answer
 * {@link INSTALLED_APP_MODE_UNAVAILABLE} with `appMode: null` (the host's own reason
 * verbatim on `ok: false`), and a late reply after the settle is ignored.
 */
export async function readInstalledAppMode(appId: string): Promise<InstalledAppModeRead> {
  // Normalise WITHOUT an application-id equality comparison: this read path carries
  // no per-app enablement branch (`censusPerAppBranches`, conformance.ts).
  const key = `${appId ?? ''}`.trim();
  if (key === '') {
    // The sibling installed reads' own caller-error token shape (nothing was emitted,
    // so no host token can describe it).
    return {
      appId: '',
      appMode: null,
      failure: 'installed-app-mode-needs-an-app-id',
      reason: '',
    };
  }
  const requestId = crypto.randomUUID();

  return new Promise<InstalledAppModeRead>((resolve) => {
    let settled = false;
    let unlisten: (() => void) | undefined;

    const finish = (appMode: AppModeTurnData | null, failure: string, reason: string): void => {
      if (settled) return;
      settled = true;
      if (unlisten) {
        unlisten();
      }
      clearTimeout(timer);
      resolve({ appId: key, appMode, failure, reason });
    };

    const timer = setTimeout(() => {
      // A read that never settled clears the previous installed declaration too: a
      // stale app mode from an earlier turn must not survive it (R-2e).
      disposeInstalledAppMode(key);
      finish(null, INSTALLED_APP_MODE_UNAVAILABLE, '');
    }, INSTALLED_SNAPSHOT_TIMEOUT_MS);

    void adapterBridge
      .listen<InstalledSnapshotReply>(INSTALLED_SNAPSHOT_REPLY_EVENT, (payload) => {
        if (!payload || payload.requestId !== requestId) return;
        // A late reply after the settle is IGNORED: it must not register, dispose or
        // resolve anything (the backstop already answered).
        if (settled) return;
        if (!payload.ok) {
          disposeInstalledAppMode(key);
          finish(
            null,
            INSTALLED_APP_MODE_UNAVAILABLE,
            typeof payload.reason === 'string' ? payload.reason : '',
          );
          return;
        }
        // The reply's declaration is re-read FRESH: dispose the previous installed
        // registration BEFORE registering the new one, so no stale prompt/context
        // survives a turn (R-2e).
        const declared = normalizeInstalledAppMode(key, payload.appMode);
        disposeInstalledAppMode(key);
        if (declared === null) {
          finish(null, '', '');
          return;
        }
        const parsedContext = declared.context;
        let dispose: (() => void) | undefined;
        try {
          dispose = registerAppMode(key, {
            prompt: declared.prompt,
            // The provider returns the parsed `{ version, appId, entries }` so
            // `resolveContext` re-validates and re-serializes it idempotently; an
            // absent/invalid context registers a prompt-only declaration.
            ...(parsedContext !== null
              ? {
                  context: () => ({
                    version: APP_MODE_VERSION,
                    appId: key,
                    entries: parsedContext.entries,
                  }),
                }
              : {}),
          });
        } catch {
          // Unreachable through the validation above; if the seam refuses anyway the
          // read still settles honestly as "no app mode" (never a throw).
          dispose = undefined;
        }
        if (dispose === undefined) {
          finish(null, '', '');
          return;
        }
        installedAppModeDisposers.set(key, dispose);
        finish(readAppModeTurnData(key), '', '');
      })
      .then((stop) => {
        unlisten = stop;
        // ARM BEFORE ASK (the shipped pattern above — Fix Plan round 6, ST-R6-1).
        // `listen` returns a promise, so this handler is not registered with the
        // bridge until the microtask after `listen()` was called; an ask issued on the
        // next statement leaves before the handler exists, and a host reply faster
        // than that registration is dropped — leaving only the backstop, which reads
        // exactly like a slow app. The `settled` guard keeps a stop after the backstop
        // already fired from asking into a closed read.
        if (settled) {
          stop();
          return;
        }
        void adapterBridge.emit(INSTALLED_SNAPSHOT_REQUEST_EVENT, { requestId, appId: key });
      })
      .catch(() => {
        // A registration that FAILED means the ask was never sent: settle this site's
        // typed failure (`INSTALLED_APP_MODE_UNAVAILABLE`) rather than letting the
        // backstop name a timeout nothing was addressed to. A settle already reached
        // (the backstop) is left untouched.
        if (settled) return;
        disposeInstalledAppMode(key);
        finish(null, INSTALLED_APP_MODE_UNAVAILABLE, '');
      });
  });
}

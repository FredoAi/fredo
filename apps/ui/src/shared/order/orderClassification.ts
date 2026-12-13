/**
 * Spec #3245 ST-1 — the order classification model AS DATA (AC1's stated table,
 * AC4's totality).
 *
 * `actionRisk.ts` owns the *per-action* authority: an application declares each
 * action's `risk` / `undoable` / `consequence`, and the classifier maps one
 * declaration to one classification. What it cannot answer is the *model*
 * question — what does each class MEAN, and is the shipped population actually
 * covered by it? This module answers exactly that, as data a test can iterate:
 *
 *   1. `ORDER_CLASSIFICATION_MODEL` — one row per member of the closed
 *      vocabulary (`ORDER_RISK_CLASSES`, still the ONE runtime enumeration),
 *      carrying what the class means and how the gate treats it. It carries NO
 *      per-action risk and no action id: AC1's middle term "benign" is bound to
 *      the product's class name `read` HERE, in the `read` row's `term`, rather
 *      than by renaming a landed gate surface (a rename would churn #3243's
 *      gate, the Rust offer and three suites for one word).
 *   2. `orderClassificationTable()` — the (action -> class) table for ONE
 *      surface, DERIVED through `classifyOrderAction`, never transcribed. A
 *      per-action table written out by hand would be a second authority that can
 *      disagree with the gate (G-494); a derived row cannot.
 *   3. `readOrderCoverage()` / `assertOrderCoverageTotal()` — the registry-wide
 *      totality receipt (AC4): every declared action classifies to a non-
 *      `unknown` class, and every declared id has a shipped executor (and every
 *      executor id a declaration). One direction alone is not enough: counting
 *      declarations only would report `4 of 4` while a NEW action still has no
 *      mechanism behind it.
 *
 * ## Why the executor side is a declared census
 *
 * `FredoOrderSurface` is a table of DECLARATIONS (`orderActions.ts`); an app's
 * executors live beside it (`WIREFRAME_ORDER_EXECUTORS`). The coverage report
 * therefore needs both sides per app, and it reads the executor side from a
 * census the app declares at the SAME mount that registers its surface
 * (`registerWireframeOrderSurface()`, called once from
 * `WireframeEditor.tsx`). Without a declared census the "declaration with no
 * executor" direction would be structurally unobservable — always empty, which
 * reads like a pass and proves nothing (G-524).
 *
 * Registry reads (which apps are live, what each declares) are delegated to
 * `actionRisk.ts`; this module holds no declaration of its own beyond the model
 * rows. Pure: no React, no DOM, no IPC, no app state.
 *
 * ## Spec #3291 ST-4 — the installed population, the exemption datum and the ONE
 * ## installed registrar
 *
 * The census above reads only the HOST registry (`actionRisk.ts`), which is the
 * whole population a built-in application declares into. An installed application
 * declares in its package manifest and reaches the host webview over the EXISTING
 * installed-agent reply (no new command, no new event pair), so its declarations
 * arrive at the reply path. This module owns three things for that tier, and it
 * owns them HERE because it already owns the executor census and the census that
 * reads it — one module owns the pairing and its only writer:
 *
 *   1. `registerInstalledOrderSurface()` — the ONE installed registrar. It takes
 *      ONE record set and derives BOTH the declared surface (through the shipped
 *      `registerOrderSurface`) and the executor census (through the shipped
 *      `registerOrderExecutors`), so it cannot publish a census for a surface it
 *      did not also declare. A record the ONE declarability rule refuses
 *      (`actionRisk.ts:113-194`) is registered NOWHERE and is recorded as a
 *      population failure — never silently dropped.
 *   2. the population MARKER (`recordInstalledOrderPopulation`) — a module-scoped,
 *      last-observation-wins datum that makes an installed population of ZERO
 *      READABLE. Without it an UNOBSERVED read and an OBSERVED zero print the same
 *      counts; the marker is the only thing that discriminates them (G-520).
 *   3. the EXEMPTION datum (`ORDER_EXEMPT_SURFACES`) — DECLARED, never inferred
 *      from "no surface is registered": a `doom` surface absent today and an
 *      inferred exemption read identically on this tree. The Product Owner's
 *      2026-12-12 ruling (SA-2) binds the set: Doom (decided), the launcher
 *      (proposed), and the TERMINAL IS NOT A MEMBER — its `terminal.read_output`
 *      and `terminal.run_command` stay inside this census and the shipped gate.
 *
 * The module stays pure and synchronous (`:42`): the enumeration that needs the two
 * IPC edges (`listInstalledApps()` and the reply pair) lives in
 * `shared/app-agent/index.ts` and pushes ONE observation in.
 */

import {
  classifyOrderAction,
  listOrderSurfaceAppIds,
  readOrderSurface,
  registerOrderSurface,
  type OrderRiskClass,
} from './actionRisk';
import type { FredoOrderAction, FredoOrderSurface } from './orderActions';

/* ------------------------------------------------------------------------- */
/* 1. The model — what each class MEANS (never which action has it)            */
/* ------------------------------------------------------------------------- */

/**
 * One row of the classification model. It answers "what does `changing` mean
 * for the user and for the gate?", never "which action is `changing`?" — the
 * latter is the declaration's own datum and has exactly one authority.
 */
export interface OrderClassRule {
  /** The product's class name — a member of the closed vocabulary. */
  readonly risk: OrderRiskClass;
  /**
   * The user-facing term. `read` is AC1's "benign" class — bound here, not
   * renamed, so the acceptance wording and the product's class name meet in ONE
   * machine-readable place.
   */
  readonly term: 'benign' | 'changing' | 'destructive' | 'unresolved';
  /** Does an action in this class mutate the app's state when it runs? */
  readonly mutates: boolean;
  /** How the gate + dispatcher treat it (mirrors the shipped #3243 arms). */
  readonly resolution: 'run' | 'confirm' | 'ask-or-refuse';
}

/**
 * EXACTLY one row per member of `ORDER_RISK_CLASSES`, in the vocabulary's own
 * order. A fifth class added to the vocabulary with no row here reddens the
 * array-equality pin; this list can never carry a class the vocabulary does not.
 */
export const ORDER_CLASSIFICATION_MODEL: readonly OrderClassRule[] = Object.freeze([
  Object.freeze({ risk: 'read', term: 'benign', mutates: false, resolution: 'run' }),
  Object.freeze({ risk: 'changing', term: 'changing', mutates: true, resolution: 'confirm' }),
  Object.freeze({
    risk: 'destructive',
    term: 'destructive',
    mutates: true,
    resolution: 'confirm',
  }),
  Object.freeze({
    risk: 'unknown',
    term: 'unresolved',
    mutates: false,
    resolution: 'ask-or-refuse',
  }),
]);

/* ------------------------------------------------------------------------- */
/* 2. The per-surface table — DERIVED, never transcribed                      */
/* ------------------------------------------------------------------------- */

/** One action's classification, derived from its OWN declaration. */
export interface OrderClassificationRow {
  readonly appId: string;
  readonly actionId: string;
  readonly label: string;
  readonly risk: OrderRiskClass;
  readonly undoable: boolean;
  readonly consequence: string | null;
}

function safeId(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * The (action -> class) table for ONE supplied surface, in DECLARATION order.
 *
 * Takes the surface as an argument (rather than reading the registry) so the
 * derivation is provable on a fixture: flipping a declaration's `risk` moves the
 * row. A table transcribed from the shipped literals would read identically on
 * the shipped tree and be wrong everywhere else.
 */
export function orderClassificationTable(
  appId: string,
  surface: FredoOrderSurface,
): readonly OrderClassificationRow[] {
  const app = safeId(appId).trim();
  if (surface === null || typeof surface !== 'object' || !Array.isArray(surface.actions)) {
    return [];
  }
  const rows: OrderClassificationRow[] = [];
  for (const action of surface.actions) {
    const classification = classifyOrderAction(action);
    const declaration = (action ?? {}) as Partial<FredoOrderAction>;
    rows.push({
      appId: app,
      actionId: safeId(declaration.id),
      label: safeId(declaration.label),
      risk: classification.risk,
      undoable: classification.undoable,
      consequence: classification.consequence,
    });
  }
  return rows;
}

/* ------------------------------------------------------------------------- */
/* 3. Coverage — the registry-wide totality receipt (AC4)                     */
/* ------------------------------------------------------------------------- */

/**
 * One exempt surface, as the census REPORTS it (Spec #3291 R-2b).
 *
 * `provenance` is carried verbatim because it is a decision, not a deduction:
 * `decided` is the Product Owner's ruling, `proposed` is a surface whose exemption
 * is still the human's to confirm. Dropping it would make a proposal read like a
 * decision.
 */
export interface OrderExemptSurfaceDeclaration {
  /** The surface id an application could register a surface under. */
  readonly surfaceId: 'doom' | 'launcher';
  /** `decided` (ruled) or `proposed` (awaiting the human) — never inferred. */
  readonly provenance: 'decided' | 'proposed';
  /** Declared actions found for this surface id — MUST be 0. */
  readonly declared: number;
}

/** One installed application whose order declarations could not be read. */
export interface InstalledOrderPopulationFailure {
  /** The installed application id, or `''` when the listing itself failed. */
  readonly appId: string;
  /** Why the read failed — a typed token or the host's own refusal message. */
  readonly reason: string;
}

/** Whether the installed population was OBSERVED (never inferred from a count). */
export type InstalledOrderPopulationState = 'observed' | 'not-observed';

/** The registry-wide coverage report — AC1/AC4's receipt. */
export interface OrderCoverageReport {
  /** Every app that registered a surface, in registration order. */
  readonly apps: readonly string[];
  /** Declared actions across every registered app. */
  readonly declared: number;
  /** Of those, the ones that classify to a class other than `unknown`. */
  readonly classified: number;
  /** Declared actions that resolve to `unknown` (must be EMPTY). */
  readonly unclassified: readonly { readonly appId: string; readonly actionId: string }[];
  /**
   * Actions present on only ONE side of the declared<->executor pairing, per
   * app: an executor id with no declaration, or a declaration with no executor
   * (must be EMPTY). Both directions are R-4b's invariant, and a declaration
   * with no mechanism behind it is the half a declaration-only count cannot see.
   */
  readonly orphans: readonly { readonly appId: string; readonly actionId: string }[];
  /**
   * The DECLARED exemption datum, in the datum's own order (Spec #3291 R-2b).
   * Reported, never inferred: an exempt surface must carry no declared action.
   */
  readonly exempt: readonly OrderExemptSurfaceDeclaration[];
  /**
   * Whether the installed tier was ENUMERATED (Spec #3291 R-1c). `'not-observed'`
   * is the honest default: a zero installed population and an unread one print the
   * same counts, so the count alone can never answer the question.
   */
  readonly installedPopulation: InstalledOrderPopulationState;
  /**
   * Installed applications whose declarations could not be read (must be EMPTY).
   * A failed read is a FAILURE, never a zero — this list is what keeps the two
   * distinguishable (Spec #3291 R-1c / F-8).
   */
  readonly installedFailures: readonly InstalledOrderPopulationFailure[];
}

/** Thrown by `assertOrderCoverageTotal()` when the population is not total. */
export class OrderCoverageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrderCoverageError';
  }
}

/** Module-scoped: the executor ids an app ships, per app id (last wins). */
const executorCensus = new Map<string, Readonly<Record<string, unknown>>>();

/**
 * Declare which executors an app ships, so coverage can prove BOTH directions of
 * the declared<->executor pairing. Kept separate from `registerOrderSurface`
 * (which owns DECLARATIONS) and called at the same mount, so the census's
 * lifetime is the registration's lifetime. Idempotent disposer, last
 * registration wins — the same shape as `registerOrderSurface`.
 */
export function registerOrderExecutors(
  appId: string,
  executors: Readonly<Record<string, unknown>>,
): () => void {
  const key = safeId(appId).trim();
  if (key === '') {
    throw new OrderCoverageError('an executor census needs a non-empty app id');
  }
  if (executors === null || typeof executors !== 'object') {
    throw new OrderCoverageError(`${key}: the executor census must be an object`);
  }
  const entry: Readonly<Record<string, unknown>> = { ...executors };
  executorCensus.set(key, entry);
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    if (executorCensus.get(key) === entry) executorCensus.delete(key);
  };
}

/** Test-only: drop every declared executor census. Never call from app code. */
export function resetOrderExecutorsForTests(): void {
  executorCensus.clear();
}

/**
 * Test-only: READ one app's executor census (the pairing value, verbatim).
 *
 * The report speaks orphans rather than values, so a suite that must pin WHAT an
 * executor is (the `InstalledOrderExecutorDescriptor` each installed declaration
 * pairs with, Spec #3433 ST-6) has no other lawful read: the census map is
 * module-scoped and deliberately not exported. Diagnostics only — no product
 * consumer.
 */
export function readOrderExecutorsForTests(
  appId: string,
): Readonly<Record<string, unknown>> | null {
  const key = safeId(appId).trim();
  if (key === '') return null;
  return executorCensus.get(key) ?? null;
}

/* ------------------------------------------------------------------------- */
/* 4. The installed tier — ONE registrar, ONE marker, ONE exemption datum      */
/* ------------------------------------------------------------------------- */

/**
 * The camelCase projection of the host's `InstalledOrderAction` (Spec #3291 ST-4).
 *
 * Declared HERE (beside the registrar that consumes it) and re-exported through
 * the barrel, so the wire reply type's `orders` and the registrar share ONE
 * definition — a second projection would be a second rule (G-494).
 */
export interface InstalledOrderActionRecord {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** `unknown` is the classifier's VERDICT, never a declaration — absent here. */
  readonly risk: 'read' | 'changing' | 'destructive';
  readonly undoable: boolean;
  /** ABSENT KEY unless the declarability rule requires it (a non-read, non-undoable row). */
  readonly consequence?: string;
  readonly args: readonly {
    readonly name: string;
    readonly type: 'string' | 'number' | 'boolean';
    readonly required: boolean;
  }[];
  /**
   * The ROUTING KEY the declaration carries (`manifestVersion: 3`, Spec #3433
   * ST-1/ST-6): the host action a capability-bearing step relays to.
   *
   * ABSENT for an **app-local** step — the package's own code applies it — and the
   * wire never carries `null` (an unset optional is an absent key, G-413).
   */
  readonly hostAction?: string;
}

/**
 * One installed declaration's EXECUTOR descriptor (Spec #3433 ST-6) — the census
 * value that REPLACES #3291's frozen scheduled gap.
 *
 * Until this spec the census paired every declaration with a datum that said, in
 * so many words, that no mechanism existed. The act leg now ships one, so the
 * pairing value names it: the host's run carrier (Spec #3433 ST-5), which resolves
 * the route from the package's OWN declaration on every call. It stays DATA —
 * never a function body — because the executor that consumes it (the frontend
 * seam's `runInstalledOrderSteps`) owns IPC and cannot be reached from this
 * synchronous, IPC-free census module.
 */
export interface InstalledOrderExecutorDescriptor {
  readonly kind: 'installed-host-instruction';
  readonly actionId: string;
  /** `invoke` = the capability-bearing relay; `local` = the app's own code applies it. */
  readonly mode: 'invoke' | 'local';
}

/**
 * Derive one declaration's executor descriptor (Spec #3433 ST-6 / R-4a).
 *
 * `mode` is read from the RECORD's routing key and NOTHING else: `invoke` IFF the
 * record declares a `hostAction`, `local` otherwise. The fallthrough is
 * fail-closed rather than reachable: an absent key IS the app-local declaration,
 * and an empty routing target routes nowhere (the manifest reader refuses one
 * upstream, `order_actions.rs` → `read_host_action`).
 */
export function installedOrderExecutorFor(
  record: InstalledOrderActionRecord,
): InstalledOrderExecutorDescriptor {
  const candidate = (record ?? {}) as Partial<InstalledOrderActionRecord>;
  const hostAction = safeId(candidate.hostAction).trim();
  return Object.freeze({
    kind: 'installed-host-instruction',
    actionId: safeId(candidate.id).trim(),
    mode: hostAction === '' ? 'local' : 'invoke',
  });
}

/**
 * The DECLARED exemption datum (Spec #3291 R-2b / SA-2, 2026-12-12).
 *
 * Two members and no third: `doom` (decided) and `launcher` (proposed). The
 * TERMINAL is deliberately NOT a member — it declares two actions
 * (`terminal.run_command`, `terminal.read_output`) and both stay inside this
 * census and the shipped gate. An INFERRED exemption ("not registered, therefore
 * exempt") is refused by construction: this const is the datum the census reads.
 */
export const ORDER_EXEMPT_SURFACES: readonly {
  readonly surfaceId: 'doom' | 'launcher';
  readonly provenance: 'decided' | 'proposed';
}[] = Object.freeze([
  Object.freeze({ surfaceId: 'doom', provenance: 'decided' }),
  Object.freeze({ surfaceId: 'launcher', provenance: 'proposed' }),
] as const);

/**
 * The observation the installed enumerator pushes into the census ONCE per
 * enumeration (Spec #3291 R-1c). `complete` and `observed` are separate because
 * they fail differently: an enumeration that could not start (`observed: false`)
 * never enumerated, while one that ran and lost an app (`complete: true` with a
 * failure) enumerated and must not read as a full population.
 */
export interface InstalledOrderPopulationObservation {
  /** True iff every enumerated app was asked and answered. */
  readonly complete: boolean;
  /** True iff the installed listing itself could be read. */
  readonly observed: boolean;
  /** Per-app failures carried by THIS observation (the read's own, not the registrar's). */
  readonly failures?: readonly InstalledOrderPopulationFailure[];
}

/** Module-scoped: the population marker (last observation wins). */
let installedPopulationState: InstalledOrderPopulationState = 'not-observed';

/** Module-scoped: the failures the last observation reported. */
let installedPopulationFailures: InstalledOrderPopulationFailure[] = [];

/** Module-scoped: registrar failures recorded since the last observation. */
const pendingRegistrarFailures: InstalledOrderPopulationFailure[] = [];

/** A failure reason from anything thrown by the shipped registration. */
function failureReason(error: unknown): string {
  if (error instanceof Error && typeof error.message === 'string' && error.message.trim() !== '') {
    return error.message;
  }
  return typeof error === 'string' && error.trim() !== '' ? error : 'registration-failed';
}

/**
 * Register an INSTALLED application's declared order surface AND its executor
 * census from ONE record set (Spec #3291 ST-4 / D-12).
 *
 * The set is the reply's `orders` key, projected into `InstalledOrderActionRecord`
 * by the barrel's consumer. Three properties, all deliberate:
 *
 *   - **No second registry.** The surface goes through the shipped
 *     `registerOrderSurface` (the ONE declaration registry) and the census through
 *     the shipped `registerOrderExecutors`, keyed by the record set's own ids — so
 *     this function cannot describe a population no declaration declared.
 *   - **An empty (or absent) set registers NOTHING.** "Declares no actions" is a
 *     legitimate answer, not an empty surface: registering one would add the app to
 *     `listOrderSurfaceAppIds()` and change every count for nothing.
 *   - **Fail-closed, and never silent.** A record the ONE declarability rule
 *     refuses makes the shipped registration THROW, so the whole surface is
 *     withdrawn (executors first — they were published before the surface), and the
 *     refusal is recorded as a population failure naming the app and the rule's own
 *     message (which names `appId/actionId` and the offending field).
 *
 * The returned disposer withdraws the surface and its census; the reply path keeps
 * it for the lifetime of the declaration (last registration wins, as the shipped
 * registrars are).
 */
export function registerInstalledOrderSurface(
  appId: string,
  records: readonly InstalledOrderActionRecord[] | null | undefined,
): () => void {
  const key = safeId(appId).trim();
  const list: readonly InstalledOrderActionRecord[] = Array.isArray(records) ? records : [];
  if (key === '') {
    pendingRegistrarFailures.push({ appId: '', reason: 'installed-order-needs-an-app-id' });
    return () => undefined;
  }
  if (list.length === 0) {
    // Absent key / empty declared set: nothing to declare, nothing to census.
    return () => undefined;
  }

  const executors: Record<string, unknown> = {};
  for (const record of list) {
    const candidate = record as Partial<InstalledOrderActionRecord> | null;
    const actionId = candidate === null ? '' : safeId(candidate.id).trim();
    // The pairing value is the declaration's OWN route (Spec #3433 ST-6): the
    // descriptor is derived from the record, so the census cannot describe an
    // executor the same record set did not declare (G-494 / G-525).
    if (actionId !== '') executors[actionId] = installedOrderExecutorFor(record);
  }

  const disposeExecutors = registerOrderExecutors(key, executors);
  try {
    // The SHIPPED registration is the ONE declarability rule — this module never
    // restates it (G-494). An invalid record throws, so nothing partial publishes.
    const disposeSurface = registerOrderSurface(key, { actions: list });
    return () => {
      disposeSurface();
      disposeExecutors();
    };
  } catch (error) {
    disposeExecutors();
    pendingRegistrarFailures.push({ appId: key, reason: failureReason(error) });
    return () => undefined;
  }
}

/**
 * Record ONE installed-population observation (Spec #3291 R-1c).
 *
 * Last observation wins, and the marker is `'observed'` IFF the enumeration ran,
 * completed and carried no failure — on either channel: the observation's own
 * per-app read failures, or the registrar's refusals recorded since the previous
 * observation (Spec #3291 F-6's "reported on the next observation").
 */
export function recordInstalledOrderPopulation(
  observation: InstalledOrderPopulationObservation,
): void {
  const carried: InstalledOrderPopulationFailure[] = Array.isArray(observation.failures)
    ? observation.failures.map((failure) => ({
        appId: safeId(failure?.appId).trim(),
        reason: typeof failure?.reason === 'string' ? failure.reason : 'unknown-failure',
      }))
    : [];
  installedPopulationFailures = [...pendingRegistrarFailures, ...carried];
  pendingRegistrarFailures.length = 0;
  installedPopulationState =
    observation.complete === true && observation.observed === true && installedPopulationFailures.length === 0
      ? 'observed'
      : 'not-observed';
}

/** Test-only: forget the population marker and every recorded failure. */
export function resetInstalledOrderPopulationForTests(): void {
  installedPopulationState = 'not-observed';
  installedPopulationFailures = [];
  pendingRegistrarFailures.length = 0;
}

/**
 * The registry-wide coverage report. Never throws: a caller (a diagnostic, a
 * test's non-vacuity leg) can READ the gaps. `assertOrderCoverageTotal()` is the
 * fail-closed one.
 */
export function readOrderCoverage(): OrderCoverageReport {
  const apps = [...listOrderSurfaceAppIds()];
  const unclassified: { appId: string; actionId: string }[] = [];
  const orphans: { appId: string; actionId: string }[] = [];
  let declared = 0;
  let classified = 0;

  for (const appId of apps) {
    const surface = readOrderSurface(appId);
    const rows = surface === null ? [] : orderClassificationTable(appId, surface);
    const executors = executorCensus.get(appId) ?? {};
    const declaredIds = new Set<string>();

    for (const row of rows) {
      declared += 1;
      declaredIds.add(row.actionId);
      if (row.risk === 'unknown') {
        unclassified.push({ appId, actionId: row.actionId });
      } else {
        classified += 1;
      }
    }

    // Direction 1: an executor with no declaration behind it.
    for (const actionId of Object.keys(executors)) {
      if (!declaredIds.has(actionId)) orphans.push({ appId, actionId });
    }
    // Direction 2: a declaration with no executor behind it.
    for (const actionId of declaredIds) {
      if (!Object.prototype.hasOwnProperty.call(executors, actionId)) {
        orphans.push({ appId, actionId });
      }
    }
  }

  const exempt: OrderExemptSurfaceDeclaration[] = ORDER_EXEMPT_SURFACES.map((member) => {
    const surface = readOrderSurface(member.surfaceId);
    return {
      surfaceId: member.surfaceId,
      provenance: member.provenance,
      declared: surface === null ? 0 : surface.actions.length,
    };
  });

  return {
    apps,
    declared,
    classified,
    unclassified,
    orphans,
    exempt,
    installedPopulation: installedPopulationState,
    installedFailures: [...installedPopulationFailures],
  };
}

/**
 * `readOrderCoverage()`, but THROWS `OrderCoverageError` when the population is
 * not total — an unclassified declaration, an orphan on either side, an action
 * declared on an EXEMPT surface, an installed population that failed to read, or
 * NO app registered at all (a zero population is a failed drive, never a pass).
 *
 * The installed-population FAILURE refusal lives here (Spec #3291 ST-4); the
 * "was it observed at all" half is `assertInstalledPopulationObserved()`, so a
 * suite that never enumerates the installed tier is not asked to pretend it did.
 */
export function assertOrderCoverageTotal(): OrderCoverageReport {
  const report = readOrderCoverage();
  if (report.apps.length === 0) {
    throw new OrderCoverageError(
      'no application registered an order surface, so coverage is unproven ' +
        '(a zero population is a failed drive, never a pass)',
    );
  }
  for (const member of report.exempt) {
    const census = executorCensus.get(member.surfaceId) ?? {};
    if (member.declared > 0 || Object.keys(census).length > 0) {
      throw new OrderCoverageError(
        `the "${member.surfaceId}" surface is exempt (${member.provenance}) and must declare no ` +
          `order action: it declares ${member.declared} and publishes ` +
          `${Object.keys(census).length} executor(s)`,
      );
    }
  }
  if (report.unclassified.length > 0) {
    const named = report.unclassified.map((gap) => `${gap.appId}/${gap.actionId}`).join(', ');
    throw new OrderCoverageError(
      `every declared action must classify to a known class; unclassified: ${named}`,
    );
  }
  if (report.orphans.length > 0) {
    const named = report.orphans.map((gap) => `${gap.appId}/${gap.actionId}`).join(', ');
    throw new OrderCoverageError(
      `every declared action needs an executor and every executor a declaration; ` +
        `unpaired: ${named}`,
    );
  }
  if (report.installedFailures.length > 0) {
    const named = report.installedFailures
      .map((failure) => `${failure.appId === '' ? 'installed-apps' : failure.appId} (${failure.reason})`)
      .join(', ');
    throw new OrderCoverageError(
      `the installed order population must be read, and a failed read is a failure, never a ` +
        `zero: ${named}`,
    );
  }
  return report;
}

/**
 * The two-tier receipt (Spec #3291 R-1c): the installed population must have been
 * OBSERVED and must carry no failure.
 *
 * `assertOrderCoverageTotal()` proves the declared population is total; this
 * assertion proves the population was actually READ. They are separate because a
 * census that only reads the host registry reports a perfectly total built-in
 * population — the installed tier's silence is precisely what it cannot detect.
 */
export function assertInstalledPopulationObserved(report: OrderCoverageReport): OrderCoverageReport {
  if (report.installedPopulation !== 'observed') {
    const named = report.installedFailures
      .map((failure) => `${failure.appId === '' ? 'installed-apps' : failure.appId} (${failure.reason})`)
      .join(', ');
    throw new OrderCoverageError(
      `the installed order population was not observed, so its coverage is unproven` +
        (named === '' ? ' (no enumeration was recorded)' : `: ${named}`),
    );
  }
  if (report.installedFailures.length > 0) {
    const named = report.installedFailures
      .map((failure) => `${failure.appId === '' ? 'installed-apps' : failure.appId} (${failure.reason})`)
      .join(', ');
    throw new OrderCoverageError(
      `the installed order population must carry no failure: ${named}`,
    );
  }
  return report;
}

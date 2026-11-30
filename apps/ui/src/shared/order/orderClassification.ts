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
 */

import {
  classifyOrderAction,
  listOrderSurfaceAppIds,
  readOrderSurface,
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

  return { apps, declared, classified, unclassified, orphans };
}

/**
 * `readOrderCoverage()`, but THROWS `OrderCoverageError` when the population is
 * not total — an unclassified declaration, an orphan on either side, or NO app
 * registered at all (a zero population is a failed drive, never a pass).
 */
export function assertOrderCoverageTotal(): OrderCoverageReport {
  const report = readOrderCoverage();
  if (report.apps.length === 0) {
    throw new OrderCoverageError(
      'no application registered an order surface, so coverage is unproven ' +
        '(a zero population is a failed drive, never a pass)',
    );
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
  return report;
}

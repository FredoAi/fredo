/**
 * Spec #3433 ST-2 — the RUN as a typed datum, its ONE identity, and its total
 * renderability.
 *
 * A run is the turn's ORDERED list of `order` calls carried out as one decision.
 * Nothing here dispatches: this module is the DATA those consumers (the run gate
 * ST-3, the confirmation ST-4) key on. Three properties are structural rather
 * than promised:
 *
 *   1. **The risk is the maximum over the steps, and `unknown` DOMINATES it**
 *      (`runRiskOf`, R-2f). The model supplies each step's ACTION ID; the risk
 *      each step carries is its DECLARATION's (`classifyOrder`), so a run can
 *      never be described as safer than the most dangerous action in it. An
 *      empty list is `unknown`, never `read` — a structurally-empty run is not
 *      something a user can be asked to approve.
 *
 *   2. **One run = one identity, and its space is DISJOINT from the
 *      single-action space** (`runFingerprint`, R-3e). There is NO second digest
 *      here: the shipped `fingerprintOrder(appId, actionId, args)` is reused
 *      with the ONE action id `assertDeclarable` refuses for any declared
 *      action — the empty string (`actionRisk.ts:117-119`) — and the ordered
 *      step list in the args lane. So a grant minted for `run_command` can never
 *      authorise a run, and a grant minted for a run can never authorise a
 *      single action. The lane is RESERVED and UNREACHABLE: a declared action id
 *      is non-empty and whitespace-free by the registrar's own rule.
 *
 *      The args lane's encoding is ONE expression, stated here so any reader can
 *      recompute the digest independently:
 *
 *      ```ts
 *      { steps: JSON.stringify(steps.map((step) => [
 *          step.actionId, canonicalOrderArgs(step.args),
 *        ])) }
 *      ```
 *
 *      `JSON.stringify` over an ARRAY is self-delimiting (no separator can
 *      collide with a value), the array preserves SUCCESSION (so `[a, b]` and
 *      `[b, a]` differ) and REPETITION (two identical steps stay two entries),
 *      and `canonicalOrderArgs` sorts each step's argument keys (so insertion
 *      order cannot change the digest).
 *
 *   3. **Renderability is TOTAL** (`canRenderOrderRun`, R-2g). Every run gets
 *      exactly one answer from a discriminated union: renderable, or one of four
 *      named reasons — two of which are the declared BOUNDS
 *      (`ORDER_RUN_MAX_STEPS`, `ORDER_RUN_MAX_STEP_TEXT`, and the `code` payload's
 *      own `ORDER_RUN_MAX_CODE_BYTES` UTF-8 byte bound). A run that cannot be
 *      shown EXACTLY is refused; it is never clipped, never narrowed to a
 *      renderable subset and never reduced to a `title`-only fallback.
 *
 * ## Purity (NFR-1 — the committed sweep `sweep-order-module-purity.ps1` reads it)
 *
 * No React, no DOM, no IPC: the module's only VALUE imports are the two shipped
 * order modules and the ONE description resolver, all of which are pure module
 * state reads. It carries no `react`/`react-dom`/`adapterBridge`/`@tauri-apps`
 * import line, touches no `window`/`document`, and never awaits anything. Type
 * imports (`OrderGateVerdict`) carry no runtime edge. `buildOrderRun` reads the
 * installed-app registry through `locateAppDescriptionSource` — the SAME origin
 * the receipt uses (`injection.ts:318-320`) — rather than inferring the tier
 * from an id's shape.
 *
 * Pure data + pure functions: no state, no I/O, no side effects.
 */

import { isOrderRiskClass, type OrderRiskClass } from './actionRisk';
import {
  canonicalOrderArgs,
  fingerprintOrder,
  type OrderInvocation,
} from './orderActions';
import type { OrderGateVerdict } from './confirmGate';
import { locateAppDescriptionSource } from '../app-intelligibility/description';

/**
 * How many steps one run may carry.
 *
 * Bounded by the installed-app report budget (`RUN_REPORT_MAX_NODES` is the same
 * order of magnitude): a run's outcomes must fit the ONE beacon body the
 * crossing already accepts, so the count is fixed HERE rather than discovered by
 * a truncated report at the other end of the boundary.
 */
export const ORDER_RUN_MAX_STEPS = 8;

/**
 * How many RENDERED characters one step's argument disclosure may occupy.
 *
 * `192` = **3 lines x 64 chars at 12px mono** in the confirmation's column. OVER
 * it the step cannot be shown in full, so the run is UNRENDERABLE and refused
 * (never clamped, never clipped): the disclosure grows and wraps, and the
 * dialog's ONE scroll region stays the shipped payload group.
 *
 * The `code` payload argument is EXCLUDED from this painted-char budget (it is
 * never painted in the `name: value` lines); its own bound is the UTF-8 byte
 * bound `ORDER_RUN_MAX_CODE_BYTES` below.
 */
export const ORDER_RUN_MAX_STEP_TEXT = 192;

/**
 * How many UTF-8 BYTES of a `code` payload argument one step may carry.
 *
 * Spec #3581 ST-5 (PO Option A) — a declared `code` argument is disclosed
 * verbatim, never clipped, in the confirmation's ONE scroll region, so it is
 * bounded by its own UTF-8 byte length rather than by the 192-painted-char
 * `name: value` budget. Exactly `16_384` bytes is admitted; `16_385` refuses the
 * run as `unrenderable-args` / `over-budget` BEFORE the gate (the shipped
 * sentence, no new cause). `''` is admitted at renderability (0 bytes); the
 * handler's own required-non-empty validation answers after confirmation.
 */
export const ORDER_RUN_MAX_CODE_BYTES = 16_384;

/** Which tier the run addresses. Read from the declaration site, never inferred. */
export type OrderRunTargetTier = 'built-in' | 'installed';

/**
 * Spec #3466 ST-2 — who drove the run. `'user'` is the default for a direct,
 * non-bridge dispatch; `'agent'` marks a run invoked through the agent-bridge
 * facade (`agentBridgeFor(...).act(steps)`) and is what enables `onChange`
 * delivery (R-4a / R-4c).
 *
 * Deliberately NOT part of the run's identity: `runFingerprint`,
 * `gateInvocation.fingerprint` and `runOrderIdentityArgs` never read it (R-3b).
 */
export type OrderRunSource = 'user' | 'agent';

/**
 * One step of a run. `index` is the step's position in the ORDERED list and is
 * stamped by `buildOrderRun` (an authored order, never a set).
 *
 * `risk`, `undoable` and `consequence` are the DECLARATION's — produced by
 * `classifyOrder` over the registered surface — never the model's. `hostAction`
 * is the installed row's routing key; `null` means the step is built-in or
 * app-local (no capability-bearing relay).
 */
export interface OrderRunStep {
  readonly index: number;
  readonly actionId: string;
  readonly label: string;
  readonly risk: OrderRiskClass;
  readonly undoable: boolean;
  /** Present iff the declaration is irreversible and not a `read`. */
  readonly consequence: string | null;
  readonly args: Readonly<Record<string, string>>;
  readonly hostAction: string | null;
}

/**
 * The run datum. `gateInvocation` is the SHIPPED gate datum
 * (`confirmGate.ts` reads only `risk` + `fingerprint`), so one run consults the
 * ONE gate once and the run needs no second authority.
 */
export interface OrderRun {
  readonly appId: string;
  readonly appName: string;
  /** The window/instance the steps address (a blank value is still BUILT). */
  readonly hostingId: string;
  readonly targetTier: OrderRunTargetTier;
  /** Who drove the run (`'user'` default; `'agent'` = bridge facade). NOT identity. */
  readonly source: OrderRunSource;
  readonly steps: readonly OrderRunStep[];
  /** MAX over the steps; `unknown` dominates. */
  readonly risk: OrderRiskClass;
  /** The shipped gate datum — `actionId` is the reserved run lane (`''`). */
  readonly gateInvocation: OrderInvocation;
  /** === `gateInvocation.fingerprint` (one identity, not two). */
  readonly fingerprint: string;
}

/**
 * The total answer to "can this run be shown exactly?".
 *
 * Precedence, in the order the checks run: `no-steps` -> `step-count` ->
 * `unresolved-step` -> `unrenderable-args`. A structural limit wins over a
 * resolution limit, and a resolution limit wins over a rendering limit, because
 * an unresolved step classifies `unknown` and is refused by the shipped
 * `orderRefusedUnknownReply` (R-2d) before any unrenderable sentence could be
 * spoken. `over-budget` wins over `second-payload` inside `unrenderable-args`.
 */
export type OrderRunRenderability =
  | { readonly renderable: true }
  | {
      readonly renderable: false;
      readonly reason: 'no-steps' | 'step-count' | 'unresolved-step';
    }
  | {
      readonly renderable: false;
      readonly reason: 'unrenderable-args';
      /**
       * `over-budget` — a step's rendered argument text exceeds
       * `ORDER_RUN_MAX_STEP_TEXT`, or a present `code` argument is not a string
       * or exceeds `ORDER_RUN_MAX_CODE_BYTES` UTF-8 bytes; `second-payload` — a
       * SECOND step declares the payload argument (`text` OR `code`), which the
       * dialog's ONE scroll region cannot show.
       */
      readonly cause: 'over-budget' | 'second-payload';
    };

/** What happened to ONE attempted action (a step that never ran has no entry). */
export type OrderRunOutcome = 'performed' | 'unchanged' | 'failed' | 'refused' | 'not-run';

/**
 * The record's own state. `not-started` is what makes a CANCEL (no entries)
 * readable apart from a REFUSED attempt (one `refused` entry per step): the two
 * shapes must never converge.
 */
export type OrderRunRecordState = 'running' | 'not-started' | 'settled';

/** One record entry — one ATTEMPTED action. */
export interface OrderRunEntry {
  readonly index: number;
  readonly actionId: string;
  readonly label: string;
  readonly risk: OrderRiskClass;
  /** The RUN's ONE verdict, as the gate returned it (the gate never runs per step). */
  readonly gateDecision: OrderGateVerdict;
  readonly outcome: OrderRunOutcome;
  /**
   * The shipped `CapabilityRefusalCode`, or a RECORD detail token
   * (`declaration-changed`, `report-unavailable`, `report-oversize`,
   * `step-timeout`, `target-unreachable`, `target-unestablished`,
   * `target-absent`). `''` when none. Record detail only — never a refusal code.
   */
  readonly detail: string;
}

/**
 * The per-attempt record for one run. It lives on the turn's flight record
 * (placement-scoped, single-run) and does not outlive the placement.
 *
 * `entries` is `[]` IFF `state === 'not-started'` (a cancel is not an attempt).
 */
export interface OrderRunRecord {
  readonly runId: string;
  readonly fingerprint: string;
  /** The population identity — READ from the run datum, never inferred (GAP-4). */
  readonly appId: string;
  readonly hostingId: string;
  readonly targetTier: OrderRunTargetTier;
  readonly gateDecision: OrderGateVerdict;
  readonly state: OrderRunRecordState;
  readonly entries: readonly OrderRunEntry[];
  /**
   * **The RUN-LEVEL detail token** — present iff the run as a whole carries one.
   *
   * It exists because a run refused BEFORE any step could be attempted has no
   * per-step entries (nothing was attempted), so a token that describes the RUN
   * has nowhere else to live. It is optional and the key is **ABSENT** when
   * there is no run-level token — never `''`, never `null` (G-413's absent-key
   * rule, the same one the installed-agent reply carries).
   *
   * The vocabulary, unchanged from the plan (RULING 5 / GAP-5 — three facts,
   * three tokens; `present` carries NONE because the run proceeds):
   *
   *   - `target-unreachable` / `target-unestablished` / `target-absent` — the
   *     bound window/instance resolved to that non-`present` state, so nothing
   *     ran and nothing was attempted;
   *   - `declaration-changed`, `report-unavailable`, `report-oversize`,
   *     `step-timeout` — the run-level record tokens the plan already lists.
   *
   * Record detail ONLY: the six shipped `CapabilityRefusalCode`s are untouched,
   * and no gate verdict changes (`OrderRunEntry.detail` stays the per-ENTRY
   * token, which is a different subject — one attempted action).
   */
  readonly detail?: string;
}

/**
 * The action-id lane reserved for a run. The ONE id no declared action can
 * carry: the registrar refuses a blank id (`actionRisk.ts:117-119`), so the run
 * and single-action fingerprint spaces are disjoint by construction.
 */
const ORDER_RUN_ACTION_ID = '';

/** The args-lane key carrying the ordered step list (see the header's encoding). */
const ORDER_RUN_STEPS_ARG = 'steps';

/**
 * The declared argument name that turns a step into a payload disclosure.
 *
 * MIRROR of `ORDER_PAYLOAD_ARG_NAME` (`OrderConfirmation.tsx:99`): a pure model
 * module must not import a React component (it would put a DOM reach in this
 * module's graph), so the literal is restated here — the same mirror-and-equal
 * pattern the dialog itself uses for the terminal's submit sequence. The bound
 * this constant feeds is `ORDER_RUN_MAX_STEP_TEXT`.
 */
const ORDER_RUN_PAYLOAD_ARG_NAME = 'text';

/**
 * The declared argument name that turns a step into a CODE payload disclosure
 * (Spec #3581 ST-5).
 *
 * MIRROR of `ORDER_CODE_PAYLOAD_ARG_NAME` (`OrderConfirmation.tsx`), for the
 * same purity reason as the `text` mirror above: a pure model module must not
 * import a React component. A `code` argument is EXCLUDED from the rendered
 * `name: value` lines and from the 192-painted-char budget; its bound is
 * `ORDER_RUN_MAX_CODE_BYTES` (UTF-8 bytes of the raw value). A step is
 * payload-bearing when its args own `text` OR `code` (one per run).
 */
const ORDER_RUN_CODE_PAYLOAD_ARG_NAME = 'code';

/**
 * The global UTF-8 encoder the `code` bound measures with — NO import, so the
 * committed purity sweep's pattern set still reads zero hits for this module.
 */
const UTF8_ENCODER = new TextEncoder();

/**
 * The severity ladder, keyed by the CLOSED vocabulary so a fifth class is a
 * COMPILE error here rather than a silently-unranked risk. `unknown` is the top
 * rank: it is the classifier's fail-closed VERDICT, and a verdict outranks every
 * declared class (R-2f).
 */
const ORDER_RUN_RISK_RANK: Readonly<Record<OrderRiskClass, number>> = Object.freeze({
  read: 0,
  changing: 1,
  destructive: 2,
  unknown: 3,
});

/* ------------------------------------------------------------------------- */
/* 1. Risk — the MAXIMUM over the steps, `unknown` dominating                  */
/* ------------------------------------------------------------------------- */

/**
 * The run's risk: the maximum over the steps (`destructive` > `changing` >
 * `read`), with `unknown` dominating every declared class.
 *
 * Order-independent by construction (a fold over the ranks, not a last/first
 * pick), and an EMPTY list is `unknown` — never `read`, which would let a
 * structurally-empty run read as the safest possible one.
 */
export function runRiskOf(steps: readonly OrderRunStep[]): OrderRiskClass {
  if (!Array.isArray(steps) || steps.length === 0) return 'unknown';
  let risk: OrderRiskClass = 'read';
  for (const step of steps) {
    // A step carrying a risk outside the closed vocabulary fails CLOSED: the
    // classifier can only produce that value by refusing, so treat it as one.
    const declared = step?.risk;
    const candidate: OrderRiskClass = isOrderRiskClass(declared) ? declared : 'unknown';
    if (ORDER_RUN_RISK_RANK[candidate] > ORDER_RUN_RISK_RANK[risk]) {
      risk = candidate;
    }
  }
  return risk;
}

/* ------------------------------------------------------------------------- */
/* 2. Identity — the SHIPPED fingerprint on the reserved run lane              */
/* ------------------------------------------------------------------------- */

/**
 * The args lane for a run's identity — the ONE encoder of the ordered step list
 * (the expression is restated in this module's header so a reader can recompute
 * the digest without calling it).
 */
export function runOrderIdentityArgs(
  steps: readonly OrderRunStep[],
): Readonly<Record<string, string>> {
  const list = Array.isArray(steps) ? steps : [];
  const encoded = JSON.stringify(
    list.map((step) => [step.actionId, canonicalOrderArgs(step.args ?? {})]),
  );
  return Object.freeze({ [ORDER_RUN_STEPS_ARG]: encoded });
}

/**
 * The run's identity: the SHIPPED `fingerprintOrder` with the reserved run lane
 * as the action id and the ordered step list in the args lane — never a second
 * digest, and never a real action id (which would let a pre-minted
 * single-action grant authorise a run).
 */
export function runFingerprint(appId: string, steps: readonly OrderRunStep[]): string {
  return fingerprintOrder(appId, ORDER_RUN_ACTION_ID, runOrderIdentityArgs(steps));
}

/* ------------------------------------------------------------------------- */
/* 3. Renderability — TOTAL over four reasons and TWO declared bounds          */
/* ------------------------------------------------------------------------- */

const RENDERABLE: OrderRunRenderability = Object.freeze({ renderable: true as const });
const NO_STEPS: OrderRunRenderability = Object.freeze({
  renderable: false as const,
  reason: 'no-steps' as const,
});
const STEP_COUNT: OrderRunRenderability = Object.freeze({
  renderable: false as const,
  reason: 'step-count' as const,
});
const UNRESOLVED_STEP: OrderRunRenderability = Object.freeze({
  renderable: false as const,
  reason: 'unresolved-step' as const,
});
const OVER_BUDGET: OrderRunRenderability = Object.freeze({
  renderable: false as const,
  reason: 'unrenderable-args' as const,
  cause: 'over-budget' as const,
});
const SECOND_PAYLOAD: OrderRunRenderability = Object.freeze({
  renderable: false as const,
  reason: 'unrenderable-args' as const,
  cause: 'second-payload' as const,
});

/**
 * The rendered argument disclosure for ONE step: `name: value` per line, names
 * sorted (so the surface paints a stable order) and lines joined by `\n`.
 *
 * A `code` argument is EXCLUDED (Spec #3581 ST-5): it is never painted in the
 * step's `name: value` lines — it is disclosed verbatim in the confirmation's
 * ONE scroll region and bounded by `ORDER_RUN_MAX_CODE_BYTES` instead.
 *
 * This is the text `ORDER_RUN_MAX_STEP_TEXT` bounds — the SAME rendering the
 * confirmation paints, so the predicate and the surface cannot disagree about
 * what "rendered" means.
 */
export function renderOrderRunStepArgs(args: Readonly<Record<string, string>>): string {
  return orderRunArgLines(args).join('\n');
}

/** The rendered lines, before the line breaks are inserted (the budget's units). */
function orderRunArgLines(args: Readonly<Record<string, string>>): readonly string[] {
  if (args === null || typeof args !== 'object') return [];
  return Object.keys(args)
    .filter((name) => name !== ORDER_RUN_CODE_PAYLOAD_ARG_NAME)
    .sort()
    .map((name) => `${name}: ${args[name]}`);
}

/**
 * How many RENDERED characters a step's argument disclosure occupies.
 *
 * The line breaks are NOT characters: `ORDER_RUN_MAX_STEP_TEXT` is a PAINTED-CHAR
 * budget (3 lines x 64 chars at 12px mono = 192), so a disclosure of three
 * 64-char lines sits exactly AT the bound and one character more refuses. A
 * newline is the disclosure box's own line structure, not a painted cell.
 */
function renderedArgChars(args: Readonly<Record<string, string>>): number {
  let chars = 0;
  for (const line of orderRunArgLines(args)) chars += line.length;
  return chars;
}

/** The UTF-8 byte length of a string (the `code` bound's unit — never chars). */
function utf8ByteLength(value: string): number {
  return UTF8_ENCODER.encode(value).length;
}

/**
 * A TOTAL predicate: can this run be shown EXACTLY as it will be executed?
 *
 * `no-steps` / `step-count` / `unresolved-step` / `unrenderable-args` (with its
 * cause) — exactly one answer, never a partial render and never a subset.
 *
 * Per step, in this order: (a) the rendered (non-`code`) argument lines over
 * `ORDER_RUN_MAX_STEP_TEXT`; (b) a PRESENT own `code` argument that is not a
 * string or exceeds `ORDER_RUN_MAX_CODE_BYTES` UTF-8 bytes; (c) the step counts
 * as payload-bearing when its args own `text` OR `code`. (a) and (b) are
 * checked before (c), so `over-budget` still wins over `second-payload`.
 */
export function canRenderOrderRun(run: OrderRun): OrderRunRenderability {
  const steps: readonly OrderRunStep[] = run?.steps ?? [];
  if (steps.length === 0) return NO_STEPS;
  if (steps.length > ORDER_RUN_MAX_STEPS) return STEP_COUNT;
  for (const step of steps) {
    // An unresolved id classifies `unknown` (`classifyOrder`'s fail-closed
    // verdict), so this arm and the gate's `refused-unknown` arm agree about
    // which runs are unconfirmable.
    if (step?.risk === 'unknown') return UNRESOLVED_STEP;
  }
  let payloadSteps = 0;
  for (const step of steps) {
    const args = step.args ?? {};
    if (renderedArgChars(args) > ORDER_RUN_MAX_STEP_TEXT) {
      return OVER_BUDGET;
    }
    if (Object.prototype.hasOwnProperty.call(args, ORDER_RUN_CODE_PAYLOAD_ARG_NAME)) {
      const argsRecord: Readonly<Record<string, unknown>> = args;
      const code: unknown = argsRecord[ORDER_RUN_CODE_PAYLOAD_ARG_NAME];
      if (typeof code !== 'string' || utf8ByteLength(code) > ORDER_RUN_MAX_CODE_BYTES) {
        return OVER_BUDGET;
      }
    }
    if (
      Object.prototype.hasOwnProperty.call(args, ORDER_RUN_PAYLOAD_ARG_NAME) ||
      Object.prototype.hasOwnProperty.call(args, ORDER_RUN_CODE_PAYLOAD_ARG_NAME)
    ) {
      payloadSteps += 1;
    }
  }
  if (payloadSteps > 1) return SECOND_PAYLOAD;
  return RENDERABLE;
}

/* ------------------------------------------------------------------------- */
/* 4. Build — ONE identity, stamped once                                      */
/* ------------------------------------------------------------------------- */

/** The tier a run addresses, read from the declaration site it came from. */
function orderRunTargetTier(appId: string): OrderRunTargetTier {
  // The SAME origin the receipt uses (`injection.ts:318-320`): an unknown id is
  // the built-in lane, never a guess about an id's shape.
  return locateAppDescriptionSource(appId)?.origin === 'installed' ? 'installed' : 'built-in';
}

/** True iff every step in the run can be reverted by its own app. */
function runUndoableOf(steps: readonly OrderRunStep[], risk: OrderRiskClass): boolean {
  if (risk === 'read' || risk === 'unknown') return false;
  return steps.every((step) => step.undoable === true);
}

/**
 * The run's consequence sentences, VERBATIM and in step order — one per
 * irreversible, non-`read` step. A run is irreversible when ANY step is, so the
 * gate datum must carry a warning for every such step rather than one
 * sentence standing in for several (the confirmation paints them per step).
 */
function runConsequenceOf(
  steps: readonly OrderRunStep[],
  risk: OrderRiskClass,
): string | null {
  if (risk === 'read' || risk === 'unknown') return null;
  const sentences = steps
    .filter((step) => step.undoable !== true)
    .map((step) => (typeof step.consequence === 'string' ? step.consequence.trim() : ''))
    .filter((sentence) => sentence !== '');
  return sentences.length === 0 ? null : sentences.join('\n');
}

/**
 * Build the run datum, or `null` when there is structurally nothing to run (a
 * blank app id — the ungrounded composer — or zero steps). Those two cases are
 * refused by typed replies, never by a partial run reaching the gate.
 *
 * The steps' `index` is stamped from their authored POSITION (a run is an
 * ordered list, so a step cannot carry an index that disagrees with where it
 * sits), and the identity is computed ONCE and copied onto
 * `gateInvocation.fingerprint` so the datum holds one value, not two.
 */
export function buildOrderRun(input: {
  appId: string;
  appName: string;
  hostingId: string;
  steps: readonly OrderRunStep[];
  source?: OrderRunSource;
}): OrderRun | null {
  const appId = typeof input.appId === 'string' ? input.appId.trim() : '';
  const authored = Array.isArray(input.steps) ? input.steps : [];
  if (appId === '' || authored.length === 0) return null;
  // Absent ⇒ `'user'` (R-4c). Only the literal `'agent'` marks an agent run, so a
  // malformed value fails closed to the non-emitting default.
  const source: OrderRunSource = input.source === 'agent' ? 'agent' : 'user';
  const steps = Object.freeze(
    authored.map((step, index) =>
      Object.freeze({
        index,
        actionId: step.actionId,
        label: step.label,
        risk: step.risk,
        undoable: step.undoable,
        consequence: step.consequence ?? null,
        args: Object.freeze({ ...(step.args ?? {}) }),
        hostAction: step.hostAction ?? null,
      }),
    ),
  );
  const risk = runRiskOf(steps);
  const identityArgs = runOrderIdentityArgs(steps);
  const fingerprint = fingerprintOrder(appId, ORDER_RUN_ACTION_ID, identityArgs);
  const gateInvocation: OrderInvocation = Object.freeze({
    appId,
    actionId: ORDER_RUN_ACTION_ID,
    args: identityArgs,
    risk,
    undoable: runUndoableOf(steps, risk),
    consequence: runConsequenceOf(steps, risk),
    fingerprint,
  });
  return Object.freeze({
    appId,
    appName: typeof input.appName === 'string' ? input.appName : '',
    hostingId: typeof input.hostingId === 'string' ? input.hostingId : '',
    targetTier: orderRunTargetTier(appId),
    source,
    steps,
    risk,
    gateInvocation,
    fingerprint,
  });
}

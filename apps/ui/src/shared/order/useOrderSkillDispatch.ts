/**
 * Spec #3243 ST-8 — the ONE order dispatcher.
 *
 * # A FOURTH FILTER on the SAME channel, never a second dispatch route
 *
 * `llm-skill-call` is the product's one execution seam, and it already carries
 * three filters: `useAppOpenRequests` (open/close), `useDoomModeSkill` (doom).
 * This is the fourth, and it follows their shape exactly — it listens on the
 * same channel, ignores every skill name that is not `order`, and never opens a
 * route of its own (`useAppOpenRequests.ts:168-174` documents the pattern:
 * "Anything that is neither intent is ignored here: zero spurious opens/closes
 * for every other skill (single shared dispatcher)").
 *
 * # The loop
 *
 *   model turn
 *     └─ llm-skill-call { skill: "order", arguments: { action, arguments } }
 *          ├─ buildOrderInvocation(...)  ── null → refused (fail closed)
 *          ├─ resolveOrderConfirmation()  ── 'refused-unknown' → resolveOrderDecision
 *          │                              │      ├─ ask    → the question (ambiguous reply)
 *          │                              │      └─ refuse → the refusal copy
 *          │                              ── 'needs-confirmation' → await the user
 *          │                              ── 'granted' → execute
 *          └─ executor: the app's SHIPPED mechanism
 *               ├─ performed + undoable   → registerOrderUndo(...) → performed copy
 *               ├─ performed + !undoable  → performed copy (the warning already ran)
 *               └─ unchanged / failed     → typed copy
 *   └─ exactly one reply, pushed through the shipped reply bridge + spoken
 *
 * # AC-7's executor arm is here, and it is a REFUSAL ORDER
 *
 * The gate is consulted BEFORE anything runs, and the executor is reached only
 * through a `granted` verdict. `needs-confirmation` cannot execute — the user's
 * confirm control is the only thing that can mint a grant (`confirmOrder`), and
 * that control is rendered by `OrderConfirmation` with `onConfirm` wired to the
 * `confirm` callback below. Nothing in this hook reads a model-supplied
 * confirmation-shaped argument: `args` reaches only `buildOrderInvocation`'s
 * fingerprint, and the classification itself is the REGISTRY's.
 *
 * # One action per order (AC-5's NARROW reading) → the RUN replaces the funnel
 *
 * Spec #3243's narrow reading proved "one action per order" against the shipped
 * declarations with a per-turn FUNNEL (a first-selection-wins arbitration). Spec
 * #3433 RETIRES that funnel: the unit is now the RUN — the turn's ORDERED list of
 * `order` calls, gated ONCE, executed step by step, halting on the first
 * non-performed step, with one record entry per attempted action.
 *
 * The funnel's displacement rule is gone with it, and that is deliberate: a run's
 * ordered steps are ALL admitted, so "one thing at a time" would refuse a lawful
 * second step. What replaces it is R-2e — the gate runs ONCE per run and never
 * per step — which is the property the funnel's arbitration was standing in for.
 *
 * # The turn boundary is the SHIPPED terminal signal, never a second timer
 *
 * The hook opens the turn's ACCUMULATION on the first `order` selection and
 * materialises its run on `llm-done` / `llm-error` — the same terminal events the
 * transport already uses to complete a generation (`TauriAdapter.
 * llmChatWithSkills`), so the run adds no timer and no second settle mechanism.
 * A DIRECT `dispatchOrderSelection` call (a test, the in-repo lever) with no turn
 * open is its own ONE-step run, which is the shipped single order: the same
 * sentence, the same label, the same gate and the same executor.
 */

import { useCallback, useEffect, useRef } from 'react';

import { adapterBridge } from '../utils/adapterBridge';
import type { LlmSkillCall } from '../../app/adapters/HostAdapter';
import {
  buildOrderInvocation,
  type OrderInvocation,
} from './orderActions';
import {
  confirmOrder,
  resolveOrderConfirmation,
  type OrderGateVerdict,
} from './confirmGate';
import { resolveOrderDecision } from './orderDecision';
import {
  isOrderRunUnansweredDetail,
  orderCancelledReply,
  orderNeedsConfirmationReply,
  orderNothingToUndoReply,
  orderRefusedUnknownReply,
  orderRunHaltedReply,
  orderRunLabel,
  orderRunNothingToDoReply,
  orderRunPerformedReply,
  orderRunTooLongReply,
  orderRunUnansweredReply,
  orderRunUnrenderableReply,
  orderUndoReply,
  terminalOrderRefusalReply,
  terminalReadRefusalReply,
  type OrderRunUnansweredDetail,
  type TerminalReadRefusalCondition,
  type TerminalRefusalCondition,
} from './orderReply';
import {
  hasOrderUndo,
  registerOrderUndo,
  undoLastOrder,
} from './orderUndo';
import { classifyOrder, readOrderSurface } from './actionRisk';
import {
  ORDER_RUN_MAX_STEPS,
  buildOrderRun,
  canRenderOrderRun,
  type OrderRun,
  type OrderRunEntry,
  type OrderRunOutcome,
  type OrderRunRecordState,
  type OrderRunRenderability,
  type OrderRunStep,
} from './orderRun';
import { runWireframeOrder } from './wireframeOrderSurface';
import {
  TERMINAL_READ_OUTPUT_ACTION,
  TERMINAL_RUN_COMMAND_ACTION,
  TERMINAL_SUBMIT_SEQUENCE,
  readTerminalOutput,
  runTerminalCommand,
} from './terminalOrderSurface';
import {
  readBoundTerminalSession,
  type BoundTerminalTarget,
  type TerminalTargetState,
} from '../../applications/terminal/boundSession';
import {
  beginTerminalOrderRun,
  settleTerminalOrderRun,
  type TerminalOrderRecord,
} from '../../applications/terminal/orderAudit';
import {
  awaitOrderConfirmation,
  beginOrderFlight,
  beginOrderRunRecord,
  clearOrderConfirmationRequest,
  clearOrderFlight,
  readOrderConfirmationRequest,
  readOrderFlight,
  markOrderFlightRunning,
  recordOrderRunEntry,
  requestOrderConfirmation,
  settleOrderFlight,
  settleOrderRunRecord,
} from './orderFlight';
import { readPlacement } from '../placement/placementStore';
import { readHostingWebviewId } from '../window-system/windowIdentity';
import { locateAppDescriptionSource } from '../app-intelligibility/description';
import {
  INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE,
  runInstalledOrderSteps,
  type InstalledOrderRunResult,
  type InstalledOrderStepOutcome,
} from '../app-agent';
import {
  installedOrderExecutorFor,
  type InstalledOrderActionRecord,
} from './orderClassification';
import { pushAppOpenReply } from '../components/companion/skillBridge';
import { speakCompanionReply } from '../companion/companionSpeech';

/** The skill name this filter owns. Every other selection is ignored here. */
export const ORDER_SKILL_NAME = 'order';

/** The `arguments.action` / `arguments.arguments` keys of the offered schema. */
export const ORDER_ACTION_ARG = 'action';
export const ORDER_ARGUMENTS_ARG = 'arguments';

/** The outcome of driving one order — the caller's/test's reading, never user copy. */
export type OrderDispatchOutcome =
  | { readonly kind: 'refused'; readonly text: string }
  /**
   * Spec #3245 ST-2 — Fredo could not resolve the selected action AND the app
   * offers actions to choose from, so he asked instead of guessing. `question` is
   * the ONE string the reply bubble and the ticker both carry.
   */
  | { readonly kind: 'ask'; readonly question: string }
  | { readonly kind: 'needs-confirmation'; readonly invocation: OrderInvocation }
  | { readonly kind: 'performed'; readonly text: string; readonly undoable: boolean }
  | { readonly kind: 'failed'; readonly text: string }
  /**
   * Spec #3295 ST-6 — the ONE new arm. An out-of-process action (the terminal
   * write) has STARTED but not resolved: the flight stays in its shipped
   * `running` state, and the executor's `settle()` arm settles it and pushes the
   * ONE reply when the IPC resolves. This is not a second loop — the async
   * continuation runs exactly once, in `.catch`-guarded code.
   */
  | { readonly kind: 'pending' }
  /**
   * Spec #3433 ST-3 — the selection JOINED its turn's open run. Nothing has been
   * gated, decided or executed yet: the run is materialised when the turn closes
   * (`llm-done` / `llm-error`), which is what makes ONE gate decision per turn
   * possible at all. Only reachable while a turn is accumulating.
   */
  | { readonly kind: 'buffered' }
  | { readonly kind: 'ignored' };

/**
 * A terminal-style settle's terminal verdict (Spec #3295 contracts §2). Never
 * `pending`: an action that never resolves is not an outcome.
 */
export type SettledOrderOutcome =
  | { readonly status: 'performed'; readonly text?: string; readonly detail?: string }
  | { readonly status: 'failed'; readonly text?: string; readonly detail?: string };

/**
 * What an executor returns.
 *
 * The shipped arm stays SYNCHRONOUS (its only instances — Wireframe's — are
 * in-process). `pending` is the ONE extension: both PTY commands are async IPC,
 * so a synchronous `performed` would be a claim made before the write resolved.
 * `detail` carries the typed refusal token; `settle()` is called ONCE.
 */
export type OrderExecutorOutcome =
  | {
      readonly status: 'performed' | 'unchanged' | 'failed';
      readonly undo?: () => boolean;
      readonly detail?: string;
    }
  | { readonly status: 'pending'; readonly settle: () => Promise<SettledOrderOutcome> };

/**
 * The executor registry: `appId` → the app's SHIPPED mechanism.
 *
 * A map rather than a switch, so an app that declares actions supplies its own
 * executor and nothing here re-implements any app's behaviour (G-522). An app
 * with no entry is a typed failure — never a silent no-op.
 */
export type OrderExecutor = (
  actionId: string,
  args: Readonly<Record<string, string>>,
) => OrderExecutorOutcome;

/**
 * Spec #3295 ST-6 — Terminal's executor, adapted to the registry's
 * `(actionId, args)` shape.
 *
 * ## Spec #3421 ST-3 — dispatch BOTH declared actions, and refuse only a stranger
 *
 * The terminal declares TWO actions: the destructive write and the bounded read.
 * Each is dispatched to its own shipped mechanism here, so a declared, classified,
 * census-covered read is actually EXECUTED rather than refused at dispatch. An id
 * that is neither is still a typed failure — never a silent no-op and never a
 * delegation to "the only mechanism".
 *
 * This branch is load-bearing rather than cosmetic: before it, the read fell
 * through to `{ status: 'failed' }`, the SYNCHRONOUS arm, which routes to
 * `orderRefusedUnknownReply` and tells the user *I can't carry out that order in
 * Terminal yet* about an action that is fully shipped.
 */
function runTerminalOrder(
  actionId: string,
  args: Readonly<Record<string, string>>,
): OrderExecutorOutcome {
  if (actionId === TERMINAL_RUN_COMMAND_ACTION.id) return runTerminalCommand(args);
  if (actionId === TERMINAL_READ_OUTPUT_ACTION.id) return readTerminalOutput(args);
  return { status: 'failed' };
}

const EXECUTORS: Readonly<Record<string, OrderExecutor>> = Object.freeze({
  wireframe: runWireframeOrder,
  terminal: runTerminalOrder,
});

/** Read the model's `arguments` object as the string-valued arg bag. */
function readArgBag(raw: unknown): Record<string, string> {
  if (raw === null || typeof raw !== 'object') return {};
  const bag: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    // Every declared argument is string-valued at this seam. A non-string value
    // is kept by its JSON text so it still changes the fingerprint (an injected
    // key must not ride a grant minted for the clean invocation).
    bag[key] = typeof value === 'string' ? value : JSON.stringify(value);
  }
  return bag;
}

/** Push one reply through the shipped channel AND speak it (AC-1). */
function settleReply(text: string): void {
  pushAppOpenReply({ kind: 'success', text });
  // ST-7's seam, and therefore the one-channel rule's speech arm: the reply
  // surface already carries the sentence, so speech is the audio channel.
  speakCompanionReply(text);
}

/**
 * Deliver the ASK (Spec #3245 R-2a / D3): ONE reply, pushed and spoken.
 *
 * **The kind is `ambiguous`, never `success`.** `ambiguous` is the shipped kind
 * for exactly this interaction — a question with candidate options
 * (`appOpenAmbiguousReply`) — and it takes the shipped NON-success arm: the error
 * beat and `ERROR_HOLD_MS` (8 s), which is what a two-clause question with
 * options needs. `success` would take the happy beat (5 s) and amount to a claim
 * that the order SUCCEEDED, which is the opposite of "I'm not sure".
 *
 * That is why the ask does not travel `settleReply`: that helper's `success` is
 * hardcoded for performed / needs-confirmation / refusal text, and every one of
 * those IS a statement about the order. The ask is not.
 */
function askReply(question: string): void {
  pushAppOpenReply({ kind: 'ambiguous', text: question });
  speakCompanionReply(question);
}

/* ------------------------------------------------------------------------- */
/* Spec #3295 ST-6 — the async arm (the `pending`/`settle` outcome)            */
/* ------------------------------------------------------------------------- */

/**
 * The executor's typed refusal TOKEN → the user-facing CONDITION and the flight
 * state it settles as (Spec #3295 contracts §9).
 *
 * The two `unreachable` conditions deliberately share a token and NOT a sentence:
 * the executor's `unreachable` is always the dead-PTY one (`pty-unreachable`),
 * while the RESOLVER's `unreachable` state is the webview boundary, refused
 * before an invocation exists. `audit-unavailable` is a `refused` (nothing ran);
 * a dead PTY is a `failed` (the write was attempted and rejected).
 */
function refusalConditionForToken(
  token: string | undefined,
): { readonly condition: TerminalRefusalCondition; readonly state: 'refused' | 'failed' } | null {
  switch (token) {
    case 'target-changed':
      return { condition: 'target-changed', state: 'refused' };
    case 'payload-rejected':
      return { condition: 'payload-rejected', state: 'refused' };
    case 'audit-unavailable':
      return { condition: 'audit-unavailable', state: 'refused' };
    case 'unreachable':
      return { condition: 'pty-unreachable', state: 'failed' };
    default:
      return null;
  }
}

/**
 * Spec #3421 ST-3 — the settle's typed token → the ONE sentence, over BOTH
 * terminal actions' vocabularies.
 *
 * `unreadable` is the READ's only token (the write can never produce it: it is
 * `get_pty_buffer` rejecting) and it renders the READ's own sentence from
 * `orderReply.ts`. Every write token keeps the sentence it shipped with, byte for
 * byte — the mapping is additive, never a rewrite.
 *
 * An unmapped token yields `null`, and the caller renders the settle-lost
 * sentence. That is the DEFECT reading, not a fallback: a widened adapter whose
 * token arrived unmapped claims uncertainty where the fault is known.
 */
function refusalForToken(
  token: string | undefined,
): { readonly state: 'refused' | 'failed'; readonly text: string } | null {
  if (token === 'unreadable') {
    return { state: 'failed', text: terminalReadRefusalReply('unreadable') };
  }
  const refusal = refusalConditionForToken(token);
  if (refusal === null) return null;
  return { state: refusal.state, text: terminalOrderRefusalReply(refusal.condition) };
}

/**
 * The ONE continuation that OWNED a pending step's settle now lives on the run's
 * step loop (`settlePendingRunStep`, below): a run records the step, then resumes
 * at the next one, so there is no second dispatch path here — the single-action
 * settle was the pre-run shape of exactly that continuation.
 */

/* ------------------------------------------------------------------------- */
/* The RUN (Spec #3433 ST-3) — one turn, one ordered run, ONE gate decision    */
/*                                                                            */
/* The turn funnel that used to live here is RETIRED. Its arbitration (one     */
/* action per turn, a lawful lookup ahead of it, a displacement refusal) is    */
/* what the run REPLACES: a run's ordered steps are all admitted, batched into */
/* ONE confirmation and dispatched in ORDER. Keeping the funnel beside the run */
/* would be two gates for one decision, which is the failure this slice exists */
/* to remove — so the funnel's symbols are gone from this file rather than     */
/* left dormant.                                                              */
/* ------------------------------------------------------------------------- */

/** One `order` selection as the offer schema delivers it (`action` + `arguments`). */
export interface OrderSkillSelection {
  readonly action?: unknown;
  readonly arguments?: unknown;
}

/**
 * The OPEN turn's accumulated selections, or `null` when no turn is
 * accumulating.
 *
 * Module-scoped for the same reason as the flight and the grant store: the
 * selections of ONE turn arrive on the Home tree's listener and the run they
 * become is executed from there too, so no React owner exists that could hold
 * them across a composer re-render.
 *
 * A turn closes on `llm-done` / `llm-error` — the SAME shipped generation
 * boundary the funnel used, so the run adds no timer and no second settle
 * mechanism.
 */
let turnSelections: OrderSkillSelection[] | null = null;

/** Close the turn's accumulation and materialise its ONE run. */
function closeRunTurn(): void {
  if (turnSelections === null) return;
  const selections = turnSelections;
  turnSelections = null;
  // An ordinary companion turn selects no order at all: it must produce NO
  // reply (a "nothing to carry out" sentence on every generation would be the
  // surface narrating its own silence).
  if (selections.length === 0) return;
  dispatchOrderSelections(selections);
}

/**
 * Drop the open turn's accumulation. TEST ONLY — `llm-done` closes it in
 * product, and a suite that drives selections directly must start from an empty
 * buffer so one case cannot leak into the next.
 */
export function resetOrderRunSelectionsForTests(): void {
  turnSelections = null;
}

/** The action's declared label, for copy — the id when it does not resolve. */
function declaredLabelFor(appId: string, actionId: string): string {
  return (
    readOrderSurface(appId)?.actions.find((candidate) => candidate.id === actionId)?.label ?? actionId
  );
}

/**
 * The window/instance a run's steps address.
 *
 * An INSTALLED package runs in its own `installed-<id>` window (the label
 * vocabulary `windowIdentity.ts` mints), everything else in the window this
 * webview IS. The origin is read from the SAME resolver `buildOrderRun` derives
 * its `targetTier` from — one source of truth about where an app lives, used
 * here only to NAME the window.
 */
function addressedHostingId(appId: string): string {
  const origin = locateAppDescriptionSource(appId)?.origin;
  return origin === 'installed' ? `installed-${appId}` : readHostingWebviewId();
}

/**
 * Build ONE run step from a selection.
 *
 * `risk` / `undoable` / `consequence` are the DECLARATION's (`classifyOrder`),
 * never the model's — the same construction the single-action datum used, so a
 * run cannot be described as safer than its most dangerous step.
 *
 * `index` is stamped by `buildOrderRun` from the AUTHORED position (a run is an
 * ordered list), so the value passed here is a placeholder.
 *
 * `hostAction` is the DECLARATION's routing key (`InstalledOrderActionRecord
 * .hostAction`): `null` for a built-in step and for an INSTALLED APP-LOCAL step
 * (the package's own code applies it — `installedOrderExecutorFor`'s `mode:
 * 'local'`), and the declared host action for a capability-bearing one. It is the
 * declaration's datum, never the payload's: nothing a model supplies can name a
 * host action.
 */
function buildRunStep(
  appId: string,
  actionId: string,
  args: Readonly<Record<string, string>>,
): OrderRunStep {
  const classification = classifyOrder(appId, actionId);
  return {
    index: 0,
    actionId,
    label: declaredLabelFor(appId, actionId),
    risk: classification.risk,
    undoable: classification.undoable,
    consequence: classification.consequence,
    args,
    hostAction: declaredHostActionFor(appId, actionId),
  };
}

/**
 * The REGISTERED declaration for one installed action, as its record shape.
 *
 * `registerInstalledOrderSurface` publishes the host's record set AS the surface
 * (`{ actions: records }`), so the surface's action object for an installed app IS
 * the `InstalledOrderActionRecord` — its `hostAction` is present at runtime even
 * though `FredoOrderAction` does not declare that member. This is the ONE read of
 * it; the cast is documented rather than hidden because the routing key is the
 * declaration's own datum and has no other synchronous source.
 *
 * `null` for a built-in app (no installed record exists) and for an id the app
 * does not declare.
 */
function installedDeclarationFor(
  appId: string,
  actionId: string,
): InstalledOrderActionRecord | null {
  if (locateAppDescriptionSource(appId)?.origin !== 'installed') return null;
  const action = readOrderSurface(appId)?.actions.find((candidate) => candidate.id === actionId);
  return action === undefined ? null : (action as unknown as InstalledOrderActionRecord);
}

/**
 * The step's routing key, or `null` when it has none.
 *
 * `invoke` vs `local` is `installedOrderExecutorFor`'s rule (ST-6's ONE derivation
 * from the record), so this function does not restate it: a `local` step carries
 * NO host action (the package's own code applies it), and an `invoke` step carries
 * the declared name verbatim.
 */
function declaredHostActionFor(appId: string, actionId: string): string | null {
  const declaration = installedDeclarationFor(appId, actionId);
  if (declaration === null) return null;
  if (installedOrderExecutorFor(declaration).mode !== 'invoke') return null;
  const hostAction = typeof declaration.hostAction === 'string' ? declaration.hostAction.trim() : '';
  return hostAction === '' ? null : hostAction;
}

/** The record entry for one step, as the gate's verdict and the step's outcome describe it. */
function entryFor(
  step: OrderRunStep,
  gateDecision: OrderGateVerdict,
  outcome: OrderRunOutcome,
  detail: string,
): OrderRunEntry {
  return {
    index: step.index,
    actionId: step.actionId,
    label: step.label,
    risk: step.risk,
    gateDecision,
    outcome,
    detail,
  };
}

/** One step's record entry for an ATTEMPTED action — `performed` is never claimed for a `read`. */
function attemptedEntry(
  step: OrderRunStep,
  gateDecision: OrderGateVerdict,
  status: 'performed' | 'unchanged' | 'failed',
  detail: string,
): OrderRunEntry {
  const outcome: OrderRunOutcome =
    status === 'performed' ? (step.risk === 'read' ? 'unchanged' : 'performed') : status;
  return entryFor(step, gateDecision, outcome, status === 'failed' ? detail : '');
}

/**
 * The disposition of an `unknown` RUN, in the shipped decision's own vocabulary.
 *
 * A ONE-step run IS the shipped single order (its sentence is that order's, its
 * label is the action's), so it keeps the shipped unsure path — the app's
 * declared actions are offered as a question. A MULTI-step run REFUSES instead
 * (R-2d): a menu cannot re-author an ordered list, so naming one candidate would
 * not answer the order the user gave.
 */
function unknownRunDisposition(
  run: OrderRun,
  appName: string,
): { readonly kind: 'ask'; readonly question: string } | { readonly kind: 'refuse' } {
  if (run.steps.length !== 1) return { kind: 'refuse' };
  const step = run.steps[0];
  if (step === undefined) return { kind: 'refuse' };
  const invocation = buildOrderInvocation(run.appId, step.actionId, step.args);
  if (invocation === null) return { kind: 'refuse' };
  const decision = resolveOrderDecision(invocation, appName);
  return decision.kind === 'ask'
    ? { kind: 'ask', question: decision.question }
    : { kind: 'refuse' };
}

/**
 * **THE RUN DISPATCHER — the ONE gate decision for one turn's ordered run.**
 *
 * The gate is consulted EXACTLY ONCE, on the run's own datum
 * (`run.gateInvocation` — the shipped `OrderInvocation` shape with the reserved
 * action-id lane, so no single-action grant can authorise a run), and NEVER per
 * step: a run re-gated inside its step loop would be the two-gates defect and
 * F-RUN-1's `grants 3` reading.
 *
 * The arms, in the ONE order the plan binds:
 *
 *   `refused-unknown`      → no dialog, the SHIPPED refusal (or, for a one-step
 *                            run, the shipped question); every step records
 *                            `not-run` under the run's own verdict; nothing runs.
 *   unrenderable           → REFUSED with its named reason (`step-count` /
 *                            `unrenderable-args` / `no-steps`), never narrowed to
 *                            a renderable subset; no entries (nothing attempted).
 *   `needs-confirmation`   → ONE dialog for the whole run, carrying every step.
 *                            The refused-attempt shape is recorded HERE (one
 *                            `refused` entry per step with the gate's verdict);
 *                            a CANCEL settles it `not-started`, which empties
 *                            them — the two shapes cannot converge (ruling 8).
 *   `granted`              → execute, in order (`executeOrderRun`).
 */
export function dispatchOrderSelections(
  selections: readonly OrderSkillSelection[],
): OrderDispatchOutcome {
  const placement = readPlacement();
  // AC-3's subject: the app resolved AT SUBMIT. With no placement there is no
  // resolved target, so the run is refused by name rather than narrated.
  const appId = placement?.appId ?? '';
  const appName = placement?.appName ?? '';

  if (appId === '') {
    // The UNGROUNDED composer: there is no resolved target, so there is nothing
    // to address. Refused by name (UIUX-D7) rather than narrated as prose, and
    // before anything is built — a run needs a target before it needs steps.
    return refuseWithoutRun('', appName, orderRefusedUnknownReply(appName));
  }

  if (!Array.isArray(selections) || selections.length === 0) {
    return refuseWithoutRun(appId, appName, orderRunNothingToDoReply(appName));
  }

  // ── The bound-target resolution, ONCE, BEFORE the fingerprint ──────────────
  // (Spec #3295 hop 3–4) The model supplies only the payload; `sessionId` is
  // written HERE from the resolver — a model-named session would be a silent
  // re-target. ONE read for the whole run: every step addresses the SAME bound
  // target, and a per-selection read could describe a session the refusal never
  // meant.
  //
  // A non-`present` answer does NOT refuse here (Spec #3433 ST-3b): the run is
  // BUILT, gated and refused through the run RECORD, so the resolver's state is
  // readable as the record's run-level `detail` (F-RUN-13 / RULING 5). The FIRST
  // terminal selection decides — the run is refused as a whole.
  const boundTarget = readRunBoundTarget(selections);
  const steps: OrderRunStep[] = [];
  for (const selection of selections) {
    const actionId = typeof selection.action === 'string' ? selection.action.trim() : '';
    const modelArgs = readArgBag(selection.arguments);
    if (boundTarget !== null && boundTarget.target.state === 'present' && isTerminalAction(actionId)) {
      modelArgs.sessionId = boundTarget.target.sessionId;
    }
    steps.push(buildRunStep(appId, actionId, modelArgs));
  }

  const run = buildOrderRun({
    appId,
    appName,
    hostingId: addressedHostingId(appId),
    steps,
  });
  if (run === null) {
    // No dispatchable run at all (the ungrounded composer, or nothing to run).
    const text = appId === '' ? orderRefusedUnknownReply(appName) : orderRunNothingToDoReply(appName);
    return refuseWithoutRun(appId, appName, text);
  }

  // AC-3's record is created at SUBMIT, before the gate: the ticker names the
  // ORIGINAL app from this moment, so a later move cannot change it.
  beginOrderFlight({
    orderId: `order-${run.fingerprint}-${Date.now()}`,
    appId: run.appId,
    appName,
  });

  // ── THE ONE GATE DECISION FOR THE RUN ─────────────────────────────────────
  const verdict = resolveOrderConfirmation(run.gateInvocation);

  // ── The bound target (Spec #3295 AC4; tokens by RULING 5 / GAP-5) ─────────
  // A run whose bound window/instance is not `present` cannot be AIMED at all, so
  // it is refused BEFORE the unknown and renderability arms — the shipped
  // precedence — in the terminal path's OWN sentence, and the resolver's state is
  // stamped on the record as its run-level `detail`. Zero entries, because no
  // step was attempted; `present` stamps NOTHING (the key is ABSENT).
  if (boundTarget !== null && boundTarget.target.state !== 'present') {
    if (boundTarget.actionId === TERMINAL_READ_OUTPUT_ACTION.id) {
      return refuseUnboundTerminalRead(boundTarget.target, run, appName, verdict);
    }
    return refuseUnboundTerminal(boundTarget.target, boundTarget.args, run, appName, verdict);
  }

  if (verdict === 'refused-unknown') {
    const disposition = unknownRunDisposition(run, appName);
    beginOrderRunRecord(run, verdict);
    for (const step of run.steps) {
      recordOrderRunEntry(entryFor(step, verdict, 'not-run', ''));
    }
    settleOrderRunRecord('settled');
    if (disposition.kind === 'ask') {
      // TWO SURFACES, ONE DATUM (the shipped ask): the ticker renders the
      // flight's `text`, so it carries the QUESTION ITSELF — an empty text would
      // claim Fredo is working while he is waiting for the user.
      settleOrderFlight({ state: 'needs-clarification', text: disposition.question });
      askReply(disposition.question);
      return { kind: 'ask', question: disposition.question };
    }
    const text = orderRefusedUnknownReply(appName);
    settleOrderFlight({ state: 'refused', text });
    settleReply(text);
    return { kind: 'refused', text };
  }

  const renderability = canRenderOrderRun(run);
  if (!renderability.renderable) {
    const text = runRefusalText(appName, renderability);
    // NOTHING was attempted, so the record has no entries and says so with its
    // own state — never a fabricated entry for work that never began.
    return refuseRunWithRecord(run, appName, verdict, text, 'not-started');
  }

  if (verdict === 'needs-confirmation') {
    // THE REFUSED-ATTEMPT SHAPE (ruling 8): the dispatch reached the gate without
    // a satisfying confirmation, so every step owes ONE `refused` entry carrying
    // the gate's own verdict, and nothing runs. A later CANCEL settles this
    // record `not-started`, which empties the entries — so the cancel's shape
    // (zero entries) and the refused attempt's shape (one per step) stay apart.
    beginOrderRunRecord(run, verdict);
    for (const step of run.steps) {
      recordOrderRunEntry(entryFor(step, verdict, 'refused', ''));
    }
    awaitOrderConfirmation();
    const label = orderRunLabel(run.steps.length, run.steps[0]?.label);
    // The dialog is the approval record, so the RUN travels with the decision —
    // the surface renders the steps the user is approving, and the confirm path
    // resolves THIS run from the same hand-off.
    requestOrderConfirmation({ invocation: run.gateInvocation, label, appName, run });
    const text = orderNeedsConfirmationReply(appName, label);
    settleReply(text);
    return { kind: 'needs-confirmation', invocation: run.gateInvocation };
  }

  // `granted` — a `read` run: no dialog, no GRANT consulted or consumed. The
  // gate ITSELF was consulted once (above), which is what R-1c claims.
  return executeOrderRun(run, appName);
}

/**
 * The refusal sentence for an unrenderable run — one sentence per NAMED reason.
 *
 * `unresolved-step` is UNIT-ONLY: an unresolved id classifies `unknown`, so the
 * live surface is the shipped refusal (or question) above and this arm exists
 * only so the predicate stays total.
 */
function runRefusalText(
  appName: string,
  renderability: Exclude<OrderRunRenderability, { renderable: true }>,
): string {
  if (renderability.reason === 'step-count') {
    // The number is the CONSTANT, so the sentence cannot disagree with the bound.
    return orderRunTooLongReply(appName, ORDER_RUN_MAX_STEPS);
  }
  if (renderability.reason === 'no-steps') return orderRunNothingToDoReply(appName);
  if (renderability.reason === 'unrenderable-args') {
    return orderRunUnrenderableReply(appName, renderability.cause);
  }
  // `unresolved-step` — unit-only (see above). The shipped refusal is the honest
  // live sentence for a run whose step cannot be described.
  return orderRefusedUnknownReply(appName);
}

/* ------------------------------------------------------------------------- */
/* Spec #3433 ST-3b — the run's BOUND TARGET and its run-level record token    */
/*                                                                            */
/* The record carries ONE run-level `detail` (ST-2b's `OrderRunRecord.detail?`) */
/* for a refusal that happened before any step could be attempted — otherwise   */
/* the state that refused the run has nowhere to live (F-RUN-13 / RULING 5).   */
/* The vocabulary is the plan's, unchanged: THREE facts, THREE tokens, and     */
/* `present` carries NONE — the key is ABSENT, never `''` and never `null`.    */
/* ------------------------------------------------------------------------- */

/** The record tokens for the three non-`present` bound-target states. */
export type BoundTargetDetailToken =
  | 'target-unreachable'
  | 'target-unestablished'
  | 'target-absent';

/**
 * The token per state, over the CLOSED union — so a fifth resolver state is a
 * COMPILE error until it is worded, and `present`'s `undefined` is stated here
 * (where the reader looks) rather than hidden in a call site's `if`.
 */
const BOUND_TARGET_DETAIL_TOKENS: Readonly<
  Record<TerminalTargetState, BoundTargetDetailToken | undefined>
> = Object.freeze({
  present: undefined,
  unreachable: 'target-unreachable',
  unestablished: 'target-unestablished',
  absent: 'target-absent',
});

/** The run-level record token for a resolved bound-target state (`present` ⇒ none). */
function boundTargetDetailToken(state: TerminalTargetState): BoundTargetDetailToken | undefined {
  return BOUND_TARGET_DETAIL_TOKENS[state];
}

/** True iff `actionId` is one of the terminal's declared actions. */
function isTerminalAction(actionId: string): boolean {
  return (
    actionId === TERMINAL_RUN_COMMAND_ACTION.id || actionId === TERMINAL_READ_OUTPUT_ACTION.id
  );
}

/** The run's bound target, as the FIRST terminal selection in it resolves. */
interface RunBoundTarget {
  readonly target: BoundTerminalTarget;
  /** That selection's action id — it decides the refusal's SENTENCE family. */
  readonly actionId: string;
  /** That selection's arg bag — the durable row's "what was going to be typed". */
  readonly args: Readonly<Record<string, string>>;
}

/**
 * Resolve the run's bound target ONCE, from its first terminal selection, or
 * `null` when the run declares no terminal step at all.
 *
 * The resolver is the shipped four-state one; this function adds no state and no
 * fallback. It runs BEFORE the fingerprint so `sessionId` can be stamped from the
 * resolver (never from the model) — and it returns the NON-`present` answer as
 * well, because the refusal that follows needs the state to name its token.
 */
function readRunBoundTarget(
  selections: readonly OrderSkillSelection[],
): RunBoundTarget | null {
  for (const selection of selections) {
    const actionId = typeof selection.action === 'string' ? selection.action.trim() : '';
    if (!isTerminalAction(actionId)) continue;
    return {
      target: readBoundTerminalSession(),
      actionId,
      args: readArgBag(selection.arguments),
    };
  }
  return null;
}

/**
 * Settle a run that never became a run at all (nothing to do, ungrounded) — flight only.
 */
function refuseWithoutRun(appId: string, appName: string, text: string): OrderDispatchOutcome {
  beginOrderFlight({ orderId: `order-${Date.now()}`, appId, appName });
  settleOrderFlight({ state: 'refused', text });
  settleReply(text);
  return { kind: 'refused', text };
}

/**
 * Settle a run that was BUILT and then refused before any step could run.
 *
 * The record is begun with the verdict the gate actually returned, so no entry
 * (and no record) can describe a decision the gate did not make, and it is
 * settled with the state that says what happened: `not-started` when nothing was
 * attempted (an unrenderable or unaddressable run), which is also the shape that
 * cannot carry entries.
 *
 * `detail` (Spec #3433 ST-3b) is the run's OWN token, and ONLY a run-level fact
 * may be passed: the bound-target state (`target-*`), or a record token the plan
 * lists for the run as a whole. A per-ENTRY code (`consent_required`, a step's
 * `step-timeout`) belongs on the entry that earned it and MUST NOT be moved here
 * — the two are different subjects, one run versus one attempted action.
 */
function refuseRunWithRecord(
  run: OrderRun,
  appName: string,
  verdict: OrderGateVerdict,
  text: string,
  state: OrderRunRecordState,
  detail?: string,
): OrderDispatchOutcome {
  beginOrderRunRecord(run, verdict, detail);
  settleOrderRunRecord(state, detail);
  settleOrderFlight({ state: 'refused', text });
  settleReply(text);
  return { kind: 'refused', text };
}

/* ------------------------------------------------------------------------- */
/* Execution — the steps, in order, halting on the first non-performed one     */
/* ------------------------------------------------------------------------- */

/** How far a run has got: the steps that completed, and whether it halted. */
interface RunProgress {
  completed: number;
  /**
   * A single-step run's own settle TEXT, when its executor put one on the wire
   * (Spec #3421: `terminal.read_output`'s bounded tail).
   *
   * Scoped to a ONE-step run on purpose: a run of several steps settles with ONE
   * run sentence, while a run of one IS the shipped single action — so its
   * sentence must stay byte-identical, tail and all.
   */
  carriedText: string;
}

/**
 * **Execute ONE granted run.** The ONLY execution path for an order now — there
 * is no second, single-action executor beside it, because a run of one step IS
 * the single order.
 *
 * The steps run in AUTHORED ORDER, each through its app's SHIPPED executor
 * (`EXECUTORS`, `:229`) — the run adds no app behaviour and bypasses none. The
 * first non-performed step HALTS the run: later steps record `not-run` (never
 * omitted), and the ONE settle sentence names the halt.
 */
export function executeOrderRun(run: OrderRun, appName: string): OrderDispatchOutcome {
  // ── The run is BEGINNING (the gate granted it) ────────────────────────────
  // The flight must leave `needs-confirmation` HERE: that is the WAITING state, and
  // a granted run that kept publishing it would report an unanswered prompt for
  // work already in flight (the ticker's `data-order-state`, and every consumer
  // that reads the state). `running` + an empty text is the ticker's own
  // `Working in {app}…`, and the ONE settle (or the crossing's report) replaces it.
  markOrderFlightRunning();
  // A granted verdict is the only way in — the gate ran once, upstream, and the
  // grant was minted by the user's confirm and consumed by that same gate read.
  beginOrderRunRecord(run, 'granted');
  // ── The tier decides the MECHANISM, and nothing else does ─────────────────
  // An INSTALLED run crosses ONCE: its whole ordered list rides the existing
  // request pair into the package's own window and its per-step outcomes come back
  // on the same beacon (Spec #3433 ST-5's carrier, ST-6's `runInstalledOrderSteps`).
  // The built-in path below is unchanged and stays the ONLY user of `EXECUTORS` —
  // no installed entry is added to it, and no command or capability is added
  // anywhere: the installed tier is exactly the wire it already had.
  if (run.targetTier === 'installed') return crossInstalledOrderRun(run, appName);
  return advanceRun(run, { completed: 0, carriedText: '' }, 0, appName);
}

/**
 * Carry an INSTALLED run across the boundary and map its report back onto the
 * record (Spec #3433 ST-6's seam, wired HERE — the run's dispatch lives in this
 * module, so this is the carrier's first and only production call site).
 *
 * The carrier is a single bounded await (`INSTALLED_ORDER_RUN_TIMEOUT_MS`, 8000)
 * that RESOLVES with a typed result and never throws. Two shapes come back:
 *
 *   - **outcomes** — one per attempted step, mapped in ORDER: `performed` on a
 *     `read` step is the record's `unchanged` (a read changes nothing), a tier
 *     refusal carries its SHIPPED `CapabilityRefusalCode` as the entry's `detail`,
 *     and the first non-`performed` step HALTS the run (later steps `not-run`);
 *   - **a run-level failure token** (`step-timeout`, `report-oversize`,
 *     `report-unavailable`) — nothing was reported, so the record settles with
 *     that token as its RUN-LEVEL `detail` and one `failed` entry per attempted
 *     step. The token is the plan's record vocabulary, never a new refusal code.
 *
 * A reinstated client-side refusal for an installed app is deliberately ABSENT:
 * the app's own window is reachable through the carrier, so refusing before the
 * crossing would be the pre-ST-5 placeholder this slice removes.
 */
function crossInstalledOrderRun(run: OrderRun, appName: string): OrderDispatchOutcome {
  const carried = run.steps.map((step) => ({ actionId: step.actionId, args: step.args }));
  void (async (): Promise<void> => {
    let result: InstalledOrderRunResult | null = null;
    try {
      result = await runInstalledOrderSteps(run.appId, carried);
    } catch {
      // The carrier is documented to resolve rather than throw; a throw is still a
      // report we do not have — never a claim that something ran.
      result = null;
    }

    if (result === null) {
      failInstalledRun(run, appName, INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE);
      return;
    }
    if (!result.ok || result.failure !== '') {
      const token = result.failure === '' ? INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE : result.failure;
      failInstalledRun(run, appName, token);
      return;
    }
    applyInstalledOutcomes(run, appName, result.outcomes);
  })().catch(() => {
    // The arm must never escape the dispatcher: a thrown push must not become an
    // unhandled rejection, and the record keeps whatever it already said.
  });
  return { kind: 'pending' };
}

/**
 * Record a run whose report never arrived, as a TYPED failure at RUN level.
 *
 * The token is the run's subject (one report, not one step), so it lands on
 * `OrderRunRecord.detail` — the field ST-2b added for exactly this. Every
 * attempted step still gets an entry (`failed`, no per-entry code): the steps were
 * dispatched across the boundary and none of them resolved, and omitting them
 * would be the silent hole the per-attempt record exists to prevent.
 *
 * **The sentence is the UNANSWERED one, never the halt sentence** (Spec #3433
 * ST-3d): a report that never arrived cannot support "Nothing after it ran.", so a
 * lost report says the app did not answer and that the outcome is unknown
 * (`orderRunUnansweredReply`). The halt sentence stays for a REPORTED failure —
 * a step the host answered `refused`/`failed` — which is `haltOrderRun`'s arm.
 */
function failInstalledRun(
  run: OrderRun,
  appName: string,
  token: string,
): OrderDispatchOutcome {
  for (const step of run.steps) {
    recordOrderRunEntry(entryFor(step, 'granted', 'failed', ''));
  }
  settleOrderRunRecord('settled', token);
  // The carrier emits exactly the three no-report tokens; a token outside that
  // closed set can only mean the report answered unreadably, which is the same
  // fact to the user — so it speaks the unanswered sentence under that name.
  const detail: OrderRunUnansweredDetail = isOrderRunUnansweredDetail(token)
    ? token
    : 'report-unavailable';
  const text = orderRunUnansweredReply(appName, detail);
  settleOrderFlight({ state: 'failed', text });
  settleReply(text);
  return { kind: 'failed', text };
}

/**
 * Map the carrier's per-step report onto the record, in the run's AUTHORED order.
 *
 * `index` is the host's own position token; a step it did not report is a PARTIAL
 * report, which halts the run with the `report-unavailable` record token rather
 * than being silently skipped (a skipped step would read as "nothing to say").
 */
function applyInstalledOutcomes(
  run: OrderRun,
  appName: string,
  outcomes: readonly InstalledOrderStepOutcome[],
): OrderDispatchOutcome {
  const reported = new Map<number, InstalledOrderStepOutcome>();
  for (const outcome of outcomes) {
    if (outcome === null || typeof outcome !== 'object') continue;
    if (typeof outcome.index === 'number') reported.set(outcome.index, outcome);
  }

  const progress: RunProgress = { completed: 0, carriedText: '' };
  for (const step of run.steps) {
    const outcome = reported.get(step.index);
    if (outcome === undefined) {
      // A partial report: this step was attempted and nothing came back for it.
      return haltOrderRun(
        run,
        entryFor(step, 'granted', 'failed', INSTALLED_ORDER_RUN_REPORT_UNAVAILABLE),
      );
    }
    const detail = typeof outcome.detail === 'string' ? outcome.detail : '';
    if (outcome.status === 'refused') {
      // The tier's own shipped code (e.g. `consent_required`) is the entry's
      // detail — the SAME subject the terminal path's refusals use.
      return haltOrderRun(run, entryFor(step, 'granted', 'refused', detail));
    }
    if (outcome.status === 'failed') {
      return haltOrderRun(run, attemptedEntry(step, 'granted', 'failed', detail));
    }
    recordOrderRunEntry(attemptedEntry(step, 'granted', outcome.status, ''));
    progress.completed += 1;
  }
  return finishOrderRun(run, progress, appName);
}

/**
 * Drive the run from `index`. Synchronous except for the ONE async arm the
 * shipped executors already have (`pending`): the terminal's PTY write is IPC, so
 * its settle owns the rest of the run and the flight stays `running` until it
 * answers. Every other step resolves in this turn.
 */
function advanceRun(
  run: OrderRun,
  progress: RunProgress,
  index: number,
  appName: string,
): OrderDispatchOutcome {
  for (let cursor = index; cursor < run.steps.length; cursor += 1) {
    const step = run.steps[cursor];
    if (step === undefined) continue;

    const executor = EXECUTORS[run.appId];
    if (executor === undefined) {
      // The app declares actions but ships no executor — a typed failure, never a
      // silent no-op and never a claim that something ran.
      return haltOrderRun(run, entryFor(step, 'granted', 'refused', ''));
    }

    let outcome: OrderExecutorOutcome;
    try {
      outcome = executor(step.actionId, step.args);
    } catch {
      // An executor fault is a typed failure, never a thrown turn.
      return haltOrderRun(run, entryFor(step, 'granted', 'failed', ''));
    }

    if (outcome.status === 'pending') {
      // The step STARTED and has not resolved. The flight stays `running`; the
      // async arm records THIS step and then resumes at the next one.
      settlePendingRunStep(run, progress, cursor, outcome, step, appName);
      return { kind: 'pending' };
    }

    if (outcome.status === 'failed') {
      return haltOrderRun(run, attemptedEntry(step, 'granted', 'failed', outcome.detail ?? ''));
    }

    // Performed or unchanged — the app's own inverse is registered for an
    // undoable change, exactly as the single-action path registered it.
    if (outcome.status === 'performed' && step.undoable && typeof outcome.undo === 'function') {
      registerOrderUndo({
        fingerprint: run.fingerprint,
        label: step.label,
        undo: outcome.undo,
      });
    }
    recordOrderRunEntry(attemptedEntry(step, 'granted', outcome.status, ''));
    progress.completed += 1;
  }
  return finishOrderRun(run, progress, appName);
}

/**
 * **Halt the run on `halting`.** Records the halting entry, every LATER step as
 * `not-run` (per-attempt completeness — a step the halt prevented is written,
 * never omitted), settles the record, and pushes the ONE settle sentence.
 *
 * The sentence is the shipped vocabulary's when the step's `detail` is a token
 * the terminal path already words (`refusalForToken`), so a terminal refusal
 * keeps its `Nothing was typed - …` sentence byte-for-byte; otherwise it is the
 * run's own halt sentence naming the code.
 */
export function haltOrderRun(run: OrderRun, halting: OrderRunEntry): OrderDispatchOutcome {
  // A halt is reachable as its OWN step of the run's lifecycle, so it must not
  // depend on a caller having begun the record: without one every entry below
  // would be dropped silently, which is the "empty success" the record exists to
  // prevent. Begun here with the halting entry's own verdict.
  const live = readOrderFlight();
  if (live === null || live.run === null) beginOrderRunRecord(run, halting.gateDecision);
  recordOrderRunEntry(halting);
  for (const step of run.steps) {
    if (step.index <= halting.index) continue;
    recordOrderRunEntry(entryFor(step, halting.gateDecision, 'not-run', ''));
  }
  settleOrderRunRecord('settled');
  const shipped = refusalForToken(halting.detail === '' ? undefined : halting.detail);
  const text =
    shipped !== null
      ? shipped.text
      : orderRunHaltedReply(run.appName, halting.label, halting.detail);
  const state = halting.outcome === 'refused' ? 'refused' : 'failed';
  settleOrderFlight({ state, text });
  settleReply(text);
  return { kind: state, text };
}

/** The run finished with every step performed or unchanged — ONE performed sentence. */
function finishOrderRun(
  run: OrderRun,
  progress: RunProgress,
  appName: string,
): OrderDispatchOutcome {
  settleOrderRunRecord('settled');
  const text =
    run.steps.length === 1 && progress.carriedText !== ''
      ? progress.carriedText
      : orderRunPerformedReply(appName, run.steps.length, run.steps[0]?.label);
  settleOrderFlight({ state: 'done', text });
  settleReply(text);
  return { kind: 'performed', text, undoable: run.gateInvocation.undoable };
}

/**
 * The ONE async continuation on the dispatch path (Spec #3295's arm, kept): a
 * `pending` step's settle decides its entry and then resumes the run.
 *
 * A faulted settle is a `failed` step whose detail is absent — `haltOrderRun`
 * then renders the settle-lost sentence the terminal path ships, never a claim
 * that the step performed.
 */
function settlePendingRunStep(
  run: OrderRun,
  progress: RunProgress,
  index: number,
  outcome: Extract<OrderExecutorOutcome, { status: 'pending' }>,
  step: OrderRunStep,
  appName: string,
): void {
  void (async (): Promise<void> => {
    let settled: SettledOrderOutcome | null = null;
    try {
      settled = await outcome.settle();
    } catch {
      settled = null;
    }

    if (settled === null) {
      haltOrderRun(run, entryFor(step, 'granted', 'failed', ''));
      return;
    }
    if (settled.status === 'performed') {
      recordOrderRunEntry(attemptedEntry(step, 'granted', 'performed', ''));
      progress.completed += 1;
      // The read's bounded tail (Spec #3421) is a ONE-step run's sentence.
      if (typeof settled.text === 'string' && settled.text !== '') {
        progress.carriedText = settled.text;
      }
      advanceRun(run, progress, index + 1, appName);
      return;
    }
    // A typed refusal token decides the OUTCOME STATE: `refused` for a refusal
    // the tier made, `failed` for a write that was attempted and rejected.
    const refusal = refusalConditionForToken(settled.detail);
    haltOrderRun(
      run,
      entryFor(step, 'granted', refusal === null ? 'failed' : refusal.state, settled.detail ?? ''),
    );
  })().catch(() => {
    // The arm must never escape the dispatcher: the reply channel is best-effort
    // and a thrown push must not become an unhandled rejection.
  });
}

/* ------------------------------------------------------------------------- */
/* Spec #3295 ST-6 — the bound-target step and the pre-invocation recorder     */
/* ------------------------------------------------------------------------- */

/** `crypto.randomUUID()`, with the shipped app's fallback for a runtime without it. */
function mintOrderRunId(): string {
  const webCrypto = typeof crypto === 'undefined' ? undefined : crypto;
  if (webCrypto !== undefined && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Record a PRE-INVOCATION refusal (REQ-W17, protocol A).
 *
 * The three absence arms (`unestablished` / `absent` / webview `unreachable`)
 * happen BEFORE an invocation exists, so nothing is bracketed here: the row is
 * written directly with `outcome: 'refused'` and the resolver's own token as its
 * `reason`.
 *
 * `commandText` is the text as it WOULD have been handed to the PTY (payload +
 * the submit sequence), so the row answers "what was going to be typed" on the
 * same terms the executor's accepted row does; a missing/non-string payload
 * (nothing existed to send) is `''`. `sessionId` is `''` on every non-present
 * state by the resolver's own invariant.
 *
 * The call is not awaited (the dispatch itself is synchronous and the refusal
 * has ALREADY been pushed); a failed insert is reported as the record's ABSENCE
 * — never as `audit-unavailable`, because the run was already refused for a
 * different reason.
 */
function recordTerminalRefusal(
  target: BoundTerminalTarget,
  modelArgs: Readonly<Record<string, string>>,
): void {
  const rawText: unknown = modelArgs.text;
  const record: TerminalOrderRecord = {
    id: mintOrderRunId(),
    sessionId: target.sessionId,
    commandText: typeof rawText === 'string' ? `${rawText}${TERMINAL_SUBMIT_SEQUENCE}` : '',
    actionId: TERMINAL_RUN_COMMAND_ACTION.id,
    outcome: 'refused',
    reason: target.state,
    hostingId: target.hostingId,
    recordedAt: Date.now(),
  };

  void (async (): Promise<void> => {
    try {
      const begun = await beginTerminalOrderRun(record);
      // EXEMPT BY NAME (the adapter's rule): the row that would carry this
      // refusal is the row that failed, so no row can exist for it.
      if (!begun.ok) return;
      await settleTerminalOrderRun(record.id, 'refused', target.state);
    } catch {
      // A settle that cannot find its row leaves the truthful `pending` residue —
      // never a fabricated `refused`. The refusal itself already reached the user.
    }
  })();
}

/**
 * Refuse a run that cannot be AIMED (AC4 / REQ-W12–W14): no whole binding, a
 * binding to another application, another webview, or no live session.
 *
 * Zero bytes are written, the flight settles `refused` with the ONE sentence for
 * the resolved state, and the durable row records the same reason. The WHOLE RUN
 * is refused: every step of a run addresses the same bound target, so a run whose
 * target cannot be addressed cannot be aimed at all.
 *
 * **The record carries the resolver's STATE** (Spec #3433 ST-3b / F-RUN-13): the
 * run-level `detail` is the matching `target-*` token, so the three absence facts
 * stay distinguishable in the record — and the record is `not-started` with ZERO
 * entries, because no step was attempted. `present` never reaches here, which is
 * why a present target stamps nothing rather than an empty token.
 */
function refuseUnboundTerminal(
  target: BoundTerminalTarget,
  modelArgs: Readonly<Record<string, string>>,
  run: OrderRun,
  appName: string,
  verdict: OrderGateVerdict,
): OrderDispatchOutcome {
  const condition: TerminalRefusalCondition =
    target.state === 'unreachable'
      ? 'webview-unreachable'
      : target.state === 'absent'
        ? 'absent'
        : 'unestablished';
  const text = terminalOrderRefusalReply(condition);
  const outcome = refuseRunWithRecord(
    run,
    appName,
    verdict,
    text,
    'not-started',
    boundTargetDetailToken(target.state),
  );
  recordTerminalRefusal(target, modelArgs);
  return outcome;
}

/**
 * Spec #3421 ST-3 — refuse a terminal READ that cannot be AIMED, in the READ's
 * own vocabulary, and record NOTHING.
 *
 * The read shares the write's three absence conditions but not its sentences
 * (`TERMINAL_NOTHING_READ_PREFIX`), so the condition is mapped here and rendered
 * by `terminalReadRefusalReply`. It shares the write's ADDRESSABILITY exactly: no
 * whole binding, another application, another webview, or no live session — the
 * read never guesses a session, never reads revealing bytes, and never reads a
 * dead session's retained buffer.
 *
 * Two deliberate differences from `refuseUnboundTerminal`, both AC-2's:
 *
 *   - **zero invocations.** Nothing downstream of this return can reach
 *     `get_pty_buffer`; the refusal precedes `buildOrderInvocation`, the gate and
 *     the executor. The count is the row.
 *   - **no durable row.** `recordTerminalRefusal` stamps
 *     `TERMINAL_RUN_COMMAND_ACTION.id`, so routing a READ refusal through it would
 *     put a `terminal.read_output` dispatch into `feature_terminal_order_runs` and
 *     falsify the table's documented meaning ("runs of `terminal.run_command`").
 *     The read's trace is the flight state plus the ONE reply sentence.
 *
 * The WHOLE RUN is refused, exactly as the write's refusal: every step of a run
 * addresses the same bound target, so a chain whose target cannot be addressed
 * cannot be aimed at all — and the record carries the resolver's `target-*` token
 * as its run-level `detail`, with zero entries (nothing was attempted).
 */
function refuseUnboundTerminalRead(
  target: BoundTerminalTarget,
  run: OrderRun,
  appName: string,
  verdict: OrderGateVerdict,
): OrderDispatchOutcome {
  const condition: TerminalReadRefusalCondition =
    target.state === 'unreachable'
      ? 'webview-unreachable'
      : target.state === 'absent'
        ? 'absent'
        : 'unestablished';
  const text = terminalReadRefusalReply(condition);
  return refuseRunWithRecord(
    run,
    appName,
    verdict,
    text,
    'not-started',
    boundTargetDetailToken(target.state),
  );
}

/**
 * Dispatch one `order` selection WITHOUT a model or a pointer — the in-repo
 * induction lever's landing point, and the seam every row drives.
 *
 * **This is the single-selection WRAPPER** (a binding name, not a retired one):
 * a call with no turn open is its own ONE-step run, which IS the shipped single
 * order — the same sentence, the same label, the same gate, the same executor.
 * A call while a turn is accumulating JOINS that turn and is executed as part of
 * its ordered run when the turn closes: nothing is gated, decided or executed
 * mid-turn, because a per-selection gate would be the second authority the run
 * exists to remove.
 *
 * Returns the outcome so a test/lever can assert what happened, and pushes the
 * user-visible reply as a side effect (the same one reply per order).
 */
export function dispatchOrderSelection(
  selection: { readonly action?: unknown; readonly arguments?: unknown } | null | undefined,
): OrderDispatchOutcome {
  if (selection === null || selection === undefined) return { kind: 'ignored' };
  if (turnSelections !== null) {
    turnSelections.push({ action: selection.action, arguments: selection.arguments });
    return { kind: 'buffered' };
  }
  return dispatchOrderSelections([selection]);
}

/**
 * **THE USER EVENT BOUNDARY. `OrderConfirmation`'s `onConfirm`.**
 *
 * The ONE line in the product that reaches `confirmOrder`, kept as a named
 * `onConfirm` so the boundary is visible in the code rather than implied by a
 * call graph: this arrow IS the click handler, and it exists nowhere else.
 *
 * AC-7's source sweep (`confirmGate.test.ts`) asserts that every `confirmOrder`
 * entry names a user event, so keeping the name here is the pin's own evidence —
 * a wiring that reached the mint from an effect, a timer or an `llm-skill-call`
 * payload would have no `onConfirm` to name and would redden.
 */
const onConfirm = (invocation: OrderInvocation): boolean => confirmOrder(invocation);

/**
 * The user CONFIRMED an order. **The only event that can authorise a change.**
 *
 * Entered only from `OrderConfirmation`'s `onConfirm` — through the named
 * boundary above. A refused confirm (no matching invocation, a consumed grant, an
 * unknown classification) lands in `refused` — NEVER `running`, because a ticker
 * that says "Working…" after a refused grant is the UI lying.
 *
 * **The RUN is resolved from the pending confirmation itself** (spec #3433 ST-3):
 * the dialog the user clicked was showing a run, so the datum they approved is
 * the one read here — never a second store that could describe a different list.
 * The single-action path is gone with the funnel: an order IS a run, and a run of
 * one step is the shipped single order.
 */
export function confirmOrderExecution(
  invocation: OrderInvocation,
  appName: string,
): OrderDispatchOutcome {
  // Read the decision BEFORE the request is dropped: the run the user approved
  // travels with it, and it is the only place that run was published.
  const pending = readOrderConfirmationRequest();
  // The user's decision is spent — the dialog must never re-open for it.
  clearOrderConfirmationRequest();
  const pendingRun =
    pending !== null && pending.run !== null && pending.run.fingerprint === invocation.fingerprint
      ? pending.run
      : null;

  // ── The run is checked BEFORE the mint ─────────────────────────────────────
  // A confirm with no run behind it can authorise nothing (the run IS the approval
  // record), so it must not mint: an unspent grant would be a standing
  // authorisation for an identity nothing is waiting on — the facility the
  // authority design refuses. Typed failure, never a silent no-op.
  if (pendingRun === null) {
    const text = orderRefusedUnknownReply(appName);
    settleOrderFlight({ state: 'failed', text });
    settleReply(text);
    return { kind: 'failed', text };
  }

  const granted = onConfirm(invocation);
  if (!granted) {
    // A refused confirm executed nothing. The record keeps the REFUSED-ATTEMPT
    // shape (one `refused` entry per step, the gate's own verdict) — never the
    // cancel's zero-entry shape, which belongs to the user's own decision only.
    beginOrderRunRecord(pendingRun, 'needs-confirmation');
    for (const step of pendingRun.steps) {
      recordOrderRunEntry(entryFor(step, 'needs-confirmation', 'refused', ''));
    }
    settleOrderRunRecord('settled');
    const text = orderRefusedUnknownReply(appName);
    settleOrderFlight({ state: 'refused', text });
    settleReply(text);
    return { kind: 'refused', text };
  }

  // The grant is live; the ONE gate read CONSUMES it (single use), and only a
  // `granted` verdict reaches the executor — the same authority order the single
  // action had, on the run's own identity.
  const verdict = resolveOrderConfirmation(pendingRun.gateInvocation);
  if (verdict !== 'granted') {
    // The mint did not authorise THIS run's identity (a stale run, a replaced
    // confirmation). Nothing runs; the record keeps the refused-attempt shape.
    beginOrderRunRecord(pendingRun, verdict);
    for (const step of pendingRun.steps) {
      recordOrderRunEntry(entryFor(step, verdict, 'refused', ''));
    }
    settleOrderRunRecord('settled');
    const text = orderRefusedUnknownReply(appName);
    settleOrderFlight({ state: 'refused', text });
    settleReply(text);
    return { kind: 'refused', text };
  }
  return executeOrderRun(pendingRun, appName);
}

/**
 * The user CANCELLED. Executes nothing, consumes no grant, and SAYS SO.
 *
 * **Cancelled means NOT STARTED** (R-3b): the run's record settles `not-started`
 * with ZERO entries — a cancellation is not an attempt — and the sentence
 * carries the run's label, reusing the shipped cancellation formatter so no new
 * cancellation vocabulary exists.
 */
export function cancelOrderExecution(appName: string, label: string): OrderDispatchOutcome {
  const pending = readOrderConfirmationRequest();
  clearOrderConfirmationRequest();
  if (pending !== null && pending.run !== null) {
    // `not-started` EMPTIES the record: the refused-attempt entries the gate
    // stamped when the run became pending are dropped, so the cancel's shape (no
    // entries) can never be confused with a refusal's (one per step).
    settleOrderRunRecord('not-started');
  }
  const text = orderCancelledReply(appName, label);
  settleOrderFlight({ state: 'refused', text });
  settleReply(text);
  return { kind: 'refused', text };
}

/** Undo the newest registered order through the APP's own inverse (AC-8). */
export function undoOrderExecution(appName: string): OrderDispatchOutcome {
  const outcome = undoLastOrder();
  if (outcome.status === 'nothing') {
    const text = orderNothingToUndoReply(appName);
    settleOrderFlight({ state: 'refused', text });
    settleReply(text);
    return { kind: 'refused', text };
  }
  if (outcome.status === 'failed') {
    // The stale case: the app's history moved, so the order's change can no
    // longer be reverted safely. Reported, never a silent revert.
    const text = orderNothingToUndoReply(appName, outcome.label);
    settleOrderFlight({ state: 'failed', text });
    settleReply(text);
    return { kind: 'failed', text };
  }
  const text = orderUndoReply(appName, outcome.label);
  settleOrderFlight({ state: 'done', text });
  settleReply(text);
  return { kind: 'performed', text, undoable: false };
}

/** True iff an undo affordance should be rendered. */
export function canUndoOrder(): boolean {
  return hasOrderUndo();
}

/** The in-flight record a surface renders from (see `orderFlight.ts`). */
export function readOrderFlightState() {
  return readOrderFlight();
}

/** Discard the flight — the placement's leave path. */
export function clearOrderFlightState(): void {
  clearOrderFlight();
}

/**
 * The hook. Mounted ONCE beside `useAppOpenRequests` / `useDoomModeSkill` in the
 * Home tree — the fourth filter on the ONE channel.
 *
 * **The turn's open/close is the SHIPPED generation boundary, not a new timer.**
 * The first `order` selection of a turn opens the accumulation; `llm-done` and
 * `llm-error` close it — the same two terminal events `TauriAdapter.
 * llmChatWithSkills` already uses to finish a generation (`finish()` on either).
 * A turn that emits several selections therefore accumulates them into ONE
 * ordered RUN, which is gated ONCE when the turn closes: the confirmation
 * appears at TURN END, never mid-turn, so a second selection can never be
 * arbitrated (or gated) before the run it belongs to exists.
 */
export function useOrderSkillDispatch(): void {
  const handleSkillCall = useCallback((payload: LlmSkillCall | null | undefined) => {
    if (!payload || payload.skill !== ORDER_SKILL_NAME) return;
    const args = payload.arguments as
      | { readonly [ORDER_ACTION_ARG]?: unknown; readonly [ORDER_ARGUMENTS_ARG]?: unknown }
      | undefined;
    // Open the turn's accumulation on its first selection; later selections of
    // the SAME turn join it and become that run's ordered steps.
    if (turnSelections === null) turnSelections = [];
    dispatchOrderSelection({
      action: args?.[ORDER_ACTION_ARG],
      arguments: args?.[ORDER_ARGUMENTS_ARG],
    });
  }, []);

  // A stable ref so the listener never re-subscribes on a re-render, and so a
  // late selection still reaches the CURRENT handler.
  const handlerRef = useRef(handleSkillCall);
  handlerRef.current = handleSkillCall;

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    let unlistenDone: (() => void) | null = null;
    let unlistenError: (() => void) | null = null;

    void adapterBridge
      .listen<LlmSkillCall>('llm-skill-call', (payload) => {
        handlerRef.current(payload);
      })
      .then((off) => {
        if (disposed) {
          off();
          return;
        }
        unlisten = off;
      })
      .catch(() => {
        // A registration failure must never escape the hook (dev/no-Tauri).
      });

    // The turn boundary: the generation's own terminal events. Registered
    // alongside the selection channel so a turn that emits its selections and
    // then completes is MATERIALISED exactly once — and so the NEXT turn starts
    // from an empty accumulation (a second user order is a second run).
    void adapterBridge
      .listen<void>('llm-done', () => {
        closeRunTurn();
      })
      .then((off) => {
        if (disposed) {
          off();
          return;
        }
        unlistenDone = off;
      })
      .catch(() => {
        // Same contract as the selection channel: never escape the hook.
      });

    void adapterBridge
      .listen<string>('llm-error', () => {
        // A failed generation ends its turn too: its selections are already
        // accumulated, and nothing more arrives for it.
        closeRunTurn();
      })
      .then((off) => {
        if (disposed) {
          off();
          return;
        }
        unlistenError = off;
      })
      .catch(() => {
        // Same contract as the selection channel: never escape the hook.
      });

    return () => {
      disposed = true;
      unlisten?.();
      unlistenDone?.();
      unlistenError?.();
    };
  }, []);
}

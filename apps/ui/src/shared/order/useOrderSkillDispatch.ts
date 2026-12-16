/**
 * Spec #3243 ST-8 — the ONE order dispatcher's listener and user-event boundary.
 *
 * Spec #3466 ST-2 moved the DISPATCH half (the run builder, the ONE gate read,
 * the step loop and the executors) into `./orderDispatch.ts` so the agent-bridge
 * facade (`shared/app-agent/agentBridge.ts`) can reach the SAME dispatcher
 * without a module cycle. This module keeps:
 *
 *   - the FOURTH FILTER on the shared `llm-skill-call` channel and the turn
 *     boundary (`llm-done` / `llm-error`), routing the turn's buffered model
 *     selections to `agentBridgeFor(placementAppId).act(steps)`;
 *   - the confirmation/cancel/undo entry points and the single-selection lever
 *     (`dispatchOrderSelection`, whose default `source` stays `'user'`);
 *   - the re-exports of the moved public dispatcher names the shipped tests and
 *     consumers import from this module.
 *
 * The moved dispatcher's doc header (the one-gate rule, the run, the observe-only
 * boundary and the `source:'agent'` change delivery) lives in `orderDispatch.ts`.
 */

import { useCallback, useEffect, useRef } from 'react';

import { adapterBridge } from '../utils/adapterBridge';
import type { LlmSkillCall } from '../../app/adapters/HostAdapter';
import type { OrderInvocation } from './orderActions';
import { confirmOrder, resolveOrderConfirmation } from './confirmGate';
import {
  orderCancelledReply,
  orderNothingToUndoReply,
  orderRefusedUnknownReply,
  orderUndoReply,
} from './orderReply';
import { hasOrderUndo, undoLastOrder } from './orderUndo';
import {
  dispatchOrderSelections,
  entryFor,
  executeOrderRun,
  readOrderArgBag,
  settleReply,
  type OrderDispatchOutcome,
  type OrderSkillSelection,
} from './orderDispatch';
import {
  beginOrderRunRecord,
  clearOrderConfirmationRequest,
  clearOrderFlight,
  readOrderConfirmationRequest,
  readOrderFlight,
  recordOrderRunEntry,
  settleOrderFlight,
  settleOrderRunRecord,
} from './orderFlight';
import { readPlacement } from '../placement/placementStore';
import { agentBridgeFor, type AgentBridgeStep } from '../app-agent/agentBridge';

/**
 * The moved dispatcher's public names — re-exported unchanged so every shipped
 * import (`orderDispatchPaths`, `orderRunDetail`, `orderInstalledCrossing`,
 * `useOrderSkillDispatch.test.tsx`) still resolves from THIS module.
 */
export {
  dispatchOrderSelections,
  executeOrderRun,
  haltOrderRun,
} from './orderDispatch';
export type {
  BoundTargetDetailToken,
  OrderDispatchOptions,
  OrderDispatchOutcome,
  OrderExecutor,
  OrderExecutorOutcome,
  OrderSkillSelection,
  SettledOrderOutcome,
} from './orderDispatch';

/** The skill name this filter owns. Every other selection is ignored here. */
export const ORDER_SKILL_NAME = 'order';

/** The `arguments.action` / `arguments.arguments` keys of the offered schema. */
export const ORDER_ACTION_ARG = 'action';
export const ORDER_ARGUMENTS_ARG = 'arguments';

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

/**
 * Close the turn's accumulation and materialise its ONE run.
 *
 * Spec #3466 ST-2 — the model-turn path enters the ONE agent-bridge facade:
 * the buffered selections become `AgentBridgeStep`s and `act(steps)` delegates to
 * the ONE dispatcher (`dispatchOrderSelections`, `source: 'agent'`). Observe-only
 * is the bridge's own lever, read at call time.
 */
function closeRunTurn(): void {
  if (turnSelections === null) return;
  const selections = turnSelections;
  turnSelections = null;
  // An ordinary companion turn selects no order at all: it must produce NO
  // reply (a "nothing to carry out" sentence on every generation would be the
  // surface narrating its own silence).
  if (selections.length === 0) return;
  const placement = readPlacement();
  const appId = placement?.appId ?? '';
  const steps: AgentBridgeStep[] = selections.map((selection) => ({
    actionId: typeof selection.action === 'string' ? selection.action.trim() : '',
    args: readOrderArgBag(selection.arguments),
  }));
  agentBridgeFor(appId).act(steps);
}

/**
 * Drop the open turn's accumulation. TEST ONLY — `llm-done` closes it in
 * product, and a suite that drives selections directly must start from an empty
 * buffer so one case cannot leak into the next.
 */
export function resetOrderRunSelectionsForTests(): void {
  turnSelections = null;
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
 * user-visible reply as a side effect (the same one reply per order). This is the
 * NON-bridge default path: `source` is absent, so the run is `'user'` and emits
 * no `AgentChangeEvent` (R-4c).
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
 * The hook. Spec #3465 ST-4 — mounted ONCE per webview from `FredoCompanion`,
 * behind its single active-host gate (`isActiveCompanionHost`): `main` while
 * Fredo is home, the hosting application window while he is away (the window
 * that owns the placement, the app's order surface and the `orderFlight` store
 * its away composer reads). It is no longer mounted in the Home tree — so
 * exactly one webview holds the fourth filter on the ONE channel at a time.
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

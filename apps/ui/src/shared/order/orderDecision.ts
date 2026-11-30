/**
 * Spec #3245 ST-2 — the UNSURE path as a typed, pure decision (AC2 / R-2a…R-2d).
 *
 * # Why this is a separate module and not an `if` inside the dispatcher
 *
 * "What do I do when I could not classify this order?" is a QUESTION WITH TWO
 * LAWFUL ANSWERS, and the dispatcher is the wrong place to decide which: the
 * dispatcher's job is to settle a flight, push a reply and arbitrate a turn, all
 * of which are effects. The decision itself is a pure function over the registry
 * that was already read for the turn, so it can be asserted as DATA — every
 * reason to its one lawful disposition — without a React tree, a document, a
 * clock or an IPC stub standing in for the answer.
 *
 * # The four reasons, and why exactly one of them may ASK
 *
 *   - `unknown-action`  — the app is placed, it declares at least one action,
 *                          and the selected id resolves to NOTHING. The user's
 *                          order is answerable by naming one of the declared
 *                          actions, so Fredo ASKS (and the question names them).
 *   - `no-actions`      — the app declares nothing. There is no option to name,
 *                          so a question would have no answers; REFUSE.
 *   - `unclassifiable`  — the id DOES resolve, but its declaration cannot be
 *                          classified (a bypassed registration: a missing/unknown
 *                          `risk`, or an irreversible action with no declared
 *                          consequence — the classifier's frozen `unknown`).
 *                          There is nothing to offer and Fredo must not guess at
 *                          a dangerous action; REFUSE.
 *   - `not-an-order`    — no app or no action id at all (the ungrounded
 *                          composer), or no app NAME to name in a question.
 *                          REFUSE.
 *
 * Asking where the question has no answerable options would be worse than the
 * blanket refusal this slice replaces: it would hand the user a menu of nothing
 * (R-2a's precondition, F-C11's defect world).
 *
 * # Purity
 *
 * No React, no DOM, no IPC, no clock, no module-scope mutation. The only reads
 * are the registry (`readOrderSurface` / `readOrderAction` / `classifyOrderAction`)
 * and the ONE copy source (`orderAskWhichActionReply`) — the same reads the
 * dispatcher performs anyway, on the same synchronous turn, so the decision can
 * never disagree with the gate about what the app declares.
 *
 * # Nothing is retained
 *
 * The ask is STATELESS (the plan's explicit non-goal): this function returns a
 * value and remembers nothing. There is no pending order, no slot to fill, no
 * clarification state machine — the user's answer is the next turn and is
 * classified from scratch.
 */

import { classifyOrderAction, readOrderAction, readOrderSurface } from './actionRisk';
import type { OrderInvocation } from './orderActions';
import { orderAskWhichActionReply } from './orderReply';

/**
 * WHY an order could not be classified. Each reason has exactly ONE lawful
 * disposition — `unknown-action` asks, every other reason refuses.
 */
export type OrderUncertaintyReason =
  /** App resolved, declares actions, the id does not resolve → ASK. */
  | 'unknown-action'
  /** App resolved, declares no actions → REFUSE. */
  | 'no-actions'
  /** The id resolved, but its declaration is unreadable → REFUSE. */
  | 'unclassifiable'
  /** No app / no action id at all (ungrounded or blank) → REFUSE. */
  | 'not-an-order';

/**
 * The disposition of one order. `classified` is the sure path (the gate's own
 * verdict stands, untouched by this module); `ask` carries the ONE question
 * string that must reach BOTH user surfaces; `refuse` carries the reason the
 * shipped refusal sentence is the honest one.
 */
export type OrderDecision =
  | { readonly kind: 'classified' }
  | {
      readonly kind: 'ask';
      readonly reason: 'unknown-action';
      /** The composed question — the SAME string the reply and the ticker carry. */
      readonly question: string;
      /** The app's DECLARED labels, in declaration order (never ids, never re-sorted). */
      readonly options: readonly string[];
    }
  | {
      readonly kind: 'refuse';
      readonly reason: Exclude<OrderUncertaintyReason, 'unknown-action'>;
    };

/**
 * PURE. Total over its input. Reads the registry, executes nothing, mints
 * nothing, consumes nothing.
 *
 * Precondition (by construction, `buildOrderInvocation`): a non-`unknown`
 * classification is a RESOLVED order and yields `classified` — this function
 * never second-guesses the gate for an order the classifier could classify.
 *
 * `appName` is the placement's own display name. A blank name REFUSES rather
 * than asking, because the question must be able to say WHERE the actions live
 * (R-2a's precondition) — the refusal sentence is already the ungrounded one.
 */
export function resolveOrderDecision(
  invocation: OrderInvocation,
  appName: string,
): OrderDecision {
  if (invocation === null || typeof invocation !== 'object') {
    return { kind: 'refuse', reason: 'not-an-order' };
  }
  // A resolved classification is not uncertain: the gate's verdict is the only
  // run/confirm/refuse authority, and this module does not move it (R-2b).
  if (invocation.risk !== 'unknown') return { kind: 'classified' };

  const appId = typeof invocation.appId === 'string' ? invocation.appId.trim() : '';
  const actionId = typeof invocation.actionId === 'string' ? invocation.actionId.trim() : '';
  const name = typeof appName === 'string' ? appName.trim() : '';
  if (appId === '' || actionId === '' || name === '') {
    return { kind: 'refuse', reason: 'not-an-order' };
  }

  const surface = readOrderSurface(appId);
  if (surface === null || surface.actions.length === 0) {
    // The app is placed and understood, but it offers nothing to choose from:
    // a question here would have zero answerable options (F-C11's defect).
    return { kind: 'refuse', reason: 'no-actions' };
  }

  const declaration = readOrderAction(appId, actionId);
  if (declaration === null) {
    // THE ASKABLE MISS: the app declares actions, this id is not one of them.
    // The labels are the app's OWN, in declaration (offer) order — the join rule
    // and its three-label cap live in `joinCandidateNames` / the copy source.
    const options = surface.actions.map((action) => action.label);
    return {
      kind: 'ask',
      reason: 'unknown-action',
      question: orderAskWhichActionReply(name, options),
      options,
    };
  }

  const classification = classifyOrderAction(declaration);
  if (classification.risk === 'unknown') {
    // The id RESOLVED, but its declaration cannot be classified (a bypassed
    // registration). Nothing safe to offer — refuse, never ask.
    return { kind: 'refuse', reason: 'unclassifiable' };
  }
  return { kind: 'classified' };
}

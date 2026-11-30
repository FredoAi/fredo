/**
 * Spec #3243 ST-4 — THE ONE copy source for every order reply (ADJ-3, ADJ-4).
 *
 * Every sentence a user SEES or HEARS about an order is composed here and
 * nowhere else. The reply surface, the ticker and the speech seam all consume
 * these strings, so the visual and the spoken text cannot drift, and no surface
 * may concatenate its own copy (that would be a second copy source, which is
 * exactly what this module exists to prevent).
 *
 * ## Two binding rules
 *
 * 1. **Every settle sentence names BOTH the action label and the application**
 *    (ADJ-4). The ticker is the DURABLE record of an order: it is read after
 *    the bubble's 5 s hold has expired, and possibly after the user left the
 *    app and returned to a different one. A `Done`-only sentence is unreadable
 *    there. So the formatters take `(appName, label)` — never `label` alone.
 *
 * 2. **No fault borrows another fault's sentence** (G-505). A user who
 *    CANCELLED understood the order perfectly and changed their mind; telling
 *    them Fredo "couldn't carry it out" is a different condition with a
 *    different user next-action (reword vs change your mind). That is why
 *    `orderCancelledReply` exists as its own formatter (ADJ-3) and why its text
 *    deliberately contains NEITHER the `couldn't` NOR the `can't carry`
 *    wording of `orderRefusedUnknownReply`.
 *
 * Copy rules (binding): plain ASCII quotes/apostrophes only (U+0027 / U+0022),
 * no curly variants, no leading/trailing whitespace, one sentence where the
 * shape allows. Pure text — no React, no theme values, no state.
 */

import { joinCandidateNames } from '../components/companion/appOpenReply';

/** `Done - Fill Rectangle in Wireframe` — the settle sentence for a performed action. */
export function orderPerformedReply(appName: string, label: string): string {
  return `Done - ${label} in ${appName}`;
}

/** `Needs your confirmation - Fill Rectangle in Wireframe` — the `needs-confirmation` ticker text. */
export function orderNeedsConfirmationReply(appName: string, label: string): string {
  return `Needs your confirmation - ${label} in ${appName}`;
}

/**
 * The fail-closed refusal (AC-6d). It names the app and states that the order
 * cannot be carried out THERE — the app was found perfectly well, so it
 * deliberately does NOT borrow the app-OPEN `I couldn't find "<name>"` sentence
 * (`appOpenReply.ts`), which would tell the user the app does not exist
 * (G-505 / UIUX-D5).
 *
 * A blank `appName` is the UNGROUNDED composer (UIUX-D7): the same refusal
 * class, naming the missing app instead of naming a wrong one.
 */
export function orderRefusedUnknownReply(appName: string): string {
  const name = typeof appName === 'string' ? appName.trim() : '';
  if (name === '') {
    return "I can't carry out that order - there is no app in front of me yet.";
  }
  return `I can't carry out that order in ${name} yet.`;
}

/**
 * Spec #3245 ST-2 — THE QUESTION for an askable miss (AC2 / R-2a).
 *
 * `I'm not sure which action you mean in Wireframe. Did you mean: A, B, or C
 * (and 1 more)?`
 *
 * ## The join rule is the SHIPPED one, and its cap is load-bearing
 *
 * The candidate list is composed by `joinCandidateNames`
 * (`components/companion/appOpenReply.ts`), the same rule the app-open
 * ambiguous reply uses — never a second join implementation, never a hand-rolled
 * `join(', ')`. That rule names at most THREE labels and summarises the rest as
 * `(and N more)`, so on the shipped four-action Wireframe the rendered sentence
 * names three labels and ends `(and 1 more)`. The plan's illustrative sentence
 * (which lists all four with a comma and `or`) is NOT producible by the rule and
 * must never become the pinned literal — pinning it would fail a correct build.
 *
 * ## Never the refusal wording (G-505)
 *
 * The ask is not a fault: it contains neither `can't carry out` nor `couldn't`,
 * so a user can tell the two apart by words alone. A refusal keeps NO question
 * mark, which is the asymmetry that makes the two states readable without a
 * colour or an icon.
 *
 * ## Degradations (unreachable from `resolveOrderDecision`, kept total)
 *
 * `resolveOrderDecision` never asks with zero options (R-2a: an app declaring no
 * actions refuses), and a blank `appName` refuses rather than asking. Both
 * branches below are kept so the formatter is total for a document/test caller:
 * a blank name drops the app clause (never `in .`), and an empty candidate list
 * drops the `Did you mean:` clause rather than printing a dangling colon.
 */
export function orderAskWhichActionReply(appName: string, labels: readonly string[]): string {
  const name = typeof appName === 'string' ? appName.trim() : '';
  const where = name === '' ? '' : ` in ${name}`;
  const options = Array.isArray(labels)
    ? labels.map((label) => (typeof label === 'string' ? label.trim() : '')).filter((label) => label !== '')
    : [];
  const joined = joinCandidateNames(options);
  if (joined === '') return `I'm not sure which action you mean${where}.`;
  return `I'm not sure which action you mean${where}. Did you mean: ${joined}?`;
}

/**
 * The user CANCELLED the confirmation (R-6c, ADJ-3). The subject is the USER's
 * own decision, never a fault: nothing was carried out because they said so.
 *
 * Contains neither `couldn't` nor `can't carry` — the QA row asserts the
 * ABSENCE of the unknown-refusal wording, so borrowing it here fails on a
 * correct product.
 */
export function orderCancelledReply(appName: string, label: string): string {
  return `Cancelled - ${label} in ${appName}. Nothing was changed.`;
}

/** `Undone - Fill Rectangle in Wireframe` — a successful undo through the app's own inverse. */
export function orderUndoReply(appName: string, label: string): string {
  return `Undone - ${label} in ${appName}`;
}

/**
 * Nothing left to undo (R-8c, and the stale-safe race in F-34). Never claims an
 * undo occurred and never implies one did; `label` is optional because an empty
 * registry has no action to name.
 */
export function orderNothingToUndoReply(appName: string, label?: string): string {
  const named = typeof label === 'string' ? label.trim() : '';
  if (named === '') return `Nothing left to undo in ${appName}.`;
  return `Nothing left to undo for ${named} in ${appName}.`;
}

/**
 * The PRE-RUN warning for an irreversible action (AC-8 / R-8b). Rendered in the
 * confirmation BEFORE anything runs, together with the action's declared
 * `consequence`, so an `undoable: false` action is always warned about before it
 * can change anything.
 *
 * Non-empty for EVERY irreversible classification (the QA pin), including an
 * empty declared consequence — a bare "cannot be undone" still warns.
 */
export function orderIrreversibleWarning(
  appName: string,
  label: string,
  consequence: string,
): string {
  const declared = typeof consequence === 'string' ? consequence.trim() : '';
  const base = `This cannot be undone: ${label} in ${appName}.`;
  return declared === '' ? base : `${base} ${declared}`;
}

/**
 * A DISPLACED selection in a multi-selection turn (R-5a / R-5c, AC-5).
 *
 * One user order executes at most one step (plus at most one lawful lookup ahead
 * of it, R-5b). Anything beyond that is REFUSED — and it must be *said*, not
 * silently dropped: the shipped single-slot hand-off overwrote a displaced
 * confirmation, so the user was never told their second order was ignored. This
 * formatter is that sentence.
 *
 * It names BOTH the app and the displaced action (rule 1 above: the ticker is
 * read later, and a bare "not carried out" is unreadable there) and it
 * deliberately contains NEITHER `can't carry out` NOR `couldn't` (rule 2 /
 * G-505): the order was understood perfectly well — it simply arrived alongside
 * another one, and the user's next action is to ask for it on its own, not to
 * reword a sentence Fredo failed to classify.
 *
 * A blank `appName` is the ungrounded composer (UIUX-D7): the sentence drops the
 * app clause rather than naming a wrong app — it still names the action.
 */
export function orderSupersededReply(appName: string, label: string): string {
  const name = typeof appName === 'string' ? appName.trim() : '';
  const action = typeof label === 'string' ? label.trim() : '';
  const what = action === '' ? 'the second thing' : action;
  const where = name === '' ? '' : ` in ${name}`;
  return `One thing at a time - ${what}${where} was not carried out. Ask me for it on its own.`;
}

/**
 * The confirmation's statement for an UNDOABLE change. It is bound to the
 * declared `undoable` datum (not a promise about what will be registered), and
 * it lives here so the dialog does not become a second copy source.
 */
export const ORDER_UNDOABLE_NOTICE = 'You can undo this afterwards.';

/** The irreversible variant's explanation of WHY it is dangerous (before the consequence). */
export const ORDER_IRREVERSIBLE_NOTICE = 'This cannot be undone.';

/** The a11y/verbatim identity of the order notice strings, for documents/tests. */
export const ORDER_REPLY_SOURCE_FILE = 'apps/ui/src/shared/order/orderReply.ts';

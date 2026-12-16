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

/* ------------------------------------------------------------------------- */
/* Spec #3295 ST-6 — the terminal write path's refusal / outcome family        */
/* ------------------------------------------------------------------------- */

/**
 * Every ZERO-BYTE outcome of the terminal write path begins with these three
 * words, so a user reads the first phrase and knows whether anything reached
 * their shell without parsing the rest (Spec #3295, `Byte-Faithful Disclosure`
 * §7). Exported as a CONSTANT so a row asserts it by `startsWith` rather than by
 * eyeballing six sentences.
 *
 * The one sentence that must NOT carry it is [`terminalOrderSettleLostReply`]:
 * a faulted settle genuinely does not know whether bytes were written, and
 * claiming nothing ran would be a lie.
 */
export const TERMINAL_NOTHING_TYPED_PREFIX = 'Nothing was typed - ';

/**
 * The CLOSED condition set the terminal write path can refuse in (Spec #3295
 * binding names §10). Keyed to the published TOKENS, with `unreachable` split
 * into TWO conditions on purpose: a webview boundary and a dead PTY are one
 * token with two different facts and two different user next-actions, so they
 * must never share a sentence.
 */
export type TerminalRefusalCondition =
  | 'unestablished' // no whole binding / partial / another app / no terminal mounted here
  | 'absent' // bound here, no live or selected session
  | 'webview-unreachable' // bound, but the terminal renders in another window
  | 'target-changed' // the session moved between the display and the run
  | 'payload-rejected' // no string payload arrived
  | 'audit-unavailable' // the record did not report exactly one row
  | 'pty-unreachable'; // the PTY rejected the write (unknown session / no active writer)

/**
 * The sentence per condition, WITHOUT the shared prefix.
 *
 * A `Record` over the closed union, so a new condition is a COMPILE error until
 * it is worded — there is no silent fallback sentence. No member reuses
 * `orderRefusedUnknownReply`'s "can't carry out" wording (rule 2 / G-505): that
 * is a different fault with a different next action.
 */
const TERMINAL_REFUSAL_SENTENCES: Readonly<Record<TerminalRefusalCondition, string>> = Object.freeze({
  unestablished: 'Fredo has no terminal to type into.',
  absent: 'that terminal has no session open.',
  'webview-unreachable': 'that terminal is open in its own window.',
  'target-changed': 'the terminal changed since I showed you the text.',
  'payload-rejected': 'there was no text to send.',
  'audit-unavailable': 'I could not record the run, so I did not type it.',
  'pty-unreachable': 'that terminal session has closed.',
});

/**
 * The ONE sentence for a typed terminal refusal. Zero bytes reached the shell in
 * every one of these conditions, which is what the shared prefix states.
 */
export function terminalOrderRefusalReply(condition: TerminalRefusalCondition): string {
  return `${TERMINAL_NOTHING_TYPED_PREFIX}${TERMINAL_REFUSAL_SENTENCES[condition]}`;
}

/**
 * The sentence for a settle that FAULTED (an accepted run whose record could not
 * be updated — `TerminalOrderSettleError`).
 *
 * Deliberately NOT prefixed: a faulted settle does not know whether the bytes
 * reached the shell, so it states uncertainty and tells the user what to do
 * instead of borrowing a zero-byte sentence it cannot prove.
 */
export function terminalOrderSettleLostReply(): string {
  return 'I lost track of the run - check the terminal before retrying.';
}

/* ------------------------------------------------------------------------- */
/* Spec #3421 ST-1 — the terminal READ path's copy family                      */
/*                                                                            */
/* The read is NOT a write, so it does not borrow the write's disclosure:    */
/* `TERMINAL_NOTHING_TYPED_PREFIX` tells the user about bytes that were never */
/* at risk. Every sentence below is the READ's own, composed here and nowhere */
/* else (one copy source), and the write's family above is left byte-identical. */
/* ------------------------------------------------------------------------- */

/**
 * Every ZERO-OUTPUT refusal of the terminal read path begins with these three
 * words, so the user reads the first phrase and knows whether anything was
 * looked at without parsing the rest (the read half of #3295's
 * `Byte-Faithful Disclosure` §7).
 *
 * Deliberately NOT the write's `TERMINAL_NOTHING_TYPED_PREFIX`
 * (`'Nothing was typed - '`): a refused read typed nothing and READ nothing,
 * and telling a user about "typing" when they asked what a terminal is doing
 * describes a different capability (G-505 — no fault borrows another fault's
 * sentence, and no capability borrows another capability's disclosure).
 */
export const TERMINAL_NOTHING_READ_PREFIX = 'Nothing was read - ';

/**
 * The CLOSED condition set the terminal READ path can refuse in.
 *
 * ## Derived, never extended
 *
 * The three addressability conditions are SHARED with the write and are
 * `Extract`ed from [`TerminalRefusalCondition`], so the read's union can never
 * drift from the write's on the names they have in common. `unreadable` is the
 * read's ONE new literal — the `get_pty_buffer` rejection (an unknown session),
 * which has no write-side analogue.
 *
 * `unreadable` is deliberately NOT added to `TerminalRefusalCondition`: that
 * union is the key domain of the write's exhaustive `TERMINAL_REFUSAL_SENTENCES`
 * `Record`, so appending a member there would force a WRITE sentence for a
 * condition the write can never produce — a dead sentence asserting an
 * impossible arm. The read therefore derives its subset and carries its own
 * `Record`.
 */
export type TerminalReadRefusalCondition =
  | Extract<TerminalRefusalCondition, 'unestablished' | 'absent' | 'webview-unreachable'>
  | 'unreadable'; // `get_pty_buffer` rejected — the session is gone

/**
 * The read's sentence per condition, WITHOUT the shared prefix.
 *
 * A `Record` over the read's closed union, so a new read condition is a COMPILE
 * error until it is worded. Three names are shared with the write and the
 * SENTENCES are not: `webview-unreachable` keeps `'that terminal is open in its
 * own window.'` word-for-word (the fact is identical), but the prefix makes the
 * rendered sentence differ — sharing a condition NAME is not sharing a sentence.
 */
const TERMINAL_READ_REFUSAL_SENTENCES: Readonly<Record<TerminalReadRefusalCondition, string>> =
  Object.freeze({
    unestablished: 'Fredo is not pointed at a terminal.',
    absent: 'that terminal has no session open.',
    'webview-unreachable': 'that terminal is open in its own window.',
    unreadable: 'that terminal session is no longer there.',
  });

/**
 * The ONE sentence for a typed terminal READ refusal. Nothing was read in every
 * one of these conditions, which is what the shared prefix states.
 */
export function terminalReadRefusalReply(condition: TerminalReadRefusalCondition): string {
  return `${TERMINAL_NOTHING_READ_PREFIX}${TERMINAL_READ_REFUSAL_SENTENCES[condition]}`;
}

/**
 * The facts the read's output sentence renders (Spec #3421 §`API Contracts`).
 *
 * `returnedBytes` / `retainedBytes` are **RAW BUFFER bytes** — the field names
 * say so, and that is what keeps "1024 bytes returned" beside 400 rendered
 * characters from reading as a contradiction. The tail is NORMALISED text, so
 * only the counts can describe what the session actually held.
 */
export interface TerminalReadOutputFacts {
  /** The bound session the bytes came from — attribution, never the app id. */
  readonly sessionId: string;
  /** The normalised, decoded tail (`''` iff nothing was returned). */
  readonly text: string;
  /** Raw buffer bytes this read covered. */
  readonly returnedBytes: number;
  /** The whole retained buffer at read time, in raw bytes. */
  readonly retainedBytes: number;
  /** `retainedBytes > returnedBytes` — the tail is a tail. */
  readonly truncated: boolean;
}

/** A byte count that can be rendered honestly (a `NaN` count is a lie). */
function readByteCount(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * The ONE sentence for a read that RETURNED bytes (Spec #3421 R-3, R-3a, R-3c).
 *
 * ## The summary is the FIRST segment, and that is load-bearing
 *
 * The order ticker paints exactly ONE clamped row (`OrderTicker.tsx:188-214`),
 * so a ~1 KiB tail would otherwise paint only arbitrary terminal bytes. The
 * attribution + clipping disclosure therefore lead the string and the tail
 * follows after ONE newline — a real line break under the reply bubble's
 * `pre-wrap`, and the whole string is still reachable in the ticker's `title` and
 * its accessible text node.
 *
 * ## Three shapes, and "clipped" is DERIVED from the comparison
 *
 * - `returnedBytes === 0` — a FINDING, not a refusal (R-3a): the read looked and
 *   the session held nothing yet. Worded so it can never be confused with the
 *   `Nothing was read - ` refusal family, and never rendered as `''`.
 * - `returnedBytes < retainedBytes` — clipped: the disclosure names BOTH counts.
 * - otherwise — the whole buffer. Which shape is rendered is decided by the
 *   COMPARISON of the two counts, never by a hardcoded flag, so a result that
 *   says it is whole while it was clipped is not producible here.
 *
 * The tail is appended VERBATIM (it is terminal output, not authored copy — so
 * the copy rules below apply to the summary segment), and the separator newline
 * is emitted only when there IS a tail.
 */
export function terminalReadOutputReply(facts: TerminalReadOutputFacts): string {
  const sessionId = typeof facts.sessionId === 'string' ? facts.sessionId : '';
  const returned = readByteCount(facts.returnedBytes);
  const retained = readByteCount(facts.retainedBytes);
  const text = typeof facts.text === 'string' ? facts.text : '';
  const tail = text === '' ? '' : `\n${text}`;
  if (returned === 0) {
    return `Read 0 bytes of session ${sessionId} - there is no output in it yet.`;
  }
  if (returned < retained) {
    return (
      `Read the last ${returned} of ${retained} bytes of session ${sessionId}` +
      ` - the beginning was clipped.${tail}`
    );
  }
  return `Read ${returned} bytes of session ${sessionId}.${tail}`;
}

/* ------------------------------------------------------------------------- */
/* Spec #3433 ST-3 — the RUN's copy family                                     */
/*                                                                            */
/* A run is the turn's ORDERED list of orders carried out as ONE decision, so  */
/* its sentences are the run's and not a selection's. Three rules hold:        */
/*                                                                            */
/*   1. **One sentence per outcome**, and no member borrows another's wording  */
/*      (G-505). The cancellation is NOT authored here at all: a cancel reuses */
/*      `orderCancelledReply` above with the RUN LABEL as its subject, which is */
/*      what makes "cancelled means not started" legible on the shipped       */
/*      surface without a second cancellation vocabulary.                     */
/*   2. **No member borrows the unknown-refusal wording** (`can't carry out` / */
/*      `couldn't`): the unknown arm speaks the SHIPPED                      */
/*      `orderRefusedUnknownReply`, the unrenderable arm speaks this family's */
/*      own noun map, and the two never share a sentence.                      */
/*   3. **Every number is DERIVED** from the caller's constant, never typed    */
/*      into the sentence (`ORDER_RUN_MAX_STEPS`), so the copy and the bound   */
/*      cannot disagree.                                                       */
/* ------------------------------------------------------------------------- */

/**
 * The run's SUBJECT for copy: `3 actions` for a multi-step run, or the single
 * step's label for a one-step run.
 *
 * The one-step shape is deliberate rather than cosmetic: a one-step run is the
 * shipped single action, so its sentence must read exactly as it did before the
 * run existed (`Done - Fill element in Wireframe`), while a multi-step run is a
 * count. `count === 0` still yields a readable subject (nothing is never
 * dispatched as a `0 actions` sentence — this is the total formatter's
 * degradation, kept so the family is total for a document/test caller).
 */
export function orderRunLabel(count: number, singleLabel?: string): string {
  const steps = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (steps >= 2) return `${steps} actions`;
  if (steps === 1) {
    const named = typeof singleLabel === 'string' ? singleLabel.trim() : '';
    return named === '' ? '1 action' : named;
  }
  return 'nothing';
}

/** `Done - 3 actions in Notes` — every step of the run completed. */
export function orderRunPerformedReply(
  appName: string,
  count: number,
  singleLabel?: string,
): string {
  return `Done - ${orderRunLabel(count, singleLabel)} in ${appName}`;
}

/**
 * `Stopped - Purge note in Notes (consent_required). Nothing after it ran.`
 *
 * The parenthetical carries the SHIPPED `CapabilityRefusalCode` or one of the
 * plan's RECORD detail tokens — never a new refusal code. A halt with no detail
 * drops the clause rather than printing empty parentheses (the same degradation
 * rule `orderAskWhichActionReply` uses), and "Nothing after it ran." is present
 * in BOTH shapes because it is the fact the sentence exists to state.
 */
export function orderRunHaltedReply(appName: string, label: string, detail: string): string {
  const named = typeof label === 'string' && label.trim() !== '' ? label.trim() : 'the action';
  const why = typeof detail === 'string' ? detail.trim() : '';
  const cause = why === '' ? '' : ` (${why})`;
  return `Stopped - ${named} in ${appName}${cause}. Nothing after it ran.`;
}

/**
 * `That is more than 8 actions at once - nothing was run. Ask me for fewer.`
 *
 * `max` is the caller's `ORDER_RUN_MAX_STEPS`, never a literal, so the sentence
 * and the bound cannot disagree.
 */
export function orderRunTooLongReply(appName: string, max: number): string {
  const bound = Number.isFinite(max) && max > 0 ? Math.floor(max) : 0;
  return `That is more than ${bound} actions at once - nothing was run. Ask me for fewer.`;
}

/**
 * The CLOSED cause set `canRenderOrderRun` can refuse a run's ARGUMENTS for
 * (`OrderRunRenderability`'s `unrenderable-args` arm). `unresolved-step` is
 * deliberately absent: an unresolved id classifies `unknown`, so it speaks the
 * shipped `orderRefusedUnknownReply` and this family never words it (ruling 3).
 */
export type OrderRunUnrenderableCause = 'over-budget' | 'second-payload';

/**
 * The NOUN per cause, over the closed union — so a new cause is a COMPILE error
 * until it is worded (the shipped `TERMINAL_REFUSAL_SENTENCES` discipline, above)
 * and no cause can fall through to a generic sentence.
 */
const ORDER_RUN_UNRENDERABLE_NOUNS: Readonly<Record<OrderRunUnrenderableCause, string>> = Object.freeze({
  'over-budget': 'an argument too long to show you in full',
  'second-payload': 'more than one payload in one run',
});

/**
 * The refusal for a run whose exact payload cannot be shown — REFUSED, never
 * clipped and never narrowed to the renderable subset (R-2g).
 *
 * The sentence names the CAUSE (via the Record keyed noun) and the app, and it
 * contains neither `can't carry out` nor `couldn't`: nothing about the request
 * was misunderstood, the run simply cannot be SHOWN exactly, which is a
 * different fault with a different user next action (ask for fewer).
 */
export function orderRunUnrenderableReply(
  appName: string,
  cause: OrderRunUnrenderableCause,
): string {
  const noun = ORDER_RUN_UNRENDERABLE_NOUNS[cause];
  const name = typeof appName === 'string' ? appName.trim() : '';
  const where = name === '' ? '' : ` in ${name}`;
  return `I can't show you exactly ${noun} would do${where}, so I did not run it.`;
}

/**
 * The RECORD tokens that mean **the app never answered** (Spec #3433 ST-3d).
 *
 * These are the run-level details a crossing can settle with when no report
 * arrived at all: the host's own wait (`step-timeout`), a report over the ingress
 * cap (`report-oversize`), and a report that could not be read
 * (`report-unavailable`). A `Record` over the closed union, so a fourth token is
 * a COMPILE error until it is worded — and none of them is a refusal code.
 */
export type OrderRunUnansweredDetail =
  | 'step-timeout'
  | 'report-oversize'
  | 'report-unavailable';

/**
 * The membership rule for the three tokens above, as a `Record` at RUNTIME too —
 * the same discipline as `ORDER_RUN_UNRENDERABLE_NOUNS`: an added member reaches
 * the type and the table together, so `isOrderRunUnansweredDetail` cannot silently
 * disagree with the union.
 */
const ORDER_RUN_UNANSWERED_DETAILS: Readonly<Record<OrderRunUnansweredDetail, true>> =
  Object.freeze({
    'step-timeout': true,
    'report-oversize': true,
    'report-unavailable': true,
  });

/** True iff `detail` is one of the no-report tokens (a type guard over the Record). */
export function isOrderRunUnansweredDetail(
  detail: string,
): detail is OrderRunUnansweredDetail {
  return (
    typeof detail === 'string' &&
    Object.prototype.hasOwnProperty.call(ORDER_RUN_UNANSWERED_DETAILS, detail)
  );
}

/**
 * The settle sentence for a run **the app never answered** (Spec #3433 ST-3d).
 *
 * `Notes did not answer - I stopped there. I cannot tell what it did (step-timeout).`
 *
 * ## Why this sentence exists at all
 *
 * `orderRunHaltedReply` ends *"Nothing after it ran."* — true of a step the host
 * REPORTED as refused or failed, and unprovable for a report that never arrived:
 * the app may well have applied the step before its answer was lost. A run whose
 * report is missing therefore must not borrow the halt sentence (G-505: no fault
 * borrows another fault's words), and it must not claim a change either. This one
 * states exactly what is known — the app did not answer, the run stopped, and the
 * outcome is unknown — and it names the record token so the reading is auditable.
 *
 * The token stays in the plan's RECORD vocabulary; this is copy only. It adds no
 * refusal code and no risk class.
 */
export function orderRunUnansweredReply(
  appName: string,
  detail: OrderRunUnansweredDetail,
): string {
  const name = typeof appName === 'string' ? appName.trim() : '';
  const where = name === '' ? 'The app' : name;
  return (
    `${where} did not answer - I stopped there. ` +
    `I cannot tell what it did (${detail}).`
  );
}

/** `There was nothing to carry out in Notes.` — the run had no step to execute. */
export function orderRunNothingToDoReply(appName: string): string {
  return `There was nothing to carry out in ${appName}.`;
}

/**
 * Spec #3466 ST-2 — the observe-only act-boundary refusal (R-1d, PO Decision 1).
 *
 * One copy source, ASCII only, and its own sentence (G-505): observe-only is a
 * mode the user chose, not a classification failure, so it does not borrow the
 * unknown-refusal or cancellation wording. A blank app name is the ungrounded
 * composer form; a named app form names the app.
 */
export function orderObserveOnlyRefusedReply(appName: string): string {
  const name = typeof appName === 'string' ? appName.trim() : '';
  if (name === '') {
    return 'Observe-only mode is on - there is no app in front of me yet.';
  }
  return `Observe-only mode is on - I can't carry out that order in ${name}.`;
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

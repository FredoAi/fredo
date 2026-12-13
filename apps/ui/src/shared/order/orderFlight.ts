/**
 * Spec #3243 ST-8 — the in-flight order record (AC-3's construction site).
 *
 * # Why this cannot be a React ref or a `useState`
 *
 * AC-3 says an order in flight **completes in the app it was started in**, and the
 * move is not announced. The dispatcher that will execute orders lives in the
 * Home tree (`useAppOpenRequests`'s pattern) while the composer lives in
 * `CompanionEntity` — **two React trees**. A React ref resets on every mount by
 * engineering rule, and the composer's `useState` dies with the box, so neither
 * can hold a fact that must outlive both a re-render and the box's own unmount.
 * Without a module-scoped record AC-3 is not merely awkward to observe — it is
 * unobservable, because the surface that must keep naming the ORIGINAL app is not
 * the surface that knows about the order.
 *
 * The shape is the shipped module-scoped-store contract (`grounding.ts`,
 * `performanceGate.ts`, `skillBridge.ts`): a value, a listener set, and a
 * `useSyncExternalStore`-compatible read.
 *
 * # Why the record is scoped to a PLACEMENT, not to an app
 *
 * Two different things can happen while an order is in flight, and conflating
 * them breaks AC-3 in opposite directions:
 *
 *   - **The user moves to another app** (AC-3). The order keeps running in the
 *     ORIGINAL app, and its record must stay readable so the surface can keep
 *     naming that app while the target chip names the new one. Two claims, one
 *     subject each (G-475b).
 *   - **The placement ends** (AC-4 — the box closes). The record must be
 *     discarded, so a later placement of the SAME app cannot show the previous
 *     placement's outcome.
 *
 * A move does not end a placement, so the record is keyed on the **placement
 * identity** it was begun under — never on the app id. `readOrderFlight()`
 * compares that identity with the live placement, so "leaving discards" is a
 * property of the READ and not a call-site promise somebody can forget: the
 * moment the placement is cleared (or a new one is minted) the old record is
 * simply not there any more.
 *
 * That is deliberately stronger than clearing on an event. A wiring that forgot
 * to call a clear would still leak a previous placement's outcome into a fresh
 * one; a read that filters by identity cannot, because a new placement always
 * mints a new identity (`placeFredo` never reuses one).
 */

import { readPlacement } from '../placement/placementStore';
import type {
  OrderRun,
  OrderRunEntry,
  OrderRunRecord,
  OrderRunRecordState,
} from './orderRun';
import type { OrderGateVerdict } from './confirmGate';

/**
 * The order states a surface may render (the plan's published
 * `data-order-state` vocabulary, ADJ-1).
 *
 * The SET is declared here because it is the record's own shape. The SENTENCES
 * each state renders are B's (`shared/order/orderReply.ts`) and are never
 * authored here — this module stores states, never copy.
 *
 * `needs-clarification` (Spec #3245 ST-2) is APPENDED after the shipped five, so
 * the five keep their positions (the ordered-equality pin) and a surface that
 * only knows the original five still reads a member of the same array. It is the
 * ask's state: Fredo could not resolve the selected action and is WAITING for the
 * user's answer, which is why it is queued apart from `refused` (nothing went
 * wrong) and from `needs-confirmation` (the question has candidates to name).
 */
export type OrderFlightState =
  | 'running'
  | 'needs-confirmation'
  | 'done'
  | 'failed'
  | 'refused'
  | 'needs-clarification';

/** Every state, in the order a row should enumerate them. */
export const ORDER_FLIGHT_STATES: readonly OrderFlightState[] = Object.freeze([
  'running',
  'needs-confirmation',
  'done',
  'failed',
  'refused',
  'needs-clarification',
]);

/** What a caller supplies when an order starts. */
export interface BeginOrderFlightInput {
  /** The order's own id (stable for the whole flight). */
  readonly orderId: string;
  /** The app resolved AT SUBMIT — the app the order runs in (AC-3). */
  readonly appId: string;
  /** That app's display name, so a surface can name it long after the move. */
  readonly appName: string;
}

/** A settled order's terminal verdict. */
export interface SettleOrderFlightInput {
  readonly state: Exclude<OrderFlightState, 'running' | 'needs-confirmation'>;
  /**
   * The sentence the outcome renders (from the ONE copy source).
   *
   * For `needs-clarification` this is the QUESTION ITSELF and it MUST be
   * non-empty (Spec #3245 R-2a / D4): the ticker renders
   * `text !== '' ? text : orderTickerWorkingText(appName)`
   * (`CompanionComposer.tsx`), so an empty text would print `Working in <App>…`
   * while Fredo is waiting for the user — a claim of work that is not happening.
   */
  readonly text: string;
}

/** The live record. Immutable: every transition produces a new value. */
export interface OrderFlight {
  readonly orderId: string;
  /** The app the order runs in — NEVER the app the user is in now. */
  readonly appId: string;
  readonly appName: string;
  /** The placement this order belongs to (its read-scope). */
  readonly placementId: string;
  readonly state: OrderFlightState;
  /** The outcome sentence for a settled flight; `''` while running. */
  readonly text: string;
  /**
   * **Spec #3433 ST-3 — the RUN's per-attempt record.**
   *
   * A run is the turn's ordered list of orders carried out as one decision, and
   * this is the only surface that can carry its per-step entries: the turn's
   * receipt family is built at SUBMIT (`injection.ts:308-364`), before any step
   * could have an outcome, so the record has to be the flight.
   *
   * `null` until a run is begun (a plain companion turn, or a card whose order
   * never became a run). The record is placement-scoped exactly like the flight
   * it lives on, so it does not outlive the placement (see the read filter below).
   */
  readonly run: OrderRunRecord | null;
  /** Monotonic per transition — makes "the record changed" observable. */
  readonly seq: number;
}

type Listener = () => void;

let current: OrderFlight | null = null;
/**
 * The run record belonging to the LIVE flight (Spec #3433 ST-3). Module-scoped
 * beside the flight for the same reason: the dispatcher that writes entries and
 * the surface that renders the outcome are two React trees.
 */
let currentRun: OrderRunRecord | null = null;
let seq = 0;
const listeners = new Set<Listener>();

function notify(): void {
  // Snapshot: a listener may unsubscribe while being notified.
  for (const listener of [...listeners]) listener();
}

/** The live placement identity, or `''` when Fredo is not placed. */
function livePlacementId(): string {
  return readPlacement()?.placementId ?? '';
}

/**
 * The record as it may be READ right now.
 *
 * Filtered by placement identity, which is what makes AC-4's "leaving discards"
 * true without a call site having to remember anything. Note the ungrounded case
 * (`''` on both sides) reads a flight begun while unplaced — an order cannot
 * begin unplaced (it is refused before it is dispatched), so that pairing is
 * unreachable in product and is left consistent rather than special-cased.
 */
export function readOrderFlight(): OrderFlight | null {
  if (current === null) return null;
  return current.placementId === livePlacementId() ? current : null;
}

/**
 * Start (or restart) the flight for one order.
 *
 * BEGINS A NEW RECORD unconditionally: one user order is one flight, and a new
 * submit supersedes the previous record rather than merging into it. The previous
 * order's outcome is not carried anywhere — there is no history here, only the
 * current order's state (the acknowledgement surface's own record lives in the
 * composer, not in this module).
 */
export function beginOrderFlight(input: BeginOrderFlightInput): OrderFlight {
  seq += 1;
  // A new submit is a new order: the previous run's record is NOT carried into
  // it (there is no history here, and a stale entry would describe an order the
  // user is no longer looking at).
  currentRun = null;
  current = Object.freeze({
    orderId: input.orderId,
    appId: input.appId,
    appName: input.appName,
    // Keyed on the placement LIVE AT BEGIN — the identity the order ran under.
    placementId: livePlacementId(),
    state: 'running',
    text: '',
    run: null,
    seq,
  });
  notify();
  return current;
}

/**
 * Settle the flight with a terminal state.
 *
 * Returns the new record, or `null` when there is no readable flight to settle
 * (the placement ended while the order was in flight — a late settle must NEVER
 * resurrect a discarded record; that would show a previous placement's outcome in
 * a fresh one). Callers treat `null` as "the placement moved on", not an error.
 */
export function settleOrderFlight(input: SettleOrderFlightInput): OrderFlight | null {
  if (readOrderFlight() === null) return null;
  seq += 1;
  current = Object.freeze({
    ...(current as OrderFlight),
    state: input.state,
    text: input.text,
    seq,
  });
  notify();
  return current;
}

/**
 * Move a running flight to `needs-confirmation`.
 *
 * A separate entry point from `settleOrderFlight` on purpose: a confirmation is
 * NOT terminal (the user may still confirm or cancel), so it must not be
 * reachable through the same function that closes the record — a caller that
 * settles it as `done` would render a success sentence for an unrun action.
 */
export function awaitOrderConfirmation(): OrderFlight | null {
  if (readOrderFlight() === null) return null;
  seq += 1;
  current = Object.freeze({
    ...(current as OrderFlight),
    state: 'needs-confirmation' as OrderFlightState,
    text: '',
    seq,
  });
  notify();
  return current;
}

/**
 * Move a GRANTED flight to `running`: **the run has begun.**
 *
 * `needs-confirmation` is the WAITING state — the user has not decided yet — so a
 * granted run that stayed in it goes on publishing that state for work already in
 * flight: the ticker's `data-order-state`, which `orderReply.ts` words as *"the
 * `needs-confirmation` ticker text"*, plus every consumer that reads the state
 * instead of the sentence. An in-flight run reading as an unanswered prompt is
 * exactly the misleading-surface class this spec exists to prevent.
 *
 * (The PAINTED line is `Working in {app}…` in both worlds — `OrderTicker` renders
 * `text !== '' ? text : orderTickerWorkingText(appName)`, and the confirmation arm
 * leaves `text` empty — so what this transition repairs is the STATE, which is
 * what a surface or a pin reads.)
 *
 * The run therefore enters `running` with an EMPTY text, and the ONE settle
 * replaces it.
 *
 * A SEPARATE entry point from `settleOrderFlight` on purpose: that function's
 * input type deliberately EXCLUDES `running` (`SettleOrderFlightInput`), because a
 * settle closes the record. Keeping the in-flight reading out of reach of a settle
 * means a late arm can never resurrect it.
 */
export function markOrderFlightRunning(): OrderFlight | null {
  if (readOrderFlight() === null) return null;
  seq += 1;
  current = Object.freeze({
    ...(current as OrderFlight),
    state: 'running' as OrderFlightState,
    text: '',
    seq,
  });
  notify();
  return current;
}

/**
 * Discard the record outright.
 *
 * The leave path calls this together with `clearPlacement()` so subscribers are
 * notified (a read that merely starts returning `null` does not wake a
 * `useSyncExternalStore` consumer). The READ filter above is what makes the
 * discard correct even if a caller forgets this — the clear is for the
 * notification, not for the correctness.
 */
export function clearOrderFlight(): void {
  if (current === null) return;
  current = null;
  currentRun = null;
  notify();
}

/* ------------------------------------------------------------------------- */
/* Spec #3433 ST-3 — the RUN's record, on the shipped flight                   */
/* ------------------------------------------------------------------------- */

/**
 * Replace the flight with a copy carrying `next`, and announce it.
 *
 * Every writer below goes through this ONE funnel so the record can never move
 * without the flight's `seq` advancing — a consumer subscribed to the flight
 * (the ticker, `useSyncExternalStore`) is woken by EVERY entry, not only by the
 * settle. That is what makes the record readable at settle without polling.
 *
 * Returns `null` when there is no READABLE flight (the placement moved on): a
 * late step must never resurrect a discarded record, exactly as
 * `settleOrderFlight` refuses to (the shipped rule, above).
 */
function publishFlightRun(next: OrderRunRecord): OrderFlight | null {
  if (readOrderFlight() === null) return null;
  currentRun = next;
  seq += 1;
  current = Object.freeze({ ...(current as OrderFlight), run: next, seq });
  notify();
  return current;
}

/**
 * The run-level detail token as the record stores it: a NON-BLANK string, else
 * `undefined` (the key is then absent).
 *
 * The shape is decided HERE rather than by every call site: `detail: ''` and
 * `detail: null` are exactly the two spellings the absent-key rule forbids, and
 * a caller passing a blank string means "no token", not "an empty token".
 */
function runRecordDetail(detail: string | undefined): string | undefined {
  if (typeof detail !== 'string') return undefined;
  const token = detail.trim();
  return token === '' ? undefined : token;
}

/**
 * Begin the run's record and attach it to the live flight.
 *
 * `runId` is the run's OWN identity (`run.fingerprint` — the shipped digest over
 * the ordered step list, `orderRun.ts`), never a second mint: one run is one
 * identity, and a record that minted its own id would be a second one.
 *
 * `gateDecision` is the RUN's single verdict, as `resolveOrderConfirmation`
 * returned it. It is stamped on the record and copied onto every entry, so no
 * entry can describe a decision the gate did not make — `'not-consulted'` does
 * not exist (ruling 7: the gate always HAS a verdict).
 *
 * `appId` / `hostingId` / `targetTier` are stamped from the RUN datum (GAP-4):
 * the two-tier population is READ from the record rather than inferred from an
 * app id's shape.
 */
export function beginOrderRunRecord(
  run: OrderRun,
  gateDecision: OrderGateVerdict,
  detail?: string,
): OrderRunRecord | null {
  if (run === null || typeof run !== 'object') return null;
  const token = runRecordDetail(detail);
  const record: OrderRunRecord = Object.freeze({
    runId: run.fingerprint,
    fingerprint: run.fingerprint,
    appId: run.appId,
    hostingId: run.hostingId,
    targetTier: run.targetTier,
    gateDecision,
    state: 'running' as OrderRunRecordState,
    entries: Object.freeze([]) as readonly OrderRunEntry[],
    // The key is ABSENT when there is no token — never `''`, never `null`.
    ...(token === undefined ? {} : { detail: token }),
  });
  const published = publishFlightRun(record);
  return published === null ? null : record;
}

/**
 * Append ONE entry — one ATTEMPTED action.
 *
 * Entries are appended in step order, one per attempted step, never keyed by
 * action id: a run that performs the SAME action twice writes two entries
 * (R-3c). A step a halt prevented gets a `not-run` entry from the halter rather
 * than being omitted, so the record is per-attempt complete.
 */
export function recordOrderRunEntry(entry: OrderRunEntry): OrderRunRecord | null {
  if (currentRun === null) return null;
  const record: OrderRunRecord = Object.freeze({
    ...currentRun,
    entries: Object.freeze([...currentRun.entries, Object.freeze({ ...entry })]),
  });
  const published = publishFlightRun(record);
  return published === null ? null : record;
}

/**
 * Settle the run's record with its own `state`.
 *
 * **The invariant is enforced HERE, not at every call site:** a record settled
 * `not-started` has ZERO entries. That is what keeps the two shapes apart — a
 * CANCEL is `not-started` with no entries (a cancellation is not an attempt),
 * while a REFUSED attempt is `settled` with one `refused` entry per step. A
 * caller cannot accidentally publish a cancel carrying entries.
 *
 * `detail` (Spec #3433 ST-2b, F-RUN-13) is the RUN-LEVEL token and is ADDITIVE:
 * omitted it changes nothing — a settle never INVENTS a token and never drops
 * one the record already carries (a run refused before any attempt keeps the
 * token it was begun with through its settle). Supplied, it replaces the
 * record's token, and a blank value is treated as no token at all.
 */
export function settleOrderRunRecord(
  state: OrderRunRecordState,
  detail?: string,
): OrderRunRecord | null {
  if (currentRun === null) return null;
  const token = runRecordDetail(detail);
  const carried: OrderRunRecord =
    token === undefined ? currentRun : Object.freeze({ ...currentRun, detail: token });
  const record: OrderRunRecord = Object.freeze({
    ...carried,
    state,
    entries: state === 'not-started' ? (Object.freeze([]) as readonly OrderRunEntry[]) : currentRun.entries,
  });
  const published = publishFlightRun(record);
  return published === null ? null : record;
}

/**
 * Subscribe to flight changes (a begin, a settle, a confirmation, a clear).
 * Returns the unsubscribe function — the `useSyncExternalStore` listener contract.
 */
export function subscribeOrderFlight(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Drop the record and every subscriber. TEST ONLY — never call from product code. */
export function resetOrderFlightForTests(): void {
  current = null;
  currentRun = null;
  seq = 0;
  listeners.clear();
  confirmationListeners.clear();
  pendingConfirmation = null;
}

/* ------------------------------------------------------------------------- */
/* The confirmation hand-off                                                   */
/* ------------------------------------------------------------------------- */

/**
 * A pending confirmation, published from the DISPATCHER (Home tree) to the
 * SURFACE (this entity's tree).
 *
 * The flight store already carries `needs-confirmation` as a STATE, but a state
 * alone cannot render a dialog: the dialog needs the `OrderInvocation` the user
 * is deciding about, and only the dispatcher has it. So the invocation crosses
 * the tree boundary through this module too — same reason as the flight, and it
 * is deliberately NOT a second source of truth: `confirmOrder` is still the only
 * mint site, and this record only says WHICH invocation to show.
 *
 * `appName` rides HERE rather than being read from the flight at render time
 * (ST-FP3). The dialog lives in component state and therefore SURVIVES a flight
 * loss, but a name read from the flight does not — confirming through a null
 * flight executed with `appName === ''` and settled as `Done - <label> in `, and
 * the user was told Fredo had carried out their order *in no app at all*. The
 * name is known at dispatch time, so it travels with the decision.
 */
export interface OrderConfirmationRequest {
  readonly invocation: import('./orderActions').OrderInvocation;
  readonly label: string;
  /** The app resolved AT SUBMIT — the name the dialog and both controls carry. */
  readonly appName: string;
  /**
   * **Spec #3433 ST-3 — the RUN this decision is about**, or `null` for a
   * single-action confirmation.
   *
   * The confirmation surface renders the run's step list from THIS datum (a run
   * is what the user is approving, so it is what the dialog must show), and the
   * confirm/cancel paths resolve the run from it too — one hand-off, one place
   * the pending run can be read, so a second run store cannot drift from the
   * dialog the user actually sees.
   */
  readonly run: OrderRun | null;
}

let pendingConfirmation: OrderConfirmationRequest | null = null;
const confirmationListeners = new Set<(request: OrderConfirmationRequest) => void>();

/**
 * Publish a pending confirmation. Called by the dispatcher when the gate returns
 * `needs-confirmation` — never on any other verdict (a `read` never prompts).
 */
export function requestOrderConfirmation(request: OrderConfirmationRequest): void {
  pendingConfirmation = request;
  for (const listener of [...confirmationListeners]) listener(request);
}

/** The pending confirmation, or `null` (a late mount re-reads it once). */
export function readOrderConfirmationRequest(): OrderConfirmationRequest | null {
  return pendingConfirmation;
}

/** The user answered (confirm or cancel) — drop the pending request. */
export function clearOrderConfirmationRequest(): void {
  pendingConfirmation = null;
}

/** Subscribe to confirmation requests. Returns the unsubscribe function. */
export function subscribeOrderConfirmationRequest(
  listener: (request: OrderConfirmationRequest) => void,
): () => void {
  confirmationListeners.add(listener);
  return () => {
    confirmationListeners.delete(listener);
  };
}

/**
 * Spec #3245 ST-2 — the unsure path as a typed, pure decision (AC2 / R-2a…R-2d).
 *
 * The properties this suite pins, each with the world it rejects:
 *
 *   1. **A resolved order is `classified`.** The decision never second-guesses
 *      the gate for an order the classifier could classify (R-2b) — the defect
 *      world would turn a `read` into an unnecessary question.
 *   2. **An unresolvable id in a DECLARING app ASKS**, and the question is the
 *      ONE copy source's output over the app's own declared labels, in
 *      declaration order (R-2a).
 *   3. **The question is composed by the shipped join rule** — three labels then
 *      `(and 11 more)` on the fourteen-action Wireframe (Spec #3467), never a
 *      fourteen-item list. The pinned literal is the RULE'S OUTPUT (API
 *      Contracts §4's illustrative sentence is not producible, so pinning it
 *      would fail a correct build).
 *   4. **An unanswerable miss still REFUSES**, with the reason that says why: an
 *      app declaring no actions, a declaration that resolves but cannot be
 *      classified, and an ungrounded/blank target. A question with zero
 *      answerable options is the defect this suite rejects (R-2a / F-C11).
 *   5. **Purity and totality.** No ask mints or consumes a grant, moves a gate
 *      verdict, or executes anything; the decision is total over its input.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  buildOrderInvocation,
  type FredoOrderAction,
  type OrderInvocation,
} from '../orderActions';
import {
  registerOrderSurface,
  resetOrderSurfacesForTests,
} from '../actionRisk';
import { resetOrderGrantsForTests, resolveOrderConfirmation, readOrderGrants } from '../confirmGate';
import { resolveOrderDecision, type OrderDecision } from '../orderDecision';
import { orderAskWhichActionReply } from '../orderReply';
import {
  WIREFRAME_ORDER_SURFACE,
  registerWireframeOrderSurface,
} from '../wireframeOrderSurface';

const APP_ID = 'wireframe';
const APP_NAME = 'Wireframe';
/** The fourteen DECLARED labels, in declaration (offer) order (Spec #3467). */
const DECLARED_LABELS = [
  'Describe selection',
  'Read document',
  'Compose layout',
  'Add element',
  'Update element',
  'Fill element',
  'Duplicate element',
  'Delete element',
  'Toggle element lock',
  'Reorder elements',
  'Group elements',
  'Ungroup elements',
  'Set page preset',
  'Create a new document',
];

/** The one action id the shipped Wireframe does NOT declare. */
const UNRESOLVED_ID = 'wireframe.no.such.action';

let disposeSurface: (() => void) | null = null;

beforeEach(() => {
  resetOrderSurfacesForTests();
  resetOrderGrantsForTests();
  disposeSurface = registerWireframeOrderSurface();
});

afterEach(() => {
  disposeSurface?.();
  disposeSurface = null;
  resetOrderSurfacesForTests();
  resetOrderGrantsForTests();
});

/** Build the invocation the dispatcher builds, or fail loudly. */
function invocationFor(actionId: string, appId: string = APP_ID): OrderInvocation {
  const invocation = buildOrderInvocation(appId, actionId);
  if (invocation === null) throw new Error(`fixture could not build "${appId}/${actionId}"`);
  return invocation;
}

/** Narrow to the ask arm, or fail with the observed decision. */
function expectAsk(decision: OrderDecision): Extract<OrderDecision, { kind: 'ask' }> {
  if (decision.kind !== 'ask') {
    throw new Error(`expected an ask, got ${JSON.stringify(decision)}`);
  }
  return decision;
}

describe('resolveOrderDecision — the SURE path is untouched (R-2b / F-C10)', () => {
  it('every DECLARED id resolves to `classified`', () => {
    for (const action of WIREFRAME_ORDER_SURFACE.actions) {
      const decision = resolveOrderDecision(invocationFor(action.id), APP_NAME);
      expect(decision.kind, `${action.id} must stay classified`).toBe('classified');
    }
  });

  it('the fourteen declared ids are the shipped surface (the population this control reads)', () => {
    // Non-vacuity: the control above would also pass over an EMPTY loop.
    expect(WIREFRAME_ORDER_SURFACE.actions).toHaveLength(14);
  });

  it('the decision call moves no gate verdict and mints/consumes nothing (R-2b)', () => {
    const changing = invocationFor('wireframe.element.fill');
    expect(resolveOrderConfirmation(changing)).toBe('needs-confirmation');
    expect(readOrderGrants()).toHaveLength(0);

    expect(resolveOrderDecision(changing, APP_NAME).kind).toBe('classified');

    // Same verdict, same (empty) grant store AFTER the decision call.
    expect(resolveOrderConfirmation(changing)).toBe('needs-confirmation');
    expect(readOrderGrants()).toHaveLength(0);
  });

  it('an unknown order is refused by the gate BEFORE and AFTER the decision (fail closed)', () => {
    const miss = invocationFor(UNRESOLVED_ID);
    expect(resolveOrderConfirmation(miss)).toBe('refused-unknown');
    resolveOrderDecision(miss, APP_NAME);
    expect(resolveOrderConfirmation(miss)).toBe('refused-unknown');
    // An ask executes nothing, so it can neither mint nor spend a grant.
    expect(readOrderGrants()).toHaveLength(0);
  });
});

describe('resolveOrderDecision — the ASKABLE miss asks (R-2a / F-C7)', () => {
  it('an unresolvable id in a declaring app yields `ask` with `unknown-action`', () => {
    const decision = expectAsk(resolveOrderDecision(invocationFor(UNRESOLVED_ID), APP_NAME));
    expect(decision.reason).toBe('unknown-action');
    // The options are the app's DECLARED labels, in declaration order — never
    // ids, never re-sorted.
    expect(decision.options).toEqual(DECLARED_LABELS);
    // …and the derivation is the ONE copy source, not a second formatter.
    expect(decision.question).toBe(orderAskWhichActionReply(APP_NAME, DECLARED_LABELS));
  });

  it('the question starts with the ask sentence in the app and ends with a question mark', () => {
    const { question } = expectAsk(resolveOrderDecision(invocationFor(UNRESOLVED_ID), APP_NAME));
    expect(question.startsWith("I'm not sure which action you mean in Wireframe.")).toBe(true);
    expect(question.endsWith('?')).toBe(true);
    expect(question).toBe(question.trim());
  });

  it('the sentence names THREE labels then "(and 11 more)" — the join rule cannot produce fourteen', () => {
    const { question } = expectAsk(resolveOrderDecision(invocationFor(UNRESOLVED_ID), APP_NAME));
    expect(question).toBe(
      "I'm not sure which action you mean in Wireframe. Did you mean: " +
        'Describe selection, Read document, or Compose layout (and 11 more)?',
    );
    // The fourteen-item list is NOT the rule's output: the remaining declared
    // labels are summarised, never spelled out.
    expect(question).not.toContain('Create a new document');
    expect(question).toContain('(and 11 more)');
  });

  it('an id differing only by case or surrounding whitespace is still an askable miss', () => {
    // Trimmed miss — `readOrderAction` trims, so this is the same "undeclared id".
    const trimmed = buildOrderInvocation(APP_ID, `  ${UNRESOLVED_ID}  `);
    if (trimmed === null) throw new Error('fixture could not build the trimmed miss');
    expect(expectAsk(resolveOrderDecision(trimmed, APP_NAME)).reason).toBe('unknown-action');
    // Case-differing id: the declaration does not resolve either.
    expect(expectAsk(resolveOrderDecision(invocationFor('WIREFRAME.ELEMENT.FILL'), APP_NAME)).reason).toBe(
      'unknown-action',
    );
  });

  it('an ask ALWAYS carries at least one answerable option (F-C20)', () => {
    const { options, question } = expectAsk(
      resolveOrderDecision(invocationFor(UNRESOLVED_ID), APP_NAME),
    );
    expect(options.length).toBeGreaterThan(0);
    // …and the question is not the refusal: the two states stay distinguishable
    // by words alone (G-505).
    expect(question).not.toContain("can't carry out");
    expect(question).not.toContain("couldn't");
    // ASCII apostrophe only — the copy rules forbid curly variants.
    expect(question).not.toContain('\u2019');
  });

  it('the ask is STATELESS — resolving twice yields the same decision and retains nothing', () => {
    const first = resolveOrderDecision(invocationFor(UNRESOLVED_ID), APP_NAME);
    const second = resolveOrderDecision(invocationFor(UNRESOLVED_ID), APP_NAME);
    expect(second).toEqual(first);
  });
});

describe('resolveOrderDecision — the UNANSWERABLE miss refuses, typed (R-2c / F-C11)', () => {
  it('an app that declares NO actions refuses with `no-actions` (never an empty question)', () => {
    const disposeEmpty = registerOrderSurface('empty-app', { actions: [] });
    try {
      const decision = resolveOrderDecision(
        invocationFor('empty-app.anything', 'empty-app'),
        'Empty App',
      );
      expect(decision).toEqual({ kind: 'refuse', reason: 'no-actions' });
    } finally {
      disposeEmpty();
    }
  });

  it('an app with NO registered surface refuses with `no-actions`', () => {
    const decision = resolveOrderDecision(
      invocationFor('mission-monitor.anything', 'mission-monitor'),
      'Mission Monitor',
    );
    expect(decision).toEqual({ kind: 'refuse', reason: 'no-actions' });
  });

  it('a resolved declaration that cannot be classified refuses with `unclassifiable`', () => {
    // A BYPASSED REGISTRATION — the only route to this world, and the reason the
    // classifier carries a frozen `unknown` at all. The declaration passes
    // `assertDeclarable` on its valid shape and is then made unreadable, which is
    // exactly what a registry entry mutated/restored out of band looks like. (The
    // shipped registration refuses a declarable `unknown`, so this arm cannot be
    // reached through the public seam — F-C11's disclosed limit.)
    const mutable: { -readonly [K in keyof FredoOrderAction]: FredoOrderAction[K] } = {
      id: 'demo.tampered.action',
      label: 'Tampered action',
      description: 'A declaration that passed registration while it was readable.',
      risk: 'read',
      undoable: false,
      args: [],
    };
    const disposeDemo = registerOrderSurface('demo', { actions: [mutable] });
    try {
      mutable.risk = 'unknown';
      const decision = resolveOrderDecision(
        invocationFor('demo.tampered.action', 'demo'),
        'Demo',
      );
      expect(decision).toEqual({ kind: 'refuse', reason: 'unclassifiable' });
    } finally {
      disposeDemo();
    }
  });

  it('a blank app NAME refuses with `not-an-order` — a question must say WHERE', () => {
    const decision = resolveOrderDecision(invocationFor(UNRESOLVED_ID), '   ');
    expect(decision).toEqual({ kind: 'refuse', reason: 'not-an-order' });
  });

  it('no invocation at all refuses with `not-an-order` (total over its input)', () => {
    const decision = resolveOrderDecision(null as unknown as OrderInvocation, APP_NAME);
    expect(decision).toEqual({ kind: 'refuse', reason: 'not-an-order' });
  });

  it('the refuse arm admits exactly the three unanswerable reasons, never `unknown-action`', () => {
    // The disposition table, read as data: the closed reason set is the type's,
    // and only `unknown-action` may ask (F-C11's (c) type/runtime-table reading).
    const refusals: OrderDecision[] = [
      resolveOrderDecision(invocationFor('demo.absent', 'demo'), 'Demo'),
      resolveOrderDecision(invocationFor(UNRESOLVED_ID), '   '),
      resolveOrderDecision(null as unknown as OrderInvocation, APP_NAME),
    ];
    for (const decision of refusals) {
      expect(decision.kind).toBe('refuse');
      if (decision.kind === 'refuse') {
        expect(['no-actions', 'unclassifiable', 'not-an-order']).toContain(decision.reason);
      }
    }
    // …and none of them produced a question.
    expect(expectAsk(resolveOrderDecision(invocationFor(UNRESOLVED_ID), APP_NAME)).reason).toBe(
      'unknown-action',
    );
  });
});

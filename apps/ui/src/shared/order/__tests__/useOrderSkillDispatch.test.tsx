/**
 * Spec #3243 ST-8 — the ONE order dispatcher.
 *
 * This is the JOIN suite: it drives the dispatcher against B's real classification
 * (`classifyOrder` / `resolveOrderConfirmation`), B's real undo registry, and the
 * real Wireframe store, so a mismatch between the three capsules shows up here
 * rather than in a live round.
 *
 * The properties AC-6/AC-7/AC-8 depend on, each with the defect world it rejects:
 *
 *   1. a `changing`/`destructive` order does NOT execute before the user confirms
 *      (the document is read BEFORE any click — a screenshot could show either);
 *   2. `confirmOrderExecution` executes exactly THAT invocation, and the ticker
 *      leaves `needs-confirmation`;
 *   3. cancelling executes nothing, consumes no grant, and says so in its OWN
 *      words (never the unknown-refusal sentence — G-505);
 *   4. an order the classifier cannot resolve is ASKED ABOUT when the app
 *      declares actions to name (Spec #3245 ST-2), and REFUSED fail-closed when
 *      there is nothing to answer with — an unknown app, an app declaring no
 *      actions, or the ungrounded composer;
 *   5. a `read` runs without a confirmation (and never prompts);
 *   6. exactly one action runs per selection;
 *   7. undo goes through the APP's own inverse and the document really reverts;
 *   8. a second execution attempt with no new click is refused (single use).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

import {
  ORDER_SKILL_NAME,
  cancelOrderExecution,
  confirmOrderExecution,
  dispatchOrderSelection,
  dispatchOrderSelections,
  executeOrderRun,
  haltOrderRun,
  resetOrderRunSelectionsForTests,
  undoOrderExecution,
  useOrderSkillDispatch,
  type OrderDispatchOptions,
  type OrderSkillSelection,
} from '../useOrderSkillDispatch';
import * as orderRunModule from '../orderRun';
import * as actionRiskModule from '../actionRisk';
import * as confirmGateModule from '../confirmGate';
import * as orderFlightModule from '../orderFlight';
import * as orderDispatchModule from '../orderDispatch';
import {
  orderObserveOnlyRefusedReply,
  orderRefusedUnknownReply,
} from '../orderReply';
import { runFingerprint, type OrderRunStep } from '../orderRun';
import { readOrderUndoRecords } from '../orderUndo';
import {
  hasLiveOrderGrant,
  mintOrderGrant,
  readOrderGrants,
  resetOrderGrantsForTests,
} from '../confirmGate';
import { buildOrderInvocation } from '../orderActions';
import { orderAskWhichActionReply, orderRunHaltedReply } from '../orderReply';
import { resetOrderSurfacesForTests } from '../actionRisk';
import { resetOrderUndoForTests } from '../orderUndo';
import {
  ORDER_FLIGHT_STATES,
  clearOrderFlight,
  readOrderConfirmationRequest,
  readOrderFlight,
  resetOrderFlightForTests,
} from '../orderFlight';
import { registerWireframeOrderSurface } from '../wireframeOrderSurface';
import { registerTerminalOrderSurface } from '../terminalOrderSurface';
import { resetOrderExecutorsForTests } from '../orderClassification';
import {
  hydrateCompanionBinding,
  resetCompanionBindingForTests,
} from '../../companion/companionBindingStore';
import {
  publishTerminalSelection,
  resetTerminalSelectionsForTests,
} from '../../../applications/terminal/boundSession';
import { resetTerminalOrderAuditForTests } from '../../../applications/terminal/orderAudit';
import { adapterBridge } from '../../utils/adapterBridge';
import { resetHostingWebviewIdForTests } from '../../window-system/windowIdentity';
import {
  resetPlacementForTests,
  placeFredo,
} from '../../placement/placementStore';
import { resetCompanionSpeechForTests } from '../../companion/companionSpeech';
import { resetCompanionComposerBridgeForTests } from '../../companion/composerBridge';
import { registerAppOpenReplyPusher } from '../../components/companion/skillBridge';
import {
  getSnapshot,
  dispatch as dispatchGoogle,  resetWireframeStoreForTests,
} from '../../../applications/wireframe/store/wireframeDocumentStore';
import {
  createShapeElementAtRect,
} from '../../../applications/wireframe/model/elements';
import {
  createNewWireframeDocument,
} from '../../../applications/wireframe/model/document';
import { hasOrderUndo } from '../orderUndo';
import { undoOrderExecution } from '../useOrderSkillDispatch';

let disposeSurface: (() => void) | null = null;

/**
 * The replies the dispatcher pushed through the shipped bridge (AC-1's visible
 * arm). Registered here so a row can assert the SENTENCE a refusal emits — the
 * whole point of AC-5 is that the displaced selection is *said*, and a row that
 * only counted document changes could not see a silent drop.
 */
let pushedReplies: string[] = [];
/**
 * The KIND of every pushed reply, index-aligned with `pushedReplies` (Spec #3245
 * ST-2): the ask must travel as `ambiguous`, never `success` — a happy beat on
 * "I'm not sure" would claim the order succeeded (D3).
 */
let pushedReplyKinds: string[] = [];
let unregisterPusher: (() => void) | null = null;

beforeEach(() => {
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetCompanionComposerBridgeForTests();
  resetWireframeStoreForTests();

  pushedReplies = [];
  pushedReplyKinds = [];
  unregisterPusher = registerAppOpenReplyPusher((reply) => {
    pushedReplies.push(reply.text);
    pushedReplyKinds.push(reply.kind);
  });

  // FIXTURE — NOT the integration. #3243 round 2 (D1) found that this row
  // registered the surface HERE while the PRODUCT registered it nowhere, so the
  // whole dispatch suite exercised a state no user could reach and stayed green
  // over a broken product. It is kept, because a dispatcher unit test legitimately
  // seeds its inputs, and it is LABELLED because the seeding is what hid the
  // missing wiring: the surface's real lifetime belongs to the Wireframe shell's
  // mount (`applications/wireframe/components/WireframeEditor.tsx`), and the row
  // that proves that (`applications/wireframe/__tests__/
  // orderSurfaceRegistration.test.tsx`) calls NO registration of its own.
  // Removing this call would only break these rows; removing the PRODUCTION call
  // is the defect these rows cannot see.
  disposeSurface = registerWireframeOrderSurface();
  // The default document is EMPTY, so seed a shape — every order action under
  // test needs one to act on. This is the fixture the shipped store's own suite
  // uses (`createShapeElementAtRect` + the `element.add` reducer), not a stub.
  const page = createNewWireframeDocument().page;
  const seedShape = createShapeElementAtRect({
    shape: 'rectangle',
    rect: { x: 40, y: 40, width: 120, height: 80 },
    page,
  });
  dispatchGoogle('element.add', { element: seedShape });
  seedShapeId = seedShape.id;

  // A placed session is the ordinary case; the ungrounded one is a test of its own.
  placeFredo('wireframe', 'Wireframe');
});

afterEach(() => {
  disposeSurface?.();
  disposeSurface = null;
  unregisterPusher?.();
  unregisterPusher = null;
  resetOrderGrantsForTests();
  resetOrderSurfacesForTests();
  resetOrderUndoForTests();
  resetOrderFlightForTests();
  resetPlacementForTests();
  resetCompanionSpeechForTests();
  resetCompanionComposerBridgeForTests();
  resetWireframeStoreForTests();
  vi.restoreAllMocks();
});

/** The id of the shape seeded in `beforeEach`. */
let seedShapeId = '';

/** Find the first shape element's id in the live document. */
function firstShapeId(): string {
  if (seedShapeId !== '') return seedShapeId;
  const { document } = getSnapshot();
  const shape = document.elements.find((element) => element.type === 'shape');
  if (shape === undefined) throw new Error('fixture has no shape');
  return shape.id;
}

/** The live fill of one element — the DOCUMENT read (never a registry claim). */
function fillOf(elementId: string): string | undefined {
  const { document } = getSnapshot();
  const element = document.elements.find((candidate) => candidate.id === elementId);
  return element !== undefined && element.type === 'shape' ? element.fill : undefined;
}

describe('the channel filter', () => {
  it('owns exactly the "order" skill name', () => {
    expect(ORDER_SKILL_NAME).toBe('order');
  });

  it('an empty selection is IGNORED, not refused (no other skill reaches here)', () => {
    // The hook filters by skill name before calling the dispatcher; a null here is
    // the defensive shape, and it must not push a reply for somebody else's skill.
    const outcome = dispatchOrderSelection(null);
    expect(outcome.kind).toBe('ignored');
    expect(readOrderFlight()).toBeNull();
  });
});

describe('AC-7 — a change never executes before the user confirms', () => {
  it('a `changing` order stops at needs-confirmation and does NOT touch the document', () => {
    const elementId = firstShapeId();
    const before = fillOf(elementId);
    expect(before).not.toBeUndefined();

    const outcome = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });

    expect(outcome.kind).toBe('needs-confirmation');
    // The DOCUMENT read is the proof of ordering: a confirmation that arrived
    // after the change would look the same on screen.
    expect(fillOf(elementId)).toBe(before);
    expect(readOrderFlight()?.state).toBe('needs-confirmation');
  });

  it('a `destructive` order stops at needs-confirmation too', () => {
    const elementId = firstShapeId();
    const { document: before } = getSnapshot();

    const outcome = dispatchOrderSelection({
      action: 'wireframe.element.delete',
      arguments: { elementId },
    });

    expect(outcome.kind).toBe('needs-confirmation');
    expect(getSnapshot().document.elements).toHaveLength(before.elements.length);
  });

  it('the confirmation carries the invocation the user is deciding about', () => {
    const elementId = firstShapeId();
    const outcome = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });
    if (outcome.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    expect(outcome.invocation.actionId).toBe('');
    expect(outcome.invocation.appId).toBe('wireframe');
    // The classification is the REGISTRY's, never the model's — carried BY the run's
    // step (Spec #3433: the run's identity is the reserved blank lane; its steps
    // hold the actions).
    const request = readOrderConfirmationRequest();
    expect(request?.run?.steps[0]?.actionId).toBe('wireframe.element.fill');
    expect(request?.run?.steps[0]?.risk).toBe('changing');
    expect(request?.run?.steps[0]?.undoable).toBe(true);
  });

  it('a model-supplied confirmation-shaped argument does NOT short-circuit the gate', () => {
    const elementId = firstShapeId();
    const before = fillOf(elementId);

    for (const key of ['confirmed', 'approved', 'grant']) {
      const outcome = dispatchOrderSelection({
        action: 'wireframe.element.fill',
        arguments: { elementId, fill: 'accent', [key]: 'true' },
      });
      expect(outcome.kind, `the "${key}" key must not authorise`).toBe('needs-confirmation');
      expect(fillOf(elementId)).toBe(before);
    }
  });
});

describe('AC-7 — the user confirm is the only way in, and it runs THAT invocation', () => {
  it('confirm executes the named element and only it', () => {
    const elementId = firstShapeId();
    const otherShape = getSnapshot().document.elements.filter(
      (element) => element.type === 'shape' && element.id !== elementId,
    )[0];
    const otherBefore = otherShape?.type === 'shape' ? otherShape.fill : undefined;

    const asked = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');

    const done = confirmOrderExecution(asked.invocation, 'Wireframe');

    expect(done.kind).toBe('performed');
    expect(fillOf(elementId)).toBe('accent');
    if (otherShape !== undefined) {
      expect(fillOf(otherShape.id)).toBe(otherBefore);
    }
    expect(readOrderFlight()?.state).toBe('done');
  });

  it('the settle sentence names the ACTION and the APP', () => {
    const elementId = firstShapeId();
    const asked = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    const done = confirmOrderExecution(asked.invocation, 'Wireframe');
    if (done.kind !== 'performed') throw new Error('expected a perform');

    expect(done.text).toContain('Wireframe');
    expect(done.text).toContain('Fill element');
    // The ticker carries the SAME sentence (one copy source, no surface re-typing).
    expect(readOrderFlight()?.text).toBe(done.text);
  });

  it('a second execution attempt with no new click is REFUSED (single use)', () => {
    const elementId = firstShapeId();
    const asked = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    confirmOrderExecution(asked.invocation, 'Wireframe');
    expect(fillOf(elementId)).toBe('accent');

    // No new click: the grant was consumed, so the SAME invocation must not run.
    // (Re-dispatch re-runs the gate, which finds no live grant.)
    const again = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'status' },
    });
    expect(again.kind).toBe('needs-confirmation');
    // The document still holds the FIRST change — the second never ran.
    expect(fillOf(elementId)).toBe('accent');
  });
});

describe('R-6c — cancelling says so in its OWN words', () => {
  it('cancel executes nothing, consumes no grant, and does not borrow the refusal copy', () => {
    const elementId = firstShapeId();
    const before = fillOf(elementId);
    const asked = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');

    const cancelled = cancelOrderExecution('Wireframe', 'Fill element');

    expect(cancelled.kind).toBe('refused');
    // Nothing ran.
    expect(fillOf(elementId)).toBe(before);
    // The subject is the USER's decision, never a fault (G-505): the sentence must
    // NOT contain the unknown-refusal wording.
    expect(cancelled.text).not.toContain("can't carry out");
    expect(cancelled.text).not.toContain('couldn');
    expect(cancelled.text.toLowerCase()).toContain('cancel');
  });
});

describe('R-6d — fail closed', () => {
  it('an unregistered action id ASKS instead of guessing — and is NEVER executed (F-C8)', () => {
    // RE-CUT (Spec #3245 ST-2, pin 1): this row used to read "REFUSED". The app
    // is placed and declares four actions, so the honest answer is a QUESTION
    // naming them, not the blanket refusal. What survives verbatim is the
    // central claim: the miss executed nothing.
    const documentBefore = getSnapshot().document;
    const grantsBefore = readOrderGrants().length;

    const outcome = dispatchOrderSelection({
      action: 'wireframe.nonexistent',
      arguments: {},
    });

    expect(outcome.kind).toBe('ask');
    if (outcome.kind !== 'ask') throw new Error('expected an ask');
    const question = outcome.question;
    // The ONE copy source's output over the app's declared labels, in order
    // (Spec #3467: the Wireframe surface now declares fourteen actions).
    expect(question).toBe(
      orderAskWhichActionReply('Wireframe', [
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
      ]),
    );
    expect(question.startsWith("I'm not sure which action you mean in Wireframe.")).toBe(true);
    expect(question.endsWith('?')).toBe(true);
    // The join rule's cap: three labels then "(and 11 more)" — never fourteen.
    expect(question).toContain('(and 11 more)');
    expect(question).not.toContain('Create a new document');
    // …and it is not the refusal: the user can tell the two apart by words.
    expect(question).not.toContain("can't carry out");
    expect(question).not.toContain("I couldn't find");

    // EXECUTED NOTHING: the document is the SAME object, not merely equal.
    expect(getSnapshot().document).toBe(documentBefore);
    // …no grant minted, none consumed…
    expect(readOrderGrants()).toHaveLength(grantsBefore);
    const invocation = buildOrderInvocation('wireframe', 'wireframe.nonexistent');
    if (invocation === null) throw new Error('fixture could not build the miss');
    expect(hasLiveOrderGrant(invocation.fingerprint)).toBe(false);
    // …no confirmation published…
    expect(readOrderConfirmationRequest()).toBeNull();

    // The flight tells the truth on the ticker: `needs-clarification` carrying
    // the SAME string (one datum, two surfaces). An empty text would render the
    // `Working in <App>…` fallback while Fredo waits (D4), so it is asserted
    // non-empty AND not that sentence.
    const flight = readOrderFlight();
    expect(flight?.state).toBe('needs-clarification');
    expect(flight?.text).toBe(question);
    expect(flight?.text).not.toBe('');
    expect(flight?.text).not.toBe('Working in Wireframe\u2026');

    // ONE reply, pushed as `ambiguous` — never `success` (D3).
    expect(pushedReplies).toHaveLength(1);
    expect(pushedReplies[0]).toBe(question);
    expect(pushedReplyKinds).toEqual(['ambiguous']);
  });

  it('an ask does not spend a LIVE grant minted for a DIFFERENT invocation (F-C8 edge)', () => {
    const other = buildOrderInvocation('wireframe', 'wireframe.element.fill', {
      elementId: firstShapeId(),
      fill: 'accent',
    });
    if (other === null) throw new Error('fixture could not build the other invocation');
    mintOrderGrant(other.fingerprint);
    expect(hasLiveOrderGrant(other.fingerprint)).toBe(true);

    const outcome = dispatchOrderSelection({ action: 'wireframe.nonexistent', arguments: {} });

    expect(outcome.kind).toBe('ask');
    // The unrelated grant is still live: the ask consumes nothing.
    expect(hasLiveOrderGrant(other.fingerprint)).toBe(true);
    expect(readOrderGrants()).toHaveLength(1);
  });

  it('an app declaring NO actions still REFUSES, with no question mark (F-C11)', () => {
    placeFredo('mission-monitor', 'Mission Monitor');
    const documentBefore = getSnapshot().document;
    const outcome = dispatchOrderSelection({ action: 'wireframe.element.fill', arguments: {} });
    expect(outcome.kind).toBe('refused');
    if (outcome.kind === 'refused') {
      // A question with zero answerable options is the defect (R-2a).
      expect(outcome.text).not.toContain('?');
      expect(outcome.text).toContain("can't carry out");
    }
    expect(readOrderFlight()?.state).toBe('refused');
    expect(getSnapshot().document).toBe(documentBefore);
  });

  it('the UNGROUNDED composer refuses by name rather than narrating prose', () => {
    resetPlacementForTests();
    const outcome = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId: 'x', fill: 'accent' },
    });
    expect(outcome.kind).toBe('refused');
    if (outcome.kind === 'refused') {
      // The refusal names the missing app rather than inventing a target.
      expect(outcome.text.length).toBeGreaterThan(0);
      expect(outcome.text).not.toContain("I couldn't find");
    }
  });

  it('an app that declares no order surface is refused', () => {
    placeFredo('mission-monitor', 'Mission Monitor');
    const outcome = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId: 'x', fill: 'accent' },
    });
    expect(outcome.kind).toBe('refused');
  });
});

describe('a `read` runs without a confirmation', () => {
  it('never prompts and settles done', () => {
    const outcome = dispatchOrderSelection({
      action: 'wireframe.selection.describe',
      arguments: {},
    });
    expect(outcome.kind).toBe('performed');
    expect(readOrderFlight()?.state).toBe('done');
  });
});

describe('AC-8 — undo goes through the APP’s own inverse', () => {
  it('the document really reverts (not just a registry claim)', () => {
    const elementId = firstShapeId();
    const before = fillOf(elementId);

    const asked = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });
    if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    confirmOrderExecution(asked.invocation, 'Wireframe');
    expect(fillOf(elementId)).toBe('accent');
    expect(fillOf(elementId)).not.toBe(before);

    const undone = undoOrderExecution('Wireframe');
    expect(undone.kind).toBe('performed');
    // The DOCUMENT read is the assertion: a store-only check would pass while
    // nothing changed.
    expect(fillOf(elementId)).toBe(before);
  });

  it('an undoable settle registers a record; an irreversible one does NOT', () => {
    const elementId = firstShapeId();
    const undoable = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });
    if (undoable.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    confirmOrderExecution(undoable.invocation, 'Wireframe');
    expect(canUndo()).toBe(true);

    resetOrderUndoForTests();
    const irreversible = dispatchOrderSelection({
      action: 'wireframe.document.new',
      arguments: {},
    });
    if (irreversible.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
    // The consequence was warned about pre-run (the dialog's arm), and NO record is
    // registered because there is nothing to revert.
    confirmOrderExecution(irreversible.invocation, 'Wireframe');
    expect(canUndo()).toBe(false);
  });

  it('undo with an empty registry says so and never claims an undo', () => {
    resetOrderUndoForTests();
    const undone = undoOrderExecution('Wireframe');
    expect(undone.kind).toBe('refused');
    if (undone.kind === 'refused') {
      expect(undone.text.toLowerCase()).toContain('nothing');
    }
  });
});

/** Local import so the suite's helper stays next to its only use. */
function canUndo(): boolean {
  return hasOrderUndo();
}

describe('the flight records the SUBMIT-time app and the published state vocabulary', () => {
  it('a refused order still creates a record (the ticker is created at submit)', () => {
    dispatchOrderSelection({ action: 'wireframe.nonexistent', arguments: {} });
    const flight = readOrderFlight();
    expect(flight).not.toBeNull();
    expect(flight?.appId).toBe('wireframe');
    expect(flight?.appName).toBe('Wireframe');
  });

  it('every recorded state is a member of the published vocabulary', () => {
    dispatchOrderSelection({ action: 'wireframe.selection.describe', arguments: {} });
    const state = readOrderFlight()?.state;
    expect(state).toBeDefined();
    expect(ORDER_FLIGHT_STATES).toContain(state as never);
  });
});

/* ------------------------------------------------------------------------- */
/* AC-5 / R-5b — a run's steps in order, and the single-selection control      */
/* ------------------------------------------------------------------------- */

/** The superseded-sentence discriminator: the app AND "not carried out". */
function supersededReplies(): string[] {
  return pushedReplies.filter((text) => text.includes('not carried out'));
}

describe('R-5b — lookup-then-act still runs BOTH legs, in order (F-22 MUST stay green)', () => {
  it('`read` then `changing` both run: the read executes and the act reaches its dialog', () => {
    // THE green-green control for AC-5. A run written as "first selection wins,
    // refuse the rest" would refuse this pair and redden F-22 — the naive fix the
    // plan warns about, and the reason a run's steps are all admitted.
    const elementId = firstShapeId();
    const before = fillOf(elementId);

    const read = dispatchOrderSelection({ action: 'wireframe.selection.describe', arguments: {} });
    const act = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });

    // The lookup RAN (not refused).
    expect(read.kind).toBe('performed');
    // The act still goes through the UNCHANGED gate — the user's confirm is still
    // required. Its identity is the RUN's (the reserved blank lane), and the
    // action lives on the run's step.
    expect(act.kind).toBe('needs-confirmation');
    const request = readOrderConfirmationRequest();
    expect(request?.invocation.actionId).toBe('');
    expect(request?.run?.steps[0]?.actionId).toBe('wireframe.element.fill');
    // Nothing executed, so the document is untouched by either leg yet.
    expect(fillOf(elementId)).toBe(before);

    // NO refusal was emitted: the pair is lawful.
    expect(supersededReplies()).toHaveLength(0);
    expect(pushedReplies.filter((text) => text.includes("can't carry out"))).toHaveLength(0);
  });
});

describe('THE GREEN-GREEN CONTROL — a single selection emits NO refusal', () => {
  it('a lone `changing` selection: one needs-confirmation reply, zero supersede copy', () => {
    // The control the whole run owes: with ONE selection the behaviour must be
    // byte-equivalent to the pre-run dispatcher. Every existing row in this suite
    // is the wider version of this same control.
    const elementId = firstShapeId();

    const outcome = dispatchOrderSelection({
      action: 'wireframe.element.fill',
      arguments: { elementId, fill: 'accent' },
    });

    expect(outcome.kind).toBe('needs-confirmation');
    expect(pushedReplies).toHaveLength(1);
    expect(pushedReplies[0]).toContain('Needs your confirmation');
    expect(pushedReplies[0]).toContain('Fill element');
    expect(pushedReplies[0]).toContain('Wireframe');
    expect(supersededReplies()).toHaveLength(0);
  });

  it('a lone `read` selection: one done, zero refusals', () => {
    const outcome = dispatchOrderSelection({
      action: 'wireframe.selection.describe',
      arguments: {},
    });

    expect(outcome.kind).toBe('performed');
    expect(pushedReplies).toHaveLength(1);
    expect(supersededReplies()).toHaveLength(0);
  });

  it('a direct call with NO turn open is its own ONE-step run (the lever path)', () => {
    // What every pre-existing row in this suite does: a lever dispatch with no
    // accumulation open is one step, and it must not need a turn to behave
    // correctly.
    const outcome = dispatchOrderSelection({
      action: 'wireframe.selection.describe',
      arguments: {},
    });
    expect(outcome.kind).toBe('performed');
    expect(supersededReplies()).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------------- */
/* Spec #3295 ST-6 — the bound target, the async arm and the audit calls       */
/* ------------------------------------------------------------------------- */

describe('Spec #3295 ST-6 — Terminal: the bound target, the pending arm and the record', () => {
  const RESOLVED_SESSION = 'sess-aaaa-bbbb-cccc-dddd';
  const UNESTABLISHED = 'Nothing was typed - Fredo has no terminal to type into.';
  const ABSENT = 'Nothing was typed - that terminal has no session open.';
  const WEBVIEW_UNREACHABLE = 'Nothing was typed - that terminal is open in its own window.';
  const TARGET_CHANGED = 'Nothing was typed - the terminal changed since I showed you the text.';
  const PAYLOAD_REJECTED = 'Nothing was typed - there was no text to send.';
  const AUDIT_UNAVAILABLE = 'Nothing was typed - I could not record the run, so I did not type it.';
  const PTY_UNREACHABLE = 'Nothing was typed - that terminal session has closed.';
  const SETTLE_LOST = 'I lost track of the run - check the terminal before retrying.';

  interface Call {
    readonly command: string;
    readonly args?: Record<string, unknown>;
  }

  let calls: Call[] = [];
  let insertCount = 1;
  let updateCount = 1;
  let writeError: Error | null = null;
  /**
   * Spec #3421 ST-3 — the READ's IPC surface: the retained buffer `get_pty_buffer`
   * answers with (`unknown`, so a non-array "transport absence" leg is expressible)
   * and the rejection the unknown-session arm raises. Both are the suite's seam:
   * production supplies a real PTY buffer, the fixture supplies these.
   */
  let ptyBuffer: unknown = [];
  let ptyReject: Error | null = null;
  let holdWrite: Promise<void> | null = null;
  let releaseWrite: (() => void) | null = null;
  let disposeTerminal: (() => void) | null = null;

  beforeEach(() => {
    calls = [];
    insertCount = 1;
    updateCount = 1;
    writeError = null;
    ptyBuffer = [];
    ptyReject = null;
    holdWrite = null;
    releaseWrite = null;
    resetCompanionBindingForTests();
    resetTerminalSelectionsForTests();
    resetTerminalOrderAuditForTests();
    resetHostingWebviewIdForTests();
    adapterBridge.setWindowLabel(() => 'main');
    // The terminal's REAL surface + executor census, registered as its mount does.
    disposeTerminal = registerTerminalOrderSurface();
    placeFredo('terminal', 'Terminal');
    adapterBridge.setInvoke((async (command: string, args?: Record<string, unknown>) => {
      calls.push({ command, args });
      switch (command) {
        case 'application_store_insert':
          return insertCount;
        case 'application_store_update':
          return updateCount;
        case 'write_pty_input':
          if (holdWrite !== null) await holdWrite;
          if (writeError !== null) throw writeError;
          return undefined;
        case 'get_pty_buffer':
          // Spec #3421 ST-3 — the read's ONE IPC call. A rejection is the shipped
          // `Unknown session: …`; a non-array answer stands in for a transport
          // absence (no command answered).
          if (ptyReject !== null) throw ptyReject;
          return ptyBuffer;
        default:
          return undefined;
      }
    }) as never);
  });

  afterEach(() => {
    disposeTerminal?.();
    disposeTerminal = null;
    adapterBridge.setInvoke(undefined as never);
    adapterBridge.setWindowLabel(undefined);
    resetCompanionBindingForTests();
    resetTerminalSelectionsForTests();
    resetTerminalOrderAuditForTests();
    resetHostingWebviewIdForTests();
    resetOrderExecutorsForTests();
    vi.restoreAllMocks();
  });

  function writes(): Array<Record<string, unknown> | undefined> {
    return calls.filter((call) => call.command === 'write_pty_input').map((call) => call.args);
  }

  function inserts(): Array<Record<string, unknown>> {
    return calls
      .filter((call) => call.command === 'application_store_insert')
      .map((call) => (call.args?.rows as Array<Record<string, unknown>>)[0]);
  }

  function updates(): Array<Record<string, unknown> | undefined> {
    return calls
      .filter((call) => call.command === 'application_store_update')
      .map((call) => call.args);
  }

  function dispatchTerminal(text?: string, extra: Record<string, string> = {}) {
    const args: Record<string, string> = { ...extra };
    if (text !== undefined) args.text = text;
    return dispatchOrderSelection({ action: 'terminal.run_command', arguments: args });
  }

  /** Bind Fredo to this webview's terminal and publish the session it shows. */
  function bindHere(sessionId: string | null): void {
    hydrateCompanionBinding({ appId: 'terminal', hostingId: 'main' });
    publishTerminalSelection('main', sessionId);
  }

  /** The pre-invocation refusal's durable row (written asynchronously, never awaited by the dispatch). */
  async function awaitRefusalRow(reason: string): Promise<void> {
    await waitFor(() => expect(updates().length).toBeGreaterThan(0));
    expect(updates()[updates().length - 1]?.setCols).toEqual({ outcome: 'refused', reason });
  }

  describe('AC4 — a target that cannot be resolved refuses with ZERO bytes and a record', () => {
    it('no binding at all ⇒ `unestablished`', async () => {
      const outcome = dispatchTerminal('echo hi');
      expect(outcome.kind).toBe('refused');
      if (outcome.kind === 'refused') expect(outcome.text).toBe(UNESTABLISHED);
      expect(writes()).toHaveLength(0);
      expect(readOrderFlight()?.state).toBe('refused');
      await awaitRefusalRow('unestablished');
    });

    it('a binding to ANOTHER application ⇒ `unestablished`', async () => {
      hydrateCompanionBinding({ appId: 'wireframe', hostingId: 'main' });
      const outcome = dispatchTerminal('echo hi');
      if (outcome.kind !== 'refused') throw new Error('expected a refusal');
      expect(outcome.text).toBe(UNESTABLISHED);
      expect(writes()).toHaveLength(0);
      await awaitRefusalRow('unestablished');
    });

    it('the terminal in ANOTHER webview ⇒ `unreachable` (the webview sentence, not the PTY one)', async () => {
      hydrateCompanionBinding({ appId: 'terminal', hostingId: 'terminal' });
      const outcome = dispatchTerminal('echo hi');
      if (outcome.kind !== 'refused') throw new Error('expected a refusal');
      expect(outcome.text).toBe(WEBVIEW_UNREACHABLE);
      // The two `unreachable` conditions never share a sentence.
      expect(outcome.text).not.toBe(PTY_UNREACHABLE);
      expect(writes()).toHaveLength(0);
      await awaitRefusalRow('unreachable');
    });

    it('bound here but NO terminal surface mounted ⇒ `unestablished` (never `absent`)', async () => {
      hydrateCompanionBinding({ appId: 'terminal', hostingId: 'main' });
      const outcome = dispatchTerminal('echo hi');
      if (outcome.kind !== 'refused') throw new Error('expected a refusal');
      expect(outcome.text).toBe(UNESTABLISHED);
      expect(writes()).toHaveLength(0);
      await awaitRefusalRow('unestablished');
    });

    it('bound here with NO live session ⇒ `absent`, and the durable row records the reason', async () => {
      bindHere(null);
      const outcome = dispatchTerminal('echo hi');
      if (outcome.kind !== 'refused') throw new Error('expected a refusal');
      expect(outcome.text).toBe(ABSENT);
      // Every zero-byte sentence begins with the ONE prefix.
      expect(outcome.text.startsWith('Nothing was typed - ')).toBe(true);
      expect(writes()).toHaveLength(0);

      // The pre-invocation refusal leaves a durable row: `refused`, the token, the
      // model's text and the unresolved session ('' — never a guessed id).
      await awaitRefusalRow('absent');
      const row = inserts()[0];
      expect(row).toMatchObject({
        session_id: '',
        command_text: 'echo hi\r',
        action_id: 'terminal.run_command',
        reason: 'absent',
      });
    });
  });

  describe('the pending arm — the ONE async outcome', () => {
    it('confirm starts the write, keeps the flight `running`, then settles done with the shipped sentence', async () => {
      bindHere(RESOLVED_SESSION);
      // A model-named session must never survive: it is overwritten from the resolver.
      const asked = dispatchTerminal('echo FREDO-W3295', { sessionId: 'model-named-session' });
      if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
      // Spec #3433 — the decision's identity is the RUN's (the reserved blank
      // action-id lane), so the args are read on the run's STEP: that is where the
      // resolver's overwrite is observable.
      expect(readOrderConfirmationRequest()?.run?.steps[0]?.args.sessionId).toBe(
        RESOLVED_SESSION,
      );

      const confirmed = confirmOrderExecution(asked.invocation, 'Terminal');
      // The arm reports IN FLIGHT, and the flight is not settled by the return.
      expect(confirmed.kind).toBe('pending');
      expect(readOrderFlight()?.state).toBe('running');

      await waitFor(() => expect(readOrderFlight()?.state).toBe('done'));
      // Exactly ONE reply, in the shipped formatter's words.
      expect(pushedReplies[pushedReplies.length - 1]).toBe('Done - Command text in Terminal');
      // The write carried the payload verbatim + the submit byte, to the RESOLVED
      // session (never the model's id).
      expect(writes()).toEqual([
        { sessionId: RESOLVED_SESSION, data: 'echo FREDO-W3295\r' },
      ]);
      // The durable row settles ACCEPTED with the exact bytes.
      await waitFor(() => expect(updates()).toHaveLength(1));
      expect(updates()[0]?.setCols).toEqual({ outcome: 'accepted', reason: '' });
      expect(inserts()[0]).toMatchObject({
        session_id: RESOLVED_SESSION,
        command_text: 'echo FREDO-W3295\r',
        outcome: 'pending',
      });
    });

    it('the PTY rejects the write ⇒ `failed` + the dead-PTY sentence (never the webview one)', async () => {
      bindHere(RESOLVED_SESSION);
      writeError = new Error(`Unknown session: ${RESOLVED_SESSION}`);
      const asked = dispatchTerminal('echo hi');
      if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
      confirmOrderExecution(asked.invocation, 'Terminal');

      await waitFor(() => expect(readOrderFlight()?.state).toBe('failed'));
      expect(pushedReplies[pushedReplies.length - 1]).toBe(PTY_UNREACHABLE);
      await waitFor(() => expect(updates()).toHaveLength(1));
      expect(updates()[0]?.setCols).toEqual({ outcome: 'refused', reason: 'unreachable' });
    });

    it('a failed audit insert ⇒ `refused` + audit sentence, and ZERO bytes written', async () => {
      bindHere(RESOLVED_SESSION);
      insertCount = 0;
      const asked = dispatchTerminal('echo hi');
      if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
      confirmOrderExecution(asked.invocation, 'Terminal');

      await waitFor(() => expect(readOrderFlight()?.state).toBe('refused'));
      expect(pushedReplies[pushedReplies.length - 1]).toBe(AUDIT_UNAVAILABLE);
      // The count was not one, so the run must not touch the PTY.
      expect(writes()).toHaveLength(0);
    });

    it('a lost settle ⇒ `failed` + the settle-lost sentence (it does NOT claim nothing ran)', async () => {
      bindHere(RESOLVED_SESSION);
      updateCount = 0;
      const asked = dispatchTerminal('echo hi');
      if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
      confirmOrderExecution(asked.invocation, 'Terminal');

      await waitFor(() => expect(readOrderFlight()?.state).toBe('failed'));
      const sentence = pushedReplies[pushedReplies.length - 1];
      // Spec #3433 — a faulted settle is a step that FAILED, so the run HALTS and
      // the ONE sentence is the run-halt family's, read through its formatter (the
      // retired single-action settle arm's sentence is no longer on this path).
      expect(sentence).toBe(orderRunHaltedReply('Terminal', 'Command text', ''));
      // The write DID happen — a zero-byte sentence here would be a lie.
      expect(writes()).toHaveLength(1);
      expect(sentence.startsWith('Nothing was typed')).toBe(false);
    });

    it('a LATE settle still pushes its sentence when the flight record is gone', async () => {
      bindHere(RESOLVED_SESSION);
      holdWrite = new Promise<void>((resolve) => {
        releaseWrite = resolve;
      });
      const asked = dispatchTerminal('echo hi');
      if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
      confirmOrderExecution(asked.invocation, 'Terminal');

      // The placement moved on while the write was in flight: the record is gone.
      clearOrderFlight();
      expect(readOrderFlight()).toBeNull();

      releaseWrite?.();
      await waitFor(() =>
        expect(pushedReplies).toContain('Done - Command text in Terminal'),
      );
      // A destructive action that reports nothing is the silent failure this slice
      // exists to prevent — the sentence is pushed even with no ticker to read.
      expect(readOrderFlight()).toBeNull();
    });

    it('a target-changed settle names the move, not a dead PTY', async () => {
      bindHere(RESOLVED_SESSION);
      const asked = dispatchTerminal('echo hi');
      if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
      // The user leaves after confirming: the executor re-resolves and refuses.
      publishTerminalSelection('main', null);
      confirmOrderExecution(asked.invocation, 'Terminal');

      await waitFor(() => expect(readOrderFlight()?.state).toBe('refused'));
      expect(pushedReplies[pushedReplies.length - 1]).toBe(TARGET_CHANGED);
      expect(writes()).toHaveLength(0);
      await waitFor(() => expect(updates()).toHaveLength(1));
      expect(updates()[0]?.setCols).toEqual({ outcome: 'refused', reason: 'target-changed' });
    });
  });

  /* ----------------------------------------------------------------------- */
  /* Spec #3421 ST-3 — the dispatcher's THREE widenings                       */
  /*                                                                          */
  /* Three sites keyed on the WRITE's id alone and each would silently        */
  /* swallow the read. They are one change because a partial landing leaves   */
  /* the read reachable-but-inert — declared, classified, census-covered and  */
  /* still useless to the user (G-525). Each widening gets its own failing    */
  /* observation below, because the three fail with DIFFERENT readings:       */
  /*                                                                          */
  /*   widening 1 — the bound-target key: an unwidened step leaves sessionId  */
  /*                ABSENT, so the read runs against `''` and answers the      */
  /*                `unreadable` sentence while a live bound session exists;   */
  /*   widening 2 — the executor adapter: an unwidened adapter returns        */
  /*                `{status:'failed'}` on the SYNCHRONOUS arm, which reads    */
  /*                "I can't carry out that order in Terminal yet." — and a    */
  /*                widened adapter with an UNMAPPED token reads "I lost       */
  /*                track of the run …" instead;                            */
  /*   widening 3 — the performed settle: dropping `settled.text` renders     */
  /*                "Done - Terminal output in Terminal" and no tail at all.   */
  /* ----------------------------------------------------------------------- */

  describe('Spec #3421 ST-3 — the READ is bound, dispatched and rendered (three widenings)', () => {
    const READ = 'terminal.read_output';
    const READ_UNESTABLISHED = 'Nothing was read - Fredo is not pointed at a terminal.';
    const READ_ABSENT = 'Nothing was read - that terminal has no session open.';
    const READ_WEBVIEW = 'Nothing was read - that terminal is open in its own window.';
    const READ_UNREADABLE = 'Nothing was read - that terminal session is no longer there.';
    /** Widening 2's PRE-FIX reading: the synchronous `{status:'failed'}` arm. */
    const CANNOT_CARRY_OUT = "I can't carry out that order in Terminal yet.";

    /** The ASCII bytes of a string — the retained buffer, as `get_pty_buffer` answers. */
    function bytesOf(text: string): number[] {
      return Array.from({ length: text.length }, (_, index) => text.charCodeAt(index));
    }

    function dispatchRead(extra: Record<string, string> = {}) {
      return dispatchOrderSelection({ action: READ, arguments: { ...extra } });
    }

    /** Every `get_pty_buffer` invocation this dispatch issued (the seam count). */
    function reads(): Array<Record<string, unknown> | undefined> {
      return calls.filter((call) => call.command === 'get_pty_buffer').map((call) => call.args);
    }

    it('widening 2 + 3 — the read EXECUTES and its sentence IS the flight/bubble/speech text (F-49, F-58)', async () => {
      bindHere(RESOLVED_SESSION);
      const tail = 'FREDO-TAIL-3421';
      ptyBuffer = bytesOf(tail);
      const expected = `Read ${tail.length} bytes of session ${RESOLVED_SESSION}.\nFREDO-TAIL-3421`;

      const outcome = dispatchRead();
      // The read is async IPC, so the honest synchronous answer is "in flight".
      expect(outcome.kind).toBe('pending');
      expect(readOrderFlight()?.state).toBe('running');

      await waitFor(() => expect(readOrderFlight()?.state).toBe('done'));

      // ONE datum: the ticker's text and the bubble/live-region/speech text are the
      // SAME string, and it is the copy module's sentence — the dispatcher composes
      // none of it.
      expect(pushedReplies[pushedReplies.length - 1]).toBe(expected);
      expect(readOrderFlight()?.text).toBe(expected);

      // The two DEFECT readings this row rejects, as different strings.
      expect(pushedReplies[pushedReplies.length - 1]).not.toBe(CANNOT_CARRY_OUT);
      expect(pushedReplies[pushedReplies.length - 1]).not.toBe(SETTLE_LOST);

      // It really read the bound session — one invocation, and no order-run row.
      expect(reads()).toHaveLength(1);
      expect(reads()[0]?.sessionId).toBe(RESOLVED_SESSION);
      expect(inserts()).toHaveLength(0);
      expect(updates()).toHaveLength(0);
    });

    it('widening 2 — a zero-byte buffer is the FINDING sentence, never a refusal (R-3a)', async () => {
      bindHere(RESOLVED_SESSION);
      ptyBuffer = [];
      dispatchRead();

      await waitFor(() => expect(readOrderFlight()?.state).toBe('done'));
      expect(pushedReplies[pushedReplies.length - 1]).toBe(
        `Read 0 bytes of session ${RESOLVED_SESSION} - there is no output in it yet.`,
      );
      expect(pushedReplies[pushedReplies.length - 1].startsWith('Nothing was read')).toBe(false);
    });

    it('widening 1 — every non-`present` target refuses in the READ words and reads NOTHING (F-50)', async () => {
      // (a) no binding at all.
      let outcome = dispatchRead();
      if (outcome.kind !== 'refused') throw new Error('expected a refusal');
      expect(outcome.text).toBe(READ_UNESTABLISHED);

      // (b) bound here, but no LIVE session published (the resolved `absent`).
      bindHere(null);
      outcome = dispatchRead();
      if (outcome.kind !== 'refused') throw new Error('expected a refusal');
      expect(outcome.text).toBe(READ_ABSENT);

      // (c) the terminal lives in ANOTHER webview — the resolver's boundary reading.
      hydrateCompanionBinding({ appId: 'terminal', hostingId: 'terminal' });
      outcome = dispatchRead();
      if (outcome.kind !== 'refused') throw new Error('expected a refusal');
      expect(outcome.text).toBe(READ_WEBVIEW);

      // Every leg: the READ family (never the write's `Nothing was typed - `), a
      // refused flight, and — the reading that matters — ZERO reads and ZERO rows.
      // A read never mutates the buffer, so a buffer diff could not discriminate;
      // the invocation count does.
      await waitFor(() => expect(readOrderFlight()?.state).toBe('refused'));
      expect(reads()).toHaveLength(0);
      expect(inserts()).toHaveLength(0);
      expect(updates()).toHaveLength(0);
      expect(READ_UNESTABLISHED.startsWith('Nothing was typed')).toBe(false);

      // The four read sentences are pairwise distinct — one condition, one sentence.
      expect(new Set([READ_UNESTABLISHED, READ_ABSENT, READ_WEBVIEW, READ_UNREADABLE]).size).toBe(4);
    });

    it('widening 1 — a model-supplied sessionId is OVERWRITTEN by the resolver (F-61 / AC-2)', async () => {
      bindHere(RESOLVED_SESSION);
      ptyBuffer = bytesOf('ok\n');

      dispatchRead({ sessionId: 'model-named-session' });
      await waitFor(() => expect(readOrderFlight()?.state).toBe('done'));

      // The command was addressed to the BOUND session, never the model's.
      expect(reads()[0]?.sessionId).toBe(RESOLVED_SESSION);
      expect(pushedReplies[pushedReplies.length - 1]).toContain(RESOLVED_SESSION);
      expect(pushedReplies[pushedReplies.length - 1]).not.toContain('model-named-session');
    });

    it('widening 2 — a rejected read is the typed `unreadable` sentence, never the lost-track one (F-57)', async () => {
      bindHere(RESOLVED_SESSION);
      ptyReject = new Error(`Unknown session: ${RESOLVED_SESSION}`);

      dispatchRead();
      await waitFor(() => expect(readOrderFlight()?.state).toBe('failed'));

      expect(pushedReplies[pushedReplies.length - 1]).toBe(READ_UNREADABLE);
      // The unmapped-token reading (the DEFECT), asserted ABSENT.
      expect(pushedReplies[pushedReplies.length - 1]).not.toBe(SETTLE_LOST);
      expect(pushedReplies[pushedReplies.length - 1]).not.toBe(CANNOT_CARRY_OUT);
      // "no output" wording for a transport fault would claim bytes that were never read.
      expect(pushedReplies[pushedReplies.length - 1]).not.toContain('Read ');
      expect(inserts()).toHaveLength(0);
      expect(updates()).toHaveLength(0);
    });

    it('widening 2 — a non-array answer is a transport ABSENCE, not a successful zero read', async () => {
      bindHere(RESOLVED_SESSION);
      // No command answered (a dev-mode bridge): that is a fault, not a session
      // that held nothing — collapsing it into "Read 0 bytes" would be a lie.
      ptyBuffer = undefined;

      dispatchRead();
      await waitFor(() => expect(readOrderFlight()?.state).toBe('failed'));
      expect(pushedReplies[pushedReplies.length - 1]).toBe(READ_UNREADABLE);
      expect(pushedReplies[pushedReplies.length - 1]).not.toContain('Read 0 bytes');
    });

    it('widening 3 is SCOPED — the write and `wireframe.selection.describe` keep their shipped sentences', async () => {
      // The write: it carries NO `text`, so it must still read the shipped sentence.
      bindHere(RESOLVED_SESSION);
      const asked = dispatchTerminal('echo FREDO-W3421');
      if (asked.kind !== 'needs-confirmation') throw new Error('expected a confirmation');
      confirmOrderExecution(asked.invocation, 'Terminal');
      await waitFor(() => expect(readOrderFlight()?.state).toBe('done'));
      expect(pushedReplies[pushedReplies.length - 1]).toBe('Done - Command text in Terminal');

      // `wireframe.selection.describe` carries `detail`, NOT `text`, and settles on
      // the SYNCHRONOUS arm — so the new rule cannot reach it.
      placeFredo('wireframe', 'Wireframe');
      const described = dispatchOrderSelection({
        action: 'wireframe.selection.describe',
        arguments: {},
      });
      expect(described.kind).toBe('performed');
      expect(pushedReplies[pushedReplies.length - 1]).toBe(
        'Done - Describe selection in Wireframe',
      );
      expect(readOrderFlight()?.text).toBe('Done - Describe selection in Wireframe');
    });
  });
});

/* ------------------------------------------------------------------------- */
/* Spec #3466 ST-2 — the hook routes the model-turn path through the bridge  */
/* (`agentBridgeFor(placementAppId).act(steps)`) and re-exports the moved    */
/* dispatcher names.                                                          */
/* ------------------------------------------------------------------------- */

describe('Spec #3466 ST-2 — the hook routes the model-turn path through agentBridgeFor(...).act(steps)', () => {
  type Handler = (payload: unknown) => void;
  let handlers: Record<string, Handler[]> = {};

  const SKILL_CHANNEL = 'llm-skill-call';
  const DONE_CHANNEL = 'llm-done';

  beforeEach(() => {
    handlers = {};
    resetOrderRunSelectionsForTests();
    adapterBridge.setListen((async (event: string, handler: Handler) => {
      (handlers[event] ??= []).push(handler);
      return () => {};
    }) as never);
  });

  afterEach(() => {
    cleanup();
    adapterBridge.setListen(undefined as never);
    resetOrderRunSelectionsForTests();
    vi.unstubAllEnvs();
  });

  async function mountHook(): Promise<void> {
    renderHook(() => useOrderSkillDispatch());
    await waitFor(() => expect(handlers[SKILL_CHANNEL]).toHaveLength(1));
    await waitFor(() => expect(handlers[DONE_CHANNEL]).toHaveLength(1));
  }

  async function emitSkillCall(payload: unknown): Promise<void> {
    await act(async () => {
      for (const listener of handlers[SKILL_CHANNEL] ?? []) listener(payload);
    });
  }

  async function finishTurn(): Promise<void> {
    await act(async () => {
      for (const listener of handlers[DONE_CHANNEL] ?? []) listener(undefined);
    });
  }

  it('normal mode: a model-turn selection enters act(...) and a `read` runs unconfirmed', async () => {
    await mountHook();
    const dispatchSpy = vi.spyOn(orderDispatchModule, 'dispatchOrderSelections');

    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: { action: 'wireframe.selection.describe', arguments: {} },
    });
    // Buffered until the turn boundary — nothing dispatched mid-turn.
    expect(dispatchSpy).not.toHaveBeenCalled();

    await finishTurn();

    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy).toHaveBeenCalledWith(
      [{ action: 'wireframe.selection.describe', arguments: {} }],
      { source: 'agent', observeOnly: false },
    );
    expect(readOrderConfirmationRequest()).toBeNull();
    expect(readOrderGrants()).toHaveLength(0);
    expect(readOrderFlight()?.state).toBe('done');
    expect(pushedReplies[pushedReplies.length - 1]).toBe(
      'Done - Describe selection in Wireframe',
    );
  });

  it('normal mode: a changing selection reaches needs-confirmation with the exact ordered step list and runFingerprint identity', async () => {
    await mountHook();
    const elementId = firstShapeId();
    const before = fillOf(elementId);

    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: {
        action: 'wireframe.element.fill',
        arguments: { elementId, fill: 'accent' },
      },
    });
    await finishTurn();

    const request = readOrderConfirmationRequest();
    expect(request).not.toBeNull();
    expect(request?.run?.steps.map((step) => step.actionId)).toEqual([
      'wireframe.element.fill',
    ]);
    expect(request?.run?.steps[0]?.args).toEqual({ elementId, fill: 'accent' });

    const steps: OrderRunStep[] = [
      {
        index: 0,
        actionId: 'wireframe.element.fill',
        label: 'Fill element',
        risk: 'changing',
        undoable: true,
        consequence: null,
        args: { elementId, fill: 'accent' },
        hostAction: null,
      },
    ];
    expect(request?.invocation.fingerprint).toBe(runFingerprint('wireframe', steps));
    expect(request?.run?.fingerprint).toBe(runFingerprint('wireframe', steps));
    // Nothing executed before the user's confirm.
    expect(fillOf(elementId)).toBe(before);
    expect(readOrderFlight()?.state).toBe('needs-confirmation');
  });

  it('normal mode: a multi-step turn shows the exact ordered step list (read then changing)', async () => {
    await mountHook();
    const elementId = firstShapeId();

    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: { action: 'wireframe.selection.describe', arguments: {} },
    });
    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: {
        action: 'wireframe.element.fill',
        arguments: { elementId, fill: 'accent' },
      },
    });
    await finishTurn();

    const request = readOrderConfirmationRequest();
    expect(request?.run?.steps.map((step) => step.actionId)).toEqual([
      'wireframe.selection.describe',
      'wireframe.element.fill',
    ]);
    expect(request?.invocation.risk).toBe('changing');
  });

  it('normal mode: a destructive selection reaches needs-confirmation with the document unchanged', async () => {
    await mountHook();
    const documentBefore = getSnapshot().document;

    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: { action: 'wireframe.document.new', arguments: {} },
    });
    await finishTurn();

    const request = readOrderConfirmationRequest();
    expect(request?.run?.steps[0]?.actionId).toBe('wireframe.document.new');
    expect(request?.invocation.risk).toBe('destructive');
    expect(getSnapshot().document).toBe(documentBefore);
  });

  it('normal mode: an unknown step in a multi-step turn stays refused-unknown with zero execution', async () => {
    await mountHook();
    const documentBefore = getSnapshot().document;

    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: { action: 'wireframe.nonexistent', arguments: {} },
    });
    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: { action: 'wireframe.selection.describe', arguments: {} },
    });
    await finishTurn();

    expect(pushedReplies[pushedReplies.length - 1]).toBe(orderRefusedUnknownReply('Wireframe'));
    expect(getSnapshot().document).toBe(documentBefore);
    expect(readOrderFlight()?.state).toBe('refused');
    expect(readOrderGrants()).toHaveLength(0);
  });

  it('normal mode: an undeclared id against a zero-actions app refuses with the shipped copy, zero dispatch', async () => {
    await mountHook();
    placeFredo('mission-monitor', 'Mission Monitor');
    const documentBefore = getSnapshot().document;

    await emitSkillCall({
      skill: ORDER_SKILL_NAME,
      arguments: { action: 'wireframe.nonexistent', arguments: {} },
    });
    await finishTurn();

    expect(pushedReplies[pushedReplies.length - 1]).toBe(
      orderRefusedUnknownReply('Mission Monitor'),
    );
    expect(getSnapshot().document).toBe(documentBefore);
    expect(readOrderGrants()).toHaveLength(0);
    expect(readOrderConfirmationRequest()).toBeNull();
  });

  it('observe-only (Vite flag): EVERY model-turn act call refuses FIRST, zero grant/executor contact, no flight/run record', async () => {
    vi.stubEnv('VITE_FREDO_AGENT_BRIDGE_OBSERVE_ONLY', '1');
    await mountHook();

    const buildSpy = vi.spyOn(orderRunModule, 'buildOrderRun');
    const classifySpy = vi.spyOn(actionRiskModule, 'classifyOrder');
    const gateSpy = vi.spyOn(confirmGateModule, 'resolveOrderConfirmation');
    const mintSpy = vi.spyOn(confirmGateModule, 'mintOrderGrant');
    const executeSpy = vi.spyOn(orderFlightModule, 'markOrderFlightRunning');
    const beginFlightSpy = vi.spyOn(orderFlightModule, 'beginOrderFlight');
    const beginRecordSpy = vi.spyOn(orderFlightModule, 'beginOrderRunRecord');
    const elementId = firstShapeId();

    const cases = [
      { action: 'wireframe.selection.describe', arguments: {} },
      { action: 'wireframe.element.fill', arguments: { elementId, fill: 'accent' } },
      { action: 'wireframe.document.new', arguments: {} },
      { action: 'wireframe.nonexistent', arguments: {} },
    ];

    for (const selection of cases) {
      pushedReplies = [];
      const documentBefore = getSnapshot().document;

      await emitSkillCall({ skill: ORDER_SKILL_NAME, arguments: selection });
      await finishTurn();
      await waitFor(() => expect(pushedReplies).toHaveLength(1));

      expect(pushedReplies[0]).toBe(orderObserveOnlyRefusedReply('Wireframe'));
      expect(getSnapshot().document).toBe(documentBefore);
      expect(readOrderFlight()).toBeNull();
      expect(readOrderGrants()).toHaveLength(0);
      expect(readOrderConfirmationRequest()).toBeNull();
      expect(readOrderUndoRecords()).toHaveLength(0);
    }

    expect(buildSpy).not.toHaveBeenCalled();
    expect(classifySpy).not.toHaveBeenCalled();
    expect(gateSpy).not.toHaveBeenCalled();
    expect(mintSpy).not.toHaveBeenCalled();
    expect(executeSpy).not.toHaveBeenCalled();
    expect(beginFlightSpy).not.toHaveBeenCalled();
    expect(beginRecordSpy).not.toHaveBeenCalled();
  });

  it('the hook module re-exports the moved public dispatcher names (compile + runtime)', () => {
    expect(typeof dispatchOrderSelections).toBe('function');
    expect(typeof executeOrderRun).toBe('function');
    expect(typeof haltOrderRun).toBe('function');
    const options: OrderDispatchOptions = { source: 'agent', observeOnly: true };
    const selection: OrderSkillSelection = {
      action: 'wireframe.selection.describe',
      arguments: {},
    };
    expect(options.observeOnly).toBe(true);
    expect(selection.action).toBe('wireframe.selection.describe');
  });
});

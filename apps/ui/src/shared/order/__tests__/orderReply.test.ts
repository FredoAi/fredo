/**
 * Spec #3243 ST-4 — the ONE copy source's pins (ADJ-3, ADJ-4, G-505).
 *
 * Two assertions here are the ones that fail on the WRONG product rather than
 * the broken one, and both are deliberate:
 *
 *  - `orderCancelledReply` must NOT contain the unknown-refusal wording, and
 *    `orderRefusedUnknownReply` must NOT contain the cancellation wording. A
 *    user who cancelled understood the order and changed their mind; a user
 *    whose order could not be resolved has a different next action (reword).
 *    Borrowing either sentence for the other condition is the G-505 defect.
 *  - every settle formatter must name BOTH the label and the app, because the
 *    ticker is read after the user left and returned to a different app.
 */
import { describe, expect, it } from 'vitest';

import {
  ORDER_IRREVERSIBLE_NOTICE,
  ORDER_UNDOABLE_NOTICE,
  orderAskWhichActionReply,
  orderCancelledReply,
  orderIrreversibleWarning,
  orderNeedsConfirmationReply,
  orderNothingToUndoReply,
  orderObserveOnlyRefusedReply,
  orderPerformedReply,
  orderRefusedUnknownReply,
  orderSupersededReply,
  orderUndoReply,
} from '../orderReply';

const APP = 'Wireframe';
const LABEL = 'Fill element';

/** Every curly quote/apostrophe the copy rules forbid. */
const CURLY = ['\u2018', '\u2019', '\u201c', '\u201d', '\u2013', '\u2014'];

function expectPlainAscii(text: string): void {
  for (const forbidden of CURLY) {
    expect(text).not.toContain(forbidden);
  }
}

describe('orderReply — exact copy (the ticker is the durable record)', () => {
  it('performed names BOTH the label and the app', () => {
    const reply = orderPerformedReply(APP, LABEL);
    expect(reply).toBe('Done - Fill element in Wireframe');
    expect(reply).toContain(LABEL);
    expect(reply).toContain(APP);
    expectPlainAscii(reply);
  });

  it('needs-confirmation names BOTH the label and the app', () => {
    const reply = orderNeedsConfirmationReply(APP, LABEL);
    expect(reply).toBe('Needs your confirmation - Fill element in Wireframe');
    expect(reply).toContain(LABEL);
    expect(reply).toContain(APP);
    expectPlainAscii(reply);
  });

  it('undo names BOTH the label and the app', () => {
    const reply = orderUndoReply(APP, LABEL);
    expect(reply).toBe('Undone - Fill element in Wireframe');
    expect(reply).toContain(LABEL);
    expect(reply).toContain(APP);
    expectPlainAscii(reply);
  });

  it('a label-ONLY formatter would be unreadable — the app name is asserted, not optional', () => {
    // The G-520 mutation: `orderPerformedReply(label)` returns `Done - Fill`.
    // This asserts the app name is present so that mutation reddens here.
    expect(orderPerformedReply(APP, LABEL)).toContain(`${APP}`);
    expect(orderPerformedReply(APP, LABEL)).not.toBe(`Done - ${LABEL}`);
  });
});

describe('orderReply — G-505: the cancelled sentence is NOT the unknown-refusal sentence', () => {
  it('orderCancelledReply names the user decision and states nothing changed', () => {
    const reply = orderCancelledReply(APP, LABEL);
    expect(reply).toBe('Cancelled - Fill element in Wireframe. Nothing was changed.');
    expect(reply).toContain(LABEL);
    expect(reply).toContain(APP);
    expect(reply).toContain('Nothing was changed');
    expectPlainAscii(reply);
  });

  it("the cancelled copy does NOT contain the unknown-refusal wording", () => {
    const cancelled = orderCancelledReply(APP, LABEL);
    const refused = orderRefusedUnknownReply(APP);
    // The QA row (F-26) positively asserts this ABSENCE.
    expect(cancelled).not.toContain("couldn't");
    expect(cancelled).not.toContain("can't carry");
    expect(cancelled).not.toBe(refused);
    // And it is not silent.
    expect(cancelled.trim().length).toBeGreaterThan(0);
  });

  it('the unknown refusal names the app and does NOT borrow the app-OPEN "couldn\'t find" copy', () => {
    const refused = orderRefusedUnknownReply(APP);
    expect(refused).toBe("I can't carry out that order in Wireframe yet.");
    expect(refused).toContain(APP);
    // The app was found perfectly well — borrowing the open copy would lie.
    expect(refused).not.toContain('couldn\'t find');
    expectPlainAscii(refused);
  });

  it('an UNGROUNDED refusal (no app) is its own sentence naming the missing app', () => {
    const ungrounded = orderRefusedUnknownReply('');
    expect(ungrounded).toBe(
      "I can't carry out that order - there is no app in front of me yet.",
    );
    expect(ungrounded).toContain('no app');
    expect(ungrounded).not.toBe(orderRefusedUnknownReply(APP));
    expectPlainAscii(ungrounded);
  });

  it('the refusal and the cancellation differ from EACH OTHER in both directions', () => {
    // Two conditions, two subjects, two user next-actions (reword vs change of
    // mind) — so neither sentence may be substituted for the other.
    expect(orderRefusedUnknownReply(APP)).not.toContain('Cancelled');
    expect(orderCancelledReply(APP, LABEL)).not.toContain('yet.');
  });
});

describe('orderReply — AC-8: the irreversible warning is never empty', () => {
  it('names the action, the app and the declared consequence', () => {
    const warning = orderIrreversibleWarning(APP, LABEL, 'The document is discarded.');
    expect(warning).toContain(LABEL);
    expect(warning).toContain(APP);
    expect(warning).toContain('The document is discarded.');
    expect(warning).toContain('cannot be undone');
    expectPlainAscii(warning);
  });

  it('is NON-EMPTY even when the declared consequence is blank (a bare warning still warns)', () => {
    const warning = orderIrreversibleWarning(APP, LABEL, '   ');
    expect(warning.trim().length).toBeGreaterThan(0);
    expect(warning).toBe('This cannot be undone: Fill element in Wireframe.');
  });

  it('never claims undoability', () => {
    const warning = orderIrreversibleWarning(APP, LABEL, 'It is gone.');
    expect(warning).not.toContain('You can undo this');
  });
});

describe('orderReply — undo-with-nothing says so and never claims a success', () => {
  it('names the app, and the label when one is known', () => {
    expect(orderNothingToUndoReply(APP)).toBe('Nothing left to undo in Wireframe.');
    expect(orderNothingToUndoReply(APP, LABEL)).toBe(
      'Nothing left to undo for Fill element in Wireframe.',
    );
    expectPlainAscii(orderNothingToUndoReply(APP, LABEL));
  });

  it('does not contain any success wording', () => {
    for (const text of [orderNothingToUndoReply(APP), orderNothingToUndoReply(APP, LABEL)]) {
      expect(text).not.toContain('Undone -');
      expect(text.toLowerCase()).not.toContain('restored');
      expect(text.toLowerCase()).not.toContain('reverted');
    }
  });
});

describe('orderReply — the notices are the dialog copy source too', () => {
  it('states undoability as a bound datum, not a promise about registration', () => {
    expect(ORDER_UNDOABLE_NOTICE).toBe('You can undo this afterwards.');
    expect(ORDER_IRREVERSIBLE_NOTICE).toBe('This cannot be undone.');
    expectPlainAscii(ORDER_UNDOABLE_NOTICE);
    expectPlainAscii(ORDER_IRREVERSIBLE_NOTICE);
  });
});

describe('orderReply — the ASK names the app and the declared candidates (R-2a / D2)', () => {
  /** The shipped four-action labels, in declaration (offer) order. */
  const FOUR = [
    'Describe selection',
    'Fill element',
    'Delete element',
    'Create a new document',
  ];

  it('composes the question with the SHIPPED join rule: three labels then "(and 1 more)"', () => {
    // THE pinned literal. It is the RULE'S OUTPUT — `joinCandidateNames` caps at
    // three and summarises the rest — never a hand-written four-item example.
    // Note the `or` before the third label: that is the shipped rule's shape for
    // >3 candidates (`A, B, or C (and N more)`); the Architect's illustrative
    // sentence (all four, comma-separated) is NOT producible by it.
    expect(orderAskWhichActionReply(APP, FOUR)).toBe(
      "I'm not sure which action you mean in Wireframe. Did you mean: " +
        'Describe selection, Fill element, or Delete element (and 1 more)?',
    );
  });

  it('the join rule\'s own outputs are reached: 1, 2, 3 and 4 candidates', () => {
    // 1 -> the label alone (no dangling separator)
    expect(orderAskWhichActionReply(APP, ['Alpha'])).toBe(
      "I'm not sure which action you mean in Wireframe. Did you mean: Alpha?",
    );
    // 2 -> `A or B`
    expect(orderAskWhichActionReply(APP, ['Alpha', 'Beta'])).toBe(
      "I'm not sure which action you mean in Wireframe. Did you mean: Alpha or Beta?",
    );
    // 3 -> `A, B, or C` (no summary suffix)
    expect(orderAskWhichActionReply(APP, ['Alpha', 'Beta', 'Gamma'])).toBe(
      "I'm not sure which action you mean in Wireframe. Did you mean: Alpha, Beta, or Gamma?",
    );
    // 4 -> three + `(and 1 more)`
    expect(orderAskWhichActionReply(APP, ['Alpha', 'Beta', 'Gamma', 'Delta'])).toBe(
      "I'm not sure which action you mean in Wireframe. Did you mean: Alpha, Beta, or Gamma (and 1 more)?",
    );
  });

  it('is ASCII only, trimmed, and ends with a question mark and no trailing period', () => {
    const question = orderAskWhichActionReply(APP, FOUR);
    expectPlainAscii(question);
    expect(question).toBe(question.trim());
    expect(question.endsWith('?')).toBe(true);
    expect(question.endsWith('?.')).toBe(false);
    // The apostrophe is the ASCII one (U+0027), which `expectPlainAscii` guards
    // against the curly variant but this asserts positively.
    expect(question).toContain("I'm");
  });

  it('is NOT the refusal: the ask never borrows the fault wording (G-505)', () => {
    const question = orderAskWhichActionReply(APP, FOUR);
    const refused = orderRefusedUnknownReply(APP);
    expect(question).not.toContain("can't carry out");
    expect(question).not.toContain("couldn't");
    expect(question).not.toBe(refused);
    // …and the refusal keeps NO question mark, which is the discriminator.
    expect(refused).not.toContain('?');
  });

  it('a blank app name drops the app clause rather than printing "in ."', () => {
    // Unreachable from `resolveOrderDecision` (a blank name refuses), kept total.
    const ungrounded = orderAskWhichActionReply('   ', ['Alpha', 'Beta']);
    expect(ungrounded).toBe("I'm not sure which action you mean. Did you mean: Alpha or Beta?");
    expect(ungrounded).not.toContain(' in .');
    expectPlainAscii(ungrounded);
  });

  it('an empty candidate list drops the "Did you mean:" clause (never a dangling colon)', () => {
    // Also unreachable from the decision (an app declaring no actions REFUSES),
    // kept so the formatter cannot emit `Did you mean: ?`.
    expect(orderAskWhichActionReply(APP, [])).toBe(
      "I'm not sure which action you mean in Wireframe.",
    );
    expect(orderAskWhichActionReply(APP, ['', '   '])).toBe(
      "I'm not sure which action you mean in Wireframe.",
    );
  });
});

describe('orderReply — R-5a: a DISPLACED selection gets its own sentence', () => {
  it('names BOTH the displaced action and the app, and says it was not carried out', () => {
    const reply = orderSupersededReply(APP, LABEL);
    expect(reply).toContain(LABEL);
    expect(reply).toContain(APP);
    expect(reply).toContain('not carried out');
    expectPlainAscii(reply);
    // Not empty, and not a bare acknowledgement.
    expect(reply.trim().length).toBeGreaterThan(0);
  });

  it('POSITIVELY asserts the ABSENCE of the unknown-refusal wording (G-505)', () => {
    // The order WAS understood — it simply arrived alongside another one. The
    // user's next action is "ask me for it on its own", never "reword it", so
    // borrowing the classification-failure sentence describes the wrong
    // condition. This is the assertion the QA row checks, so it must be a
    // positive assertion of absence, not an implicit one.
    const superseded = orderSupersededReply(APP, LABEL);
    const refused = orderRefusedUnknownReply(APP);
    expect(superseded).not.toContain("can't carry out");
    expect(superseded).not.toContain("couldn't");
    expect(superseded).not.toContain('no app in front of me');
    expect(superseded).not.toBe(refused);
    // …and it names the NEXT action, which the refusal does not.
    expect(superseded.toLowerCase()).toContain('ask me');
  });

  it('is not the CANCELLATION sentence either — the user decided nothing here', () => {
    const superseded = orderSupersededReply(APP, LABEL);
    expect(superseded).not.toContain('Cancelled');
    expect(superseded).not.toContain('Nothing was changed');
    expect(superseded).toContain('not carried out');
  });

  it('a blank app drops the app clause rather than naming a wrong app', () => {
    // The ungrounded case, and the same reason `orderRefusedUnknownReply` has a
    // no-name variant (UIUX-D7): it still names the displaced ACTION, which is
    // the part the user needs in order to ask for it again.
    const ungrounded = orderSupersededReply('', LABEL);
    expect(ungrounded).toContain(LABEL);
    expect(ungrounded).not.toContain(' in .');
    expect(ungrounded).not.toContain("can't carry out");
    expectPlainAscii(ungrounded);
    expect(ungrounded).not.toBe(orderSupersededReply(APP, LABEL));
  });

  it('a blank label degrades to a typed sentence instead of naming nothing', () => {
    const reply = orderSupersededReply(APP, '   ');
    expect(reply.trim().length).toBeGreaterThan(0);
    expect(reply).toContain(APP);
    expect(reply).toContain('not carried out');
  });
});

describe('orderReply — Spec #3466 ST-2: the observe-only refusal copy (R-1d / Q-08)', () => {
  it('a blank appName is the exact ungrounded observe-only sentence', () => {
    const reply = orderObserveOnlyRefusedReply('');
    expect(reply).toBe('Observe-only mode is on - there is no app in front of me yet.');
    expectPlainAscii(reply);
  });

  it('a whitespace-only appName trims to the blank form', () => {
    expect(orderObserveOnlyRefusedReply('   ')).toBe(
      'Observe-only mode is on - there is no app in front of me yet.',
    );
  });

  it('a named app is the exact named observe-only sentence', () => {
    const reply = orderObserveOnlyRefusedReply(APP);
    expect(reply).toBe("Observe-only mode is on - I can't carry out that order in Wireframe.");
    expect(reply).toContain(APP);
    expectPlainAscii(reply);
  });

  it('is ASCII only (no curly quote or dash) for a long app name too', () => {
    expectPlainAscii(orderObserveOnlyRefusedReply('A very long application name ' + 'x'.repeat(80)));
    expect(orderObserveOnlyRefusedReply('A very long application name ' + 'x'.repeat(80))).toContain(
      'A very long application name',
    );
  });

  it("contains no couldn't wording and does not borrow the unknown-refusal or cancellation copy", () => {
    const named = orderObserveOnlyRefusedReply(APP);
    const blank = orderObserveOnlyRefusedReply('');
    expect(named).not.toContain("couldn't");
    expect(blank).not.toContain("couldn't");
    // Distinct sentences (their own wording, G-505): not the unknown refusal,
    // not the cancellation, not the ask.
    expect(named).not.toBe(orderRefusedUnknownReply(APP));
    expect(blank).not.toBe(orderRefusedUnknownReply(''));
    expect(named).not.toBe(orderCancelledReply(APP, LABEL));
    expect(named).not.toContain('Cancelled');
    expect(named).not.toContain('Nothing was changed');
    expect(named).not.toBe(orderAskWhichActionReply(APP, ['Alpha', 'Beta']));
    expect(named).not.toContain('?');
  });
});

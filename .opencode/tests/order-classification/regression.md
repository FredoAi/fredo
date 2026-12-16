# Order Classification - Regression

> **Spec #3245.** The "must not change" baseline for the classification slice, plus the re-cuts this
> landing owes (G-374/G-500: a pin whose expected reading this slice contradicts is re-cut in the
> landing that changes the behaviour - never deleted, never loosened).

---

## Must-not-change baseline

- [ ] **R-C1 - the shipped population is byte-unchanged: the 14 declarations, same ids, same classes, same undoability (re-cut by #3467).**
  **Re-cut #3467 (old → new):** #3245's four declarations → the expanded Wireframe surface's 14, in
  binding order: `wireframe.selection.describe`/`read`/false, `wireframe.document.describe`/`read`/false,
  `wireframe.document.compose`/`changing`/true, `wireframe.element.add`/`changing`/true,
  `wireframe.element.update`/`changing`/true, `wireframe.element.fill`/`changing`/true,
  `wireframe.element.duplicate`/`changing`/true, `wireframe.element.delete`/`destructive`/true,
  `wireframe.element.toggleLock`/`changing`/true, `wireframe.element.reorder`/`changing`/true,
  `wireframe.group.create`/`changing`/true, `wireframe.group.ungroup`/`changing`/true,
  `wireframe.page.setPreset`/`changing`/true, `wireframe.document.new`/`destructive`/false. The original
  four keep their ids/classes/undoability; #3467 adds ten and reclassifies none (F-C1, F-C21). The
  per-action risk/undoable must stay pinned to the declaration — **a digest move is a defect**, not an
  accepted delta.

- [ ] **R-C2 - the gate is untouched.** `shared/order/confirmGate.ts` (verdicts, grant store, mint
  provenance, `ORDER_GRANT_LIMIT`) is not edited; `confirmGate.test.ts:61-68` (the truth table) is
  byte-unchanged and green. The gate call in `routeInvocation` stays exactly where it is
  (`useOrderSkillDispatch.ts:227`).

- [ ] **R-C3 - undo is untouched.** `shared/order/orderUndo.ts` and `orderUndoWireframe.ts` are not
  edited; an ASK registers NO undo record (F-C8). `orderUndo.test.ts` / `orderUndoWireframe.test.ts`
  stay green and unmodified.

- [ ] **R-C4 - the other three skills are untouched.** `useAppOpenRequests.ts`, `useDoomModeSkill.ts`,
  `useDoomMode.ts`, `skillBridge.ts`, `appOpenReply.ts` are not edited; their exact-string pins hold
  (F-C13/F-C14/F-C15).

- [ ] **R-C5 - one copy source.** `shared/order/orderReply.ts` remains the ONLY order copy source; the
  new question is defined there and nowhere else (F-C20). `orderRefusedUnknownReply` STAYS in the tree -
  it is still the sentence for the unanswerable refusals (F-C11).

- [ ] **R-C6 - no new dispatch route, no new chord, no document-level key listener.** The ask rides the
  shipped reply channel (`pushAppOpenReply` + `speakCompanionReply`) and the existing ticker attribute;
  `platformChords.ts` is untouched (still exactly three chords). #3243's F-43 stays in force.

- [ ] **R-C7 - no clarification state machine.** Nothing is retained between turns: no pending order, no
  slot to fill. The user's answer is the next turn and re-classifies from scratch (assert: after an
  ask, `readOrderConfirmationRequest()` is null and no state outside the flight record remembers the
  selection).

- [ ] **R-C8 - the production registration pin is unchanged.** 
  `applications/wireframe/__tests__/orderSurfaceRegistration.test.tsx:82-159` (mount registers, unmount
  disposes, remount leaves exactly one, StrictMode leaves exactly one) stays green and unmodified - it
  is the independent proof that the population F-C1 measures is the PRODUCT's, not the suite's.
  Run it in the same receipt as `shared/order`.

---

## Re-cuts this landing owes

| # | Pin | Old reading (as shipped) | New reading (this landing) | Where |
|---|---|---|---|---|
| 1 | `shared/order/__tests__/useOrderSkillDispatch.test.tsx:317-330` | "an unregistered action id is REFUSED" - kind `refused`, the "can't carry out" sentence, flight `refused` | kind `ask`; the reply is the QUESTION; flight `needs-clarification`; **"never executed" stays asserted** | ST-2 (F-C8) |
| 2 | `shared/order/__tests__/useOrderSkillDispatch.test.tsx:610-651` | the first step is `refused` with "can't carry out"; the blind act is refused; the document is untouched; the turn records the halt | the first step is `ask`; the blind act is still refused; **the no-confirmation assertion and "the document is untouched" survive verbatim**; the halt survives | ST-2 (F-C12) |
| 3 | `shared/order/__tests__/orderFlight.test.ts:239-250` | "exactly the five states, in order" | six states, `needs-clarification` APPENDED last - the shipped five keep positions 1-5 | ST-2 |
| 4 | `shared/order/__tests__/orderFlight.test.ts:252-262` | the reachability set over five states | the reachability set gains `needs-clarification` and is reached by a real record transition (never hand-added to the set) | ST-2 |
| 5 | `.opencode/tests/order-loop/functional.md` **F-23** | "the reply is the typed refusal" for an unresolvable FIRST step | the reply is the ASK question; "the second step does not run" and "the document is unchanged" survive | THIS landing - edited in place, annotated (below) |
| 6 | `.opencode/tests/order-loop/functional.md` **F-27** | "an unregistered app or action id is refused" - one row for both | SPLIT: ungrounded composer and app-declaring-no-surface still REFUSE; a placed app that declares actions and gets an unresolvable id ASKS. "Nothing runs" survives in all three | THIS landing - edited in place, annotated (below) |

**Pins that survive unchanged (verified against the planned behaviour; do not "fix" them):**
`useOrderSkillDispatch.test.tsx:332-344` (ungrounded composer refuses), `:346-353` (an app declaring no
surface refuses), `:426-432` (an asked/refused order still creates the submit-time record),
`:644-649` (the turn records the halt), `confirmGate.test.ts:61-68` (the gate's truth table),
`actionRisk.test.ts:89-99` (missing / invalid risk -> unknown), `wireframeOrderSurface.test.ts:88-91`
(the four class shapes), `orderSurfaceRegistration.test.tsx:82-159`.

---

## Overlapping prior suites

- **`.opencode/tests/order-loop/`** (#3243) - the execution loop, the gate, undo, the flight and the
  ticker. This slice SUPERSEDES its F-23/F-27 readings (table above) and inherits F-24/F-25/F-26
  (confirmation), F-31 (single-use grant), F-33/F-34 (undo, stale-safe) and F-38 (the offered skill)
  unchanged - run its `functional.md` in any round that touches `shared/order`.
- **`.opencode/tests/app-intelligibility/`** (#3243 ST-3) - the `orderActionCount` /
  `orderSurfaceDigest` carrier; F-C21's live reading is that suite's subject too.

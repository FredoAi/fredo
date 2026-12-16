# Order Classification - Functional

> **Spec #3245 (+ re-cuts from #3243) - the order classification stated as data, total over the
> shipped surface, extended with the surface, and the unsure path that ASKS instead of guessing.**
>
> **Verification policy: `live`** (the plan's anchored value; the round's evidence bar). The ask is a
> runtime behaviour a user observes, so its rows carry a live receipt. Rows tagged `[static]` are the
> plan's genuinely static halves and are justified at their own row: AC1's subject is a
> stated table + a totality assertion + the class vocabulary (data a committed suite reads) - the
> template REQUIRES `static` for a stated-table/totality AC. AC4 is a compile-time arm, a set-equality
> assertion and a documented duty - `static`. AC3 is a prove-a-negative source sweep plus copy pinned
> by exact-string suites - `static`. AC2's decision and dispatch legs are unit rows; its observing rows
> are `live` and carry the live receipt their own row names (a `tauri_webview_dom_snapshot` receipt or a
> live in-webview reading), plus the one `telemetry_spans` reading where the row names one. Every
> row names its own policy inline.
>
> **Binding names are the Architect's `### Binding Names` block.** No row drives a name that block
> does not own: `ORDER_CLASSIFICATION_MODEL`, `OrderClassRule`, `orderClassificationTable()`,
> `readOrderCoverage()`, `assertOrderCoverageTotal()`, `OrderCoverageReport`, `OrderCoverageError`,
> `OrderUncertaintyReason`, `OrderDecision`, `resolveOrderDecision()`, `orderAskWhichActionReply()`,
> `OrderDispatchOutcome` `{kind:'ask'}`, `OrderFlightState` `'needs-clarification'` +
> `ORDER_FLIGHT_STATES`, `WireframeOrderActionId`, `WIREFRAME_ORDER_EXECUTORS`.
>
> **The shipped population (derived from the tree at the dispatch tip `a6046732`, not inherited; RE-CUT
> by #3467 — old → new: 4 Wireframe declarations → the expanded 14-action surface):**
> one registered app (`wireframe`), **14** declared actions, in declaration order:
>
> | action id | label | risk | undoable |
> |---|---|---|---|
> | `wireframe.selection.describe` | `Describe selection` | `read` | false |
> | `wireframe.document.describe` | `Read document` | `read` | false |
> | `wireframe.document.compose` | `Compose layout` | `changing` | true |
> | `wireframe.element.add` | `Add element` | `changing` | true |
> | `wireframe.element.update` | `Update element` | `changing` | true |
> | `wireframe.element.fill` | `Fill element` | `changing` | true |
> | `wireframe.element.duplicate` | `Duplicate element` | `changing` | true |
> | `wireframe.element.delete` | `Delete element` | `destructive` | true |
> | `wireframe.element.toggleLock` | `Toggle element lock` | `changing` | true |
> | `wireframe.element.reorder` | `Reorder elements` | `changing` | true |
> | `wireframe.group.create` | `Group elements` | `changing` | true |
> | `wireframe.group.ungroup` | `Ungroup elements` | `changing` | true |
> | `wireframe.page.setPreset` | `Set page preset` | `changing` | true |
> | `wireframe.document.new` | `Create a new document` | `destructive` | false |
>
> The original four (`wireframe.selection.describe`, `wireframe.element.fill`,
> `wireframe.element.delete`, `wireframe.document.new`) keep their ids, classes and undoability; #3467
> adds the ten between them in this order.
>
> **Command forms (run from the repo root, through the committed gate wrapper so the exit code is a
> reading):**
>
> ```
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run shared/order"
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run applications/wireframe/__tests__/orderSurfaceRegistration"
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run shared/components/companion/__tests__/appOpenReply"
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run shared/doom-mode/__tests__/useDoomModeSkill"
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui typecheck"
> powershell -File .opencode/tests/order-classification/sweep-classification-single-place.ps1
> powershell -File .opencode/tests/order-classification/sweep-ac3-order-imports.ps1
> powershell -File .opencode/tests/order-classification/sweep-order-module-purity.ps1
> powershell -File .opencode/tests/order-classification/sweep-ask-copy-source.ps1
> ```
>
> The four sweep scripts are committed with this suite because the tester holds no `grep`/`glob`. Each
> prints its scanned-file count, every resolved path, its pattern set and its positive control, and exits
> `0` = PASS, `1` = violation, `2` = NOT RUN (zero scan, missing subject, or a control that did not
> fire). A `2` is a FAILED DRIVE, never a PASS.
>
> **`apps/ui/tsconfig.json:23` EXCLUDES `src/**/__tests__`.** A `// @ts-expect-error` fixture placed in
> a test folder is never compiled, so F-C16's compile-time control is an EXECUTED, REVERTED tree
> mutation - never a committed test-folder fixture (it would read green forever, G-503).
>
> **`apps/ui/src/shared/order/__tests__/orderClassification.test.ts` is ST-1's deliverable;
> `orderDecision.test.ts` is ST-2's; `orderScopeSeparation.test.ts` is ST-4's.** A row that names an
> assertion names the suite file that carries it.

---

## AC1 - the classification is stated in one place, total, and testable as data

- [ ] **F-C1 (AC1 / R-1a) - `[static]` the totality assertion reports 14 of 14 declared, 14 of 14 executors, 1 app.**
  > **Re-cut by #3467 (old → new):** "4 of 4 declared, 4 of 4 executors" and the 4-row table → the
  > expanded Wireframe surface declares 14 actions; `declared: 14`, `classified: 14`, and
  > `orderClassificationTable` returns 14 rows. The terminal mount is NOT registered in that suite, so the
  > population stays wireframe-only (`14`); a rewrite to `16` is a defect (see terminal-order R-1).
  Run `pnpm --filter @fredo/ui test:run shared/order` (`orderClassification.test.ts`, ST-1).
  **Expected:** `assertOrderCoverageTotal()` returns `{ apps: ['wireframe'], declared: 14,
  classified: 14, unclassified: [], orphans: [] }`; `orderClassificationTable('wireframe',
  WIREFRAME_ORDER_SURFACE)` returns 14 rows whose `[actionId, risk, undoable]` equal the table above
  IN DECLARATION ORDER; and each row equals the declaration it came from (a row is DERIVED: flip
  `WIREFRAME_FILL_ACTION.risk` in a supplied-surface fixture and the row's `risk` must follow).
  **Population honesty (G-525):** the suite calls `registerWireframeOrderSurface()` - it SUPPLIES what
  production supplies, and the fixture comment says so. The production call site is proven
  independently by `applications/wireframe/__tests__/orderSurfaceRegistration.test.tsx:82-159` (run it
  in the same receipt), so a suite that forgot to register reads `declared: 0` and reddens.
  **FAIL if:** any count differs, `unclassified`/`orphans` is non-empty, a row's class is not the
  declared class, or the report is read with nothing registered (`declared: 0` is a FAILED DRIVE, not a
  pass).
  **Discriminating control (G-509/G-520):** build a fixture surface with the fill action's `risk`
  flipped to `destructive` and call `orderClassificationTable('fixture', surface)` -> the derived row
  MUST follow. A table transcribed from the literals reads identically on the shipped tree and
  differently only under this mutation - that is the defect world.
  **Edge:** a surface declaring one action (table length 1); a surface declaring zero actions (the
  empty-table digest path).

- [ ] **F-C2 (AC1 / R-1a) - `[static]` every action has exactly ONE effect, and `unknown` is not how "none" is achieved.**
  Same suite. **Expected:** **14** unique action ids (**re-cut #3467**; pre-#3467: 4); every row's `risk` is a member of
  `ORDER_RISK_CLASSES`; no row reads `unknown`; AND the negative leg - an id no app declares
  (`classifyOrder('wireframe', 'wireframe.no.such.action')`) reads the frozen unknown, so "no row is
  unknown" cannot be satisfied by a classifier that never produces unknown.
  **FAIL if:** duplicate ids, a row outside the closed vocabulary, or the negative leg reads anything
  but the frozen unknown value.
  **Defect world:** a classifier that defaults to `read` reports every broken action as benign and
  `unclassified` stays empty - both readings differ from the expected ones.
  **Edge:** a declaration with `risk` deleted (bypassed registration) -> `classifyOrderAction` returns
  `unknownOrderClassification()` BY IDENTITY.

- [ ] **F-C3 (AC1 / R-1b) - `[static]` `'unknown'` is NOT declarable, and a refused registration publishes nothing.**
  `actionRisk.test.ts` (ST-1 edit). **Expected:** `registerOrderSurface('bogus', { actions: [ {...valid,
  risk: 'unknown'} ] })` throws `OrderSurfaceRegistrationError`; `listOrderSurfaceAppIds()` does not
  contain `bogus` and still contains `wireframe`; a surface whose SECOND action declares `unknown`
  publishes none of the first action either (nothing partial).
  **FAIL if:** the call resolves, or any part of the refused surface becomes readable.
  **Control (the instrument can register):** the identical surface with `risk: 'changing',
  undoable: true` registers and reads back.
  **Pre-change reading (the world this row differs from):** on `a6046732` the same call SUCCEEDS
  (`actionRisk.ts:121-126` accepts every member, `'unknown'` included) - so this row is RED before the
  change and green after it.
  **Edge:** `risk: 'UNKNOWN'` (not a member -> refused by the vocabulary check, a different error);
  `risk: undefined`.

- [ ] **F-C4 (AC1 / R-1c) - `[static]` the classifier's `unknown` is the frozen fail-closed value, never `undoable: true`.**
  `actionRisk.test.ts`. **Expected:** `classifyOrderAction({...valid, risk: 'unknown', undoable: true})`
  returns `unknownOrderClassification()` by reference (`toBe`) with `undoable: false` and
  `consequence: null`.
  **FAIL if:** `undoable` is true, the risk is anything else, or the returned object is not the shared
  frozen value.
  **Pre-change reading:** today the same call returns `{ risk: 'unknown', undoable: true }`
  (`actionRisk.ts:252-264` has no `unknown` arm) - a class that looks classified while the gate can
  never authorise it.
  **Edge:** `risk: 'unknown', undoable: false, consequence: 'x'` (the consequence must not leak
  through).

- [ ] **F-C5 (AC1 / R-1d) - `[static]` the model is one row per closed class, with `read` bound to the word "benign".**
  `orderClassification.test.ts`. **Expected:** `ORDER_CLASSIFICATION_MODEL` has length 4, and
  `.map((row) => row.risk)` equals `ORDER_RISK_CLASSES` EXACTLY (same values, same order); the `read`
  row is `{ term: 'benign', mutates: false, resolution: 'run' }`; the `changing` and `destructive`
  rows are `{ mutates: true, resolution: 'confirm' }`; the `unknown` row is `{ term: 'unresolved',
  resolution: 'ask-or-refuse', mutates: false }`.
  **FAIL if:** a class has no row, a row has no class, `benign` is unbound, or the resolution of a
  class disagrees with the shipped gate (`read` runs, changing/destructive confirm, unknown asks or
  refuses).
  **Control:** dropping a member from `ORDER_RISK_CLASSES` reddens BOTH the array equality and the
  derived `OrderRiskClass` union - there is one vocabulary, not two.
  **Edge:** a fifth class added to the vocabulary with no model row (must redden here, not be silently
  unmodelled).

- [ ] **F-C6 (AC1 / "stated in one place") - `[static]` the classification is derived, not transcribed, and lives in ONE file.**
  Instrument: `powershell -File .opencode/tests/order-classification/sweep-classification-single-place.ps1`.
  **Expected:** exactly ONE production definition of `ORDER_CLASSIFICATION_MODEL`
  (`shared/order/orderClassification.ts`; a barrel re-export is not a second definition); ZERO of the
  four wireframe action-id literals inside `orderClassification.ts` (the per-action rows are DERIVED
  from declarations); ZERO second runtime array listing all four class strings outside
  `actionRisk.ts` (the gate keeps ONE authority - G-494). **Check C's population is IMPLEMENTATION
  files only:** `__tests__` paths and `*.test.ts` / `*.test.tsx` files are OUT of scope, and the
  receipt prints the bound itself - `CHECK C POPULATION: <examined> implementation .ts/.tsx file(s)
  examined, <excluded> test file(s) excluded (...)`, then `CHECK C: 0 second runtime class arrays in
  <examined> implementation file(s) outside ... (test files are not examined) - PASS` - and the scan
  is LINE-scoped (a four-class array split across lines is not detected), so the receipt's scope is
  read, never assumed (G-524). The receipt quotes `SCAN: <n> .ts/.tsx files` (n > 0) and
  `RESULT: PASS`.
  **Non-vacuity controls (inside the script):** it MUST find `ORDER_RISK_CLASSES` in `actionRisk.ts`
  and the four ids in `wireframeOrderSurface.ts`, else it exits 2 (FAILED DRIVE); Check C also exits
  2 on a zero implementation population, so an exclusion that swallowed the whole tree cannot PASS.
  **FAIL if:** any of the three checks reports a violation, or the run exits 2.
  **Defect world:** `orderClassification.ts` carrying per-action risk (a second authority: the gate and
  the model could then disagree) reads 4 rows either way and only this sweep separates them.
  **Edge:** test files carry fixture copies of the class strings - `shared/app-intelligibility/__tests__/injection.test.ts`
  (fixture declarations) and `shared/order/__tests__/actionRisk.test.ts:47` (the #3243 vocabulary pin
  `['read', 'changing', 'destructive', 'unknown']`) - test inputs, not runtime arrays the product can
  read, so Check C excludes `__tests__` and `*.test.ts(x)` wholesale and prints the excluded count;
  Check A/B never scanned them.

---

## AC2 - Fredo asks instead of guessing

- [ ] **F-C7 (AC2 / R-2a) - `[static]` an unresolvable id in an app that declares actions yields `ask`.**
  `orderDecision.test.ts` (ST-2). **Expected:**
  `resolveOrderDecision(buildOrderInvocation('wireframe', 'wireframe.no.such.action'), 'Wireframe')`
  returns `{ kind: 'ask', reason: 'unknown-action' }`; `options` deep-equals
  `['Describe selection', 'Fill element', 'Delete element', 'Create a new document']`; `question ===
  orderAskWhichActionReply('Wireframe', options)`, it begins `I'm not sure which action you mean in
  Wireframe.` and ends `?`, and it names AT MOST three labels followed by `(and 1 more)` - the
  `joinCandidateNames` cap. **A pinned literal that lists all four labels is wrong:** the join rule cannot
  produce it, so such a pin FAILS a correct build (UI/UX D2).
  **FAIL if:** the kind is `refuse`, an option is missing/reordered, or the question omits the app.
  **Control:** each of the four DECLARED ids returns `{ kind: 'classified' }` through the same call.
  **Pre-change reading:** today the gate returns `refused-unknown` and the user is told "I can't carry
  out that order in Wireframe yet." - a statement, not a question.

- [ ] **F-C8 (AC2 / R-2a) - `[static]` an ask executes nothing, mints nothing, consumes nothing.**
  `useOrderSkillDispatch.test.tsx` (re-cut pin 1: the block at `:317-330`). **Expected:** on a placed
  Wireframe, `dispatchOrderSelection({ action: 'wireframe.no.such.action' })` returns `{ kind: 'ask' }`;
  the flight state is `needs-clarification` AND its `text` is the SAME question, non-empty (an empty
  text renders `Working in Wireframe…` - a false "working" claim, UI/UX D4); the pusher (captured with
  `registerAppOpenReplyPusher`) received exactly ONE `{ kind: 'ambiguous', text: <question> }` - never
  `kind: 'success'` (UI/UX D3); the Wireframe document snapshot is byte-identical;
  `readOrderGrants()` length is unchanged; `hasLiveOrderGrant(<the ask's fingerprint>)` is false; no
  confirmation is published (`readOrderConfirmationRequest()` null).
  **FAIL if:** the document changes, a grant appears, a confirmation is published, the reply is today's
  refusal sentence, the push kind is `success`, or the settled flight's text is empty.
  **Control in the same suite:** a resolved `wireframe.element.fill` publishes a confirmation and, after
  `confirmOrderExecution`, changes the document - so "nothing happened" cannot be the harness being
  dead.
  **Edge:** the same ask twice in one turn (the second must not execute either); an ask after a
  consumed grant for a DIFFERENT fingerprint (the grant must not be spent).

- [ ] **F-C9 (AC2 / R-2a) - `[live]` the question is what the user reads, and the ticker tells the truth.**
  **Drive:** dev instance (dev-environment skill), Fredo placed over Wireframe (composer chip reads
  `for Wireframe`); emit the shipped channel
  `tauri_ipc_emit_event { skill: "order", arguments: { action: "wireframe.no.such.action" } }` on
  `llm-skill-call`; read `tauri_webview_dom_snapshot(type="structure")`.
  **Expected:** `fredo-reply-surface` text equals the `orderAskWhichActionReply('Wireframe', [...])`
  string byte-for-byte; `[data-testid="fredo-order-ticker"]` carries
  `data-order-state="needs-clarification"` AND its row TEXT equals the same question - **never**
  `Working in Wireframe…` (the row renders `text !== '' ? text : orderTickerWorkingText(appName)`,
  `CompanionComposer.tsx:835-837`) - and that row's `title` attribute carries the SAME string
  (`CompanionComposer.tsx:841`); the speech receipt's text is the same string; NO confirmation dialog
  (`fredo-order-confirmation` absent - there is nothing to confirm); the Wireframe document counts
  (`data-wireframe-element-count`) are unchanged.
  **Control in the SAME round:** a resolved `wireframe.selection.describe` selection -> ticker `done`,
  NO question - so the question is not the ticker's only output.
  **Receipt:** the dom snapshot (a live webview receipt) for the same turn. **NO `telemetry_spans` leg on
  this row** - its subject is what the user reads (AC2 / R-2a); the population witness belongs to F-C21
  alone (`## Fix Plan (round 2)` / FIX-2).
  **FAIL if:** the ticker reads `refused` (today's value), the reply is the refusal sentence, a dialog
  appears, the document moved, or the row reads `Working in…` while the user is being asked.
  **Edge:** an ask in Doom Mode (speech suppressed -> the reply surface still carries the question);
  an ask after a move (the flight is keyed to the placement at submit).

- [ ] **F-C10 (AC2 / R-2b) - `[static]` a resolved order is untouched: `classified`, and no gate verdict moves.**
  `orderDecision.test.ts` + `confirmGate.test.ts` (unmodified, `:61-68` the truth table).
  **Expected:** every declared id returns `classified`; `resolveOrderConfirmation` for each of the four
  invocations returns the SAME verdict before and after `resolveOrderDecision` is called (read ->
  `granted`; changing/destructive -> `needs-confirmation` with an empty grant store; a hand-built
  `unknown` invocation -> `refused-unknown`), and the decision function writes nothing (no store, no
  registry mutation).
  **FAIL if:** the ask path converts `needs-confirmation` into `granted` or `refused`, or the decision
  call mutates the grant store.
  **Control:** with no grant minted, the changing order still needs confirmation - the row would
  redden on an auto-run.

- [ ] **F-C11 (AC2 / R-2c) - `[static]` the unanswerable cases still refuse, in typed copy, with NO question.**
  `useOrderSkillDispatch.test.tsx` + `orderDecision.test.ts`. Three legs:
  (a) ungrounded composer (no placement) -> `{ kind: 'refused' }` with
  `orderRefusedUnknownReply('')` ("I can't carry out that order - there is no app in front of me
  yet."), flight `refused`;
  (b) placed app declaring no surface (`mission-monitor`) -> `{ kind: 'refuse', reason: 'no-actions' }`
  and the same refusal class;
  (c) the `OrderDecision` `refuse` arm admits exactly `'no-actions' | 'unclassifiable' | 'not-an-order'`
  and the `ask` arm admits ONLY `'unknown-action'` (assert the runtime reason table and the type).
  **Positive absence:** neither (a) nor (b) pushes text containing `?` - a question with no answerable
  option is a defect.
  **Control:** (d) a declared-but-unresolvable id in the same harness DOES ask.
  **Disclosed limit (G-538):** `unclassifiable` (a RESOLVED declaration whose class cannot be read) is
  not constructible through the public registration seam once F-C3 lands - registration refuses it - so
  leg (c) is a TYPE/runtime-table reading, not a product drive. The non-vacuity for the unreadable
  class is F-C17's supplied-surface leg.
  **FAIL if:** (a)/(b) ask, or a question is emitted with an empty `options` list.

- [ ] **F-C12 (AC2 / R-2d) - `[static]` an unresolved step refuses the RUN; nothing runs, and every step says so.** *(RE-CUT by Spec #3433 ST-3: the funnel's `readOrderTurn()?.halted` no longer exists — the turn state was retired in place, and the run's own record carries the verdict. The row's SUBJECT is unchanged.)*
  Instrument: `useOrderSkillDispatch.test.tsx`, driving the LANDED `dispatchOrderSelections([...])` (the
  run dispatcher) and reading `readOrderFlight()?.run` (the flight record). **Expected:** a TWO-step run
  whose first action id does not resolve performs NOTHING — the document is unchanged, no confirmation
  is published, and the reply is the shipped `orderRefusedUnknownReply` (a menu cannot re-author an
  ordered list); `readOrderFlight()?.run` carries `state: 'settled'`, `gateDecision: 'refused-unknown'`
  and **one `not-run` entry per step**. A **ONE-step** unknown run keeps the shipped ask
  (`orderAskWhichActionReply`) — the landed `unknownRunDisposition` — with the same `not-run` record.
  **FAIL if:** any step executes, a confirmation appears, the MULTI-step run asks a question instead of
  refusing, or the record omits a step.
  **Control (green-green, stated so it is not overclaimed):** on the PRE-change tree the second
  selection was also refused (the funnel's halt), so "nothing ran" is green in both worlds. The row's
  DISCRIMINATOR is the RECORD SHAPE: pre-change there is no `run` record at all, and the mutation that
  must redden it is recording `refused` (instead of `not-run`) for a step the gate never dispatched —
  `F-RM-4`'s record-shape pin is the unit half of exactly that.
  **Edge:** the unknown step at index 0 and at index 1 (both dominate the run's maximum); a `read` step
  beside the unknown (the run is still `unknown`, never `read`); a one-step unknown run (the ask).

---

## AC3 - today's non-destructive behaviours are unchanged

- [ ] **F-C13 (AC3 / R-3a) - `[static]` an open / close / toggle selection creates no order record, no confirmation and no ask.**
  `orderScopeSeparation.test.ts` (ST-4). **Expected:** with the order dispatcher mounted and
  Wireframe's surface registered, a `open_app`, `close_app` and `doom_mode` selection each produce NO
  order flight (`readOrderFlight()` null), NO confirmation request, NO ask, and leave
  `listOrderSurfaceAppIds()` unchanged - while the owning filter still emits its OWN reply (the
  selection was not silently dropped).
  **FAIL if:** an order flight appears, a confirmation is published, an ask is pushed, or the owning
  filter's reply disappears.
  **Non-vacuity control in the SAME test:** an `order` selection creates a flight and pushes exactly
  one reply - otherwise "no flight" is the harness being inert.
  **Edge:** all three selections in one turn; a selection arriving while an order is in flight.

- [ ] **F-C14 (AC3 / R-3a) - `[static]` the three paths carry no order-classification import (committed sweep).**
  Instrument: `powershell -File .opencode/tests/order-classification/sweep-ac3-order-imports.ps1`. It reads
  four named files, printing each resolved absolute path - so a renamed or moved file shows as MISSING
  (FAIL) instead of a silent absence: `apps/ui/src/applications/home/hooks/useAppOpenRequests.ts`,
  `apps/ui/src/shared/doom-mode/useDoomModeSkill.ts`, `apps/ui/src/shared/doom-mode/useDoomMode.ts`,
  `apps/ui/src/shared/components/companion/skillBridge.ts`.
  **Expected:** 0 matches for `shared/order`, `classifyOrder`, `ORDER_RISK_CLASSES`,
  `registerOrderSurface`, `resolveOrderDecision`; receipt quotes `SCAN: 4 of 4 named files read; 0
  match(es) in total` and `RESULT: PASS`.
  **Baseline already executed at authoring (grep tool, mine):** `useAppOpenRequests.ts` 0 matches for
  `shared/order|order/|classifyOrder|ORDER_`; `shared/doom-mode` (whole folder) 0 for
  `shared/order|classifyOrder|registerOrderSurface`.
  **Non-vacuity control (inside the script):** the same pattern set must fire on
  `apps/ui/src/shared/order/index.ts` (`ORDER_RISK_CLASSES`, `classifyOrder`, `registerOrderSurface`),
  else it exits 2 (a zero read with no control is unproven). Independent cross-check:
  `listOrderSurfaceAppIds()` after mounting Wireframe + Mission Monitor is exactly `['wireframe']`.
  **FAIL if:** any match, a named file is missing, or the run exits 2.

- [ ] **F-C15 (AC3 / R-3b) - `[static]` today's sentences are byte-identical and their suites are unedited.**
  **Expected:** `pnpm --filter @fredo/ui test:run shared/components/companion/__tests__/appOpenReply`
  and `... shared/doom-mode/__tests__/useDoomModeSkill` are green AND byte-unchanged; the exact-string
  pins still read `appOpenSuccessReply('Mission Monitor') === 'Opening Mission Monitor'`
  (`appOpenReply.test.ts:18`), `DOOM_MODE_ENGAGED_REPLY === 'Doom Mode engaged.'`
  (`useDoomModeSkill.test.tsx:125`), `DOOM_MODE_ENTER_FAILED_REPLY === "I couldn't start Doom Mode.
  Nothing changed."` (`:147`); and the round diff is EMPTY for `appOpenReply.ts`, `useDoomModeSkill.ts`,
  `useDoomMode.ts`, `skillBridge.ts`, `useAppOpenRequests.ts`.
  **FAIL if:** a sentence changes, one of those files is touched, or a pinned assertion was edited to
  accommodate a change.
  **Control (so the row is not green-green):** a one-character edit to `appOpenSuccessReply` reddens
  `appOpenReply.test.ts:18` - the pin is an exact equality, verified at authoring.

---

## AC4 - the classification extends with the surface, structurally

- [ ] **F-C16 (AC4 / R-4a) - `[static]` the executor record is exhaustive; the compile-time control is the DEVELOPER's receipt.**
  **The tester cannot run the mutation:** its `edit` grant covers only `.opencode/tmp/**`,
  `.opencode/tests/**` and `references.md`, so no source key may be deleted by the tester. The tester
  instead (1) reads the `WIREFRAME_ORDER_EXECUTORS` declaration and quotes its type verbatim, (2) runs
  `pnpm --filter @fredo/ui test:run shared/order` for the committed set-equality assertion, and (3)
  RE-READS ST-1's posted `## Developer ST-1 — verification`.
  **Expected:** the record is declared `Readonly<Record<WireframeOrderActionId, WireframeOrderExecutor>>`;
  the assertion is green reporting **14** declared ids = **14** executor keys IN BOTH DIRECTIONS (re-cut
  #3467; pre-#3467: 4 = 4); the developer's
  receipt carries the executed mutation - delete `[WIREFRAME_DELETE_ACTION.id]: runDelete` in
  `apps/ui/src/shared/order/wireframeOrderSurface.ts` -> `pnpm --filter @fredo/ui typecheck` exits
  non-zero naming the missing property -> `git checkout -- apps/ui/src/shared/order/wireframeOrderSurface.ts`
  -> typecheck exits 0 - quoted as a claim RE-READ, never as the tester's own run.
  **FAIL if:** the receipt is absent (a MISSING receipt FAILs the row - it is never replaced by a tester
  run or a plausible reading), the type still reads `Record<string, ...>`, or the set equality is green
  in one direction only.
  **Why the receipt discriminates:** on the pre-change tree the same deletion still typechecks (the
  record is `Record<string, ...>`), so the receipt's non-zero exit IS the change.
  **Control placement:** `apps/ui/tsconfig.json:23` excludes `src/**/__tests__`, so a durable
  `// @ts-expect-error` pin must live OUTSIDE the test folder and be named in ST-1's files (G-503).
  **Edge:** an executor key with no declaration (the opposite direction of the set equality).

- [ ] **F-C17 (AC4 / R-4b, R-4c) - `[static]` the totality assertion reddens on an orphan, and quotes its executed count.**
  `orderClassification.test.ts`. **Expected:** `assertOrderCoverageTotal()` throws `OrderCoverageError`
  for (a) an executor record carrying an id with no declaration and (b) a declaration with no executor;
  on the shipped tree it returns the report with `unclassified: []` and `orphans: []` and the count
  quoted (**14** of **14** declared, **14** of **14** executors, 1 app — re-cut #3467; pre-#3467: 4/4);
  `readOrderCoverage()` returns the same report
  WITHOUT throwing (so a caller can diagnose).
  **Non-vacuity for the `unclassified` column (the `risk: 'unknown'` leg):**
  `orderClassificationTable('bogus', surface)` - a PURE call that takes a supplied surface - reports
  the unreadable declaration as `unknown`. The registry-scope `unclassified` list can only be asserted
  EMPTY on the shipped tree (registration refuses a declarable `unknown`), so the column's reddening is
  proven at the supplied-surface seam.
  **FAIL if:** the assertion returns instead of throwing, the count is not **14** (re-cut #3467;
  pre-#3467: 4), or the reddening legs
  need a real registration to construct (a seam gap, see the plan's Discussion).

- [ ] **F-C18 (AC4 / R-4d) - `[static]` the duty is documented where the next change reads it, and the stale sentence is gone.**
  **Expected:** `docs/ENGINEERING_RULES.md` (Frontend section) carries, in one rule, all four phrases: a
  new order action is classified in the SAME change that exposes it; `risk` is required; `'unknown'` is
  not declarable; every declared id needs its executor. `docs/ARCHITECTURE.md`'s order-loop bullet
  (around `:996-1020`) states the ASK and the TOTALITY, and NO LONGER asserts the blanket
  "classifies `unknown` and is REFUSED".
  **FAIL if:** the duty is absent, one of the four phrases is missing, or the stale blanket-refusal
  sentence survives.
  **Pre-change reading (the control):** the tree today carries NO order rule in
  `docs/ENGINEERING_RULES.md` (grep: 0 matches for an order-action rule) and DOES carry "…or a missing
  risk classifies `unknown` and is REFUSED" at `docs/ARCHITECTURE.md:1008` - so both legs redden before
  the change.
  **Edge:** the same duty stated in two places is fine; a second, weaker copy that drops "same change"
  is not.

---

## Non-functional

- [ ] **F-C19 (NFR / purity + one authority) - `[static]` the two new modules are pure and the model carries no per-action risk.**
  Instrument: `powershell -File .opencode/tests/order-classification/sweep-order-module-purity.ps1` (module
  existence, import lines, pattern set, control); the "no per-action risk in the model" half rides
  `sweep-classification-single-place.ps1`'s check B.
  **Expected:** `shared/order/orderClassification.ts` and `shared/order/orderDecision.ts` carry 0 import
  lines naming `react`, `react-dom`, `adapterBridge`, `@tauri-apps`; receipt quotes
  `SCAN: 2 module(s) read; 0 forbidden import(s)` and `RESULT: PASS`. Both suites run with no DOM and no
  product mount. And `ORDER_CLASSIFICATION_MODEL`'s rows carry no action id and no per-action risk
  (F-C1's flip control is the proof that per-action risk resolves through the DECLARATION).
  **Non-vacuity control (inside the script):** the same pattern set must fire on
  `shared/components/companion/CompanionComposer.tsx` (a `from 'react'` import), else it exits 2.
  **FAIL if:** a forbidden import line, a missing module (exit 2 = NOT RUN), or a missing control.
  **Edge:** a TYPE-only import of a forbidden module still counts - the script reads import lines.

- [ ] **F-C20 (NFR / copy discipline) - `[static]` one copy source, ASCII only, the shipped join rule reused and pinned.**
  Static half: `powershell -File .opencode/tests/order-classification/sweep-ask-copy-source.ps1`
  (definition count, join import, no hand-rolled join, control). Rendered half: the unit assertions in
  `orderReply.test.ts` (no file sweep can read a rendered string).
  **Expected (sweep):** exactly 1 definition of `orderAskWhichActionReply`, in
  `shared/order/orderReply.ts`; `joinCandidateNames` referenced there; 0 hand-rolled `.join(...)`
  separators in `orderReply.ts` / `orderDecision.ts`; `RESULT: PASS`.
  **Expected (unit):** the sentence begins `I'm not sure which action you mean in <App>.`, ends `?`,
  uses ASCII quotes/apostrophes only (no U+2018/U+2019/U+201C/U+201D), no leading/trailing whitespace;
  the join rule's own outputs - 1 label -> the label, 2 -> `A or B`, 3 -> `A, B, or C`, 4 -> `A, B, or C
  (and 1 more)`; and `resolveOrderDecision` never returns `ask` with `options.length === 0`.
  **FAIL if:** a second copy site, a curly quote, trailing whitespace, a second join implementation, or
  an ask with no options.
  **Controls:** one curly apostrophe reddens the ASCII pin; a `join(', ')` substitution reddens BOTH the
  4-label unit leg and the sweep's check B2.
  **Note (UI/UX D2):** API Contracts §4's illustrative four-item sentence is NOT producible by the join
  rule - the pinned expectation is the rule's output, never the example.
  **Edge:** a ONE-action surface (the join must render a single label without a dangling separator).

- [ ] **F-C21 (NFR / regression invariant) - `[live]` the telemetry witness does not move: ONE live reading plus proof-by-construction.**
  **Drive:** ONE placed-Wireframe turn at the served tip (a single session on this issue - no second
  concurrent session, which would collide with the per-issue env/lease invariant). Then, in the LIVE
  webview at that tip: (i) `readOrderSurface('wireframe')`
  (`apps/ui/src/shared/order/actionRisk.ts:231`); (ii) that surface fed to the shipped
  `buildCompanionInjectionFacts` (`apps/ui/src/shared/app-intelligibility/injection.ts:182`) as
  `orderSurface`; (iii) the same builder with NO `orderSurface` key; (iv) ONE `telemetry_spans` read of
  the turn's `companion.injection`.
  **Leg (a) - static, the digest PRODUCER:**
  `git diff a6046732 -- apps/ui/src/shared/app-intelligibility/injection.ts apps/ui/src/shared/app-intelligibility/screenOutline.ts`
  prints NOTHING - the canonical serializer (`injection.ts:92-94`) and `contentDigest`
  (`screenOutline.ts:158`) are byte-identical to `a6046732`, so the function that turns the input into
  the digest cannot have changed. Quoted, never summarised.
  **The digest INPUT is proven as DATA, not by eye-reading a diff (FIX-1's landed pin):**
  `wireframeOrderSurface.test.ts` — `the ORDERED [id, risk, undoable] triples are the digest input - a
  risk swap between ids reddens` — asserts the **14** `[id, risk, undoable]` triples IN ORDER
  (**re-cut #3467**; pre-#3467: four): selection.describe/read/false, document.describe/read/false,
  document.compose/changing/true, element.add/changing/true, element.update/changing/true,
  element.fill/changing/true, element.duplicate/changing/true, element.delete/destructive/true,
  element.toggleLock/changing/true, element.reorder/changing/true, group.create/changing/true,
  group.ungroup/changing/true, page.setPreset/changing/true, document.new/destructive/false.
  **The `wireframeOrderSurface.ts` diff leg is WITHDRAWN** (Fix Plan round 2, FIX-3): that file IS ST-1's
  planned change (its expected diff is the four planned hunks - the import, the register body, the
  executor-record retyping, the narrowing guard), so an EMPTY diff there would be the FAIL (G-500).
  **Nothing is lost by withdrawing it:** the canonical projection hashes ONLY `id`/`risk`/`undoable`, so a
  `label`, `description`, `args` or `consequence` edit cannot move the digest and is outside this
  invariant; those fields are pinned elsewhere (F-C5 / F-C7, the shape membership now at
  `wireframeOrderSurface.test.ts:118-128` and the irreversible action's non-empty consequence at
  `:136-139`). What no row read before this pin is the ORDERED `[id, risk, undoable]` projection of the
  declared surface - the literal digest input. (A fill/delete `risk` swap is **not** wholly silent in that
  file: `classifies each declared action` reddens through `classifyOrder(delete).risk` at `:147`. The pin
  is what covers all **42** cells, in order — 14 declarations × 3, re-cut #3467; pre-#3467: 12.)
  **Leg (b) - live, the population and the field's discrimination (a placed-Wireframe turn, live webview):**
  (i) `readOrderSurface('wireframe')` is NON-NULL with **14 actions** (**re-cut #3467**; pre-#3467: 4)
  — the PRODUCT's own mount populated
  it, not a test fixture
  (`apps/ui/src/applications/wireframe/components/WireframeEditor.tsx:73` ->
  `registerWireframeOrderSurface`);
  (ii) the shipped builder fed that LIVE surface returns `orderActionCount === 14`, a **NON-EMPTY**
  `orderSurfaceDigest` that EQUALS the ordered triples' digest recomputed in the SAME reading -
  `contentDigest(JSON.stringify(actions.map((a) => [a.id, a.risk, a.undoable])))` through the shipped
  `contentDigest` (`screenOutline.ts:158`) - and `!== EMPTY_ORDER_SURFACE_DIGEST` (`injection.ts:81-83`);
  (iii) **green-green control, same builder, NO surface** (G-522): `orderActionCount === 0` and
  `orderSurfaceDigest === EMPTY_ORDER_SURFACE_DIGEST` - the documented "declares none" branch
  (`injection.ts:200-204`), correct today and staying correct;
  (iv) the ONE `telemetry_spans` read of the ACTUAL turn's `companion.injection`, recorded VERBATIM and
  labelled **FINDING #3245-1 - DISCLOSED, NOT SCORED**. Round 1 read `orderActionCount: 0` /
  `orderSurfaceDigest: "15202279b28c9e"` (the empty-table digest); that hex is a RECORDED OBSERVATION,
  never a pinned expectation. The finding, stated in the row so it cannot be read as a pass: **a placed
  and an unplaced turn are indistinguishable on this field today**, because `screenTurnExtras`
  (`CompanionEntity.tsx:319-324`) builds the facts with no `orderSurface`. If the psql credential wedge
  (G-375) recurs, the named app-pool fallback (`db_connect {connectionId:"builtin-fredo"}` +
  `db_query_execute` over `telemetry_spans`) is accepted, disclosed the same way.
  **FAIL if:** (i) is `null` or not **14** actions; (ii) is not **14**, is the empty digest, or is not the digest
  recomputed from the same live surface in the same reading; (iii) is not `0` + `EMPTY_ORDER_SURFACE_DIGEST`
  (a control that did not fire leaves the reading unproven); or leg (a) prints a hunk. **The (b)(iv)
  telemetry VALUE is never a pass/fail input** - the row fails only if that read is absent, and it must be
  quoted with the finding label.
  **Command control (so an empty diff is a reading, not a dead command):** the same form over a file this
  slice DOES change (`apps/ui/src/shared/order/orderReply.ts`) prints `1 file changed, 45 insertions(+)`.
  **Comparator control (G-520):** the unit suite computes the digest for a supplied surface with one
  declaration's `risk` flipped and asserts it DIFFERS (`injection.test.ts:149-162`) - so "equal" is not
  the comparator's only answer; leg (b)(ii)/(iii) re-executes that discrimination live.
  **Non-goals (stated so the row is not over-read):** no literal digest hex is pinned; the row does NOT
  assert that the turn path supplies the surface (it does not - that is FINDING #3245-1's future spec);
  and "NON-EMPTY digest" is never weakened to "present".
  **Edge (the finding's shape):** a placed and an unplaced turn read the SAME `0` / empty-table digest
  today - the field is PRESENT, not absent, and is not a discriminator until FINDING #3245-1 is fixed.

---

## Pass/fail criteria

1. A row passes only with the named command's **exit status quoted** (`EXITCODE=<n>` from
   `run-exitcode.ps1`, or a sweep script's own `RESULT:` line plus exit code) AND the assertion output; a
   green sentence with no exit code is not a reading.
2. A `[static]` sweep passes only when its script prints (a) its scanned-file count, (b) every resolved
   path it read, (c) its pattern set, and (d) its positive control's observed number. Exit `2` (zero
   scan, missing subject, or a control that did not fire) is a FAILED DRIVE, never a pass.
3. A `[live]` row passes only on **the live receipt its OWN row names** - a `tauri_webview_dom_snapshot` /
   `find_element` receipt, or a live in-webview execution reading (a module read taken in the running
   webview) - PLUS the one `telemetry_spans` reading **where the row names one**. A row that names no
   `telemetry_spans` reading owes none; a live row resting on prose is a FAIL.
4. A count row passes only at the invariant's scope (registry-wide: 1 app, **14** declared, **14**
   executors — re-cut #3467; pre-#3467: 4/4), never at a narrower run.
5. A finish sentence is judged byte-for-byte; case, punctuation and quoting are part of the reading.
6. Any row whose control did not run is recorded as FAILED DRIVE with the missing control named - never
   as PASS.
7. A developer-receipt claim (F-C16) is RE-READ from the posted `## Developer ST-1 — verification` and
   quoted. The tester does not attempt the source mutation (its `edit` grant covers only
   `.opencode/tmp/**`, `.opencode/tests/**` and `references.md`), and a missing receipt FAILs the row.

## Required test data

- **Suites:** `apps/ui/src/shared/order/__tests__/orderClassification.test.ts` (ST-1),
  `orderDecision.test.ts` (ST-2), `orderScopeSeparation.test.ts` (ST-4), plus the edited
  `actionRisk.test.ts`, `wireframeOrderSurface.test.ts`, `orderFlight.test.ts`, `orderReply.test.ts`,
  `useOrderSkillDispatch.test.tsx` (ST-1/ST-2).
- **Sweep instruments (committed, because the tester holds no `grep`/`glob`):**
  `sweep-classification-single-place.ps1`, `sweep-ac3-order-imports.ps1`,
  `sweep-order-module-purity.ps1`, `sweep-ask-copy-source.ps1` - all under
  `.opencode/tests/order-classification/`, run as `powershell -File <path>`.
- **ST-1 owes one receipt** in its posted `## Developer ST-1 — verification`: the R-4a typecheck mutation
  (F-C16), quoted with both exit codes; the tester re-reads it because its `edit` grant cannot touch
  source.
- **Unchanged suites run as the non-vacuity half:** `confirmGate.test.ts`,
  `applications/wireframe/__tests__/orderSurfaceRegistration.test.tsx`,
  `shared/components/companion/__tests__/appOpenReply.test.ts`,
  `shared/doom-mode/__tests__/useDoomModeSkill.test.tsx`.
- **Live surface:** the dev instance (dev-environment skill), Wireframe opened and placed under Fredo
  (composer chip `for Wireframe`); the shipped `llm-skill-call` channel via `tauri_ipc_emit_event`;
  DOM via `tauri_webview_dom_snapshot(type="structure")`; telemetry via the telemetry-query skill
  (`telemetry_spans`, `event_type = 'companion.injection'`).
- **No out-of-repo fixture, no model, no human participant.** Every fixture is built in-suite from the
  shipped declarations.

## Non-functional checks

- **Fail closed:** no ask and no refusal executes, mints a grant or consumes one (F-C8, F-C11).
- **Typed failures:** a refused registration throws `OrderSurfaceRegistrationError`; a coverage failure
  throws `OrderCoverageError` - never a silent skip (F-C3, F-C17).
- **Never a silent destructive action:** the **14** declared triples are asserted unchanged (re-cut
  #3467; pre-#3467: four), so no action is reclassified into a confirm-free path (F-C1, F-C21).
- **No new rendered control:** the ask rides the shipped reply bubble + ticker attribute; no modal, no
  focus move, no new testid (F-C9 asserts `fredo-order-confirmation` is absent; F-C19/F-C20 pin the copy
  source). Styling rows are N/A - this slice adds no styled surface.
- **One vocabulary, one authority (G-494):** `ORDER_RISK_CLASSES` stays the only runtime class list; the
  model maps class -> meaning only (F-C5, F-C6, F-C19).

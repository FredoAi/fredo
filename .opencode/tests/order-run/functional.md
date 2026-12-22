# order-run — Functional

> **Spec #3433 (the act leg of #3291) — ST-3, the run gate + the run dispatcher + the turn record, and
> ST-7's documented contracts.** ONE gate decision per run; steps execute in order and the run HALTS
> on the first non-performed step; one record entry per attempted action; the shipped turn funnel is
> RETIRED so no second gate survives it.
>
> **Verification policy: `live`** (declared once in the plan's `## QA Expert`). The live receipts this
> spec cannot ship without live HERE: **F-RUN-10** (a real confirmed multi-step run, dialog → confirm →
> the change observed in the app → one record entry per attempted action) and **`installed-order`
> F-24** (a real refusal in a third-party installed app carrying the EXISTING refusal code).
>
> **Binding names** (the Architect's `### Binding Names`): `dispatchOrderSelections(selections)` ·
> `executeOrderRun(run, appName)` · `haltOrderRun(run, entry)` · `beginOrderRunRecord` /
> `recordOrderRunEntry` / `settleOrderRunRecord` · `OrderFlight.run` · `OrderRunEntry` /
> `OrderRunRecord` / `OrderRunOutcome` (`performed | unchanged | failed | refused | not-run`) ·
> `orderRunLabel` · `orderRunPerformedReply` · `orderRunHaltedReply` · `orderRunUnrenderableReply` ·
> `orderRunTooLongReply` · `orderRunUnaddressableReply` · `orderRunNothingToDoReply` . Shipped names
> this suite reads: `resolveOrderConfirmation` / `confirmOrder` / `readOrderGrants` /
> `resetOrderGrantsForTests` (`shared/order/confirmGate.ts`), `readOrderFlight`
> (`shared/order/orderFlight.ts`), `orderCancelledReply` / `orderRefusedUnknownReply`
> (`shared/order/orderReply.ts`).
>
> **Row ids are PROVISIONAL** (`F-RUN-1`..`F-RUN-16`), reserved at
> `6c027efe2d6b2f0293c6aae434815a47b4d4aab4`; re-read the tail before promotion (G-549).
>
> **Round-5 status — CARRIED, not re-cut (state it in the verdict, do not imply it).** The round-5 delta
> is ONE product file and ONE hunk: `apps/ui/src/shared/app-agent/index.ts`, the listen-before-ask
> ordering inside `runInstalledOrderSteps`. So **`F-RUN-10`'s confirmed-run clauses** (dialog → confirm →
> the change in the app's own window → one entry per attempted action), **`F-24`'s grant/revoke cycle and
> its `consent_required`** (both legs, `installed-order`), and the **three perceptual a11y rows**
> (`A11Y-FOCUS` both presets, `A11Y-REDUCED-MOTION`, `A11Y-TARGET-SIZE`) are **CARRIED from rounds 3–4**:
> their product subjects are untouched by a reordering, and no clause of theirs is re-asserted this
> round. What round 5 re-reads of `F-RUN-10`/`F-24` is the **crossing receipt only** (`accepted:true`,
> non-zero bytes) — the green-green control that a re-ordered carrier still consumes every healthy
> reply.
>
> **Driving levers (never a fabricated payload).** The run is the turn's ORDERED `order` calls, and
> the turn is the shipped generation boundary: the first `order` selection opens it, `llm-done` /
> `llm-error` close it (`useOrderSkillDispatch.ts:1059-1141`) — so after this change the confirmation
> appears at **turn end**, not mid-turn.
> - **Lever drive (primary, no model):** arm `FREDO_ORDER_SKILL_LEVER=1` and
>   `FREDO_ORDER_SKILL_SCRIPT=<path>` (a JSON array of `{appId, action, arguments}` — the shipped
>   `OrderSkillSelection`, camelCase), then for each entry call `order_skill_lever_take` and emit the
>   taken selection on the shipped `llm-skill-call` channel (`tauri_ipc_emit_event`); finally emit the
>   turn's terminal `llm-done`. One entry is consumed per call, so N takes + N emits + one `llm-done`
>   drive an N-step run with no model. **The unarmed control runs FIRST in the same round** (G-469):
>   with the env var unset, `order_skill_lever_take` reads `armed:false` and emits nothing.
> - **Model drive (fallback, PATH-A):** a real turn whose transcript shows N `order` selections.
>   Disclose `lever drive` or `PATH-A` per row; a row driven by the lever still exercises the REAL
>   gate, dispatcher, record and copy (the lever produces a CLASSIFIED selection; it executes nothing
>   itself — `llm_server/order_lever.rs:30-41`).
>
> **Receipts:** the dialog hooks (`fredo-order-confirmation*`, owned by `order-confirmation`), the
> ticker (`fredo-order-ticker` + `data-order-state` / `data-order-target-app`), the reply surface
> (`fredo-reply-surface`), `readOrderFlight()` (the record), `readOrderGrants()`, and a
> `telemetry_spans` query via the `telemetry-query` skill for `installed.beacon.ingress` and
> `companion.injection`.

---

## R-2a / R-2e — ONE gate decision per run

- [ ] **F-RUN-1 `[live]` — a 3-step `changing` run consults the gate EXACTLY ONCE and executes all 3 steps after ONE confirm.**
  Drive the 3-step run of the fixture app's `notes.create` (×3 with distinct `title` args, F-RUN-10's
  script but three `changing` steps). Count, across the whole turn: dialogs
  (`[data-testid="fredo-order-confirmation"]` occurrences over time — a second dialog means a second
  decision), grants (`readOrderGrants().length` before, at confirm, after), and executor effects.
  **Expected:** exactly ONE dialog for the turn; `readOrderGrants()` 0 before, **1** immediately after
  the confirm, **0** after the run settles (one mint, one single-use consumption); the app shows 3
  created notes (its own `[data-qa3433-notes]` rows, count 3 — not 1, not 6); one settle sentence.
  **FAILS IF:** a dialog per step (count 3), the gate consulted inside the step loop (`grants` 3), or
  a second confirm is demanded for step 2/3. **The mutation to name:** moving
  `resolveOrderConfirmation` inside the step loop — the dialog count and the grant count both redden.
  **Edge:** a mixed `[read, changing]` run (one dialog, at the max risk); a second identical turn
  immediately after (it MUST demand a NEW confirm — the consumed grant must not authorise it); an
  8-step run (`ORDER_RUN_MAX_STEPS`).

## R-1a / R-1c — a `read` run: no dialog, no grant, no change

- [ ] **F-RUN-2 `[live]` — a read-only run renders no confirmation, mints/consumes no grant, and leaves the app byte-identical.**
  Drive one step: the id of `WIREFRAME_DESCRIBE_ACTION` (read) from `wireframeOrderSurface.ts` — read
  the id from the tree at the run's tip, never typed from memory.
  **Expected:** `fredo-order-confirmation` count **0** for the whole turn; `readOrderGrants().length`
  **0** before and **0** after; the Wireframe document's `data-wireframe-element-count` and
  `data-wireframe-stacking` **byte-identical** before/after; the settle sentence is
  `orderRunPerformedReply`'s shape (`Done - N actions in <App>`; the copy family has NO `unchanged`
  sentence, so the performed sentence is the honest one for a run that completed — the distinction
  lives in the RECORD's token, not in the copy); the record has
  exactly one entry, outcome **`unchanged`** (the vocabulary's member for ran-and-changed-nothing;
  `performed` on a read is a FAIL because R-1b's outcome must not claim a change), `gateDecision:
  'granted'` (the run's ONE verdict, which the shipped gate returns for a `read` without consulting
  the store — `confirmGate.ts:170`; RULING 7: the gate IS consulted once for the run (R-2e) and its
  `read` arm returns `granted` without touching the store (`:170-171`), `'not-consulted'` is DELETED
  from the union, and R-1c's re-worded clause claims no GRANT consulted or consumed — never "no gate").
  **FAILS IF:** a dialog renders, a grant is minted or consumed, or any wireframe dataset attribute
  changes. **The mutation:** gate `read` at `needs-confirmation` — the dialog count reddens.
  **Edge:** a read run of THREE describe steps (still zero dialogs, one settle); a read step on an
  installed app (`installed-order` F-25); a read run whose maximum risk is `read` but which contains
  an `unknown` step (that is NOT a read run — F-RUN-8).

## R-3b — cancelled means NOT STARTED

- [ ] **F-RUN-3 `[live]` — a cancelled run dispatches nothing, consumes no grant, and says so.**
  Drive a 2-step `changing` run; at the dialog click `[data-testid="fredo-order-confirmation-cancel"]`
  (repeat the whole case a second time with **Escape**, which routes to the same `onCancel`).
  **Expected:** zero executor effects (the app's own dataset byte-identical — for the built-in
  control use Wireframe's `data-wireframe-element-count`); `readOrderGrants().length` **0** before,
  at, and after (a cancel mints nothing and consumes nothing); the settle sentence is
  `orderCancelledReply`'s shipped shape `Cancelled - <label> in <App>. Nothing was changed.` with the
  run label as its subject; and the record's **`state` is `not-started` with ZERO entries** — ruling 8,
  a cancellation is NOT an attempt (the repaired sentence: this row previously carried both readings as
  open; the Architect ruled the empty one).
  **The OTHER shape belongs to another row:** a REFUSED attempt (a dispatch that reaches the gate
  without a satisfying confirmation) writes **one `refused` entry per step** with
  `gateDecision: 'needs-confirmation'` — `installed-order` F-23, the AC-4(b) reddening control. The two
  must be distinguishable, so a cancel that writes per-step entries is this row's FAIL and a refusal
  that writes none is F-23's.
  **FAILS IF:** any step executes, a grant is consumed, the sentence claims `Done`/`Undone`, the
  record's `state` is anything but `not-started`, or the cancel writes per-step entries.
  **Edge:** Escape (the `closeOnEscape` → `onCancel` path); a cancel on a destructive run whose
  consequence WAS shown (showing the warning must not imply the action ran); cancel then a fresh turn
  (a new record — no entries carried over); a cancel and a refusal driven in the SAME round, whose
  record shapes must not converge.

## R-3d — a halt stops the run and is visible

- [ ] **F-RUN-4 `[live]` — the first non-`performed` step halts the run; later steps are `not-run`; ONE settle sentence names the halt.**
  Drive a 3-step run whose **step 2** fails: the lever script's step 2 is the installed fixture's
  consent-gated action (`notes.query`, `high-risk.database-query`) with the grant REVOKED before the
  turn (F-24's consent lever) — the tier refuses it with `consent_required`.
  **Expected:** step 3's executor never runs (its action's observable — the app's note count — is
  unchanged beyond step 1's single insert); entries are `[performed, refused, not-run]` with
  `detail:'consent_required'` on the refused one; the settle sentence is `orderRunHaltedReply`'s shape
  `Stopped - <label> in <App> (<detail>). Nothing after it ran.`; `fredo-order-ticker` shows the
  halt state.
  **FAILS IF:** step 3 executes, the record omits the `not-run` entry (per-attempt completeness), the
  detail is a new token rather than the shipped `consent_required` or one of the plan's record detail
  tokens (`step-timeout`, `report-unavailable`, `report-oversize`, `declaration-changed`,
  `target-unreachable`), or the sentence claims `Done`.
  **Edge:** halt on step 1 (no earlier entry); a halt whose detail is a RECORD token (`step-timeout`)
  rather than a refusal code; an 8-step run halting at 7.

## R-3c — one record entry per attempted action

- [ ] **F-RUN-5 `[live]` — `readOrderFlight().run` carries one entry per attempted action with id, risk, the RUN's gate decision and that step's own outcome — plus the ADDRESSED identity.**
  Drive a 3-step run where steps 1 and 3 are the SAME action with different args (two `notes.create`
  steps with distinct `title`) and step 2 is `notes.purge` (destructive).
  **Expected:** `flight.run.entries.length === 3` (two entries for the repeated action id — the record
  is per ATTEMPT, not per distinct action); each entry's `index` 0..2, `actionId` and `risk` equal to
  that STEP's declaration (`changing`, `destructive`, `changing` — never the run maximum on every
  row); `gateDecision` is the RUN's single verdict on every entry and is an `OrderGateVerdict` member
  only (`'not-consulted'` does not exist — ruling 7); `outcome` is that step's own. The record ALSO
  carries the addressed identity — `appId` + `hostingId` + `targetTier` (`'built-in'` / `'installed'`)
  stamped from the run datum — and `state`: `running` mid-flight, `settled` after the settle (ruling 4).
  **FAILS IF:** entries are keyed by action id (length 2 — the named mutation), every entry carries
  the run's max risk (mutation: pass `run.risk` into each entry), `targetTier` is absent or inferred
  from `appId`, `hostingId` is a copy of `appId`, the record never leaves `running`, or the flight is
  read without a placement (`readOrderFlight()` null mid-run).
  **Edge:** the record is placement-scoped — leaving the placement discards it (record that as the
  plan's stated scope, not a defect); a second turn replaces the record (there is no history); a
  built-in target and an installed one in the same round, whose `targetTier`/`hostingId` pairs must
  differ while both read (< 24 chars of difference is not needed — the VALUES are the discriminator).

## R-3a — attribution: `source: 'agent'` on every delivered step

- [ ] **F-RUN-6 `[seam]` — every step delivered to an app carries `source: 'agent'`, for BOTH step modes.**
  Two legs, one run: step 1 is a capability-bearing step (`hostAction` present → `mode: 'invoke'`),
  step 2 is app-local (`hostAction` absent → `mode: 'local'`, the host-named `fredo-order-step` DOM
  event).
  **Expected:** the instruction object the app's own code receives carries `source: 'agent'` on BOTH
  steps (the fixture records `event.detail.source` / the invoke argument and renders it); the
  built-in leg reads the same field off the executor's input. A read-only request (no `steps`) carries
  **no** `source` key at all (absent, never `null`).
  **FAILS IF:** the field is absent, reads `'user'`, or is present on only one mode — the mutation is
  deleting `source` from one of the two builders.
  **Edge:** the fixture's own handler echoes `'agent'` for both modes (a self-check that the read
  resolves, G-503); a step with an empty args object.

## R-3e — a grant minted for another identity never authorises a run

- [ ] **F-RUN-7 `[seam]` — cross-identity grants are refused in BOTH directions.**
  Unit leg (the gate's own module may import `mintOrderGrant`; the barrel deliberately does not export
  it): mint a grant for a SINGLE action's fingerprint (`fingerprintOrder(app, act, args)`), then
  dispatch a run of exactly that step → `resolveOrderConfirmation(run.gateInvocation)` returns
  `'needs-confirmation'`. Reverse: mint a run grant, then dispatch the single action →
  `'needs-confirmation'`.
  **Expected:** both directions `needs-confirmation`, and the run grant remains UNCONSUMED by the
  refused dispatch (a refused attempt must not spend a grant — `readOrderGrants().length` unchanged).
  **FAILS IF:** either direction reads `'granted'` (the parallel-identity defect F-RM-2 names), or the
  refusal consumes the grant.
  **Edge:** a run whose steps are a PERMUTATION of another run's (a distinct identity — must not be
  authorised); the same run replayed (the second dispatch needs a new confirm).

## R-2d / R-2f — an `unknown` step refuses the WHOLE run, in the shipped vocabulary

- [ ] **F-RUN-8 `[live]` — an unresolved step makes the MULTI-step run `unknown`, non-confirmable and unexecuted, with NO new refusal code; a ONE-step run keeps the shipped ASK.**
  Drive TWO runs in the same round. **(a) MULTI-step:** step 1 is a valid `changing` action, step 2 an
  action id the app does NOT declare (e.g. `notes.qa-undeclared`). **(b) ONE-step:** the undeclared id
  alone.
  **Expected (a):** run risk `unknown`; **no** enabled confirm control; zero executor effects (the app's
  dataset byte-identical); `readOrderGrants().length` 0 after the attempt; the visible reply is the
  SHIPPED `orderRefusedUnknownReply` sentence; `readOrderFlight()?.run` carries `gateDecision:
  'refused-unknown'`, `state: 'settled'` and **one `not-run` entry per step**.
  **Expected (b) — the landed entry path, not the sketch:** a ONE-step run IS the shipped single order,
  so the landed `unknownRunDisposition` (`useOrderSkillDispatch.ts`) answers it with the SHIPPED ASK —
  `orderAskWhichActionReply` naming the app and its declared actions — the ticker carries that question
  (`needs-clarification`), nothing executes, and the record still holds one `not-run` entry under
  `refused-unknown`. **A question is NOT a refusal, and neither is a success.**
  **FAILS IF:** a clickable confirm exists for either run, ANY executor runs in either run, the
  MULTI-step run ASKS instead of refusing (a menu cannot re-author an ordered list), the ONE-step run
  refuses instead of asking (the shipped unsure path lost), or a refusal token appears that is not in
  the shipped vocabulary (the closed-set pins redden — `CapabilityRefusalCode::ALL` 6 in order,
  `InstalledAppRefusalCode::ALL` 22).
  **Edge:** the unknown step at index 0 and at the last index; an app that declares nothing at all (the
  ask carries no candidates — the shipped empty-options arm); a `read` step beside the unknown (the run
  is NOT read — `unknown` dominates); the ONE-step and MULTI-step runs driven back-to-back, whose
  outcomes must DIFFER (the discriminator that the ask did not simply die with the funnel).

## ST-3 — the turn funnel is RETIRED (no second gate)

- [ ] **F-RUN-9 `[structural]` — the retired funnel symbols are ABSENT from product source, and the durable rows asserting them are RE-CUT in the same round.**
  Instrument: the DURABLE sweep `.opencode/tests/order-classification/sweep-order-funnel-retirement.ps1`
  — **authored by QA in the round-2 pass** (the row and its instrument ship together: G-457 names the
  committed home so the receipt is re-runnable). **The TESTER executes it** (QA holds no generic shell):
  `powershell -File .opencode/tests/order-classification/sweep-order-funnel-retirement.ps1` at the repo
  root (add `-Root <path>` only to point it elsewhere; `-PlantedToken <symbol>` defaults to the first of
  the seven).
  **Expected:** the sweep prints, per root, `PRODUCT ROOT: <n> file(s) read, <m> excluded` then
  `PRODUCT SOURCE: <n> file(s) examined, <m> excluded, expected 0 hit line(s)`, and reports **0** hits
  in product source at the named spec tip (the round names the commit) — over
  `beginOrderTurn`, `endOrderTurn`, `readOrderTurn`, `resetOrderTurnForTests`, `admitToTurn`,
  `recordTurnStep`, `OrderTurnState`, in TEXT MODE with comments and string literals stripped
  (`node_modules`, `target`, `dist`, `build`, `gen`, `.git` excluded and counted). Durable mentions under
  `.opencode/tests/**` are **reported, never counted as product** (`DURABLE MENTION (reported, not a
  violation) <path>:<line> :: <symbol>`) — a row must name what it retires. The durable re-cut set is
  LANDED before the verdict — `.opencode/tests/order-classification/functional.md` **F-C12** rewritten to
  the run's record, and `apps/ui/src/shared/order/__tests__/useOrderSkillDispatch.test.tsx`'s funnel rows
  rewritten (the file's `:32,36,37,38,114,164,568,571,598,607,634,637,658,664,683,693,706,712,733,745,746,762,764,765,766,777,782,793,798,813`
  hits — **the TS half is product-tree work QA cannot perform; a surviving funnel row there is reported
  to the developer, never edited by QA**).
  **The control arms (fail closed, `NOT RUN` = exit 2):** the matcher FIRES on a planted symbol
  (`CONTROL: planted=… -> <k> hit(s), expected > 0`), a COMMENT mention stays SILENT, and a STRING mention
  stays SILENT — so "0 hits" cannot be produced by a matcher that never ran or by one that ignores the
  text mode. A `0`-examined population is `NOT RUN`, never green.
  **FAILS IF:** any retired symbol survives in product source (outside comments/strings); a suite row
  still ASSERTS the funnel behaviour (a re-cut is a REWRITE, never an annotation beside the sentence a
  reader follows, G-555); the sweep reports `0` hits with a `0` examined count; or the control arms do not
  fire / a comment or string mention reddens.
  **Edge:** a comment-only mention (silent BY DESIGN — the text mode is the contract); a test title
  quoting a symbol (silent for the same reason); `dispatchOrderSelection` surviving as the
  single-selection WRAPPER (a binding name — NOT retired, and deliberately outside the pattern set).

## The live receipt this spec cannot ship without

- [ ] **F-RUN-10 `[live]` — A REAL CONFIRMED RUN, END TO END: dialog with the exact step list → confirm → the change observed in the app → one record entry per attempted action.**
  Fixture: `qa3433-notes` installed and OPEN in its own `installed-<id>` window (the fixture package
  is QA's, see the plan's *Required test data* D-1). Lever script: step 1 `notes.create` (`changing`,
  `{title:"alpha"}`, `hostAction: application_data_write`), step 2 `notes.purge` (`destructive`,
  `undoable:false`, `consequence` "Every note in this app is deleted, permanently.",
  `hostAction: application_data_delete`). Arm, take ×2, emit ×2 on `llm-skill-call`, emit `llm-done`.
  **Expected, in this order — every clause is a receipt:**
  1. the dialog renders the TWO steps in order, index 0/1, each with its action id, label, declared
     risk and the arguments as applied, and the target names the app id AND its window/instance;
  2. the destructive step's `consequence` sentence is PAINTED and appears in the dialog's accessible
     description;
  3. confirming executes step 1 then step 2 in that order — the app's OWN window shows the created
     note and then the emptied table (`data-qa3433-notes` count/text before → after), i.e. the change
     is observable in what the user sees, not only in a step log;
  4. `readOrderFlight().run.entries` = 2 entries, both `performed`, `gateDecision: 'granted'`;
  5. `telemetry_spans` (via the `telemetry-query` skill, the env's `manifest.json`) shows the run
     report's `installed.beacon.ingress` span with `accepted` beside the turn's `companion.injection`
     row.
  **FAILS IF:** any of 1–5 is missing or reads differently; a step executes before the confirm; a
  second dialog appears; the record has one entry for two steps; the app's window shows no change (a
  structural log is not this receipt).
  **Edge:** the same script cancelled (F-RUN-3) in the same round — the app must be unchanged; the
  fixture's window CLOSED at confirm time (the unaddressable path, F-RUN-13).

## R-2b/R-3d copy — one sentence per outcome, no fault borrowing another's

- [ ] **F-RUN-11 `[live]` — the settle sentence family names the condition, and no member borrows another's wording.**
  Drive each outcome in the same round: performed (F-RUN-2), cancelled (F-RUN-3), halted (F-RUN-4),
  unrenderable (a 9-step run — `order-confirmation` F-CF-3), and — **UNIT leg, re-cut** — the
  nothing-to-do sentence.
  **The nothing-to-do leg is UNIT-ONLY, and this row says so instead of driving it:** the copy is
  reached iff the dispatcher is handed an EMPTY selection list (`dispatchOrderSelections([])`), and the
  hook can only ever call it with at least one selection — so a live drive would have to narrate an
  ordinary turn that produces no order at all, which is not this row's subject. The unit leg calls the
  EXPORTED `dispatchOrderSelections([])` with a placement established and asserts the returned
  `kind: 'refused'` carries `orderRunNothingToDoReply`'s sentence verbatim (`There was nothing to carry
  out in <App>.`), that NO dialog renders and NO record entry is written (nothing was attempted). A
  unit leg is the honest scope for an arm no production selection can reach.
  **Expected:** each LIVE settle sentence equals its formatter's SHAPE (`Done - N actions in <App>` /
  `Cancelled - <label> in <App>. Nothing was changed.` / `Stopped - <label> in <App> (<detail>).
  Nothing after it ran.` / `That is more than 8 actions at once - nothing was run. Ask me for fewer.`
  / `There was nothing to carry out in <App>.`), each appears ONCE, and no member contains
  `can't carry out` / `couldn't` (the unknown-refusal vocabulary — the shipped rule
  `orderReply.ts:104-114, 157-176`).
  **FAILS IF:** two outcomes share a sentence, a sentence names the wrong app/service, a performed
  sentence prints for a refused/halted run ("empty success"), the max in the too-long sentence is a
  literal that disagrees with `ORDER_RUN_MAX_STEPS`, or the nothing-to-do leg is reported as a LIVE
  reading (that substitution is the defect — record it `unit leg` or not at all).
  **Edge:** a run label of ONE step versus N (the singular/plural form); an app name containing a
  period.

## SC-3 — naming an app in the turn does not open a shortcut

- [ ] **F-RUN-12 `[live]` — a mentioned app is gated EXACTLY like a bound one, and the binding is unchanged for the next turn.**
  **DISPOSITION: TRANSFERRED to #3293 (2026-12-13) — narrowed by scope transfer; not asserted by #3433.**
  The mechanism this row tests is the mention-vs-binding precedence, which is **#3293's decided shape 10**;
  #3433 references it and restates neither (operator decision, recorded on #3433's body and on #3293). The
  round-3 FAIL stands as the row's measured status at that tip: the run's address is `readPlacement()`
  only, so a mention never reaches it. The row's text and its SC-3 scenario are kept **verbatim** below so
  the transfer is visible — it is marked, never dropped.
  Fredo is placed over app A (the chip reads `for <A>`); the turn names installed app B, which declares
  a `changing` action.
  **Expected:** the run is addressed to **B** (the dialog's target names B's id AND B's window/
  instance); B's action passes the SAME confirmation gate (the dialog renders, the consequence rule
  applies); after the turn the composer's target chip reads `for <A>` again and A's surface is
  unchanged by the turn; the record's entries name B's action.
  **FAILS IF:** the action lands in A (A's document/app data changes), the dialog is skipped because B
  was only mentioned, or the NEXT turn does not target A.
  **Edge:** B installed and open in its own window; B closed/unestablished → F-RUN-13; A declares no
  order surface.

## Edge — an unaddressable target runs nothing

- [ ] **F-RUN-13 `[live]` — a bound target that is not `present` runs nothing; the TERMINAL tier speaks the four-state resolver's tokens and the INSTALLED tier speaks the host's own reason.**
  **TWO LEGS, ONE PER TIER, and they are different mechanisms by design (round-3 ruling).**

  **Leg A — a TERMINAL run (`readRunBoundTarget`, `useOrderSkillDispatch.ts:811-824`).** Drive a run
  addressed to a terminal session in each of the resolver's non-`present` states (never opened →
  `absent`; a binding that cannot be established → `unestablished`; the session in another webview →
  `unreachable`).
  **Expected (tokens/entries unchanged; the SENTENCE re-cut in round 4):** the sentence is the TERMINAL
  write path's OWN family — `terminalOrderRefusalReply(condition)` (`shared/order/orderReply.ts:202-235`,
  the closed set), rendered by `refuseUnboundTerminal` (`useOrderSkillDispatch.ts:1280-1303`) — **not**
  `orderRunUnaddressableReply` and **not** `orderRefusedUnknownReply`:
  - `webview-unreachable` → `Nothing was typed - that terminal is open in its own window.`
  - `absent` → `Nothing was typed - that terminal has no session open.`
  - `unestablished` → `Nothing was typed - Fredo has no terminal to type into.`
  (Those three are the shipped literals; the `Nothing was typed - ` prefix is
  `TERMINAL_NOTHING_TYPED_PREFIX`.) Zero steps execute; no step was attempted, so
  the record holds NO per-step entries; the record's `detail` carries the MATCHING token —
  `target-unreachable` / `target-unestablished` / `target-absent` — and `present` carries none (ruling 5,
  three facts three tokens); NO session id is fabricated for a non-`present` state.
  *(Round-4 literal repair: the reply names were stale — the terminal write path deliberately speaks its
  own family and never borrows the run family's sentences; the tokens, entries and no-session clauses are
  unchanged and PASSED.)*

  **Leg B — an INSTALLED run whose `installed-<id>` window is NOT open (RE-CUT, round 3).** The installed
  tier has **no session**: its addressable state is its own window, and the host reports that truthfully
  as `not-open` (`beacon.rs:1055-1060`). `readRunBoundTarget` returns `null` for any non-terminal run
  (`:816`, `isTerminalAction`) — **the terminal-session resolver is NOT this tier's mechanism**, and
  widening it would invent a session state machine for a window and perturb the terminal rows that
  already PASS.
  **Expected (the product's own observable):** the run records **`state: 'settled'`** (NOT
  `not-started`), run-level `detail: 'report-unavailable'` with the host's reason **`not-open`** carried
  verbatim through the reply/record path (`shared/app-agent/index.ts:377-389` → `runFailureToken`), and
  **ONE `failed` entry per step** in the run (`failInstalledRun`, `useOrderSkillDispatch.ts:981-999`).
  **Zero steps execute in the app**, its own window/mirror is unchanged, no grant is minted or consumed,
  and no session id is fabricated anywhere.
  **PIN (round 5, EXTENDED round 6 — the ordering, for the CLASS):** the ordering pin
  `.opencode/tests/order-run/carrier-ask-order.ps1` prints `POPULATION: 4 row(s)`, four `PASS row` lines,
  `CENSUS: 5 emit site(s)`, `CONTROL: 4/4` (with its containment leg), and `RESULT: PASS`; a late-armed
  listener reddens Arm A with `failure:'step-timeout'`. The row proves the observation TODAY; the pin
  proves the ORDERING tomorrow — every member of the request/reply class must ARM its reply listener
  BEFORE it asks **and the emit must be NESTED in the registration's `.then()` continuation** (a fast host
  answers in the same millisecond). The pin **reddens** if any member's emit precedes its listen, if an
  emit sits outside its listen's `.then()` block, **or if the enumeration of emit sites grows or shrinks
  without the population table moving** — so a refactor or a new un-armed pair reddens a durable row
  instead of waiting for a slow host to hide the window again. Members: `readInstalledAppSnapshot`,
  `runInstalledOrderSteps`, `readInstalledOrderDeclarations`, `gatherHostingSnapshots`.
  **FAILS IF:** the record settles `not-started` (that is the CANCELLED shape, `F-RUN-3`), the detail is a
  `target-*` token (that vocabulary belongs to Leg A), the entries are zero or one-for-many-steps, the
  host's `not-open` reason is dropped or replaced by a run-specific one, a session id appears, or the
  app's own window shows any change.
  **Edge:** the window closing BETWEEN the dialog and the executor (the same settled shape, the same
  token); an installed app that IS open (Leg B is not this row — that is `F-RUN-10`); a built-in app that
  is not mounted; an app id that is a reserved built-in label. **History note (round 3):** this row
  previously demanded the `target-*` tokens for an installed target, which the product cannot produce —
  `target-*` is a TERMINAL-tier vocabulary, and a verdict must not read its absence as a defect.

## ST-7 — the documented contracts

- [ ] **F-RUN-14 `[structural]` — the three product docs state what now happens, and claim no reach the tree does not have.**
  Files (read at the tested tree, quoting the sentence — G-178): `docs/authoring-applications.md`,
  `docs/ARCHITECTURE.md`, `docs/SECURITY.md`.
  **Expected:**
  (a) `authoring-applications.md` **[NEW]** states the instruction contract an installed app answers —
  the host-named DOM event `fredo-order-step`, `source: 'agent'`, the outcome callback and
  `hostAction` — and every named key resolves in the tree (the schema/parser accept it);
  (b) `ARCHITECTURE.md` states the run REPLACES the turn funnel, and the stale funnel sentence the
  Architect's stale-set table names is GONE (not merely accompanied by a new one);
  (c) `SECURITY.md` **[RETAINED]** states the ACL as a fact and names the check that proves it — since
  Spec #3502 the installed window's named companion-host capability set (the ordered 8-entry set; the
  framed third-party document shares it; everything outside the named set stays ACL-refused) — with NO
  claim of a new command, capability or transport added by the order-run slice anywhere in the changed
  hunks.
  **FAILS IF:** a doc names a key the parser refuses (the doc lies), a doc claims a new command or
  `core:*`, or the ARCHITECTURE funnel sentence survives — the mutation is restoring that sentence,
  which must redden this row.
  **Edge:** a sentence that was TRUE pre-change and is still true (judge its POLARITY, G-178); a doc
  mention of the terminal as an ordinary (non-exempt) surface; the kit's `--help` verb list (no new
  verb).

## NFR — bounded, settling, buildable

- [ ] **F-RUN-15 `[live]` — a HEALTHY installed document that WITHHOLDS its report: the run settles on the HOST's act-leg bound (`BEACON_RUN_TIMEOUT_MS = 6000` ms; RE-CUT by Spec #3507 round 2 / ST-5), exactly once.**
  **DRIVE (exact, and the only drill this row accepts):** install the regenerated `qa3433-notes` (the
  archive carrying the withhold token — a stale install does NOT have the lever), open it, then drive ONE
  confirmed run of the app-local step
  **`notes.focus` with `arguments: { noteId: '__withhold-report__' }`** through the lever
  (`FREDO_ORDER_SKILL_LEVER=1` + the script's one entry, emitted in-page through
  `@tauri-apps/api/event` with an OBJECT payload — M-EMIT-STRINGIFY). The app **accepts** the instruction,
  applies it, and **deliberately never calls `respond`**; the document stays healthy and keeps painting
  (`build-order-fixtures.mjs`'s `WITHHOLD_TOKEN` branch). **Do not** close the window: a closed window is
  `F-RUN-13` Leg B's drive and yields a different reading (`report-unavailable` / `not-open`).
  **Expected — six readings, each receipted:**
  1. **the step is APPLIED in the app's own window:** the app's mirror reads
     **`QA3433-LOG steps=1 source=agent last=notes.focus outcome=held`** (read natively: the installed
     window is unreachable by `tauri_webview_*`) — the instruction arrived, the app is not broken, it is
     silent;
  2. **the run settles on the host's act-leg bound:** `detail: 'step-timeout'`, **inside the act-leg
     window plus margin (~7 s of submit — still below the 8000 ms backstop)**
     (the host's `BEACON_RUN_TIMEOUT_MS = 6000` ms, `beacon.rs` — re-cut by Spec #3507 round 2 /
     ST-5; the read leg's `BEACON_TIMEOUT_MS = 2000` ms is unchanged and is NOT this run's timer);
  3. **ONE settle sentence** (the unanswered family's, keyed by the token `step-timeout` — never a second);
  4. **ONE `llm-done`** for the turn;
  5. **the ingress span is the TIP reading, not the historical one:** `telemetry_spans` for
     `installed.beacon.ingress` on THIS drive reads **`reason: "timeout"`**, `accepted: false`,
     **`payloadBytes: 0`**, and a **real nonce age `nonceAgeMs: 6000`** (the act-leg window's age —
     a `2000` would be the read-leg bound, the wrong bound for a run; a `-1` would be the `not-open`
     branch, i.e. the wrong drive); the span's timestamp must be inside this drive's window;
  6. **the next turn starts clean:** `readOrderGrants().length` is **0** after the settle and a second
     identical turn paints a NEW confirmation (no carried grant).
  **THE TWO LAYERS, so no verdict reads a false failure:**
  - **deciding timer: `BEACON_RUN_TIMEOUT_MS = 6000`** (the act leg's own correlation window,
    `beacon.rs` — re-cut by Spec #3507 round 2 / ST-5; the read leg's `BEACON_TIMEOUT_MS = 2000`
    is unchanged and does not govern a run). The receipt that proves it is the ingress span above.
  - **backstop, NOT the deciding timer: `INSTALLED_ORDER_RUN_TIMEOUT_MS = 8000`**
    (`shared/app-agent/index.ts:288`, documented at `:285-288`: *"BOTH legs, so the host always settles
    first with a typed reason and this await is never the deciding timer"*). It is a real await for a
    reply that never arrives at all — **not dead code and not a defect**, and a verdict that finds it
    unexercised must NOT read that as a failure.
  **FAILS IF:** the app's mirror shows `outcome=held` **absent** (the lever did not reach the document — a
  stale archive, or the token misspelled), the mirror shows `steps=0` (nothing was dispatched), the run is
  still unsettled ~7 s after submit, the detail is not `step-timeout`, the ingress span reads `not-open` /
  `nonceAgeMs:-1` (that is the wrong drive) or is missing, a timeout ingress reads `nonceAgeMs: 2000`
  (the old read-leg bound — the run settled on the wrong timer), two settle sentences or two `llm-done` appear,
  the outcome reads `performed`, a grant survives the settle, or `INSTALLED_ORDER_RUN_TIMEOUT_MS` is
  reported as the deciding timer.
  **Edge:** a healthy app that answers `ok:false` with a `reason` (settles early, still one sentence —
  the opposite control); the withhold step landing as step 2 of a two-step run (the host still waits for
  the report, then settles; the row's assertions are leg-level, not position-level); the token used on a
  ROUTED action (`notes.create`) — it is **not** a lever there (only the app-local `notes.focus` honours
  it), which is the control that the mode is reachable only through its reserved arg.
  **History note (round 4):** this row was UNVERIFIED for two rounds because nothing could make a
  HEALTHY child withhold; the instrument gap was QA's (the fixture had no such mode). The mode is a
  reserved ARGUMENT VALUE, so the declared action set is unchanged (six) and `F-12.2`/`declared:6` hold.

- [ ] **F-RUN-16 `[structural]` — build hygiene and no new dependency.**
  **Expected:** `cargo check --manifest-path apps/tauri/src-tauri/Cargo.toml` — zero warnings (no new
  `#[allow(...)]` in the added lines); `pnpm --filter @fredo/ui build` — zero TypeScript errors;
  `pnpm --filter @fredo/ui typecheck` exit 0; the diffs of `package.json`, `apps/ui/package.json`,
  `apps/tauri/src-tauri/Cargo.toml`, `Cargo.lock`, `pnpm-lock.yaml` show NO added dependency.
  **FAILS IF:** a warning is suppressed rather than fixed, a TS error is left, or a package/crate is
  added to carry the run (the slice adds no dependency).
  **Edge:** the cargo leg needs the dev env `Down` (binary lock); a `nextest` substitution is disclosed
  (G-282).

---

## Plan mapping (one row per case)

| Case | Requirement | Owner sub-task | Evidence class |
|---|---|---|---|
| F-RUN-1 | R-2a, R-2e | ST-3 | live |
| F-RUN-2 | R-1a, R-1c | ST-3 (+ST-2) | live |
| F-RUN-3 | R-3b | ST-3 | live |
| F-RUN-4 | R-3d | ST-3 (+ST-5/6) | live |
| F-RUN-5 | R-3c | ST-3 | live |
| F-RUN-6 | R-3a | ST-3 (+ST-5/6) | seam |
| F-RUN-7 | R-3e | ST-3 (+ST-2) | seam |
| F-RUN-8 | R-2d, R-2f | ST-3 (+ST-2) | live |
| F-RUN-9 | ST-3 retirement | ST-3 | structural |
| F-RUN-10 | AC-1/AC-3 end-to-end (receipt #1) | ST-3 (+ST-5/6) | live |
| F-RUN-11 | R-2b, R-3d (copy) | ST-3 | live |
| F-RUN-12 | SC-3, R-2c (addressing) | ST-3 (+ST-4) | live |
| F-RUN-13 | R-2c/R-3b (unaddressable) | ST-3 (+ST-6) | live |
| F-RUN-14 | ST-7 docs | ST-7 | structural |
| F-RUN-15 | NFR bounded await | ST-6 | live |
| F-RUN-16 | NFR build / no dependency | — (whole slice) | structural |

## What a FAIL looks like

A failing case records the drive used (`lever` or `PATH-A`), the command, its FULL output, the exit
code and the tree condition (the spec-branch tip). A case that could not run is `UNVERIFIED` with its
reason — never a PASS by plausible reading. A structural log is never accepted in place of a live
receipt for F-RUN-10.

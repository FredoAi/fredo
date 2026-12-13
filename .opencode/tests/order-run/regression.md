# order-run — Regression

> **Must not change** while ST-3 replaces the turn funnel. These are the shipped order loop's
> invariants; a red row here means the run superseded something it was only supposed to supersede.
>
> **Verification policy: `live`** (declared once in the plan's `## QA Expert`; the `structural` arm).
>
> **Round-5 status — CARRIED, not re-driven.** Round 5's delta is a reordering inside ONE carrier
> function (`runInstalledOrderSteps`, `shared/app-agent/index.ts`): no order-model, gate, dialog, theme
> or consent surface moves. So this suite's rows are **byte-identical and carried**, and the round's own
> regression claim is the **green-green control** — `F-RUN-10`, `F-RUN-1`, `F-25`, `F-24`, `F-RUN-4` and
> `F-23` re-read for their **crossing receipt only** (`accepted:true`, non-zero `payloadBytes`), proving a
> re-ordered carrier still consumes every healthy reply. `F-RUN-10`'s
> confirmed-run clauses, `F-24`'s grant/revoke cycle with `consent_required`, and the three perceptual
> a11y rows are carried from rounds 3–4 on that basis.

## The single-action dialog is BYTE-IDENTICAL

- [ ] **R-RUN-1 `[live]` — a one-step run's dialog is the SHIPPED BODY PLUS exactly one added block.**
  **Expected:** for a run of ONE step the dialog's shipped subtree is untouched — `fredo-order-confirmation`,
  `-verb`, `-consequence`, `-confirm`, `-cancel` all present with their shipped text —
  `data-order-undoable` matches the step, the payload group renders exactly when the declaration
  carries the `text` argument (the shipped conditional, `OrderConfirmation.tsx:288-300`), the
  `aria-labelledby` still resolves to the title, Cancel still holds initial focus, and the ONLY added
  nodes are the run's own block (target row + one step row).
  **Why not a whole-dialog byte comparison:** R-2c requires the ordered list for a run and a one-step
  run IS a run, so the block renders at `count === 1` (the UI/UX GAP-1 reading). The regression claim
  is therefore "the shipped subtree is untouched plus exactly one added block", asserted as a NODE SET
  comparison against the shipped single-action dialog — never a whole-dialog byte equality, which the
  AC makes unsatisfiable (and which would pass while the path is broken anyway, G-585).
  **FAILS IF:** the step block replaces the verb/consequence/payload, the payload group renders for an
  action that declares no payload, focus lands on Confirm, or the added node count is anything but the
  target row plus one row per step.
  **Edge:** an action declaring no args; an irreversible single step (the consequence variant).

## `confirmGate.ts` is NOT edited — the run reuses the sole mint

- [ ] **R-RUN-2 `[structural]` — the gate module is unmodified and its truth table is green.**
  **Expected:** `git diff --stat <base>..HEAD -- apps/ui/src/shared/order/confirmGate.ts` prints
  nothing; `pnpm --filter @fredo/ui test:run shared/order/__tests__/confirmGate` green, including the
  truth table: `read ⇒ granted` (store NOT consulted, NOT consumed), `changing/destructive ⇒
  needs-confirmation` without a grant and `granted` with one (single use), `unknown ⇒ refused-unknown`
  (store never consulted).
  **FAILS IF:** the run's gate shape forced an edit to `confirmGate.ts` (a second mint site), or the
  `read` arm starts consulting the store.
  **Edge:** the grant bound `ORDER_GRANT_LIMIT = 20`; a consumed grant reported by
  `hasLiveOrderGrant` as dead.

## The shipped built-in executors still dispatch

- [ ] **R-RUN-3 `[live]` — the built-in executors are reached unchanged, including the terminal's destructive write.**
  **Expected:** `wireframe.element.fill` / `wireframe.element.delete` / the new-document action (ids
  read from `wireframeOrderSurface.ts`) and `terminal.run_command` still perform through the run with
  their shipped effects; `terminal.run_command` still renders the per-command confirmation with the
  payload group and still refuses when its four-state target resolver answers a non-`present` state.
  **FAILS IF:** the terminal's shipped confirmation is lost, its payload disclosure changes, or a
  built-in executor is bypassed by the run's dispatcher.
  **Edge:** the terminal in another window (the `webview-unreachable` refusal sentence — shipped by
  #3295 and unchanged); the wireframe document empty (a no-op outcome).

## The record's placement scope survives

- [ ] **R-RUN-4 `[live]` — leaving the placement discards the record, and the settle is announced once.**
  **Expected:** with a run settled, moving Fredo off the placement makes `readOrderFlight()` return
  `null` (the shipped read filter, `orderFlight.ts:146-149`) while the settle sentence stays on the
  ticker; no order is cancelled by the move; exactly one settle sentence per turn.
  **FAILS IF:** the run state survives a move (a placement-scoped record behaving like a global one),
  or the move announces a second sentence.

## Cross-suite: the rows this slice RE-CUTS, and the ones it must not touch

- [ ] **R-RUN-5 `[structural]` — the re-cut set is exactly the plan's stale-set disposition; every other row is byte-identical.**
  **Expected:** the re-cut rows are (a) `.opencode/tests/order-classification/functional.md` **F-C12**
  — REWRITTEN from `readOrderTurn()?.halted` to the run's record (`gateDecision: 'refused-unknown'`,
  one `not-run` entry per step); (b) `.opencode/tests/installed-order/functional.md` **F-5a** (the frozen
  census datum → the `InstalledOrderExecutorDescriptor`); (c) the unit rows in
  `shared/order/__tests__/useOrderSkillDispatch.test.tsx` and
  `shared/order/__tests__/orderScopeSeparation.test.ts` that name the retired symbols; (d)
  `shared/app-agent/__tests__/installedOrder.test.ts` rows naming `INSTALLED_ORDER_UNSHIPPED`; and (e)
  **`order-loop`'s AC-5 section** — **F-21 RETIRED** (its only claim was displacement), **F-22/F-23
  re-cut** to the run's rule (a multi-step run is admitted whole; an unresolved first step makes the
  whole run `unknown` and NOTHING runs). Every OTHER row in `order-loop`, `order-classification`,
  `terminal-order`, `region-order` and `installed-order` is byte-identical after the edits (G-444:
  re-run the enumeration and reconcile row by row on MEANING).
  **FAILS IF:** a row is deleted instead of re-cut (or retired with a replacement that does not exist),
  or an untouched suite reddens (that is a regression, not a re-cut).
  **Edge — RULED, not left to the round (SA-11):** the run **does NOT keep** a one-thing-at-a-time rule.
  The funnel is retired (ST-3) and displacement (`orderSupersededReply`, `orderReply.ts:170-176`)
  retires WITH it, because a run's ordered steps are ALL admitted and a second action is no longer a
  superseded selection. A surviving row that asserts displacement is a FAIL here: it would redden a
  CORRECT run.

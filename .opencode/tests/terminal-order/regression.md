# Terminal Order — Regression

> **The "must not change" baseline for #3295 (slice A, `terminal.run_command`).** These are the
> behaviours a change to the terminal's order surface is NOT allowed to move. A red case here is a
> regression in THIS slice, even when every functional case is green.
>
> **Tree condition:** the served tree at the spec tip (T-A) for behaviour; a detached `origin/main`
> worktree (T-C) for the byte/digest readings.

---

## 1. The shipped order loop (read as it is — never re-cut to pass)

- [ ] **R-1 — the wireframe surface is untouched.** `apps/ui/src/shared/order/__tests__/
  orderClassification.test.ts`'s `4 of 4 declared / 4 of 4 executors / 1 app` row is green and
  BYTE-UNCHANGED. The terminal mount is NOT registered in that file, so `declared` stays 4 there.
  A rewrite of that row into 5-of-5 is itself a defect: the registry population is
  registration-scoped and the count must say which mount produced it.
- [ ] **R-2 — the grant's only writer is still the user's confirmation.** `confirmGate.test.ts`'s
  `mintOrderGrant is CALLED only from confirmGate.ts` row keeps its two-invocation reading inside
  the gate module (`function` signature + the call inside `confirmOrder`), and the crate-wide
  non-user-event set stays EMPTY. The call-site COUNT (1) is F-14's subject; this case asserts the
  WRITER side did not gain a second module.
- [ ] **R-3 — the one-character refusal still has teeth on a shipped action.** Confirm a
  `wireframe.element.fill` order for payload A; dispatch the same action with a different element id
  and no new click ⇒ it needs its own confirmation and the document does not change. (The terminal's
  own version is F-9; this case proves the mechanism the terminal rides was not weakened.)
- [ ] **R-4 — the flight store is still single-record and placement-scoped.** One order in flight;
  `readOrderFlight()` returns it; after the placement clears it returns `null`. Its header's "there
  is no history here" stays true — the durable AC5 record is the NEW table, never a second role for
  the flight store.
- [ ] **R-5 — the confirmation still cannot be auto-accepted.** No `accesskey`, no
  `aria-keyshortcuts`, no Enter-to-confirm, no timer, no auto-focus on Confirm; Cancel still wins
  initial focus; a scrim click does nothing; Escape cancels. (Enter/Space on the NEW payload block is
  F-43's leg (b).)
- [ ] **R-6 — a `read` action still never renders the confirmation.** Dispatch
  `wireframe.selection.describe` ⇒ it executes with no dialog (the gate returns `granted` without
  consulting the grant store). The terminal slice must not have changed the read arm.
- [ ] **R-7 — the copy source is still single.** Every sentence a user sees about an order is
  composed in `shared/order/orderReply.ts`; the dialog owns only its own chrome
  (`ORDER_CONFIRMATION_TITLE`, the confirm label). If the slice adds refusal sentences anywhere else,
  this case fails (G-505's precondition).

## 2. The terminal application

- [ ] **R-8 — session lifecycle unchanged.** Open two sessions, select between them, close one,
  resume a persisted session: the selection rules, the auto-select effect, the resume path and the
  close path behave exactly as before. The new selection PUBLISH must fire on selection CHANGE only —
  a per-render publish (observable as a resolver read flap, F-36's edge) is a regression.
- [ ] **R-9 — grounding is untouched.** `registerCompanionGrounding(TERMINAL_APP_ID, …)`
  (`TerminalWindow.tsx`) keeps its reading; the new publish effect does not replace, rewire or
  duplicate it.
- [ ] **R-10 — the exemption holds.** `TerminalFeature.agentComponents()` is still `[]` and the
  conformance census reports the terminal `exempt` — this slice records no component action and
  reopens no part of #3289's exemption set.
- [ ] **R-11 — the terminal is still a registered application with exactly ONE order action.**
  `registerApplication(terminalFeature)` is intact, and `readOrderSurface('terminal')` carries only
  `terminal.run_command` (the read action belongs to #3421 and is NOT declared here).

## 3. The ACL and the command set (the AC6 baseline, re-read not remembered)

- [ ] **R-12 — nothing under `apps/tauri/` changed.** Empty diff against `origin/main` over the six
  named artifacts (F-31): `permissions/app/default.toml`, the three `capabilities/*.json`, the command
  manifest, and `lib.rs`. `allow-write-pty-input` and `allow-get-pty-buffer` keep their entries; no
  permission is added, removed or narrowed.
- [ ] **R-13 — the installed tier is unchanged.** `cargo test -p fredo capability_guard` and
  `cargo test -p fredo command_manifest` are green with the census's file count quoted (F-32).
- [ ] **R-14 — the slice adds no script.** No new `.ps1` in the diff; no new script-census member.

## 4. Cross-referenced suites (run when the surface overlaps — do not duplicate their cases)

| Suite | Why it runs with this one |
|---|---|
| `.opencode/tests/order-loop/` | the gate, the fingerprint, the flight, the undo/no-op copy and the reply channel this slice reuses; its AC-6/AC-7 rows are the shipped contract R-2/R-5/R-6 lean on |
| `.opencode/tests/order-classification/` | the classifier's fail-closed `unknown`, `assertDeclarable`'s rules, the coverage census's both-direction reddening |
| `.opencode/tests/terminal/` | the PTY commands, session lifecycle and the buffer this slice writes into |
| `.opencode/tests/terminal-presentation-mode/` | the `new-window` shape that produces the `unreachable` refusal (F-22) |
| `.opencode/tests/companion-teleport-binding/` | the binding the target resolver reads (`{appId, hostingId}`), and its fail-closed rules |

## 5. The suite-currency delta

- [ ] **R-15 — the harness claim is a DELTA.** `powershell -File .opencode/scripts/test-scripts.ps1`
  on the tested tip: Passed == Total, zero failures, Total >= the measured baseline 448 (pristine
  `main @ b1032e7`). The UI suite (`pnpm --filter @fredo/ui test:run`) exits 0 and its printed counts
  are quoted in the verdict.

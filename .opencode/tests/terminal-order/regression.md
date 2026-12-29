# Terminal Order — Regression

> **The "must not change" baseline for the terminal order surface.** Opened by #3295 (slice A,
> `terminal.run_command`) and EXTENDED by **#3421 (slice B, `terminal.read_output`)**: every case
> below is a behaviour a change to this surface is NOT allowed to move. A red case here is a
> regression in the current slice, even when every functional case is green.
>
> **Tree condition:** the served tree at the spec tip (T-A) for behaviour; a detached `origin/main`
> worktree (T-C) for the byte/digest readings.

---

## 1. The shipped order loop (read as it is — never re-cut to pass)

- [ ] **R-1 — the wireframe surface population is 14 (re-cut by #3467).** `apps/ui/src/shared/order/__tests__/
  orderClassification.test.ts`'s `14 of 14 declared / 14 of 14 executors / 1 app` row is green
  (**re-cut #3467** old → new: `4 of 4 declared / 4 of 4 executors / 1 app`, `declared` 4 → 14 after the
  expanded Wireframe surface). The terminal mount is NOT registered in that file, so `declared` stays
  **14** there. A rewrite of that row into 15-of-15 or 16-of-16 is still a defect: the registry
  population is registration-scoped and the count must say which mount produced it.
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
- [ ] **R-11 — the terminal is still a registered application whose order actions are exactly the
  ones it declares.**
  > **Re-cut #3421:** this case read "`readOrderSurface('terminal')` carries only
  > `terminal.run_command` (the read action belongs to #3421 and is NOT declared here)". That sentence
  > was the correct contract for #3295 and is FALSE once the read declares. The observable is now the
  > SET derived from the terminal's own declarations (F-47), not a single literal.
  `registerApplication(terminalFeature)` is intact, and `readOrderSurface('terminal')` carries exactly
  the ids `TERMINAL_ORDER_SURFACE.actions` names — two members after #3421
  (`terminal.run_command`, `terminal.read_output`), with the census keys equal to the same set.
  **FAIL if:** the surface carries one id (the read never landed — a #3421 regression) or three+ (a
  declaration outside the declared set), or the census and the surface disagree.

## 3. The ACL and the command set (the AC6 baseline, re-read not remembered)

- [ ] **R-12 (RE-CUT by Spec #3502; RE-CUT by Spec #3563) — nothing under `apps/tauri/` changed BY THE TERMINAL-ORDER SLICE.**
  Attribute every hunk against `origin/main` over the five named artifacts (F-31):
  `permissions/app/default.toml`, `capabilities/app-commands.json`,
  `capabilities/installed-app-commands.json`, the command
  manifest, and `lib.rs`. `capabilities/installed-app-commands.json` carries the Spec #3502 re-cut
  ordered 8-entry named companion-host permission set (quote the per-path diffstat and attribute the
  hunk); the other four are byte-unchanged; `allow-write-pty-input` and `allow-get-pty-buffer` keep
  their entries; no permission is added, removed or narrowed. (Spec #3563 retired the #3383
  `companion-overlay` window class, so `capabilities/overlay-commands.json` no longer exists and is
  not one of the named artifacts.)
- [ ] **R-13 (RE-CUT by Spec #3502) — the installed tier's capability is the re-cut ordered 8-entry
  named companion-host set.** `cargo test -p fredo capability_guard` and
  `cargo test -p fredo command_manifest` are green with the census's file count quoted (F-32's re-cut
  row); `capabilities/installed-app-commands.json` is the ONE capability matching `installed-*` with
  the ordered 8-entry named companion-host permission set and every `core:*` entry inside the 3-entry
  `core:event` allowlist.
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

## 6. What #3421 must not move (the read's own baseline)

- [ ] **R-16 — the write's copy family is BYTE-IDENTICAL.** `TERMINAL_NOTHING_TYPED_PREFIX`
  (`'Nothing was typed - '`), `TerminalRefusalCondition`'s seven members, `TERMINAL_REFUSAL_SENTENCES`'s
  seven strings and `terminalOrderSettleLostReply()` all match the pre-slice text character for
  character. **FAIL if:** the read's family was built by EXTENDING the write's union (adding
  `unreadable` there forces a dead write sentence through the exhaustive `Record`), or any write
  sentence moved. (F-52 is the scored row; this case is the baseline a later spec re-reads.)

- [ ] **R-17 — a `read` order still never renders the confirmation, and the write's gate is untouched.**
  Dispatch `terminal.read_output` with a bound session ⇒ NO dialog (`[data-testid="fredo-order-confirmation"]`
  never appears), the read executes, and the grant store is neither consulted nor consumed. Then
  dispatch `terminal.run_command` ⇒ the dialog DOES appear, exactly as before.
  **FAIL if:** a dialog appears for the read, the grant store gains or loses a record during the read,
  or the write's dialog stops rendering. (Extends R-6, which covers `wireframe.selection.describe`.)

- [ ] **R-18 — the write's run record is unchanged.** A confirmed `terminal.run_command` still writes
  exactly one `feature_terminal_order_runs` row with `action_id === 'terminal.run_command'`, the exact
  `command_text` (payload + `\r`) and the resolved `session_id` (F-25/F-26 of `functional.md`).
  **FAIL if:** the read's landing changed the write's row shape, its `action_id`, or the single-row
  rule (the read writes NO row at all — F-53).

- [ ] **R-19 — the flight store stays single-record and its `performed` fallback is unchanged.** One
  order in flight; `readOrderFlight()` returns it; a WRITE settle that carries no `text` still reads
  `Done - Command text in Terminal`, and `wireframe.selection.describe` still reads
  `Done - Describe selection in Wireframe` (it carries `detail`, not `text`).
  **FAIL if:** the `performed + non-empty text` rule changed the reply for a settle that carries none,
  or the flight store gained a history.

- [ ] **R-20 — no new backend surface, and no second consumer changed its reading.** The seven pinned
  artifacts are byte-unchanged (F-59), `allow-get-pty-buffer` still carries BOTH production callers
  (the replay path `SessionTerminal.tsx:259-266` and the read), `write_pty_input` is still reached only
  through the confirmed write path, and `pnpm --filter @fredo/ui build` exits 0 with zero TypeScript
  errors (the `Record<TerminalOrderActionId, …>` annotation is the compile-time half of the pairing).
  **FAIL if:** a digest moves, the replay path's reading changes, or the build reddens.

- [ ] **R-21 — the ancestor surfaces' a11y properties are UNCHANGED, and are re-scored rather than assumed.**
  Execute this suite's F-39 (`A11Y-FOCUS`), F-40 (`A11Y-REDUCED-MOTION`) and F-41 (`A11Y-TARGET-SIZE`)
  against the SHIPPED confirmation-dialog surfaces in the same round, and quote each reading.
  **Why this case exists:** #3421 carries no `A11Y-*` case of its own (the plan's UI/UX record declares
  `**Motion/chrome:** none` with its reason), so this re-run is what keeps that omission honest — the
  properties are not UNASSERTED, they are asserted where the subjects live.
  **FAIL if:** any of the three reads a regression, or the case is claimed green without the three
  readings quoted (a missing reading is UNVERIFIED, never a pass).
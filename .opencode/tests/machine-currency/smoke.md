# Machine currency (root/trunk) smoke tests

Adapted boilerplate for a **machine-tooling** surface (no app window, no webview). The "app boots"
equivalent is: the crate compiles, the state machine answers, and the offline harness runs.

---

- [ ] S-1 Crate compiles — `cargo check` (or the isolated cargo wrapper) exits 0 with zero warnings
  for `.opencode/scripts/pipeline/`, and the new `app/currency.rs` is registered in the `mod app {}`
  tree and the prelude (`main.rs`).
- [ ] S-2 State machine responds — `rust-script .opencode/scripts/pipeline-state.rs --action help`
  exits 0 and enumerates the action set (no panic) — the guard adds no action and removes none.
- [ ] S-3 Harness runs offline — `powershell -File .opencode/scripts/test-scripts.ps1` exits 0 under
  `FREDO_MOCK_GH=1`, reporting a `Total:` with `Passed:` == `Total:` and no `Failed:` line.
- [ ] S-4 No network — the run completes with no `gh`/`git` access to a real remote (the harness
  emulates both against a throwaway mock store); `check-ports-seam.ps1` (bare) exits 0.
- [ ] S-5 Record integrity — `rust-script .opencode/scripts/pipeline-state.rs --action verify`
  reports `INTEGRITY: OK` (the record stays append-only; the currency guard writes no event beyond
  its own `guard.fired` refusals).

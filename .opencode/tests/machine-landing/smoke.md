# Machine landing smoke tests

Adapted boilerplate for a **machine-tooling** surface (no app window, no webview). The "app boots"
equivalent is: the crate compiles, the state machine answers its context block, and the offline
harness runs.

---

- [ ] S-1 Crate compiles — `cargo check` (or the isolated cargo wrapper) exits 0 with zero
  warnings for `.opencode/scripts/pipeline/`.
- [ ] S-2 State machine responds — `rust-script .opencode/scripts/pipeline-state.rs --action help`
  exits 0 and enumerates the action set (no panic).
- [ ] S-3 Harness runs offline — `powershell -File .opencode/scripts/test-scripts.ps1` exits 0
  under `FREDO_MOCK_GH=1`, reporting a `Total:` with `Passed:` == `Total:` and no `Failed:` line.
- [ ] S-4 No network — the run completes with no `gh`/`git` access to a real remote (the harness
  emulates both against a throwaway mock store).
- [ ] S-5 Record integrity — `rust-script .opencode/scripts/pipeline-state.rs --action verify`
  reports `INTEGRITY: OK` (the record stays append-only).

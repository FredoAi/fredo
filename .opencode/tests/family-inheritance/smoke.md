# Family inheritance smoke tests

Adapted boilerplate for a **pipeline-machine and guidance** surface (no app window, no webview,
no telemetry producer). The "app boots" equivalent is: the pipeline crate compiles and answers its
command surface, the offline harness runs green, and the machine's record stays append-only.

**Verification policy: `static`** — the readings are the committed offline harness, committed
source/config reads, and the machine's own command outputs. There is no app, webview or
`telemetry_spans` surface here.

**Oracle:** the committed offline harness `.opencode/scripts/test-scripts.ps1` plus the machine's
own reads. Run every command from the repo root, one command per call (command chaining is denied
for every role).

---

- [ ] S-1 Crate compiles — the pipeline crate builds with zero warnings through the harness's own
  invocation of the machine, and the crate manifest is unedited (no dependency added).
- [ ] S-2 Machine answers — `rust-script .opencode/scripts/pipeline-state.rs --action help` exits 0
  and enumerates the action set with no panic; the family-related action entries are unchanged (the
  feature adds a FLAG to an existing action, never a new action).
- [ ] S-3 Harness runs offline — `powershell -File .opencode/scripts/test-scripts.ps1` exits 0 with
  `Passed:` equal to `Total:` and no failure line, with the tracker and git emulated against a
  throwaway store (no network).
- [ ] S-4 Family read answers — `rust-script .opencode/scripts/pipeline-state.rs --action families --all`
  exits 0 and renders the family block (the ungated read the whole feature rests on): for each
  rendered family, a key, a join, an ascending member set and a slice count.
- [ ] S-5 Record integrity — `rust-script .opencode/scripts/pipeline-state.rs --action verify`
  prints `INTEGRITY: OK` (the record stays append-only after the harness run).
- [ ] S-6 No new phase — the phase model and the label vocabulary are byte-identical to the fork
  tip (`git diff 37077467 -- .opencode/pipeline.json` and the phase-model path print no diff).

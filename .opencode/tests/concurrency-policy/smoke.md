# Concurrency-policy smoke tests

Run these FIRST - they are the "is this the tree I think it is" pass.
**Verification policy: `static`.** Adapted floor for a docs-only slice (G-089): the standard
app-boot boilerplate (`tauri_webview_dom_snapshot`, `tauri_read_logs`,
`tauri_webview_screenshot`) does NOT apply - there is no product runtime, no webview and no
`telemetry_spans` leg in this spec. A smoke PASS must be obtainable from the committed file
readings plus the offline harness alone; if a step needs a native build or a running app,
that step is a false gate and is removed, not satisfied.

- [ ] S-1 The judged tree is the spec branch, not a stale checkout. `git log -1 --format=%H`
  matches the tip the round was briefed on; `git branch --show-current` prints `spec/3549`;
  and `git diff --name-only 6751d2de HEAD` lists only `docs/agentic-pipeline/reference/orchestrator-guidance.md`
  and `docs/agentic-pipeline/state-machine.md` (plus `.opencode/tests/concurrency-policy/**`
  when the machine persisted this suite into the branch's history). **Reddens when:** an
  `apps/**`, `.opencode/scripts/**`, `opencode.json`, `AGENTS.md` or
  `docs/agentic-pipeline/playbooks/references.md` path appears, or the root still serves an
  older commit (every reading below would then describe another tree - G-443).

- [ ] S-2 The harness runs and its total has not dropped. `powershell -File
  .opencode/scripts/test-scripts.ps1` (takes the RUN LOCK - never run it concurrently with
  another harness run or a build) exits 0, and its `=== Results ===` block prints `Total:`
  at or above the count read at base `6751d2de` with `Passed:` equal to it and no `Failed:`
  line. **Reddens when:** a pin was deleted (a green `Passed:` equal to a smaller `Total:`)
  - that is the one failure mode this smoke row exists for.

- [ ] S-3 The committed duplication predicate is readable through the tester's grant.
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File
  .opencode/scripts/check-playbook-duplication.ps1 -Baseline
  research/spikes/3406-playbook-trim/baseline.txt"` prints `ROOT=`, the `POPULATION` line, a
  `hits=` line and one terminal `RESULT:` line ending `new=0`, with `EXITCODE=0`.
  **Reddens when:** the wrapper cannot reach the script (a grant or path problem - report it
  as an instrument problem, never as a policy finding), or the run exits 2 with
  `RESULT: FAIL-CLOSED` (a required input is absent).

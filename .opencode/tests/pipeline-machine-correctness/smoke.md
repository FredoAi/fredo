# pipeline-machine-correctness — Smoke

Run these SIX before the functional set. Each is one command and one reading, chosen to fail loudly
rather than plausibly.

> **Adaptation note (G-089):** the standard app-boot boilerplate (`tauri_webview_dom_snapshot`,
> `tauri_read_logs`, window render) does **not** apply — this slice is the pipeline machine, its
> offline harness and pipeline docs, with no webview surface. The smoke set is adapted to the
> system under test: the state machine, the harness and the committed docs.

- [ ] **S-1: The state machine still runs.** `rust-script .opencode/scripts/pipeline-state.rs
  --issue 3613 --agent tester` prints the `=== PIPELINE STATE ===` block, its closing
  `====================` rule, a `Phase:` line and a `Validation:` line.
  **Reddens when:** a new action arm, the `(role, stream)` record reader or the `staging.accepted`
  event arm breaks `run_action` dispatch or the context renderer panics on a streamed record.

- [ ] **S-2: The record is intact.** `rust-script .opencode/scripts/pipeline-state.rs --action verify`
  prints `INTEGRITY: OK — record is append-only and unmodified` and exits **0**. The clause matters —
  a prefix-only match is not this reading.
  **Reddens when:** the `staging.accepted` path rewrote a line, or a timestamp shape changed.

- [ ] **S-3: The offline harness is green.** `powershell -File .opencode/scripts/test-scripts.ps1`
  exits **0**, `Passed:` equals `Total:`, and there is **no** `Failed:` line.
  **Reddens when:** the `ACTION_SPECS` / `run_action` set-equality pin (A2-a) fails, or an existing
  dispatch / assembly pin moved.

- [ ] **S-4: The re-measure leg reports coverage.** `powershell -File
  .opencode/scripts/test-scripts.ps1 -DurableSuites` prints `DURABLE SUITE COVERAGE total=<n>
  measured=<m> unmeasured=<k>`, at least one `MEASURED SUITE:` line, `UNMEASURED SUITES: <names>`,
  `RESULT: MEASURED (<m> of <n> suites measured; <k> unmeasured by name)` and exits **0**.
  **Reddens when:** the leg is absent (no coverage block), a discovered runner fails, or a
  runnerless suite is counted as measured.

- [ ] **S-5: The state machine's build identity reads.** `rust-script .opencode/scripts/pipeline-state.rs
  --action build-identity --json` prints an object carrying `attribute`, `identity` and `commit`.
  **Reddens when:** the build-identity verb regressed or the crate no longer builds.

- [ ] **S-6: The docs re-cut is in place.** Read `docs/agentic-pipeline/state-machine.md` and
  `.opencode/skills/telemetry-query/SKILL.md` (Recipe 18): the event enum carries `staging.accepted`,
  the tokens row and Recipe 18 spell the 4-column `dispatch_join(session_id, role, phase, stream)`,
  and Recipe 18 groups by `j.role, j.phase, j.stream`.
  **Reddens when:** the retired 3-column `dispatch_join(session_id, role, phase)` spelling or the
  role-keyed record path as the only path remains.

---

**Not a gate for this suite:** no `cargo`/`pnpm` product build and no app launch is required to run
these six; a smoke PASS obtainable only from a running app would be a false gate.

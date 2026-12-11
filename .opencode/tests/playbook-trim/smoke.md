# Playbook trim smoke tests

Run these THREE first - they are the "is this the tree I think it is" pass.
**Verification policy: `static`.** Adapted floor for a docs/tooling slice (G-089): the
standard app-boot boilerplate (`tauri_webview_dom_snapshot`, `tauri_read_logs`,
`tauri_webview_screenshot`) does NOT apply - there is no product runtime, no webview and
no `telemetry_spans` leg in this spec. A smoke PASS must be obtainable from the offline
harness plus the file readings alone; if any smoke step needs a native build or a
running app, that step is a false gate and is removed, not satisfied.

- [ ] S-1 The suite runner exists and runs at all - `powershell -File
  .opencode/tests/playbook-trim/verify-playbook-trim.ps1` prints its `ROOT=` line, all
  eleven `CHECK n/11` lines, and one terminal `RESULT:` line. **Reddens when:** the
  runner cannot be found (the persist step at `planning -> implementation` wrote nothing
  and the folder is missing), or it exits 2 with `RESULT: FAIL-CLOSED (<reason>)` - a
  required input is absent, which is an instrument problem and never a finding; or the
  interpreter exits non-zero **before** the first `ROOT=` line with a `ParserError` /
  `CHECKS: ran=0 of 11` - a runner that does not parse is an instrument defect, and it is
  reported as one, not as a `FAIL-CLOSED` subject reading.

- [ ] S-2 The harness runs and its total has not dropped - `powershell -File
  .opencode/scripts/test-scripts.ps1` exits 0 and its `=== Results ===` block prints
  `Total:` at or above 448 with `Passed:` equal to it. **Note the RUN LOCK:** never run
  the harness concurrently with another harness run or a build. **Reddens when:** a pin
  was deleted (a green `Passed:` equal to a smaller `Total:`) - that is the one failure
  mode this smoke row exists for.

- [ ] S-3 The judged tree is the spec branch, not a stale checkout - `git rev-parse HEAD`
  matches the tip the round was briefed on, and `git diff --name-only 8397371 HEAD`
  lists only `docs/agentic-pipeline/playbooks/**`, `docs/agentic-pipeline/reference/**`,
  `research/spikes/**`, `.opencode/scripts/check-playbook-ceilings.ps1`,
  `.opencode/scripts/test-scripts.ps1` and `.opencode/tests/playbook-trim/**`.
  **Reddens when:** an `apps/**` path, `AGENTS.md`, `opencode.json` or
  `docs/ENGINEERING_RULES.md` appears, or the root still serves an older commit (every
  byte reading below would then describe another tree - G-443).

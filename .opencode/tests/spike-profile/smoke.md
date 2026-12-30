# spike-profile — Smoke

> The five-instrument sanity run for the spike run profile (#3541, slice B). This slice has **no app,
> no webview, no console and no telemetry surface**, so the standard `S-1..S-5` webview boilerplate
> (DOM snapshot, console errors, screenshot) is **N/A here by subject** — those cases would have
> nothing to boot. The equivalents below are the instruments the feature actually lives in, each
> with the reading that proves it ran.
>
> Run from the repo root, ONE command per line. Read-base: the tested tip (`spec/3541` head). Every
> script run goes through the granted wrapper:
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/<check>.ps1 ..."`.

- [ ] **S-1 (the harness is green, with its population):** `powershell -File .opencode/scripts/test-scripts.ps1`.
      **Expected:** the four summary lines quoted (`Total:`, `Passed:`, `Failed:`, `Skipped:`),
      `Total:` equal to the fork-tip `Total:` (recorded at planning: 547) plus the pin count ST-5
      declares, and the only Failed line (if any) is the standing
      `ui-composition: -SelfTest passes all nine controls` environment case. Quote the PASS line of
      one named `spike-profile` pin. **FAILS IF:** any other case appears in the Failed list, a
      `spike-profile` pin FAILs, or the summary lines are not quoted. A bare "green" is not the
      receipt.
- [ ] **S-2 (the machine crate compiles clean and its unit tests pass):** run
      `cargo check --manifest-path .opencode/scripts/pipeline/Cargo.toml` and
      `cargo test --manifest-path .opencode/scripts/pipeline/Cargo.toml`. **Expected:**
      `cargo check` exits 0 with NO `warning:` line in its output; `cargo test` exits 0 and its
      `test result:` lines read `ok` with zero failed. **FAILS IF:** a `warning:` line appears, the
      check or the test run exits non-zero, or a test fails. **Edge:** the crate must stay
      dependency-free — `git diff --name-only origin/main HEAD -- .opencode/scripts/pipeline/Cargo.toml`
      prints nothing.
- [ ] **S-3 (the ceiling ratchet holds):** run the wrapper around `check-playbook-ceilings.ps1`.
      **Expected:** `RESULT: WITHIN CEILINGS (n=11)` and `EXITCODE=0`. **FAILS IF:** it reads
      `RESULT: GROWN` (an unpaid playbook growth) or `RESULT: FAIL-CLOSED` (the table could not
      judge), or the RATCHET rows lost their `$MeasuredAt` stamp.
- [ ] **S-4 (the duplication check runs `new=0` in delta mode):** run the wrapper around
      `check-playbook-duplication.ps1 -Baseline research/spikes/3406-playbook-trim/baseline.txt`.
      **Expected:** `EXITCODE=0`, a
      `POPULATION files=… chars=… windows=… excluded=references.md` line, `hits=N new=0`, and
      `RESULT: CLEAN (files=… windows=… new=0)`. **FAILS IF:** `new` is above 0, a `NEWREGION` line
      appears, or the exit is 2 (an absent baseline fails closed).
- [ ] **S-5 (the landing paths and the instruments exist where the rows point):** `Read` each
      landing path the rows name (`.opencode/pipeline.json`,
      `.opencode/scripts/pipeline/src/domain/config.rs`, `domain/phase.rs`, `domain/guards.rs`,
      `app/issues.rs`, `app/transitions.rs`, `app/comments.rs`, `app/audit.rs`,
      `commands/context.rs`, `commands/help.rs`, `commands/run_action.rs`, `commands/kpi.rs`,
      `commands/mod.rs`, `commands/spike_decide.rs`, `main.rs`,
      `docs/agentic-pipeline/pipeline.md`, `docs/agentic-pipeline/state-machine.md`,
      `docs/agentic-pipeline/artifacts.md`, `docs/agentic-pipeline/staffing.md`,
      `docs/agentic-pipeline/templates/PO-issue-template.md`,
      `.opencode/skills/pipeline-state/SKILL.md`, the seven edited playbooks,
      `.opencode/scripts/check-playbook-ceilings.ps1`, `.opencode/scripts/test-scripts.ps1`) and the
      seeded suite (`.opencode/tests/spike-profile/functional.md`, `regression.md`, `smoke.md`,
      `exploratory.md`); run `rust-script .opencode/scripts/pipeline-state.rs --action help` and
      quote the `spike-decide` row; run `git status --short` afterwards. **Expected:** all present
      and non-empty; `spike-decide` listed with gate `orchestrator`; `git status --short` shows
      nothing the runs touched was modified (a pre-existing ` M opencode.json`, if any, is not
      ours). **FAILS IF:** a path is missing (Glob cannot prove absence in a dot-directory — use an
      exact-path Read or a directory listing, never a glob, G-024/G-093) or a run dirtied the tree.

## N/A, with the reason

- **App boot / window render / console / screenshot (the standard S-1..S-4 boilerplate):** not
  applicable. The feature is machine configuration, the state machine's Rust crate, the pipeline
  docs, the playbooks and the harness pins — there is no process to launch and no rendered surface
  to capture. Recording this as N/A is the correct reading, not a skipped leg.
- **Telemetry:** not applicable and must not be manufactured — a `telemetry_spans` query would
  evidence nothing here (the slice emits no span and no event on the app's pipeline).

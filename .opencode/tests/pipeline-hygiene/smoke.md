# Pipeline hygiene smoke tests

> **Adaptation note for this config-only slice (G-089):** the standard test-suite smoke boilerplate (`tauri_webview_dom_snapshot`, `tauri_read_logs`, app window render) does **NOT** apply — this spec has **no product runtime** and **no `telemetry_spans`** (a `live` smoke leg is unsatisfiable and would be a false gate). The smoke set below is adapted to the **system under test: the pipeline GitHub integration + repo config + the state machine's comment write path**, driven by the offline harness and the GitHub REST API / `gh` CLI. Each S-* case is a minimal, fast, pass/fail sanity check the tester runs first before the functional/regression/exploratory sets.

- [ ] S-1: Offline harness passes — `powershell -File .opencode/scripts/test-scripts.ps1` reports a passing run (total/passed/failed, zero failures, no skipped that short-circuit), confirming the state-machine action contracts and script integrity survive the hardening (NFR-HARNESS-1). This replaces the app-boot "no console errors" check.
- [ ] S-2: Product source tree untouched — a diff of the spec branch against `main` shows changes ONLY under `.opencode/scripts/pipeline-state.rs`, `.github/`, `docs/agentic-pipeline/`, `docs/SECURITY.md`, `CONTRIBUTING.md`; `git diff --name-only main...HEAD` contains no `apps/tauri/**`, `apps/ui/**`, or `apps/opencode-plugin/**` path (NFR-NOPRODUCT-1).
- [ ] S-3: All currently-open pipeline issues are locked — `gh issue list --state open --json number,labels` gives the pipeline set; for each, `gh api repos/FredoAi/fredo/issues/<n>` reports `locked: true`; the minimum set #2795/#2773/#2797 is present. (F-1 fast form.)
- [ ] S-4: State machine can still post a comment on a locked issue — a collaborating/machine `Status`-class comment on a benign or scratch locked pipeline issue succeeds (HTTP 201, appears on the timeline, no 403 lock error). (F-3 fast form; AC3 smoke.)
- [ ] S-5: Repo interaction limit reads `collaborators_only` — `gh api repos/FredoAi/fredo/interaction-limits` returns `limit: "collaborators_only"` (valid enum; not `contributors_only`/`existing_users`). (F-4a fast form.)
- [ ] S-6: No `telemetry_spans`/`cargo`/`pnpm` gate — verification for this slice must NOT require observing `telemetry_spans`, `cargo check` under `apps/tauri`, or `pnpm build`; a smoke PASS is obtainable from the offline harness + GitHub REST assertions + the product-tree-untouched check alone. If a tester's evidence depends on a native build to pass, that is an invalid (false) gate.

---

# #3200 smoke — the fast sanity pass for the ports refactor (ADDED by Spec #3200)

Run these SIX before the functional set. They are the "is the tree even the tree I think it is" checks:
each is one command and one reading, and each is designed to fail loudly rather than plausibly.

- [ ] S-7: The state machine still runs at all — `rust-script .opencode/scripts/pipeline-state.rs
  --issue <n> --agent tester` prints the `=== PIPELINE STATE ===` context block with its closing
  `====================` rule and a `Validation:` line. This is the cheapest proof that the `ports()`
  seam initialises: the context action touches the fs port (state dir) and, in a per-issue run, the
  root port. **Reddens when:** the `OnceLock` initialiser panics, or a trait object is not `Sync`.
- [ ] S-8: The record is intact — `rust-script .opencode/scripts/pipeline-state.rs --action verify`
  prints `INTEGRITY: OK — record is append-only and unmodified` and exits **0**. The clause matters
  (F-15): a prefix-only match is not this reading. **Reddens when:** the `Clock` port changed the
  timestamp shape and the ordering check trips, or a write path rewrote a record.
- [ ] S-9: The mock world is still reachable — with `FREDO_MOCK_GH=1` and a fresh `FREDO_MOCK_STORE`,
  one mock action (e.g. `--action prune --agent orchestrator`) completes and writes into the mock store
  directory, and **nothing** is written to the real repo. **Reddens when:** the seam selects the real
  adapters under `FREDO_MOCK_GH=1` (the single `mock_mode()` read is on the wrong branch or wired to
  the wrong fields) — which would be a live GitHub write from a test run, the most serious failure this
  spec can have.
- [ ] S-10: The three survivors still fire — (a) `create-worktree` under `FREDO_MOCK_GH=1` without
  `FREDO_MOCK_WORKTREE` still **refuses** non-zero with its offline-mode message; (b) `--action mock-gh`
  without `FREDO_MOCK_GH` is still `unknown action:` exiting 1; (c) `mock-sha` is still accepted where a
  sha is expected under mock mode. (R-17 fast form.) **Reddens when:** any survivor was routed through
  the single selection point.
- [ ] S-11: The new guard exists and self-tests — `powershell -File
  .opencode/scripts/check-ports-seam.ps1 -SelfTest` exits **0** and prints one line per control.
  **Reddens when:** the script is missing (ST-5 not delivered) or a control stopped asserting. This is
  the fast form of F-23 and the reason AC1's `Total:` can stay identical. **Also confirm the CI leg
  would actually RUN on this PR** — quote the `validate.yml` filter entry that names the script's path;
  a step whose filter does not match a pipeline-only PR is skipped, and the aggregating `validate` job
  accepts `skipped`.
- [ ] S-12: No product/file-tree churn — `git diff --name-only main...HEAD` contains no `apps/**` path,
  no `AGENTS.md`, no `opencode.json`, and no new directory under `.opencode/scripts/` other than the two
  named files (the new guard script). (R-20/R-21 fast form.) **Reddens when:** a capsule "tidied" the
  tree — the exact forbidden change.

---

# #3304 smoke — the fast sanity pass for the design-record gate (ADDED by Spec #3304)

Run these THREE before the functional set. **Verification policy: `static`** (no product runtime, no
`telemetry_spans`). The tester reaches the check only through the committed runner under
`.opencode/tests/` — it holds no grant for `.opencode/scripts/*`, and the census composition
(REQ-10) is the granted entry point, not a new permission.

- [ ] S-13: The new check exists, parses, and self-tests —
  `powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -SelfTest`
  exits **0** (`EXIT: 0`) and prints a `CONTROL` line per control; the count is read from the run's
  own `RESULT: CLEAN (N controls)` line (13 at the #3308 tip — F-30/F-45), never a literal.
  **Reddens when:** ST-1 was not delivered (the runner prints `ERROR: runner could not find …` and
  exits 2) or a control stopped asserting.
- [ ] S-14: The check refuses the planted bad fixture and accepts the clean one —
  `-Fixture .opencode/tests/pipeline-hygiene/fixtures/ac1-bare-na.md` exits **1** naming
  `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`, and
  `-Fixture .opencode/tests/pipeline-hygiene/fixtures/ac1-reasoned.md` exits **0**.
  **Reddens when:** the check always exits 0 (nothing is refused) or always exits 1 (a correct plan
  cannot converge). This is the smoke form of F-31; both readings must come from the shipped executable.
- [ ] S-15: The census composes the gate and refuses through the GRANTED entry point —
  `powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -Census -Fixture .opencode/tests/pipeline-hygiene/fixtures/ac1-bare-na.md`
  exits **1**, streams `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`, and
  prints **no** `RESULT: DRIVABLE`. **Reddens when:** the census does not invoke the child (it
  reports its own QA half only), or it drops the child's exit code. Fast form of F-36's census
  leg (d).

---

# #3355 smoke — the fast sanity pass for the `edit-issue` title channel (ADDED by Spec #3355)

Run these THREE before the functional set. **Verification policy: `static`** (no product runtime, no
`telemetry_spans`). The tester holds `powershell -File .opencode/scripts/test-scripts.ps1*`
(`opencode.json:388`), so the harness IS the granted entry point here — no new runner and no new
grant. Ids continue from S-15.

- [ ] S-16: The harness runs at all and the four pre-existing `edit-issue` pins are still green —
  `powershell -File .opencode/scripts/test-scripts.ps1` exits **0**, its `=== Results ===` block reads
  `Passed:` equal to `Total:` with **no `Failed:` line**, and the four names
  `edit-issue replaces the body, records one issue.edited, and is idempotent`,
  `edit-issue refuses an invalid body naming the missing sections`,
  `edit-issue refuses a done or canceled issue (new issue + --revises instead)` and
  `edit-issue refuses a non-PO edit in a live round (triage contract rule)` each print `PASS`.
  **Reddens when:** the body channel moved (any of the four reddens), or a pin was deleted (`Total:`
  drops below the developer's pre-change baseline).
- [ ] S-17: A title edit on a PRE-EXISTING issue really changes the title — the fast form of F-47.
  `Mock-IssueCreate "temp: smoke old" "old body" ""`, then
  `rust-script .opencode/scripts/pipeline-state.rs --issue $N --agent product-owner --action edit-issue --title "temp: smoke new"`,
  then read `Mock-IssueTitle $N` back: it must be `temp: smoke new` and differ from `temp: smoke old`.
  **Reddens when:** the mock's `--title` arm is missing (`:507` swallows the flag, the call still
  exits **0**, the title never moves — the exact silent-skip shape this spec exists to remove), or the
  flow never writes the title. **Do not accept the exit code as the reading.**
- [ ] S-18: The tighten is live — the fast form of F-53 leg (b).
  `rust-script .opencode/scripts/pipeline-state.rs --action mock-gh --ghargs "issue edit $N --milestone 3"`
  must **FAIL** (non-zero exit) with an `ERROR:` line naming `--milestone`.
  **Reddens when:** `github.rs:507` is still `_ => { i += 1; }` — an unmodelled flag reading as
  success, which is the round's own defect reproduced inside its instrument. A green here without
  the named error is a FAIL of this row, not a pass.

---

# #3590 smoke — the fast sanity pass for the recorded-phase state machine (ADDED by Spec #3590)

Run these THREE before the functional set. **Verification policy: `static`** (no product runtime,
no `telemetry_spans`, no live GitHub write). The Tester holds the harness
(`powershell -File .opencode/scripts/test-scripts.ps1`, `opencode.json:395`) and the machine
(`rust-script .opencode/scripts/pipeline-state.rs ...`) — the harness IS the granted entry point
here, no new runner and no new grant. Ids continue from S-18.

- [ ] S-19: The machine runs at all on the RESHAPED config —
  `rust-script .opencode/scripts/pipeline-state.rs --issue 3590 --agent tester` prints the
  `=== PIPELINE STATE ===` context block with its closing `====================` rule, a
  `Phase:` line and a `Validation:` line. This is the cheapest proof that `load_config`
  deserializes the shipped config shape — the retained `project.status_by_phase` /
  `issue_types.<slug>.start_phase` pair TOGETHER WITH this slice's additions,
  `issue_types.<slug>.native` (the canonical `Feature` / `Bug` / `Task` name) and the top-level
  `labels` object (`areas` and `features` as BARE slugs, and `revision_intent` mapping `fix` to
  `revision:fix` and `enhancement` to `revision:enhancement`) — because a serde mismatch fails
  every action. **Reddens when:** the config keeps a retired key
  (`label_to_phase`, `phases.<p>.label`, `project.phases`), the structs were not updated, or a
  config is missing `issue_types.<slug>.native` or the `labels` object: both are required,
  non-`serde(default)` fields, so their absence is the loud
  `invalid pipeline.json: <serde err>` with a non-zero exit, never a silently empty vocabulary.
- [ ] S-20: The harness runs green and the record is intact —
  `powershell -File .opencode/scripts/test-scripts.ps1` exits **0**, its `=== Results ===` block
  reads `Passed:` equal to `Total:` with **no `Failed:` line** and **no `Skipped:` line**; then
  `rust-script .opencode/scripts/pipeline-state.rs --action verify` prints
  `INTEGRITY: OK — record is append-only and unmodified` (exit 0). **Reddens when:** a pin fails,
  a pin was deleted, or a record was rewritten.
- [ ] S-21: The new sync-failure literal is live in the harness output —
  the forced-failure pin (`FREDO_MOCK_GRAPHQL_FAIL=1`) prints `PASS` and the harness transcript
  carries `PROJECT STATUS SYNC FAILED:` (NOT the old `skipping` silent-success text), and the
  done-close pins read `Mock-IssueState` `CLOSED` with a `## Final Status` comment. **Reddens
  when:** ST-1/ST-2/ST-3 did not land (the literal is absent) or the old silent-success path
  survived.


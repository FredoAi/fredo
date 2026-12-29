# pipeline-machine-correctness — Functional

Durable suite for the pipeline-machine slice **#3613 (slice 3)**: the fence-aware plan section
reader + plan-assembly parity leg (AC1), the `(role, stream)` dispatch record keying + stream-keyed
token join + unattributable population (AC2), the `staging.accepted` supersede on a later
successful landing (AC3), the durable-suite re-measure leg + the reconciled `$MeasuredAt`
documented semantics (AC4), and the negative — an unmeasured suite is reported BY NAME, never
counted as covered (AC5).

**Verification policy: `static`** (the plan's single declaration lives in the `## QA Expert` section
of the plan) — every row is verifiable from committed source, the committed offline harness
(`powershell -File .opencode/scripts/test-scripts.ps1`) and committed files. There is no app
process, webview or `telemetry_spans` surface in this machine/harness slice.

**Executor.** The TESTER runs every command below — each spelling is on the tester allowlist
(`opencode.json:356-479`). No command uses a `..` range or a pipe. **Tree condition (G-443) for
every row:** the spec branch tip `spec/3613` with ST-2..ST-6 landed and the pipeline crate built;
harness pins run offline in the harness's own `FREDO_MOCK_GH=1` world. A row whose owner sub-task
has not landed is `UNVERIFIED`, not `PASS`. Evidence is a NON-DRAFT record (G-415): the posted
`## Tests Runs` verdict quoting committed files, the posted `## Developer ST-1 — verification`
comment, or the harness/verb output.

**Row-id reservation (G-549).** This folder is NEW at tip `a97c5755`; `F-1..F-22` are PROVISIONAL.
Re-read the tail before promotion.

---

- [ ] **F-1 (R-1.1, AC1, ST-2) — fence-aware readers through ONE shared `domain::doc::fence_step`.**
  Read `.opencode/scripts/pipeline/src/domain/doc.rs`; quote `Fence`, `fence_step` and the call
  sites in `section`, `replace_section`, `staffing_plan_section`, `family_inheritance_section`.
  **Expected:** grammar — a trimmed line starting with ≥3 backticks or tildes (run length L) opens;
  a closer is the same char run of length ≥ L with only whitespace after; an unclosed fence runs to
  EOF; while a fence is open a `## ` line at column 0 is content; indented code blocks are NOT
  fences (declared boundary). All four readers call the one `fence_step`; no second fence scanner
  exists; signatures unchanged; an ordinary unfenced section captures the same text as before.
  **Defect world:** the pre-change scanner (`body.lines()` + `starts_with("## ")`) ends the section
  at the fenced heading.
  **Fails if:** any reader ends a section on a line where `fence_step` is true, a reader
  re-implements its own fence state, or a signature changed.

- [ ] **F-2 (R-1.3, AC1, ST-2) — fenced-headed-fragment control (the fence awareness proof).**
  Run `powershell -File .opencode/scripts/test-scripts.ps1`; find the ST-5 pin whose Test-Script
  title names the fenced headed fragment; quote its `PASS` line plus the fixture it assembles (a
  required section carrying a fenced block with a `## ` line at column 0 and lines after it).
  **Expected:** the pin passes on the fence-aware reader — the assembled section keeps the lines
  after the fenced heading; the same fixture under a fence-blind scanner truncates at the fenced
  heading (the pin's fence-blind control leg reddens, so the pin fails on the pre-change reader).
  **Defect world:** the assembled section ends at the fenced heading and the tail is dropped.
  **Fails if:** the PASS line is absent, the fixture carries no fenced `## ` line at column 0, or
  the pin still passes with the reader reverted to fence-blind.

- [ ] **F-3 (R-1.2, AC1, ST-2) — parity refusal control.**
  The ST-5 pin assembles a fixture whose required section is materially shorter than its authored
  span (a bare custom `## Metrics` line inside the section); also read
  `app::transitions::plan_assembly_parity` and `domain::doc::authored_section_nonblank_lines`
  (boundary = the seven plan headings + `## Discussion` + `## Convergence: agreed` +
  `## Scope Override`).
  **Expected:** the assembly refuses — prints the literal prefix
  `REFUSED: plan assembly parity — section `, names the section key, the authored and captured
  non-blank line counts and the dropped-line count, carries the shape-only disclosure, writes NO
  `triage-plan.md`, appends NO `assemble-plan` event, and records `guard.fired` outcome `blocked`
  with `guardId=G-603`, `guardKey=plan_assembly_parity`,
  `failureClass=plan_section_truncated_in_assembly`, `site=assemble-plan`, `section`,
  `authored_lines`, `captured_lines`.
  **Defect world:** without the leg the assembly writes the truncated draft and emits `assemble-plan`.
  **Fails if:** the draft is written or `assemble-plan` is appended, or the refusal omits the
  section key or either count, or a guard attribute differs from the Names Block.

- [ ] **F-4 (R-1.4, AC1, ST-2) — preservation (required headings, assembly order, signature).**
  Run `powershell -File .opencode/scripts/test-scripts.ps1` and quote the PASS lines of the
  existing assembly and heading pins; read
  `git diff origin/main HEAD -- .opencode/scripts/pipeline/src/domain/doc.rs`.
  **Expected:** the seven required headings + `## Convergence: agreed` planning-exit gate behaves as
  before; `PLAN_KEYS` section order and `replace_section`'s replacement text are unchanged;
  `section()`'s signature is unchanged; every existing assembly/heading pin prints PASS; `Passed:`
  equals `Total:` with no `Failed:` line; the `doc.rs` diff shows fence-awareness edits only.
  **Fails if:** a required-heading pin reddens, the `section(` signature changed, or `PLAN_KEYS`
  order moved.

- [ ] **F-5 (R-2.1, AC2, ST-3) — `--stream` CLI and keyed record path.**
  Read `commands/dispatch.rs`, `main.rs`, `app/dispatch.rs` for `--stream`, `validated_stream`,
  `ActionArgs.stream`, `stream_argv`, `DispatchRecord.stream`; quote the harness pins for two
  `developer` streams and for an omitted `--stream`. Grammar `^[a-z0-9][a-z0-9-]{0,31}$`; absent →
  `default`.
  **Expected:** two `dispatch --role developer --stream <a>` and `--stream <b>` runs write two
  records `.opencode/tmp/<issue>/dispatch-developer.<a>.json` and
  `.opencode/tmp/<issue>/dispatch-developer.<b>.json` (neither overwrites the other); an omitted
  `--stream` writes `.opencode/tmp/<issue>/dispatch-developer.default.json` carrying
  `"stream":"default"`; a label violating the grammar is refused by name; `--stream` on any other
  action is refused by `stream_argv` naming `--stream` and the action; the `dispatch.recorded` event
  carries `stream`.
  **Defect world:** the second stream overwrites the one role-keyed `dispatch-developer.json`.
  **Fails if:** the second stream overwrites the first record, a non-default stream writes the
  legacy role-keyed path, an invalid label or a non-dispatch action is accepted, or `stream` is
  absent from the record/event.

- [ ] **F-6 (R-2.2, AC2, ST-3) — N concurrent developer streams individually attributable.**
  The ST-5 pin seeds N ≥ 2 `developer` records with distinct streams and sessions; run
  `rust-script .opencode/scripts/pipeline-state.rs --action tokens --issue <n>`.
  **Expected:** one attributed row per record — `role=<role> stream=<stream> phase=<phase>
  session=<session> …` — and the printed join fragment
  `WITH dispatch_join(session_id, role, phase, stream) AS (` with one VALUES row per record over
  the 4 columns; attributed rows == records (quote both counts).
  **Defect world:** the role-keyed record overwrites its sibling, so one record yields one row and
  one join row.
  **Fails if:** fewer attributed rows than records, the `stream=` field or the 4th join column is
  missing, or two records share one join row.

- [ ] **F-7 (R-2.3, AC2, ST-3) — unattributable population reported.**
  The ST-5 pin and a fixture dir holding unattributed, pending and unreadable records; run
  `--action tokens --issue <n>`.
  **Expected:** the report prints
  `unattributable: <n> of <m> records (unattributed=<a> pending=<p> unreadable=<u>) — role/stream: <comma list or none>`
  with `n = a + p + u` and `m` = all records in the dir; each unattributable record's role/stream is
  named; `absent`-never-`0` is preserved; a clean dir prints
  `unattributable: 0 of 0 records (unattributed=0 pending=0 unreadable=0) — role/stream: none`.
  **Defect world:** the pre-change report prints no such line and a role-keyed record has no stream
  to name.
  **Fails if:** the line is missing, `n` does not equal `a + p + u`, or a record is not named by
  role/stream.

- [ ] **F-8 (R-2.4, AC2, ST-3) — legacy read projection control.**
  A legacy role-keyed `dispatch-<role>.json` and marker `dispatch-superseded-<role>.md` are read
  with `stream = "default"` (never migrated or rewritten); the ST-5 legacy control pin drives a
  legacy-named fixture and asserts `stream=default`. Also run `--action context --issue <n>`.
  **Expected:** the legacy fixture reads `stream=default` in the attributed row and the context raw
  JSON; the `Dispatch:` line renders ` (stream <stream>)` ONLY when `stream != "default"` — a
  default-stream line is byte-identical to the pre-change line; the raw JSON dispatch entry gains
  `stream`.
  **Defect world:** the legacy record is dropped, or every default line gains a stream segment.
  **Fails if:** the legacy record is dropped or reads a stream other than `default`, or a
  default-stream `Dispatch:` line gains a `(stream default)` segment.

- [ ] **F-9 (R-2.5, AC2, ST-3) — preservation (session literals, buckets, families arithmetic).**
  Run `powershell -File .opencode/scripts/test-scripts.ps1` and quote the harness summary and the
  existing session-literal pins.
  **Expected:** the `session` literal vocabulary (`ses_…`, `unattributed`, `pending`, read-side
  `legacy`) and its refusals, the bucket classification, `absent`-never-`0`, and the
  `families`/`final_kpi` attributed-session arithmetic are unchanged; `Passed:` equals `Total:` with
  no `Failed:` line and `Skipped:` 0; every existing session-literal / refusal pin prints PASS;
  `Total:` does not shrink.
  **Fails if:** a session-literal or refusal pin reddens, or `Total:` shrinks (lost coverage).

- [ ] **F-10 (R-3.1, AC3, ST-4) — `staging.accepted` supersede.**
  The ST-5 pin drives a `staging.refused` then a set-equal landing through the declaration gate's
  success arm (`STAGING SET DECLARED`); read `.opencode/state/issues/<n>.jsonl` and the Orchestrator
  context snapshot.
  **Expected:** a `staging.accepted` event is appended (outcome `success`, attrs `paths` =
  comma-joined declared list, `count` = declared length) at the `app/landing.rs` success arm; the
  context snapshot renders NO `Staging refused:` line after it.
  **Defect world:** `last_staging_refusal` returns the last refusal unconditionally, so the snapshot
  still prints `Staging refused:`.
  **Fails if:** `staging.accepted` is absent, its `paths`/`count` attrs are wrong, or the snapshot
  still prints `Staging refused:` after the acceptance.

- [ ] **F-11 (R-3.2, AC3, ST-4) — unresolved control and `staging.deferred` preservation.**
  A `staging.refused` with no later `staging.accepted` and no later `maint-pr` with `merged=true`
  still renders `Staging refused:` (the pin's unresolved control); a later `maint-pr` with
  `merged=true` resolves it; `staging.deferred` rendering is unchanged.
  **Expected:** the unresolved control prints `Staging refused:`; the merged-`maint-pr` leg omits
  it; `staging.deferred` text is unchanged from the pre-change rendering.
  **Defect world:** a blanket suppression (always `None`) removes the unresolved line too.
  **Fails if:** the unresolved control loses its `Staging refused:` line, or `staging.deferred`
  rendering changed.

- [ ] **F-12 (R-3.3, AC3, ST-4) — append-only record and empty-dirty early return.**
  Run `rust-script .opencode/scripts/pipeline-state.rs --action verify`; read the issue JSONL for
  every `staging.refused` and the new `staging.accepted` line; quote the pin for the empty-dirty
  early return.
  **Expected:** `INTEGRITY: OK — record is append-only and unmodified`; every prior `staging.refused`
  line is still present (never deleted, rewritten or reordered); the empty-dirty early return
  appends NO `staging.accepted` event.
  **Fails if:** a `staging.refused` line vanished or moved, `verify` flags the log, or the
  empty-dirty run records an acceptance.

- [ ] **F-13 (R-4.1, AC4, ST-5) — durable-suite re-measure leg.**
  Run `powershell -File .opencode/scripts/test-scripts.ps1 -DurableSuites`.
  **Expected:** prints `DURABLE SUITE COVERAGE total=<n> measured=<m> unmeasured=<k>` with the
  population DERIVED at run time (dirs under `.opencode/tests/*/` containing `functional.md`, `tmp/`
  excluded — quote the total and the derived list), one
  `MEASURED SUITE: <suite> runner=<repo-rel path> exit=0` per discovered `verify-*.ps1` (at this tip
  `playbook-trim` → `.opencode/tests/playbook-trim/verify-playbook-trim.ps1`),
  `RESULT: MEASURED (<m> of <n> suites measured; <k> unmeasured by name)`, exit 0, measured ≥ 1;
  the leg writes no repo file (`git status --short` unchanged after the run).
  **Defect world:** no leg exists, so the command has no coverage block and the unreached suites
  stay unmeasured silently.
  **Fails if:** no `MEASURED SUITE:` line, exit is not 0 on a passing tree, a suite with no runner
  is counted in `measured`, or the tree is modified by the run.

- [ ] **F-14 (R-4.2, AC4/AC5, ST-5) — runnerless suites unmeasured BY NAME.**
  From the same `-DurableSuites` run quote every
  `UNMEASURED SUITE: <suite> — no runner; its rows are NOT covered` line and
  `UNMEASURED SUITES: <comma names or none>`; the default harness run carries ONE Test-Script
  calling the same function.
  **Expected:** the coverage identity `total = measured + unmeasured` holds; `UNMEASURED SUITES:`
  names every discovered suite without a runner; the default harness pin asserts the identity,
  `measured` ≥ 1, and that `UNMEASURED SUITES:` names every unmeasured suite; no hardcoded suite
  list or count exists in the leg.
  **Fails if:** a runnerless suite is absent from `UNMEASURED SUITES:`, the identity fails, or
  `unmeasured` reads `0` while runnerless suites exist.

- [ ] **F-15 (R-4.3, AC4, ST-6) — `$MeasuredAt` documented semantics, ONE rule.**
  Read `.opencode/scripts/check-playbook-ceilings.ps1` around the `$MeasuredAt` literal and quote
  the comment block; read `docs/agentic-pipeline/reference/developer-guidance.md` (the G-676
  paragraph) and `docs/agentic-pipeline/reference/orchestrator-guidance.md` (the G-681 paragraph).
  **Expected:** the comment block states ONE rule — the stamp names the last commit whose measured
  files were byte-identical to the table that preceded the landing (the carrying commit's immediate
  predecessor); the carrying commit is its successor; the empty-diff receipt holds only when the
  landing touches no measured file; the retired second wording (`LAST commit whose playbooks are
  byte-identical to this table's tree`) is absent. The developer paragraph states the same
  predecessor rule (same-commit co-change receipt = the predecessor relation, not an empty diff);
  the orchestrator paragraph names
  `powershell -File .opencode/scripts/test-scripts.ps1 -DurableSuites`, the `MEASURED SUITE:` and
  `UNMEASURED SUITES:` names, and that a row in an unmeasured suite is recorded unmeasured BY NAME,
  never counted covered. Preservation: `$Ceilings` rows, the `$MeasuredAt` literal and the check
  logic are byte-unchanged (`git diff origin/main HEAD -- .opencode/scripts/check-playbook-ceilings.ps1`
  touches comment lines only); `powershell -File .opencode/tests/playbook-trim/verify-playbook-trim.ps1`
  still prints CHECK 5/11 PASS.
  **Fails if:** two rules remain in the comment block, the retired wording is still present, a
  `$Ceilings` row / the literal / the logic moved, or CHECK 5/11 reddens.

- [ ] **F-16 (R-4.4, AC4, ST-6) — zero-diff trees.**
  Run `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/playbooks apps` and
  `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/playbooks/references.md AGENTS.md opencode.json`.
  **Expected:** both commands print NOTHING (no governed playbook edited, no product code, no
  human-owned file, no Curator-owned store). Command control:
  `git diff --name-only origin/main HEAD -- .opencode/scripts/check-playbook-ceilings.ps1` prints
  that path (non-empty — the instrument is aimed).
  **Fails if:** any zero-diff path appears, or the control reads empty.

- [ ] **F-17 (R-5.1, AC5, ST-5) — negative: unmeasured by name, never counted covered.**
  The ST-5 control fixture root carrying ONE runner suite (`verify-*.ps1`, exit 0) and ONE
  runnerless suite (`functional.md` only), driven through
  `Invoke-DurableSuiteRemeasure -Root <fixture>`.
  **Expected:** `DURABLE SUITE COVERAGE total=2 measured=1 unmeasured=1`; the runnerless suite
  prints `UNMEASURED SUITE: <suite> — no runner; its rows are NOT covered` and is named under
  `UNMEASURED SUITES:`, never under `MEASURED SUITE:`;
  `RESULT: MEASURED (1 of 2 suites measured; 1 unmeasured by name)`.
  **Defect world:** a leg counting every discovered suite as covered prints `measured=2
  unmeasured=0` → red.
  **Fails if:** the runnerless suite appears in `measured`, `UNMEASURED SUITES:` omits it, or the
  identity fails.

- [ ] **F-18 (R-5.2, AC5, ST-5) — non-zero runner exit control and fail-closed.**
  The ST-5 control fixture whose runner exits non-zero; plus an empty-population root (no suite dir
  with `functional.md`).
  **Expected:** the non-zero runner prints `RESULT: FAILED (<suite>: runner exit <code>)`, exits 1,
  and never counts that suite as measured; the empty root prints `RESULT: FAIL-CLOSED (<reason>)`
  with exit 2 (a leg that cannot judge is not a pass).
  **Fails if:** a non-zero runner reads as measured or exits 0, or an empty population reads
  `MEASURED`.

- [ ] **F-19 (NFR-1, ST-1) — pre-flight execution receipt.**
  Read the posted `## Developer ST-1 — verification` comment on issue #3613
  (`gh issue view 3613 --json comments --jq "[.comments[].body]"`); then run
  `rust-script .opencode/scripts/pipeline-state.rs --action build-identity --json` and
  `powershell -File .opencode/scripts/test-scripts.ps1` at the spec tip.
  **Expected:** the ST-1 comment records the starting-tree harness exit status,
  `rustc`/`cargo`/`powershell` versions and the harness `Total:`/`Passed:`/`Failed:`/`Skipped:`
  counts; `build-identity --json` prints `attribute`, `identity` and `commit`; the tip harness exits
  0 with `Passed:` equal to `Total:`, no `Failed:` line and `Skipped:` 0.
  **Defect world:** a statically inferred "already green" with no receipt, or a tip run with a
  `Failed:` line.
  **Fails if:** the ST-1 comment is absent or carries no harness counts, or the tip harness is red
  or skipped.

- [ ] **F-20 (NFR-2, ST-2, ST-3, ST-4, ST-6) — dependency-free state machine, zero new warnings.**
  Run `cargo build --manifest-path .opencode/scripts/pipeline/Cargo.toml`; read
  `.opencode/scripts/pipeline/Cargo.toml`; run
  `git diff origin/main HEAD -- .opencode/scripts/pipeline/src .opencode/scripts/pipeline-state.rs`.
  **Expected:** the build exits 0 with no new warning line; `Cargo.toml` gains no dependency; the
  diff adds no `#[allow(` line; the `pipeline-state.rs` shim is unchanged.
  **Fails if:** a new dependency, an added `#[allow(`, a new warning line, or a changed shim.

- [ ] **F-21 (R-6.1, AC1/AC2/AC3, ST-6) — `state-machine.md` re-cut.**
  Read `docs/agentic-pipeline/state-machine.md` and quote each re-cut sentence.
  **Expected:** the event enum carries `staging.accepted`; the attributes list carries `stream` on
  `dispatch.recorded`/`dispatch.session`/`dispatch.superseded` and `paths`/`count` on
  `staging.accepted`; the `dispatch` action row names `--stream`,
  `dispatch-<role>.<stream>.json` and the legacy read projection (`dispatch-<role>.json` →
  `stream=default`); the `tokens` row names the 4-column
  `dispatch_join(session_id, role, phase, stream)` and the `unattributable:` line; the context
  snapshot note states that a refusal resolved by a later `staging.accepted` or a later merged
  `maint-pr` is not rendered.
  **Fails if:** the retired `dispatch_join(session_id, role, phase)` spelling or the role-keyed
  path as the only record path remains, or `staging.accepted` is absent from the enum.

- [ ] **F-22 (R-6.2, AC2/AC4, ST-3, ST-6) — skills re-cut.**
  Read `.opencode/skills/pipeline-state/SKILL.md` (the `dispatch`/`tokens` action rows) and
  `.opencode/skills/telemetry-query/SKILL.md` Recipe 18 and 18b.
  **Expected:** the SKILL action rows name `--stream`, the keyed record path, the 4-column join and
  the `unattributable:` line; Recipes 18 and 18b both use
  `dispatch_join(session_id, role, phase, stream)`; Recipe 18 selects `j.role, j.phase, j.stream`
  and groups `GROUP BY j.role, j.phase, j.stream ORDER BY 1, 2, 3`.
  **Fails if:** either skill still spells `dispatch_join(session_id, role, phase)` or Recipe 18
  lacks the `stream` column.

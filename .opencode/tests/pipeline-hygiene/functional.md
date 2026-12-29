# Pipeline hygiene functional tests

Derived from the #2797 QA Plan. **Verification policy: `static`** — this is a **GitHub-repo-config / pipeline-hardening slice with NO product runtime and NO `telemetry_spans`** (justification in the QA Expert A2A section). The verifier drives the **GitHub REST API / `gh` CLI against `FredoAi/fredo`** and the pipeline state machine — **not** the Fredo app. Where a live product/telemetry leg would normally appear for a `live`-policy spec, note that **no `telemetry_spans` leg applies** here.

**Verifier note on the harness:** `gh api` returns REST raw JSON (snake_case, e.g. `author_association`, `active_lock_reason`); `gh issue view --json <field>` returns `gh`-normalized camelCase (e.g. `authorAssociation`, `activeLockReason`). GraphQL returns camelCase (`lockedReason`). Both spellings are used below where each is the real payload.

**Open pipeline-issue set definition (the "pipeline issue" set, used by F-1/F-2/F-3/F-5):** every issue the state machine tracks via a pipeline label — `backlog`, `planning`, `ready-for-dev`, `testing`, `audit`, `cleanup`, `done` (and the `bug` label) — OR an open issue carrying a `spec/<n>` branch, OR the feature issue itself (#2797). Minimum required open set: **#2795, #2773, #2797**. Closed/done issues are out of scope (require no lock).

---

- [ ] F-1 (AC1) Enumerate open pipeline issues and confirm each is conversation-locked. Expected: `gh issue list --state open --json number,labels,title` returns the pipeline issue set; for EACH open pipeline issue `gh api repos/FredoAi/fredo/issues/<n>` reports `locked: true`; zero open pipeline issues are unlocked. The lock reason matches the triage-chosen value `off-topic` (`active_lock_reason` / GraphQL `locked.lockedReason`). Edge: a pipeline issue that closes mid-run is excluded as `not open` (not a failure); closed/done issues are never part of the set; #2795/#2773/#2797 must all be present and locked. **No `telemetry_spans` leg — config-only.**
- [ ] F-2 (AC2) A non-collaborator comment on a locked pipeline issue is blocked with an observable lock reason. Expected: `gh api repos/FredoAi/fredo/issues/<n>/comments` (or `gh issue comment <n>`) as a token/account with **no write access** returns HTTP 403 / "This conversation is locked" and the comment is NOT created; and the lock state read (`GET .../issues/<n>`) reports `active_lock_reason: "off-topic"`. Edge: if no external token is available, verify the boundary by the documented fallback — assert `locked: true` + persisted `active_lock_reason: "off-topic"` (GitHub enforces the block at its auth layer) and record that as the fallback in the evidence; distinguish a **lock-block** from a **repo-permission-block** (lock-block is a 403 on the comment endpoint of a `locked:true` issue regardless of repo read permission); the lock reason is informational metadata only — it does not change who may comment (the lock itself does). **No `telemetry_spans` leg — config-only.**
- [ ] F-3 (AC3) Maintainers/collaborators AND the state machine can still post `Status`/`Triage Plan`/`Tests Runs` comments on a locked issue. Expected: a collaborating agent/tester posts via the state machine (`comment --prefix Status` / a pending draft flush: `triage-plan.md` → `## Triage Plan`, `tests-runs.md` → `## Tests Runs`) onto a locked issue → HTTP 201 and the comment appears on the timeline; no 403 lock error; subsequent pipeline phases proceed. Edge: exercise each relevant prefix on the locked issue; confirm the lock does NOT break the state machine's auto side-effects (project Status-field transition mirror, `tests-commit`, plan assembly); prefer posting on a benign/scratch pipeline issue rather than the live feature issue. **No `telemetry_spans` leg — config-only.**
- [ ] F-4 (AC4) A repo-level guard is active for future issues AND a newly created backlog issue is comment-safe at birth. Expected: (a) `gh api repos/FredoAi/fredo/interaction-limits` reports `limit: "collaborators_only"` (a valid GitHub enum; NOT `contributors_only`/`existing_users`) at repo scope, AND/OR a documented lock-on-create policy exists (search `CONTRIBUTING.md`, `docs/`, `.github/`); (b) `gh issue create` (via the state machine `create-issue`) yields a newly created backlog issue that is born `locked:true` (or protected by the interaction limit so non-collaborator comments are stopped). Pass if ≥1 repo-level guard IS present AND the new issue is comment-safe; fail only if there is NO guard, NO documented policy, AND a new issue is born unlocked. Edge: the interaction-limit window must match the planning decision (`six_months` default; temporary by design — the re-apply cadence must be documented, NFR-WINDOW-1); verify the lock-on-create mechanism actually yields `locked:true` at creation, not via a manual follow-up (config completeness); interaction limits are repo-wide and affect all issues — record whether it breaks collaborator commenting on non-pipeline issues. **No `telemetry_spans` leg — config-only.**
- [ ] F-5 (AC5, negative) Every pre-existing external-author comment on open pipeline issues is flagged and excluded from every context/verdict read. Expected: for each open pipeline issue, `gh api repos/FredoAi/fredo/issues/<n>/comments` and read each comment's `author_association`; every comment whose value is NOT a write-capable role is flagged/identified (manifest recorded) so it is excluded from agent context; the flagged count matches the observed external-comment count. **Trusted (write-capable) roles = `OWNER`/`MEMBER`/`COLLABORATOR` PLUS the pipeline's own posting principal (`BOT`/`MANNEQUIN` — the state machine posts `Status`/`Triage Plan`/`Tests Runs` as a bot/mannequin, so those MUST NOT be flagged or verdict parsing breaks). Flagged roles = `NONE`/`CONTRIBUTOR`/`FIRST_TIME_CONTRIBUTOR`/`FIRST_TIMER`.** Edge: bots/dependabot that are NOT the pipeline's own principal are external; PR comments vs issue comments; timestamps relative to the lock; the pipeline's trusted-context ingestion (`get_issue_comments`/`latest_evidence_comment`/`count_verdict_comments_in_round`) MUST ACTIVELY exclude flagged authors, not merely note them — otherwise AC5 is a silent false pass. **No `telemetry_spans` leg — config-only.**

---

# #3200 rows — pipeline machine ports (ADDED by Spec #3200)

Scope: `.opencode/scripts/pipeline-state.rs` dependency ports (`GithubApi` / `Git` / `Workspace` /
`Clock`), the single selection seam `ports()`, and `docs/adr/0009-pipeline-machine-ports.md`.
**Verification policy: `static`** (N-5 in the plan) — AC1's harness run is a *process receipt* produced
by the developer/tester; every other leg is a source / grep / probe reading. No `telemetry_spans` leg
applies; no `cargo`/`pnpm` build is a gate. Row ids continue from the highest pre-existing id in this
file (F-5).

**G-431 note (absence-proof self-hit) — READ BEFORE EDITING THIS FILE.** Several rows below ban or
search for the mock-mode predicate and the raw-gh helper name. **Two defences, and the second is
mandatory because the first is incomplete:**

1. **Construction (primary).** The **assertion rows** build the pattern at run time
   (`$pat = 'mock_' + 'mode'`; `$pat = 'run_' + 'gh('`) rather than spelling it as a literal, so the
   row's own mechanism cannot become a hit against itself.
2. **The allowlist (mandatory, not optional).** **Prose in this suite DOES mention both tokens** — the
   cross-references, the mutation descriptions and the exploratory probes name them to explain what is
   forbidden. That residual is deliberate and unavoidable (a row that forbids a token must be able to
   say which), so `.opencode/scripts/check-ports-seam.ps1` **MUST enumerate `.opencode/tests/**` in its
   evidence allowlist.** Stated this way on purpose: claiming the suite never spells the token would be
   false, and a guard that scans raw text without the allowlist reddens on the rows that *require* it to
   exist.

**Residual, dispositioned (G-445):** the literal occurrences are **prose only** — never inside a
`$pat = …` assertion, never inside a `Select-String -Pattern` argument. A future editor adding a new
literal assertion must join the token as above. If the guard's allowlist cannot be widened, the
alternative is to reword the prose to describe the predicate without spelling it ("the mock-detection
predicate", "the raw-gh helper") — but that loses the mutation descriptions' precision, which is why the
allowlist is the chosen route.

**Measurement discipline (binding on every row below).** Every count is asserted **with the command
that produced it, pasted verbatim beside the number**. A bare count is not evidence: the `grep` tool
and `Select-String` count MATCHING LINES while `[regex]::Matches` counts OCCURRENCES, and the subject
file moved ~370 lines during this spec's own planning. `file:line` appears below only as orientation.

---

- [ ] F-6 (R-1 / AC1 — harness parity, **relational**) Run the oracle and compare to a
  COMMIT-PINNED baseline.
  **Executor:** DEVELOPER (ST-0 capture) then TESTER (after-run).
  **Baseline (ST-0, on the pristine fork tip, before the first `pipeline-state.rs` edit):**
  record `git rev-parse HEAD` as the baseline commit SHA, then run
  `powershell -File .opencode/scripts/test-scripts.ps1` and quote verbatim the four summary lines
  (`Total:` / `Passed:` / `Failed:` / `Skipped:`; the last two are conditional and normally ABSENT),
  plus `rust-script .opencode/scripts/pipeline-state.rs --action verify` → `INTEGRITY: OK`.
  **After (ST-7, on the completed spec tip):** run the same two commands and quote the same lines.
  **Expected:** `Total:` on the spec tip is **identical** to the baseline `Total:`; `Passed:` equals
  `Total:`; **no `Failed:` line**; **no `Skipped:` line**; `INTEGRITY: OK` present.
  **Disposition:** a `Total:` that **SHRINKS** is an unconditional **FAIL** (lost coverage). A `Total:`
  that **GROWS** is also a **FAIL** under the governing reading (resolution 1): this spec's new
  checks live in `.opencode/scripts/check-ports-seam.ps1`, **outside this count by construction**.
  A skip is **not** a pass and may never be offered as one.
  **Edge cases:** the baseline MUST be captured at the `spec/3200` fork point; if the commissioned
  Machinist batch lands between capture and measurement, the baseline is **re-captured at the new fork
  point** — it is never carried forward and never renormalised. A baseline quoted from memory, from an
  earlier session, or without its SHA is **not a baseline** and the row is UNVERIFIED, not PASS.
  **Mutation that must redden it:** add one `Test-Script` block anywhere in
  `.opencode/scripts/test-scripts.ps1` → `Total:` grows → red. Second mutation: delete one existing
  `Test-Script` block → `Total:` shrinks → red. A row that only asserted "zero failures" would stay
  green under both — that is why this row is relational.
- [ ] F-7 (R-1 / AC1 — `Failed:` is gated, not printed) Confirm the failure observable is the
  **absence** of a line, not a `Failed: 0` line. Expected: in the F-6 after-run, the literal `Failed:`
  and `Skipped:` strings do **not** appear anywhere in the report
  (`$out -match 'Failed:\s*0'` is **FALSE** — the harness prints the line only when
  `$failed -gt 0`). Edge: a tester who "greps for `Failed: 0`" will conclude the report is malformed;
  the correct reading is absence. **Mutation that must redden it:** change the harness to always print
  `Failed: $failed` → this row reddens (an unconditional line is a changed summary shape), and
  `test-scripts.ps1`'s own summary contract is broken. (G-271: this row asserts the AC's observable —
  zero failures — not an invented literal.)
- [ ] F-8 (R-1a / R-1b — mock-backed actions unchanged) One full synthetic spec through the mock,
  end to end, asserting each step's emitted line. **Executor:** TESTER.
  Run against a scratch mock store (`FREDO_MOCK_GH=1`, fresh `FREDO_MOCK_STORE`):
  `create-issue` → `transition` (planning→implementation) → `comment` → a `tests-runs.md` verdict
  flush → `audit-record --verdict success`.
  **Expected:** `CREATED:`, `TRANSITIONED:`, `COMMENTED:`, `SIDE-EFFECTS:`, `AUDIT RECORDED:` each
  appear with their **full shape** (see F-9..F-14) and the run exits 0.
  **Edge:** the three surviving mock-mode consumers must fire with byte-identical messages — see R-17.
  **Mutation that must redden it:** delete one `mock_gh_issue` arm in the mock adapter → a step FAILs
  or emits nothing → red.
- [ ] F-9 (R-2 / AC2 — `CREATED:` full shape) Assert the **whole emitted line**, not the prefix.
  Source shape: `CREATED: {}` where `{}` is the created issue URL/identifier the create path returned.
  **Expected:** the line matches `^CREATED: \S+$` **and** the payload is the same value the action
  reported as created (cross-read it back from the mock store / `gh issue view`).
  **Edge:** `CREATED:` is printed from more than one path — confirm the one under test emitted it.
  **Mutation that must redden it:** reformat to `CREATED - {}` or append a suffix → the anchored
  `^CREATED: ` match reddens. A prefix-only assertion (`-notmatch "CREATED:"`) would stay **green** —
  that mutation is exactly why this row exists.
  **Note for `main`'s verify head:** `test-scripts.ps1` asserts `-notmatch "CREATED:"` today (a
  presence check). This row is the **strengthening** the UI/UX cross-request asked for; it does not
  replace that assertion.
- [ ] F-10 (R-2 / AC2 — `TRANSITIONED:` full shape, THREE joins) Source shape:
  `TRANSITIONED: {} -> {} (label: {})` — from-phase, to-phase **and** the applied label are all part
  of the contract. **Expected:** for a `testing -> audit` transition the line is exactly
  `TRANSITIONED: testing -> audit (label: <label>)` with the real label string, and a `-> ` arrow with
  single spaces. Edge: the human-authorized rework line is a **different** token
  (`HUMAN-AUTHORIZED REWORK:`) — do not accept it in place of `TRANSITIONED:`.
  **Mutation that must redden it:** drop the `(label: {})` clause, or change the arrow spacing, or
  emit the to-phase twice → red. A `-notmatch "TRANSITIONED:"` check stays green under all three.
- [ ] F-11 (R-2 / AC2 — `BLOCKED:` two distinct shapes, and the stream they use) `BLOCKED:` is emitted
  in **two different contracts** and they must not be conflated.
  (a) **Gate refusal:** `println!` → **stdout**, and the process exits **0**. Source shapes:
  `BLOCKED: actor {} not allowed to {}` and `BLOCKED: {}` (free-form reason).
  (b) **Worktree post-condition failure:** `eprintln!` → **stderr**, and the process exits
  **non-zero**.
  **Expected:** (a) a role-gate refusal (e.g. `--agent developer --action audit-record`) prints
  `BLOCKED: actor developer not allowed to audit-record` on **stdout** and `$LASTEXITCODE` is `0`;
  (b) a worktree post-condition failure prints `BLOCKED: <action> at <path> — <reason>` on **stderr**
  and exits non-zero.
  **Edge:** asserting "a refusal exits 0" and then applying it to (b) FAILS a correct tree — these are
  two contracts and the row must state which it reads.
  **Mutation that must redden it:** route (a) to stderr → red; or make (b) exit 0 → red.
- [ ] F-12 (R-2 / AC2 — `COMMENTED:` full shape) Source shape: `COMMENTED: {} on #{}` — the **derived
  header** and the issue number. **Expected:** a `Status` flush prints `COMMENTED: ## Status on #<n>`
  (header text as the machine derives it, issue number as the real number). Edge: headers such as
  `## Triage Plan`, `## Tests Runs`, `## Developer ST-<id> — verification`,
  `## Development Summary (round <n>)` are all valid values of the first join — quote the one the run
  actually posted. **Mutation that must redden it:** swap the joins (`COMMENTED: #<n> on ## Status`) or
  drop ` on #` → red. A `-notmatch "COMMENTED: Tests Runs"` check catches only one header value.
- [ ] F-13 (R-2 / AC2 — `TESTS COMMITTED:` full shape, TWO joins + pluralisation) Source shape:
  `TESTS COMMITTED: feature '{}' ({} file(s)) to main`. **Expected:** `TESTS COMMITTED: feature
  'pipeline-hygiene' (<n> file(s)) to main`, with the single-quoted feature name, the file count, the
  literal `file(s)` and the trailing ` to main`. Edge: a NO-SUITES declaration prints a different
  notice and must not be accepted here. **Mutation that must redden it:** change `to main` to `to
  trunk`, or drop `file(s)` → red.
- [ ] F-14 (R-2 / AC2 — the remaining token families, one row, one anchored full-shape assertion each)
  For each token below assert the **anchored full shape** against a real invocation that emits it.
  Each line states its argument joins; a token whose joins are missing is a red. (34 rows; the
  enumeration was produced by a full scan of `println!` literals in the post-change source, not from
  the UI/UX list — that list is a subset.)
  | Token | Full emitted shape (argument joins) | Reddening mutation |
  |---|---|---|
  | `CLOSED:` | `CLOSED: #{n} as {phase}` — and a SECOND shape `CLOSED: #{n} (app/dependabot)` on the dependabot path | drop ` as {phase}` |
  | `EDITED:` | `EDITED: #{n} body replaced (body hash {hash})` | drop the hash clause |
  | `NO-OP:` | `NO-OP: #{n} body is unchanged (identical content); nothing recorded` | truncate the tail |
  | `LINKED:` / `ALREADY LINKED:` | `LINKED: #{n} revises #{r}` / `ALREADY LINKED: #{n} already revises #{r}` | collapse the two tokens into one |
  | `REVISES:` | `REVISES: #{n} (intent {intent})` | drop ` (intent …)` |
  | `UNBLOCKED:` | `UNBLOCKED: #{n}` | add a suffix |
  | `WORKTREE CREATED` | `WORKTREE CREATED (detached at {base} @ {commit}): {path}` | drop ` @ {commit}` |
  | `WORKTREE EXISTS (reused):` | `WORKTREE EXISTS (reused): {path} @ {head}` | drop ` @ {head}` |
  | `WORKTREE REMOVED:` | `WORKTREE REMOVED: {path}` | swap to `WORKTREE DELETED:` |
  | `=== PIPELINE STATE ===` | the context block's fixed field labels (`Phase:`, `Feature:`, `Validation:`) and its closing `====================` rule | drop the rule, or reorder two labels |
  | `TRIAGE A2A FILE CREATED:` | `TRIAGE A2A FILE CREATED: {path}` | drop the path |
  | `TRIAGE PLAN DRAFTED:` | `TRIAGE PLAN DRAFTED: {path} (sections: {n})` | drop ` (sections: …)` |
  | `SPEC BRANCH CREATED:` | `SPEC BRANCH CREATED: {branch}` | swap to `BRANCH CREATED:` |
  | `SPEC PR CREATED:` | `SPEC PR CREATED: {url}` | drop `SPEC ` |
  | `SPEC PR MERGED:` / `SPEC MAINT PR MERGED:` | `SPEC PR MERGED: #{n}` / `SPEC MAINT PR MERGED: {url} ({branch})` | merge the two tokens |
  | `PLAN UPDATED:` | `PLAN UPDATED: {path} section '{key}' replaced` | drop the section key |
  | `SWEPT:` | `SWEPT: orphaned worktree dirs removed: {list}` | drop the comma join |
  | `ROOT LEASE RELEASED:` | `ROOT LEASE RELEASED: #{n} no longer holds the repo root ({cause})` | drop the parenthesised cause |
  | `RECOVERY:` | `RECOVERY: re-posted the missing \`## Triage Plan\` comment on #{n}` | drop the issue join |
  | `PRUNED LOGS:` | `PRUNED LOGS: {n} file(s) (older than 7d or >200MB)` | drop the threshold clause |
  | `FINAL STATUS POSTED:` | `FINAL STATUS POSTED: #{n}` | add a suffix |
  | `AUDIT RECORDED:` | `AUDIT RECORDED: {verdict} on #{n}` | swap the joins |
  | `EVIDENCE UPLOADED:` | `EVIDENCE UPLOADED: #{n} -> {url} ({image})` | drop the parenthesised image |
  | `IMPROVEMENT COMMENTED:` | `IMPROVEMENT COMMENTED: round {n} on #{n}` | drop `round` |
  | `SPEC SIZE RECORDED:` | `SPEC SIZE RECORDED: {n} story points` | change the unit |
  | `GUARDRAIL ID ALLOCATED:` | `GUARDRAIL ID ALLOCATED: G-{NNN} on #{n} — …` | zero-pad style change |
  | `RECONCILED:` | `RECONCILED: superseding \`## Tests Runs (round {n})\` verdict posted on #{n} (…)` | drop the round |
  | `SIDE-EFFECTS:` | `SIDE-EFFECTS: {a}; {b}` (semicolon-joined) | change the separator |
  | `LOCKED ON CREATE:` / `LOCKED:` | `LOCKED ON CREATE: #{n}` / `LOCKED: #{n} ({title})` | merge the tokens |
  | `HARDENING:` | `HARDENING: locked {a} open pipeline issue(s); skipped {b} …; failed {c}` | drop one counter |
  | `INTERACTION LIMIT SET:` | `INTERACTION LIMIT SET: collaborators_only (six_months) on {repo}` | change the enum |
  | `DEPENDABOT PRS:` | `DEPENDABOT PRS: closed {a} …; skipped {b} …; failed {c}` | drop one counter |
  | `INTEGRITY: OK` | `INTEGRITY: OK — record is append-only and unmodified` (em dash + clause) | prefix-only match stays green — see F-15 |
  | `INTEGRITY: TAMPER DETECTED` | `INTEGRITY: TAMPER DETECTED` then one indented problem line each | drop the problem lines |
  **Retired — do NOT re-add:** the `SYNCED:` token (`SYNCED: local \`main\` fast-forwarded to origin/main (working tree preserved)`) was **retired by the #3308 machine fix** — the `tests-commit` local-sync leg no longer prints it — so it is deliberately NOT one of the enumerated shapes here.
  **Expected:** every row of the table is exercised by the invocation that can emit it, and the quoted
  line matches its anchored shape. Rows whose action cannot run in this round (a real merge, a real
  upload) are **`logic-verified, no discriminating run`** — quote the emitted `println!` from the
  post-change source and say the action is not executable statically. Never claim a run you did not do.
  **Edge:** `WARNING:`, `NOTE:`, `SKIPPED:`, `MOCK COMMIT:` and `Record integrity:` are also printed
  and are **not** in the frozen token list for AC2 — do not count them as failures, and do not accept
  one in place of the token under test.
- [ ] F-15 (R-2 / AC2 — `INTEGRITY:` is not prefix-sufficient) The success line is
  `INTEGRITY: OK — record is append-only and unmodified` (em dash U+2014 and the clause). The tamper
  line is bare `INTEGRITY: TAMPER DETECTED`. **Expected:** assert the full success line including the
  clause, AND that the tamper line does **not** carry the clause. Edge: an existing harness assertion
  (`-notmatch "INTEGRITY: OK"`) is prefix-only and would stay green if the clause were dropped — this
  row is the discriminating one. **Mutation that must redden it:** replace the em dash with a hyphen,
  or drop the clause → red.
- [ ] F-16 (R-3 / AC3 — leg (a): ≤1 root-resolution spawn) **Executor:** TESTER. **Instrument:**
  `.opencode/scripts/check-ports-seam.ps1` (the Architect's binding-names block calls the same artifact
  `pipeline-root-spawn-probe.ps1` — one artifact, one name; reconciled in the QA section).
  **PRE-FLIGHT — choose a MULTI-PATH action, or this row is vacuous.** The measured action must resolve
  the root on **more than one independent path**, otherwise "≤ 1" is trivially true and removing the
  cache would not redden anything. **Verified against the tree at authoring:** `--action metrics` is the
  WRONG choice — `metrics_per_issue` → `read_issue_events` → `event_log_path` → `project_root()` is a
  **single** resolution path, so it cannot discriminate. **`--action context --issue <n> --agent <role>`
  is the intended candidate**: it reaches the root through several independent paths
  (`playbook_path` → `project_root`; `current_phase`/`retry_state` → the event log →
  `event_log_path` → `project_root`; `read_env_lease`; `check_env_evidence`). **The tester confirms the
  multi-path property before measuring** — with the cache present, the pre-change baseline of the same
  action is the reference: the row requires that the action used the root ≥ 2 times before the change
  (readable from the post-change source's call graph, or from a probe run on a copy with the cache
  disabled). If the chosen action turns out to be single-path, **pick another and say which** — do not
  record a vacuous PASS.
  **Tree condition:** the measurement MUST be taken with `FREDO_MOCK_GH` **unset**, because in mock mode
  the git port is simulated and no real `git` process is spawned — a zero there is vacuous.
  **Measure with the restated instrument — `-Ac3Trace`, not a PATH shim.** An earlier revision of this
  row armed a shim, ran the action, then read the shim's report (three steps, and a shim binary named
  in the row); **that instrument was never built** — the guard's `param()` declares exactly
  `-SelfTest`, `-CiPatch`, `-Ac3Trace`, `-Target`, `-PendingPath`, `-Child`, `-TimeoutSecs`. The AC3 receipt is a `GIT_TRACE2_EVENT` read: the guard
  runs the child under git's own trace2 facility, every git process the action spawns writes a `start`
  event carrying its `argv`, and the guard classifies each one.
  In ONE invocation, from a shell where `FREDO_MOCK_GH` is unset:
  `powershell -File .opencode/scripts/check-ports-seam.ps1 -Ac3Trace -Child "<the multi-path action, verbatim>"`
  **Expected, quoting these lines from that one run:** `CHILD EXIT: 0`; `TRACE FILE: created (N git
  start event(s))` — a never-created trace is **exit 2 = NOT MEASURED**, never a pass;
  `ROOT-RESOLUTION SPAWNS: 0` or `1`; `AC3: PASS - root-resolution spawns n <= 1 (bound: {0,1}); the
  worktree identity probe was NOT counted`; exit **0**.
  **Edge:** this leg alone is **unfalsifiable** if the wrapper never fired (zero equals zero). It is
  only binding together with F-17 (the control) and F-18 (the cross-check) — report all three or report
  the row UNVERIFIED.
  **Mutation that must redden it:** remove `static ROOT_CACHE: OnceLock<PathBuf>` (make
  `Workspace::root()` spawn on every call) → a **multi-path** action records **N≥2** → red. **On a
  single-path action this same mutation records 1 and the row stays green** — which is exactly why the
  pre-flight above is part of the row.
- [ ] F-17 (R-3 / AC3 — leg (b): the NON-VACUITY control, the G-520 close) **Executor:** TESTER.
  **Expected, two sub-legs, read from the SAME `-Ac3Trace` invocation as F-16 — nothing extra to run:**
  (b1) **The instrument proves itself before its measurement is believed.** The guard runs its own
  deliberate control — two `git rev-parse --show-toplevel` calls — and prints
  `CONTROL: 2 deliberate calls -> 2 (expected 2)`. Any other value exits **2** with `AC3: FAIL - the
  instrument is vacuous (two deliberate root-resolution calls did not read 2)`; read that as
  **UNVERIFIED**, never PASS.
  (b2) **The measured leg recorded something to read:** `TRACE FILE: created (N git start event(s))`
  with **N ≥ 1**. `TRACE FILE: NOT CREATED (<path>)` exits **2** and prints `AC3: NOT MEASURED
  (exit 2)` — a trace file that was never created is exactly the zero-equals-zero shape this
  instrument exists to replace, so it is **UNVERIFIED**, never "ROOT-RESOLUTION SPAWNS: 0".
  **RETIRED, and why:** the earlier (b3) asserted that a `git` PATH shim propagated the delegated exit
  code. There is no shim in the shipped guard — the instrument does not intercept `git`, it reads a
  trace the **real** `git` writes — so the leg has no subject. Its intent (the reading came from the
  real binary) is carried by the trace being written by git itself: there is no wrapper whose exit
  code could be forged.
  **Edge:** both sub-legs concern the **instrument**, not the product — they cannot fail while the
  product is broken, and they cannot pass while the probe is dead. Quote the guard's printed lines;
  do not re-derive the counts.
  **Mutation that must redden it:** in a throwaway copy, make the control child run ONE call instead
  of two → (b1) reads 1 and exits 2 → red. Second mutation: have `-Child` clear `GIT_TRACE2_EVENT` in
  its own environment → (b2) reads `TRACE FILE: NOT CREATED` and exits 2 → red.
- [ ] F-18 (R-3 / AC3 — leg (c): the classification control, and the `-C` scoping) **Executor:** TESTER.
  **Expected, from the same `-Ac3Trace` receipt as F-16/F-17:**
  (c1) **The classification control is the discriminative half, and it must read**
  `CLASSIFICATION CONTROL: bare -> root-resolution, -C <path> -> identity-probe (the split is REAL)`.
  If instead the guard prints `CLASSIFICATION LIMIT: trace2 argv did not carry the -C split on this
  host (…)` it exits **2** with `AC3: INCONCLUSIVE`; read the row as **UNVERIFIED** — the guard still
  reports a COMBINED count in that case, and that combined count is explicitly **not** AC3's reading.
  (c2) **Scoping:** in the pasted `CLASSIFIED ARGV (measured leg):` lines, every invocation counted as
  `root-resolution` is a bare `git rev-parse --show-toplevel`, and any `git -C <path> rev-parse
  --show-toplevel` (the worktree identity probe in `git_toplevel`) reads **`identity-probe`** and is
  reported separately as `IDENTITY-PROBE SPAWNS: n (NOT counted as root resolution)`. AC3 is scoped to
  the no-`-C` form; a row that counted both would make every worktree action fail a correct tree.
  (c3) **The measured action is visible rather than inferred:** the same receipt prints
  `OTHER GIT PROCS: n` and one classified argv line per observed git process — quote the line for the
  action's own root resolution, so a reading taken on a different action shows up as a different
  action.
  **RETIRED, and why:** the earlier (c1) ("the last recorded `root-resolution` value equals the root the
  action used") and (c2) (the shim's resolved binary is the same one `Get-Command git` reports) had
  subjects only in the shim design — a recorded path, and an armed `PATH`. The trace2
  instrument records `argv`, not resolved roots, and does not re-point `PATH` at all: the binary under
  measurement is whatever `git` the action invoked. Their intent is carried by (c2)/(c3) above.
  **Edge:** the guard looks for `-C` across the WHOLE `argv` (`Get-GitClass`), which is the
  conservative direction — it can under-count root resolution, never over-count it — so a `-C`
  anywhere in an invocation keeps it out of AC3's numerator. The instrument's **stated limit** is
  recorded, not hidden, and is the guard's own: it observes the git spawns made by the measured
  process TREE under the trace variable it pins, so a child that cleared `GIT_TRACE2_EVENT` from its
  environment would escape it (no such path exists here — `Command::new` inherits the environment).
  **Mutation that must redden it:** in a throwaway copy, hardcode the classification to
  `root-resolution` → (c2) red on the pasted argv lines (a `-C` line reads `root-resolution`), and
  (c1)'s control no longer reads the split. Second mutation: classify `-C` forms as `root-resolution`
  in the copy → a worktree action's `ROOT-RESOLUTION SPAWNS` exceeds 1 → red.
- [ ] F-19 (R-4 / AC4 — pair leg 1: no branching outside the mock module, EXCEPT the named survivors)
  **Executor:** TESTER (grep is a shell verb). Construct the pattern, never spell it:
  `$pat = 'mock_' + 'mode\('`; then
  `Select-String -Path .opencode/scripts/pipeline-state.rs -Pattern $pat | Select-Object LineNumber, Line`
  and paste the FULL result set. **Expected:** every match is inside the `mod mock_adapters { … }`
  block **or** is one of the three NAMED survivors, each of which must be identified by its enclosing
  symbol: `guard_worktree_simulation` (the #3197 safety refusal), `is_hex_sha` (the literal `mock-sha`),
  and `main`'s `is_mock_verb` gate. Zero unaccounted matches. **The row asserts the SET, never a bare
  zero:** AC4's literal text ("the only matches are inside the mock adapter module") **cannot** be
  satisfied while the forbidden-changes list protects all three, so the row keeps AC4's proof and
  **adds** the survivor list (G-411: the proof is added to, never edited).
  **Edge:** the guard family's own text must be excluded from the searched universe, or the search's
  own storage becomes a hit (G-431) — see the note at the head of this file.
  **Mutation that must redden it:** add a branching site outside the module that is not a survivor
  (e.g. a new `if <predicate>()` in a call site, or a helper `fn is_mock()` living outside the module) →
  an unaccounted match → red. **Second mutation, and the one F-19 alone CANNOT catch:** keep the
  predicate's definition **inside** the module and re-expose it as a public helper
  (`mock_adapters::is_mock()`), then branch on it at a call site. The token still appears **only inside
  the module**, so this leg stays **green** while the property AC4 describes ("the mock is an
  implementation, not a branch") is broken at that call site. That is precisely why this leg is **not
  binding alone** and F-20 (trait-impl + reachability) must pass too. **Third mutation:** delete
  `MockGithubApi` → this leg goes green while F-20 reddens; that asymmetry is the forbidden
  delete-the-mock world the pair exists to catch.
- [ ] F-20 (R-4 / AC4 — pair leg 2: the mock EXISTS and is a trait implementation, and is reachable)
  **Expected, all three:**
  (a) The mock adapter type implements the named port trait — assert the literal declaration
  `impl GithubApi for MockGithubApi` (and the `Git`/`Workspace` counterparts) exists in the tree;
  (b) the mock module `mod mock_adapters` exists and is non-empty (it is AC4's grep target);
  (c) the mock is **reachable** — the harness exercises it under `FREDO_MOCK_GH=1`, evidenced by F-8's
  end-to-end mock run emitting its `CREATED:`/`TRANSITIONED:` lines. A mock that compiles but is never
  selected is not "an implementation the runtime reaches".
  **Edge:** this is the leg that makes F-19 honest. AC4 alone is satisfied by *deleting the mock*, which
  a forbidden change forbids — so a token-count row **passes in a world that violates the spec**.
  **Mutation that must redden it:** delete `struct MockGithubApi` / its `impl` → (a)+(c) red.
  Second mutation: keep the struct but return `Err("not implemented")` from every method → F-8 red
  (the mock run fails), so (c) reddens.
- [ ] F-21 (R-5 / AC5 — the ADR exists and is complete) **Expected:** `docs/adr/0009-pipeline-machine-
  ports.md` exists in the spec diff and contains, verbatim in shape:
  `# ADR-9: <title>`; `- **Status:**`; the four level-2 headings `## Context`, `## Decision`,
  `## Consequences`, `## Rejected alternatives`; a statement of **structural DDD only**; and **all
  four** rejected alternatives: (1) rewrite, (2) full tactical DDD, (3) markdown glossary — which must
  **cite `docs/adr/0005-object-first-vocabulary.md`**, and (4) big-bang workspace split.
  **Edge:** the file must NOT describe this slice as changing the CLI or stdout surface — that claim is
  false against AC2 and no other row would catch it. Cross-check with F-15/F-9..F-14: the ADR's prose
  and the frozen tokens must agree. Also: the four headings must be **real** headings in the ADR file
  (the plan writes them as `§` labels only to survive the machine's non-fence-aware section scanner —
  a developer who copies `§` verbatim ships a broken ADR).
  **Mutation that must redden it:** delete the `docs/adr/0005` citation → red. Omit the
  markdown-glossary alternative → red. Leave `§ Context` instead of `## Context` → red.
- [ ] F-22 (SM-1..SM-4 — the success metrics, each with its instrument) Assert all four and state the
  instrument beside each number:
  | Metric | Command (paste verbatim with its output) | Post-change target | Reddening mutation |
  |---|---|---|---|
  | SM-1 mock-mode predicate sites outside the mock module | `$pat = 'mock_' + 'mode'; [regex]::Matches((Get-Content .opencode/scripts/pipeline-state.rs -Raw), $pat).Count` **and** the line-based `Select-String` form | the named survivor set only (3 symbols), zero unaccounted | a new branching helper outside the module |
  | SM-2 genuine external raw-gh call sites outside the adapters | `$pat = 'run_' + 'gh\('; [regex]::Matches(..., $pat).Count` **and** `Select-String` | the restatement governs: **no raw spawn (`Command::new(` / `.spawn()`) outside the adapters — 0**, as asserted by `check-ports-seam.ps1`. `run_gh` survives as a thin FORWARDER (`ports().gh.raw(args)`), so a non-zero `run_gh(` call-site count is EXPECTED and is not the metric (the original "46 → 0" is unreachable by the forwarder form and was restated by the Architect) | a raw spawn outside the adapters → count > 0 |
  | SM-3 root-resolution spawns per process | the `-Ac3Trace` receipt (F-16/F-17/F-18) | **≤ 1** | cache removed → N≥2 |
  | SM-4 harness total + failures | F-6's four-line comparison vs the **post-sync** baseline commit | identical `Total:`, zero `Failed:` | an added or deleted `Test-Script` |
  **Expected:** all four reported with their command and output. **Edge:** every absolute census figure in this row is **stale and must be re-derived at the tested tip** — they have been wrong on this spec four times (`Command::new` 7 vs 5, `mock_mode` 17 vs 15, `run_gh` 48, `project_root` 61 vs 58) because each was measured on a different tree. At `60158ad` the measured census is: `Command::new(` **6**, `.spawn()` **2** (all 8 inside `mod adapters`), `mock_mode` **5** (1 definition + 1 selection + 3 named survivors), `run_gh(` **47** (1 definition + 46 forwarder call sites + 1 comment), `project_root(` **59** (1 definition + 58 forwarders). Never assert the backlog's "13 → 0" / "42 → 0" — those literals are unsatisfiable on the shipped code. Report the drift explicitly rather than quietly matching the card.
  **SUPERSESSION (recorded by the Tester, round 1, at `60158ad`).** The SM-2 target cell read, before this edit:
  *"**0**"* for `run_gh(` external call sites. That is **unreachable** in the shipped design: `run_gh` survives as a
  thin forwarder, so its 46 call sites remain by construction, and the Software Architect's 2026-11-28 rescope
  restated the metric as *"no raw `gh`/`git` spawn outside the adapters"*. The cell now states the restatement.
  The **observable did not weaken** — it moved from a count that the forwarder form makes unattainable to the
  zero that the seam actually guarantees, and that zero is asserted by the committed guard. The stale absolute
  figures ("15 sites", "46 external sites") were also replaced by re-derived-at-tip values, because they were
  measured on earlier trees and this row is required to be re-derivable (G-504).
- [ ] F-23 (the new guard's own existence, pass, and `-SelfTest` — where this spec's NEW protection is
  proved) **Executor:** TESTER. **Expected:** `.opencode/scripts/check-ports-seam.ps1` exists, and all
  three of the following pass:
  (a) `powershell -File .opencode/scripts/check-ports-seam.ps1` → exit **0**;
  (b) `powershell -File .opencode/scripts/check-ports-seam.ps1 -SelfTest` → exit **0**, printing
  `SELFTEST: PASS (all seven controls passed)` **and seven** `CONTROL` lines (`CONTROL 1-6 (RED|GREEN)`
  plus `CONTROL 7 (CONTRACT)`) — count them in the pasted output (the family convention: exit 0 = every
  control passed, 1 = a control failed; the count is asserted, never eyeballed — that is what keeps this
  row in step with the guard when a control is added). Control 7 is the argument-contract control and
  its line is exactly `CONTROL 7 (CONTRACT): an unrecognised switch exits 2 and a plain -Target scan of a
  pristine copy still exits 0 - PASS`: it re-invokes the guard as a child, so it is also the receipt that
  an unknown flag exits **2** (could not run) rather than 0 — the false green this repair removed. All
  seven controls are FIXTURES (control 7's plain leg scans a pristine temp copy via `-Target`, never the
  shipped `pipeline-state.rs`), so this leg reads the INSTRUMENT only: a red here never means the tree is
  violated — that reading belongs to (a);
  (c) it is **CI-wired AND not skippable on a pipeline-only PR** — `.github/workflows/validate.yml`
  contains the two `run:` steps (the check AND the check with `-SelfTest`) **and the path filter of the
  leg they land in names the new script's path**. Assert by quoting all three: the two `run:` lines and
  the filter entry. **This is not pedantry, it is the gate's own semantics:** the `docs` filter today
  names `docs/**`, `.opencode/tests/**`, `check-navigation-prose-retired.ps1` and the two workflow files —
  it does **not** name `pipeline-state.rs` or `test-scripts.ps1`. A guard step added to `docs-validate`
  without a filter change is **skipped** on a pipeline-only PR, and the aggregating `validate` job
  accepts `skipped`, so the required check goes green **without running the guard**. A vacuous CI step is
  worse than none, because it looks like protection.
  **WIRED (measured 2026-11-30) — no longer blocked.** This row asserts the **shipped**
  `.github/workflows/validate.yml`, and that file now carries all three coupled edits: the guard `run:`
  step **and** its `-SelfTest` `run:` step in the `docs-validate` job, plus **both** `docs` path-filter
  entries (`.opencode/scripts/check-ports-seam.ps1` **and** `.opencode/scripts/pipeline-state.rs`) —
  #3268 merged. The staged file `.opencode/skills/pipeline-state/validate-yml-pending-3200.yml` is now a
  **redundant historical artefact**: nothing in this row may be satisfied by pointing at it (a row that
  asserts the staging instead of the wiring passes while the guard runs in no CI job, the same defect
  class as a document claiming a mechanism it does not have). `-CiPatch` reports it as ALREADY APPLIED
  (NO-OP, exit 0) and says the staged copy is redundant — that is the correct reading, not an error.
  The `**Mutation that must redden it:**` legs below are executable now.
  **Edge:** a `check-*.ps1` **without** `-SelfTest` would be the **first in the family**
  (`check-sqlite-retired.ps1`, `check-navigation-retired.ps1`, `check-navigation-prose-retired.ps1`,
  `check-plan-drivability.ps1`, `check-companion-commands-retired.ps1`, `inspect-webview-config.ps1`
  all carry one) — that absence is a signal, not a convenience. A check no leg runs is decorative.
  **This row is where AC1's arithmetic is paid for:** the new checks live OUTSIDE
  `test-scripts.ps1`, which is why F-6 can demand an identical `Total:` without an AC amendment.
  `test-scripts.ps1`'s total is the **authoritative** count for AC1 (it is the harness AC1 names);
  `check-ports-seam.ps1` is additional protection, outside that count by construction. Stating this is
  what stops a later reader concluding AC1 was dodged.
  **Mutation that must redden it:** remove the `-SelfTest` step from `validate.yml` → (c) red. Remove the
  filter entry so the step is skipped on this PR's own path → (c) red (a green-but-skipped step is a
  failed row, not a pass). Make one `-SelfTest` control stop asserting (e.g. return `$true`
  unconditionally) → (b) red, provided (b) is read as exit status **and** the printed control lines are
  counted.

---

# #3304 rows — the design-record planning-exit gate (ADDED by Spec #3304)

Scope: the new committed check `.opencode/scripts/check-ui-surface-declared.ps1` (refuses a
plan whose `## UI/UX Expert` design decision was SKIPPED), its committed plan fixtures, the
harness pins in `.opencode/scripts/test-scripts.ps1`, the census composition in
`.opencode/scripts/check-plan-drivability.ps1` (REQ-10), and the prose carriers (template +
three playbooks). **No permission change**: `opencode.json` is untouched and the new script
holds no direct grant.
**Verification policy: `static`** — every reading below is an **executed exit code** over a
committed plan fixture, or a source/config read. There is **no product runtime, no webview, no
`telemetry_spans` span and no screenshot** in this slice; a `live` leg would be unsatisfiable.

**HOW THE TESTER RUNS THE GATE — this is the executability contract (G-476).** The tester
holds **no grant** for `powershell -File .opencode/scripts/*`; it holds
`powershell -File .opencode/tests/*` and `powershell -File .opencode/tmp/*`. So BOTH halves are
reached ONLY through the committed thin runner, which invokes the target and propagates its
exit code (0 clean / 1 refused / 2 could not run) and prints a final `EXIT: <n>` line:

```
powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -Fixture .opencode/tests/pipeline-hygiene/fixtures/<fixture>.md
powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -SelfTest
powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -Census -Fixture .opencode/tests/pipeline-hygiene/fixtures/<fixture>.md
```

Run from the repo root. **`-Fixture` and the runner path are single commands — never piped**
(the compound-command deny family refuses `|`, `;`, `&&`). ST-3 was DELETED: REQ-10's census
composition — the check invoked as a CHILD of the already-granted
`check-plan-drivability.ps1` (`opencode.json:772-773`) — is the sanctioned route, and `-Census`
drives it.

**Fixture inventory (COMMITTED, non-draft — `.gitignore:230` excludes only `.opencode/tmp/`,
so `tests-commit` persists these at `planning -> implementation`):**
`ac1-bare-na.md`, `ac1-bare-na-nopath.md`, `ac1-reasoned.md`, `ac2-override.md`,
`ac2-override-no-why.md`, `ac2-override-placeholder.md`, `ac3-one-direction.md`,
`ac3-two-directions.md`, `ac3-zero-directions.md`, `ac4-generic-row.md`,
`ac4-name-mismatch.md`, `ac5-no-reason.md`, `ac5-docs-no-contract.md`,
`ac5-docs-contract.md`, `edge-placeholder-reason.md`, `edge-fenced-direction.md`,
`edge-contradiction.md` — all under `.opencode/tests/pipeline-hygiene/fixtures/`.

**Mutation recipe (SCRATCH, gitignored):** to plant a mutation, copy the named COMMITTED
fixture's text to `.opencode/tmp/3304/mut/<name>.md` (tester-writable; copy via the `edit`
tool), apply the one stated edit, and run the same runner with
`-Fixture .opencode/tmp/3304/mut/<name>.md`. The committed fixture stays pristine; never edit
it in place.

---

- [ ] F-24 (AC1 — a UI-touching plan cannot return a bare `N/A`; the refusal NAMES the path).
  **Legs, in one session, from the repo root:**
  (a) `powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -Fixture .opencode/tests/pipeline-hygiene/fixtures/ac1-bare-na.md`
  → **exit 1**, output contains a `PROBLEM:` line carrying the verbatim path
  `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`, and `EXIT: 1`;
  (b) same with `-Fixture .../ac1-bare-na-nopath.md` → **exit 1**, and the output contains
  **no** `apps/ui/` token (the refusal is REQ-6's, not REQ-1's);
  (c) same with `-Fixture .../ac1-reasoned.md` → **exit 0**, output contains `RESULT: CLEAN`
  and `EXIT: 0`.
  **FAILABILITY:** the reason is the pass discriminator ((c) → 0 only with a valid
  `**N/A reason:**`), the path is the message discriminator ((a) names it, (b) does not).
  **DIFFERENCE (G-520):** the defect world (a check that ignores the file list) reads (a) as
  exit 1 **without** the path — identical to (b) — so (a)+(b) together distinguish it; a check
  that ignores the section reads (a) as exit 0. **Mutation that must redden (a):** remove the
  `uiPaths` branch from the check → (a) reads 0. Remove the `N/A reason` requirement → (b)
  reads 0. **NOTE (plan correction, recorded in the A2A `## Discussion`):** deleting the path
  alone cannot yield exit 0 under C3/REQ-6 (a bare `N/A` is refused on its own), so the two
  legs above are the satisfiable form of "the path is the discriminator".
- [ ] F-25 (AC2 — a reasoned override is honoured, an unreasoned one is not).
  **Legs:** `-Fixture .../ac2-override.md` → **exit 0**, `RESULT: CLEAN`;
  `-Fixture .../ac2-override-no-why.md` → **exit 1** naming
  `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`;
  `-Fixture .../ac2-override-placeholder.md` → **exit 1** naming the same path (a `<...>`
  value is ABSENT); `-Fixture .../edge-contradiction.md` → **exit 1** and the output names
  BOTH the override and the design assets (REQ-8, one surface / one answer).
  **FAILABILITY:** (valid) → 0 while (no-why) → 1 is the whole AC; remove the `why:`
  validation from the override parser → the no-why leg reads 0. **Mutation that must redden
  the placeholder leg:** make `<...>` a valid value → it reads 0.
- [ ] F-26 (AC2/AC3 — the record survives into the POSTED plan; G-415 non-draft).
  **Command:** `gh issue view 3304 --json comments --jq ".comments[].body"` (the tester holds
  `gh issue view*`). **Expected:** the posted `## Triage Plan` comment body contains, verbatim,
  the `## UI/UX Expert` section's **first non-empty line** (which C3 requires to be `N/A`) and
  its literal `**N/A reason:**` line, with the same sentence the A2A section
  `.opencode/tmp/3304/triage.md` carries — i.e. the section is posted by the same assembly
  (`orchestrator.md` step 5) that would carry a pin or an override. **FAILABILITY:** the
  assembly is a template fill; a `## Triage Plan` posted without the section body reads the
  two literals as absent. **PRODUCIBILITY:** the posted comment is the durable record; the
  `.opencode/tmp/3304/triage-plan.md` draft is consumed by the transition and may never be
  used (G-415). **Mutation that must redden it:** drop the `## UI/UX Expert` section from the
  assembly key set → the literals vanish from the comment.
- [ ] F-27 (AC3 — exactly ONE named direction + its derived-from artefact).
  **Legs:** `-Fixture .../ac3-one-direction.md` → **exit 0**, `RESULT: CLEAN`;
  `-Fixture .../ac3-two-directions.md` → **exit 1** and BOTH `Quiet Ledger` and `Amber Frame`
  appear in the output (a defect report printing each conflicting line);
  `-Fixture .../ac3-zero-directions.md` → **exit 1** and the output names
  `A single settings surface with no new widget.` (the section's first non-heading content line,
  per C3 as amended) as the unpinned subject.
  **FAILABILITY:** a check that accepts the first direction reads the two-direction fixture as
  0. **Mutation that must redden the zero leg:** treat a fenced/absent direction as present →
  0. **DIFFERENCE:** zero and two both refuse, but with DIFFERENT literals (unpinned subject
  vs both lines), so the two readings are distinguishable.
- [ ] F-28 (AC4 — the QA row is BOUND to the pin, not a generic expectation).
  **Legs:** `-Fixture .../ac3-one-direction.md` → **exit 0** (the qualifying `[pin]` row
  contains `[pin]`, `Quiet Ledger`, and `fails if:`); `-Fixture .../ac4-generic-row.md` →
  **exit 1**; `-Fixture .../ac4-name-mismatch.md` → **exit 1** naming `Copper Grid` (the row
  carries `[pin]` + `fails if:` but a DIFFERENT direction name).
  **FAILABILITY / DIFFERENCE:** the generic row passes on a Chakra default and the mismatch row
  passes on any `[pin]` row; a check that only looks for `[pin]` reads the mismatch fixture as
  0. **Mutation that must redden the qualifying leg:** remove `fails if:` from
  `ac3-one-direction.md`'s row → red; rename the direction in the UI/UX section only → red
  (the carrier-drift control).
- [ ] F-29 (AC5 — every `N/A` states its reason; a docs slice carries a copy contract).
  **Legs:** `-Fixture .../ac5-no-reason.md` → **exit 1** (no path present, so REQ-6 is the
  only possible cause); `-Fixture .../edge-placeholder-reason.md` → **exit 1** (a `<...>`
  reason is ABSENT); `-Fixture .../ac5-docs-no-contract.md` → **exit 1** naming the missing
  copy-contract half; `-Fixture .../ac5-docs-contract.md` → **exit 0** (`RESULT: CLEAN`).
  **Mutation that must redden the pass leg:** delete the `- false: ... | row: ...` claim line
  from a scratch copy → red; delete the `row: F-24` from the true claim → red (a row-less
  claim is not a contract). **Mutation that must redden the no-contract leg:** treat an empty
  copy contract as complete → 0.
- [ ] F-30 (AC1 observability / REQ-9 — the instrument self-tests, and the count is READ FROM THE RUN, not a literal).
  **Command:** `powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -SelfTest`
  **Expected:** exit **0** (`EXIT: 0`) and the run's OWN `RESULT: CLEAN (N controls)` line; every
  numbered `CONTROL <n>` line printed ends `PASS`. The count N is QUOTED FROM THE OUTPUT, never a
  literal (G-524: a control that stops asserting must move the count or the exit). **At the #3308
  tip ST-4 added controls 12/13**, so the run reads `RESULT: CLEAN (13 controls)` — but the row binds
  the count the run ITSELF prints, not a number. **SUPERSESSION (#3308/ST-4):** the pre-#3308 literal
  "exactly ELEVEN" is superseded — do NOT assert 11 (see F-45). **Edge:** the C6 `(guard)`
  assertion is UNNUMBERED and is asserted INSIDE its numbered control; a control that silently stops
  asserting reddens this row by moving the count or the exit. **Mutation that must redden it:** make
  one control return `$true` unconditionally → its planted bad fixture is no longer refused → its
  line moves to FAIL or the count drops. **Note:** the harness pin's label in
  `.opencode/scripts/test-scripts.ps1` still reads "eleven controls" (ST-4 amended only the check) —
  a cosmetic label, not this row's subject; its correction is ST-4's (outside the suite).
- [ ] F-31 (the INSTRUMENT control, both directions in one session — G-520 non-vacuity).
  **Commands, back to back:** `-Fixture .../ac1-reasoned.md` → **exit 0**, then
  `-Fixture .../ac1-bare-na.md` → **exit 1**, then `-Fixture .../ac1-reasoned.md` → **exit 0**
  again. **Expected:** `0, 1, 0` — a clean fixture stays clean and a planted bad fixture IS
  refused by the same executable. **Mutation that must redden it:** a check that always exits
  0 reads `0, 0, 0`; a check that always exits 1 reads `1, 1, 1`. Neither reading is
  acceptable. This is the leg that makes F-24..F-29 evidence rather than shape.
- [ ] F-32 (non-functional — a record inside a FENCED block does not count).
  **Command:** `-Fixture .../edge-fenced-direction.md` → **exit 1** and the output names the
  section's first non-heading content line (`A single settings surface with no new widget.`) — the
  fenced `**Design direction:** Quiet Ledger` was stripped, so the direction count is ZERO.
  **Mutation that must redden it:** stop stripping fenced blocks → the fixture reads 0 (clean)
  → red. **Second leg:** a record inside an HTML comment (`<!-- ... -->`) is likewise ignored.
- [ ] F-33 (error path — exit 2 is "could not run", never a refusal).
  **Command:** `-Fixture .opencode/tests/pipeline-hygiene/fixtures/absent-fixture.md` (a path
  that does not exist) → **exit 2** (`EXIT: 2`) and the output contains `ERROR:` and does
  **not** contain `RESULT: REFUSED`. **Mutation that must redden it:** conflate "could not
  run" into 1 → red; print `RESULT: REFUSED` on an unreadable input → red (that is the false
  refusal G-524's distinction exists to stop).
- [ ] F-34 (non-functional — `-WarnOnly` reports without failing).
  **Command:** `-Fixture .../ac1-bare-na.md -WarnOnly` → **exit 0** (`EXIT: 0`) AND the output
  still contains a `PROBLEM:` line naming the `apps/ui/...` path. **Mutation that must redden
  it:** make `-WarnOnly` suppress the problems instead of the exit code → no `PROBLEM:` line →
  red; make it exit 1 → red.
- [ ] F-35 (ST-2 — the harness pins the new script; NO literal total is pinned).
  **Command:** `powershell -File .opencode/scripts/test-scripts.ps1` (tester grant).
  **BASELINE:** the pre-change `Total:` quoted in the POSTED `## Developer ST-2 —
  verification` comment (G-405 non-draft). **Expected at the tested tip:** exit **0**;
  `Passed:` equals `Total:`; **no `Failed:` line** (absence, not `Failed: 0`); THREE lines
  ending `PASS`: `  check-ui-surface-declared.ps1 ... PASS` (the syntax entry), a
  `  ui-surface-declared: -SelfTest passes … PASS` pin line (assert the LINE and its `PASS`
  suffix — do NOT literalise the count word; quote the shipped label as it prints, which is
  count-agnostic by this row's design), and
  `  plan-drivability: composes the UI-surface gate as a child (REQ-10) ... PASS` (the wiring
  assertion); and **`Total:` is strictly GREATER than the baseline** (`>`, never a literal
  number). **Why no delta is pinned:** P7 adds THREE `Test-Script`-family calls (the syntax-list
  entry, the `-SelfTest` pin and the REQ-10 wiring assertion), so the shipped delta is +3 — a
  fixed number or a literal total would be stale by construction. **Mutation that must redden
  it:** delete an EXISTING `Test-Script` block → `Total:` no longer exceeds the baseline → red;
  remove any of the three new lines → its name line is absent → red. If the developer comment
  carries no `Total:` baseline, this row is **UNVERIFIED**, never PASS.
  **Note (ST-4 count drift):** ST-4 amended ONLY `check-ui-surface-declared.ps1`, not
  `test-scripts.ps1`, so this pin's label is unchanged; its count word is now STALE (the check
  runs 13 controls, not eleven). This row asserts the pin line EXISTS and ends `PASS` — the
  label's correction is ST-4's (outside the suite).
- [ ] F-36 (REQ-10 — the census COMPOSES the gate as a child; `opencode.json` unchanged).
  **Legs:** (a) with `Read`, `.opencode/scripts/check-plan-drivability.ps1` (i) resolves the
  child — `$uiScript = Join-Path $PSScriptRoot "check-ui-surface-declared.ps1"`; (ii) invokes it
  — `& powershell -NoProfile -File $uiScript @uiArgs`; (iii) STREAMS its lines —
  `foreach ($line in @($uiOut)) { Write-Output ([string]$line) }`; (iv) folds the child's code
  into ONE verdict — `if ($uiCode -ne 0) { $problems += ... }`, with exit 2 propagated on its own
  arm; and the composition sits AFTER the census's own predicate and BEFORE its
  `RESULT: DRIVABLE` branch; (b) in F-35's run the line
  `  plan-drivability: composes the UI-surface gate as a child (REQ-10) ... PASS` is present;
  (c) `git diff --name-only origin/main...HEAD` contains **no** `opencode.json` (the backlog's
  Out-of-scope), and the harness's grant-enumeration pin still reports its population at FOUR
  scripts with the `"4 scripts"` receipt unchanged; (d) the EXECUTED census leg —
  `powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -Census -Fixture .opencode/tests/pipeline-hygiene/fixtures/ac1-bare-na.md`
  → `EXIT: 1`, the output streams
  `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`, and the output contains
  **no** `RESULT: DRIVABLE`; then the same with `ac1-reasoned.md` → `EXIT: 0`.
  **FAILABILITY:** delete the child invocation (or the `$uiCode` merge) → the wiring assertion
  throws → the harness exits 1 → red, AND leg (d) reads `0` / `DRIVABLE` on the bad fixture.
  **DIFFERENCE:** a census with only its own QA predicate is still green on its own rows and
  prints `RESULT: DRIVABLE` for `ac1-bare-na.md`; only the wiring assertion and leg (d) observe
  the missing half. **PRODUCIBILITY:** the tester cannot run the census directly; the runner's
  `-Census` switch drives the SHIPPED entry point. **Mutation that must redden (c):** add a
  permission rule to `opencode.json` → (c) red.
- [ ] F-37 (the prose carriers — the record formats are authored where each role looks).
  Static reads; no execution. Each row names its file and the literal that must be present.

  | Carrier file | Literals that must be present | Mutation that must redden |
  |---|---|---|
  | `docs/agentic-pipeline/templates/triage-plan-template.md` | `**N/A reason:**`, `**Design override:**`, `**Design direction:**`, `**Copy contract:**` (inside `## UI/UX Expert`, led by the FIRST non-heading content line) | delete one marker → red |
  | `docs/agentic-pipeline/playbooks/ui-ux-expert.md` | heading `### The design record (what every plan must carry)`, all four markers, AND the census sentence `check-plan-drivability.ps1`, which now runs `.opencode/scripts/check-ui-surface-declared.ps1` as its child | drop the heading, a marker, or the census sentence → red |
  | `docs/agentic-pipeline/playbooks/qa-expert.md` | `[pin]` AND `fails if:` inside the inserted paragraph | delete the paragraph → red |
  | `docs/agentic-pipeline/playbooks/orchestrator.md` | the AMENDED existing step: `the planning-exit census now covers the UI gate too.` AND `check-plan-drivability.ps1 -Issue <N>` in Workflow step 5 | revert to the pre-#3304 census step → red |

  **Carrier-drift control:** the four markers in the template and the UI/UX playbook must be
  byte-identical to the literals the check's own `-SelfTest` clean fixture carries
  (`ac3-one-direction.md`'s `**Design direction:**` line and `ac1-reasoned.md`'s
  `**N/A reason:**` line). **Mutation that must redden:** change `derived from:` to
  `derived-from:` in the template only → the carrier comparison reddens. `permissions.md` is
  deliberately NOT a carrier: no grant changes, so its four-grant prose stays true.
- [ ] F-38 (non-functional — the instrument is read-only and the slice touches no product code).
  **Legs:** (a) `git status --short .opencode/tests/pipeline-hygiene/fixtures`
  (`git status*` is granted) prints **nothing** after every run above — the runner and the
  check wrote no file; (b) `git diff --name-only origin/main...HEAD` contains no `apps/**`
  path, no `AGENTS.md`, and **no `opencode.json`** (Out-of-scope — no permission change at all);
  (c) the check script's diff adds no `Set-Content`/`Out-File`/
  `Add-Content` write to the repo (static `Read` of the script). **Mutation that must redden
  it:** have the check write a scratch file into the fixtures directory → (a) red; edit a
  product file, or touch `opencode.json` → (b) red. **Note:** the check MAY write only to the OS
  temp path, and the row says so rather than banning temp writes outright.

---

# #3308 rows — deliver the pinned direction + derived choices to the implementer (ADDED by Spec #3308)

Scope: the ST-4 amendment of the #3304 design-record gate
`.opencode/scripts/check-ui-surface-declared.ps1` — ONE new rule: IF the `## UI/UX Expert` section
is PINNED (carries a valid `**Design direction:** <name> | derived from: <artefact>` line), THEN it
MUST also carry ONE valid `**Design choices:**` line with the three exact labels `spacing/radius:`,
`typography:`, `motion-or-state:` (shape:
`**Design choices:** spacing/radius: <v> | typography: <v> | motion-or-state: <v>`). A PINNED plan
WITHOUT that line is REFUSED naming the missing marker; a NON-pinned section (`N/A` / override)
requires NO such line (AC4). **No new script and no new CI job** — `check-plan-drivability.ps1:106`
already invokes the gate; `opencode.json` is untouched.
**Verification policy: `static`** — every reading below is an EXECUTED exit code over a committed
plan fixture, or a source / prose read. There is NO product runtime, no webview, no
`telemetry_spans` span; a `live` leg would be unsatisfiable.

**HOW THE TESTER RUNS THE GATE** — unchanged from the #3304 contract (G-476): the tester holds no
grant for `powershell -File .opencode/scripts/*`, only `.opencode/tests/*` and `.opencode/tmp/*`, so
the committed runner is the ONLY route; it prints the target's own output plus a final `EXIT: <n>`:

```
powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -Fixture .opencode/tests/pipeline-hygiene/fixtures/<fixture>.md
powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -SelfTest
```

Run from the repo root; `-Fixture` and the runner path are ONE command — never piped (the
compound-command deny family refuses `|`, `;`, `&&`).

**New fixtures (COMMITTED, non-draft) under `.opencode/tests/pipeline-hygiene/fixtures/`:**

| Fixture | Shape | Expected reading |
|---|---|---|
| `dc-pinned-with-choices.md` | PINNED + a valid `**Design choices:**` line (3 labels) + a qualifying `[pin]` row | exit 0, `RESULT: CLEAN` |
| `dc-pinned-no-choices.md` | PINNED (valid direction + `[pin]` row), NO `**Design choices:**` line | exit 1, NAMES the missing marker |
| `dc-non-ui-na.md` | `N/A` + reason, NO `apps/ui/` path | exit 0, `RESULT: CLEAN` (no choices required) |
| `dc-pinned-choices-missing-label.md` | PINNED + `**Design choices:**` MISSING the `motion-or-state:` label | exit 1 |
| `dc-pinned-choices-placeholder.md` | PINNED + `**Design choices:**` with `<value>` placeholders | exit 1 (needs ST-4 value validity) |

**UPDATED fixtures (ST-4 rule).** The #3304 fixtures that carry a `**Design direction:**` line
become PINNED, so each gains a valid `**Design choices:**` line and its documented verdict holds:
`ac3-one-direction.md` (CLEAN — would otherwise FLIP to exit 1, falsifying F-27/F-28),
`ac3-two-directions.md`, `ac4-generic-row.md`, `ac4-name-mismatch.md`, `edge-contradiction.md`
(all NEGATIVE: the line is added so the new rule does not add a SECOND refusal and blur each
fixture's single-cause reading). `edge-fenced-direction.md` is NOT pinned (its direction is fenced)
and is NOT touched.

**Mutation recipe (SCRATCH, gitignored):** copy a COMMITTED fixture to
`.opencode/tmp/3308/mut/<name>.md`, apply the one stated edit, run the runner with
`-Fixture .opencode/tmp/3308/mut/<name>.md`. The committed fixture stays pristine.

- [ ] F-39 (AC1 — the ST-4 discriminating pair: the direction AND its derived choices reach the dispatch artefact).
  **Legs, one session, from the repo root:**
  (a) `... -Fixture .../dc-pinned-with-choices.md` → **exit 0**, output contains `RESULT: CLEAN`
  and `EXIT: 0`;
  (b) `... -Fixture .../dc-pinned-no-choices.md` → **exit 1**, output contains a `PROBLEM:` line
  NAMING the missing `**Design choices:**` marker, and `EXIT: 1`.
  **FAILABILITY:** the two fixtures' `## UI/UX Expert` sections differ by EXACTLY the one
  `**Design choices:**` line, so
  (a)→0 / (b)→1 is the whole AC.
  **DIFFERENCE (G-520):** a check that ignores the new rule reads (b) as `RESULT: CLEAN` /
  `EXIT: 0` — identical to (a) — so the pair is what makes the reading evidence; (a) alone also
  passes on the PRE-change check. **Mutation that must redden (a):** delete the `**Design choices:**`
  line from a scratch copy of (a) → red. **Mutation that must redden (b):** make an absent line
  clean → 0. **Population (G-524):** the PINNED fixtures under
  `.opencode/tests/pipeline-hygiene/fixtures/` (the set carrying a `**Design direction:**` line).
  **Independent-reader leg:** `Read` the POSTED `## Triage Plan` for a UI spec and its
  `**Design choices:**` line — the reader states the direction + the three labelled choices
  without the UI/UX Expert's context.
- [ ] F-40 (AC1 — the rule counts the three LABELS, not merely the marker token).
  **Legs:** `-Fixture .../dc-pinned-choices-missing-label.md` → **exit 1** (the line omits
  `motion-or-state:`, so it is a partial record — DEFINITE against ST-4's stated three-label rule);
  `-Fixture .../dc-pinned-with-choices.md` → **exit 0** (all three labels, real values);
  `-Fixture .../dc-pinned-choices-placeholder.md` → **PROBE** (all three labels, but `<value>`
  values — its refusal depends on ST-4 validating the VALUES; quote whichever reading the run gives
  and treat a `CLEAN`/exit-0 here as the FINDING, never a silent pass — see REQUIRES EXECUTION below).
  **FAILABILITY / DIFFERENCE:** a check satisfied by the marker token alone reads the missing-label
  fixture as 0; a check that does not validate values reads the placeholder fixture as 0.
  **Mutation that must redden the missing-label leg:** count the marker only → 0. **Mutation that
  must redden the placeholder leg:** drop the value-validity rule → 0.
  **REQUIRES EXECUTION (G-538):** whether the SHIPPED `Test-Choices` (ST-4, landed at the #3308 tip)
  validates each label's SEMANTIC value — reusing the `Test-Value` placeholder rule — is
  UNCONFIRMED: the ST-1..ST-4 verification receipt exercised only the with/without-choices pair
  (`dc-pinned-with-choices.md` → 0, `dc-pinned-no-choices.md` → 1), not the missing-label or
  placeholder fixtures. If the shipped rule counts labels alone, the placeholder fixture reads
  `CLEAN` — that reading IS the finding; the catching step is reading the shipped check's own
  `-SelfTest` output against this predicate.
- [ ] F-41 (AC2 — ONE mechanism + its per-task cost, in the POSTED plan).
  **Command / read:** `gh issue view 3308 --json comments --jq ".comments[].body"` (the tester holds
  `gh issue view*`) — find the posted `## Triage Plan`; read its `## Software Architect` → Mechanism
  Recommendation and its `## Summary`.
  **Expected:** exactly ONE mechanism is named (mechanism 1: the direction + its derived choices
  carried VERBATIM into the posted plan) AND a sentence states the cost (≤ ~80 added tokens per UI
  task; 0 non-UI; mechanism 2 rejected as strictly more expensive).
  **FAILABILITY:** a plan naming zero or two mechanisms, or omitting the cost sentence, is the
  defect. **PRODUCIBILITY:** the posted comment is the durable record;
  `.opencode/tmp/3308/triage-plan.md` is consumed by the transition (G-415). **Mutation that must
  redden it:** drop the cost sentence from the plan → no cost statement remains to read.
- [ ] F-42 (AC3 — the retired sentence is gone from the CARRIERS; the contradiction is resolved).
  **Legs, one session, from the repo root:**
  (a) `rg -n "no skill loading needed" .opencode/skills docs/agentic-pipeline` → **ZERO hits** — the
  two CARRIER roots (the `frontend-design` skill and the pipeline playbooks/templates). The retired
  clause is absent from every carrier after ST-2's in-place re-cut of `SKILL.md:277`.
  (b) `rg -n "skill loading needed" .opencode/skills/frontend-design/SKILL.md` → **ZERO hits** — the
  PARTIAL form catches a survivor split across a line break inside the re-cut file (the phrase is
  wrapped in the research record, so an exact-phrase search alone is not a whole-file proof).
  (c) `Read` `.opencode/skills/frontend-design/SKILL.md` § Capsule Integration: the sentence at
  `:277` now states the CARRY obligation (the direction + its derived choices live in the dispatch
  artefact) and the "Orchestrator checks the PR" clause survives; the retired
  "no skill loading needed at Developer level" clause is GONE.
  **FAILABILITY:** the pre-change tree hits `SKILL.md:277`; post-fix ANY hit under either carrier
  root IS the defect. **Mutation that must redden it:** restore the clause at `SKILL.md:277` → (a)
  and (b) return it and (c) re-reads the retired wording.
  **ALLOWLIST (G-430/G-431):** a spanning repo-wide search legitimately returns residuals that are
  NOT carriers and NOT failures — the dated research RECORD `research/49-pipeline-ui-ux-changes.md`
  (the phrase is wrapped across `:64-65`, so a line-based exact-phrase search does not even return
  it; it documents the pre-#3308 state and is an evidence RECORD, not a doc asserting the mechanism)
  and THIS suite's own row text. Neither asserts the weaker mechanism, so the repo-wide count is NOT
  required to be zero — the CARRIER-scoped zero in (a) is the predicate. **Do NOT emit a repo-wide
  search command string for the retired phrase in this suite** (that command re-creates the G-430
  self-hit); keep every such command scoped to the carrier roots. (a)/(b) may equally be driven with
  the committed `Grep` tool scoped to the same paths.
- [ ] F-43 (AC4 — a NON-UI capsule pays nothing; the requirement is GATED, not unconditional).
  **Legs:** `-Fixture .../dc-non-ui-na.md` → **exit 0**, `RESULT: CLEAN`, `EXIT: 0` (no
  `**Design choices:**` line present or required); `-Fixture .../dc-pinned-no-choices.md` →
  **exit 1**.
  **FAILABILITY:** the SAME gate reads 0 on the non-UI fixture and 1 on the UI fixture, so the
  requirement is provably gated on the UI declaration. **Mutation that must redden it:** mandate the
  `**Design choices:**` line unconditionally → the non-UI fixture reads 1.
- [ ] F-44 (AC5 — pin AND judgement are durable timeline records).
  **Read / command:** `Read` `docs/agentic-pipeline/playbooks/developer.md` (the read obligation
  ST-2 adds) AND the posted `## Triage Plan`'s `**Design direction:**` + `**Design choices:**`.
  **Expected:** the pin is carried on the POSTED plan (the capsule is discarded at close —
  research/49 Gap B) AND the Developer's `## Developer <ST-id> — verification` comment is bound to
  NAME the pinned direction + its derived choices, so "never specified" and "not followed" are
  distinguishable.
  **FAILABILITY:** a verification comment that omits the direction makes the judgement unreadable.
  **Mutation that must redden it:** remove the direction-naming obligation from `developer.md` → a
  reviewer can no longer tell the two failure modes apart.
- [ ] F-45 (ST-4 — the amended gate's OWN self-test is green, and its control count is read from the RUN OUTPUT, not a literal).
  **Command:** `... -SelfTest` → **exit 0** (`EXIT: 0`); count the `CONTROL <n>` lines ending
  `PASS` in the pasted output.
  **Expected:** exit 0 AND the run's own `RESULT: CLEAN (13 controls)` line at the #3308 tip; the
  count is quoted from the run, never asserted as a literal. **SUPERSESSION (RESOLVED):** F-30's
  literal "exactly ELEVEN" was superseded by ST-4's added controls 12/13, and **F-30 has been
  RE-CUT** to read the count from the run output — F-45 and F-30 now agree. **Mutation that must redden it:** make one control return clean unconditionally →
  its planted bad fixture is no longer refused → the control's line moves to FAIL or the count
  drops.
  **REQUIRES EXECUTION (G-538):** the count is only knowable from the amended script's output; the
  plan cannot carry the post-ST-4 literal.
- [ ] F-46 (non-functional — no new script / no new CI job; the instrument is read-only; the fixture inventory is honest).
  **Legs:** (a) `git diff --name-only origin/main...HEAD` names NO new `.opencode/scripts/*.ps1`, no
  `opencode.json`, no `AGENTS.md`, no `apps/**` (the only committed script change is the ST-4
  amendment of `check-ui-surface-declared.ps1`); (b)
  `git status --short .opencode/tests/pipeline-hygiene/fixtures` (`git status*` is granted) prints
  **nothing** after every run above — the runner and the check wrote no file; (c) the new fixtures
  are present and COMMITTED (the inventory table above matches the directory).
  **Mutation that must redden it:** add a new `.opencode/scripts/*.ps1` → (a) red; have the check
  write into the fixtures dir → (b) red. **Note:** the check MAY write only to the OS temp path.

---

# #3355 rows — `edit-issue` gains a `--title` channel (ADDED by Spec #3355)

Scope: `.opencode/scripts/pipeline/src/app/issues.rs` (the dual-channel flow, ST-1),
`.opencode/scripts/pipeline/src/adapters/mock/github.rs` (the mock `edit` arm's `--title` arm, the
per-issue invocation journal, and the TIGHTENED unmodelled-flag fallback, ST-2), and
`.opencode/scripts/test-scripts.ps1` (the accessors and pins, ST-3).
**Verification policy: `static`** — every reading is an executed harness pin or a source read. There
is no app, no webview, no render and **no emission surface: no `telemetry_spans` leg applies**.
Ids continue from F-46.

**HOW THE TESTER RUNS THESE — the executability contract (G-476).** The tester holds
`powershell -File .opencode/scripts/test-scripts.ps1*` (`opencode.json:388`) and
`rust-script .opencode/scripts/pipeline-state.rs*` (`:374`), so every leg below is reachable with no
extra grant. The harness takes no per-pin filter: run it ONCE and quote the named pin lines from
that run's output. **`--jq`-free, pipe-free, single commands only** (the compound-command deny
family refuses `|`, `;`, `&&`).

**THE INSTRUMENT CONTAINS THE ROUND'S OWN DEFECT — read before the rows (three rules).**

1. **Never assert "the command returned success".** The mock `edit` arm's `_ => { i += 1; }` fallback
   (`github.rs:507`) silently skips an unhandled flag and returns `Ok("")`, so `edit-issue --title X`
   exits 0 **today, with the feature absent**. Every title row reads the title BACK from the store
   via `Mock-IssueTitle` and asserts it **two-sided** (equal to the supplied title AND different from
   the seeded one).
2. **No title row may be satisfied by the `create` arm.** `mock_gh_issue`'s `create` arm already
   handles `--title` (`github.rs:389`). Every title row seeds a **PRE-EXISTING** issue with a
   different title via `Mock-IssueCreate` and drives `--action edit-issue` against it.
3. **The fallback is TIGHTENED (ST-2), and the tighten is PINNED.** The complete caller set is
   closed — `--add-label` (`app/verb_flows.rs:107`, `app/transitions.rs:13`), `--remove-label`
   (`verb_flows.rs:126`, `transitions.rs:15`), `--body-file` (`app/issues.rs:374`, `:453`) and the
   new `--title`. `:507` becomes `anyhow::bail!("mock gh issue edit: unsupported flag ...")`, and
   F-53 leg (b) proves an unmodelled flag FAILS. The two controls catch different faults: the
   tighten makes a MISSING arm loud, the read-back makes a WRONG write visible.

- [ ] F-47 (AC1 — title-only correction is a real title write, on a body the template gate would refuse).
  **Legs:** `Mock-IssueCreate "temp: stale clause title" "old body" ""`; record
  `$before = Mock-IssueTitle $N`; run
  `rust-script .opencode/scripts/pipeline-state.rs --issue $N --agent product-owner --action edit-issue --title "temp: corrected title"`
  with **no** `--body-file`.
  **Expected:** exit 0; stdout carries `EDITED: #$N title replaced`; `Mock-IssueTitle $N` **equals**
  `temp: corrected title` **and differs from `$before`**; `Mock-IssueBody $N` is `-ceq` to the seeded
  `old body`; the per-issue log has exactly ONE `"event_name":"issue.edited"` carrying
  `"fields":"title"` and `"title":"temp: corrected title"` and **no** `"body_hash"` key;
  `Mock-IssueEditCalls $N` is exactly ONE line with `title=true, body=false`; no `INTAKE INVALID`
  anywhere in the `2>&1` join.
  **FAILABILITY / DIFFERENCE (G-520):** (a) title channel absent → today's `--body-file`-required
  `bail!` (`issues.rs:404-406`), exit 1, red; (b) gate run on the title path → `INTAKE INVALID`, red;
  (c) mock `--title` arm dropped → the title never changes **while the exit code stays 0**, red —
  this is the exact defect the read-back exists for; (d) body re-sent → `body_hash` appears, red.
  **Edge:** a title with spaces/punctuation (argv is passed directly, `adapters/mod.rs:29-31`); an
  empty body (read-back is `-ceq` to `""`); `--title` placed after `--issue`.
- [ ] F-48 (AC2 — ONE invocation and ONE event, carrying only the channels that changed; four legs).
  **(a)** changed title + changed VALID body (`New-EditDraft`, `test-scripts.ps1:3885-3905`) → ONE
  journal line `title=true, body=true`; ONE `issue.edited` with `"fields":"title,body"`, a `"title"`
  attribute, and `"body_hash"` matching `[0-9a-f]{16}`; `Mock-IssueBody $N` `-ceq` to
  `Get-Content $draft -Raw`. **(b)** changed title + a `--body-file` byte-identical to the current
  body → ONE line `title=true, body=false`; ONE event `"fields":"title"`, **no** `body_hash`; body
  unchanged. **(c)** both unchanged → `NO-OP`, `Mock-IssueEditCalls` **0** lines, `issue.edited`
  count unchanged. **(d)** unchanged title + changed body → ONE line `body=true, title=false`; ONE
  event `"fields":"body"` with `body_hash` and **no** `"title"` attribute.
  **FAILABILITY:** a two-invocation implementation → 2 journal lines, red; a re-send → leg (b) reads
  `body=true`, red; an event-per-write → 2 `issue.edited`, red. **DIFFERENCE:** legs (b) and (c) must
  read DIFFERENT journal counts, so a comparator that answers "equal" unconditionally cannot pass
  both. **Edge:** `--body-file` before `--title` must still yield the literal `"fields":"title,body"`
  (field order is fixed by the event, not argv); `"body,title"` and `"title, body"` are both red.
  Byte-identical is the AC's strict case — the shipped comparison is `normalize_body` equality
  (`issues.rs:448`), so an EOL-only difference also reads unchanged; record that as the documented
  consequence, not a defect.
- [ ] F-49 (AC3 — in a live round the title is editable, the body is not; three phases).
  For EACH of `ready-for-dev` (implementation), `testing`, `audit` (`.opencode/pipeline.json:71-79`):
  **(i)** `--agent orchestrator --title "temp: live corrected"` → exit 0, `EDITED:`, title read back
  CHANGED, ONE `issue.edited` with `"fields":"title"`; **(ii)** `--agent orchestrator --body-file`
  (valid draft) → `BLOCKED:` containing `only product-owner`, exit **0**, body unchanged, journal 0,
  no new `issue.edited`; **(iii)** `--agent product-owner --title "temp: po corrected"` → exit 0,
  title read back changed (**the ALLOWED-path control**); **(iv)** `--agent developer --title
  "temp: dev corrected"` → `BLOCKED: actor developer not allowed to edit-issue`, exit 0, title read
  back **unchanged**, journal 0, no `issue.edited`.
  **FAILABILITY:** title path running the live-round lock → (i) title unchanged, red; body path
  losing the lock → (ii) body changed, red; a command that always refuses → (iii) red; a widened
  gate → (iv) title changed, red. **Edge:** (iv) is the NO-WIDENING control, not the AC-3 success
  leg — `ACTION_SPECS` (`commands/help.rs:45`) admits only `product-owner` and `orchestrator`, so the
  non-PO title edit is an orchestrator leg. `post-audit`/`cleanup` are outside the lock
  (`issues.rs:430`) and are deliberately NOT asserted: the AC names three phases.
- [ ] F-50 (AC4 — a repeated title is a NO-OP that records nothing, and says so).
  Run `--title "temp: same title"` once; capture `$events1` = `issue.edited` occurrences in the WHOLE
  per-issue log and `$calls1` = `Mock-IssueEditCalls $N` line count. Run the identical call again.
  **Expected:** exit 0; stdout carries `NO-OP` naming the unchanged title; `Mock-IssueTitle $N`
  still `temp: same title`; `$events2` equals `$events1`; journal count equals `$calls1`.
  **Honest limit:** the harness has no event stream, so idempotence is proven **by outcome** (event
  count + invocation count + read-back title). Say so; do not claim a stronger instrument.
  **FAILABILITY:** an unconditional write → a count increments, red; a silent no-op that prints
  nothing → the `NO-OP` assertion reddens (a suppressing guard must be observable); a `NO-OP` that
  still writes → read-back and both counts red. **Edge (exact equality, no normalization):**
  `--title "temp: same title "` (one trailing space) is NOT equal and must EDIT — a normalizing
  implementation reddens here while passing the plain repeat.
- [ ] F-51 (AC5 — both typed refusals are NAMED, non-zero, and write nothing).
  On a pre-existing issue with a recorded title: **(a)** no channel →
  `--issue $N --agent product-owner --action edit-issue` → exit **1** (`-ExpectedExitCode 1`), the
  `2>&1` join carries an `ERROR:` line naming BOTH `--title` and `--body-file`; **(b)** `--title ""`
  → exit **1**, message names the blank title / `--title`; **(c)** `--title "   "` → exit **1**,
  same shape. In all three: `Mock-IssueEditCalls $N` is **0** lines, no `issue.edited` is recorded,
  and `Mock-IssueTitle $N` still equals the seeded title (a blank title is never "clear the title").
  **(d) allowed-path control:** `--title "temp: nonblank"` on the same issue → exit 0 and the title
  read back changed, so "always refuses" is distinguishable from "correctly refuses".
  **FAILABILITY:** an implicit default body would write → journal 1, red; a silent no-op exits 0 →
  `-ExpectedExitCode 1` red; a message naming one channel → (a) red. **Edge:** `val("--title")` is
  `args.windows(2).find_map(...)` (`main.rs:224-226`), so `--title ""` is `Some("")` and the blank arm
  is reachable and distinct from the absent arm. The refusal records `state_machine.failure`
  (`main.rs:369-380`) — assert the absence of `issue.edited` specifically, never of every event.
- [ ] F-52 (AC6 — a closed issue's TITLE is correctable; anything carrying a body is refused whole).
  Seeds: `Mock-IssueCreate "temp: done wrong title" "old body" "done"` (done = label on an OPEN
  issue) and a second issue closed with `Mock-IssueClose` (canceled = CLOSED). Legs: **(i)** PO
  `--title "temp: done corrected"` on the done issue → exit 0, title read back changed, ONE
  `issue.edited` `"fields":"title"`; **(ii)** same on the canceled issue → title changed, ONE
  `issue.edited` `"fields":"title"`; **(iii)** PO `--body-file` (valid draft) on the done issue →
  `BLOCKED:` naming `--revises`, exit 0, body AND title unchanged, no new `issue.edited`, journal 0;
  **(iv)** PO `--title "temp: both corrected" --body-file` (valid draft) on the canceled issue →
  `BLOCKED:` naming `--revises`, exit 0, **NEITHER field written**, journal **0**, no `issue.edited`.
  **FAILABILITY:** remove the title exemption → (i)/(ii) hit today's `BLOCKED` and the read-back is
  unchanged, red; lose the body rule → (iii)/(iv) write, red; apply-then-refuse → (iv) title
  changed, red (this is the discriminating leg for "the stricter rule governs the whole call").
  **Edge:** both closed shapes are exercised because they are DIFFERENT states (`issues.rs:417-426`).
  The live instance #3293 is the Orchestrator's post-land proof, never a substitute for this pin.
- [ ] F-53 (R-7 — two controls on the mock `edit` arm, catching two different faults).
  **(a) read-back guard (a WRONG write):** `Mock-IssueCreate "temp: arm guard old" "body" ""`, then
  `edit-issue --title "temp: arm guard new"`; title read back `temp: arm guard new`, differing from
  `temp: arm guard old`; the journal line parses and carries `title -eq $true` and `body -eq $false`.
  **(b) tighten control (a MISSING arm):** drive the mock arm directly with an UNMODELLED flag —
  `rust-script .opencode/scripts/pipeline-state.rs --action mock-gh --ghargs "issue edit $N --milestone 3"`
  — and assert the call **FAILS** (`-ExpectedExitCode 1`) with an `ERROR:` line naming `--milestone`.
  **(c) modelled-flag regression control:** `--add-label`/`--remove-label` stay green through the
  transition pins (`test-scripts.ps1:2470` and siblings) and `--body-file` through the four
  `edit-issue` pins (`:3907`, `:3943`, `:3972`, `:4008`).
  **FAILABILITY:** delete the `--title` arm → (a) reads an unchanged title while the call exits 0,
  red; revert `:507` to the lax fallback → (b) reads exit 0 for `--milestone`, red; over-refuse a
  flag the arm DOES model → (c) red — which is why (c) is part of the row. **DIFFERENCE:** (a) and
  (b) cannot substitute — one is a wrong write with a clean exit, the other a silent skip with a
  clean exit. **Edge:** the harness's `gh issue edit 5 --add-label blocked` string at `:4320` is a
  permission-table assertion (`Get-ShellEffect` over `opencode.json`) and never reaches the mock;
  `:4344` is the compound-smuggling denial test. Neither exercises this arm.
- [ ] F-54 (R-9 — the documented surface agrees with the enforced one, and the controls did not move).
  Read `docs/agentic-pipeline/state-machine.md:101`, `.opencode/skills/pipeline-state/SKILL.md:31`,
  `docs/agentic-pipeline/playbooks/product-owner.md:35` and `docs/agentic-pipeline/permissions.md:136`;
  each must carry both channels, the at-least-one rule, the three title-only exemptions (template
  gate, live-round lock, done/canceled), the combined-call stricter rule, per-field idempotency, and
  the event record (`issue` + `fields` + `title` + conditional `body_hash`). Controls untouched:
  `references.md` (append-only history) and `orchestrator.md:51,461` byte-identical; the `--action
  help` output still matches `.opencode/tests/pipeline/3202-action-help-baseline.txt:5`.
  **FAILABILITY:** a `Select-String -Pattern 'title'` receipt is GREEN on the pre-change tree (the
  `create-issue` row and the `issue.edited` note already say `title`) — so the row must assert the
  RETIRED sentences are gone (`edit-issue requires --body-file`, `The same check applies to every
  edit-issue`) AND the dual-channel sentence is present. A file keeping both sentences asserts two
  contracts at once and is red (a re-cut is a rewrite, never an annotation).
  **Edge:** re-cut only one carrier → the other three redden; widen `ACTION_SPECS` → the help
  baseline reddens.

---

# #3590 rows — recorded-phase state machine, 1:1 Project Status map, auto-close at done (ADDED by Spec #3590)

Scope: `.opencode/pipeline.json` + the state-machine crate `.opencode/scripts/pipeline/src/**`
(ST-1), the mock GitHub adapter `adapters/mock/github.rs` (ST-2), the offline harness
`.opencode/scripts/test-scripts.ps1` (ST-3), and the pipeline docs/skill (ST-4).
**Verification policy: `static`** — every reading is an executed harness pin, a read-only
state-machine CLI invocation, or a committed source/config/doc read. There is NO product runtime,
no webview, no render and no `telemetry_spans` producer; a `live` leg would be unsatisfiable. No
row asserts a live GitHub write, and H-1..H-7 are human-applied (never an automated pass).
**How the harness is read:** `test-scripts.ps1` takes no per-pin filter — run it ONCE and quote
the named pin lines plus the `=== Results ===` block (`Failed:`/`Skipped:` print only when
non-zero, so their ABSENCE is the reading). The new AC1..AC5 pin labels are authored by ST-3 (its
Work bullet 5 names each assertion); the Tester reads the new pin block in the committed
`test-scripts.ps1` at the tested tip to match the exact label. A pin that cannot be located is
UNVERIFIED, never PASS. Ids continue from F-54.

- [ ] F-55 (R-1.1 — the phase comes from the record, never a label) Harness run: quote the AC1
  phase-source pin ST-3 adds — a mock issue transitioned to `planning`, then EVERY label removed,
  then `--action context` read for its `Phase:` line. Structural companion: `read`
  `.opencode/scripts/pipeline/src/app/transitions.rs` and `domain/phase.rs`. **Expected:** the pin
  prints `PASS`; `current_phase(issue)` is `recorded_phase(issue).unwrap_or(Phase::Backlog)` with
  its signature unchanged and no `get_issue`/label read on the phase path; `recorded_phase` returns
  the `phase` field of the LAST `phase.started` event in `.opencode/state/issues/<N>.jsonl` that
  `Phase::from_str` accepts. **Mutation that must redden it:** the pre-change label resolver (no
  label after removal → `Phase::Backlog` → prints `Phase: backlog`); a resolver that reads the
  FIRST `phase.started` instead of the last (a re-transitioned issue reads its old phase).
  **Edge:** a `transition` event is not an anchor; a `close-issue` canceled event records the FROM
  phase (it is not an anchor).
- [ ] F-56 (R-1.2 — labels removed, phase identical to the labelled case) The same pin's two
  reads, in order: the mock issue's label set (empty) and then `--action context` `Phase:`; the
  re-cut pins cover `planning`, `implementation`, `testing`, `done`. **Expected:** the label set is
  EMPTY before the Phase read and the resolved phase is unchanged. **Mutation:** a label-removal
  drive that removed nothing reads the labelled world and passes vacuously (the pin must show the
  empty set FIRST); removing the recorded-phase resolver reddens.
- [ ] F-57 (R-1.3 — no log / no `phase.started` resolves `backlog`) Harness run: the AC1 no-log
  pin leg. **Expected:** `Phase: backlog`, exit 0. **Mutation:** a resolver that falls back to a
  label on the log miss returns the fixture's label phase (`planning`/`done`) instead of `backlog`;
  a resolver that errors on a missing log reddens on exit code.
- [ ] F-58 (R-1.4 — every open issue's phase unchanged) `gh issue list --state open --limit 300
  --json number,labels`, then for EACH open issue `rust-script .opencode/scripts/pipeline-state.rs
  --issue <N> --agent qa-expert` and its `Phase:` line, paired with the last `phase.started` in
  `.opencode/state/issues/<N>.jsonl`. **Expected:** mismatch count 0 (population quoted, 38 at the
  2026-12-22 planning tip: 31 backlog / 6 done / 1 planning); the ST-1 preflight (posted
  `## Developer ST-1 — verification`) carries the same counts; `--action health` cross-reads the
  in-flight members. **Mutation:** the label-derived resolver answers from remaining labels, so an
  issue whose labels were stripped reads `backlog` — the equality list is non-empty. **Edge:** one
  invocation per issue (no loops/pipes); the counts are re-derived at the tested tip, never the
  literal 38.
- [ ] F-59 (R-2.1 — the 1:1 nine-name map) `read` `.opencode/pipeline.json`
  `project.status_by_phase`; quote the AC2 set-equality pin (ST-3 Work bullet 4(a)). **Expected:**
  the nine keys `backlog, planning, implementation, testing, audit, post-audit, cleanup, done,
  canceled` map to exactly `Backlog, Planning, Implementation, Testing, Audit, Post-audit,
  Cleanup, Done, Canceled`, one distinct NAME per key; `label_to_phase` and `project.phases` are
  absent; the pin prints PASS. **Mutation:** the pre-change `project.phases` (`implementation`→
  `Coding`, `testing`→`E2E`, four phases sharing `Reviewing`) reddens the pin and the read.
- [ ] F-60 (R-2.2 — the option id is resolved by NAME, and a missing NAME is provisioned) Harness
  run: the per-phase end-to-end pins reading `Mock-ProjectStatusJournal <N>` (`implementation`→
  `Implementation`, `testing`→`Testing`, `audit`→`Audit`, `post-audit`→`Post-audit`,
  `cleanup`→`Cleanup`, `done`→`Done`); the `project-status-options.json` seeds (a DIFFERENT
  fieldId; a field missing the mapped option NAME). **Expected:** each journal `update` carries the
  binding Status NAME and the `optionId` that options file gives for that NAME; a seeded field-id
  mismatch still fails the sync loudly, while a field missing the mapped NAME is self-healed — the
  sync provisions the exact pipeline NAMEs through ONE `updateProjectV2Field` append (every
  existing option and its `id` preserved) and then sets the mapped NAME; it never substitutes a
  legacy or neighbouring name. **Mutation:** a hard-coded option id from `project.phases` never
  tracks a re-seeded id; `done` journaling the shared `Reviewing` id reddens; an implementation
  that picks a legacy/neighbouring option instead of provisioning the exact pipeline NAME reddens.
  **Edge:** `canceled` resolves `Canceled`; names match case-sensitively.
- [ ] F-61 (R-2.3 — the docs state the 1:1 map and the name resolution) `read`
  `.opencode/pipeline.json`, `docs/agentic-pipeline/state-machine.md`,
  `docs/agentic-pipeline/github.md`, `.opencode/skills/pipeline-state/SKILL.md`: quote the
  sentence that states the map and the option-name resolution. **Expected:** all four state the
  9-name map + name-based resolution (asserting `status_field_id`) and none presents
  `Coding`/`Reviewing`/`E2E` as a current Status. **Mutation:** pre-change `state-machine.md:234`
  and `SKILL.md:38` list the collapsed names and no resolution rule. **Edge:** `references.md` is
  the Curator's ledger — not this row's subject; a clearly historical sentence is not a defect.
- [ ] F-62 (R-3.1 — the item is resolved by node id, never a first-100 scan) Harness run:
  `Set-MockProjectItem -Issue <N> -ItemId PVTI_seed` seeds `project-items.json` for `NODE_<n>`,
  one transition runs, then `Mock-ProjectStatusJournal <N>` is read; the ST-2 mock change removes
  the `items(first:100)` branch. **Expected:** an `update` line with `itemId` `PVTI_seed` and NO
  `add` line for that issue; journal `op` values lie in `{project-items, status-field, add,
  update}`. **Mutation:** the pre-change project-wide scan misses an item outside the first 100,
  so it adds a duplicate (`add` line) or skips — neither is `update` on `PVTI_seed`.
- [ ] F-63 (R-3.2 — a sync failure is recorded AND surfaced) Harness run: the forced-failure pin
  with `FREDO_MOCK_GRAPHQL_FAIL=1`; the re-cut sync-failure pin (ST-3 Work bullet 6 — the old
  `skipping` assertion is replaced by the NEW literal); the `project-status-options.json` seed
  missing `Done`. **Expected:** stdout carries `PROJECT STATUS SYNC FAILED: #<N> <phase> ->
  <Status>: <reason>`, a `state_machine.failure` event carries `site=sync-project-status`,
  `phase`, `reason` and `status`, the exit code stays 0, and the old skipping text is absent from
  the failure path. The missing-`Done` world is no longer a failure: the sync PROVISIONS `Done`
  (PS-6) and sets Status `Done` (stdout `PROJECT STATUS PROVISIONED:`, one non-failure
  `project.status_provisioned` event, no `PROJECT STATUS SYNC FAILED:`); the fail-loud arm lives
  only in the provisioning-failure reason (`Status option provisioning failed`, PS-2) and the
  re-read-still-missing reason (`option '<name>' not found in the Status field options after
  provisioning`, PS-3). **Mutation:** the pre-change sync records the failure and returns `Ok(())`
  while printing the skipping line (`app/transitions.rs:114-124`) — the literal assertion reddens;
  a sync that still fails loud on a missing `Done` instead of provisioning it reddens PS-6.
- [ ] F-64 (R-3.3 — a sync failure cannot change the phase) After the forced
  `FREDO_MOCK_GRAPHQL_FAIL=1` transition, read `--action context` `Phase:` and the record's last
  `phase.started`. **Expected:** the resolved phase equals the persisted new phase; the action
  exits 0; `phase.started` is present and last; `--action verify` stays `INTEGRITY: OK`. **Mutation:**
  a failure that aborts before `phase.started` appends leaves the PREVIOUS phase; a resolver that
  reads the Project Status field reads a stale value after the failed sync.
- [ ] F-65 (R-3.4 — every phase-change path syncs) `Mock-ProjectStatusJournal <N>` after
  `create-issue` (start phase), `transition`, `audit-record` (audit→post-audit), both
  `close-issue --to-phase done` legs, `close-issue --to-phase canceled`. **Expected:** every path
  leaves an `update` line with its Status NAME — `audit-record` included (the pre-change flow at
  `app/audit.rs:371-374` swaps a label and calls no sync). **Mutation:** an `audit-record` with no
  journal op reddens. **Edge:** both done legs journal `Done`; canceled journals `Canceled`; a
  create of EACH native type (`Feature` / `Bug` / `Task`) starts at `backlog` — its journal
  `update` reads `Backlog`, never the retired `impl-plan` start phase `Planning` — AND records its
  native name (`issueType=` on the `create-issue` event, read back from the store as
  `Mock-IssueType <N>`), never the raw slug (`feature`), an empty value (a dropped `--type`), or
  the retired `backlog`.
- [ ] F-66 (R-4.1 — done posts Final Status, syncs `Done`, closes the issue) The done/close pins on
  BOTH legs: `Mock-IssueState <N>`, the `## Final Status` comment, the journal's `Done` update,
  the printed line, the `close-issue` event count. **Expected:** state `CLOSED`; `## Final Status`
  present on BOTH legs; journal `Done`; exactly ONE `close-issue` event; the printed lines
  `CLEANUP -> DONE: #<N> closed (Status 'Done', Final Status posted)` and
  `MACHINE CLOSE -> DONE: #<N> closed on landed commit <sha> (Status 'Done')`; order = Final
  Status, Status `Done`, `gh issue close --reason completed`, event. **Mutation:** the pre-change
  legs leave the issue OPEN (labels swapped, `(issue left OPEN for human close)`) and the machine
  leg posts no `## Final Status`.
- [ ] F-67 (R-4.2 — no archive path in the machine) The AC4 pin reads the journal after a done
  close; `read` the done-leg tail of `close_issue_flow` in
  `.opencode/scripts/pipeline/src/app/comments.rs`. **Expected:** no journal archive op (ops stay
  within `{project-items, status-field, add, update}`); the item's last journal `status` stays
  `Done`; the flow tail calls no archive verb and no `gh project`. **Mutation:** an archive op
  line or an archive mutation in the flow reddens. **Edge:** H-4/H-5 are human-applied and never
  an automated pass here.
- [ ] F-68 (R-4.3 — `done` stays terminal, canceled is `not planned`) Quote the existing pin
  `Reopen removed: done -> planning is refused (terminal)` and the canceled close pin; `read`
  `.opencode/pipeline.json` `transitions`. **Expected:** the reopen pin prints PASS; no leg out of
  `done` in `transitions`; an already-done `close-issue --to-phase done` is refused; canceled
  closes with `--reason "not planned"` and journals `Canceled`. **Mutation:** a `done: planning`
  edge, or a canceled leg reusing `completed`, reddens. **Edge:** `implementation -> planning`
  stays legal (rescope, not a reopen).
- [ ] F-69 (R-5.1 — no machine write applies a phase label) The AC5 pin (after create, transition,
  audit-record and close the mock issue's labels contain no phase label and the mock
  `issue edit` journal shows no phase-label add/remove) plus the re-cut label-swap pins (now
  asserting the recorded phase via `--action context` and an UNCHANGED label set); `read`
  `app/transitions.rs`, `app/issues.rs`, `app/comments.rs`. **Expected:** every re-cut pin asserts
  `Phase:` AND an unchanged label set (an inversion, not a blind substitution); **no PHASE label
  is ever written** — no `--add-label`/`--remove-label` carrying a phase name on ANY create,
  transition, `audit-record` or close path, and the mock's label set (`Mock-IssueLabels <N>`)
  carries no phase name at any point — **and the classification labels ARE written, on the ONE
  `create-issue` invocation**: one `--label area:<slug>`, plus one `--label feature:<slug>` per
  value and `--label revision:fix|revision:enhancement` when applicable, never arriving through
  `gh issue edit` (zero `issue edit` label invocations journaled); `swap_phase_label` is absent.
  **Mutation:** the pre-change `create-issue --label <phase>` and
  `transition --add-label/--remove-label` leave a phase name in the label set and add/remove
  journal lines; a create that applies NO classification label — or applies it through
  `gh issue edit` rather than the create argv — reddens the PRESENCE half (the reading the old
  count-0 `--label` pin would have scored as a false green).
- [ ] F-70 (R-5.2 — the `blocked` modifier still toggles) The kept `block`, `unblock`, `entry_ok`
  and `hardening-lock-open-issues` pins. **Expected:** all print PASS; `block` adds `blocked`,
  `unblock` removes it; `entry_ok` still refuses a blocked issue with `issue is blocked — see the
  Status comment for the reason`. **Mutation:** a blanket zero-label-writes rewrite drops the
  `blocked` toggle → the mock shows no `blocked` label after `block`.
- [ ] F-71 (R-5.3 — docs/skill stop treating labels as phase state) `read` the ten ST-4 files
  (`state-machine.md`, `github.md`, `pipeline.md`, `README.md`,
  `templates/Final-status-comment-template.md`, `playbooks/orchestrator.md`,
  `playbooks/product-owner.md`, `playbooks/tester.md`, `playbooks/qa-expert.md`,
  `.opencode/skills/pipeline-state/SKILL.md`). **Expected:** the removal list names the retired
  phase labels + legacy sub-issue labels and says `blocked` is KEPT; the worktree/entry gate reads
  the recorded phase (`Implementation`/`Testing`); no carrier states labels are phase state or that
  done is left OPEN for a human close. **Mutation:** pre-change `state-machine.md:106,247-253`,
  `pipeline.md:82,223-246`, `github.md:41-56`, `SKILL.md:38-40`. **Edge:** `references.md` and
  `staffing.md`'s `blocked` statements stay byte-identical.
- [ ] F-72 (N-4 — the harness floor) ONE harness run at the tested tip:
  `powershell -File .opencode/scripts/test-scripts.ps1` — quote the `=== Results ===` block and
  the pins named above; then `rust-script .opencode/scripts/pipeline-state.rs --action verify`.
  **Expected:** exit 0; `Passed:` equals `Total:`; NO `Failed:` line and NO `Skipped:` line; every
  re-cut pin and every new AC pin appears in the output ending `PASS`; `verify` prints
  `INTEGRITY: OK — record is append-only and unmodified`. **Mutation:** deleting a pin removes its
  line from the output; a rewritten record exits 3. **Edge:** the run lock refuses a concurrent
  run (report and re-run, never delete the lock); the run is offline (mock store under `%TEMP%`).
- [ ] F-73 (N-1 — scope: no product code, no new action) `git diff --name-only origin/main HEAD`;
  `rust-script .opencode/scripts/pipeline-state.rs --action help`. **Expected:** the diff names
  only the capsule files (plus `.opencode/tests/pipeline-hygiene/**` when the seeded suite landed
  on the same tip); no `apps/**`, no product `docs/*.md`, no `AGENTS.md`, no `opencode.json`, no
  `.opencode/scripts/pipeline/src/commands/help.rs`; the action set is unchanged. **Mutation:** an
  added action (`help.rs` changed) or any product touch reddens.


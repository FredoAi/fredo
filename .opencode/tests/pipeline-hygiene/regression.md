# Pipeline hygiene regression tests

Baseline invariants ("must not change") from the #2797 plan's non-goals / NFRs. **This spec is config-only (G-089) — no product runtime — so the no-regression baseline is about the pipeline harness, GitHub write path, GitHub repo state, and the product source tree, NOT about `telemetry_spans` or a `cargo`/`pnpm` build.** Every case is verified against the offline harness, the GitHub REST API, and a static `git diff` — no product/telemetry leg applies.

- [ ] R-1 State machine writes still post on a locked issue: after the hardening pass, `comment --prefix Status`, a `Triage Plan` draft flush, and a `Tests Runs` draft flush each still succeed (HTTP 201) on a locked pipeline issue; no 403 lock regression. This preserves AC3 and the round-aware verification guard. **No `telemetry_spans` leg — config-only.**
- [ ] R-2 The state machine's auto side-effects are unbroken post-lock: the `triage → implementation` transition still mirrors the phase onto the GitHub project Status field, persists the QA-seeded suites via `tests-commit`, and assembles the `## Triage Plan` draft; the `testing → audit` merge still opens/merges the spec PR. A lock must not stall these.
- [ ] R-3 Product source tree unmodified (NFR-NOPRODUCT-1): the spec branch diff against `main` for this spec contains ONLY `.opencode/scripts/pipeline-state.rs`, `.github/`, `docs/agentic-pipeline/`, `docs/SECURITY.md`, and `CONTRIBUTING.md` — it MUST NOT touch `apps/tauri/src-tauri/**`, `apps/ui/src/**`, or `apps/opencode-plugin/**`. Verify via `git diff --name-only main...HEAD` (or the `testing → audit` merge diff).
- [ ] R-4 Verification stays `static` (G-089): no native build gate is prescribed or required — the spec must NOT gate a PASS on `cargo check` under `apps/tauri` or `pnpm build`; the required local receipt is `powershell -File .opencode/scripts/test-scripts.ps1`. If a tester's evidence depends on a build to pass, that is a regression (false gate).
- [ ] R-5 Offline harness stays green (NFR-HARNESS-1): `powershell -File .opencode/scripts/test-scripts.ps1` passes after any `.opencode/scripts/` edit — the mock must model `gh api` lock/interaction-limit and comment `authorAssociation`; all harness tests report total/passed/failed with zero failures. A mock that bails on the new `gh api` paths is a regression.
- [ ] R-6 Trusted-author filter must NOT exclude the pipeline's own comments (AC5/REQ-05): `get_issue_comments`/`latest_evidence_comment`/`count_verdict_comments_in_round` must continue to parse `Status`, `Triage Plan`, and `Tests Runs` verdict comments posted by the machine's own principal (`BOT`/`MANNEQUIN`, or the `OWNER`/`MEMBER`/`COLLABORATOR` write role it runs under). Excluding the machine's own comments breaks the exit gate and is the exact regressions the allowlist is designed to avoid.
- [ ] R-7 Existing issue bodies are untouched: the hardening does NOT edit/redact/delete any existing issue body or comment body (a stated non-goal); only the lock state, interaction limit, and the trusted-author filter are added. Verify a spot pre/post comment body is byte-identical.
- [ ] R-8 No issue is closed/canceled/unlabeled by the hardening: ST-1's non-goals are that lock-on-open does NOT close, cancel, or re-label any tracked issue; lock state is set independently of issue state.
- [ ] R-9 `temp:` harness issues are not locked: `test-scripts.ps1` creates/consumes `temp:` issues that must remain unlocked for comment and close during a test run (ST-1/ST-2 non-goal). Locking a `temp:` issue during a harness run is a regression.
- [ ] R-10 The repo interaction limit does not break collaborator commenting: with `collaborators_only` active, a collaborator can still comment on any issue (pipeline or non-pipeline) — verify a maintainer comment lands on a non-pipeline issue (repo-wide scope must not over-restrict write-capable users).
- [ ] R-11 Documentation reflects that the interaction limit is temporary (NFR-WINDOW-1): `docs/agentic-pipeline/github.md` and the policy docs state the re-apply cadence (`six_months` default) so the temporal control is not mistaken for a permanent one; the durable guard is documented as per-conversation lock-on-create.
- [ ] R-12 The lock reason value is `off-topic` and is described as informational metadata only (NFR-LOCKREASON-1): the docs/repo state use one of GitHub's four enum values and never imply the reason gates commentability (the lock does).
- [ ] R-13 Overlapping suite: `.opencode/tests/oss-launch/` — the repo-now-PUBLIC surface and any interaction-limit/issue-policy behavior must not break the oss-launch functional/regression baselines (public-repo launch + contribution flow). Re-run when the pipeline-hygiene surface changes.

---

# #3200 rows — the "must not change" baseline for the ports refactor (ADDED by Spec #3200)

The plan's non-goals (N-1..N-7) are the source of these invariants. Ids continue from R-13.

**Read this first — why this section is the spec's real risk.** AC2 says *"identical stdout shape"*
and the forbidden-changes list freezes **stdout shape, exit code and event-log record**. A ports
refactor touches all 46 raw-`gh` call sites and all 58 root-resolution call sites, so a
regression here is a silent behaviour change that `test-scripts.ps1` would not see
(**verified: the harness asserts no `mock_mode`/`run_gh`/`project_root` token** — grep over
`.opencode/scripts/test-scripts.ps1` returns no matches, so the harness cannot catch a changed call).

- [ ] R-14 (N-1 — stdout shape) Every token in F-9..F-15 still emits its **full** shape after the
  refactor. **Executor:** TESTER. **Expected:** the F-14 table passes row for row. **Edge:** the four
  tokens `test-scripts.ps1` pins today (`INTEGRITY: OK`, `CREATED:`, `TRANSITIONED:`,
  `TESTS COMMITTED:`) are a **subset** — a green harness is not evidence for the other ~30 tokens.
  **Mutation that must redden it:** reformat any one token's tail → red, while the harness stays green.
- [ ] R-15 (N-1 — exit-code contract, all three legs) The machine's three documented exit statuses are
  unchanged.
  | Leg | Contract | Observable |
  |---|---|---|
  | verify/tamper | `std::process::exit(3)` | `--action verify` on a record with a corrupt fragment exits **3** |
  | usage error | `std::process::exit(1)` | a top-level `Err` prints `ERROR: {}` on **stderr** and exits **1** |
  | gate refusal | exit **0** | `BLOCKED:` on **stdout**, process exits **0** |
  **Expected:** all three reproduced after the refactor. **Edge:** the tamper leg is already covered
  twice by the harness (an appended event, and a truncated fragment), and the refusal-exits-0 leg is
  covered by the `edit-issue` refusal test. The generic usage **exit status** of `1` IS asserted in
  several `-ExpectedExitCode 1` blocks (invalid intake draft, a pruned action, an unknown action) —
  **but the `ERROR: {e}` line on stderr is asserted nowhere** for a pipeline-state action; the harness
  reads `2>&1` joins and matches only the *message* (`INTAKE INVALID`, `unknown action`), never the
  `ERROR:` prefix or its stream. So this row binds the observable the harness does **not** see: the
  line and the stream. **Mutation that must redden it:** change `exit(3)` to `exit(1)`; or move
  `eprintln!("ERROR: {}", e)` to `println!` (stdout) → the stream assertion reddens while every
  existing harness leg stays green.
- [ ] R-16 (N-1 / AC2 — argv equivalence, per port method) **No real `gh` run is possible in a static
  round**, so this is proven **statically**.
  **Expected:** an argv-equivalence table exists (ST-4's deliverable) with one row per port method:
  the **former literal argv** quoted from the pre-change tree → the method plus the argument values
  passed, compared **byte for byte**; plus a review diff over all 46 external call sites showing each
  one now goes through the seam.
  **Edge — this row's honest limit, stated rather than hidden:** this is
  **`logic-verified, no discriminating run`** for the real-`gh` leg. What it does **not** observe: that
  a real `gh` binary accepts the reconstructed argv, and any gh-version-dependent output formatting.
  What it **does** observe: that no call site's argument list was altered during the move.
  **Mutation that must redden it:** drop `--state merged` from a `pr list` argument list, or lose one
  element of a `--json` field list, → the table's byte comparison reddens. **Note:** `pr_list` /
  `pr_view` are called with **different** `--json` field lists, which is why the plan carries the field
  list as a parameter (`PrFields`) rather than an enum — an enum of four shapes would shorten the code
  and change an argv, which AC2 forbids.
- [ ] R-17 (R-1b — the three surviving mock-mode consumers, byte-identical) **Executor:** TESTER.
  **Expected, one leg each:**
  (a) **`guard_worktree_simulation`** — with `FREDO_MOCK_GH=1` and `FREDO_MOCK_WORKTREE` **absent**,
  `create-worktree` and `remove-worktree` each **refuse**: exit non-zero, and the message still names
  the offline-validation mode and the `FREDO_MOCK_WORKTREE` opt-in, and still says to unset
  `FREDO_MOCK_GH`. This is the **#3197 safety refusal** and it is NOT one of the world branches — it
  survives the refactor by design.
  (b) **`is_hex_sha`** — the literal `mock-sha` is still accepted where a sha is expected (the offline
  harness depends on it). Confirm `--action verify` and any sha-stamped path still accept it under
  `FREDO_MOCK_GH=1`.
  (c) **`main`'s mock-verb gate** — `--action mock-gh` / `mock-git` / `mock-commit` are accepted
  **only** under `FREDO_MOCK_GH=1`; with it unset they are `unknown action:` and exit 1.
  **Edge:** (a) is a **safety** refusal, not a convenience: a refactor that turns it into a silent no-op
  re-opens the #3197 hazard (a mocked `git worktree add` reporting success with nothing on disk). The
  harness already pins the refusal twice; this row states the message contract, not just the status.
  **Mutation that must redden it:** make `Git::is_simulated()` always return `false` → (a) stops
  refusing → red. Drop the `mock-sha` acceptance → (b) red. Accept the mock verbs without the env var
  → (c) red.
- [ ] R-18 (N-1 — the event-log record format is unchanged) The append-only record at
  `.opencode/state/issues/<n>.jsonl` keeps its schema. **Expected:** a post-refactor run appends events
  whose fields are unchanged in **name and type** — `ts`, `event_id`, `event_name`, `actor`, `entity`,
  `phase`, `outcome`, `attempt`, `correlation_id`, `attributes`, `message` — and `--action verify`
  still reports `INTEGRITY: OK` over the pre-existing records (i.e. the refactor did not rewrite or
  reorder history). **Edge:** `--action verify` scans for unparseable lines, out-of-order timestamps
  and duplicate event IDs; a changed timestamp source (the `Clock` port) is the specific way this
  refactor could silently corrupt the ordering check. Verify `Clock::now_rfc3339()` produces the same
  RFC-3339 shape `chrono::Utc::now().to_rfc3339()` did, **including the offset suffix `+00:00`**.
  **Mutation that must redden it:** make the clock emit `Z` instead of `+00:00`, or emit a local-time
  offset → the ordering/format assertions redden. Second mutation: rewrite any existing record → `verify`
  exits 3.
- [ ] R-19 (N-3 — the mock survives; no `mock_*` function deleted) **Expected:** the count of
  `fn mock_*` definitions in `.opencode/scripts/pipeline-state.rs` is **not lower** than the pre-change
  baseline, and each of the named mock helpers (`mock_gh`, `mock_gh_issue`, `mock_gh_pr`,
  `mock_gh_api`, `mock_gh_graphql`, `mock_git`, `mock_git_in`, …) still exists **by symbol name**.
  Quote the counting command with its output.
  **Edge:** the plan states the `mock_*` line count is **measured and reported, never gated** (N-6: no
  thresholds invented) — so this row asserts **non-deletion of the named symbols**, not a line budget.
  **Mutation that must redden it:** delete one `mock_*` helper while adding its adapter → the symbol
  search returns nothing → red.
- [ ] R-20 (N-2 — no file moves) **Expected:** `git diff --name-only main...HEAD` for this spec lists
  **only**: `.opencode/scripts/pipeline-state.rs`, `.opencode/scripts/check-ports-seam.ps1` (new),
  `docs/adr/0009-pipeline-machine-ports.md` (new), `.opencode/skills/pipeline-state/SKILL.md`,
  `.github/workflows/validate.yml`, and `.opencode/tests/pipeline-hygiene/**`. **No** file under
  `.opencode/scripts/` is renamed, moved or split; **no** `scripts/pipeline/` directory appears; **no**
  `Cargo.toml` or `main.rs` appears.
  **Edge:** the forbidden-changes list makes a move a defect, not a refactor. SPEC-2 (#3202) owns the
  physical tree and will make this row **stale by design** — see the QA section's #3202 note.
  **Mutation that must redden it:** split the trait block into `scripts/pipeline/ports.rs` → red.
- [ ] R-21 (N-4 — human-owned files untouched) **Expected:** `git diff --name-only main...HEAD` contains
  **neither** `AGENTS.md` nor `opencode.json`. **Edge:** `opencode.json` IS machine-editable **only**
  through the pipeline's `set-permission` action on the `agents.<role>.permissions` arrays; a diff
  reaching that file by any other route is a violation, and this spec needs no permission change.
  **Mutation that must redden it:** append a permission rule by hand → red.
- [ ] R-22 (N-7 — do not re-implement the root lease) **Expected:** `Workspace::root()` does **not**
  read the root lease. Assert by reading the implementation: no `read_root_lease` /
  `root_lease_is_live` / `ROOT_LEASE_REL` reference occurs inside the `Workspace` impl; the lease stays
  where it is (`.opencode/state/root-lease.json` via `align_root`).
  **Edge:** the two answer **different questions** — `Workspace::root()` answers *where is the repo
  root* (a path question), the lease answers *which spec may MOVE the checkout* (a permission
  question). Making the port read the lease would make a filesystem port depend on `read_root_lease` →
  `current_phase` → `get_issue` → the `github` port, i.e. a filesystem read depending on the network.
  **Mutation that must redden it:** have `FsWorkspace::root()` consult `root_lease_is_live` → red.
- [ ] R-23 (N-1 — the two existing raw-source pins still pass) The harness reads
  `pipeline-state.rs` **raw** at more than one site, and one of those sites was created during this
  spec's own planning. **Name the SEARCH, not the coordinates:**
  `Select-String -Path .opencode/scripts/test-scripts.ps1 -Pattern 'pipeline-state\.rs" -Raw'` — paste
  the count it returns and every line number. **Expected:** every site returned still resolves (the
  `env-leases` path and `struct EnvLease` still present; `const GENERATED_SCHEMA_ARTEFACTS` still
  present with its exemption list intact) and `test-scripts.ps1` reports zero failures.
  **Edge:** a capsule that relocates the mock or the lease struct must repoint **every** site the
  search returns — not "the two we know about today". The known set at authoring was
  `:5171` (env-leases / `struct EnvLease`) and a second site created by the Machinist batch that
  parses `const GENERATED_SCHEMA_ARTEFACTS`; **that set is orientation only and has already moved.**
  **Mutation that must redden it:** rename `struct EnvLease` → the pin throws → red.
- [ ] R-24 (`FREDO_MOCK_GH` semantics unchanged) **Expected:** the two documented behaviours are intact
  after the refactor: (i) with `FREDO_MOCK_GH=1` every `gh`/`git` interaction routes to the mock store
  under `FREDO_MOCK_STORE` and **no real GitHub write occurs**; (ii) the three mock-verb passthroughs
  are accepted only in that mode. **Edge:** the harness sets `FREDO_MOCK_GH`, `FREDO_MOCK_WORKTREE`,
  `FREDO_MOCK_STORE` and `FREDO_MOCK_REPO` — all four must keep their meanings; note that
  `FREDO_MOCK_WORKTREE` is a **safety** opt-in, not a world selector, and must not be folded into the
  single selection point.
  **Mutation that must redden it:** route the worktree safety opt-in through `ports()`'s single
  `mock_mode()` read → the refusal fires in a world where it must not (or vice versa) → red.
- [ ] R-25 (R-3b — the error path is not cached) **Expected:** with `git` absent from `PATH` (or the cwd
  outside any work tree), `Workspace::root()` returns `Err` **without** populating the cache, so the
  **same error text and non-zero exit** occur on every call — not just the first.
  **Executor:** TESTER. **Required test data:** a `PATH` from which `git` is excluded — build a
  throwaway directory holding only the executables the action needs and prepend it; no `git` shim is
  involved, because AC3's instrument is trace2-based (the probe-directory shim F-18 once described is
  retired) — plus a call path that resolves the root more than once.
  **Edge:** this is the specific hazard of caching: `OnceLock` cannot cache an `Err`, which is the
  natural implementation — a later "improvement" to `OnceCell<Result<…>>` would freeze a transient
  failure and change behaviour. The row exists to make that edit redden.
  **Mutation that must redden it:** cache the `Err` → the second call succeeds silently or returns a
  memorised error while the tree is fine → red. **If git cannot be removed from `PATH` in the test
  sandbox**, disclose the substitution and mark the leg UNVERIFIED — do not record it as PASS.

---

# #3304 rows — the "must not change" baseline for the design-record gate (ADDED by Spec #3304)

The slice adds one read-only check, its harness pins, the census composition and prose — **no
permission change**. **Verification policy: `static`.** Ids continue from R-25.

- [ ] R-26 (N-1 — existing `check-*.ps1` self-tests and existing harness pins stay green; NO-DROP).
  **Expected:** `powershell -File .opencode/scripts/test-scripts.ps1` (tester grant) exits **0**,
  `Passed:` equals `Total:`, there is **no `Failed:` line**, and `Total:` is **not lower** than the
  pre-change baseline quoted in the posted `## Developer ST-2 — verification` comment. The FIVE
  existing `check-*.ps1` scripts still carry `-SelfTest` (`check-plan-drivability.ps1`,
  `check-ports-seam.ps1`, `check-navigation-retired.ps1`, `check-navigation-prose-retired.ps1`,
  `check-companion-commands-retired.ps1`), and the NEW `check-ui-surface-declared.ps1` joins them
  with its own `-SelfTest` pin — six scripts, six self-tests, none dropped.
  **Edge:** a `Total:` that SHRINKS is an unconditional FAIL (a pin was deleted, not added).
  **Mutation that must redden it:** delete one existing `Test-Script` block → `Total:` drops below the
  baseline → red.
- [ ] R-27 (N-2 — the new script is READ-ONLY). **Expected:** after a full F-24..F-38 run,
  `git status --short .opencode/tests/pipeline-hygiene/fixtures` prints **nothing**, and the new
  script's source contains no write verb that targets the repo (`Set-Content`, `Out-File`,
  `Add-Content`, `[IO.File]::WriteAllText` against a repo path). Temp-path writes only.
  **Mutation that must redden it:** have the check rewrite a fixture → `git status` red.
- [ ] R-28 (N-3 — NO permission change at all). **Expected:** `git diff --name-only origin/main...HEAD`
  contains **no `opencode.json`** (issue Out-of-scope); the `pipeline-checks` grant enumeration stays at
  FOUR scripts with the `"4 scripts"` receipt unchanged (`test-scripts.ps1:3990`); the new
  `check-ui-surface-declared.ps1` holds **no direct grant** in any agent's permission array — it is
  reached as a CHILD of the already-granted census (`opencode.json:772-773`), and a child process is
  not a shell-command grant. **Mutation that must redden it:** add a rule for the new script to any
  agent (or edit `opencode.json` at all) → the zero-diff leg reddens.
- [ ] R-29 (N-4 — the prose carriers are not falsified, and `permissions.md` is left alone).
  **Expected:** `docs/agentic-pipeline/permissions.md` is **not edited** — its "four `pipeline-checks`
  script grants" prose (`:135`) and the auditor's "all four" exclusion (`:137`) stay TRUE, because no
  fifth grant exists; `.opencode/skills/pipeline-checks/SKILL.md` no longer carries a brittle count
  (its line 8 reads `These committed instruments turn prose guardrails into deterministic checks.`)
  and its new section 5 states that the census runs the UI gate as its child; `machinist.md:58` /
  `references.md:359` / `research/49-pipeline-ui-ux-changes.md:149` remain HISTORICAL and are NOT
  edited. **Mutation that must redden it:** edit `permissions.md` (or restate a count there) → the
  no-edit leg reddens; leave SKILL.md claiming a stale count → red.

---

# #3308 rows — the "must not change" baseline for the design-choices amendment (ADDED by Spec #3308)

The slice amends ONE read-only check (ST-4) and edits pipeline prose — **no permission change**;
`opencode.json` is untouched. **Verification policy: `static`.** Ids continue from R-29.

- [ ] R-30 (N-1 — the amended gate does NOT regress the #3304 control set; the new rule fires ONLY on a PINNED section missing `**Design choices:**`).
  **Expected:** every existing #3304 fixture still reads its documented verdict (`ac1-reasoned.md` 0,
  `ac1-bare-na.md` 1, `ac2-override.md` 0, `ac3-one-direction.md` 0, `ac3-zero-directions.md` 1,
  `ac5-docs-contract.md` 0, …), and the ST-4 rule adds NO refusal to an UNPINNED section: the output
  for `edge-fenced-direction.md` (fenced → unpinned) and `ac3-zero-directions.md` (unpinned) contains
  **no `**Design choices:**` PROBLEM**, and `dc-non-ui-na.md` (non-UI `N/A`) reads **exit 0**.
  **Mutation that must redden it:** apply the new rule to an `N/A`/unpinned section → `dc-non-ui-na.md`
  and `ac1-reasoned.md` flip to 1, and the two unpinned fixtures gain a spurious second refusal.
- [ ] R-31 (N-2 — the amended check is READ-ONLY; NO new script and NO new CI job).
  **Expected:** after a full F-39..F-46 run, `git status --short .opencode/tests/pipeline-hygiene/fixtures`
  prints **nothing**; `git diff --name-only origin/main...HEAD` names **no new `.opencode/scripts/*.ps1`**,
  **no `opencode.json`**, **no `AGENTS.md`**, and **no `apps/**`**; the amended script adds no repo write
  verb (`Set-Content`/`Out-File`/`Add-Content`/`[IO.File]::WriteAllText` against a repo path — temp only).
  **Mutation that must redden it:** add a new `.opencode/scripts/*.ps1` or edit `opencode.json` → red;
  have the check write a fixture → `git status` red.
- [ ] R-32 (N-3 — `permissions.md`'s grant prose stays TRUE).
  **Expected:** `docs/agentic-pipeline/permissions.md` (the four `pipeline-checks` script grants + the
  auditor's "all four" exclusion) is **not edited** — ST-4 adds no grant (a child process is not a
  shell-command grant, exactly as #3304 established), so the count stays FOUR.
  **Mutation that must redden it:** add a fifth `pipeline-checks` grant rule, or edit the prose → the
  no-edit leg reddens.

---

# #3355 rows — the "must not change" baseline for the `--title` channel (ADDED by Spec #3355)

The slice adds one channel to ONE action, one mock arm, one tightened mock fallback, the harness pins
and four doc re-cuts — **no permission change, no product code, no new dependency**.
**Verification policy: `static`.** Ids continue from R-32.

- [ ] R-33 (the BODY channel is byte-identical to today — a stated invariant is a claim to be tested).
  **Legs:** (a) the four existing `edit-issue` pins stay **byte-identical in the file and green in the
  run** — `edit-issue replaces the body, records one issue.edited, and is idempotent`
  (`test-scripts.ps1:3907`), `... refuses an invalid body naming the missing sections` (`:3943`),
  `... refuses a done or canceled issue` (`:3972`), `... refuses a non-PO edit in a live round`
  (`:4008`) — quote each name and its `PASS`; (b) a **body-only** edit records ONE `issue.edited`
  whose `fields` is `body`, whose `body_hash` matches `[0-9a-f]{16}`, and which carries **no** `title`
  attribute (ST-3's P-2 leg (d)).
  **FAILABILITY:** any change to the body channel's message, template gate or hash reddens (a) with no
  new assertion authored — that is why the four pins are left untouched; a body channel that stopped
  recording `body_hash`, or that claimed `fields=title,body` on a body-only call, reddens (b).
  **Mutation that must redden it:** make `fields` unconditional → (b) red; change `INTAKE INVALID`'s
  wording → (a) red.
- [ ] R-34 (no product code, no new dependency, no permission widening, no human-owned file touched).
  **Expected:** `git diff --name-only origin/main...HEAD` names only
  `.opencode/scripts/pipeline/src/app/issues.rs`,
  `.opencode/scripts/pipeline/src/adapters/mock/github.rs`, `.opencode/scripts/test-scripts.ps1`, the
  four doc carriers (`state-machine.md`, `SKILL.md`, `product-owner.md`, `permissions.md`) and
  `.opencode/tests/pipeline-hygiene/**`. It contains **no `apps/**`**, **no `Cargo.toml`**, **no
  `opencode.json`** and **no `AGENTS.md`**. `--action help` still prints
  `edit-issue  product-owner | orchestrator`, and `.opencode/tests/pipeline/3202-action-help-baseline.txt:5`
  is byte-identical (the help pin at `:4039-4053` stays green).
  **FAILABILITY:** adding a crate to `Cargo.toml`, or any `apps/**` edit, or a `set-permission`-style
  rule change, reddens the diff leg; widening `ACTION_SPECS` reddens the help baseline — the gate
  must not move, because the title channel is reached only through the state machine.
- [ ] R-35 (the harness floor is NO-DROP and the record stays append-only).
  **Expected:** `powershell -File .opencode/scripts/test-scripts.ps1` (tester grant,
  `opencode.json:388`) exits **0**; its `=== Results ===` block reads `Passed:` equal to `Total:`,
  with **no `Failed:` line** and **no `Skipped:` line** (both print only when non-zero,
  `test-scripts.ps1:15020-15024`); `Total:` is the developer's pre-change baseline **plus** the new
  pins and is **not lower** than it. Quote the four lines verbatim with their counts. Then
  `rust-script .opencode/scripts/pipeline-state.rs --action verify` reports `INTEGRITY: OK` — the
  change ADDS attributes to one event and never rewrites or reorders history.
  **FAILABILITY:** delete one existing `Test-Script` block → `Total:` drops below the baseline, an
  unconditional FAIL (a pin was deleted, not added). **Mutation that must redden it:** rewrite an
  existing record → `verify` exits 3; skip a pin → the `Skipped:` line appears and is not a pass.
  **Edge:** no literal total is pinned inside any pin — the number is READ from the run, so a later
  spec adding pins does not redden a correct round.

---

# #3590 rows — the "must not change" baseline for the recorded-phase state machine (ADDED by Spec #3590)

The slice moves phase resolution to the append-only record, re-cuts the Project Status map 1:1,
surfaces sync failures, auto-closes at done and retires the label-derived phase paths — no product
code, no new action, no permission change. **Verification policy: `static`.** Ids continue from R-35.

- [ ] R-36 (N-1 — scope) `git diff --name-only origin/main HEAD` names only the plan's capsule
  files (the 22 edited files of ST-1..ST-4) plus `.opencode/tests/pipeline-hygiene/**` where the
  QA-seeded suite landed on the same tip. No `apps/**`, no product `docs/*.md`, no `AGENTS.md`, no
  `opencode.json`, no `.github/workflows/**`. **Mutation:** any product or permission touch reddens.
- [ ] R-37 (N-2 — record integrity) `rust-script .opencode/scripts/pipeline-state.rs --action
  verify` prints `INTEGRITY: OK — record is append-only and unmodified` (exit 0) at the tested tip
  and after the harness run. No event log is rewritten and no `phase.started` is fabricated for the
  label migration (H-6 sequencing: labels go only after the label-free machine change is live).
  **Mutation:** rewriting a record exits 3; a backfilled `phase.started` would be an unrecorded
  append and is a finding.
- [ ] R-38 (the `blocked` modifier is kept) `block`/`unblock` still toggle the `blocked` label and
  `entry_ok` still refuses a blocked issue (`issue is blocked — see the Status comment for the
  reason`); `blocked` stays in `.opencode/pipeline.json` and `docs/agentic-pipeline/staffing.md`
  stays byte-identical. **Mutation:** a blanket zero-label-writes rewrite drops the toggle.
- [ ] R-39 (`done` stays terminal) The existing pin `Reopen removed: done -> planning is refused
  (terminal)` stays green; `transitions` carries no leg out of `done`; the `implementation ->
  planning` rescope leg stays legal; an already-done `close-issue --to-phase done` stays refused.
  **Mutation:** a `done: planning` edge reddens; removing the rescope leg reddens a legitimate
  path.
- [ ] R-40 (the `#3071` `-f` rule and the `-F` coercion pins) The GraphQL variables stay raw
  strings (`-f`, never `-F`); the `-F` coercion pins in `test-scripts.ps1` stay green. **Mutation:**
  switching a variable to `-F` reddens the coercion pin.
- [ ] R-41 (harness floor, safety refusals and the run lock) `FREDO_MOCK_WORKTREE` still refuses a
  simulated worktree action without the explicit opt-in; the harness run lock still refuses a
  concurrent run (never deleted); the run stays offline (mock store under `%TEMP%`, no real GitHub
  write). **Mutation:** routing the safety opt-in through the world selector, or deleting the
  lock, reddens.
- [ ] R-42 (no archive path, no `gh project` call, no new permission) The machine adds no archive
  mutation and no `gh project` verb; `opencode.json` is untouched (diff leg above). **Mutation:**
  an archive call or a permission edit reddens.
- [ ] R-43 (Curator ledger and CONTROL docs untouched) `docs/agentic-pipeline/playbooks/references.md`
  and the `blocked`-label statements in `docs/agentic-pipeline/staffing.md` are NOT edited (the
  ledger's present-tense pin `:102`/`:5880` is routed to the Curator's post-audit
  `record-improvement`). **Mutation:** editing a historical record reddens.
- [ ] R-44 (no new action name) `rust-script .opencode/scripts/pipeline-state.rs --action help`
  still lists the same action set; `.opencode/scripts/pipeline/src/commands/help.rs` is not in the
  diff; `--action context` remains the phase read surface. **Mutation:** adding a
  `sync-project-status`-style action reddens.
- [ ] R-45 (overlapping suites) The `phase.started` record is also read by
  `.opencode/tests/pipeline-health-measures/`, `pipeline-kpis/`, `kpi-census/` and
  `planning-census/`; re-run their rows after this slice. A changed phase-record semantic that
  reddens any of them is a regression of this slice, not of theirs. **Mutation:** a `phase.started`
  ordering change (it must stay LAST in a transition) reddens the in-flight/WIP and cycle-time
  readings.


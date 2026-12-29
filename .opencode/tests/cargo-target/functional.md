# cargo-target functional tests

Durable suite for the ONE cargo target directory (#3548): every cargo invocation in this checkout
and its git worktrees resolves the same target directory, so cargo's own artifact lock serialises
every build (a wait, then success), and a divergence between the two resolution paths can never
return silently.

Every receipt here is static-class: a `read` of a tracked file, a `git diff` / `git show` of two
blobs, and EXECUTED script receipts (the wrapper's printed markers, exit codes, the harness run, the
QA-authored drivers under `scripts/` and `fixtures/`). No app, webview, IPC or OTLP surface exists
for this slice (see the plan's single verification-policy line; it is not restated here).

## The converged directory (binding)

`C:\Code\fredo\apps\tauri\src-tauri\target` (repo-relative `apps/tauri/src-tauri/target`) — declared
by the UNTRACKED `.cargo/config.toml` `[build] target-dir`, read through cargo's config-relative
resolution from the repo root. The legacy out-of-tree directory
`C:\Code\fredo\.opencode\state\cargo-target` is now the EXPLICIT `-TargetDir` escape hatch only.

## Levers and the Tester's grants (never substitute a lever the Tester does not hold)

- `WRAP(x)` = `powershell -File .opencode/scripts/cargo-isolated.ps1 <x>` — grant
  `powershell -File .opencode/scripts/cargo-isolated.ps1*` (`opencode.json:461`). No `-NoProfile`
  on this spelling.
- `HARNESS` = `powershell -File .opencode/scripts/test-scripts.ps1` — grant
  `powershell -File .opencode/scripts/test-scripts.ps1*` (`opencode.json:395`). The harness takes
  the RUN LOCK: run it AFTER the build rows, never overlapping a build. A refused run naming a live
  holder is a precondition violation: record the holder and wait; never delete the lock.
- `SUITE(x)` = `powershell -File .opencode/tests/cargo-target/<x>` — grant
  `powershell -File .opencode/tests/*` (`opencode.json:459`). The QA-authored drivers and probes
  are run in THIS spelling (no `-NoProfile`: the grant does not carry it).
- `cargo check --locked` with `workdir` `apps/tauri/src-tauri` — grant `cargo check*`
  (`opencode.json:428`). Never write a `..` path in a command: `*..*` is a deny pattern
  (`opencode.json:415`) — use the shell tool's `workdir` parameter.
- `git diff*`, `git show*`, `Test-Path*`, `read` — the sandbox's read reaches. `Select-String` /
  `Get-Item` are NOT tester shell patterns: every search and every census happens inside a
  committed probe under `scripts/` (never an ad-hoc shell pipeline — `*|*` and `*;*` are denied).
- The developer holds `cargo*` and `cargo-isolated.ps1*` but NOT `test-scripts.ps1` and NOT
  `powershell -File .opencode/tests/*`: a harness run or a QA-driver run is a TESTER row only.

## Instruments authored with this suite (all under `.opencode/tests/cargo-target/`)

| Instrument | What it reads | Exit 0 / exit 2 |
|---|---|---|
| `scripts/probe-cargo-target-dir.ps1` | cargo's OWN resolved `target_directory` via `cargo metadata --format-version 1 --no-deps`, CWD at the manifest's directory | 0 = reading printed; 2 = instrument failure |
| `scripts/probe-stale-shared-comments.ps1` | the Tier A retired-wording census + the Tier B still-correct controls over `git ls-files` | 0 = counts printed; 2 = instrument failure (incl. a vacuous control census) |
| `fixtures/two-builds.ps1` (+ `fixtures/hold/**`) | the AC2 serialisation reading: a deterministic artifact-lock hold, then the plain build and the wrapper build racing it | 0 = decisive reading (`VERDICT=`); 2 = instrument failure |
| `fixtures/check-divergence.ps1` | the AC5 divergence reading: `CARGO_TARGET_DIR` set for the child call only, restored in `finally` | 0 = decisive reading (`VERDICT=`); 2 = instrument failure |

**A probe/driver that exits 2 makes its row UNVERIFIED, never PASS and never FAIL.** Its printed
`INSTRUMENT FAILURE:` line is quoted with the row. Pasted output is data: never paste a Tier A token
into a tracked file.

---

- [ ] F-1 (R-1a) The wrapper's DEFAULT verb run resolves the converged shared directory and prints
      its receipt.
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check` (workdir: repo root).
      EXPECTED: exit 0 and, on its own lines, `CARGO_VERB=check`,
      `TARGET_DIR=C:\Code\fredo\apps\tauri\src-tauri\target`, `TARGET_DIR_SOURCE=config`,
      `TARGET_DIR_SHARED=TRUE`, `CARGO_ARGV=cargo check --manifest-path ... --locked --target-dir
      C:\Code\fredo\apps\tauri\src-tauri\target` (the `--target-dir` value byte-equal to
      `TARGET_DIR=`), `EXITCODE=0`.
      EDGE / CONTROL: defect-world (the pre-#3548 wrapper) prints
      `TARGET_DIR=C:\Code\fredo\.opencode\state\cargo-target` and no `TARGET_DIR_SOURCE=` line at
      all — so a missing marker is FAIL, never a formatting quibble. A `Blocking waiting for file
      lock` line is a WAIT, not a failure: re-run once and record both attempts. `EXITCODE=` other
      than 0 is FAIL; `-Verb check` can be slow on a cold shared dir.

- [ ] F-2 (R-1b) The wrapper's own cross-check AGREES with cargo's resolved target directory and
      exits 0.
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -CheckTargetDir` (workdir: repo root).
      EXPECTED: exit 0; `TARGET_DIR_WRAPPER=C:\Code\fredo\apps\tauri\src-tauri\target`,
      `TARGET_DIR_CARGO=` the SAME absolute path, `TARGET_DIR_CHECK=PASS`, and NO
      `TARGET_DIR_MISMATCH` line.
      EDGE / CONTROL: a PowerShell "parameter cannot be found" error is FAIL (the mode is absent —
      that is the defect, not an instrument failure). `TARGET_DIR_CHECK=MISMATCH` with exit 4 is
      FAIL here (it is PASS's row) and PASS on F-9. The two printed directories must be compared
      after trimming a trailing separator, and must NOT be compared as case-different strings.

- [ ] F-3 (R-1c) Plain cargo resolves the SAME directory — the second producer, read through
      cargo's own resolver.
      Step 1: `cargo check --locked` (workdir: `apps/tauri/src-tauri`). Step 2:
      `powershell -File .opencode/tests/cargo-target/scripts/probe-cargo-target-dir.ps1`.
      EXPECTED: step 1 exit 0 (no `--target-dir` in the invocation — that is the point of the plain
      leg); step 2 exit 0 with `CARGO_TARGET_DIRECTORY=<absolute path>` byte-equal to F-1's
      `TARGET_DIR=`.
      EDGE / CONTROL: the two readings come from two producers (the wrapper's config walk, cargo's
      own `target_directory`), so an agreement is two-sided; a probe exit 2 naming
      `CARGO_TARGET_DIR is set` is a precondition violation — clear it and re-read. If the
      sandbox refuses `cargo metadata` for a role, the TESTER runs the probe (its grant is
      `powershell -File .opencode/tests/*`) and the reading is still valid. Defect-world: step 2
      reads `C:\Code\fredo\apps\tauri\src-tauri\target` while F-1 read the out-of-tree dir — the
      two lines disagree.

- [ ] F-4 (R-1d, R-3a) `-SelfTest` passes and pins the converged default, including the
      config-discovery branches.
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -SelfTest`.
      EXPECTED: exit 0 and the line `SELFTEST: PASS (resolution, argv, owned-flag refusals +
      control)` (or a re-worded PASS line that still ends `SELFTEST: PASS`). The executed self-test
      body (quote the lines from `read .opencode/scripts/cargo-isolated.ps1`) carries ALL FIVE
      assertions: (a) a fixture `[build] target-dir = "apps/tauri/src-tauri/target"` resolves
      against the fixture's config root, (b) an absolute config value passes through unchanged,
      (c) the no-config fallback is `<manifest dir>/target`, (d) the ACTUAL repo default resolves
      to `<repo>/apps/tauri/src-tauri/target`, (e) `-TargetDir C:\somewhere\tgt` resolves unchanged
      with `SHARED=FALSE`; and the existing argv/refusal/comma-form cases are still asserted.
      EDGE / CONTROL: the assertions are quoted from the EXECUTED body, not from comments (G-419).
      Any of (a)-(e) missing from the executed assertions is FAIL even when the self-test exits 0.
      Defect-world: the self-test expects the old out-of-tree literal — (d)'s quoted literal reads
      `.opencode/state/cargo-target` → FAIL; or the self-test still passes while F-1/F-2 redden.
      `SELFTEST FAIL:` lines on exit 3 are quoted verbatim.

- [ ] F-5 (R-2a) Two concurrent builds against the shared directory serialise on cargo's artifact
      lock: the second waits, then both succeed.
      `powershell -File .opencode/tests/cargo-target/fixtures/two-builds.ps1`.
      EXPECTED: driver exit 0 and the marker lines `HOLD_MARKER_SEEN=yes`, `HOLD_EXIT=0`,
      `PLAIN_EXIT=0`, `WRAPPER_EXIT=0`, `PLAIN_LOCK_WAIT=<n>=1 or more>`,
      `WRAPPER_LOCK_WAIT=<n>=1 or more>`, `WRAPPER_TARGET_DIR=C:\Code\fredo\apps\tauri\src-tauri\target`,
      `WRAPPER_TARGET_DIR_SOURCE=config`, `WRAPPER_TARGET_DIR_SHARED=TRUE`, `VERDICT=SERIALISED`.
      Quote the verbatim `PLAIN_WAIT_LINE=` and `WRAPPER_WAIT_LINE=` lines.
      EDGE / CONTROL: the driver holds cargo's artifact lock with a sleeping fixture crate
      (`fixtures/hold`, `-HoldSeconds` default 25) and re-runs the hold's build script every run via
      `cargo:rerun-if-env-changed` on a fresh nonce, so a WARM shared dir cannot skip the hold.
      Defect-world: a wrapper resolving a DIFFERENT directory prints `WRAPPER_LOCK_WAIT=0` and
      `VERDICT=NOT_SERIALISED` — a parallel compile, exactly AC2's defect. A driver exit 2
      (`INSTRUMENT FAILURE: ...`) is UNVERIFIED, not a FAIL: quote its reason; if the reason is
      that neither child requested the lock during the hold window (machine too slow), re-run with
      a larger `-HoldSeconds`. The driver starts the plain child first and the wrapper child
      `-GapMs` later, so the wrapper queues behind the plain build. Cargo's waiting line is matched
      by the prefix `Blocking waiting for file lock`; the AC quotes the `...on artifact directory`
      wording and the verbatim line is printed, so a differently-worded toolchain is recorded as a
      wording divergence, not a FAIL of the convergence. Run this BEFORE the harness.

- [ ] F-6 (R-2b, control) The wait detector can SEE a build that does not wait.
      `powershell -File .opencode/tests/cargo-target/fixtures/two-builds.ps1 -Control`.
      EXPECTED: the F-5 readings plus `CONTROL_EXIT=0`, `CONTROL_LOCK_WAIT=0`,
      `CONTROL_WAIT_LINE=none`, `CONTROL_TARGET_DIR=` a directory other than the shared one, and
      `VERDICT_CONTROL=CONTROL_OK`.
      EDGE / CONTROL: this is F-5's non-vacuity leg — the control child is a cargo build aimed at a
      DIFFERENT target dir during the SAME hold, so it must NOT wait. `CONTROL_LOCK_WAIT` > 0 (or
      `VERDICT_CONTROL=CONTROL_NOT_DISCRIMINATING`) means the detector, not the lock, is what
      printed, and F-5's `WRAPPER_LOCK_WAIT` is then "not yet shown to discriminate" — FAIL the
      detector and re-run F-5 only after the driver is fixed. A driver exit 2 is UNVERIFIED.

- [ ] F-7 (R-3b, R-5c) The explicit `-TargetDir` escape hatch selects the caller's directory, is
      reported BY NAME, and is never blocked.
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check -TargetDir C:\Code\fredo\.opencode\state\cargo-target`.
      EXPECTED: `TARGET_DIR=C:\Code\fredo\.opencode\state\cargo-target`,
      `TARGET_DIR_SOURCE=argument`, `TARGET_DIR_SHARED=FALSE`,
      `CARGO_ARGV=cargo check --manifest-path ... --locked --target-dir C:\Code\fredo\.opencode\state\cargo-target`,
      `EXITCODE=0`, exit 0.
      EDGE / CONTROL: the path is passed as an ABSOLUTE path (a relative or `..` spelling is not
      part of this row and `..` is denied). The build must PROCEED — a wrapper that refuses or
      remaps a non-shared dir to the shared one (e.g. `TARGET_DIR=` reading the shared path, or
      `TARGET_DIR_SHARED=TRUE`) is FAIL. A cold legacy directory pays an engine build: the run can
      be long, and a `Blocking waiting for file lock` line is a WAIT, not a failure. `EXITCODE=`
      other than 0 is FAIL.

- [ ] F-8 (R-3c) The harness is green and its cargo-isolated pins name the converged contract.
      `powershell -File .opencode/scripts/test-scripts.ps1` (takes the RUN LOCK — run it AFTER the
      build rows, never overlapping a build).
      EXPECTED: exit 0 and, in the per-test lines, `... PASS` for ALL FIVE of
      `cargo-isolated: -SelfTest passes (resolution, argv, refusals)`,
      `cargo-isolated: default target dir is the converged shared path`,
      `cargo-isolated: -CheckTargetDir agrees with cargo's resolved target_directory`,
      `cargo-isolated: closed verb set, no free-form command seam`,
      `dev-environment skill documents the cargo wrapper + child a11y read`; NO line naming the
      retired pin `cargo-isolated: default target dir is the stable out-of-tree path`; the
      `=== Results ===` block prints `Total:` / `Passed:` with NO `Failed:` line.
      EDGE / CONTROL: a `... FAIL (<message>)` line is quoted verbatim with its message. The harness
      exiting 1 with a `Failures:` block is FAIL even when only one pin is red. `playbook-ceilings:`
      and `playbook-duplication: pristine (delta form, new=0)` pins must also read PASS (they own
      the docs re-cut's no-duplicate-block property, F-14). A harness run refused with a live RUN
      LOCK holder is a precondition violation: record the holder, wait, never delete the lock.

- [ ] F-9 (R-5a, R-5b, R-5e) A divergence between the wrapper's resolution and cargo's own
      `target_directory` is REPORTED BY NAME and exits 4 — never a silent PASS.
      `powershell -File .opencode/tests/cargo-target/fixtures/check-divergence.ps1`.
      EXPECTED: `DIVERGENCE_EXIT=4`; the driver's `DIVERGENCE_OUT:` lines carry
      `TARGET_DIR_WRAPPER=C:\Code\fredo\apps\tauri\src-tauri\target`, `TARGET_DIR_CARGO=` the
      distinct divergent path printed as `DIVERGENT_TARGET_DIR=`, a line
      `TARGET_DIR_MISMATCH wrapper=C:\Code\fredo\apps\tauri\src-tauri\target cargo=<divergent>`
      and `TARGET_DIR_CHECK=MISMATCH`; `ENV_RESTORED=yes`; `VERDICT=MISMATCH_NAMED`. The control
      leg prints `CONTROL_EXIT=0`, `TARGET_DIR_CHECK=PASS` and `VERDICT_CONTROL=PASS`.
      EDGE / CONTROL: the divergence lever is cargo's OWN environment seam `CARGO_TARGET_DIR`
      (no new env var), set for the child call only and restored in the script's `finally` —
      `ENV_RESTORED=no` is FAIL (it would poison every later row's reading). Defect-world: exit 0
      with `TARGET_DIR_CHECK=PASS` (the silent divergence) is FAIL; an unknown-parameter error
      (mode absent) is FAIL. Cargo's `TARGET_DIR_CARGO=` must equal the divergent path — if it
      reads the shared path, cargo ignored the override and the leg measured nothing: record
      UNVERIFIED with the printed line.

- [ ] F-10 (R-4a) The retired CUDA build-tree wording is gone from every tracked comment and the
      still-correct rationale is intact.
      `powershell -File .opencode/tests/cargo-target/scripts/probe-stale-shared-comments.ps1`.
      EXPECTED: exit 0; `SCAN_UNIVERSE=git ls-files`, `SCANNED_FILES=` at or above the probe's floor;
      the three `TIER_A_SURFACE` lines read `hits=0` for `.gitignore`,
      `.github/workflows/validate.yml` and
      `.opencode/skills/pipeline-state/validate-yml-pending-3200.yml`; the Tier B control lines
      read `hits=` >= 1 for ALL SIX control files (`TIER_B_CONTROLS_WITH_HITS=6/6`). Every printed
      `TIER_A_HIT` line, if any, is quoted and its sentence judged by POLARITY (G-477): a NEGATED
      mention ("no CUDA path", "never built") is PASS; a CHARACTERISING mention that names the
      build as CUDA is FAIL.
      EDGE / CONTROL: Tier B IS the non-vacuity control — a scan that read 0 of 6 controls exits 2
      (instrument failure) and the row is UNVERIFIED. Defect-world: the pre-#3548 tree reads
      non-zero hits in all three surfaces (`TIER_A_CHARACTERISING` > 0) and the row FAILs. The
      probe's own path is excluded from the scan (`TIER_A_SELF_EXCLUDED=`) because its tokens are
      built from character codes — zero outside the named guard. Do NOT paste a Tier A token into
      a tracked file when recording the receipt.

- [ ] F-11 (R-4b) The wrapper's own DESCRIPTION / CONCURRENCY note / example / NOTES describe the
      converged behaviour truthfully.
      `read .opencode/scripts/cargo-isolated.ps1` (header block) and
      `git diff origin/main HEAD -- .opencode/scripts/cargo-isolated.ps1`.
      EXPECTED (quote each sentence and judge its polarity): the SYNOPSIS/DESCRIPTION no longer
      claims the default is out-of-tree; the CONCURRENCY note says two concurrent runs on the
      shared default serialise on cargo's artifact lock (a WAIT, not a failure) and names an
      explicit `-TargetDir` as the escape hatch for a genuinely parallel leg or a live-instance
      `os error 32` lock; the WHY-THE-DEFAULT paragraph names the Vulkan-only engine build (no CUDA
      path); the `.EXAMPLE` receipt shows `TARGET_DIR=C:\Code\fredo\apps\tauri\src-tauri\target`;
      the `.NOTES` exit-code list includes `4` (`-CheckTargetDir` MISMATCH); the `.PARAMETER
      TargetDir` text names the converged default.
      EDGE / CONTROL: a header sentence that still calls the default out-of-tree, or a CONCURRENCY
      note that describes the old out-of-tree default, is FAIL even when the code is correct. A
      re-worded but truthful sentence is PASS — judge the sentence's claim, not a keyword.

- [ ] F-12 (R-4c) The comment-only re-cuts leave the workflow's logic and the staged copy's
      existence untouched.
      `git diff origin/main HEAD -- .gitignore .github/workflows/validate.yml .opencode/skills/pipeline-state/validate-yml-pending-3200.yml`
      and `Test-Path .opencode/skills/pipeline-state/validate-yml-pending-3200.yml`.
      EXPECTED: every changed line (each `+`/`-` line, excluding the `+++`/`---` headers) begins
      with `#` after the diff marker, or is blank — comment-only edits, so no workflow step logic
      changed; and `Test-Path` reads `True` (the staged copy keeps its path and existence).
      EDGE / CONTROL: the diff must be NON-EMPTY in all three files (the re-cut is the deliverable):
      a zero-line diff is FAIL. Defect-world: a changed `run:` / `with:` line appears and the
      comment-only claim is false. The staged copy is NOT deleted and NOT renamed — AC4 reaches a
      TRACKED comment explaining the shared target dir, and this file is one.

- [ ] F-13 (R-4c) The two guard scripts keep returning BOTH roots; only their wording changed.
      `git diff origin/main HEAD -- .opencode/scripts/build-output-gc.ps1 .opencode/scripts/disk-space-guard.ps1`,
      then `read` of `Resolve-LiveTargetDirs` (`.opencode/scripts/build-output-gc.ps1`) and
      `Get-DefaultTargetDirs` (`.opencode/scripts/disk-space-guard.ps1`).
      EXPECTED: quote each changed line of the diff; every one is comment or help-block prose — no
      executable statement, no changed string literal, no changed function signature or return
      value; and the quoted function bodies still name BOTH `apps/tauri/src-tauri/target` and
      `.opencode/state/cargo-target` (deduped, in that order or its current order).
      EDGE / CONTROL: this is a CONSTRUCTION proof of a NON-CHANGE: a changed code line in either
      script is FAIL; a zero-line diff is FAIL (the wording re-cut is the deliverable, and the
      `two live dirs` / `isolated = the cargo-isolated default` commentary is the retired
      sentence). A re-worded but equivalent help line is PASS. The prior `build-output-gc` and
      `disk-space-guard` suites' cases are the cross-linked regression rows.

- [ ] F-14 (R-4d) The pipeline guidance prose now describes the converged default, and no
      permission table changed.
      `read` each re-cut paragraph — `docs/agentic-pipeline/reference/developer-guidance.md`,
      `docs/agentic-pipeline/reference/orchestrator-guidance.md`,
      `docs/agentic-pipeline/permissions.md` — and
      `git diff origin/main HEAD --name-only`.
      EXPECTED (quote each sentence, judge polarity): each of the three docs now states that the
      wrapper's default is the shared `apps/tauri/src-tauri/target` dir and that
      `.opencode/state/cargo-target` is the explicit `-TargetDir` escape-hatch path, and no doc
      still calls `.opencode/state/cargo-target` the wrapper's DEFAULT. The quoted `--name-only`
      file set contains NONE of `opencode.json`, `AGENTS.md`, `.cargo/config.toml`,
      `apps/ui/**`, `apps/tauri/src-tauri/src/**`. The harness's
      `playbook-duplication: pristine (delta form, new=0)` pin (F-8) reads PASS — no duplicate
      block across `docs/agentic-pipeline/reference/**`.
      EDGE / CONTROL: `permissions.md` is DOCUMENTATION only — a change to a permission rule or to
      `opencode.json` is FAIL. The diff's quoted file list is the population: quote its count and
      each path. Defect-world: a guidance doc still says the default resolves inside the worktree
      / a third cold dir.

- [ ] F-15 (R-4e) The dev-environment skill's wrapper recipe tells the converged truth.
      `read` the wrapper recipe block in `.opencode/skills/dev-environment/SKILL.md`.
      EXPECTED (quote each sentence, judge polarity): the recipe names the shared directory as the
      wrapper's default (not an out-of-tree default), documents the explicit absolute `-TargetDir`
      outside the worktree as the lever while a live dev instance holds the artefacts (`os error
      32`), documents `.opencode/state/cargo-target` as THAT escape-hatch path, says two
      concurrent runs on the shared dir serialise on cargo's artifact lock (a wait, not a failure),
      and documents `-CheckTargetDir`, `TARGET_DIR_SHARED=` and exit `4`. The harness pin
      `dev-environment skill documents the cargo wrapper + child a11y read` reads PASS (F-8).
      EDGE / CONTROL: a recipe that still presents the out-of-tree dir as the default is FAIL; the
      skill's existing wrapper verb examples and the comma `-ExtraArgs` note are unchanged.

- [ ] F-16 (R-1e, NFR worktree) A git worktree under this checkout resolves the SAME shared
      directory, not a per-worktree copy.
      Sequence: `git worktree add .worktrees/cargo-target-probe HEAD`; then
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -CheckTargetDir` with `workdir`
      `.worktrees/cargo-target-probe`; then `git worktree remove .worktrees/cargo-target-probe`.
      EXPECTED: `TARGET_DIR_WRAPPER=C:\Code\fredo\apps\tauri\src-tauri\target` (the SHARED
      absolute path — NOT `<worktree>\apps\tauri\src-tauri\target`), `TARGET_DIR_CARGO=` the same,
      `TARGET_DIR_CHECK=PASS`, exit 0.
      EDGE / CONTROL: a worktree has no `.cargo/config.toml` of its own (the file is gitignored),
      so the walk must climb to the repo root's config — a wrapper that resolved against the
      worktree's own manifest dir would print a path under `.worktrees\` and that is FAIL. Remove
      the probe worktree in the same row (a leftover worktree is a hygiene violation, not a
      product FAIL). Never commit into the probe worktree. If `git worktree add` refuses (an
      existing path), record the refusal and the path.

---

## Non-functional checks (this suite's share)

- [ ] N-1 (NFR: no new lock) No new lock file or lock mechanism was added, and the harness RUN LOCK
      is unchanged.
      `git diff origin/main HEAD -- .opencode/scripts/cargo-isolated.ps1` plus F-8's harness run
      (its run-lock pins are PASS in the `=== Results ===` block).
      EXPECTED: the wrapper's diff introduces no lock file, no `Mutex`/lock/`Start-Sleep` polling
      loop of its own (the ONLY lock is cargo's own artifact lock, taken by cargo), and the harness
      run proves the RUN LOCK behaviour unchanged.
      EDGE / CONTROL: a wrapper that takes its own lock to "fix" the concurrency is FAIL — the
      slice's constraint is convergence, not a second lock. A zero-line wrapper diff is FAIL (ST-1
      is a change).

- [ ] N-2 (NFR: no build-flag/profile change) No build flag, profile or feature set changed, and
      the manifest is untouched.
      `git diff origin/main HEAD -- apps/tauri/src-tauri/Cargo.toml` and F-1's `CARGO_ARGV=` line.
      EXPECTED: the manifest diff is EMPTY (zero lines — the `[package.metadata.llama-cpp-sys-4.cmake]`
      table and its historical rationale stay byte-identical); `CARGO_ARGV=` still carries
      `--manifest-path`, `--locked` and `--target-dir` and adds no `--profile` / `--features`.
      EDGE / CONTROL: any manifest line in the diff is FAIL; a `cargo clean` recorded in the round
      is FAIL (it would invalidate every cached reading).

- [ ] N-3 (NFR: ASCII + PowerShell 5.1 parse) The touched scripts still parse under PowerShell 5.1
      and stay ASCII-only where the rule applies.
      `powershell -File .opencode/tests/build-output-gc/scripts/probe-script-static.ps1 -Script .opencode/scripts/cargo-isolated.ps1`
      (and the same invocation for the three QA scripts `fixtures/two-builds.ps1`,
      `fixtures/check-divergence.ps1`, `scripts/probe-stale-shared-comments.ps1`,
      `scripts/probe-cargo-target-dir.ps1`).
      EXPECTED: exit 0 for every script, `PARSE_ERRORS=0` and `NON_ASCII_IN_QUOTED_REGION=0`.
      EDGE / CONTROL: the probe's own control (its header) is a second run on
      `.opencode/scripts/build-output-gc.ps1`, whose write-cmdlet census must read above zero —
      run it once if a clean census is being claimed for the first time. A probe exit 2 is an
      instrument failure (UNVERIFIED), not a product FAIL.

# build-output-gc functional tests

Durable suite for the build-output garbage collector (#3357, AC-3 and AC-4): stale `deps/`
artifacts identified by FINGERPRINT INTERSECTION (never mtime), dry-run by default, both live
target dirs enumerated with their own bytes, in-use files reported and never forced, destruction
only under `-Apply`, and the orchestrator's cleanup step actually invoking it.

Every receipt is static: the GC's own `-SelfTest` output, its dry-run receipt JSON, the committed
probes under `scripts/`, the orchestrator playbook text, and the harness run. No app, webview or
telemetry surface exists for this slice (see the plan's single verification-policy line; it is not
restated here).

## Levers and the Tester's grants

- `RC("X")` = `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "X"`.
- `SUITE(x)` = `RC("powershell -NoProfile -File .opencode/tests/x")`.
- **`build-output-gc.ps1` is in NO role's allowlist today.** ST-WIRE requests the grants through
  the Machinist, and a grant is restart-inert. The tester reaches the script ONLY through
  `RC(...)`, which spawns a detached child the sandbox never matches. A direct
  `powershell -File .opencode/scripts/build-output-gc.ps1` from the tester is a SANDBOX EVENT --
  record it as a tool-access gap and use `RC(...)`; it is never a product FAIL.
- `Get-Item` / `Get-ChildItem` / `Select-String` are NOT tester shell patterns, so every read they
  would perform happens inside a `SUITE(...)` probe.

## The probes, and what each one refuses to say

Each probe prints a NAMED INSTRUMENT FAILURE (exit 2) distinctly from a subject reading (exit 0).
A probe that cannot read its subject is not a statement about the subject (G-315/G-566).
**A probe that exits 2 makes its row UNVERIFIED, never PASS and never FAIL.**

---

- [ ] F-1 (R-3a) The inverted-mtime fixture: an mtime rule answers OPPOSITELY. This is the model
      control (G-520).
      `RC("powershell -NoProfile -File .opencode/scripts/build-output-gc.ps1 -SelfTest")`.
      EXPECTED: exit 0 and one `SELFTEST PASS:` line per control, ending
      `SELFTEST: PASS (9 controls: ...)`. Quote every line and the printed control count. The
      controls that carry the AC are: (a) live pair spared, (b) planted orphan proposed,
      (c) INVERTED MTIMES -- the fixture's live artifact is OLDER and the orphan NEWER, so an
      mtime rule proposes the LIVE artifact and spares the ORPHAN (the exact opposite answer),
      (d) held-open stale file reported+skipped while a free stale file is deleted, (e) default
      mode (no flag) deleted nothing, (f) real target dirs measured read-only with
      `liveSetNonEmpty=true`, (g) `-Apply` refused while a build is in progress, (h) conflicting
      `-DryRun`/`-Apply` refused, (i) empty live set with candidates refused.
      EDGE / CONTROL: exit non-zero, or control (c) absent, or a control count other than 9.
      **The count is the shipped artifact's, not the plan's:** the plan's table says six, the
      script prints nine. Record the number the ARTIFACT prints and note the plan/artifact
      divergence in the verdict -- the shipped instrument governs (G-419). Defect-world
      (classification by mtime): control (c) fails with the live artifact proposed instead of the
      orphan, and the run exits non-zero. Control (f) is the fail-closed leg: a hash rule that
      matches nothing classifies everything stale, so `liveSetNonEmpty` must read `true`; its
      absence or `false` is exit 2 and a FAIL of this row.

- [ ] F-2 (R-3b) The default dry run proposes and deletes nothing, on a REAL target dir -- and an
      INDEPENDENT count agrees.
      `RC("powershell -NoProfile -File .opencode/scripts/build-output-gc.ps1 -ReceiptPath
      .opencode/tmp/3357/gc-dryrun.json")` (NO mode flag -- that is AC-3's literal trigger and
      simultaneously proves the default); then
      `SUITE(build-output-gc/scripts/probe-count-files.ps1)` BEFORE and AFTER, and
      `SUITE(build-output-gc/scripts/probe-receipt.ps1 -Path .opencode/tmp/3357/gc-dryrun.json)`.
      EXPECTED: the GC exits 0. The receipt prints `mode=dry-run` (the SHIPPED spelling -- the
      plan's prose writes `dryRun`, the artifact emits `dry-run`; quote the artifact),
      `rule=fingerprint-intersection`, every `DIR i path/candidates/reclaimableBytes`, and
      `TOTAL deletedFiles=0` / `TOTAL deletedBytes=0`. `probe-count-files.ps1` prints the SAME
      `FILE_COUNT` before and after.
      EDGE / CONTROL: the two observations must be ABLE to disagree (G-520) -- the receipt's
      `deletedFiles` is the tool's own claim, while the before/after count is an independent
      enumeration; a tool that deletes and mis-reports reads 0 in its receipt and a DROP in the
      count. Defect-world (`-Apply` became the default): the count drops. A `candidates=0` reading
      is legitimate and must be recorded as such -- but then the row leans on F-1's control (e)
      for the deletes-nothing leg and says so. The GC refuses with exit 2 while a `cargo`/`rustc`
      process runs: a PRECONDITION violation, not a FAIL -- stop the dev env, re-run once, record
      both attempts.

- [ ] F-3 (R-4a) Every live target dir is enumerated with its OWN bytes.
      The SAME canonical dry-run receipt as F-2 -- one run supplies both rows; do NOT re-run
      (G-446).
      EXPECTED: `DIR_COUNT=2`, whose normalised paths are exactly
      `apps/tauri/src-tauri/target` and `.opencode/state/cargo-target`, each with its own
      `candidates` and `reclaimableBytes`. `rule=fingerprint-intersection`, `mode=dry-run`.
      IF the two-target-dir spike records a COLLAPSE, the expected value becomes 1 entry PLUS the
      spike naming the constraint that changed -- state which branch the round took.
      EDGE / CONTROL: `DIR_COUNT=1` while the spike records NO COLLAPSE is FAIL -- the second known
      path is then absent from the receipt (the default `-TargetDir` was configured to one dir).
      Quote the entry count and each path. `.cargo/config.toml` is gitignored and machine-local;
      on a host without it the default must still resolve both dirs from the documented layout,
      and a receipt naming a THIRD path is FAIL -- the tool invented a directory.

- [ ] F-4 (R-4b) Destruction only under the explicit apply flag; in-use artifacts are reported,
      not forced.
      F-1's `-SelfTest` apply leg (control (d)) -- the ONLY sanctioned apply run in the round.
      EXPECTED: `deletedFiles`, `deletedBytes` and `skippedInUseCount` are present and numeric. The
      fixture's held-open stale file appears in `skippedInUse` with its `bytes` and SURVIVES on
      disk. Control (g) shows `-Apply` refusing with exit 2 while a build is in progress.
      EDGE / CONTROL: the on-disk existence read is a DIFFERENT observation from the receipt's own
      list, so a force-delete path shows the file gone AND `skippedInUse` empty. Defect-world: the
      held-open file is deleted (control (d) fails). A real `-Apply` against the LIVE dirs is the
      ORCHESTRATOR's cleanup action, never a testing step -- the round's evidence for the apply
      SHAPE is this fixture leg, and the orchestrator's cleanup receipt is the POST-testing
      confirmation. State that plainly rather than sending the tester to hunt a receipt that
      cannot exist yet (G-538).

- [ ] F-5 (R-4c) The orchestrator's cleanup step invokes BOTH tools, root-relative.
      `SUITE(build-output-gc/scripts/probe-step13.ps1)` over
      `docs/agentic-pipeline/playbooks/orchestrator.md`.
      EXPECTED: `ANCHOR_HITS` above 0 for `13. **Cleanup` (non-vacuity -- a missing anchor is an
      INSTRUMENT FAILURE, not a PASS). `GC_HITS=1` naming
      `powershell -NoProfile -File .opencode/scripts/build-output-gc.ps1 -Apply`. `GUARD_HITS=1`
      naming `powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1` with
      `GUARD_WITH_APPLY=0`. `NON_BLOCKER_HITS` above 0 (the guard's exit code is recorded, never a
      blocker). Quote `EXAMINED_LINES` and each hit line with its number.
      EDGE / CONTROL: either invocation absent is the defect-world reading -- the tools exist and
      nothing runs them, so AC-4's "SHALL be invoked" is unmet. A guard line carrying `-Apply` is
      FAIL. The spelling must be ROOT-RELATIVE from the repo root: a grant matches the exact
      command STRING, so a worktree-relative or absolute spelling is DENIED at execution. Quote
      the line verbatim.

- [ ] F-6 (Part D, R-D1) The two-target-dir finding is recorded, and its numbers are a RUN's, not
      an author's.
      `read research/spikes/3357-two-target-dirs.md` (committed, non-consumed -- G-415) plus the
      canonical GC dry-run receipt it must quote.
      EXPECTED: the spike records BOTH dir sizes, the mapped `ggml-base.dll` path of a live
      `fredo.exe` when one is running (or the explicit statement that none was running), the NOT
      COLLAPSED (or COLLAPSED) finding, and the pinning constraint. Every byte figure it states
      matches the receipt's `dirs[].path` / `reclaimableBytes` for the same two dirs.
      EDGE / CONTROL: the file absent is the defect-world reading (the investigation was skipped).
      A size with no receipt behind it is a hand-authored record (G-511). A finding CONTRADICTING
      F-3's entry count (2 entries versus a claimed collapse) is FAIL. The control is the receipt,
      a DIFFERENT artifact from the prose. Part D changes no default: a spike that also edits the
      GC's `-TargetDir` default is a scope violation and F-6 of `cargo-dev-profile` catches it.

---

## Non-functional checks (this suite's share)

- [ ] N-1 (NFR-2, NFR-3, NFR-6) Both new scripts are ASCII, PS 5.1-parseable, write-free (guard) and
      free of elevation/network/`Add-Type`.
      `SUITE(build-output-gc/scripts/probe-script-static.ps1 -Script
      .opencode/scripts/disk-space-guard.ps1)` and the same with `-Script
      .opencode/scripts/build-output-gc.ps1`.
      EXPECTED: `PARSE_ERRORS=0` on both, `NON_ASCII_IN_QUOTED_REGION=0` on both. The GUARD run
      reports `WRITE_COMMAND_HITS=0` and `FILE_WRITE_HITS=0`. The GC run is the POSITIVE CONTROL
      and must report a NON-ZERO write census -- the SUM of `WRITE_COMMAND_HITS` and
      `FILE_WRITE_HITS` (a deletion may be spelled as a cmdlet or as a `System.IO` static member,
      so the control is satisfied by EITHER census firing).
      EDGE / CONTROL: a clean guard census from a control that has never been shown to find a write
      is "not yet shown to discriminate", never PASS (NFR-6). Both scripts are inside the harness
      ASCII universe by construction (they live under `.opencode/scripts`), so the harness's own
      `scanned N script(s)` line is the second receipt -- quote it and check N is at or above the
      guard's floor.
      **The harness takes a RUN LOCK:** a refused run naming a live holder is a precondition
      violation -- record the holder and wait, never delete the lock. Sequence it AFTER the build
      rows.

- [ ] N-2 (NFR-4) The GC is idempotent.
      TWO dry runs back to back with no build between them, separate from the canonical receipt
      run (a dry run writes only its own receipt, so repeating it cannot invalidate F-2/F-3's
      reading).
      EXPECTED: `TOTAL candidates` and `TOTAL reclaimableBytes` are IDENTICAL across the two;
      `deletedFiles` 0 both times.
      EDGE / CONTROL: a second run proposing a different set means the rule consumes its own input.
      A concurrent build during the pair produces a differing figure -- that is Dev A's build, not
      non-determinism; verify with the build-in-progress refusal (F-1 control (g)) before calling
      it a finding.

- [ ] N-3 (NFR-5) The GC is safe on the SHARED (cross-worktree) target dirs.
      F-1's control (d) plus control (g).
      EXPECTED: the held-open file is skipped and reported; `-Apply` refuses with exit 2 while
      `cargo`/`rustc` runs.
      EDGE / CONTROL: the held file deleted or forced, or `-Apply` proceeding during a build, is
      FAIL. The target dirs are shared by every worktree, so the fingerprint intersection and the
      in-use skip are what make a global GC safe.

# build-output-gc regression tests

The "must not change" baseline for the build-output GC (#3357, Part B). Receipts are the GC's own
self-test, its dry-run receipt, the playbook text, the harness run, and the round's diff.

- [ ] R-1 The GC never touches `build/`, `.fingerprint/`, or root-level hardlinks.
      `RC("powershell -NoProfile -File .opencode/scripts/build-output-gc.ps1 -SelfTest")` -- read
      the candidate accounting -- plus the canonical dry-run receipt.
      EXPECTED: candidates are drawn from `deps/` and `incremental/` ONLY; no `build/` path, no
      `.fingerprint/` path, and no root-level artifact appears in `candidates` or in the
      `incrementalBytes` accounting.
      EDGE: `build/` is the llama OUT_DIR/CMake tree. Deleting into it would force a ~30 min
      reconfigure, which is exactly the cost the GC exists to avoid paying repeatedly.

- [ ] R-2 Classification never reads mtime.
      `read` `.opencode/scripts/build-output-gc.ps1` and confirm the classifier's inputs are the
      `deps/` unit-hash stem and the `.fingerprint/` directory set only; F-1's control (c) is the
      executable form.
      EXPECTED: no mtime/`LastWriteTime`/`CreationTime` read participates in candidate selection,
      and control (c) passes with the inverted-mtime fixture.
      EDGE: an age rule is the specific defect the fixture is built to catch -- an mtime rule
      proposes the LIVE artifact and spares the ORPHAN.

- [ ] R-3 No deletion without `-Apply`.
      F-1's control (e): the real entry path driven as a child process with NO mode flag, asserting
      `MODE=dry-run`, `deletedFiles=0`, and the stale file still present.
      EXPECTED: default mode deletes nothing; control (h) refuses a conflicting `-DryRun`/`-Apply`
      with exit 2.
      EDGE: a control that asserts the PARAMETER rather than the DEFAULT passes a flipped default
      -- that was a real gap found by mutation testing. The child-process form is what makes it a
      control.

- [ ] R-4 No process is killed, and an in-use file is never forced.
      F-1's control (d) plus a `read` of the script for any process-termination call.
      EXPECTED: the held-open stale file is reported in `skippedInUse` with its bytes and survives
      on disk; the script carries no `Stop-Process`/`Kill` path.
      EDGE: the GC runs against dirs a running `fredo.exe` may hold mapped
      (`target\debug\ggml-base.dll`, `os error 32`). A kill path would terminate the human's dev
      instance.

- [ ] R-5 The GC's default target dirs are not silently narrowed.
      F-3's `DIR_COUNT` plus `read` of the script's default resolution.
      EXPECTED: 2 entries by default (both live dirs), and the resolution does not hardcode one.
      EDGE: the plan's Part D deliberately collapses NOTHING. A spec that also narrowed the default
      would turn AC-4's enumeration row green while covering half the disk -- the F-6 file-set row
      in `cargo-dev-profile` is the cross-check.

- [ ] R-6 The harness is green and the two new scripts are in its census.
      `powershell -File .opencode/scripts/test-scripts.ps1`.
      EXPECTED: exit 0, the total INCREMENTS relative to the pre-spec baseline (the `$scripts`
      census gains both new files), and the non-ASCII-inside-a-quoted-string pin stays green.
      EDGE: a total that holds while a new script is missing from the census does not drop -- it
      fails to increment, which is the silent shape. The run takes the RUN LOCK: a refusal naming
      a live holder is a precondition, not a failure.

- [ ] R-7 The pipeline machine gains no GC call.
      The `disk-space-guard` suite's `probe-machine-refs.ps1` covers the guard; this row's
      counterpart is the same tree for the GC.
      EXPECTED: `.opencode/scripts/pipeline/src/` carries no reference to the GC script either, so
      the machine's transitions are unchanged by this spec.
      EDGE: the GC is invoked by the ORCHESTRATOR's playbook step, never by machine code -- a
      machine call would make a transition depend on disk state.

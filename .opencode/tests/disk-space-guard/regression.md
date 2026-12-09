# disk-space-guard regression tests

The "must not change" baseline for the disk-space guard (#3357, Part C). Receipts are the guard's
own self-test, the committed probe, the harness run, and the round's diff.

- [ ] R-1 No state-machine transition, gate or `close-issue` consults the guard.
      `SUITE(disk-space-guard/scripts/probe-machine-refs.ps1)` -- `HIT_COUNT=0` over a non-empty
      universe, with `CROSS_CHECK_HITS` above 0.
      EDGE: this is the AC's own non-gating clause in executable form. A hit means a spec's
      `done`/`canceled` could be withheld on disk state, which the plan forbids and the
      `test-scripts.ps1` pin checks.

- [ ] R-2 The guard writes nothing, ever.
      `SUITE(build-output-gc/scripts/probe-script-static.ps1 -Script
      .opencode/scripts/disk-space-guard.ps1)`.
      EXPECTED: `WRITE_COMMAND_HITS=0`, `FILE_WRITE_HITS=0`, with the GC as the positive control.
      EDGE: `-Json` writes to STDOUT, never a file. A guard that wrote a receipt file would make
      the "report-only" claim untrue, and the AC's read-only contract would be broken even if the
      file were harmless.

- [ ] R-3 The threshold defaults and precedence do not drift.
      F-3's `-SelfTest` legs 4-6.
      EXPECTED: `thresholdGb=15 thresholdSource=default` with no argument; `7 / environment` under
      `FREDO_DISK_MIN_FREE_GB=7`; `3 / explicit` when `-MinFreeGb 3` is also passed (explicit wins
      over environment).
      EDGE: the plan's guard contract fixes default 15 GiB, environment override, explicit wins.
      A precedence inversion would silently ignore the operator's explicit choice.

- [ ] R-4 An unrecognised argument is refused, never silently ignored.
      F-3's `-SelfTest` leg 7.
      EXPECTED: exit 2.
      EDGE: a silently dropped argument is "a green that names no measurement" -- the
      `check-ports-seam.ps1` precedent the plan adopts. This leg also protects against a
      `[string[]]` parameter silently receiving only its first comma-joined token.

- [ ] R-5 The guard is in the harness's ASCII census.
      `powershell -File .opencode/scripts/test-scripts.ps1`.
      EXPECTED: exit 0, the total INCREMENTS relative to the pre-spec baseline, and the
      non-ASCII-inside-a-quoted-string pin stays green.
      EDGE: a total that holds while the new script is missing from the `$scripts` census does not
      drop -- it fails to increment. The run takes the RUN LOCK: a refusal naming a live holder is
      a precondition, not a failure.

- [ ] R-6 The cleanup phase's real run changes nothing on disk.
      Read the orchestrator's `final-status.md` for the cleanup-phase guard receipt (recorded
      POST-testing).
      EXPECTED: the guard's receipt and exit code are recorded, and the phase proceeded regardless
      of the exit code -- a below-threshold exit is a WARNING, never a blocker.
      EDGE: this is a post-testing record, so in-testing the row is satisfied by N-3's textual
      receipt plus F-3's exit-code legs; state which you had (G-538 honest form). If
      `final-status.md` is not yet written, record the row as pending rather than PASS.

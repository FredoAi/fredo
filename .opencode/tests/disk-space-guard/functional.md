# disk-space-guard functional tests

Durable suite for the disk-space guard (#3357, AC-5): a READ-ONLY threshold check that names the
numbers above and below threshold, exits non-zero below it, distinguishes an unmeasurable volume
from a below-threshold reading, and is consulted by NOTHING in the pipeline machine -- so no spec's
ability to reach `done` / `canceled` depends on a disk reading.

Every receipt is static: the guard's own `-SelfTest` output, its two JSON receipts, the committed
probes under `scripts/`, and the harness run. No app, webview or telemetry surface exists for this
slice (see the plan's single verification-policy line; it is not restated here).

## Levers and the Tester's grants

- `RC("X")` = `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "X"`.
- `SUITE(x)` = `RC("powershell -NoProfile -File .opencode/tests/x")`.
- **`disk-space-guard.ps1` is in NO role's allowlist today.** Reach it ONLY through `RC(...)`. A
  direct invocation from the tester is a SANDBOX EVENT -- record it as a tool-access gap; it is
  never a product FAIL.
- `Get-Item` / `Select-String` are NOT tester shell patterns, so the machine-reference scan lives
  in the committed probe.

## The probes, and what each one refuses to say

Each probe prints a NAMED INSTRUMENT FAILURE (exit 2) distinctly from a subject reading (exit 0).
**A probe that exits 2 makes its row UNVERIFIED, never PASS and never FAIL.**

---

- [ ] F-1 (R-5a) Below threshold: exits non-zero and NAMES the numbers.
      `RC("powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1 -MinFreeGb 999999 -Json")`.
      EXPECTED: `EXITCODE=1`. The receipt carries `measured: true`, `freeBytes` above 0,
      `thresholdGb: 999999`, `thresholdSource: "explicit"`, `belowThreshold: true`, and
      `largestDirs` with at least 1 entry, each carrying `path` plus `bytes`.
      EDGE / CONTROL: `-MinFreeGb 999999` is a deliberately IMPOSSIBLE threshold, so this row does
      not depend on the host's real free space and must NOT be read as a claim about disk pressure
      today. Exit 0 can then only mean the comparison is not wired. `freeBytes` must be printed
      and above 0 -- a blank or zero free-bytes reading is a FAILED INSTRUMENT, not a pass (two
      empty readings are equal).

- [ ] F-2 (R-5b) At or above threshold: exits zero, printing the SAME numbers.
      `RC("powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1 -MinFreeGb 0 -Json")`
      -- same script, same volume, same dirs, seconds later.
      EXPECTED: `EXITCODE=0`. `belowThreshold: false`, `freeBytes` present and above 0,
      `thresholdGb: 0`, `thresholdSource: "explicit"`, `largestDirs` populated.
      EDGE / CONTROL: because both runs share the measurement and differ ONLY in the threshold, a
      differing verdict can only come from the COMPARISON (G-520). The row therefore does NOT
      assert byte-equality of `freeBytes` across the two runs -- a live free-space number moves
      between acquisitions and over-specifying it would redden a correct tool. Record both
      `freeBytes` values and the elapsed gap so the reading is attributable. No other
      disk-writing leg may run between the two invocations.

- [ ] F-3 (R-5c) An unmeasurable volume is NOT MEASURED, never a silent pass -- three distinct
      verdicts.
      `RC("powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1 -SelfTest")`.
      EXPECTED: exit 0 with `SELFTEST: PASS (all 7 controls passed)` and a printed line per leg
      showing exit 0 at `-MinFreeGb 0`, exit 1 at `-MinFreeGb 999999` with the SAME numbers
      (`sameDirsNumbersAsLeg1=True`), and exit 2 on an unmeasurable volume with `measured=False`,
      an EMPTY `freeBytes` and a named reason. Legs 4-6 prove the threshold SOURCE contract
      (`default` 15 / `environment` / `explicit` wins); leg 7 proves an unbound argument refuses
      with 2.
      EDGE / CONTROL: exit 2 must be distinguishable from exit 1 -- a tool returning 1 for both
      cannot be read as either, and the three-line receipt is what shows the split. The row binds
      the committed `-SelfTest` rather than a hand-invented `-Volume` value because the accepted
      value domain of `-Volume` is not re-derivable from the plan text (G-460). If `-Volume` can
      accept a bogus value, STRENGTHEN the row with a direct
      `RC("powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1 -Volume Q -Json")`
      run and record its `EXITCODE=2`; a disclosed substitution is acceptable, a silent one is not.
      Defect-world: exit 0 with zero or blank numbers (a failed measurement folding into success).

- [ ] F-4 (R-5d) Nothing in the pipeline machine consults the guard.
      `SUITE(disk-space-guard/scripts/probe-machine-refs.ps1)`, whose roots are
      `.opencode/scripts/pipeline/src/` ONLY and whose tokens are CONSTRUCTED at run time so the
      probe cannot hit itself (G-431).
      EXPECTED: `EXAMINED_FILES` above 0, `HIT_COUNT=0`, and the cross-check
      `CROSS_CHECK_HITS` above 0 for the token `prune` over the same roots.
      EDGE / CONTROL: `HIT_COUNT` above 0 is the defect-world reading -- a transition or
      `close-issue` gained a guard call, making `done`/`canceled` conditional on disk state.
      `EXAMINED_FILES=0` is an instrument failure, never a pass. `CROSS_CHECK_HITS=0` means the
      probe is misaimed, so its zero says nothing. This plan's own prose and this suite both spell
      the tool's name, which is exactly why the roots are product source only.

---

## Non-functional checks (this suite's share)

- [ ] N-1 (NFR-6) The guard is READ-ONLY.
      `SUITE(build-output-gc/scripts/probe-script-static.ps1 -Script
      .opencode/scripts/disk-space-guard.ps1)` for the guard, and the same with `-Script
      .opencode/scripts/build-output-gc.ps1` as the CONTROL.
      EXPECTED: `WRITE_COMMAND_HITS=0` and `FILE_WRITE_HITS=0` on the guard. The control run over
      the GC MUST report a NON-ZERO write census (the sum of `WRITE_COMMAND_HITS` and
      `FILE_WRITE_HITS`), proving the census can see a write.
      EDGE / CONTROL: a clean census from an unexercised control is "not yet shown to
      discriminate", never PASS. The token set is
      `Remove-Item` / `Set-Content` / `New-Item` / `Out-File` / `File::Write` (plus the wider
      write-cmdlet family) -- the AST command census is the primary reading, so a mention in a
      comment is correctly not a hit. `ELEVATION_NETWORK_HITS` is reported SEPARATELY and is not a
      write reading; `INFO_OTHER_HITS` (`Start-Process`, `New-Object`, `Get-Process`) is
      informational only, because the GC legitimately uses process APIs and a census that
      reddened on them would fail a correct script.

- [ ] N-2 (NFR-2, NFR-3) The guard is ASCII-only, PS 5.1-parseable, and free of elevation, network
      and `Add-Type`.
      The same `probe-script-static.ps1` run as N-1.
      EXPECTED: `PARSE_ERRORS=0`, `NON_ASCII_IN_QUOTED_REGION=0`, `ELEVATION_NETWORK_HITS=0`.
      EDGE: the guard is inside the harness ASCII universe by construction (it lives under
      `.opencode/scripts`), so the harness's `scanned N script(s)` line is the second receipt --
      quote it and check N is at or above the guard's floor (a clean bill over a collapsed
      universe covers nothing). The harness takes a RUN LOCK; a refusal naming a live holder is a
      precondition, not a failure.

- [ ] N-3 (R-5's non-gating clause, textual half) The cleanup step records the guard's reading and
      never enforces it.
      F-5 of `build-output-gc` (`probe-step13.ps1`) prints `NON_BLOCKER_HITS`; read the matching
      line in `docs/agentic-pipeline/playbooks/orchestrator.md`.
      EXPECTED: the sentence stating the guard's exit code is recorded in `final-status.md` and is
      never a blocker is PRESENT, and the guard's invocation line carries no `-Apply`.
      EDGE / CONTROL: the missing sentence is the defect-world reading for AC-5's non-gating
      clause -- a guard whose exit code nobody records is a tool that runs and is ignored, and a
      guard whose exit code IS enforced would trap a spec.

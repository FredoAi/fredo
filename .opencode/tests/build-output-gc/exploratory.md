# build-output-gc exploratory probes

Unscripted probes for the Tester. A confirmed finding is promoted to `functional.md` as a new `F-`
case (keep the origin note); it is never fixed by editing a probe.

- Probe `-SelfTest` on a SCRATCH COPY of the script with the fingerprint rule replaced by an mtime
  rule. Does control (c) redden with the live artifact proposed instead of the orphan? A mutant
  that survives means the model control is not discriminating. Record the mutant's path under
  `.opencode/tmp/3357/` -- never edit the shipped script.
- Probe `-SelfTest` on a scratch copy with the default mode flipped to apply. Does control (e)
  redden? If it survives, control (e) is asserting a parameter rather than the default.
- Probe `-SelfTest` on a scratch copy that ignores the in-use check. Does control (d) redden with
  `skippedInUse=0`?
- Probe `probe-receipt.ps1` against a hand-edited copy of the receipt with `mode` changed to
  `dryRun` (the plan's spelling) and with `dirs` emptied. Does the probe report the mode VERBATIM
  and refuse the empty dirs? A probe that normalises the spelling hides the artifact/prose
  divergence.
- Probe a target dir with NO `.fingerprint/` entries at all (a freshly cleaned dir). Does the GC
  refuse with exit 2 (`liveSetNonEmpty: false`) rather than classifying everything stale? This is
  the fail-closed leg on a real tree rather than a fixture.
- Probe the `noUnitHash` remainder: files under `deps/` that carry no `<crate>-<16hex>` unit hash
  (incremental object files such as `fredo.0ev3vp9wvufidutiwq1t8c943.0t4urwu.rcgu.o`). Confirm
  they are never candidates, and record how many the real tree carries.
- Probe the "third path" edge from F-3: run the GC from a WORKTREE (`.worktrees/<N>`) rather than
  the repo root. What does the default `-TargetDir` resolve to there? A worktree-relative default
  measures a nonexistent dir and reports 0 bytes -- record it, and say whether F-3's
  `DIR_COUNT=2` reading could be satisfied by two empty dirs (G-469's empty-pair hazard).
- Probe `probe-step13.ps1` against a scratch copy of the playbook with the GC invocation line
  deleted. Does `GC_HITS` read 0 while `ANCHOR_HITS` stays above 0? That pair is what makes F-5's
  zero a statement about the subject rather than a misaimed search.

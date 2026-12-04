# Machine landing regression tests

The "must not change" baseline for the machine-tooling maintenance surface (Spec #3336). The
retirement here is the `--admin` **force-merge** on `maint-pr`; the widening is the scoped staging
of `land-machine-pr`. Everything else is preserved (AC5).

**Oracle:** `.opencode/scripts/test-scripts.ps1` (offline, `FREDO_MOCK_GH=1`).

---

- [ ] R-1 The `maint-pr` success verdict stays **state-based**: a merge command that errors but
  leaves the PR `MERGED` still records success (`merge_cmd_error:true`); an unmerged/closed PR
  still ERRORS (`await_maint_pr_merged` remains the verdict source).
- [ ] R-2 The waiver path is untouched: `maint-pr-waive` still refuses a non-empty product-doc
  diff by name, still records `maint-pr.waived` (`waived:true`, `merged:false`), still single-use.
- [ ] R-3 Reconciliation / NO-OP unchanged: nothing-to-commit + a merged `maint/<N>` PR records
  `maint-pr` (`merged:true`, `reconciled:true`); genuinely nothing → NO-OP with no event.
- [ ] R-4 Closed-world discipline unchanged: `maint-pr` still refuses an undeclared, foreign,
  or unattributed dirty path by name; tip/byte attribution, content-loss refusal, and the
  root-lease release are untouched.
- [ ] R-5 Surface composition unchanged: `research/spikes` stays on the SPEC surface and OFF the
  machine surface (`MACHINE_SURFACE_EXCLUSIONS`); `.opencode/tests` stays ON the machine surface.
- [ ] R-6 `land-machine-pr`'s `REQUIRED_LEGS` stays unconditional; the machine ledger
  (`machine-landings.jsonl`) remains the record destination (never a per-issue log).

## Overlapping prior suites

- [`.opencode/tests/pipeline-hygiene/`](../pipeline-hygiene/) — the seam guard and pipeline-machine
  rows (the #3200 ports refactor and the #3304 planning-exit gate). Its `regression.md` overlaps
  the state machine surface this spec touches.
- [`.opencode/tests/pipeline/`](../pipeline/) — the `--action help` actor-gate baseline
  (`3202-action-help-baseline.txt`), which names `maint-pr` / `land-machine-pr`.

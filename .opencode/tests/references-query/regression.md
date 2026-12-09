# references-query regression tests

The "must not change" baseline for the M15 retrieval slice (#3351). Receipts are the spec PR diff,
the harness run, and a `read`. No app/webview/telemetry surface applies.

- [ ] R-1 The store is never written. `git diff --name-only` between the baseline commit and the
      spec PR head names no `docs/agentic-pipeline/playbooks/references.md`. Expected: absent, so
      the store is byte-identical. Edge: the tool is read-only by contract -- a `Set-Content`,
      `Out-File` or `Add-Content` in `references-query.ps1` is a FAIL even if the store is
      untouched at test time (`read` the script for them).

- [ ] R-2 The write-ledger citations stay byte-identical. None of `retro-analysis/SKILL.md`,
      `pipeline-state/SKILL.md`, `state-machine.md`, `pipeline.md`,
      `templates/Pipeline-improvement-comment-template.md`, `doc-sync/SKILL.md` appears in the
      diff. Expected: absent. Edge: these describe WRITING a record; converting one into a read
      route would break the Curator, so their appearance is a regression, not an improvement.

- [ ] R-3 The harness does not regress. `powershell -File .opencode/scripts/test-scripts.ps1`
      exits 0, the reported total is at least 348, the total INCREMENTS relative to the baseline
      (the `$scripts` census entry for `references-query.ps1` is present), and the
      non-ASCII-inside-a-quoted-string pin stays green. Expected: all four. Edge: a total that
      holds at exactly 348 while the new script is missing from the census is the named failure
      mode -- it does not drop, it fails to increment.

- [ ] R-4 The pins stay offline and side-effect free. The M15 pin section spawns no `gh` and no
      `git` (`read` the pin section), and the harness run creates no real GitHub issue, PR or
      branch. Expected: none. Edge: the harness runs against the mock store, so a pin that reaches
      the network would hang or fail for the wrong reason.

- [ ] R-5 No existing grant is removed. `read` `opencode.json` and confirm every agent still
      carries the ordered rule set with a `skill:*` deny and a `shell:*` deny, and that the 11
      identities gained the `references-query` allows WITHOUT any pre-existing rule being deleted.
      Expected: the wildcard denies are present for all 11 and for every other agent. Edge: P12's
      scratch-copy control is the executable form of this check -- if deleting one member's allow
      does not resolve to deny, the wildcard was weakened.

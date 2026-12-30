# spike-profile — Regression

> "Must NOT change" baseline for the spike run profile (#3541, slice B). The slice adds a `profile`
> dimension to the existing pipeline state machine: `.opencode/pipeline.json` (a `profiles` object),
> the pipeline crate (`.opencode/scripts/pipeline/src/**`), the pipeline docs and playbooks, and the
> harness pins. It must touch no product code, no `apps/**` path, no `opencode.json` permission rule,
> no new script, and no second phase model, event log or audit gate.
>
> **Read-base for every literal: the tested tip** (`spec/3541` head). Run this file alongside
> `.opencode/tests/planning-census/`, `.opencode/tests/pipeline-hygiene/`,
> `.opencode/tests/pipeline-kpis/`, `.opencode/tests/family-inheritance/`,
> `.opencode/tests/playbook-trim/` and `.opencode/tests/source-trust/`.
>
> Run from the repo root, ONE command per line. Script runs go through the granted wrapper:
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/<check>.ps1"`.

## Invariants (must NOT change)

- [ ] **R-1 (the standard-profile context block stays unchanged).** Run
      `rust-script .opencode/scripts/pipeline-state.rs --issue 3541 --agent tester` and the same
      command with `--raw` appended. **Expected:** no `Profile`-prefixed line in the human block and
      no `profile` / `profile_*` key in the JSON; quote the block's first lines and the JSON key
      list. **FAILS IF:** any `Profile` line or `profile` key appears. **Edge:** this is the control
      for F-1/F-2 — the spike fixture carries the lines, the standard issue carries none.
      **Defect world:** profile lines emitted unconditionally read `Profile: spike` here.

- [ ] **R-2 (the issue-type map and `--issue-type` validation are unchanged).** Read
      `.opencode/pipeline.json` `issue_types` and quote it; then run
      `powershell -File .opencode/scripts/test-scripts.ps1` and quote the `split-policy gate control:
      create-issue is PO-only (orchestrator refused, PO admitted, close-issue generic)` line.
      **Expected:** `issue_types` is still exactly `feature`, `bug`, `task` with their native
      `Feature`/`Bug`/`Task` and `start_phase` `backlog`; the pin reads PASS. **FAILS IF:** a fourth
      issue type appears (the spike profile is a `profile` attribute, never an issue type) or the
      pin FAILs. **Edge:** `--issue-type` stays validated against this map; a profile is never a
      label either (`pipeline.json` `labels` unchanged).

- [ ] **R-3 (no permission edit; expert roles keep no git verb).** Run
      `git diff --name-only origin/main HEAD -- opencode.json` (expected: empty output, exit 0) and
      `git diff --name-only origin/main HEAD -- AGENTS.md` (expected: empty). Quote the ST-5
      expert-permission pin's PASS line. **FAILS IF:** `opencode.json` or `AGENTS.md` appears in the
      diff, or the pin FAILs (an expert role gaining a git verb or an extra allow). **Edge:** the
      `developer` role keeps `edit: *` and `git push origin HEAD:spec/*`; the author/publisher split
      needs no new grant.

- [ ] **R-4 (no product code, no `apps/**`, no Cargo dependency change, no new script).** Run
      `git diff --name-only origin/main HEAD -- apps` (expected: empty output, exit 0) and
      `git diff --name-only origin/main HEAD -- .opencode/scripts/pipeline/Cargo.toml` (expected:
      empty). List the changed paths under `.opencode/scripts/` and confirm the set is exactly the
      scheduled files (`test-scripts.ps1`, `check-playbook-ceilings.ps1`, and the pipeline crate's
      `src/**` files) plus the new `src/commands/spike_decide.rs` and `pipeline.json`. **FAILS IF:**
      an `apps/**` path, a `Cargo.toml` dependency line, or a new script outside the declared set
      appears. **Edge:** the machine stays dependency-free; `docs/agentic-pipeline/**` prose and the
      playbooks are scheduled edits, not product code.

- [ ] **R-5 (the eight-phase model, the transitions map, the event log and the audit gate are
      unchanged).** Read `.opencode/pipeline.json` `phases` and `transitions` and quote them; run
      `rust-script .opencode/scripts/pipeline-state.rs --action help` and quote the action table's
      action names. **Expected:** `phases` still holds the same eight phase keys in order with the
      same `order`/`exit_guard`/`owner`; `transitions` carries the same twelve edges; the event log
      stays `.opencode/state/issues/<N>.jsonl`; the action set is the fork-tip set plus exactly ONE
      new action (`spike-decide`). **FAILS IF:** a phase is added, removed or reordered, a
      transition edge changes, a second event log or audit gate appears, or the action set differs
      by more than `spike-decide`. **Edge:** `project.status_by_phase` is unchanged.

- [ ] **R-6 (the playbook budget and content pins stay green).** Run the wrapper around
      `check-playbook-ceilings.ps1` (expected: `RESULT: WITHIN CEILINGS (n=11)`, `EXITCODE=0`) and
      the wrapper around
      `check-playbook-duplication.ps1 -Baseline research/spikes/3406-playbook-trim/baseline.txt`
      (expected: `hits=N new=0`, `RESULT: CLEAN (... new=0)`), then run
      `powershell -File .opencode/scripts/test-scripts.ps1` and quote the PASS lines
      `trim-loss: heading-and-id-census (P1+P2, closed scope table)`,
      `split-policy pin: playbook clauses (31) present in the served playbooks` and
      `references-query P14: playbook References route (last line, <=130 chars, negative control)`.
      **FAILS IF:** the ceilings result reads GROWN, `new` is above 0, or any named pin FAILs.
      **Edge:** the RATCHET rows (`ui-ux-expert.md`, `product-owner.md`) are re-cut with their
      `$MeasuredAt` stamp in the same landing; TARGET rows are trimmed within their ceiling.

- [ ] **R-7 (slice A's standard is read, not rewritten).** Run
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/source-trust-standard.md docs/agentic-pipeline/templates/research-record-template.md research/spikes/README.md`
      and the control
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/pipeline.md` (expected:
      non-empty — the instrument reads the diff). **Expected:** the first command prints nothing
      (exit 0); the control prints the path. **FAILS IF:** any slice-A path appears in the diff or
      the control reads empty. **Edge:** slice B applies the standard; it does not amend it.

- [ ] **R-8 (existing harness pins are not relaxed; only the standing environment case may read
      Failed).** Run `powershell -File .opencode/scripts/test-scripts.ps1` and quote the four
      summary lines. **Expected:** `Failed:` names at most the single standing environment case
      `ui-composition: -SelfTest passes all nine controls` (`pnpm` not on the harness child's PATH);
      `Total:` equals the fork-tip `Total:` (recorded at planning: 547) plus the pin count ST-5
      declares; `Passed:` = `Total:` minus `Failed:`. **FAILS IF:** any other case appears in the
      Failed list, or an existing pin was deleted or weakened to make the run green. **Edge:** a
      fixture artefact left planted would dirty the tree — run `git status --short` after the
      harness and expect no new `research/spikes/<fixture-id>` path.

## Overlapping suites to run alongside

- `.opencode/tests/planning-census/` — the planning-exit census and its composed child gates.
- `.opencode/tests/pipeline-hygiene/` — the gate wrappers and the harness.
- `.opencode/tests/pipeline-kpis/` — `ACTION_SPECS` / `OUTCOME_EVENT_MAP` pairing.
- `.opencode/tests/family-inheritance/` — the sibling planning-exit arm and batched improvement pass.
- `.opencode/tests/playbook-trim/` — the byte-ceiling and duplication ratchet.
- `.opencode/tests/source-trust/` — slice A's standard, the artefact shape the spike gate reads.

## Pre-change readings (for discrimination, not receipts)

At the fork tip there is no `profiles` key in `.opencode/pipeline.json`, no `spike-decide` action row
in `--action help`, no `Profile` line in the context block, and no `spike-profile` pin family in the
harness. R-1, R-2, R-5 and R-7 are green today and must stay green; R-3, R-4 and R-6 are green
today and must stay green after the scheduled edits; R-8 pins the relational total. A FAIL on any
invariant is a regression, not a criterion unproven.

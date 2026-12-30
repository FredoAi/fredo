# Concurrency-policy regression tests

The "must not change" baseline for #3549. **Verification policy: `static`.** Read base: the
pre-change base `6751d2de`, judged at the spec-branch tip.

These are the pre-existing committed guards and committed rules this docs-only slice can
break BY ACCIDENT. A red here is a regression in this round, not a new finding.

- [ ] R-1 The committed root-lease rule is not rewritten (G-506, out of scope by the issue
  body). `docs/agentic-pipeline/reference/orchestrator-guidance.md` SEC 6 root-lease
  paragraph (base lines 428-432: "align-root acquires the root lease; a second spec's align
  that would move the root is refused naming the holder") keeps its text, and the
  `### G-506` record body in `docs/agentic-pipeline/playbooks/references.md` is untouched
  (`git diff --name-only 6751d2de HEAD -- docs/agentic-pipeline/playbooks/references.md`
  prints nothing). **Why it can break here:** a pointer added to SEC 6 / SEC 11 is a tempting
  place to "tidy" the surrounding paragraph. A `+` pointer line is expected; a `-` line in
  the root-lease paragraph is the regression.

- [ ] R-2 The duplication predicate's own controls stay at their full counts.
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File
  .opencode/scripts/check-playbook-duplication.ps1 -SelfTest"` prints `RESULT: CLEAN (10
  controls)` and `EXITCODE=0`; and its delta run stays `new=0` exit 0 against
  `research/spikes/3406-playbook-trim/baseline.txt`. **Reddens when:** a control was deleted
  or its printed denominator was edited to match a smaller set.

- [ ] R-3 `docs/agentic-pipeline/state-machine.md`'s `align-root` root-lease contract (base
  line 115) is not rewritten: if the plan's `POINTER` capsule names `state-machine.md`, only
  a pointer line is added - the `align-root` row's root-lease text keeps its contract.
  **Why it can break here:** AC-2 names the state-machine doc as a valid entry point; adding
  a pointer there must not re-word the machine doc.

- [ ] R-4 The harness floor holds. `powershell -File .opencode/scripts/test-scripts.ps1`
  (takes the RUN LOCK - never run it concurrently with another harness run or a build) exits
  0; its `=== Results ===` block prints `Passed:` equal to `Total:`; `Total:` is at or above
  the count read at base `6751d2de` (quote it); and no pin that passed at base is RED.
  **Why it can break here:** the slice edits `docs/agentic-pipeline/**`, which several
  harness pins read as their subject text.

- [ ] R-5 No human-owned file and no engineering rule is touched:
  `git diff --name-only 6751d2de HEAD` lists no `AGENTS.md`, no `opencode.json` and no
  `docs/ENGINEERING_RULES.md`. **Why:** both files are human-owned and the engineering rules
  state it; the issue body's docs-only constraint is absolute.

- [ ] R-6 `.opencode/tmp/queue-lanes.md` stays untracked scratch. It is under `.gitignore:231`
  (`.opencode/tmp/`), so `git diff --name-only 6751d2de HEAD` never lists it, and no
  committed doc cites it as the home of the policy (a committed doc naming an untracked file
  as its source breaks the durability goal the spec exists for). **Reddens when:** the scratch
  file is committed, or `HOME` points a reader at it.

## Overlapping prior suites (run when the surface overlaps)

- `.opencode/tests/playbook-trim/` - owns the 160-character duplication predicate pins
  (`F-16` / `F-17`) and the committed baseline's 89 regions; a doc edit that introduces a new
  shared window reddens there first.
- `.opencode/tests/pipeline-hygiene/` - the pipeline gate suites exercise the harness and
  the doc-surface checks; a broken `docs/agentic-pipeline/**` contract surfaces there.
- `.opencode/tests/planning-census/` - the planning-exit gates read the plan's own QA and
  UI sections; this spec adds no UI surface, so it should be untouched.

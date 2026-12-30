# source-trust-lint — Regression

> "Must NOT change" baseline for the citation/link linter and its grants (#3542, slice C). The slice
> creates the linter script and its skill, edits `opencode.json` (per-agent `permissions` arrays
> ONLY), `docs/agentic-pipeline/permissions.md`, `.opencode/scripts/test-scripts.ps1` (additive
> pins + one literal re-cut) and four `docs/agentic-pipeline/` guidance files. It must touch no
> product code, no governed playbook, no `AGENTS.md`, and must not rewrite the human's dirty
> working-tree `opencode.json`.
>
> **Read-base for every literal: the tested tip** (`spec/3542` head). Run this file alongside
> `.opencode/tests/source-trust/` (slice A's standard, the worked example and the template),
> `.opencode/tests/spike-profile/` (slice B's profile and gate), `.opencode/tests/planning-census/`
> (the planning-exit census), `.opencode/tests/pipeline-hygiene/` (the gates and the harness) and
> `.opencode/tests/references-query/` (the shared-store query route).
>
> **Standing environment fact (not a regression).** The harness reads **564 pins** at the planning
> tip; the ONE known environment failure on this host is
> `ui-composition: -SelfTest passes all nine controls` (`pnpm` is not on the harness child's PATH —
> the G-004 class). At the tested tip `Total:` is 564 plus every pin ST-3 added (at least 568).
> Any OTHER Failed line is a FAIL.

## Invariants (must NOT change)

- [ ] **R-1 (the harness stays green apart from the one known environment case).** Run
      `powershell -File .opencode/scripts/test-scripts.ps1`, quote `Total:`, `Passed:`, and
      `Failed:` / `Skipped:` when printed, and the `Failures:` list. **Expected:** `Failed:` is 1
      and the single listed case is `ui-composition: -SelfTest passes all nine controls`;
      `Total:` is at least 568 (the 564 planning-tip reading plus the four named source-trust pins);
      the harness exits 1 for that one case (a pre-existing env reading, never this slice's) — quote
      `EXITCODE` only if you run it through the wrapper. **FAILS IF:** any OTHER case appears in the
      `Failures:` list (a red pin — including the `spike-profile P17` line if the allow-rule literal
      re-cut was missed, R-9) or `Total:` is below 568 (the pins never landed; QA-13/F-13).
      **Edge:** a `Skipped:` line means the `pipeline.exe` lock reading (Spec #3552) — quote it and
      re-run rather than calling it a pass or a fail.

- [ ] **R-2 (the parser-breaker pin stays PASS).** Run
      `powershell -File .opencode/scripts/test-scripts.ps1` and quote
      `no non-ASCII inside a quoted string in any pipeline script (the parser-breaker)`. **Expected:**
      PASS — the new `.opencode/scripts/check-source-trust.ps1` carries ASCII-only string literals
      (the pin scans every `.ps1`/`.psm1` under `.opencode/scripts/` and `.opencode/skills/`).
      **FAILS IF:** that pin FAILs (a non-ASCII character inside a quoted literal in the new script
      or the new SKILL.md). **Edge:** non-ASCII in COMMENTS is exempt by token kind.

- [ ] **R-3 (the pipeline-checks consumer census stays PASS and unchanged in membership).** Run
      `powershell -File .opencode/scripts/test-scripts.ps1` and quote
      `pipeline-checks scripts reach their documented consumers and no others (a skill entry is not a grant)`.
      **Expected:** PASS — ST-3's grant pin is ADDITIVE and adds no row to that census's script
      table (it asserts the new script's holders in its own pin). **FAILS IF:** the pin FAILs or
      reads a changed cell count for the existing six scripts. **Edge:** the new script's own
      consumer set is asserted by
      `source-trust-lint and websearch grants reach their documented holders and no others`.

- [ ] **R-4 (no governed playbook is edited).** Run
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/playbooks` (expected: empty
      output, exit 0), then the control
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/reference` (expected: prints
      the three guidance paths — the instrument reads the diff). **Expected:** none of the governed
      playbooks appears; the three reference files are the ungoverned expansion homes. **FAILS IF:**
      a playbook path prints, or the control reads empty (a failed instrument). **Edge:** the
      dispatcher-run planning exit reads `RESULT: CLEAN (capsules=4 governed-edits=0 universe=…)`
      from `check-recorded-metric-cochange.ps1`.

- [ ] **R-5 (no product code, `AGENTS.md` untouched).** Run
      `git diff --name-only origin/main HEAD -- apps` and
      `git diff --name-only origin/main HEAD -- AGENTS.md`. **Expected:** both print nothing (exit
      0). **FAILS IF:** any path prints. **Edge:** the `opencode.json` change is limited to the
      per-agent `permissions` arrays — QA-18/F-18 reads that diff.

- [ ] **R-6 (slice A's documents and the two fixtures are NOT edited).** Run
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/source-trust-worked-example.md docs/agentic-pipeline/templates/research-record-template.md research/spikes/3469-settings-design-direction.md research/spikes/README.md`.
      **Expected:** empty output — the worked example is the conforming fixture and the #3469 record
      is the seeded-defect fixture; both are read-only inputs. **FAILS IF:** any of the four paths
      prints. **Edge:** control — `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/source-trust-standard.md`
      prints that path (the standard IS edited by ST-4).

- [ ] **R-7 (the duplication check stays `new=0`).** Run
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-duplication.ps1 -Baseline research/spikes/3406-playbook-trim/baseline.txt"`.
      **Expected:** `EXITCODE=0`, a
      `POPULATION files=… chars=… windows=… excluded=references.md` line, `hits=N new=0`, and
      `RESULT: CLEAN (files=… windows=… new=0)`. **FAILS IF:** `new` is above 0, a `NEWREGION` line
      appears, or the exit is 2 (an absent baseline fails closed). **Edge:** the duplication guard's
      universe includes `docs/agentic-pipeline/reference/*.md` — the three guidance edits and the
      standard's new section must be fresh prose (no copied 160-character window from a playbook or
      the store).

- [ ] **R-8 (the ceilings ratchet holds).** Run
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-ceilings.ps1"`.
      **Expected:** `RESULT: WITHIN CEILINGS (n=11)` and `EXITCODE=0`. **FAILS IF:**
      `RESULT: GROWN` (an unpaid playbook growth) or `RESULT: FAIL-CLOSED` (the table could not
      judge). **Edge:** no governed playbook is edited (R-4), so the table's eleven byte-ceiling
      rows and their `$MeasuredAt` stamp are untouched.

- [ ] **R-9 (`spike-profile P17` reads PASS with the re-cut allow-rule literals).** Run
      `powershell -File .opencode/scripts/test-scripts.ps1` and quote
      `spike-profile P17 expert permission arrays: no git verb, allow-rule counts equal the recorded literals`.
      **Expected:** PASS with `software-architect` 25 / `ui-ux-expert` 26 allow rules (the
      planning-tip literals 21 / 22 plus the four ST-1 adds to each). **FAILS IF:** the pin FAILs
      with `must carry exactly 21 allow rules` or `22 allow rules` — the literal was not re-cut in
      the same pass as the grant (a red harness line, never a waiver), or the count differs from
      25/26. **Edge:** P17's `edit` count check (exactly 2 edit allows per expert) and its
      no-git-verb scan must stay green — the added rules are skill/shell/websearch only. The re-cut
      is named in ST-3's Work bullet (ST-3 owns `test-scripts.ps1`; adopted at convergence); the
      plan row is QA-20.

- [ ] **R-10 (the served root `opencode.json` carries the rules while the human's delta is preserved
      and never committed).** Run `git status --short -- opencode.json`,
      `git diff -- opencode.json` and `git show HEAD:opencode.json`, and quote all three; then
      `Read opencode.json` (the worktree file) and quote one holder block's `websearch` rule line.
      **Expected:** ` M opencode.json` prints (the human's provider/model delta is still
      uncommitted); the root worktree file is the human's delta PLUS the same permission arrays as
      the branch tip, so `git diff -- opencode.json` shows the HUMAN delta only and carries ZERO `+`
      OR `-` lines naming `websearch` or `source-trust-lint`; `git show HEAD:opencode.json` carries
      all 18 rules; the `Read` quote matches the committed rule verbatim. **FAILS IF:** `git status`
      prints nothing for the file; a `+` OR `-` line in `git diff -- opencode.json` names `websearch`
      or `source-trust-lint`; `git show HEAD:opencode.json` lacks a rule the worktree file carries
      (or the reverse); the `Read` quote differs from the committed rule; the
      `git diff -- opencode.json` output is empty (a failed instrument — the human delta is expected
      there). **Edge:** ST-1 applies the 18 rules TWICE — the spec-branch copy
      `.worktrees/3542/opencode.json` (which the developer commits) AND the root serving config —
      text-surgical on `agents.<role>.permissions` only, the human's provider block + model pins
      byte-identical; the `align-root` set-aside is an orchestrator/plan procedure, not a tester
      row. **Two-world:** a root file missing the copy reads `-` lines naming `websearch`; the
      bare-`set-permission`-only world reads the rules in the worktree but NOT in
      `git show HEAD:opencode.json`.

- [ ] **R-11 (the existing state machine and the spike gate are unchanged).** Run
      `git diff --name-only origin/main HEAD -- .opencode/scripts/pipeline-state.rs .opencode/scripts/pipeline .opencode/pipeline.json .opencode/scripts/check-plan-drivability.ps1`.
      **Expected:** empty output — this slice adds no machine action and no new gate (the linter is
      the author/reviewer/tester's offline local check; the machine's spike gate does not call it).
      **FAILS IF:** any path prints. **Edge:** the harness pins for `spike-profile P1..P17` must all
      read PASS (R-1/R-9) — a slice that touched the machine would show a path here and red pins
      there.

## Overlapping suites to run alongside

- `.opencode/tests/source-trust/` — slice A's standard, worked example and template (this slice's
  fixtures and the sections ST-4 extends).
- `.opencode/tests/spike-profile/` — slice B's profile, staffing, outcome vocabulary and spike gate
  (the P17 allow-rule literals this slice re-cuts).
- `.opencode/tests/planning-census/` — the planning-exit census and its composed child gates.
- `.opencode/tests/pipeline-hygiene/` — the gate wrappers and the harness.
- `.opencode/tests/references-query/` — the shared-store query route.

## Pre-change readings (for discrimination, not receipts)

At the planning tip `3e446d33`: `check-source-trust` has ZERO matches in the tree,
`.opencode/skills/` holds 17 skills, `opencode.json` has zero `websearch` rules, and
`spike-profile P17` reads `software-architect 21 / ui-ux-expert 22`. R-1 … R-9 are green today
and must stay green; R-10 is the human's dirty file today (expected ` M opencode.json`, no
`websearch` rule in it) and at the tested tip the rules are identical on both sides of
`git diff -- opencode.json` (the human delta only); R-6's fixtures are untouched today. No
invariant above is expected to flip — a FAIL on R-1 … R-11 is a regression, not a criterion
unproven.

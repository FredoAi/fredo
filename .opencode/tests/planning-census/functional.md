# planning-census — Functional

> Durable suite for the **planning-exit triage census** (spec #3404): the planning template's
> `### Triage Census` step at the FRONT of `## Software Architect`, the single-declaration sweep,
> the two number markers (triage band + recorded size) and the structural pin that reddens when the
> step moves after Domain Model or a marker disappears.
>
> Formalizes the QA Plan rows R-1..R-7 (EARS R-1..R-7) from `.opencode/tmp/3404/triage.md`.
> **Verification policy: `static`** — there is NO runtime surface (no app process, no webview, no
> span, no event, no rendered control); every reading is a committed path, an executed committed
> check, or the POSTED `## Triage Plan` comment on #3404. A `live` leg would be unsatisfiable.
>
> **Read-base for every literal: planning tip `9510b7f`.** Each case states the reading it expects
> AND the pre-change reading it differs from — a case whose two worlds read the same is not
> evidence (G-476/G-520). Receipts are NON-DRAFT (G-415): a committed path, a check's printed
> output, or the POSTED comment. Never `.opencode/tmp/<issue>/`.

## How the tester runs these (read once)

The census and the ceilings check hold no shell grant of their own and are not in the tester's
allowlist; `run-exitcode.ps1` is the sanctioned wrapper and is granted. Run everything from the repo
root, ONE command per line (the compound-command deny family refuses `|`, `;`, `&&`, and `..`).

- `CENSUS(<args>)` = `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-plan-drivability.ps1 <args>"`
  — reading = the target's own streamed output plus the final `EXITCODE=<n>`. The two child gates
  stream their own `RESULT:` lines; the row's expected value is always the census's OWN final line.
- `CENSUS-SELFTEST` = the same wrapper with `-SelfTest` only.
- `CEILINGS` = the same wrapper around `.opencode/scripts/check-playbook-ceilings.ps1`, no args.
- `SCAN(<root>, <tokens>)` = `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root <root> -Tokens <tokens>"`
  — reading = `SCANNED:` / `EXCLUDED:` / `HITS:` plus the wrapper's `EXITCODE=<n>` (0 = no hits,
  1 = hits). Wrapped so the exit code is quotable even where the shell cannot chain.
- `HARNESS` = `powershell -File .opencode/scripts/test-scripts.ps1` (granted). Population = the
  printed `Total:` / `Passed:` / `Failed:` / `Skipped:` figures, never "the harness is green".
- `POSTED` = `gh issue view 3404 --json comments --jq "[.comments[].body]"`, then the body that
  begins `## Triage Plan`.

Fixtures live under `.opencode/tests/planning-census/fixtures/` and are committed, deterministic,
in-repo (G-172). **Mutation recipe (scratch, gitignored):** copy a COMMITTED fixture's text to
`.opencode/tmp/3404/mut/<name>.md`, apply the one stated edit there, and run the same command against
the scratch path — never edit a committed fixture in place.

---

## R-1 — the template declares the census FIRST

- [ ] **F-1 (R-1):** Read `docs/agentic-pipeline/templates/triage-plan-template.md` and list the
      `###` headings under `## Software Architect` in file order. **Expected:** the FIRST is
      `### Triage Census (the cheap band — written FIRST, before any modelling)`; then
      `### Domain Model (file:line)`, `### Requirements`, `### API Contracts & Data Models`,
      `### Sub-issue Decomposition + Effort Estimates`. **World it differs from:** at `9510b7f` the
      first `###` is `### Domain Model (file:line)` — red before ST-1. **Edge:** a RENAMED census
      heading (`### Triage Estimate`) breaks the pin's normalised prefix `triagecensus` and turns
      F-14's C-4 control red, so the heading's identity — not merely its existence — is bound.
- [ ] **F-2 (R-1 / AC-1, ordering only declared once):**
      `SCAN(docs/agentic-pipeline, .opencode/tests/planning-census/fixtures/tokens-retired-order-spellings.txt)`.
      **Expected:** `HITS: 0` with `SCANNED:` above 0 (quote it), exit 0. Non-vacuity control in the
      same pass: the same token file over `.opencode/tests/planning-census/fixtures/scan-control`
      reads `HITS: 1`. **World it differs from:** at `9510b7f` the same scan reads `HITS: 2` — the
      `software-architect.md` step-7 comma list and the legacy comment template's three retired
      sections. **Edge:** `SCANNED: 0` is a FAILED INSTRUMENT, not a PASS (G-524). The token file
      and the control fixture live OUTSIDE the scanned root by construction, so the instrument
      cannot self-hit (G-431). A hit that only QUOTES the retired order as superseded history is
      compliance — locate it among the three named surfaces and judge the sentence's POLARITY
      (G-477); a hit that still declares or instructs that order is the defect. **Re-run at any
      later read-base:** an addition to `docs/` can only raise HITS, so re-execute rather than
      re-reading an old count (G-550).
- [ ] **F-3 (R-1a, the three re-cut surfaces — Read legs):** Read
      `docs/agentic-pipeline/playbooks/software-architect.md` workflow step 7;
      `docs/agentic-pipeline/artifacts.md` (the Software Architect role-table cell and the fenced
      plan skeleton); `docs/agentic-pipeline/templates/Triage-plan-comment-template.md`.
      **Expected:** step 7 states no comma-list order and points at the template; the artifacts cell
      names no subsection list and the fenced skeleton carries NO `### Domain Model` /
      `### Requirements` / `### API Contracts & Data Models` / `### Sub-issue Decomposition` lines
      (one pointer line instead); the legacy comment template is a POINTER STUB (its
      `## Scope & intent`, `### API / data contracts` and `PO sign-off required?` are gone).
      **World it differs from:** at `9510b7f` all three carry a full copy (artifacts.md lines
      127 and 140-144; the legacy template's four sections) — a second declaration that could drift.

## R-2 — the cap is checked before the modelling is written (historical replay)

- [ ] **F-4 (R-2):** `POSTED`; read the FIRST `###` subsection of `## Software Architect` and quote
      the replay table. **Expected:** four rows with the arithmetic — #3364 recorded 18 SP → triage
      total **19** → `> 15 → split`, naming the axis (guard-first) and what moves vs what stays;
      controls #3376 → **5** and #3355 → **10**, both at or under 15 and neither split; #3404 → **14**.
      A disclosure sentence states this is a replay, not a live reading. **World it differs from:**
      a table whose #3364 row reads 15 or less (the cap check never fires → red); a control ABOVE 15
      (a rule that splinters everything proves nothing — that is what the two controls exist for);
      a replay present only in the A2A draft (the record is `POSTED`). **Limit, recorded here:** this
      demonstrates what the new order WOULD have produced on a real over-cap spec's recorded inputs.
      No live over-cap spec has been planned under the new order yet — #3404 is 4.5 SP and cannot
      cross its own cap — and the dual record (F-11) is the hook that makes the next one a live reading.

## R-3 — the early number is triage, not the spec size

- [ ] **F-5 (R-3):** Read the census subsection in BOTH the template and `POSTED`; quote the
      sentence(s) that label the figure. **Expected:** both present it as a triage band/estimate AND
      state that it is not the recorded spec size (the marker line's own parenthetical
      `(mechanical surface count — NOT the recorded spec size)` satisfies the second half verbatim in
      both); the subsection's prose never calls the figure the spec size. **World it differs from:**
      an early number presented with no not-the-recorded-size statement → red; a figure labelled as
      the spec size → red; at `9510b7f` neither subsection exists → red.
- [ ] **F-6 (R-3a, spelling disjoint):** Read the `- **Triage total:**` line in the template's census
      subsection and in `POSTED`; search each for the literal `Effort:` (case-sensitive, anywhere
      including inside backticks). **Expected:** the spelling is `- **Triage total:**`; the template's
      value is a placeholder token, the plan's is a bare digit run; NEITHER line contains `Effort:`.
      **World it differs from:** a triage line written `- **Triage total (Effort):**` or quoting the
      size marker — `first_effort_line` takes the FIRST `Effort:` in its scope and reads the digit
      run after it, so in the no-Staffing-Plan arm such a line IS the size (the F-1 hazard never
      shipped). At `9510b7f` the line does not exist → red.
- [ ] **F-7 (R-3c, no reader matches the spelling):**
      `SCAN(.opencode/scripts/pipeline/src, .opencode/tests/planning-census/fixtures/tokens-triage-marker.txt)`
      with the positive control
      `SCAN(.opencode/scripts/pipeline/src, .opencode/tests/planning-census/fixtures/tokens-size-marker.txt)`.
      **Expected:** triage-marker scan `HITS: 0`, `SCANNED:` above 0, exit 0; control `HITS: 1` or
      more (`domain/doc.rs` carries `Effort:`), exit 1. **World it differs from:** any Rust size
      reader containing the triage spelling → `HITS` at least 1 (a reader that CAN match it may read
      it as the size). **Declared boundary (G-445):** the pinned instrument
      `check-plan-drivability.ps1` deliberately spells the marker because it asserts it — it is the
      guard, not a size reader, and it sits outside this root. The claim is "no size reader in the
      machine matches the spelling", never "the spelling appears nowhere".
- [ ] **F-8 (R-3d, the template carries placeholders, never digits):** Read the two NEW template
      marker lines — the census subsection's triage line and the `## Staffing Plan` scaffold size
      line. **Expected:** neither carries a DIGIT RUN. **World it differs from:** a digit in the
      template's Staffing Plan line becomes a DEFAULT SIZE for every plan seeded from it
      (`ensure_triage_a2a` copies the template verbatim; `parse_effort_points` scopes to exactly that
      section) — that world reads `SPEC SIZE RECORDED: <the template's digit>` on a plan nobody
      sized. Paired control: F-14's C-8 (scaffold size marker deleted → REFUSED).

## R-4 — the recorded size is unchanged

- [ ] **F-9 (R-4, the parse contract did not move):**
      `git diff --name-only origin/main HEAD -- .opencode/scripts/pipeline` — this spelling, because
      the `origin/main...HEAD` triple-dot form is refused by the compound-command deny family's
      `*..*` rule. Command control: `git diff --name-only origin/main HEAD` over the whole tree.
      **Expected:** the scoped command prints NOTHING; the whole-tree control prints the landing set,
      non-empty. **World it differs from:** any path under `.opencode/scripts/pipeline/**` in the diff
      means the size contract moved — AC-7 requires such a change be NAMED, and the plan states none
      is needed, so the case reddens. An EMPTY whole-tree control is a failed instrument.
- [ ] **F-10 (R-4, the five committed size-contract cases still pass):** `HARNESS`, then read these
      five titles in the run's output (verbatim — a paraphrase is a suite defect, G-419):
      `audit-record success records spec size from the plan's Effort line`;
      `audit-record spec size prefers the canonical Staffing Plan Effort line`;
      `audit-record spec size reads the Staffing Plan total, not the Architect per-task estimate`;
      `audit-record spec size falls back to the plan's Effort line with no Staffing Plan section`;
      `audit-record spec size records no attribute when the plan has no Effort line`.
      **Expected:** none of the five in the `Failed` list. **World it differs from:** a changed
      `parse_effort_points` / `first_effort_line` precedence reddens at least one of them (that is why
      they exist: #2870, #3193).
- [ ] **F-11 (R-4a, the triage number is not read as the size):** `HARNESS`, case titled
      `audit-record spec size reads the triage total as triage, not as the spec size` (shipped by
      ST-3 in `test-scripts.ps1`, modelled on the five cases above: a mock issue, a plan comment
      carrying `- **Triage total:** 40 story points` in `## Software Architect` AND
      `- **Effort:** 4 story points` in `## Staffing Plan`, then `--action audit-record --verdict
      success`). **Expected:** `SPEC SIZE RECORDED: 4 story points` and `storyPoints=4` on the
      `audit.verdict` event. **World it differs from:** `storyPoints=40` or
      `SPEC SIZE RECORDED: 40` — a first-match reader, the exact defect this case discriminates.
      **If the case is ABSENT from the tested tip:** record UNVERIFIED against the named test-data gap
      (owner ST-3, `test-scripts.ps1`, this title) — never a PASS.
- [ ] **F-12 (R-4b, the fallback arm still cannot read it):** `HARNESS`, case titled
      `audit-record spec size does not read the triage total when no Staffing Plan exists` — the same
      plan body with `## Staffing Plan` REMOVED. **Expected:** the `spec size not recorded` note
      prints and the `audit.verdict` event carries NO `storyPoints` attribute. **World it differs
      from:** `storyPoints=40` (the arm a section-scope-only fix would pass while leaving the
      spelling hazard open — which is why it needs its own case). Absent case → UNVERIFIED against the
      same named gap, never a PASS.

## R-5 — both numbers on the record, in ONE read

- [ ] **F-13 (R-5 / R-5a):** ONE `POSTED` read; locate the triage marker and the canonical size line
      in that same comment body, and run R-4's scoped `git diff` for the zero-machine-change half.
      **Expected:** triage total `14` in the first `## Software Architect` subsection and the recorded
      size `5` (honest 4.5 stated in the line) in `## Staffing Plan`, BOTH in the single posted
      comment; the divergence is computable from that one read (14 against 4.5, roughly 3.1x); the
      scoped diff prints nothing. **World it differs from:** either marker missing → red; a Staffing
      Plan line reading `14` (the triage number recorded as the size) → red; both numbers only in the
      A2A draft, or split across two comments → red (the G-415 trap).

## R-6 — the structural pin (order, both markers, red-then-green)

- [ ] **F-14 (R-6 / AC-6, the control set):** `CENSUS-SELFTEST`; read every `CONTROL` line and the
      final `RESULT:` line; then `HARNESS` and its pin case. **Expected:** 13 lines beginning
      `CONTROL `, none ending `FAIL`; final line `RESULT: CLEAN (13 controls)`; `EXITCODE=0`; the
      harness pin asserts that EXACT string (title renamed to the thirteen-controls form).
      **World it differs from:** at `9510b7f` the self-test prints `RESULT: CLEAN (3 controls)` and
      the shipped pin asserts only the exit code — so a 12-control implementation would still exit 0
      under the OLD pin (the vacuous-pin shape AC-6 replaces). Red pre-change on both readings.
- [ ] **F-15 (R-6a, order by HEADING IDENTITY, not position):** `CENSUS-SELFTEST` controls C-4, C-5,
      C-6, C-7. **Expected:** C-4 (shipped template) PASS; C-5 (pre-change order), C-6 (triage step
      moved to SECOND), C-7 (triage marker deleted) each PASS **as a REFUSAL**. **World it differs
      from:** C-6's input still CONTAINS the census heading, so a positional matcher would accept it
      — its refusal is what proves identity matching. If the predicate matched position or demanded
      a byte-identical heading, C-6's control line would read FAIL and the self-test would exit 1.
- [ ] **F-16 (R-6b, both markers, both arms, and the scoping rule):** `CENSUS-SELFTEST` controls C-7,
      C-8, C-11; then the entry-path fixtures. **Expected:** C-7 REFUSED; C-8 (template scaffold size
      marker deleted) REFUSED although no digit is required there; C-11 REFUSED naming BOTH markers.
      `CENSUS(-File .opencode/tests/planning-census/fixtures/plan-full-skeleton-triage-absent.md)`
      → `EXITCODE=1`, a `PROBLEM:` naming the missing first-subsection triage marker.
      `CENSUS(-File .opencode/tests/planning-census/fixtures/plan-full-skeleton-unsized.md)`
      → `EXITCODE=1`, naming both still-placeholder markers.
      `CENSUS(-File .opencode/tests/a11y-row-discipline/fixtures/omission.md)` (3-section fragment)
      → `EXITCODE=0`. **World it differs from:** an implementation that requires a DIGIT in the
      template reddens C-4 on the shipped scaffold (a template is not a plan); one that accepts a
      placeholder in a PLAN lets an unfilled seed pass, so the unsized fixture would read 0 → red; a
      predicate applied to fragments reddens `omission.md` → red, and that fixture is
      byte-identical this round. The fragment/skeleton PAIR is the scoping proof: a skip that also
      skipped the full skeleton would be inertness, and F-16's skeleton leg would read 0.
- [ ] **F-17 (R-6c, red-then-green is EXECUTED in one run):** `CENSUS-SELFTEST`, reading C-4
      (green) together with C-5 and C-6 (refused); then `HARNESS`. **Expected:** both halves in the
      SAME run's output. **World it differs from:** a self-test that only proves the good input is
      green cannot tell the two worlds apart. An arm that "passes" because the predicate ERRORED
      rather than REFUSED is disqualified: `EXITCODE=0` only with every control PASS, and a refused
      input's line is `RESULT: NOT DRIVABLE`, never `RESULT: ERROR`.
- [ ] **F-18 (R-6d, the line-class filter, both directions):** `CENSUS-SELFTEST` controls C-12 and
      C-13; then the fixture pair
      `CENSUS(-File .opencode/tests/planning-census/fixtures/plan-full-skeleton-blockquote-size.md)`
      and `CENSUS(-File .opencode/tests/planning-census/fixtures/plan-full-skeleton-sized.md)`.
      **Expected:** C-12 (full skeleton whose ONLY size line is the copied explanatory blockquote)
      REFUSED; C-13 (template's real scaffold line removed, only the explanation left) REFUSED; the
      blockquote-only fixture reads `EXITCODE=1`; the sized fixture — the same plan with its size
      line on an ORDINARY body line — reads `EXITCODE=0` with
      `RESULT: DRIVABLE (no undrivable QA rows)`. **World it differs from:** without the filter the
      plan arm finds the copied blockquote's placeholder FIRST and REFUSES a correct plan (the sized
      fixture would read 1 → red), and the template arm would pass on prose (C-13 would not refuse →
      red). A pin carrying C-4 without C-12/C-13 is satisfied by prose — that is the reading here.

## R-7 — not retroactive; the landing set is closed

- [ ] **F-19 (R-7):** `git diff --name-only origin/main HEAD` on the served `spec/3404` tree.
      **Expected:** the path set is EXACTLY the eight declared landing paths —
      `docs/agentic-pipeline/templates/triage-plan-template.md`,
      `docs/agentic-pipeline/playbooks/software-architect.md`,
      `docs/agentic-pipeline/artifacts.md`,
      `docs/agentic-pipeline/templates/Triage-plan-comment-template.md`,
      `.opencode/scripts/check-playbook-ceilings.ps1`,
      `.opencode/scripts/check-plan-drivability.ps1`,
      `.opencode/scripts/test-scripts.ps1`,
      `.opencode/skills/pipeline-checks/SKILL.md` — with no path under `apps/**`,
      `research/spikes/**`, `.opencode/state/**` or `.opencode/scripts/pipeline/**`, and no
      `opencode.json`, no `AGENTS.md`. **World it differs from:** an EXTRA path means the landing set
      is wider than the plan declared (the post-audit gate is closed-world and refuses an undeclared
      dirty path, so this case agrees with the gate rather than inventing a second rule); an edit to
      a completed spec's record is retroactive re-planning (AC-7); an EMPTY set is a failed
      instrument. This suite is NOT in the set — `.opencode/tests/**` lands on `main` through
      `tests-commit`, not on the spec branch, and must never be added to the staging claim.

---

## Spec #3544 — the template header and its machine-parsing contract (F-20..F-25)

> **Read-base for F-20..F-25: spec tip `e163501f` (`spec/3544`), base `7ddfff94` (main).** The
> `#3404` read-base (`9510b7f`) above governs F-1..F-19 only; these six rows are the durable form of
> the #3544 plan's QA Plan (`AC1`, `AC2`, `AC3`, `AC4`, `NFR`). The edited template at the tip
> carries: header = lines 1-10 (title 1, blank 2, `> Backlog:` 3, `>` 4, the `Machine-parsing
> contract` heading 5, the four bullets 6-9, blank 10; first `---` at 11); `## Software Architect` at
> 13; the trigger blockquote at 15-22 (trigger 15-20, `>` 21, the ONE-LINE pointer 22);
> `### Triage Census` at 32. `gen_ai` occurs in the template ONLY at lines 15, 17, 18, 20 and 22 —
> none in the header, none after line 22.

- [ ] **F-20 (AC1 / R-1 — the header carries zero `gen_ai` text; the trigger lives in the scaffold):**
      Read `docs/agentic-pipeline/templates/triage-plan-template.md`. (a) Header = line 1 through the
      line before the first `---` (lines 1-10): search for the token `gen_ai` and for the restatement
      literals (`semantic-conventions-genai`, `gen-ai-spans.md`, `gen-ai-agent-spans.md`,
      `gen-ai-events.md`, `gen-ai-exceptions.md`, `gen-ai-metrics.md`, `gen_ai.provider.name`,
      `Any deviation requires a PO-amended acceptance criterion`, `source of truth for`). (b) The
      `## Software Architect` scaffold (lines 15-22, after the heading at 13 and before
      `### Triage Census` at 32): read the trigger blockquote and the conditional pointer line.
      (c) Apply the same restatement literals over the WHOLE template (lines 1-464).
      **Expected:** (a) ZERO `gen_ai` tokens and ZERO restatement literals in the header; (b) the
      trigger names a scope-testable token (`apps/opencode-plugin/` at line 16, and the `gen_ai.*`
      key prefix) AND the home in UNBACKTICKED prose (line 19: docs/ENGINEERING_RULES.md as plain
      text — no backticks around the path); the pointer line (22) names the same home unbackticked
      and restates no rule. A backticked docs-path home in a `## Software Architect` section would
      populate `$docPaths` in `check-ui-surface-declared.ps1:117-119` (blockquotes are NOT stripped:
      `Strip-Examples` at `:25-28` removes only fenced blocks and HTML comments; `Get-Backticked` at
      `:29-34`) and redden the `:140` Copy-contract refusal on a plan that edits no product doc;
      (c) ZERO restatement literals over the whole template.
      **World it differs from:** at base `7ddfff94` the header lines 5-12 carry the whole restatement
      and `gen_ai` tokens sit at 5, 8 and 10 (both halves red); a trigger or pointer left in the
      header puts `gen_ai` text in EVERY assembled plan (the header is copied verbatim by
      `seed_triage_plan_body`); a prose-only trigger naming no scope-testable token cannot decide
      either direction. **Owner:** ST-1 (the template capsule).

- [ ] **F-21 (AC1 / R-1 — the conditional fires in both directions: a PAIR, neither copy alone):**
      Build two scratch plan copies under `.opencode/tmp/3544/` from the edited template, differing
      ONLY in the scope token. (a) copy T — the landing set names an `apps/opencode-plugin/` path:
      author the `## Software Architect` section per the trigger (keep the one-line pointer at the
      top of the section; delete the scaffold blockquote). (b) copy N — the landing set is this
      slice's (three `docs/agentic-pipeline/templates/*.md` paths plus
      `.opencode/tests/planning-census/functional.md` and `.opencode/tests/planning-census/regression.md`;
      no plugin path, no `gen_ai.` token): delete the scaffold blockquote and omit the pointer.
      Search copy T for the restatement literals and a `gen_ai` token; search copy N for the token
      `gen_ai` anywhere (header plus every section).
      **Expected:** copy T carries the ONE-LINE pointer in `## Software Architect` naming the home in
      UNBACKTICKED prose (docs/ENGINEERING_RULES.md) and the restatement literals read zero; copy N
      carries ZERO `gen_ai` text anywhere in the assembled body — the header is `gen_ai`-free by
      construction and the scaffold is replaced from the A2A at assembly (`assemble_impl_plan`;
      `replace_section`, `doc.rs:117-161`).
      **World it differs from:** both copies read the same (the conditional never fires — a prose
      reminder with no mechanical predicate; or copy N still carries `gen_ai` text because a
      paragraph or trigger sat in the header, which `assemble_impl_plan` copies verbatim into EVERY
      plan); or copy T carries no pointer (the rule is no longer bound for a telemetry scope); or
      copy T restates the rule. **Owner:** ST-1.

- [ ] **F-22 (AC2 / R-2 — the contract block keeps its heading and shape; each bullet names a live machine surface):**
      Read the header block (lines 1-10): the `Machine-parsing contract` heading (line 5) and its
      `> - ` bullets (lines 6-9). For each bullet open the surface it names and confirm the claim
      matches what that surface does: (1) line 6 — `check-recorded-metric-cochange.ps1` `Get-Capsules`
      (`:170-197`) reads `- [ ]` capsule lines carrying `**Files owned:**` (alias `**Files:**`) over
      the whole `## Software Architect` section (`:306`), `check-plan-drivability.ps1` requires the
      `subissuedecomposition` subsection in `$orderKeys` (`:282`), and no sub-issues are generated
      (the harness pin `triage->implementation auto-assembles plan + work + tests` throws on
      `SUB-ISSUE CREATED`, `test-scripts.ps1:12421`); (2) line 7 — `check-plan-drivability.ps1`
      `Test-QaSection` (`:66-88`) reads the `## QA Expert` section's table rows (at least one data
      row, non-empty trailing cell), the `## Tests Runs` verdict body is gated by its literal
      `Verdict:` line (`verdict.rs:326`), and NO shipped script matches a `### QA Plan` heading
      literal; (3) line 8 — `update-plan` replaces ONE `##` section per call, idempotent
      (`verb_flows.rs:134-160` → `doc.rs:117-161` `replace_section`; orchestrator-gated,
      `commands/help.rs:64`), and this bullet is BYTE-IDENTICAL to base line 17 (this round's
      control); (4) line 9 — the `planning → implementation` transition (first entry only) parses the
      feature-tests marker token from the `## QA Expert` section and persists the named suites
      (`transitions.rs:1188-1219`; `doc.rs:166-218`), and the shipped phase is `planning`
      (`.opencode/pipeline.json`; there is NO `triage` phase).
      **Expected:** the heading literal `Machine-parsing contract` is present, the block is ONE
      blockquote of `> - ` bullets, the four bullets are still four, and every bullet states only
      what its cited surface does; the retired phase pair `triage → implementation` appears NOWHERE
      in the template; the parse-sensitive headings survive verbatim: `## Software Architect` (13),
      `### QA Plan` (301), `## Staffing Plan` (436), `### Sub-issue Decomposition + Effort Estimates`
      (157).
      **World it differs from:** at base `7ddfff94` line 18 names `triage → implementation` and the
      B1/B2 wording misstates its surfaces (base lines 15-16) — those read red; a bullet reworded to
      a claim its surface contradicts, a renamed heading, or a bullet demoted to prose reads red.
      **Owner:** ST-1.

- [ ] **F-23 (AC3 / R-3 — the home still states the rule; the plan-side text is a pointer, not a restatement):**
      Read `docs/ENGINEERING_RULES.md` line 49 and `opencode.json` lines 3-4; then read the template
      header (lines 1-10), the scaffold trigger (15-20) and the pointer line (22).
      **Expected:** line 49 carries the rule in full — `OTel GenAI semantic conventions are the source
      of truth`, the `semantic-conventions-genai` URL and the five registry filenames, the
      current-name MUST (`gen_ai.system` → `gen_ai.provider.name`), and the PO-amended acceptance
      criterion clause; `opencode.json` lines 3-4 still list `docs/ENGINEERING_RULES.md` under
      `instructions`; the header carries ZERO `gen_ai` tokens; the pointer line (22) names the home in
      UNBACKTICKED prose and restates NO rule; the whole template reads zero on the restatement
      literals.
      **World it differs from:** the home bullet edited, shortened or weakened (a dropped MUST, URL
      or rename clause) reads red; the `instructions` entry dropped reads red (the rule stops
      reaching every session); the plan-side header or pointer restating the rule reads red (the AC1
      restatement predicate positive); a backticked docs home path inside `## Software Architect`
      reads red (`check-ui-surface-declared.ps1:119` `$docPaths` → `:140`).
      **Owner:** ST-1 (template); no edit to the home (control).

- [ ] **F-24 (AC4 / R-4 — the template is still copied verbatim; the assembler and the pins are unaffected):**
      (a) Read `app/transitions.rs::seed_triage_plan_body` (`:923-938`),
      `app/transitions.rs::assemble_impl_plan` (`:81-144`) and
      `commands/triage_init.rs::ensure_triage_a2a` (`:26-53`): the template is read raw and only its
      placeholder tokens (`{{title}}`, `<title>`, `{{backlog}}`, `<backlog>`, `{{issue}}`, `<issue>`,
      and the issue token patched at assembly) are substituted; the seven `##` sections are replaced
      from the A2A; the header block arrives in the assembled plan unchanged. (b) `HARNESS`: read the
      PASS line of the pin `triage->implementation auto-assembles plan + work + tests` (it drives the
      real transition over the SHIPPED template in the mock world) and the PASS line of
      `split-policy pin: playbook clauses (31) present in the served playbooks` (its clause
      `TPL-ONE-ISSUE-REMEDY` pins the template literal `the remedy is one issue with sub-tasks`,
      template line 73). (c) `CENSUS-SELFTEST`: read `CONTROL 4 (shipped-template) PASS` and the
      final `RESULT: CLEAN (13 controls)`; `CENSUS(-Issue 3544)` prints
      `RESULT: DRIVABLE (no undrivable QA rows)`.
      **Expected:** (a) the edited header (lines 1-10) carries none of the substituted placeholder
      tokens (its only angle-bracket tokens are `<issue>`/`<title>` in line 1 and `<backlog>` in
      line 3) and introduces no new angle-bracket placeholder; the four parse-sensitive headings are
      present; (b) both pins PASS, `Failed:` absent or 0, and the harness `Total:` does not fall
      below the base floor; (c) CONTROL 4 reads `state=clean`, `RESULT: CLEAN (13 controls)`,
      `EXITCODE=0`, and the census on `-Issue 3544` reads `EXITCODE=0`.
      **World it differs from:** a header placeholder the assembler does not substitute (it would
      survive verbatim into every posted plan) reads red; the assembly pin failing or the harness
      total dropping reads red; CONTROL 4 reading `state=refused`/`state=error` reads red (the
      template arm runs ALWAYS, before the composed children); the census refusing the plan (exit 1
      or 2) reads red. **Owner:** ST-1 (template); no machine change.

- [ ] **F-25 (NFR — the header gets cheaper in context cost, both dimensions):**
      Measure the template's WHOLE header — line 1 through the line immediately before the first
      `---` line — in BOTH the pinned base
      (`git show 7ddfff94:docs/agentic-pipeline/templates/triage-plan-template.md`: lines 1-19,
      19 lines — title 1, blank 2, the 16-line blockquote 3-18, blank 19) and the edited file at the
      spec tip (lines 1-10, 10 lines; the first `---` at 11). Count lines AND characters.
      **Expected:** the tip count is STRICTLY LESS than the base count in BOTH dimensions (lines
      19 → 10; characters strictly fewer — the 8-line `gen_ai` paragraph and its separator are gone).
      **World it differs from:** a header that is merely different, not shorter, reads red; a tip
      window of 19 lines or more (e.g. the paragraph deleted but a trigger blockquote added to the
      header to replace it) reads red. **Owner:** ST-1.

---

## Evidence rules (apply to every case)

- Name the reading, the command that produced it, and its count/exit; a bare "green" is not evidence.
- A case that cannot run because its named test data did not ship is **UNVERIFIED with the named,
  owned gap** — never a PASS. Only F-11 and F-12 have such a gap (ST-3's two harness cases).
- Take receipts on the served `spec/3404` tip named in the verdict's `Tested commit:` line; the
  pre-change readings above are discrimination aids, not receipts.

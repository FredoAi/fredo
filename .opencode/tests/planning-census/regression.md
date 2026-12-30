# planning-census — Regression

> "Must not change" baseline for the planning-exit triage census (#3404). This spec moves the
> size step to the FRONT of the planning template's `## Software Architect` section, re-cuts three
> docs that restated that order, and extends the ALREADY-COMMITTED planning-exit census
> (`check-plan-drivability.ps1`) with an order/marker predicate. It must touch no product code, no
> human-owned file, and no existing pin in a weakening direction.
>
> **Read-base for every literal: planning tip `9510b7f`.** Run this file alongside
> `.opencode/tests/pipeline-hygiene/`, `.opencode/tests/a11y-row-discipline/` and
> `.opencode/tests/pipeline/` whenever a spec touches the census, the template, or the plan
> assembly path.

## Invariants (must NOT change)

- [ ] **R-1 (the census's own QA-row predicate is byte-identical in behaviour).** The
      placeholder / empty-evidence / no-table logic in `.opencode/scripts/check-plan-drivability.ps1`
      still produces the same verdicts. **Reading:** `CENSUS-SELFTEST` controls C-1, C-2 and C-3
      (good plan / placeholder plan / missing QA section) are byte-identical to the shipped three and
      read PASS. **FAILS IF:** any of C-1..C-3 is renamed, reworded or dropped — the count line
      changing from `(3 controls)` to `(13 controls)` is the ADDITION, and the shipped controls must
      survive inside it.
- [ ] **R-2 (both composed child gates keep their behaviour and their merged verdict).** The
      UI-surface child and the a11y-row child are still composed into the same entry point, and the
      ONE merged exit code is preserved (0 clean / 1 refused / 2 could not judge). **Reading:**
      `.opencode/tests/pipeline-hygiene/functional.md` F-36's `-Census` legs still read
      `EXIT: 1` with a streamed `apps/ui/...SettingsSurface.tsx` and no `RESULT: DRIVABLE` for the
      bad fixture, and `EXIT: 0` for the good one; a UI-only refusal still never prints
      `RESULT: DRIVABLE (no undrivable QA rows)`. **FAILS IF:** a green child can mask a parent
      finding, or the parent's verdict stops being computed from the merged problem list.
- [ ] **R-3 (the neighbouring fixtures are BYTE-IDENTICAL and keep their expected exits).**
      `.opencode/tests/a11y-row-discipline/fixtures/omission.md` (3-section fragment) must still be
      judged exit 0 by the census, and `fixtures/staged-mutant.md` must still be exit 1 **through
      re-cut — the new plan-side predicate must not judge either of them** (contract E: only a
      document carrying the full seven-section skeleton is judged). **Reading:** `git diff` over
      `.opencode/tests/a11y-row-discipline/` is EMPTY, `CENSUS(-File …/omission.md)` reads
      `EXITCODE=0`, and the a11y suite's own F-1/F-5/F-8 legs still read their stated exits.
      **FAILS IF:** a fixture was edited to make the new predicate pass (the scoping rule exists so
      that a new predicate cannot redden a neighbour — editing the neighbour hides the defect).
- [ ] **R-4 (the four UI/UX design markers stay in the template).** `**N/A reason:**`,
      `**Design override:**`, `**Design direction:**` and `**Copy contract:**` all remain present in
      `docs/agentic-pipeline/templates/triage-plan-template.md`, inside `## UI/UX Expert`, after the
      section's FIRST non-heading content line. **Reading:** `.opencode/tests/pipeline-hygiene/functional.md`
      F-37's carrier table plus its carrier-drift control (the four markers must stay byte-identical
      to the literals the UI-surface check's clean fixture carries). **FAILS IF:** ST-1 inserts the
      census subsection and displaces, reorders or reformats the UI/UX section — the design-record
      gate reads that section's first content line.
- [ ] **R-5 (the size-parse contract is untouched).** `.opencode/scripts/pipeline/src/domain/doc.rs`
      is byte-unchanged: `parse_effort_points` still scopes to `## Staffing Plan` with the existing
      no-section fallback, `canonical_effort_line` still requires marker + digit run + `story point`,
      and `first_effort_line` still takes the first marker in its scope. **Reading:**
      `git diff --name-only origin/main HEAD -- .opencode/scripts/pipeline` prints NOTHING, and the
      five committed size-contract cases pass (titles in `functional.md` F-10). **FAILS IF:** any
      path under `.opencode/scripts/pipeline/**` appears — AC-7 allows a machine change only if it is
      NAMED, and this plan names none.
- [ ] **R-6 (the playbook ceiling ratchet stays satisfied and its self-test unchanged).**
      `CEILINGS` reads `RESULT: WITHIN CEILINGS (n=<n>)` with exit 0, and the ceilings check's own
      `-SelfTest` still prints `RESULT: CLEAN (21 controls)` (the harness `selftest-count` pin asserts
      that string). **Reading:** `CEILINGS` (`EXITCODE=0`) plus the harness pin's PASS line.
      **FAILS IF:** ST-2 grew `software-architect.md` without the `$Ceilings` row and the
      `$MeasuredAt` stamp — the check then prints `RESULT: GROWN` with a `VIOLATION` line — or if a
      control was removed from the ceilings self-test.
- [ ] **R-7 (no product code, no human-owned file).** **Reading:**
      `git diff --name-only origin/main HEAD` contains no `apps/**` path, no `opencode.json` and no
      `AGENTS.md`; the diff is set-equal to the eight declared landing paths (`functional.md` F-19).
      **FAILS IF:** an `apps/**` path appears (this slice has no runtime subject), or
      `opencode.json` is touched — the new predicate takes NO new grant because it is an extension of
      an already-consumer-pinned script.
- [ ] **R-8 (the docs that declare NO order stay untouched).** `pipeline.md`, `README.md` and
      `common-rules.md` declare no subsection order (checked at `9510b7f`), so the sweep must leave
      them alone. **Reading (a NON-CHANGE, so bind the construction proof, G-544):**
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/pipeline.md docs/agentic-pipeline/README.md docs/agentic-pipeline/common-rules.md`
      prints NOTHING, while the command control
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/templates/triage-plan-template.md`
      prints the template (non-empty). **FAILS IF:** one of the three is edited (scope creep into
      docs that never declared the order) or the control reads empty (a failed instrument).

- [ ] **R-9 (spec #3544 — the template header stays `gen_ai`-free, the scaffold trigger stays
      mechanical, and the contract bullets stay true).** Read
      `docs/agentic-pipeline/templates/triage-plan-template.md` at the served tip: the header (line 1
      through the line before the first `---`, lines 1-10) carries ZERO `gen_ai` tokens and zero
      restatement literals; the trigger blockquote in the `## Software Architect` scaffold (lines
      15-22) names a scope-testable token (`apps/opencode-plugin/` or `gen_ai.`) and the home in
      UNBACKTICKED prose (docs/ENGINEERING_RULES.md) and restates no rule; the four
      `Machine-parsing contract` bullets (lines 6-9) each match a surface that exists; the
      `planning → implementation` transition is named (no `triage` phase). **Reading:** functional.md
      F-20 (header + scaffold + whole-template restatement = zero), F-22 (block shape + per-bullet
      surface check) and F-23 (the home still states the rule at `docs/ENGINEERING_RULES.md:49`);
      F-24's diff set keeps the two corrected sibling templates in place. **FAILS IF:** a `gen_ai`
      token or a restatement returns to the header (it is copied verbatim into every assembled plan
      by `seed_triage_plan_body`), the trigger stops naming a scope-testable token (the conditional
      can no longer fire either way), the home is spelled as a backticked docs path inside
      `## Software Architect` (`check-ui-surface-declared.ps1:119` populates `$docPaths` and `:140`
      reddens a plan that edits no product doc), or a contract bullet drifts from its cited surface.

## Overlapping suites to run alongside

- `.opencode/tests/a11y-row-discipline/` — the census's a11y child and the 3-section fixtures R-3
  protects.
- `.opencode/tests/pipeline-hygiene/` — the planning-exit census, the UI-surface gate composition,
  the design-record carrier table (F-37) and the ceiling check.
- `.opencode/tests/pipeline/` — plan assembly (`assemble_impl_plan`, `replace_section`) and the
  state machine's own size read; the parse contract R-5 protects.
- `.opencode/tests/kpi-census/` and `.opencode/tests/pipeline-kpis/` — anything reading a recorded
  `storyPoints` attribute; R-5 keeps the attribute's source unchanged.

## Pre-change readings (for discrimination, not receipts)

Every invariant above is GREEN at `9510b7f` **except** R-4's risk case: the four markers are present
today and must simply stay. The rows that must FLIP from red to green are in `functional.md`
(F-1, F-2, F-5..F-9, F-14..F-19).

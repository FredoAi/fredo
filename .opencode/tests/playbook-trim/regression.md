# Playbook trim regression tests

The "must not change" baseline for #3415. **Verification policy: `static`.** Read base:
the tested tip of `spec/3415`, pre-change baseline `8397371`.

These are the pre-existing committed guards this slice can break by ACCIDENT. Each row
names the instrument that already owns the property - the trim is not allowed to weaken
it, and a red here is a regression in this round, not a new finding.

- [ ] R-1 The `split-policy` pin still reads 24/24 - `powershell -File
  .opencode/scripts/test-scripts.ps1` prints `PASS` for
  `split-policy pin: playbook clauses (24) present in the served playbooks`.
  **Why it can break here:** the pin reads 24 VERBATIM clause literals from
  `docs/agentic-pipeline/playbooks/orchestrator.md` and `product-owner.md`, two of which
  live in lines a trim is tempted to rewrite: the whole `## Actions` row
  `| Route an issue creation to the Product Owner (you never create) | three buckets
  only: ... |` (`FULL-ROUTE-ROW`, pinned WHOLE) and the clause
  `A plan over the 15 SP A1 cap is reported, never filed`. **Reddens when:** either line
  is reflowed, reworded, shortened or split - the pin throws naming the missing clause
  id. A trim that edits those lines is out of bounds even though they are in this
  spec's trim set.

- [ ] R-2 The `references-query P14` pin still reads 11/11 route bullets.
  **Why it can break here:** the trim rewrites three `## References` sections.
  **Reddens when:** a bullet loses the route, moves off the last line, or passes 130
  chars (see F-18/F-19 for the same reading taken standalone).

- [ ] R-3 The eight playbooks this spec does NOT trim keep their recorded ceilings
  unchanged. CHECK 3/11 (five ratchets at `delta=0`) and CHECK 4/11 (the parent's three
  targets unchanged) in `verify-playbook-trim.ps1`. **Reddens when:** a "tidy" pass
  re-cuts a neighbouring row, which silently grants or removes growth room.

- [ ] R-4 The two instruments' own self-tests still report their FULL control counts:
  `run-exitcode.ps1 -Command "powershell -NoProfile -File
  .opencode/scripts/check-playbook-ceilings.ps1 -SelfTest"` -> `RESULT: CLEAN (21
  controls)`; the duplication predicate's `-SelfTest` -> `RESULT: CLEAN (10 controls)`.
  **Reddens when:** a control was deleted or its `Report-Control` denominator was edited
  to match a smaller set - the printed count is asserted, so a smaller number is a FAIL,
  not a smaller number.

- [ ] R-5 The store's record population is intact: `references.md` still carries its
  `### G-NNN` records and the harness `trim-loss: disposition-partition` pin is green
  (it re-derives the partition from the store's own records, never from the table).
  **Reddens when:** the HM-1 note is inserted in a way that splits or swallows a record
  body (F-8), or a record heading is edited.

- [ ] R-6 AC-3's "move, never a deletion" holds for the three files: no pre-trim
  heading or `G-NNN` id disappeared. Owned by `trim-loss: heading-and-id-census` (six
  playbooks). **Reddens when:** a rule is deleted instead of moved - the pin names the
  lost heading/id.

- [ ] R-7 No `apps/**`, `AGENTS.md`, `opencode.json`, `docs/ENGINEERING_RULES.md`
  change (F-22). **Why:** the issue body carries those as hard constraints, and
  `AGENTS.md` / `opencode.json` are human-owned.

## Overlapping prior suites (run when the surface overlaps)

- `.opencode/tests/pipeline-hygiene/` - the pipeline-gate suites already exercise the
  harness, the plan gates and the doc-surface checks; a trim that breaks a
  `docs/agentic-pipeline/**` contract surfaces there first.
- `.opencode/tests/references-query/` - owns the store's query route; the HM-1 note must
  not make a `references-query` read report a false zero over its own population (the
  M-REFQ-POPULATION class: the tool walks only `### G-` records, so a `##` batch note is
  outside its universe by construction - verify a citation with a whole-file search, not
  with `-Grep`).
- `.opencode/tests/planning-census/` - the planning-exit census reads the QA plan's own
  a11y/design rows; this spec adds no UI surface, so it should be untouched.

<!-- Fixture for check-plan-drivability.ps1's PLAN arm (spec #3404): THE ONLY SIZE LINE IS A BLOCKQUOTE.
     Identical to plan-full-skeleton-sized.md except that `## Staffing Plan` carries its size line
     inside a BLOCKQUOTE (`> - **Effort:** 3 story points ...`) and no ordinary body line at all.

     THIS IS THE REAL-WORLD MATERIAL, not a contrived case: the shipped template's `## Staffing Plan`
     carries an explanatory blockquote that quotes the marker example in backticks, and
     `ensure_triage_a2a` copies that blockquote VERBATIM into every A2A file - so every real plan
     carries a quoted copy of the size line above its real one. Without the line-class filter the
     plan arm reads the copied placeholder FIRST and REFUSES a correctly sized plan (this spec's own
     planning exit included), and the template arm passes on prose.

     Expected reading: exit 1, `RESULT: NOT DRIVABLE`, with a `PROBLEM:` naming the missing canonical
     size line in `## Staffing Plan`. Positive partner: plan-full-skeleton-sized.md (the same plan
     with the identical line on an ORDINARY body line) must read exit 0 - so the pair pins the
     filter in BOTH directions and needs no in-place mutation.

     ASCII-only by design (Get-Content -Raw decodes BOM-less files through the ANSI code page on
     PS 5.1). Read-base: planning tip 9510b7f. -->

## Triage Plan

## Software Architect

### Triage Census (the cheap band - written FIRST, before any modelling)

- **Triage total:** 9 story points (mechanical surface count - NOT the recorded spec size)

This census subsection is correctly sized and ordered; only the Staffing Plan arm is defective here.

| Surface | Kind | Points |
|---|---|---|
| one fixture file | edit | 1 |

Cap check: 9 is at or under the 15-point cap, so no split is recorded for this fixture.

### Domain Model (file:line)

Fixture text. A fixture needs no line citations.

### Requirements

Fixture requirements - a real plan carries EARS clauses here.

### API Contracts & Data Models

Fixture contract text.

### Sub-issue Decomposition + Effort Estimates

- [ ] ST-1: fixture sub-task carrying intent, non-goals, EARS ids and files.

## UI/UX Expert

### Design Assets (or the reasoned N/A / override)

N/A
**N/A reason:** this fixture exercises the planning-census predicates and touches no user-visible surface.

## QA Expert

### QA Plan

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| R-1 | a populated QA table keeps the census's own predicate satisfied | the fixture is refused for its QUOTED size line, not for its QA rows | a row with an empty last cell must be refused |

## Summary

Fixture summary: exercises the line-class filter on the plan arm.

## Staffing Plan

> - **Effort:** 3 story points (the marker example the template explains - a QUOTED copy, not a plan's line)

No ordinary body line carries a size marker in this fixture.

## Deployment Notes

Fixture deployment notes; nothing is deployed.

## Risks & Mitigations

A malformed fixture would be a suite defect rather than a product finding -> keep fixtures deterministic.

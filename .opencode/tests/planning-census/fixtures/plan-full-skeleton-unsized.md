<!-- Fixture for check-plan-drivability.ps1's PLAN arm (spec #3404): THE PLAN WAS NEVER SIZED.
     Both markers are PRESENT as ordinary body lines, but each still carries its PLACEHOLDER token -
     the exact state of an A2A seed copied from the template and never filled in.

     Expected reading: exit 1, `RESULT: NOT DRIVABLE`, naming BOTH still-placeholder markers
     (the triage marker in the first `###` subsection and the canonical size line in
     `## Staffing Plan`). C-11 pins the same two readings inside the self-test; this fixture pins
     them on the REAL entry path (`-File`).

     WHY THIS MATTERS: the template arm ACCEPTS a placeholder (a scaffold is not a plan) and the plan
     arm REFUSES one - the two arms are deliberately opposite on this point, so a single shared
     tolerance would fail one of them.

     ASCII-only by design (Get-Content -Raw decodes BOM-less files through the ANSI code page on
     PS 5.1). Read-base: planning tip 9510b7f. -->

## Triage Plan

## Software Architect

### Triage Census (the cheap band - written FIRST, before any modelling)

- **Triage total:** <N> story points (mechanical surface count - NOT the recorded spec size)

This census subsection is the unfilled seed shape.

| Surface | Kind | Points |
|---|---|---|
| one fixture file | edit | 1 |

Cap check: not computed - this fixture models an unfilled seed.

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
| R-1 | a populated QA table keeps the census's own predicate satisfied | the fixture is refused for its UNSIZED MARKERS, not for its QA rows | a row with an empty last cell must be refused |

## Summary

Fixture summary: exercises the placeholder-refusal family on both markers.

## Staffing Plan

- **Effort:** <M> story points (spec total - the recorded size)

## Deployment Notes

Fixture deployment notes; nothing is deployed.

## Risks & Mitigations

A malformed fixture would be a suite defect rather than a product finding -> keep fixtures deterministic.

<!-- Fixture for check-plan-drivability.ps1's PLAN arm (spec #3404): THE TRIAGE MARKER IS ABSENT.
     Byte-for-byte plan-full-skeleton-sized.md with ONE change: the `- **Triage total:**` line is
     deleted. The census HEADING is kept, so the plan-side ORDER arm still passes and only the
     marker arm fires - one arm, one unambiguous `PROBLEM:` line (G-500: bind the cause detail).

     Expected reading: exit 1, `RESULT: NOT DRIVABLE`, with a `PROBLEM:` naming the plan's first
     Software Architect subsection as carrying no triage marker.

     THIS IS THE DISCRIMINATING LEG of the pair: at planning tip 9510b7f the census has no plan-side
     predicate at all, so this file reads exit 0 there. Green here = the pin is not judging plans.

     ASCII-only by design (Get-Content -Raw decodes BOM-less files through the ANSI code page on
     PS 5.1). Read-base: planning tip 9510b7f. -->

## Triage Plan

## Software Architect

### Triage Census (the cheap band - written FIRST, before any modelling)

This census subsection deliberately carries NO triage marker line.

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
| R-1 | a populated QA table keeps the census's own predicate satisfied | the fixture is refused for its MISSING MARKER, not for its QA rows | a row with an empty last cell must be refused |

## Summary

Fixture summary: exercises the plan-side marker predicate with the order arm satisfied.

## Staffing Plan

- **Effort:** 3 story points (fixture total - the recorded size)

## Deployment Notes

Fixture deployment notes; nothing is deployed.

## Risks & Mitigations

A malformed fixture would be a suite defect rather than a product finding -> keep fixtures deterministic.

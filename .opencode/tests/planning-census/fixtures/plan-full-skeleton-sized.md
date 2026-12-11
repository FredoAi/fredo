<!-- Fixture for check-plan-drivability.ps1's PLAN arm (spec #3404).
     A FULL plan skeleton that IS correctly ordered and sized:
       - the first `###` of `## Software Architect` is the triage census;
       - the triage marker carries a DIGIT RUN (9);
       - `## Staffing Plan` carries the canonical size line on an ORDINARY body line.
     Expected reading: exit 0, final line `RESULT: DRIVABLE (no undrivable QA rows)`.

     WHY THE EXTRA `## Triage Plan` TITLE: this file mirrors the POSTED body, which begins with that
     heading, while the A2A file this same predicate also sees carries a `## Discussion` section -
     i.e. BOTH real artifacts carry MORE than the seven plan sections. Contract E scopes out SUBSETS
     only, so "the document carries all seven sections" is a presence test: an exact-seven test would
     judge NEITHER real artifact and would be vacuous by construction.

     ASCII-ONLY BY DESIGN: the census reads a plan with Get-Content -Raw, which decodes a BOM-less
     file through the local ANSI code page on PS 5.1. Every match string the predicate uses is ASCII
     (`**Triage total:**`, `**Effort:**`, `story point`) and the heading match is a normalised prefix,
     so the hyphen below is equivalent to the template's em dash for this instrument.

     Read-base: planning tip 9510b7f. This is the fixture that must stay GREEN; its negative partner
     is plan-full-skeleton-triage-absent.md (exit 1). -->

## Triage Plan

## Software Architect

### Triage Census (the cheap band - written FIRST, before any modelling)

- **Triage total:** 9 story points (mechanical surface count - NOT the recorded spec size)

This census is written before any modelling subsection, exactly as the template now requires.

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
| R-1 | a populated QA table keeps the census's own predicate satisfied | the fixture reads DRIVABLE | a row with an empty last cell must be refused |

## Summary

Fixture summary: exercises the plan-side order and marker predicates only.

## Staffing Plan

- **Effort:** 3 story points (fixture total - the recorded size)

## Deployment Notes

Fixture deployment notes; nothing is deployed.

## Risks & Mitigations

A malformed fixture would be a suite defect rather than a product finding -> keep fixtures deterministic.

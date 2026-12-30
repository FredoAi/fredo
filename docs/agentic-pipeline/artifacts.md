# Artifact Catalog

Every document and object produced in the pipeline — who creates it, who consumes it, and its template. All artifacts live on GitHub (issues, comments, branches) per the backbone rule — the exceptions are the ephemeral working files under `.opencode/tmp/<issue>/`: the triage A2A working file `.opencode/tmp/<issue>/triage.md` (gitignored), the working draft for triage deliberation, and the Orchestrator's observations log `.opencode/tmp/<issue>/observations.md` (improvement candidates captured while orchestrating).

---

## Artifact Flow

```mermaid
flowchart LR
    subgraph Intake
        BL[Backlog Issue]
    end

    subgraph Triage
        DM[Domain Model draft]
        DS[Design Assets draft]
        QAP[QA Plan draft]
        A2A[A2A working file<br/>.opencode/tmp/<issue>/triage.md]
        IP[Implementation Plan Issue]
    end

    subgraph Implementation
        IPCHK[Implementation Plan checklist<br/>- [ ] sub-tasks]
        WT[Worktree on spec/N]
        VR[Verification Comment]
    end

    subgraph Testing
        TR[Test Report / Tests Runs]
        VD[Verdict Comment]
    end

    BL --> DM
    DM --> A2A
    DS --> A2A
    QAP --> A2A
    A2A --> IP
    IP --> IPCHK
    IPCHK --> WT
    WT --> VR
    VR --> TR --> VD
    VD -->|fail - re-dispatch| IPCHK
```

---

## Production / Consumption Table

| Artifact | Producer | Consumer | Format | Location |
|----------|----------|----------|--------|----------|
| Backlog Issue | Product Owner | Orchestrator, Triage cluster | GitHub issue | Backlog #N |
| Domain Model | Software Architect (triage) | UI/UX Expert, QA Expert, Orchestrator | Markdown bullets (file:line) | `## Triage Plan` comment on the feature issue |
| Design Assets | UI/UX Expert (triage) | Developer, Tester | Mockups / component specs / images | `## Triage Plan` comment (links) |
| QA Plan | QA Expert (triage) | Orchestrator, Tester | Structured markdown | `## Triage Plan` comment |
| Triage A2A working file | State machine (auto-seeds on `intake → triage`) + Software Architect / UI/UX Expert / QA Expert | Triage cluster, Orchestrator | Markdown (per-agent `## <Agent>` sections + `## Discussion`) | `.opencode/tmp/<issue>/triage.md` (ephemeral, gitignored; auto-seeded) |
| Observations log | Orchestrator | Curator (input to the end-of-spec durable-lesson decision) | Markdown (agent-tagged, one line per blocker/pattern) | `.opencode/tmp/<issue>/observations.md` (ephemeral, gitignored) |
| Feature Test Suite | QA Expert (sole test author; seeds at triage), Tester (executes + expands) | Tester, later specs (regression) | Markdown checklists (`functional.md` / `regression.md` / `exploratory.md` / `smoke.md`) | `.opencode/tests/<feature>/` (durable, version-controlled via `tests-commit` → main) |
| Converged plan deliverable (`## Convergence: agreed` in the A2A file) | Orchestrator | State machine (triage exit guard) | `## Convergence: agreed` marker appended to `.opencode/tmp/<issue>/triage.md` | Feature issue #N (via `.opencode/tmp/<issue>/triage.md`) |
| Plan (`## Triage Plan` comment) | State machine (transition side-effect: assembles the plan draft from the A2A file and auto-posts it) | Developer pool, Tester | `## Triage Plan` timeline comment on the feature issue (seeded from the triage template) | Feature issue #N |
| Fix Plan (`## Fix Plan (round N)` comment) | Software Architect (drafts `.opencode/tmp/<issue>/fix-plan.md` from the tester's FAIL verdict); State machine (round-stamps + posts it) | Developer pool, Tester | Timeline comment: `## Failed ACs`, `## Root Cause (file:line)`, `## Fix Scope`, footer `*Authored by Software Architect*` | Feature issue #N |
| Plan Checklist | Software Architect (triage) | Developer pool | The `- [ ]` lines under `### Sub-issue Decomposition` in the plan comment — the work list developers execute on `spec/<N>` | Feature issue #N |
| Staffing Plan | Triage cluster | Orchestrator | Section of the plan comment | Feature issue #N |
| Timeline Comments (`## Triage Plan` / `## Developer <ST-id> — verification` / `## Development Summary` / `## Tests Runs` / `## Fix Plan (round N)` / `## Audit Verdict` / `## Pipeline Improvement` / `## Final Status`) | State machine (auto-posts drafts from `.opencode/tmp/<issue>/*.md` on transitions / `audit-record` / `record-improvement` / `close-issue`) | Pipeline readers | Markdown comments (`## <Title>`, `*Authored by <Agent>*`) | Feature issue #N |
| Feature PR | State machine (auto: created on `→testing`, merged on `testing→audit`) | Tester | GitHub PR | `spec/<N>` branch → `main` |
| Developer Verification Comment | Developer (one per developer) | Orchestrator | Markdown comment (`## Developer <ST-id> — verification`) | Feature issue #N |
| Test Report | Tester | Orchestrator, Product Owner | Markdown + evidence | Feature issue #N |
| Verdict Comment | Tester | Auditor, Orchestrator, Developer pool | Markdown comment (`## Tests Runs`) | Feature issue #N |
| Spike research record (spike profile) | Spike author role (drafts `.opencode/tmp/<N>/spike-record.md`); `developer` publishes it verbatim | Spike reviewer role, Auditor, Triage cluster | Markdown — slice A's top decision block + six pinned H2 headings | `research/spikes/<N>-<slug>.md` or `research/spikes/<N>-<slug>/README.md` |
| Spike Decision (`## Spike Decision` comment, spike profile) | Orchestrator (`spike-decide`) | Pipeline readers | Machine-posted comment (Outcome, Rationale, Revisit trigger, Time-box reading, Follow-up) | Feature issue #N |

---

## Templates

### Backlog Issue

> **Canonical template:** [templates/PO-issue-template.md](templates/PO-issue-template.md) — the full form lives there. Summary below.

```markdown
## Title
As a <specific role>, I can <outcome>, so that <value>

## Problem / Why now
<who is affected, the problem, why now — NO solutions>

## Intended users
<personas or roles; "Unknown — to be refined" is acceptable>

## Proposed behavior / Scope
<what we will build, in user terms; constraint of the slice>

## Success metrics
<business outcomes that prove it was worth building>

## Acceptance Criteria  (3-5 observable bullets; Gherkin only for complex cases)
- [ ] <observable, independently verifiable behavior>
- [ ] <...>
- [ ] <edge / negative case>

## Out of scope / constraints
<non-goals, dependencies, NFRs>

## Priority & value
<recorded as a standalone - **Priority:** P<n> line (n=0..3), rationale on the FOLLOWING line; an absent value stays empty | P0-P3 mirrored to the Project Priority field | RICE gut-check | Must/Should/Could/Won't | strategic goal>

## INVEST self-check + Ready statement
<Independent/Negotiable/Valuable/Estimable/Small/Testable all pass>

## Done statement
<reference the shared Definition of Done>

## Item type
<native GitHub Issue Type: Feature | Bug | Task — passed as --issue-type (Feature/Bug/Task only; backlog/impl-plan refused)>
<intake kind: user story | business story | technical story/task | spike | bug | NFR>
<classification applied by create-issue: one area:* label via --area; optional feature:* label(s) via --feature-label; revision:fix | revision:enhancement via --revises/--intent; no type:* label>
```

### Implementation Plan (`## Triage Plan` comment)

> **Canonical template:** [templates/triage-plan-template.md](templates/triage-plan-template.md) — the deliverable scaffold. Single-issue model: the plan is delivered as the **`## Triage Plan` timeline comment on the feature issue** — there is NO separate Implementation Plan issue. The `triage → implementation` transition auto-assembles the plan into the draft `.opencode/tmp/<issue>/triage-plan.md` (filling the `<issue>`, `<title>`, and `<backlog>` placeholders and every agreed section from the A2A file), then auto-posts it (no manual `update-plan` on the happy path — the action remains for edge/repair only).

**The triage A2A working file (`.opencode/tmp/<issue>/triage.md`) is NOT the deliverable.** It is the ephemeral (gitignored) working draft where the planners write their section drafts and deliberate — auto-seeded by the `intake → triage` transition. The plan comment on the feature issue is the deliverable; the A2A file is the scratch space the `triage → implementation` transition reads from when auto-assembling each agreed section.

**Feature Test Suites (`.opencode/tests/<feature>/`) ARE durable.** Unlike the A2A scratch, they are version-controlled (committed to `main` via `tests-commit`) and organized per **feature domain**, not per issue, so they accumulate and reuse across specs. Conventions: [`.opencode/tests/README.md`](../../.opencode/tests/README.md). The QA Expert (the sole test author) seeds them at triage (functional from the QA Plan, smoke boilerplate, regression scope) and declares the folder names as a `**Feature tests:**` line in its A2A section; the Tester executes + expands them (exploratory findings promote to functional); the `triage → implementation` transition persists the seeded suites via `tests-commit`, and the Tester persists results after execution.

The plan is one comment per feature, structured per-agent. Each `##` section is produced during Triage deliberation; the `triage → implementation` transition writes them into the plan from the A2A file:

| Section (`##`) | Content | Produced by |
|----------------|---------|-------------|
| Software Architect | The technical section of the plan — its subsection order and both number markers are declared in ONE place, `templates/triage-plan-template.md` (the plan's `- [ ]` sub-task lines are the work checklist) | Software Architect |
| UI/UX Expert | Design Assets (or "N/A") | UI/UX Expert |
| QA Expert | QA Plan (test-case table) | QA Expert |
| Summary | Goal + acceptance criteria | Orchestrator |
| Staffing Plan | Developer count, roles, effort, heuristic used | Orchestrator |
| Deployment Notes | Branch strategy, CI checks, infrastructure | Orchestrator |
| Risks & Mitigations | Blockers + fallbacks | Orchestrator |

**The `### Family Inheritance` record (optional) lives as a `###` subsection of `## Software Architect` (AC1 / #3596).** A continuation slice (`ST-2..N`) of a feature family fills it so the slice inherits its family's plan, accepted case law and QA suite rather than re-deriving them. Its fields: `- **Family:**` (the family key the `families --issue <N>` read renders — `revises:#<root>`, `feature:<slug>`, or `unlinked:#<id>` — which the planning-exit arm requires to byte-equal the COMPUTED key); `- **Inherited from:**` (exactly one `#<id>`, a member of that computed family); `- **Inherited:**` (a comma list from the closed vocabulary `plan`, `case-law`, `qa-suite` — each naming a NON-DRAFT source artifact: the source member's posted `## Triage Plan`, the named `### G-NNN` records in `references.md`, the source member's `**Feature tests:**` suite names); `- **Changed:**` (a comma list from `plan`, `case-law`, `qa-suite`, `contract`, `invariant`, or the literal `none` — what THIS slice changes that the family inherited); and `- **Coverage delta:**` (one `AC<n> -> inherited (#<src>)` or `AC<n> -> new` clause per AC id the issue body declares under `## Acceptance criteria`). The alternative decline form is `- **No family link:** <reason>`, legal ONLY for a one-member family. Because it is a `###` subsection (not a `##` section) it survives the plan assembly's section grafting with the assembly key list unchanged, and the A2A file is the same single working file [above](#implementation-plan-triage-plan-comment). The record is OPTIONAL: an absent record adds no check — the planning-exit [continuation arm](state-machine.md) validates it only when present, and its four refusal keys are `family_inheritance_key_mismatch` / `_foreign_source` / `_ac_coverage` / `_false_decline`.

```markdown
# Implementation Plan #<issue> — <title>

> Backlog: #<backlog> — filled from the agreed triage drafts.

## Software Architect
<!-- subsection order + the two number markers: docs/agentic-pipeline/templates/triage-plan-template.md
     (the ONE declaration - do not restate the subsection list here) -->
- [ ] Sub-task 1: <intent + non-goals + EARS # + **Files owned:** <paths>>

## UI/UX Expert
### Design Assets (or "N/A")

## QA Expert
### QA Plan
| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|

## Summary
## Staffing Plan
## Deployment Notes
## Risks & Mitigations
```

### Implementation checklist (the work list)

There are **no sub-issues and no tester issue** — `generate-work` was removed (PO decision). The plan's `### Sub-issue Decomposition` `- [ ]` lines ARE the work list: each line carries intent (goal + why), non-goals, the EARS requirement IDs it satisfies, and its `Files owned:` list. Developers work these checklist items directly on the feature's `spec/<N>` branch (worktree detached at its tip, per the [developer playbook](playbooks/developer.md)) and each reports via a per-developer `## Developer <ST-id> — verification` comment on the **feature** issue.

### Timeline comments (the issue narrative)

The feature issue's timeline is built from the **structured phase comments** the state machine auto-posts from drafts in `.opencode/tmp/<issue>/` on every transition, `audit-record`, `record-improvement`, and `close-issue` (`post-comments` flushes pending drafts manually). Each draft must carry an `*Authored by <Agent>*` footer (anti-spoofing) and is consumed (deleted) after posting. The issue BODY is the single PO Backlog — no `## PO Backlog` comment is posted.

| Draft file | Comment title | Posted at |
|------------|---------------|-----------|
| `triage-plan.md` | `## Triage Plan` | triage → implementation |
| `dev-verify-<ST-id>.md` | `## Developer <ST-id> — verification` | implementation — one per developer, via the `comment` action |
| `dev-summary.md` | `## Development Summary` | implementation → testing (the assembled roll-up) |
| `fix-plan.md` | `## Fix Plan (round N)` | rework re-entry into implementation (`testing → implementation`, or an audit restart) — authored by the **Software Architect** from the tester's FAIL verdict; retry rounds only |
| `tests-runs.md` | `## Tests Runs (round N)` | testing — carries the tester's verdict; the verification gate reads it (the only evidence source) |
| `audit-verdict.md` | `## Audit Verdict` | audit — the Auditor's one structured verdict, via `audit-record` |
| `pipeline-improvement.md` | `## Pipeline Improvement` | post-audit — the Curator's ONE improvement comment, via `record-improvement` |
| `final-status.md` | `## Final Status` | done — outcome + doc-sync + metrics + merged PRs, via `close-issue --to-phase done` |

### Fix Plan (retry rounds)

> **Canonical template:** [templates/Fix-plan-comment-template.md](templates/Fix-plan-comment-template.md)

On a rework re-entry the full plan is never re-posted. The fix scope is a design decision, so it is authored by the **Software Architect** — dispatched by the Orchestrator with the tester's FAIL verdict BEFORE the feature re-enters implementation. The architect diagnoses the root cause (code + telemetry research is its scope, never the orchestrator's) and drafts `.opencode/tmp/<issue>/fix-plan.md` (`## Failed ACs`, `## Root Cause (file:line)`, `## Fix Scope`, ending `*Authored by Software Architect*`). The state machine posts it as the machine-stamped `## Fix Plan (round N)` timeline comment and consumes both it and any pending plan draft (nothing double-posts). **One channel (H2):** the fallback compaction was removed; without an authored draft a rework round posts no Fix Plan (the Architect must author it). A stray `fix-plan.md` on a first entry is never posted.

### Test Report

```markdown
## Test Report — Feature #N

| Test case | Expected | Result | Evidence |
|-----------|----------|--------|----------|
| TC-1 | <...> | PASS | ![screenshot](url) |
| TC-2 | <...> | FAIL | <log excerpt> |

## Summary
- Total: X / Passed: Y / Failed: Z
- Failed: TC-2 — re-dispatched to the plan's checklist with expected-vs-actual and repro steps.
- Verdict: PASS / FAIL
```

### Developer Verification Comment

> One per developer, posted via the `comment` action on the FEATURE issue. The header is `## Developer <ST-id> — verification`; it ends `*Authored by Developer*`. The assembled `## Development Summary` (from `dev-summary.md`) remains the transition-flushed roll-up across the pool.

```markdown
## Developer ST-<id> — verification

- Files changed: <summary>
- Build: PASSED / FAILED
- Tests: <P passed, F failed>
- Acceptance criteria: <X/Y met>
- Scope notes: <files changed, anything outside scope, regression invariants preserved>
- Notes: <implementation decisions within scope>

*Authored by Developer*
```

### Spike Decision (spike profile)

> One per spike-profile issue, posted by the Orchestrator's `spike-decide` action (machine-owned `## Spike Decision` header + `*Authored by orchestrator*` footer). The outcome vocabulary is closed: `adopt`, `reject`, `inconclusive`.

```markdown
## Spike Decision

- **Outcome:** adopt
- **Rationale:** <text>
- **Revisit trigger:** <condition or date>
- **Time-box reading:** <elapsed / box / spend>
- **Follow-up:** #3600, #3601        (or: none)

*Authored by orchestrator*
```

### Spike Pre-registration (planning, spike profile)

> A `### Spike Pre-registration` block in the plan (the A2A file), required at the planning exit for a spike-profile issue — the `pre-registration` gate. Its four labels are the gate's literals.

```markdown
### Spike Pre-registration

- **Question:** <the question the spike answers>
- **Options:** <the options under consideration>
- **Falsification criteria:** <what would falsify each option>
- **Time-box:** <the hard time-box>
```

The published spike research record lives at `research/spikes/<N>-<slug>.md` or `research/spikes/<N>-<slug>/README.md` (the research-record path — a record, not code; authored in `.opencode/tmp/<N>/spike-record.md` and published verbatim by the `developer` capsule).

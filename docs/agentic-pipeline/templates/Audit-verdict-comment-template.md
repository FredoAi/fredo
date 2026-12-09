# Audit Verdict Comment Template

> Drafted by the **Auditor** as `.opencode/tmp/<issue>/audit-verdict.md`, posted as the `## Audit Verdict` timeline comment by the `audit-record` action. This is the Auditor's **ONE** structured message per audit — the verdict plus the per-AC re-derivation against the evidence the record holds. The Auditor is read-only: this comment is its only output; it never edits the work.

<!-- The verdict line MUST be the first content line: "Verdict: **SUCCESS**" or "Verdict: **RESTART → <phase>**". -->

Verdict: **SUCCESS**

## Integrity gate

- `verify`: INTEGRITY OK — the event/error logs are append-only and unmodified.

## Per-AC re-derivation

| AC | Verdict | Evidence in the record | Basis |
|----|---------|------------------------|-------|
| AC1 | PASS | <the recorded evidence — the `## Tests Runs` row and its live receipt> | <how the plan's stated observable is met> |
| AC2 | PASS | <recorded evidence> | <...> |
| AC3 | UNVERIFIED | <named blocker: the specific tool failure / environment wedge / data absence, with the command or query attempted> | <why it cannot be judged — never a guess> |

> **The two rules this table is judged by.** (1) **The row key IS the declared id** — `AC<n>`, taken
> from the issue body's `## Acceptance criteria` numbered bullets. A row keyed with any other
> vocabulary matches no declared id, so it judges nothing and the verdict is refused. (2) **The
> judged cell must carry `PASS`/`FAIL`/`UNVERIFIED`** — anything else leaves that criterion unjudged.

<!-- Every acceptance criterion maps to the evidence the record actually holds.
     A PASS with no supporting evidence is a false PASS and is rejected.
     An UNVERIFIED/FAIL row MUST name its blocker — a bare UNVERIFIED is returned, not accepted.
     Judge from the record (the audit bundle + the `## Tests Runs` verdict), never from the author's reasoning. -->

## Verdict rationale

- <SUCCESS: every AC is supported by evidence in the record and the integrity gate passed — state it plainly.>
- <RESTART: the phase to re-enter, the structured root cause (`defect` | `technique` | `environment` | `scope`), and the missed-AC list the next round must complete — this list is the retry context every re-dispatched agent reads.>
- <RESTART KIND, stated explicitly: **product** (a criterion is unmet because the product is wrong) or **evidence-completeness** (every driven limb is green; the record does not support the conclusion). Where several restarts have accumulated on this spec, say what each one was — a round count alone reads as churn, and the reader cannot tell a converging loop from a thrashing one.>

<!-- Two rulings this template exists to make explicit.
     (1) RESTART KIND. A reader who sees N rounds assumes churn unless told otherwise. Say which restarts
         alleged a product defect and which only completed the record. A run in which NO restart alleged a
         defect that did not exist is converging, and that is a different thing from a run that keeps
         discovering real failures.
     (2) A DISCLOSED LIMITATION vs A DISCLOSED BROKEN INSTRUMENT. A limitation is a method gap the plan
         pre-scoped — it ships documented and needs no owner. A broken instrument has a reproducible cause
         and a named fix location; if the SAME failure with the SAME cause has now appeared in a second
         consecutive round, the disclosure is not the remedy — rule it an ownerless standing defect, name
         the owning role and the round count, and do not file it among the limitations. Each round that
         discloses a chronic defect competently reads as diligence, which is exactly why it persists. -->

*Authored by Auditor*

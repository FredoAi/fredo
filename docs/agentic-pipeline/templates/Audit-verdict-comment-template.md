# Audit Verdict Comment Template

> Drafted by the **Auditor** as `.opencode/tmp/<issue>/audit-verdict.md`, posted as the `## Audit Verdict` timeline comment by the `audit-record` action. This is the Auditor's **ONE** structured message per audit — the verdict plus the per-AC re-derivation against the evidence the record holds. The Auditor is read-only: this comment is its only output; it never edits the work.

<!-- The verdict line MUST be the first content line: "Verdict: **SUCCESS**" or "Verdict: **RESTART → <phase>**". -->

Verdict: **SUCCESS**

## Integrity gate

- `verify`: INTEGRITY OK — the event/error logs are append-only and unmodified.

## Per-AC re-derivation

| AC | Verdict | Evidence in the record | Basis | Channel |
|----|---------|------------------------|-------|---------|
| AC1 | PASS | <the recorded evidence — the `## Tests Runs` row and its live receipt> | <how the plan's stated observable is met> | REPRODUCED — `powershell -File .opencode/scripts/test-scripts.ps1` @ `<sha7>` — `Total: 452, Passed: 452` |
| AC2 | PASS | <recorded evidence> | <...> | RE-DERIVED — `playbooks/auditor.md:49-56` (substitute channel: source read; strength: weaker than an executed reading) |
| AC3 | UNVERIFIED | <named blocker: the specific tool failure / environment wedge / data absence, with the command or query attempted> | <why it cannot be judged — never a guess> | RE-DERIVED — <the record read that established the blocker> (strength: <what the reading cannot rule out>) |

> **The two vocabularies of the trailing `Channel` cell.** **`REPRODUCED`** — the Auditor
> *executed the instrument in this audit* and quotes its own output; the cell carries the
> command, the commit it ran at, and the verdict line it printed. **`RE-DERIVED`** — a source
> or record read; the cell names the substitute channel **and its strength** (G-534). The two
> are not degrees of confidence in one reading: a re-derived row is the honest form when the
> instrument is not held or the reading is not executable, and it must say so rather than
> borrow the reproduction's word. Both worked cells above are examples, not defaults.

> **The two rules this table is judged by.** (1) **The row key IS the declared id** — `AC<n>`, taken
> from the issue body's `## Acceptance criteria` numbered bullets. A row keyed with any other
> vocabulary matches no declared id, so it judges nothing and the verdict is refused. (2) **The
> judged cell must carry `PASS`/`FAIL`/`UNVERIFIED`** — anything else leaves that criterion unjudged.

> **The rule that governs the `Channel` cell: malformed is NOT POSTED.** A row whose `Channel` cell
> is missing, or names neither vocabulary, is malformed; so is a `REPRODUCED` row that does not
> name the command **and** the commit it ran at (the verdict line belongs with them). A malformed
> draft is the Auditor's own to fix before it is posted — `audit-record` cannot refuse it
> (`domain/verdict.rs` keys cell 1 and judges cell 2 only), so the refusal lives here and in the
> Auditor's definition of done, never in the parser. The column is **last** for the same reason:
> an inserted column would shift `Verdict` out of cell 2 and silently unjudge every row.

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

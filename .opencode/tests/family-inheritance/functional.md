# Family inheritance functional tests

Durable suite for the continuation-slice inheritance surface (Spec #3596): the
`### Family Inheritance` plan record, the planning-exit arm that validates it, and the
batched `record-improvement --family-pass` family pass.

**Verification policy: `static`** — this slice has no app, webview or telemetry surface. The
executable oracle is the committed offline harness `.opencode/scripts/test-scripts.ps1` (run
under its mock-GitHub world), plus reads of committed source/doc paths and the machine's own
command outputs. No row can cite `telemetry_spans`.

> **Ownership.** The harness pins these rows read are **ST-6's Work item**
> (`.opencode/scripts/test-scripts.ps1` is not QA-editable); the parser and the arm are
> **ST-2's**; the batched call is **ST-5's**; the guidance carriers are **ST-1 / ST-3 / ST-4's**.
> A row whose owning sub-task has not landed is UNVERIFIED, not PASS.

**Baseline is relational, never a literal.** Record `git rev-parse` of the fork tip
(`37077467`) and the harness's four summary lines (`Total:` / `Passed:` / `Failed:` /
`Skipped:`) there. At the tested tip, `Total:` must equal the fork-point `Total:` **plus the pin
count the pin owner declares**, `Passed:` must equal `Total:`, and no `Failed:` line may appear.

**How a row is read.** A PASS quotes the pin's own printed name line verbatim plus the four
summary lines; a committed-path row quotes the path, the exact string and the executed count of
matches; the census leg quotes the wrapper's `EXITCODE=` line. A FAIL records the command, its
full output and the tree condition; a row that cannot run is UNVERIFIED with its reason.

---

- [ ] F-1 (R-1.3 / ST-1 — the record grammar is authored in BOTH carriers). Read
  `docs/agentic-pipeline/templates/triage-plan-template.md` and
  `docs/agentic-pipeline/playbooks/software-architect.md`. Expected: each names the heading
  `### Family Inheritance` and the field markers `- **Family:**`, `- **Inherited from:**`,
  `- **Inherited:**`, `- **Changed:**`, `- **Coverage delta:**`, `- **No family link:**` (the
  decline marker as the documented alternative form), plus the closed vocabularies
  `plan, case-law, qa-suite` and `plan, case-law, qa-suite, contract, invariant` and the literal
  `none`; the markers sit on ordinary body lines (not inside a fence), so the subsection survives
  the plan assembly's grafting with the assembly key list unchanged.
  **Reddening mutation:** rename `Coverage delta:` to `Coverage:`, or fence the example — the
  quoted marker disappears. The shipped template carries neither marker, so report the count per
  carrier (2 carriers x 7 markers).
  **Owner: ST-1.**

- [ ] F-2 (R-1, R-2, R-4 / pin P1, both directions — the no-record world converges UNCHANGED,
  and a well-formed record is admitted by the same gate).
  (a) `powershell -File .opencode/scripts/test-scripts.ps1` and quote the PASS line for each of
  the two existing no-record pins, verbatim: `Triage exit gate requires a converged plan
  deliverable (A2A file)` and `triage->implementation auto-assembles plan + work + tests` — both
  seed a converged plan carrying NO record.
  (b) The new record pin (ST-6) PASSes: it seeds a converged plan carrying a well-formed record
  whose `Family:` byte-equals the computed key and asserts the plan-assembly line with no
  `BLOCKED:` line.
  **Reddening mutation:** make the record mandatory — (a) then refuses on both pins; or edit one
  of the two named pin bodies to plant a record — the control stopped controlling (G-577). The
  defect world reads (b) as a refusal while (a) stays green only by also planting a record.
  **Owner: ST-2 (arm) + ST-6 (pins).**

- [ ] F-3 (R-1.2 / ST-1, ST-2 — every class named in `Inherited:` cites a NON-DRAFT artifact that
  RESOLVES). Per class: `plan` names the source member's POSTED `## Triage Plan` and the citation
  resolves by reading that issue's comments; `case-law` names `### G-NNN` record ids present in
  `docs/agentic-pipeline/playbooks/references.md`; `qa-suite` names suite folders under
  `.opencode/tests/` that exist as committed directories. Report, per class, the artifact resolved
  and the read that resolved it.
  **Reddening mutation:** point the suite citation at a folder that does not exist (the
  resolution read fails), or cite a consumed draft (a `.opencode/tmp/` path, a fix-plan or a
  tests-runs draft) — the pre-change tree carries no citation at all.
  **Owner: ST-1 / ST-2.**

- [ ] F-4 (R-4.2 / pin P2 — a `Family:` differing from the computed key REFUSES, naming BOTH
  values). Expected: the refusal line carries `family_inheritance_key_mismatch`, the declared
  value AND the computed key.
  Leg (a): a member of a two-member `revises` chain (true key `revises:` plus its lineage root)
  declares a DIFFERENT key. Leg (b): an issue with no family edge (key form `unlinked:` plus its
  own issue number) declares a `revises` or `feature` key. Leg (c) positive: the same fixture
  declaring its true key is admitted.
  **Reddening mutation:** drop the byte-equality check — (a) and (b) then print the assembly
  line while F-2(b) stays green, so this row is the only one that reddens.
  **Data:** the committed two-member family fixture (root id 936001, member 936002 revising it).
  **Owner: ST-2.**

- [ ] F-5 (R-4.3 / pin P3 — an `Inherited from:` outside the computed member set REFUSES, naming
  the member set). Expected: the refusal line carries `family_inheritance_foreign_source` and the
  enumerated member set.
  Leg (a): an id belonging to a DIFFERENT family in the same fixture population. Leg (b)
  positive: the true sibling id is admitted.
  **Reddening mutation:** compare against the family's own id only — leg (a) then passes, which is
  the hole "never silently merged into another family" exists to close.
  **Owner: ST-2.**

- [ ] F-6 (R-2.2 / pin P4 — the coverage field covers every DECLARED id exactly once). Expected:
  (a) a body declaring five numbered acceptance-criteria bullets with four clauses refuses,
  carrying `family_inheritance_ac_coverage` and the MISSING id; (b) a duplicated clause for one
  declared id refuses, naming that id; (c) exactly one clause per declared id is admitted. The
  declared-id set is read through the shipped declaration helper, not by counting bullets a second
  way. Report the declared count and the clause count for each leg.
  **Reddening mutation:** compare clause COUNT against declared-id count only — (b) then passes
  while (a) still reddens; that is why (a) and (b) are separate legs.
  **Owner: ST-2.**

- [ ] F-7 (R-4.4 / pin P5, decline-REFUSED branch — a false decline REFUSES). Expected: a
  `No family link:` reason on an issue whose computed family has MORE than one member refuses,
  carrying `family_inheritance_false_decline` and naming the member set.
  **Reddening mutation:** accept any decline reason without computing the family — the fixture
  proceeds while F-8 stays green.
  **Owner: ST-2.**

- [ ] F-8 (R-4.4 / pin P5, decline-ACCEPTED branch — a legitimate decline is ADMITTED). Expected:
  a `No family link:` reason with a NON-EMPTY justification on a one-member family is admitted —
  the assembly line prints, no `BLOCKED:` line does.
  **Reddening mutation:** drop the non-empty-reason check (an empty reason then passes), or make
  the arm refuse every decline (F-8 reddens while F-7 stays green).
  **Owner: ST-2.**

- [ ] F-9 (R-4.1, R-4 / ST-2 — the arm is READ-ONLY on the refusal path). Expected: after driving
  the gate to a refusal, the evaluating issue's event log is byte-identical and line-count-identical,
  and the mock store's issue document is byte-identical; the refusal is the only new output.
  **Reddening mutation:** append an event from the arm — the before/after comparison reddens. The
  byte equality is the CONTROL for the no-write behaviour, never the behaviour assertion (G-585).
  **Owner: ST-2.**

- [ ] F-10 (R-3 / pin P7, success arm — ONE id, ONE comment on the HOME member, one event per
  member). Setup: two linked members both recorded in the post-audit phase; the call names the
  issue's own computed family key. Expected: exactly ONE `GUARDRAIL ID ALLOCATED:` line; the id is
  the SAME on both members' `pipeline.improvement` events; each event carries `familyKey` equal to
  the passed key and `familyPass` true; exactly ONE `## Pipeline Improvement` comment is added and
  it lands on the family's HOME member (the root, lowest-id tiebreak) carrying a
  `**Family pass:**` line that names the key and both member ids; the sibling's comment count is
  unchanged.
  **Reddening mutation:** allocate per member (two allocated-id lines, the two events disagreeing);
  post per member; drop `familyKey`/`familyPass`; comment on the sibling.
  **Owner: ST-5.**

- [ ] F-11 (R-3.2 / pin P7, refusal arms — a wrong key or fewer than two post-audit members posts
  NOTHING). Expected: leg (a) a key other than the issue's computed family key refuses, naming the
  computed key; leg (b) a family with only ONE member recorded in post-audit refuses. In both legs
  every member's comment count and event count are UNCHANGED and the refusal is the only new
  output.
  **Reddening mutation:** post the comment before validating the key — leg (a) then moves a
  comment count while F-10 stays green.
  **Isolation control:** include one non-addressed sibling whose counts must also be unchanged.
  **Owner: ST-5.**

- [ ] F-12 (R-3.3 / ST-5, ST-4 — the post-audit success conditions stay PER MEMBER). After a
  batched pass over two members: sibling A (a `pipeline.improvement` event present, but its branch
  does not descend from the main tip) still REFUSES the post-audit success exit, naming the branch
  condition; sibling B (all three conditions satisfied) proceeds; NEITHER member gains an
  `audit.verdict` event (the pass is not an audit, and the audit verdict stays per-spec).
  **Reddening mutation:** relax the gate to "any addressed member satisfied" — A then proceeds
  while F-10 stays green.
  **Owner: ST-5 / ST-4.**

- [ ] F-13 (R-3.1 / ST-5 — the single-spec call is unchanged). Expected: a `record-improvement`
  call WITHOUT the family flag behaves as today — one `IMPROVEMENT COMMENTED:` line, exactly one
  `## Pipeline Improvement` comment, exactly one `pipeline.improvement` event carrying `round` and
  `guardrailId` and NO `familyKey` and NO `familyPass`, and ONE outcome spelling for the action in
  the outcome census.
  **Reddening mutation:** route the single-spec call through the batched path — an extra attribute
  appears while F-10 stays green.
  **Owner: ST-5.**

- [ ] F-14 (R-5, R-5.2 / pin P6 — a family-wide contract or invariant change is planned and
  tested IN-SLICE). Expected: (i) both carriers declare `contract` and `invariant` as declarable
  `Changed:` values (F-1's census); (ii) a record declaring `Changed: contract` is still admitted
  by the SAME gate with the SAME required-heading set, the SAME size-cap arm and the SAME
  placeholder arm — the existing size-cap and placeholder control pins stay green on that fixture,
  and a legal contract record is not over-refused; (iii) for every acceptance criterion whose
  coverage clause reads as new, the plan under test carries at least one data row bound to that
  criterion's requirement id AND a sub-task in the decomposition owns it — report the executed
  count of bound rows per such criterion.
  **Named limitation (honest form).** Leg (iii) has NO machine check BY DESIGN — the planning gate
  never reads the QA table — so the step that catches a breach is reading this census against its
  own stated predicate, never a machine verdict.
  **Reddening mutation:** delete the bound row from the planted fixture plan — leg (iii)'s count
  for that criterion reads zero.
  **Owner: ST-1 / ST-2 / ST-3.**

- [ ] F-15 (R-2, R-3.1 / ST-4 — the dispatch guidance invents no phase, label or role). Expected:
  the orchestrator playbook carries the continuation-slice route (which family artifacts are
  inherited, what a slice's own delta must still plan, test and audit) and the batched post-audit
  route; the curator playbook carries the one-record-per-family-pass rule and names the batched
  call; neither names a new phase, label, role or second curator actor; the phase model and the
  label vocabulary are unedited.
  **Reddening mutation:** add a phase or a label "to keep the guidance tidy" — the empty-diff
  construction leg reddens, as do the existing phase/label pins.
  **Owner: ST-4.**

- [ ] F-16 (R-5.2, R-2.2 / ST-3 — the QA-side mapping rule is authored and the suite-persistence
  path stays single). Expected: the QA playbook carries (a) the inherited suite is a CITATION of
  the source member's declared suite names, never a second persistence path; (b) a slice's own
  acceptance criteria are mapped onto the inherited plan; (c) a criterion the inherited suite does
  not cover ADDS coverage rather than passing by inheritance. The persistence parser and its
  first-entry-only call site are unedited, and this spec's own landing persisted the suite folder
  with a file count equal to the folder's committed population.
  **Reddening mutation:** state inheritance as "do not author a suite" — a slice with a new
  criterion then ships uncovered while this row's census stays green.
  **Owner: ST-3.**

- [ ] F-17 (R-1, R-2, R-3 / ST-6 — the machine's contract and the operator skill carry the new
  arms, and no carrier holds a second policy class). Expected: `docs/agentic-pipeline/state-machine.md`
  documents the record, the four refusal keys and the batched call in its guard/action tables;
  `docs/agentic-pipeline/artifacts.md` places the record among the plan artifacts; the
  pipeline-state skill documents the flag and the two additive event attributes; NO carrier in the
  landing set restates a verification-policy class (the declaration stays single, G-007). Report
  the carrier x item count and the policy-declaration occurrences in the landing set.
  **Reddening mutation:** add the class word to a playbook — the single-declaration census then
  reports two occurrences.
  **Owner: ST-6.**

- [ ] F-18 (NFR-2, NFR-3 / ST-2, ST-5 — ONE family computation and no measurement surface is
  touched). Expected: an empty diff against the pinned fork tip `37077467` over the family module,
  the final-status KPI module, the metrics module, the phase model and the pipeline config; and the
  shipped family read resolves a recorded multi-member chain, rendering the key form `revises:`
  plus that chain's lineage ROOT (never the immediate parent) — the value the record's `Family:`
  field must byte-equal.
  **Reddening mutation:** re-derive the key via a shallow parent lookup — a four-deep chain then
  renders the wrong root. A zero-member population is a FAILED instrument, never a pass.
  **Data:** the recorded chains the plan's census names (three chains, eight ids); the read is the
  shipped `families` verb, an ungated read.
  **Owner: ST-2 / ST-5.**

- [ ] F-19 (NFR-4, NFR-5 / every ST via the harness). Developer leg: the pipeline crate builds
  with ZERO warnings and no added dependency (its manifest is unedited). Tester leg:
  `powershell -File .opencode/scripts/test-scripts.ps1` exits 0, prints `Passed:` equal to
  `Total:` with no failure line, and `Total:` equals the fork-point total plus the pin count the
  pin owner declares.
  **Reddening mutation:** suppress a warning or add a dependency; delete a pin (`Total:` shrinks —
  lost coverage); add a pin without declaring it in the count (the count leg reddens).
  **Owner: ST-6 (pins) + the developer (build).**

- [ ] F-20 (R-2, R-4, NFR-1 / ST-1, ST-3, ST-4, ST-6 — the pre-existing guidance pins and the
  template's shape stay green under the edits).
  (a) Quote the PASS line, verbatim, for each of these pre-existing harness pins:
  `playbook-ceilings: green-root`, `playbook-ceilings: lowered-targets (three trim targets are
  literals)`, `playbook-ceilings: selftest-count`, `playbook-duplication: pristine (delta form,
  new=0)`, `references-query P14: playbook References route (last line, <=130 chars, negative
  control)`.
  (b) The planning-exit census's template arm still accepts the template: the FIRST subsection of
  the software-architect section is the triage census and both number markers are present — the
  census instrument is the orchestrator's; the tester independently reads the template for that
  order and those markers.
  **Reddening mutation:** let a governed playbook grow past its recorded ceiling, or raise a
  ceiling without re-cutting its literal target; introduce a NEW duplicated prose region; place
  the record example BEFORE the census in the template; drop a number marker. Each reddens its own
  named pin.
  **Owner: ST-1 / ST-3 / ST-4 / ST-6.**

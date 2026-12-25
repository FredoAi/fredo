# Family inheritance exploratory probes

Unscripted edge/failure probes for the continuation-slice inheritance surface. A confirmed finding
PROMOTES into `functional.md` as a new `F-` row (keep the origin note) and is reported to the QA
Expert, who owns the suite.

**Verification policy: `static`** — every probe below is driven in the offline harness's mock
world or read from a committed path. Probe one at a time, note the exact command and the tree
condition, and never invent a surface the machine does not have.

---

- [ ] E-1 What happens when the record is present but the working plan file was re-seeded by a
  restart (post-audit or implementation re-entry)? Expected: the arm reads the CURRENT file, so a
  record that lived only in the pre-restart draft has no effect — and a record present in the
  re-seeded file is evaluated. Probe both orders.
- [ ] E-2 What happens when a family has FOUR members (a transitive chain) and the record's
  `Family:` names the immediate parent's key instead of the lineage root? Expected: refusal naming
  both values; the read's key is the ROOT. Probe the deepest chain the record actually holds.
- [ ] E-3 What happens when two members of one family are both in post-audit, but only the sibling
  (not the home member) carries the `pipeline.improvement` event? Expected: the batched call's
  refusal arm and the per-member gate read differently — record which one refuses and whether the
  batched call may name a key whose home member has not yet passed.
- [ ] E-4 What happens when `Coverage delta:` lists a clause for an acceptance-criteria id the issue
  body does not declare (an EXTRA clause), while every declared id is covered once? Expected: report
  the observed behaviour — either refusal naming the extra id or admission — and flag the reading
  if the contract does not say which, because the either/or branches in F-6 cover omission and
  duplication only.
- [ ] E-5 What happens when the issue body's acceptance-criteria section is ABSENT or empty (so the
  declared-id set is empty) while the record carries coverage clauses? Expected: report the observed
  behaviour and whether an empty declared set is a refused input or an admitted one. Flag it if the
  contract is silent, since an empty population can make a coverage check vacuous.
- [ ] E-6 What happens when the record is planted on an issue whose family key comes from the
  `feature:` edge (a fixture world — the record has no live `feature:` members)? Expected: the
  byte-equality rule applies to whichever key form the read renders; probe that the arm is not
  hardcoded to the `revises` form.
- [ ] E-7 What happens when `Inherited from:` names the issue ITSELF? Expected: the self-citation is
  either admitted (it is a member) or refused; report which, and whether the citation then resolves
  to a non-draft artifact at all.
- [ ] E-8 What happens on a RESCOPE re-entry (implementation → planning), where the plan file is
  re-seeded fresh? Expected: the re-converged plan may drop or change the record, and the arm's
  verdict follows the re-converged file. Probe that no earlier verdict is cached.
- [ ] E-9 What happens when the batched call is repeated for the SAME family key (two passes over
  one family)? Expected: report whether the second pass allocates a second guardrail id and posts a
  second comment on the home member, and whether any per-member gate is satisfied twice. The reading
  is a probe, not a contract — a dedupe that silently swallows the second pass is as notable as a
  double allocation, so report which world the tree is in.
- [ ] E-10 Does the refusal message for each arm survive a plan with unusual whitespace (the fields
  indented, a blank line between fields, a field repeated)? Expected: report which of these the
  parser tolerates and which refuse, so the grammar the two carriers document and the parser's real
  input envelope can be reconciled.

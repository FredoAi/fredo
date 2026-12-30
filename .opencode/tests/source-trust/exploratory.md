# source-trust — Exploratory

> Unscripted probes for the source-trust standard (#3540). A confirmed finding **promotes** to
> `functional.md` as a new `F-` case (keep the origin note). Nothing here is a required PASS;
> record what you observed and the command or quoted lines that produced it.
>
> Scratch copies go under `.opencode/tmp/3540/probe/` (gitignored, tester-writable). Never edit a
> committed document in place to probe it.

## Probe prompts

- [ ] **E-1 — does the tier table really classify a candidate source into ONE class?** Read the
      standard's `## Source tiers` table and try three borderline candidates: a peer-reviewed
      empirical paper (expect `A0`), a vendor API reference (expect `A`), a named-maintainer blog
      post (expect `B`). Record whether any candidate fits two rows at once, and whether a
      textbook / edited academic volume lands in `B` as the standard says.
- [ ] **E-2 — a `[load-bearing]` claim whose ledger `supports` names a DIFFERENT claim id.** Read
      the worked example's `## Findings` and `## Evidence ledger`; check whether the cross-match
      in F-5 would catch a row whose `supports` names a claim that is not tagged `[load-bearing]`
      (or names no claim at all). Record whether the example carries any such orphan row.
- [ ] **E-3 — the refused example's only support.** In `## Labelled example — refused`, list the
      class id(s) of every ledger row that supports the refused claim. Confirm it is a preprint,
      a `C` source or an `UNVERIFIED` lead — and NOT an `A0`/`A`/`B` entry. Record what you read.
- [ ] **E-4 — the access-gap example's outcome.** Does `## Labelled example — access gap` return
      the record's `Outcome` as `inconclusive`, or mark the claim `UNVERIFIED`, or both? Record
      which arm the example demonstrates and whether the standard's rule names the same arm(s).
- [ ] **E-5 — the `references.md` pointer bullet's prose.** After the ST-4 edit, does the new
      bullet share any 160-character window with a governed playbook or a
      `docs/agentic-pipeline/reference/*.md` file? Run the duplication check in delta mode
      (regression R-2) and record `hits` and `new`; a `new` above 0 is the finding.
- [ ] **E-6 — `common-rules.md` §1 (research discipline) after the re-cut.** PTR-1 names §1 and §3.
      Confirm §1's research bullets still read as before (the re-cut belongs to §3), and quote any
      §1 line that changed.
- [ ] **E-7 — the two README index rows.** In `docs/agentic-pipeline/README.md`, check that the
      standard's row is in the Document Index table and the template's row is in the Templates
      table (not swapped, not both in one table). Quote both rows.
- [ ] **E-8 — the `accessed` dates.** List every `accessed` value in the worked example's ledger.
      Record any date in the future or with a non-ISO format (`YYYY-MM-DD` is the contract).
- [ ] **E-9 — a claim with TWO corroborating rows.** If the worked example carries a corroborated
      claim, confirm both rows share the same `supports` value and that they come from two
      independent sources (not the same URL twice). Record the pair.
- [ ] **E-10 — the `## Review` section's pointer.** Read the worked example's `## Review`: does it
      name the reviewer role `tester` and point at the issue's `## Tests Runs` without stating a
      fabricated pass/fail outcome? Record the quoted lines.

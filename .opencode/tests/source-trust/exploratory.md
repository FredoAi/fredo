# source-trust — Exploratory

> Unscripted probes for the source-trust standard (#3540). A confirmed finding **promotes** to
> `functional.md` as a new `F-` case (keep the origin note). Nothing here is a required PASS;
> record what you observed and the command or quoted lines that produced it.
>
> Scratch copies go under `.opencode/tmp/3540/probe/` (gitignored, tester-writable). Never edit a
> committed document in place to probe it.

## Probe prompts

- [x] **E-1 — does the tier table really classify a candidate source into ONE class?** Read the
      standard's `## Source tiers` table and try three borderline candidates: a peer-reviewed
      empirical paper (expect `A0`), a vendor API reference (expect `A`), a named-maintainer blog
      post (expect `B`). Record whether any candidate fits two rows at once, and whether a
      textbook / edited academic volume lands in `B` as the standard says.
- [x] **E-2 — a `[load-bearing]` claim whose ledger `supports` names a DIFFERENT claim id.** Read
      the worked example's `## Findings` and `## Evidence ledger`; check whether the cross-match
      in F-5 would catch a row whose `supports` names a claim that is not tagged `[load-bearing]`
      (or names no claim at all). Record whether the example carries any such orphan row.
- [x] **E-3 — the refused example's only support.** In `## Labelled example — refused`, list the
      class id(s) of every ledger row that supports the refused claim. Confirm it is a preprint,
      a `C` source or an `UNVERIFIED` lead — and NOT an `A0`/`A`/`B` entry. Record what you read.
- [x] **E-4 — the access-gap example's outcome.** Does `## Labelled example — access gap` return
      the record's `Outcome` as `inconclusive`, or mark the claim `UNVERIFIED`, or both? Record
      which arm the example demonstrates and whether the standard's rule names the same arm(s).
- [x] **E-5 — the `references.md` pointer bullet's prose.** After the ST-4 edit, does the new
      bullet share any 160-character window with a governed playbook or a
      `docs/agentic-pipeline/reference/*.md` file? Run the duplication check in delta mode
      (regression R-2) and record `hits` and `new`; a `new` above 0 is the finding.
- [x] **E-6 — `common-rules.md` §1 (research discipline) after the re-cut.** PTR-1 names §1 and §3.
      Confirm §1's research bullets still read as before (the re-cut belongs to §3), and quote any
      §1 line that changed.
- [x] **E-7 — the two README index rows.** In `docs/agentic-pipeline/README.md`, check that the
      standard's row is in the Document Index table and the template's row is in the Templates
      table (not swapped, not both in one table). Quote both rows.
- [x] **E-8 — the `accessed` dates.** List every `accessed` value in the worked example's ledger.
      Record any date in the future or with a non-ISO format (`YYYY-MM-DD` is the contract).
- [x] **E-9 — a claim with TWO corroborating rows.** If the worked example carries a corroborated
      claim, confirm both rows share the same `supports` value and that they come from two
      independent sources (not the same URL twice). Record the pair.
- [x] **E-10 — the `## Review` section's pointer.** Read the worked example's `## Review`: does it
      name the reviewer role `tester` and point at the issue's `## Tests Runs` without stating a
      fabricated pass/fail outcome? Record the quoted lines.

---

## Round 1 observations — tested tip `b4db8e08873684e4a17c5d79340a6ed695706bcc`

- **E-1** — peer-reviewed empirical paper → `A0` (`source-trust-standard.md:18` "peer-reviewed empirical studies"); vendor API reference → `A` (`:19` "vendor docs … language/framework docs"); named-maintainer blog post → `B` (`:20` "named maintainers, published books, high-signal engineering writing"); textbook/edited academic volume → `B` (`:31`). No candidate fits two rows (mutex rule `:24-26`). Observation: a blog post by a named maintainer could superficially fit both `B` (named maintainers) and `C` (blogs); the standard declares mutual exclusivity and "Classify the source itself", so a reviewer resolves it — no rule defect observed.
- **E-2** — Worked example `## Findings` (`:26-29`): `C-1`, `C-2`, `C-3` are `[load-bearing]` and each has a ledger row (`supports` = C-1/C-2/C-3); `C-4` is context-only (no tag) and carries no ledger row. No orphan ledger row (every `supports` names a `[load-bearing]` claim). Observation: the F-5 cross-match would catch a `supports` naming a non-load-bearing/missing claim id; the example carries none.
- **E-3** — `## Labelled example — refused` (`:43-45`): `E-1 [UNVERIFIED] [load-bearing]`, "Only support: an `UNVERIFIED` model-memory lead — no re-fetchable locator and no excerpt." No `A0`/`A`/`B` support.
- **E-4** — `## Labelled example — access gap` (`:63-67`): claim `E-3` marked `UNVERIFIED`; text notes a decision resting on this gap alone records `Outcome` `inconclusive`. Standard `:84-89` names the same two arms (mark `UNVERIFIED`, or `Outcome` `inconclusive`).
- **E-5** — `check-playbook-duplication.ps1 -Baseline research/spikes/3406-playbook-trim/baseline.txt`: `hits=13 new=0`, `RESULT: CLEAN (files=19 windows=4290051 new=0)`, `EXITCODE=0`; no `NEWREGION`. The new references.md bullet (`:34`) shares no new window.
- **E-6** — `git diff origin/main HEAD docs/agentic-pipeline/common-rules.md` shows one changed hunk only at line 39 (`## 3. Cite what you rely on`); `## 1. Research is allowed and expected` (`:7-18`) is byte-identical.
- **E-7** — `docs/agentic-pipeline/README.md`: standard row at `:77` in the Document Index table; template row at `:105` in the Templates table — not swapped.
- **E-8** — `accessed` in every ledger row (worked example `:20-22`): `2026-12-29`, ISO `YYYY-MM-DD`, not in the future (today 2026-12-29).
- **E-9** — The `## Findings` ledger has one row per claim (no duplicate `supports`). Observation: the `## Labelled example — corroborated` example (`:55`) gives a single `A0` entry (load-bearing alone under the tier table) and calls the claim corroborated; the record's contested-claim rule (`:77-79`) is not invoked in the example. No failure of R-3b.
- **E-10** — Worked example `## Review` (`:37`): "Reviewer: the `tester` role (never the author role). Review date: 2026-12-29. Per-source re-fetch result: the reviewer re-fetches each ledger source and the result for `C-1`, `C-2` and `C-3` is recorded in the posted `## Tests Runs` on issue #3540; this record states no review outcome of its own." — names `tester`, points at `## Tests Runs`, no fabricated outcome.


# source-trust — Functional

> Durable suite for the **source-trust standard** (spec #3540, slice A of 3): the normative standard
> (`docs/agentic-pipeline/source-trust-standard.md`), the artefact-shape template
> (`docs/agentic-pipeline/templates/research-record-template.md`), the worked example
> (`docs/agentic-pipeline/source-trust-worked-example.md`) and the four pointer edits ST-4 lands.
>
> Formalizes the QA Plan rows `R-1a` … `R-5c`, `BN-1` … `BN-9`, `PTR-1`, `COPY-CITE-1` … `COPY-CITE-4`
> and `AC5-1` from `.opencode/tmp/3540/triage.md`. The regression invariants are in `regression.md`.
>
> **Verification policy: `static`** — there is NO runtime surface (no app process, no webview, no
> span, no event, no rendered control); every reading is a committed document at the tested tip, a
> committed check's printed output, or the POSTED `## Tests Runs` comment on #3540. A `live` leg
> would be unsatisfiable.
>
> **Read-base for every literal: the tested tip** (`spec/3540` head). Each case states the reading
> it expects AND the defect-world reading it differs from (G-476/G-520); `[NEW]` cases are red on
> the pre-change tree `c6b896ed` (the three new documents do not exist there). Receipts are
> NON-DRAFT (G-415): a committed path, a check's printed output, or the POSTED comment. Never
> `.opencode/tmp/<issue>/`.
>
> **How the tester runs these.** Every case is a `read` + quote of the named file at the tested tip
> (the tester holds no grep/glob tool), or a script run spelled through the granted wrapper:
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/<check>.ps1"`.
> Run from the repo root, ONE command per line. Quote the named lines into the POSTED `## Tests Runs`.
>
> **Owner map (ST-1..ST-4):** ST-1 the standard; ST-2 the template; ST-3 the worked example; ST-4 the
> four edited pointer documents (`docs/agentic-pipeline/common-rules.md`,
> `docs/agentic-pipeline/playbooks/references.md`, `docs/agentic-pipeline/README.md`,
> `research/spikes/README.md`).

---

## R-1 — source tiers are complete and mutually exclusive

- [x] **F-1 (R-1a, ST-1) [NEW]:** Read `docs/agentic-pipeline/source-trust-standard.md` at the
      heading `## Source tiers` and quote the class table's five data rows. **Expected:** exactly
      five class ids `A0`, `A`, `B`, `C`, `UNVERIFIED`; each row carries a membership definition
      AND an explicit load-bearing verdict (`A0` yes alone; `A` yes alone; `B` only with
      corroboration by an `A0`/`A`/`B` entry; `C` no; `UNVERIFIED` no — never load-bearing).
      **Fails if:** any of the five ids is absent, a sixth class id appears, or any row states no
      load-bearing verdict. **Defect world:** a four-tier table (model memory folded into `C`) or a
      row with no verdict reads four rows / a row with no verdict. **Edge:** `B` without the
      corroboration qualifier; a verdict stated in prose elsewhere but not on the row. The count is
      the quoted table's data-row count, not a token-hit count.
- [x] **F-2 (R-1b, ST-1) [NEW]:** Read the standard's `## Source tiers` section and quote the
      mutual-exclusivity sentence. **Expected:** the section states the five classes are mutually
      exclusive, so any candidate source classifies into exactly one class. **Fails if:** no
      mutual-exclusivity statement exists in `## Source tiers`. **Defect world:** five definitions
      with no exclusivity sentence reads the definitions only. **Edge:** a rule stated only by
      implication ("use the highest class that applies") — judge the quoted sentence's polarity
      (G-178); an ordering hint with no exclusivity claim is a FAIL.
- [x] **F-3 (R-1c, ST-1) [NEW]:** Read `## Source tiers` (the `A0` row or the preprint rule) and
      quote the preprint sentence. **Expected:** the literal `preprint, not peer-reviewed` appears
      and the sentence states a preprint is not load-bearing alone. **Fails if:** the literal is
      absent or the sentence allows a preprint to carry a load-bearing claim alone. **Defect
      world:** preprints admitted as `A0` reads no literal / "preprints are A0". **Edge:** the
      literal wrapped across a line break — quote the normalised sentence; the rule placed in
      `## Scientific-source checks` instead is compliant if the literal and the not-alone rule are
      present.

## R-2 — a complete evidence-ledger entry for every load-bearing claim

- [x] **F-4 (R-2a, ST-1) [NEW]:** Read the standard's `## Evidence ledger` section and quote its
      field contract and table header. **Expected:** one ledger entry carries all five mandatory
      fields, named exactly `claim`, `source`, `accessed`, `excerpt`, `supports`, in that column
      order, and the text states no field may be blank / every field is mandatory. **Fails if:** a
      field is renamed, missing from the header, reordered, or the mandatory/no-blank rule is
      absent. **Defect world:** a four-field entry (no `supports`) or an optional excerpt reads
      four columns / a blank-tolerant sentence. **Edge:** `accessed` format (ISO `YYYY-MM-DD`) and
      `excerpt` as "short quote or anchor" are compliant detail; the binding is the five names, the
      order and the no-blank rule.
- [x] **F-5 (R-2b, ST-3) [NEW]:** Read `docs/agentic-pipeline/source-trust-worked-example.md`,
      enumerate every `- **C-<n>** … [load-bearing]` claim in `## Findings` (the population) and
      every row of its `## Evidence ledger` table, and cross-match on `supports`. **Expected:**
      every `[load-bearing]`-tagged claim has at least one ledger row whose `supports` names its
      `C-<n>` and whose five cells are all non-blank; no ledger row exists without a matching
      claim. Quote the executed population (claims N, entries M, N at most M). **Fails if:** a
      `[load-bearing]` claim has no complete entry, or an entry carries a blank cell. **Defect
      world:** a load-bearing claim with no row, or an entry missing `accessed`, reads a missing
      `C-<n>` in the ledger / an empty cell. **Edge:** the labelled-example claims are example-only
      (not in the `## Findings` population; the refused claim is marked refused, the access-gap
      claim `UNVERIFIED`); a corroborated claim carries two independent rows with the same
      `supports` — both count.
- [x] **F-6 (R-2c, ST-1) [NEW]:** Read the standard's `## Evidence ledger` section and quote the
      three clauses. **Expected:** it states (i) an archived copy is preferred where licensing
      allows, (ii) two independent sources are required for a contested claim, and (iii) licence
      hygiene — short quotes plus a link, no bulk-pasting of copyrighted text. **Fails if:** any of
      the three clauses is absent. **Defect world:** field contract only reads none of the three.
      **Edge:** clauses written as one paragraph — quote each sentence; an archived-copy clause
      conditioned on licensing is compliant.

## R-3 — refusal of sole-tier support, corroboration passing

- [x] **F-7 (R-3a, ST-1) [NEW]:** Read the standard's `## Refusal and corroboration` section and
      quote the refusal rule. **Expected:** the section states FOR THE REVIEWER that a load-bearing
      claim whose only support is a preprint, a `C`-tier community source or an `UNVERIFIED`
      model-memory lead is refused. **Fails if:** any of the three sole-support classes is missing
      from the refusal list, or the rule is advice with no refusal. **Defect world:** tiers only,
      no refusal rule, reads no refusal sentence. **Edge:** the three classes named in one
      sentence; `C` written as "community/opinion" is compliant if the class id `C` is named; a
      rule stated only for the author is not the reviewer rule.
- [x] **F-8 (R-3b, ST-1) [NEW]:** Read the same `## Refusal and corroboration` section and quote the
      corroboration sentence. **Expected:** it states the same claim corroborated by an `A0`, `A`
      or `B` source passes. **Fails if:** the pass rule is absent or names only `A0`/`A` (dropping
      `B`). **Defect world:** a refusal-only section reads no pass rule. **Edge:** a lone `B` entry
      is not sufficient (corroboration is required) — quote the sentence; a pass rule contradicting
      the refusal rule is a FAIL.
- [x] **F-9 (R-3c, ST-3) [NEW]:** Read the worked example's `## Labelled example — refused` and
      `## Labelled example — corroborated` (both after `## Review`) and quote each example's claim
      and its ledger support. **Expected:** the refused example shows a load-bearing claim
      supported only by a preprint, a `C` source or an `UNVERIFIED` lead and marks it refused; the
      corroborated example shows the same claim with an `A0`/`A`/`B` corroboration and passes.
      **Fails if:** either heading is absent, the refused example's only support is an
      `A0`/`A`/`B` source, or the corroborated example carries no `A0`/`A`/`B` entry. **Defect
      world:** the examples absent or inverted. **Edge:** the two examples may use different claim
      ids — "the same claim" is the rule's pair, not a literal copy; the heading's dash is the
      literal em dash `—`.

## R-4 — the recorded access-gap fallback

- [x] **F-10 (R-4a, ST-1) [NEW]:** Read the standard's `## Evidence ledger` access-gap fallback and
      quote the sentence. **Expected:** when a source cannot be accessed, it requires the recorded
      form `ACCESS GAP: <what was attempted> — <what failed>`, marks the affected claim
      `UNVERIFIED` (uncertain) or returns the record's `Outcome` as `inconclusive`, and forbids
      inventing a source, a URL or an excerpt. **Fails if:** the `ACCESS GAP:` literal is absent,
      the fallback names no marking or outcome, or the never-invent sentence is absent. **Defect
      world:** no access-gap rule reads none of the three. **Edge:** two arms (mark `UNVERIFIED`
      OR `inconclusive`) — naming both or either as the fallback is compliant; `Outcome` uses the
      outcome vocabulary value `inconclusive`.
- [x] **F-11 (R-4b, ST-3) [NEW]:** Read the worked example's `## Labelled example — access gap` and
      quote the entry. **Expected:** the section carries an `ACCESS GAP: … — …` record (the literal
      `ACCESS GAP:`), and the affected claim is marked `UNVERIFIED` in the same example. **Fails
      if:** the heading is absent, the literal is missing, or the claim is presented as supported
      by a fabricated source or excerpt. **Defect world:** the section absent reads nothing.
      **Edge:** an `inconclusive` outcome line is compliant; the example must not carry a fake URL
      — quote the entry.

## R-5 — the reviewer's obligation, separable from authorship

- [x] **F-12 (R-5a, ST-1) [NEW]:** Read the standard's `## Review obligation` section and quote the
      reviewer sentence. **Expected:** it states the reviewer re-fetches each load-bearing source
      and fails any claim the source does not support. **Fails if:** the re-fetch obligation or the
      fail-a-claim-that-is-not-supported rule is absent. **Defect world:** no `## Review obligation`
      section reads no such sentence. **Edge:** "re-fetch" phrased as open/retrieve/re-check —
      judge the quoted sentence's polarity (G-178); the obligation must name the load-bearing
      sources.
- [x] **F-13 (R-5b, ST-1) [NEW]:** Read the same `## Review obligation` section and quote the
      separability sentence. **Expected:** it states the author is never the reviewer. **Fails
      if:** the sentence is absent or permits self-review. **Defect world:** the obligation with no
      separability clause reads no such sentence. **Edge:** "a role other than the author" is
      compliant; "reviewed by someone" with no author-never-reviewer clause is a FAIL.
- [x] **F-14 (R-5c, ST-1/ST-2/ST-3) [NEW]:** Read `## Review` in the standard's `## Artefact shape`,
      the template and the worked example and quote the heading and (in the example) its content.
      **Expected:** `## Review` is one of the six pinned record headings in all three files, and
      the worked example's `## Review` names the reviewer role `tester` (never the author role) and
      points at the issue's `## Tests Runs` for the review result. **Fails if:** `## Review` is
      absent from any of the three, or the example's `## Review` names an author role as reviewer
      or fabricates a review outcome. **Defect world:** five headings with no `## Review` reads
      five. **Edge:** no fabricated pass/fail review outcome is required — the result lives in the
      posted `## Tests Runs`; the section may name the review date.

## Binding names (one row per name; G-499)

- [x] **F-15 (BN-1, ST-1/ST-2/ST-3/ST-4) [NEW]:** Run `git diff --name-only origin/main HEAD` at
      the tested tip and compare the list with the seven declared landing paths. **Expected:** the
      changed set is exactly seven paths: created `docs/agentic-pipeline/source-trust-standard.md`,
      `docs/agentic-pipeline/templates/research-record-template.md`,
      `docs/agentic-pipeline/source-trust-worked-example.md`; edited
      `docs/agentic-pipeline/common-rules.md`, `docs/agentic-pipeline/playbooks/references.md`,
      `docs/agentic-pipeline/README.md`, `research/spikes/README.md`. Quote the executed count (7).
      **Fails if:** any of the seven is absent or any eighth path appears. **Defect world:** a
      product file, a script, a governed playbook or `opencode.json` reads an eighth path. **Edge:**
      this spec's seeded suite `.opencode/tests/source-trust/**` is persisted to `main` by the
      transition before `spec/3540` is cut and is not in the branch diff; a suite path in the diff
      is a finding to report. `.opencode/tmp/**` is gitignored.
- [x] **F-16 (BN-2, ST-1) [NEW]:** Read the class-id column of the standard's `## Source tiers`
      table and quote each id exactly, case-sensitive. **Expected:** exactly `A0`, `A`, `B`, `C`,
      `UNVERIFIED` — no other class id; `UNVERIFIED` is the model-memory class id. **Fails if:** an
      id is spelled differently (`A-0`, `Unverified`, `model memory` used as a class id without
      `UNVERIFIED`) or a sixth id exists. **Defect world:** a renamed id reads the wrong spelling.
      **Edge:** `UNVERIFIED` also appears as the access-gap marking — the row binds the class-id
      column of `## Source tiers`; the match is case-sensitive.
- [x] **F-17 (BN-3, ST-1/ST-2/ST-3) [NEW]:** Read the ledger table header row in the standard's
      `## Evidence ledger`, the template's `## Evidence ledger` and the worked example's
      `## Evidence ledger`. **Expected:** each header row carries the five field names `claim`,
      `source`, `accessed`, `excerpt`, `supports` in this exact column order. **Fails if:** any
      header differs in name or order in any of the three files. **Defect world:** a template
      missing `supports`, or an example using `date` for `accessed`, reads a different header.
      **Edge:** the standard's field-contract bullet list also names the five — quote both the
      header and the contract; a template with the header plus one empty data row is compliant.
- [x] **F-18 (BN-4, ST-1/ST-2/ST-3) [NEW]:** Read the outcome vocabulary in the standard's
      `## Artefact shape`, the template's top decision block `Outcome` line and the worked
      example's `Outcome` line. **Expected:** exactly four outcome values `adopted`, `rejected`,
      `inconclusive`, `no-change`; the template's `- **Outcome:**` line offers exactly these four;
      the worked example's `- **Outcome:**` line carries one of them. **Fails if:** the vocabulary
      has three or five members, or a different spelling (e.g. `no change` with a space) is
      declared as a value. **Defect world:** a three-value vocabulary without `no-change` reads
      three. **Edge:** `no-change` hyphenated is the binding spelling; `inconclusive` must appear
      because AC4 names it.
- [x] **F-19 (BN-5, ST-1/ST-2/ST-3) [NEW]:** List the H2 headings of the standard's
      `## Artefact shape`, the template and the worked example in file order. **Expected:**
      `## Question`, `## Method`, `## Evidence ledger`, `## Findings`, `## Decision`, `## Review` —
      exact spelling, this order, in all three files. **Fails if:** any heading is missing, renamed
      (e.g. `## Sources`, `## Results`) or reordered in any of the three files. **Defect world:**
      five headings reads five. **Edge:** the worked example's three labelled-example H2s follow
      `## Review` (extra material appears only after `## Review`) and are not record headings; the
      template adds no H2 beyond the six.
- [x] **F-20 (BN-6, ST-1/ST-2/ST-3) [NEW]:** Read the first content lines after the H1 in the
      template and the worked example, and the block in the standard's `## Artefact shape`.
      **Expected:** four labelled lines `- **Question:**`, `- **Outcome:**`, `- **Date:**`,
      `- **Evidence ledger:**` in this order, first content after the H1 in the template and the
      worked example, and stated in the standard's shape contract. **Fails if:** a label is missing
      or renamed, or the block sits after a heading rather than directly after the H1. **Defect
      world:** a three-line block without `- **Evidence ledger:**` reads three. **Edge:** the
      `Evidence ledger` label's value is a section anchor (e.g. `#evidence-ledger`); the block's
      four labels are the FIRST content lines after the H1.
- [x] **F-21 (BN-7, ST-1) [NEW]:** List the H2 headings of
      `docs/agentic-pipeline/source-trust-standard.md` in file order. **Expected:** exactly eight:
      `## Source tiers`, `## Scientific-source checks`, `## Evidence ledger`,
      `## Information sources, in preference order`, `## Process rules`, `## Artefact shape`,
      `## Refusal and corroboration`, `## Review obligation` — exact spelling, this order. **Fails
      if:** any is missing, renamed or reordered, or a ninth H2 exists. **Defect world:** a renamed
      or missing section reads seven. **Edge:** the comma in
      `## Information sources, in preference order` is part of the literal; H3 sub-headings inside
      a section are compliant.
- [x] **F-22 (BN-8, ST-3) [NEW]:** List the H2 headings of the worked example after `## Review` in
      file order. **Expected:** exactly `## Labelled example — refused`,
      `## Labelled example — corroborated`, `## Labelled example — access gap`, all after
      `## Review`, in this order. **Fails if:** a heading is absent, misspelled (hyphen instead of
      em dash, or `access-gap`), or placed before `## Review`. **Defect world:** a missing example
      heading reads two. **Edge:** the em dash `—` is the binding character; an appendix H2 after
      the three examples is extra material and compliant.
- [x] **F-23 (BN-9, ST-1/ST-3) [NEW]:** Read the standard and the worked example and quote the line
      carrying each literal, case-sensitive. **Expected:** each literal occurs in the document that
      owns it: `preprint, not peer-reviewed` in the standard's `## Source tiers`; `UNVERIFIED` in
      both; `ACCESS GAP:` in the standard's rule and the worked example's labelled example;
      `[load-bearing]` on the worked example's load-bearing claims in `## Findings`; the claim id
      grammar `C-<n>` (e.g. `**C-1**`) in `## Findings` and the ledger's `supports` column. **Fails
      if:** any literal is absent from its owning document or spelled differently. **Defect
      world:** a missing literal reads nothing. **Edge:** the read is literal and case-sensitive
      (G-476); the worked example's claim ids are consecutive `C-1` to `C-<n>` — quote the observed
      ids.

## ST-4 pointer surfaces + copy contract

- [x] **F-24 (PTR-1, ST-4) [NEW]:** Read the four edited files —
      `docs/agentic-pipeline/common-rules.md` (§1, §3),
      `docs/agentic-pipeline/playbooks/references.md` (under `## Pipeline Mechanics`),
      `docs/agentic-pipeline/README.md` (Document Index and Templates tables),
      `research/spikes/README.md` — and quote the added pointer lines. **Expected:** each carries a
      pointer to `docs/agentic-pipeline/source-trust-standard.md`: common-rules §3 is re-cut to
      state the citation bar by reference to the standard (no duplicated ledger text);
      references.md carries a fresh-prose bullet under `## Pipeline Mechanics` naming the standard;
      `docs/agentic-pipeline/README.md` carries two index rows naming the standard and the
      template `templates/research-record-template.md`; `research/spikes/README.md` points spike
      records at the standard. **Fails if:** any of the four lacks the pointer, or a pointer
      restates the ledger contract (duplicate, G-412). **Defect world:** the pre-change
      `common-rules.md:37-39` thinner sentence still stands alone. **Edge:** (a)
      `common-rules.md:61` (the `avoid repeating past failures` line naming `references-query`)
      stays byte-unchanged — quote it; (b) the references.md bullet shares no 160-character
      verbatim window with a playbook or a `reference/*.md` file (regression R-2); (c) judge the
      quoted pointer's polarity (G-178).
- [x] **F-25 (COPY-CITE-1, ST-4) [NEW]:** Read `docs/agentic-pipeline/common-rules.md` §3 and quote
      the re-cut sentence. **Expected:** §3 states the citation bar by pointing at
      `docs/agentic-pipeline/source-trust-standard.md` and carries no second copy of the tier table
      or the five ledger field names. **Fails if:** §3 restates the tier table or the five field
      names beside the pointer. **Defect world:** the pre-change §3 sentence
      (`common-rules.md:37-39`) reads a self-contained rule. **Edge:** the pointer may be a link
      plus a sentence; quote the sentence and judge its polarity (G-178).
- [x] **F-26 (COPY-CITE-2, ST-4) [NEW]:** Read `research/spikes/README.md` and
      `docs/agentic-pipeline/README.md` and quote the added pointer lines. **Expected:** each
      document points a reader at `docs/agentic-pipeline/source-trust-standard.md`; the README's
      two index rows name the standard and the template. **Fails if:** either document lacks the
      pointer. **Defect world:** the pre-change READMEs read no standard reference. **Edge:** the
      two index rows in `docs/agentic-pipeline/README.md` are the same read as F-24; quote them.
- [x] **F-27 (COPY-CITE-3, ST-4) [NEW]:** Read `docs/agentic-pipeline/common-rules.md` §3 and quote
      it. **Expected:** §3 no longer reads as a self-contained rule in which naming the source (a
      URL or a `references.md` entry) is the whole citation bar. **Fails if:** the old "name it in
      your output (URL or `references.md` entry)" sentence stands as the whole bar with no
      reference to the standard. **Defect world:** the pre-change `common-rules.md:39` reads that
      sentence alone. **Edge:** judge the quoted sentence's polarity (G-178): a sentence that keeps
      "name the source" as a starting point AND states the standard's bar is compliant.
- [x] **F-28 (COPY-CITE-4, ST-4/ST-1) [NEW]:** Read `research/spikes/README.md` and the standard's
      `## Evidence ledger` the README points at, then quote the spike-record convention.
      **Expected:** a bare URL with no accessed date and no quoted excerpt no longer satisfies the
      citation bar — `research/spikes/README.md` points spike records at the standard, whose
      ledger requires `accessed` and `excerpt`. **Fails if:** `research/spikes/README.md` still
      presents a bare URL citation as sufficient, or points nowhere. **Defect world:** the
      pre-change README reads no citation bar. **Edge:** a negative copy claim: the reading is the
      pointer's presence plus the standard's required fields (F-4, F-17); quote both.

## AC5 — the review obligation exercised on the worked example's sources

- [x] **F-29 (AC5-1, ST-3) [NEW]:** Enumerate every `source` value in the worked example's ledger
      for `[load-bearing]` claims (the population), re-fetch each with `webfetch` (or open the
      in-repo `path:line` at the tested tip), compare the claim each supports against the fetched
      passage, and quote source + verdict per `C-<n>`. **Expected:** every load-bearing source
      re-fetches and the fetched passage supports its claim; each `excerpt` is a short verbatim
      quote (at most 25 words) or an anchor that exists on the page; each `accessed` is a real ISO
      date not in the future. **Fails if:** a source does not resolve, the passage does not support
      its claim, or an excerpt is not found on the page. **Defect world:** an invented URL or a
      quote not on the page reads a fetch failure or a non-matching passage. **Edge:** an in-repo
      `path:line` source is read at the tested tip (the line must carry the claim); a paywalled or
      unavailable source is an `ACCESS GAP:` entry, not a FAIL if so recorded; the review result
      is recorded in the posted `## Tests Runs` — no fabricated outcome is required.

---

## Round 1 evidence — tested tip `b4db8e08873684e4a17c5d79340a6ed695706bcc` (`spec/3540`)

Static policy: every case read at the tested tip; verdict posted as `## Tests Runs` on #3540.
All 29 `F-` cases executed and PASS.

- **F-1 / F-16 (R-1a, BN-2), PASS** — `source-trust-standard.md:16-22`: five data rows, class ids exactly `A0`, `A`, `B`, `C`, `UNVERIFIED`; verdicts `YES — alone`, `YES — alone`, `YES — only with corroboration by at least one \`A0\`/\`A\`/\`B\` entry`, `NO — context only, never load-bearing`, `NO — never load-bearing; must be labelled \`UNVERIFIED\``.
- **F-2 (R-1b), PASS** — `:24-26`: "**Mutual exclusivity.** The five classes are mutually exclusive: any candidate source classifies into exactly one class, never two."
- **F-3 (R-1c), PASS** — `:28-31`: "**Preprint rule (inside \`A0\`).** A preprint (arXiv / SSRN / bioRxiv) is labelled `preprint, not peer-reviewed` and is **not load-bearing alone**" (also `:39`).
- **F-4 (R-2a), PASS** — `:58`: `| claim | source | accessed | excerpt | supports |`; `:61-62`: "**Field contract — all five fields are mandatory, no field may be blank, and every load-bearing claim carries at least one row.**"
- **F-5 (R-2b), PASS** — worked example `## Findings` pop: 3 `[load-bearing]` claims (`C-1`, `C-2`, `C-3`; `C-4` untagged = context only); ledger rows: 3, `supports` = `C-1`, `C-2`, `C-3`, every cell non-blank. Executed population: claims 3, entries 3 (N ≤ M; N = M).
- **F-6 (R-2c), PASS** — `:74-75` archived copy; `:77-79` contested claims two independent sources; `:81-82` licence hygiene "Quote a short excerpt plus a link. Never bulk-paste copyrighted text into the record."
- **F-7 (R-3a), PASS** — `:194` "This is the rule the reviewer applies."; `:196-198` **Refuse** a load-bearing claim whose only support is a preprint, a `C`-tier community source, or an `UNVERIFIED` model-memory lead.
- **F-8 (R-3b), PASS** — `:199-201`: "**Pass** the same claim when it is corroborated by an `A0`, `A` or `B` source. A lone `B` entry is not sufficient: corroboration is required".
- **F-9 (R-3c), PASS** — worked example `:39-45` (refused: `E-1` `[UNVERIFIED] [load-bearing]`, sole support an `UNVERIFIED` model-memory lead, "**Refused:** ..."); `:47-57` (corroborated: `E-2` `[A0]` "**Passes:** ... corroborated by an `A0` source passes").
- **F-10 (R-4a), PASS** — `:84-89`: `ACCESS GAP: <what was attempted> — <what failed>`, claim marked `UNVERIFIED`, `Outcome` `inconclusive`; `:91-93`: "**Never invent a source, a URL or an excerpt.**"
- **F-11 (R-4b), PASS** — worked example `:59-67`: heading `## Labelled example — access gap`, `ACCESS GAP: attempted a fetch of the platform vendor's accessibility guidance page — the page required a signed-in session and returned no readable content`, claim marked `UNVERIFIED`, no URL invented.
- **F-12 (R-5a), PASS** — `:210-213`: "**Re-fetch every load-bearing source.** The reviewer re-fetches each load-bearing source named in the evidence ledger ... A claim the source does not support is failed."
- **F-13 (R-5b), PASS** — `:214-215`: "**The author is never the reviewer.** The reviewer is a role other than the author role; an author never reviews their own record."
- **F-14 (R-5c), PASS** — standard `:154-159` lists `## Review` among the six pinned headings; template `:32` `## Review`; worked example `:35-37` names "the `tester` role (never the author role)" and points at the posted `## Tests Runs` on #3540 with no fabricated outcome.
- **F-15 (BN-1), PASS** — `git diff --name-only origin/main HEAD` prints exactly the seven declared paths (3 created, 4 edited); count 7.
- **F-17 (BN-3), PASS** — header `| claim | source | accessed | excerpt | supports |` at standard `:58`, template `:20`, worked example `:18`.
- **F-18 (BN-4), PASS** — standard `:148` "Four values and no others: `adopted`, `rejected`, `inconclusive`, `no-change`."; template `:4` `- **Outcome:** <adopted | rejected | inconclusive | no-change>`; worked example `:4` `- **Outcome:** adopted`.
- **F-19 (BN-5), PASS** — template H2s `:8,12,16,24,28,32` and worked example H2s `:8,12,16,24,31,35`: `## Question`, `## Method`, `## Evidence ledger`, `## Findings`, `## Decision`, `## Review`; standard `:154-159` states the same six in order.
- **F-20 (BN-6), PASS** — template `:3-6` and worked example `:3-6` carry `- **Question:**`, `- **Outcome:**`, `- **Date:**`, `- **Evidence ledger:**` as first content after the H1; standard `:139-144`.
- **F-21 (BN-7), PASS** — standard H2s, file order: `## Source tiers` `:11`, `## Scientific-source checks` `:33`, `## Evidence ledger` `:53`, `## Information sources, in preference order` `:95`, `## Process rules` `:112`, `## Artefact shape` `:132`, `## Refusal and corroboration` `:192`, `## Review obligation` `:208` — exactly eight.
- **F-22 (BN-8), PASS** — worked example after `## Review` `:35`: `## Labelled example — refused` `:39`, `## Labelled example — corroborated` `:47`, `## Labelled example — access gap` `:59` (em dash, this order).
- **F-23 (BN-9), PASS** — literals quoted: `preprint, not peer-reviewed` (standard `:29`); `UNVERIFIED` (standard `:22`, worked example `:63`); `ACCESS GAP:` (standard `:86`, worked example `:65`); `[load-bearing]` on worked example `:26-28`; claim id grammar `**C-1**`..`**C-3**` in `## Findings` and `C-1`..`C-3` in the ledger `supports` column.
- **F-24 / F-25 / F-26 / F-27 (PTR-1, COPY-CITE-1..3), PASS** — pointers quoted in common-rules §3 (`:39` link + `docs/agentic-pipeline/source-trust-standard.md`, no tier table or field-name copy), references.md `:34` under `## Pipeline Mechanics` (`:32`), `docs/agentic-pipeline/README.md` `:77` (Document Index row) and `:105` (Templates row), `research/spikes/README.md` `:14-16`; `common-rules.md:61` byte-unchanged (git diff touches only line 39).
- **F-28 (COPY-CITE-4), PASS** — `research/spikes/README.md:14-16` points at the standard; the standard's `## Evidence ledger` `:61-69` requires `accessed` and `excerpt`; bare URL not sufficient.
- **F-29 (AC5-1), PASS** — re-fetched with `webfetch` on 2026-12-29: C-1 `target-size-minimum.html` — page "SC 2.5.8 Target Size (Minimum) (Level AA)" carries "The size of the target for pointer inputs is at least 24 by 24 CSS pixels, except when:" (excerpt matches verbatim; claim supported); C-2 `target-size-enhanced.html` — "SC 2.5.5 Target Size (Enhanced) (Level AAA)" carries "The size of the target for pointer inputs is at least 44 by 44 CSS pixels except when:" (excerpt matches verbatim; claim supported); C-3 `research/spikes/3469-settings-design-direction.md:89` — entry `[OS3]` is a bare URL `https://support.microsoft.com/en-us/windows` with no accessed date and no quoted excerpt (claim supported). All `accessed` 2026-12-29 (ISO, not in the future); excerpts ≤ 25 words.


# Source-trust standard

Every research artefact in this repository — a spike record among them — is
judged against this standard. Reading this document alone, an author can
classify any candidate source, write a complete evidence ledger for every
load-bearing claim, and know what a reviewer will refuse. The fillable form is
[`templates/research-record-template.md`](templates/research-record-template.md);
a complete worked record is
[`source-trust-worked-example.md`](source-trust-worked-example.md).

## Source tiers

Every candidate source classifies into exactly one of the five classes below, and
the class fixes whether the source may carry a load-bearing claim.

| Class id | Membership | Load-bearing? |
|---|---|---|
| `A0` | scientific & normative — systematic reviews / meta-analyses; peer-reviewed empirical studies; standards (ISO/IEC, IEEE, NIST, W3C/WCAG, ANSI) | YES — alone |
| `A` | primary product/vendor — vendor docs, platform HIGs (Apple/Microsoft/GNOME/Material), language/framework docs, RFCs/specs, release notes, issue trackers, registries | YES — alone |
| `B` | reputable secondary — named maintainers, published books, high-signal engineering writing | YES — only with corroboration by at least one `A0`/`A`/`B` entry |
| `C` | community/opinion — forums, blogs | NO — context only, never load-bearing |
| `UNVERIFIED` | model memory — a lead only | NO — never load-bearing; must be labelled `UNVERIFIED` |

**Mutual exclusivity.** The five classes are mutually exclusive: any candidate
source classifies into exactly one class, never two. Classify the source itself,
not the claim it supports.

**Preprint rule (inside `A0`).** A preprint (arXiv / SSRN / bioRxiv) is labelled
`preprint, not peer-reviewed` and is **not load-bearing alone** — it becomes
load-bearing only with corroboration by a peer-reviewed `A0` entry or an `A`
entry. Textbooks and edited academic volumes are `B`.

## Scientific-source checks

A scientific source is checked before it enters the ledger as `A0` or `B`, and the
record states what the checks found — not just the tier id.

- **Venue and peer-review status** — name the venue and state whether the work is
  peer-reviewed; label a preprint `preprint, not peer-reviewed`.
- **DOI preferred** — cite the DOI as `https://doi.org/…` where one exists; a
  bare URL to a landing page is not a locator for the finding.
- **Study design** — report the sample size, the effect size, the controls, and
  whether the result has been replicated.
- **Funding and conflicts of interest** — record who funded the work and any
  declared conflict of interest.
- **Date and currency** — state the publication date and whether a later work
  supersedes it, or it is the seminal work on the question.
- **Specific finding and context** — the record states the specific finding plus
  its population and context (what was measured, in whom, where, under what
  conditions). Never "a paper says so": a claim that points at a paper without
  its finding and population/context is not a claim.

## Evidence ledger

The evidence ledger is the machine-checkable core of a record: one row per
load-bearing claim, one table, these five columns in this order.

| claim | source | accessed | excerpt | supports |
|-------|--------|----------|---------|----------|

**Field contract — all five fields are mandatory, no field may be blank, and
every load-bearing claim carries at least one row.**

- `claim` — the claim the source supports, stated in one sentence.
- `source` — the re-fetchable locator: an `https://` URL, a DOI
  (`https://doi.org/…`), or — for a repo-first source — `path:line`.
- `accessed` — the date the source was accessed, ISO `YYYY-MM-DD`.
- `excerpt` — a short verbatim quoted excerpt (≤ 25 words), or the anchor
  (`§<section>`) to the passage that carries the claim.
- `supports` — the record's load-bearing claim id (`C-<n>`) that this entry
  supports; a corroborated claim carries two independent rows with the same
  `supports`.

**Archived copy.** Where licensing allows, the entry prefers an archived copy of
the source (a permanent archive link) alongside the live locator.

**Contested claims.** A contested claim carries two independent sources — two
entries with the same `supports` value, drawn from independent publications or
locators.

**Licence hygiene.** Quote a short excerpt plus a link. Never bulk-paste
copyrighted text into the record.

**Access gap (when a source cannot be accessed).** An entry whose source could
not be accessed carries, in `excerpt`, the literal
`ACCESS GAP: <what was attempted> — <what failed>`, and the claim it would
support is marked `UNVERIFIED` (uncertain) in `## Findings`; the record's
`Outcome` is `inconclusive` when the gap removes the only support for the
decision.

**Never invent a source, a URL or an excerpt.** A source that could not be
reached is recorded as an access gap — never filled in from memory or
plausibility; a missing excerpt is never composed.

## Information sources, in preference order

Search in this order and prefer the earlier source; reach a later one only when
the earlier sources do not answer the question.

1. **(a) The repository itself** — code, docs, tests, git history, open and merged
   specs and issues, PR/CI logs, and the telemetry store via the
   `telemetry-query` skill.
2. **(b) Local experiment and measurement** — the dev environment, disposable
   prototypes, benchmarks and repro runs. A measurement carries the exact
   command, the captured output, and the environment/commit it ran on; a second
   agent re-runs it before it is load-bearing.
3. **(c) Primary external sources** — reached via websearch/webfetch (vendor
   docs, standards, specifications).
4. **(d) Secondary sources** — published analysis, books, engineering writing.
5. **(e) Community sources** — forums and blogs; context only.

## Process rules

- **Pre-registration.** Before gathering evidence, the record states the
  question, the options considered, and the falsification criteria: for each
  option, what evidence would make us reject it?
- **Decision record with a revisit trigger.** Every decision records a revisit
  trigger — a condition or a date — that says when it must be reopened.
- **Adversarial review.** Run a counter-example search: look for the strongest
  evidence against the chosen option before adopting it.
- **Prototype hygiene.** Disposable prototypes live under `research/prototypes/`
  or in scratch, are never merged into product code, and are clearly marked
  not-production.
- **Breadth cap.** Depth over bibliography: stop collecting sources once the
  load-bearing claims are supported by corroborated evidence.
- **Time-box and spend.** Record the time-box for the investigation and the
  spend or telemetry it consumed.
- **Follow-up contract.** An adopted decision creates its linked implementation
  spec(s) in the same run, or records an explicit `none`; a rejected decision
  is recorded as rejected so it is not re-litigated.

## Artefact shape

Every research record has this shape. The fillable form is
[`templates/research-record-template.md`](templates/research-record-template.md).

### Top decision block

The first content after the H1 is the four-line decision block, in this order:

- **Question:** <one sentence — the question this record answers>
- **Outcome:** <adopted | rejected | inconclusive | no-change>
- **Date:** <YYYY-MM-DD>
- **Evidence ledger:** <the ledger section anchor, e.g. #evidence-ledger>

### Outcome vocabulary (closed)

Four values and no others: `adopted`, `rejected`, `inconclusive`, `no-change`.

### Pinned record headings

Six H2 headings, exact spelling, in this order:

- `## Question`
- `## Method`
- `## Evidence ledger`
- `## Findings`
- `## Decision`
- `## Review`

Extra material (an appendix) appears only after `## Review`.

### Claim grammar in `## Findings`

One bullet per claim:

- `- **C-<n>** [<class id>] <claim sentence>`

A load-bearing claim additionally carries the literal tag `[load-bearing]`, for
example:

- **C-1** [A] [load-bearing] Windows 11 Settings groups its settings into top-level categories.

A claim without the tag is context only.

### What `## Decision` carries

The outcome (from the closed vocabulary), the rationale, a revisit trigger (a
condition or a date), and the follow-up — the linked implementation spec id(s),
or the literal `none`.

### What `## Review` carries

The reviewer (a role other than the author role), the review date, and the
per-source re-fetch result (pass or fail per `C-<n>`).

### Ledger columns

The `## Evidence ledger` table carries the five columns `claim`, `source`,
`accessed`, `excerpt`, `supports` in that order.

## Refusal and corroboration

This is the rule the reviewer applies.

- **Refuse** a load-bearing claim whose only support is a preprint (labelled
  `preprint, not peer-reviewed`), a `C`-tier community source, or an `UNVERIFIED`
  model-memory lead. None of those may carry a load-bearing claim on its own.
- **Pass** the same claim when it is corroborated by an `A0`, `A` or `B` source.
  A lone `B` entry is not sufficient: corroboration is required, so a `B`-only
  support is refused like the rest.

The worked example
[`source-trust-worked-example.md`](source-trust-worked-example.md) demonstrates
both readings in its two labelled examples — `## Labelled example — refused` and
`## Labelled example — corroborated`.

## Review obligation

- **Re-fetch every load-bearing source.** The reviewer re-fetches each
  load-bearing source named in the evidence ledger and compares the fetched
  passage with the claim and the excerpt. A claim the source does not support is
  failed.
- **The author is never the reviewer.** The reviewer is a role other than the
  author role; an author never reviews their own record.

The review outcome is recorded in the record's `## Review` section: the reviewer
role, the review date, and the per-source re-fetch result (pass or fail per
`C-<n>`).

## Mechanical check

`.opencode/scripts/check-source-trust.ps1` is the mechanical check of this
standard: it reads one record and reports every violation by code, file and
line. Run it with either invocation spelling:

- `powershell -File .opencode/scripts/check-source-trust.ps1 -File <record.md>`
- `powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -File <record.md>`

The skill `source-trust-lint` (`.opencode/skills/source-trust-lint/SKILL.md`)
carries the linter's contract — the flags, the report format, the exit codes and
the closed set of violation codes. The codes are single-sourced there and are
not restated in this standard. The script's `-SelfTest` drives the two fixtures:
the worked example `docs/agentic-pipeline/source-trust-worked-example.md` is the
conforming fixture (zero violations), and
`research/spikes/3469-settings-design-direction.md` is the seeded-defect
demonstration (a non-zero report that names each violation).

The check is offline and bounded by default: it opens no socket and skips link
resolution. Link resolution is opt-in through `-ResolveLinks`, and bounded by
`-MaxLinks` (default `20`) and `-TimeoutSecs` (default `5`); a link it cannot
verify is reported as a gap and the run fails closed.

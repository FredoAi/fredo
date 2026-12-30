# Implementation Plan #<issue> — <title>

> Backlog: #<backlog> — filled from the agreed triage drafts.
>
> Machine-parsing contract (keep these headings stable — the pipeline depends on them):
> - The `- [ ]` capsule lines under `### Sub-issue Decomposition` (in `## Software Architect`) are the implementation checklist — developers work them on the spec branch, no sub-issues are generated; the planning-exit co-change gate reads each capsule's `**Files owned:**` list, and `check-plan-drivability.ps1` requires that subsection in the `## Software Architect` order.
> - The markdown table in `## QA Expert` (the `### QA Plan` table) is the tester's verification plan: `check-plan-drivability.ps1` requires at least one data row with a non-empty evidence cell there, and the `## Tests Runs` verdict body is gated by its own literal `Verdict:` line.
> - `update-plan` replaces one whole `##` section per call (idempotent — other sections are untouched).
> - The `planning → implementation` transition (first entry only) parses `**Feature tests:**` from the `## QA Expert` section and auto-persists the named suites to `main`; `tests-commit` itself takes `--feature <name>` and parses no marker.

---

## Software Architect

> **`gen_ai.*` rule trigger (mechanical):** IF this plan's landing set — the `**Landing set:**` row or
> any capsule's `**Files owned:**` list — names a path under `apps/opencode-plugin/`, OR the change
> adds, renames or emits any `gen_ai.*` attribute, THEN keep this one-line pointer at the top of this
> section (the home UNBACKTICKED so the UI-surface census reads no doc edit): the binding `gen_ai.*`
> rule is at its home, docs/ENGINEERING_RULES.md (injected into every session) — this plan follows it.
> ELSE delete this blockquote and carry no `gen_ai.*` text. Never restate the rule.
>
> **`gen_ai.*` emission:** the binding rule is at its home, docs/ENGINEERING_RULES.md (injected into every session); this plan follows it.

> **Planning-exit checks:** dispatcher-run. The read-only planning-exit checks (`check-plan-drivability.ps1`,
> which composes `check-ui-surface-declared.ps1`, `check-a11y-rows-declared.ps1` and
> `check-recorded-metric-cochange.ps1`) and `test-scripts.ps1` are not in the three planning roles'
> sandboxes (`docs/agentic-pipeline/permissions.md`). The Orchestrator (the dispatcher) runs
> `powershell -NoProfile -File .opencode/scripts/check-plan-drivability.ps1 -Issue <N>` at the planning exit,
> and its run is the FIRST executed reading — so write every harness-dependent plan claim in the
> dispatcher-runs form naming the check, never as UNVERIFIED-at-planning.

### Triage Census (the cheap band — written FIRST, before any modelling)

- **Triage total:** <N> story points (mechanical surface count — NOT the recorded spec size)

**This subsection is written FIRST, and it is CHEAP.** Count the surfaces the backlog names as its
landing set, sum them, and compare the sum to the 15 story-point A1 cap **before** any Domain Model /
Requirements / API Contracts content is written for the unsplit shape. It comes first because it is
what decides whether the expensive modelling should be written at all. The figure is a TRIAGE BAND —
deliberately NOT the recorded spec size.

**The counting rule (mechanical — no per-surface reasoning, no discounting, no re-estimating).**
Count the surfaces the backlog names as its landing set, sum, and compare. An uncertain surface
counts. Every surface counts at its face value; nothing is argued away.

| Surface counted | Points |
|---|---|
| each file the change edits or deletes | 1 |
| each file the change creates | 2 |
| each new instrument/mechanism added inside an existing file (a predicate family, a suite, a parser) | 2 |
| each acceptance criterion | 1, and **at most 3 in total from this line** |
| each cross-cutting set the change must re-cut in more than one place | 1 |

**Cap check — TWO figures, and only ONE of them is the trigger.** This census is a PRE-SCREEN written
before any modelling. The ENFORCED cap is A1 (read by `domain/guards.rs`: the effort parse of the
`## Staffing Plan` canonical size line, the `> 15` comparison and the `## Scope Override` escape — the
Product Owner's sanctioned way to carry an over-cap slice without a split, recorded on the ISSUE BODY
that the planning-exit guard reads), and it reads the HONEST
total, never the census band. The split trigger is the honest total: **a plan whose honest total
exceeds the 15 SP cap is the ONLY mid-pipeline split trigger** (G-602, pinned as the SIZE-only clause
in the Product Owner's playbook; the Orchestrator REPORTS a breach and files nothing).

- **Census total > 15 with the honest total at or under 15 — a CALIBRATION reading, NOT a split.**
  Record the split axis and what moves versus what stays, then measure and state why no
  file-independent, contract-complete split of this slice exists; disclose the breach on the triage
  marker and in `## Discussion`, and CARRY the slice. Do not stop the modelling and do not infer a
  `## Scope Override` on either home. The next orchestrator must never have to adjudicate a
  contradiction between the two figures.
- **Honest total > 15 — the remedy is decided and recorded FIRST** (axis + what moves versus what
  stays), and the modelling stops until it is. The remedy has TWO forms: an **independently shippable
  value stream** takes the sibling-split remedy (separate backlog issues, each INVEST-clean); a
  **coherent feature** — one indivisible value stream — takes the recorded-override remedy:
  the remedy is one issue with sub-tasks (`ST-1..ST-N`) on one spec branch. The Product Owner records
  the `## Scope Override` on the ISSUE BODY, which the planning-exit guard reads; the A2A
  `## Scope Override` escape is retained, and an override does not skip the Triage Census.

This census runs in front of A1, on surfaces rather than on task effort. Test artifacts authored by
the sole test author are not counted as file surfaces: they are the verification of an acceptance
criterion already counted, and counting both double-counts one surface. A product-doc edit or a
config/data file is a surface like any other — derive the table from the capsule file lists, never
from the product-code surface alone (G-616, G-621, G-601, G-602).

**Subsection order.** The subsections below are written in the order they appear here. Where the
honest total breaches the cap, the step above (the split, or the override) is completed before any
modelling content is written.

**Calibration duty — record BOTH totals, each under its own marker.** The triage total goes on the
triage marker above; the honest spec total goes on the canonical size line in `## Staffing Plan`, and
neither is ever restated in the other's place (the triage line must not spell the size marker
anywhere, not even inside backticks). The pair is recorded precisely so that their divergence is
DATA: the counting rule and the cap are corrected from recorded readings, never from opinion. The rule
is deliberately conservative and asymmetric — a false split costs one extra issue, while a missed
split costs a rework round — so an over-read on a documentation-heavy slice is the intended
direction, and it is disclosed rather than hidden.

### Family Inheritance

<the continuation record. Write it ONLY when this slice continues a feature family — a member of a
multi-member family per `families --issue <N>`. An ABSENT record is the no-inheritance case (a slice
with no family link behaves exactly as today), so OMIT this whole subsection when there is nothing to
inherit; it is an optional `###` subsection and adds no `##`-level heading.>

- **Family:** <the key `families --issue <N>` renders — `revises:#<root>` | `feature:<slug>` | `unlinked:#<id>`>
- **Inherited from:** <exactly one `#<id>`, a member of that family>
- **Inherited:** <comma list drawn from the closed vocabulary `plan`, `case-law`, `qa-suite`>
- **Changed:** <comma list drawn from `plan`, `case-law`, `qa-suite`, `contract`, `invariant`, or the literal `none`>
- **Coverage delta:** <one `AC<n> -> inherited (#<src>)` or `AC<n> -> new` clause per declared AC id, `;`-separated>

The decline form — legal ONLY for a single-member family (`families --issue <N>` reports one member):

- **No family link:** <non-empty reason; mutually exclusive with the six fields above>

### Domain Model (file:line)

<affected systems + event/data flow, every claim cited `file:line`>

**Stale-set search (required when this spec retires or renames a value, symbol or surface):**

> **The set of files to be swept is the EXECUTED search and its output — never an asserted one
> (G-444, G-555).** Write the search you will run, run it, and paste **the command and its full
> output** here. Every output line carries an owning sub-task, or an explicit disposition with a
> reason, stated **by row id and by surface**. A plan that retires a value and carries no executed
> search is returned at convergence and refused at the plan-assembly transition. "Re-derived by
> grep" — or "I re-derived the set" — without the command and its output is a **claim**, not a
> derivation.
>
> **Match on both keys:** the retired value in its rendered spellings **and** the retired symbol.
> **Disposition three ways, by surface:** retired-and-wrong (inverted in place); still-correct on a
> neighbouring surface (**byte-identical, and named as this round's control**); a row that cites a
> stale row (the cited row is read, and both are re-cut). **A re-cut is a rewrite** of the falsified
> sentence — an appended note beside a sentence that still states the retired value is not a re-cut,
> because the row then asserts both and a reader follows the first.

### Requirements

Two layers — behavioral in EARS, everything else in prose:

**Behavioral requirements (EARS):** one EARS clause per observable behavior —
`WHEN <trigger>, the system SHALL <response>` (use `WHILE <state>` and
`IF ... THEN ...` where they fit). EARS clauses map 1:1 to the QA Plan test cases.

**Non-behavioral requirements & constraints (prose):** architectural constraints,
NFRs, cross-cutting budgets (latency, memory, retention), and anything that is not
conditional observable behavior — plain measurable prose, not forced "shall" statements.

### API Contracts & Data Models

<endpoints, payloads, schemas, data models — as code blocks>

> **Command sketches satisfy the repo's own lint budget (G-634):** a command sketch with more than
> seven flat parameters names the bundled args/wire struct it pre-authorizes (or stays within the
> lint's parameter count), because `clippy::too_many_arguments` under `-D warnings` rejects the flat
> form. A test-only predicate's public re-export seam (G-616/G-525) is named in its capsule's
> `Files:` line; and a narrowing guard on a shared event listener enumerates every emitter class,
> user gestures and host-internal announcements alike (G-635).

### Sub-issue Decomposition + Effort Estimates

<one `- [ ]` line per independent sub-issue; effort estimates feed the Staffing Plan.
Every sub-task line carries: intent (goal + why), non-goals / regression invariants
(what must NOT change — mandatory for refactor/perf/infra), the EARS requirement IDs
it satisfies, and the files it owns. Developers work these checklist items on the spec branch.>

- [ ] Sub-task 1: <intent → why; non-goals; EARS #; **Files owned:** `<path>`, `<path>`>

> **One line per capsule (the planning-exit co-change gate reads line by line).** A capsule bullet and
> its `Files owned:` marker stay on the SAME `- [ ]` line — a wrapped bullet whose marker sits on a
> continuation line is read as no capsule, and the gate fails closed on a plan whose file list names a
> recording table. The gate-side continuation parse is routed as M-CAPSULE-LINE-PARSER in the `#3552`
> machine-batch note.

---

## UI/UX Expert

### Design Assets (or the reasoned N/A / override)

<Design assets, OR the `N/A` line as the disposition followed by a record. Write the disposition as an
ordinary unindented line (not inside a fence), as the FIRST non-heading content line of this
section, so the planning-exit check can read it (formats and validity rules:
`playbooks/ui-ux-expert.md`, "The design record"). The `N/A` line comes FIRST and the record comes
SECOND — a section whose first content line is the reason reads as a pinned section:

    N/A
    **N/A reason:** <one sentence naming the property that makes the work non-visual>

or, in place of the reason, an approved override:

    N/A
    **Design override:** <path> | why: <why a user can never SEE that path's effect>

and, when the plan declares motion and/or interactive controls, the record also carries an
ordinary UNINDENTED line (never the section's first content line):

    **Motion/chrome:** present | <the animated surface(s) and/or interactive control(s)>
    **Motion/chrome:** none | reason: <the surface has neither motion nor interactive chrome>

and, when the plan's file list touches product docs/guidance (`docs/**.md`, excluding
`docs/agentic-pipeline/`), the `N/A` also carries a **Copy contract:** block —
`- true: <claim> | row: <id>` and `- false: <claim> | row: <id>`. A doc cited BY LINE RANGE is not
counted by the planning-exit census (it collects tokens ending in `.md`), so a slice that edits a
doc cited that way owes the contract by discipline and says so in the plan.

The other branch is a PINNED section with design content: it records exactly one direction AND one
derived-choices line, both ordinary UNINDENTED lines and neither the section's first content line:

    **Design direction:** <short unique direction name> | derived from: <concrete artefact>
    **Design choices:** spacing/radius: <value> | typography: <value> | motion-or-state: <value>

The three labels in `**Design choices:**` (`spacing/radius:`, `typography:`, `motion-or-state:`) are
literal and required — a pinned section without the line is REFUSED by the planning-exit check,
naming the missing marker. An `N/A` / override section is not pinned, so it owes no
`**Design choices:**` line (a non-UI plan pays nothing).>

> **A Focus clause names the layer that decides the control's focus indicator (G-365, G-640).** For a
> control rendered through a component recipe (a button, an accordion trigger), the focus ring is
> painted by the component recipe layer from the framework's stock palette token, which outranks the
> global base-layer focus-visible rule. The design record's Focus clause names the recipe-layer
> override mapped to the theme's focus token as the mechanism — never the global rule alone — and the
> plan names the recipe (or slot-recipe) path where that mapping lives, so every control the recipe
> covers (including future consumers) resolves the theme ring.

> **A design-record trait that names a component prop is an owned code anchor on the rendered control (G-644).**
> A trait in `**Design choices:**` (a radius, spacing or typography token) is carried by a prop or token set on
> the rendered control itself; a shared wrapper primitive that passes children through supplies nothing, and
> the framework's stock component recipe default renders whenever the prop is omitted. State the owning
> prop/token for each named trait in the UI/UX component spec, and have the QA `[pin]` row assert each trait's
> resolved rendered value individually, rejecting the framework's stock default (#3487 round 1:
> `borderRadius="md"` controls rendered the framework's stock 4 px radius because the prop was omitted).
> A `[pin]` row's `fails if:` clause may only judge the traits `**Design choices:**` NAMES (G-661): a
> framework recipe default that realizes no named trait (a stock shadow, border or focus ring) is not a
> pin failure and is never the row's fails-if — where the design intends to own such a trait, name it in
> `**Design choices:**` first, or re-cut the clause; a disclosure does not clear a literal fails-if.

> **A design record's statement about what a control RENDERS is an expectation, not a fact (G-659).**
> A measured hit-target or box size — "the clickable label row exceeds 24×24" — is the framework
> recipe's rendered geometry; no source read or jsdom run produces it, so write the expectation per
> control as an expected-to-measure with a `fails if` on either dimension, never as a settled fact that
> lets the plan leave the control alone (the live bounding-box read in the QA row is the receipt).
> Where the control belongs to a shared primitive the plan declared out of its edit set, name the route
> in a capsule: a Product Owner `edit-issue` scope amendment before implementation, naming the one
> primitive file, the minimal token-only change and the invariants left untouched.

> **A reused shipped control's motion behaviour is a consumed-property claim, read at its recipe (G-663).**
> A design record that says no animation is authored because "the only motion is the existing control's
> loading indicator" has assumed the reused control is already reduced-motion-aware; the framework recipe's
> transition and its child loading indicator's stock animation are unconditional, and a suppression on the
> control does not reach the child element. Read the shipped recipe and state the suppression on BOTH
> elements, plus the committed pin, as the owning capsule's deliverable in its Work bullet — the QA edge
> case asserting the rendered behaviour must trace to that bullet, not only to a QA row (G-409, G-273).

> **A reused compound control's slot recipe may animate more than one slot (G-673).** Enumerate every
> animated slot from the recipe source — a dialog recipe animates both its content slot and its backdrop
> slot unconditionally — and state the reduced-motion suppression on EACH slot plus a committed pin per
> slot (its own planted-defect control, and any file-wide count of the suppression fragment re-cut in
> the same pass), in the owning capsule's Work bullet. Suppressing the slot the component already
> suppressed says nothing about its sibling slots.

<!-- The indented blocks above are EXAMPLES. Indentation is NOT a marker: strip() removes fenced
     blocks and HTML comments only, and the classifier reads the first non-heading content line, so
     a block that opens with the reason reads as a PINNED section with no valid direction. Every
     example value is also an unfilled `<...>` placeholder, which the C1 validity rule rejects as
     ABSENT. A real record is written as ordinary UNINDENTED lines — `N/A` first, the record
     second. Design content is the other branch, and it carries a `**Design direction:** <name> |
     derived from: <artefact>` line because a pinned section records exactly one direction. -->

---

## QA Expert

> **Verification policy: live** — replace `live` with `static` if every AC in this plan is
> genuinely verifiable without observing a running system. That includes a **prove-a-negative
> / static-config AC** (the absence of a privilege or debug surface, or a build-profile/config
> value such as CSP, `withGlobalTauri`, a capability grant, or `#[cfg(debug_assertions)]`
> gating) — those MUST be `static`, verified from the source/config/built artifact via
> `Read`/`Grep` plus the committed gate wrapper (`run-exitcode.ps1`). `live` is ONLY for a
> genuine runtime behaviour a user can observe. Emission/observability features (telemetry,
> spans, events, metrics, UI rendering) MUST stay `live`: the testing exit gate and audit
> fail-closed unless the tester's Evidence references `telemetry_spans` (a live-query result)
> for live-policy plans. A static PASS for a live-policy plan is a false PASS.
>
> **The LIVE row names the receipt's real producer.** A rendered-webview live receipt (a DOM or
> geometry read, a screenshot) is live evidence on its own for a feature that ships no telemetry
> producer of its own; the CLI emit path writes RTDB rows, never spans, so it is never a
> `telemetry_spans` leg (G-256). Do not bind a non-zero spans count to an emit command, and do not
> bind it to the app's own **boot** — the app emits no spans itself. A non-zero spans leg names the
> PRODUCER SESSION that emits them, with the receiving env live before that session runs (G-596); a
> feature with no OTLP producer rides the rendered-webview receipt and says so.
>
> **This is the plan's ONLY verification-policy declaration** — another section describes the
> policy by reference and never restates a class, because the machine reads every line and the
> weaker class wins (G-007).
>
> **A CI-workflow-logic spec is `static`:** when the deliverable is workflow source and its gate
> semantics (path filters, job graph, aggregator logic, required-check identity) there is no app,
> webview, or telemetry surface, so `live` is unsatisfiable. Declare `static` AND bind a real CI
> run of the workflow on the spec PR's final head SHA as the receipt, and pre-authorize the
> literal disclosure `logic-verified, no discriminating run` for any row this spec's own PR
> cannot discriminate (G-410).

### QA Plan

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|

> **Perceptual a11y rows (conditional — AC1/AC4).** When the `## UI/UX Expert` section declares
> `**Motion/chrome:** present` (or the plan's file list names any `apps/ui/` path), this table MUST
> carry one data row per id — `A11Y-FOCUS`, `A11Y-REDUCED-MOTION`, `A11Y-TARGET-SIZE` — with the id
> as the LEADING token of the Test-case cell, written bare — no backticks or emphasis around it
> (the gate reads the raw cell and refuses a wrapped id; G-619). A `**Motion/chrome:** none | reason: <why>` line
> records the omission, so the rows are not required. The row DEFINITIONS are single-sourced in
> `docs/agentic-pipeline/playbooks/qa-expert.md` ("### Perceptual a11y rows (single-sourced)") and
> are NOT restated here (AC4).
>
> **A focus-visibility row names the recipe path as the observed mechanism (G-640, G-365).** For a
> control rendered through a component recipe, the row binds the focused control's computed focus
> indicator to the theme's focus token and its preset-resolved value — and rejects the framework's
> stock palette value — in every scored preset. Asserting only that a ring is present, or reading the
> global base-layer rule's declaration, does not prove the component's own ring: the component recipe
> layer outranks the base layer. Drive it with the explicit focus action (G-629), not a Tab traversal.
>
> **A resting-state row names the lever that produces the state (G-648).** Do not write "at fresh boot
> the subsystem is idle / stopped / empty". Read the shipped startup path for auto-start or restore
> steps that transition it before the first read; when the resting state is needed, name the shipped
> stop/disable command, order the row lever-then-read, and keep a control that the lever took effect.
>
> **A stop lever is undone by a mount-time auto-launch (G-662).** A surface the recipe's own
> navigation mounts can re-run a one-shot auto-launch and restart the subsystem after the stop
> lever. Mount the auto-launching surface while the subsystem is healthy first (consuming the
> one-shot), navigate away, then stop and run the flow, and keep a control that the stop still
> holds at the check.

> **A doc-driven generated artifact is a required co-change, and a zero-diff row carves it out (G-666, G-621).**
> When the slice edits the source document of a checked-in generator (for example the notices document
> the credits generator hashes into its artifact), the generated artifact is part of the landing set:
> name the generated path as the ONE allowed diff in its tree and assert its header / source-document
> hash equals the current document. No plan NFR, non-goal or QA row may declare that tree zero-diff —
> re-cut it in the same edit that puts the source-document path in the landing set.
>
> **A live row's expected behaviour is read from the shipped mechanism's execution target (G-404, G-407).**
> A product doc sentence or a module doc-comment is a lead, never evidence: where the shipped model
> carries an accepted limitation that contradicts the doc, the row asserts the shipped coverage and the
> gap is a named limitation routed to its owning follow-up (G-583).

<plus pass/fail criteria, required test data, non-functional checks>

> Every evidence artifact a row names must be a **NON-DRAFT record** — the POSTED timeline
> comment or a committed / non-consumed path; never a `.opencode/tmp/<issue>/` timeline draft
> (the developer summary, the tests-runs draft, the triage plan or a fix plan), which the
> transition posts and then consumes (G-415).
>
> **Every row names the world its reading DIFFERS from the correct world (G-476, G-520).** Write
> the value or identity the row asserts AND the control that makes it fail; then write what the
> defect would read here. If the defect produces the same reading, the row is not evidence — this
> is a plan-time check, not a testing-time discovery. The canonical failure it prevents: a row
> measuring a *count* was satisfied by the very overwrite it existed to catch, because the defect
> produced the count.
>
> **And these checks state their CHANNEL, because not every class is plan-checkable (G-538).** The
> two lines above are caught by reading a row's own text before it binds. Two classes are **not**,
> and no plan artifact can carry them: a row whose refutation lives in a **live probe's numbers**
> during the drive, and a blocker whose refutation lives in a **prior round's record** for the same
> environment. For those, write the honest form — *this one requires execution; the step that
> catches it is reading the probe against its own stated predicate and searching the record for a
> prior reading on this environment* — rather than a template line claiming plan-time coverage.
> A guardrail that overclaims is worse than an honest "this class requires execution", because the
> coverage claim is what stops the next agent from looking.
>
> **Every sub-task in `### Sub-issue Decomposition` is named by at least one row here (G-409, both
> directions).** The coverage graph is over acceptance criteria, and a sub-task is not a node in it —
> so a sub-task whose deliverable set is checked only as a clause of somebody else's row ships
> unverified. Read the check SET-EQUAL: a row demanding an artifact no sub-task's Work bullet names is
> a plan defect (an artifact nobody was asked to make), and a sub-task no row names is the same defect
> the other way round (an artifact nobody was asked to check). Return either at convergence, in the
> same pass.
>
> **A measurement-first plan pre-registers its outcome rule (G-618).** When the deliverable is a
> reading rather than a change, state BEFORE any reading exists: the floor at which a negative carries
> meaning, the unit of counting, the exact form of every negative branch (including an impossibility
> arm with its own predicate), and the control that separates the branches — a non-zero reading through
> the real path plus a population identity that closes. Every zero is published with its count and
> session total, never as "not used". "No change needed", with the measurement attached, is a
> delivered outcome only when such a rule chose it.
>
> **A measurement-first plan also pre-registers its DATA SOURCE's own precondition (G-625).** Before
> the harness or instrument is built, name the store the reading comes from and its schema state,
> run the plan's exact filter arithmetic against it, and publish the count at every stage from the
> total down to the distinct qualifying rows beside the floor the outcome rule needs. State which
> arm a source below the floor selects and whether the frozen instrument is still worth building at
> that count. Verify the schema by a read against the named store, never from its version or the
> app's documentation.
>
> **Check every arm of a decision table for REACHABILITY on the plan's own data path (G-626).** Walk
> the condition tree over the outcome space — including the empty-window, unreachable-store and
> zero-session worlds — and confirm each arm's precondition can hold in the world it is meant to
> select, and that the table's own precedence routes each world to its intended arm. A precondition
> that needs rows only a non-empty population produces cannot gate the population arm; give that arm
> its own read, or reorder the arms so the population check precedes the instrument check. The same
> walk covers an API contract's VALIDATION LADDER: each refusal code needs an input class that passes
> every earlier predicate, or a general earlier rule shadows the specific code.
>
> **Every receipt names its POPULATION (G-524).** Where a row's claim is a cross-cutting invariant
> — a registered command is also granted, a set is complete, every consumer agrees — the receipt is
> the assertion AT the invariant's scope, quoting its executed count, never a narrower run whose
> green is a true statement about the scope the executor happened to touch. A receipt that can only
> be obtained by hand (a count, an enumerated list) names the assertion that encodes the set and the
> count that assertion reported.
>
> **A set this plan RE-ENUMERATES is derived from the product's own emission points, never by
> subtracting from a previous plan's list (G-509, G-524).** A re-cut authored by trimming the set
> that was wrong inherits the wrongness one member deep — it will exclude a value the product
> genuinely paints or emits, and redden a correct implementation. List the emit/paint sites that
> produce each member, and treat a member with no site as a finding rather than a deletion.

---

## Summary

<goal + acceptance criteria>

- **Landing set:** `<path>`, `<path>` — every path this plan edits or creates, backticked and comma-separated; one or more rows, and the union of their paths is the declared landing set
- **Zero-diff:** `<tree>/` — include this row ONLY when the plan declares a tree unchanged; the backticked tree/glob is the one this plan asserts carries no diff

> **The landing set is DECLARED here, and the planning-exit gate reads it (L1 / L2 / L2b / L3).** The
> gate reads a marker only when it begins an ORDINARY body line — one leading `- ` bullet and
> surrounding whitespace allowed — so the same phrase written mid-line, inside a blockquote, or in
> prose is NOT a declaration. **L1 (membership, plan-time, ENFORCED):** if any capsule's `Files owned:`
> list names a path governed by a recording table, that table's own path MUST appear in that capsule's
> list OR in at least one `**Landing set:**` row. **L2 (no closed-world exclusion, plan-time,
> ENFORCED):** while L1 holds, no `**Landing set:**` row and no `**Zero-diff:**` row may state the set
> in a form that excludes the table's path. **L2b (vocabulary boundary):** the gate reads ONLY these two
> markers — an exclusion phrased without them is out of the instrument's coverage, and the gate says so
> in its own report. **L3 (full equality of the row with the union of every capsule list): NOT asserted
> at plan time** — it is the architect's convergence duty, and the gate's boundary states that limit.

## Staffing Plan

- **Effort:** <N> story points (spec total — the recorded size)

<# developers, roles, estimated effort, heuristic used>

> The machine parses the spec size for trend normalization from a line in the exact form
> `- **Effort:** N story points` in this section (marker `**Effort:**`, then the digit
> run) — keep that exact marker format here; prose like "Effort: N story points" in
> backticks or mid-sentence is NOT parsed. The marker line itself carries a PLACEHOLDER
> token, never a digit: this template is copied VERBATIM into every A2A working file, so a
> digit written here would become a default spec size for every plan in the pipeline, read
> before anyone has sized anything.

## Deployment Notes

<branch strategy, CI checks, infrastructure needs>

> **One isolated environment per issue (G-544).** An issue holds ONE live env lease: a plan that
> needs a second store names the SEQUENTIAL construction (Down the first, Up the second under its
> own slot, data dir, cluster and store) or gives the second env its own issue id — never two
> concurrent env ids under one spec. `dev-env.ps1 -Action Up` also refuses while the repo root is
> not on the spec branch, so `align-root` precedes opening the measured env.

## Risks & Mitigations

<risk> → <mitigation>

*Authored by Orchestrator*

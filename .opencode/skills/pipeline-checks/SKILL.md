---
name: pipeline-checks
description: Runs the pipeline's committed audit checks — plan drivability (flag undrivable QA rows before planning→implementation) and product-subtree diff (decide whether a docs/pipeline-only commit after a live capture invalidates served evidence). Load when validating a plan before implementation, or when deciding whether a re-serve is owed after a post-capture commit.
---

# Pipeline Checks

These committed instruments turn prose guardrails into deterministic checks.

## 1. Plan drivability census

```
powershell -NoProfile -File .opencode/scripts/check-plan-drivability.ps1 -Issue <N>
# or: -File <path>   [-WarnOnly]
```

Reads the `## QA Expert` section of `.opencode/tmp/<issue>/triage.md` and reports
every QA row that cannot be driven as written:

- an obvious placeholder — `<executor>`, `<evidence>`, `<how>`, `TBD`, `TODO`, `upload-pending`;
- a data row with an empty evidence cell;
- no QA table at all.

Run it before `transition planning → implementation`; fix every `PROBLEM:` line
first. Exit codes: **0 = drivable**, **1 = not drivable**, **2 = error**.
`-WarnOnly` reports problems but exits 0 (advisory). `-SelfTest` runs the thirteen
built-in controls.

### The planning-order + number-marker pin (Spec #3404)

The same script is also the STRUCTURAL PIN for the plan's shape — the thing that
reddens when the triage step is moved after Domain Model, or when either number
marker disappears. It asserts the shape on two artifacts, with **deliberately
different tolerances**, and each takes its own `PROBLEM:` family so a correct
implementation cannot be reddened by the other arm's rule:

- **Template arm** (`Test-TemplateOrder`) — runs ALWAYS, and resolves
  `docs/agentic-pipeline/templates/triage-plan-template.md` from `$PSScriptRoot`
  (two levels up, the same root convention `check-playbook-ceilings.ps1` uses, so it
  measures identically in the repo root and in a `.worktrees/<N>` checkout). It
  requires the template's `## Software Architect` to OPEN with the subsection whose
  normalised heading prefix is `triagecensus`, and both markers to exist: the triage
  marker (`- **Triage total:**` plus a `story point` tail) and the canonical size
  marker in `## Staffing Plan` (`- **Effort:**` plus a `story point` tail). A
  **PLACEHOLDER token is accepted and a digit run is NOT required** — the template is
  a scaffold, and a digit in it would become a default spec size for every A2A file
  seeded from it.
- **Plan arm** (`Test-PlanOrder`) — runs ONLY over a document carrying the FULL plan
  skeleton: all seven required `##` headings must be **PRESENT**, and the test is a
  SUPERSET, never an exact count (the posted `## Triage Plan` body begins with a
  title heading and the A2A file ends with `## Discussion`/`## Convergence`, so both
  real artifacts carry MORE than seven — an exact-count read would judge neither of
  them and would be vacuous by construction). A document carrying a SUBSET (a QA
  fixture, a fragment draft, a fix-plan extract) is **not judged and produces no
  line**. On a full skeleton it asserts the same heading-identity order AND both
  markers on the plan: the triage marker in the **FIRST** `###` subsection of
  `## Software Architect`, and the canonical size line (marker + **digit run** +
  `story point`) in `## Staffing Plan`. An absent marker and a still-placeholder
  marker both refuse — so "both numbers are recorded" is enforced by a refusal, not
  by a template instruction alone.
- **Heading identity, never text position** — headings match on a NORMALISED PREFIX
  (lowercase, alphanumerics only), mirroring `domain/doc.rs` → `section_key_matches`,
  so a suffixed heading (`### Requirements (EARS)`) matches and a RENAMED one does
  not. A census moved to SECOND is still refused even though the heading is present.
- **The line-class filter — ONE shared helper for BOTH marker arms.** Marker presence
  is read from ORDINARY BODY LINES only: a line whose trimmed text starts with `>`
  (a blockquote) is ignored, and so is any line inside a triple-backtick fence. The
  shipped template's `## Staffing Plan` carries an explanatory blockquote that quotes
  the size marker, and `ensure_triage_a2a` copies it into EVERY A2A file — without the
  filter the plan arm would refuse a correct plan and the template arm would pass on
  prose alone. **Declared boundary:** an INDENTED code block is not detected and is
  out of scope for this filter.
- **Polarity (unchanged):** 0 = clean, 1 = refused, 2 = could not judge. A missing or
  unreadable template is exit **2** and is taken BEFORE the two composed child gates
  (`RESULT: ERROR (template unreadable: <path>)`), so neither `$uiCode -eq 2` nor
  `$a11yCode -eq 2` can swallow it; under `-WarnOnly` it degrades to `RESULT: WARN` +
  exit 0. Every new `PROBLEM:` joins the SAME merged list the children append to, so
  `RESULT: DRIVABLE (no undrivable QA rows)` still prints only when everything is
  clean.
- **`-SelfTest` runs THIRTEEN controls** (`RESULT: CLEAN (13 controls)`) and the
  harness pin asserts that exact string: C-1..C-3 are the pre-existing QA-data-row
  controls, C-4 the shipped template (green), C-5 the pre-change order and C-6 a
  census moved to second (both refused — C-6's input still CONTAINS the heading, so
  only identity matching can refuse it), C-7 the triage marker deleted, C-8 the
  template's size marker deleted, C-9 a full skeleton with the triage step after
  Domain Model, C-10 a 3-section fragment (not judged), C-11 a full skeleton with the
  triage marker absent AND the size marker still a placeholder (refused naming both),
  C-12 a full skeleton whose only size line is the copied blockquote, C-13 the
  template's real scaffold line removed leaving only that blockquote. Every control
  drives the SAME predicate the real tree is judged by — there is no parallel
  implementation in the test, and every refusal control is aimed at a MUTATION of the
  shipped template or of an inline full-skeleton plan, never at a second predicate.

## 2. Product-subtree diff

```
powershell -NoProfile -File .opencode/scripts/product-subtree-diff.ps1 -Served <sha> -Intended <sha>
```

Compares the PRODUCT subtree (`apps`, `package.json`, `pnpm-lock.yaml`,
`apps/tauri/src-tauri/Cargo.toml`, `Cargo.lock`) between two commits. Exit codes:
**0 = UNCHANGED** (a docs/pipeline-only commit after the serve does not invalidate
product evidence — re-stamp the evidence), **2 = CHANGED** (re-serve before
re-testing), **1 = error**. Mirrors the state machine's env-evidence tolerance
(C1). `-SelfTest` runs the two built-in controls.

## 3. Guard-universe instrument

```
powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root <tree> -Tokens <file> [-PristineRoot <tree>] [-AllowHits]
```

Scans `<tree>` for the token set (one token per line) and prints the **SCANNED**,
**EXCLUDED** (`.git`/`node_modules`/`target`/`dist`/`.next`) and **HITS** counts.With
`-PristineRoot` it also prints a built-vs-pristine **EQUALITY: MATCH/MISMATCH**
receipt for the scanned/hit counts — the audit surface an absence guard needs.
Exit codes: **0 = ok**, **1 = hits** (unless `-AllowHits`), **2 = pristine
mismatch**, **3 = error**. `-SelfTest` runs the three built-in controls.

## 4. Guardrail-ledger audit

```
powershell -NoProfile -File .opencode/scripts/ledger-audit.ps1 [-File <path>] [-OlderThan 2026-10-01]
```

Reports the ledger's size and hygiene: **RECORDS**, **PENDING**, **STALE PENDING**
(Pending with an activation date before the cutoff), **STUBS**
(`on_the_go_improvement`), and **DUPLICATE IDS**. Read-only — retiring a record
remains a Curator judgment call. `-SelfTest` runs the four built-in controls.

## 5. UI surface declared

```
powershell -NoProfile -File .opencode/scripts/check-plan-drivability.ps1 -Issue <N>
```

**Section 1's census now runs this gate too.** The census invokes
`.opencode/scripts/check-ui-surface-declared.ps1` as a CHILD after its own QA predicate, streams
the child's `PROBLEM:`/`RESULT:` lines, and merges the exit code — so ONE command judges both
halves: exit **0** iff both are clean, **1** if either refuses, **2** if either could not run. A
UI-only failure never prints `RESULT: DRIVABLE`. The UI script holds **no shell grant of its own by
design** (a child process is not a grant); it is also driven by the harness `-SelfTest` pin and by
the committed QA runner, and it can be called directly with `-File <path>` from a role that may
execute the census.

Reads the plan's `## Software Architect` file list against its `## UI/UX Expert` section and
refuses a plan whose design decision was SKIPPED rather than recorded:

- an `apps/ui/` path in the file list while the UI/UX section is a bare `N/A` with no
  `**N/A reason:**` and no `**Design override:**` — the refusal names every offending path;
- an `N/A` with no one-sentence `**N/A reason:**`;
- a pinned spec (the section carries design content) recording zero or two-plus
  `**Design direction:** <name> | derived from: <artefact>` lines;
- a pinned spec whose QA section has no `[pin]` row carrying the direction name and a non-empty
  `fails if:`;
- an `N/A` over a product-doc slice with no `**Copy contract:**` block
  (`- true: <claim> | row: <id>` / `- false: <claim> | row: <id>`).

Run the census before `transition planning -> implementation`. `-SelfTest` runs the eleven built-in
controls of this gate (the census keeps its own thirteen). The record formats are the contract in
`docs/agentic-pipeline/playbooks/ui-ux-expert.md` ("The design record").

## 6. UI structure retained

```
powershell -NoProfile -File .opencode/scripts/check-ui-structure-retained.ps1 -SelfTest

# capture: DOM snapshot -> inventory JSON (pre-change; COMMIT the -Out file first)
powershell -NoProfile -File .opencode/scripts/check-ui-structure-retained.ps1 `
  -Mode capture -Dom <snapshot.html> -Surface <surface-id> -State <state-id> `
  -Commit <40-hex-served-commit> -Method tauri_webview_dom_snapshot -Out <inventory.json>

# compare: two on-disk inventories (fixture), or baseline + a served DOM with provenance
powershell -NoProfile -File .opencode/scripts/check-ui-structure-retained.ps1 `
  -Mode compare -Before <baseline.json> -After <after.json> [-Allowlist <allowlist.json>]
powershell -NoProfile -File .opencode/scripts/check-ui-structure-retained.ps1 `
  -Mode compare -Before <baseline.json> -Dom <snapshot.html> -Surface <id> -TestedCommit <tip> `
  [-Allowlist <allowlist.json>]
```

A deterministic, report-only instrument (Spec #3307) for a DECLARED UI redesign: it records a
surface's structural inventory (links, fields, handlers, headings) BEFORE the change and fails
naming every member the redesigned surface no longer offers — a redesign must not silently drop a
working control. It reads a DOM snapshot (HTML) and inventory/allowlist JSON; it never drives the
app. **The committed baseline/convention is**
`.opencode/tests/ui-structure/<surface-slug>/baseline.json` + `allowlist.json`.

- **Output:** one line per member — `RETAINED: <kind> <key>`, `CHANGED: <kind> "<old>" -> "<new>"`
  (BOTH names), `LOST: <kind> <key> (<detail>)`, `UNASSERTABLE: <kind> <reason>` — then a
  `PROBLEM:` line per malformed input / provenance refusal, then `RESULT: CLEAN|REFUSED`.
- **Identity:** `data-testid=...` / `data-fredo-*=...` / `id=...` when a hook is present, else
  `<role>|<kind-discriminant>`; a member with neither is `UNASSERTABLE`, never assumed retained.
- **Exit codes (0/1/2):** **0 = CLEAN** (capture succeeded, or no lost/changed member);
  **1 = REFUSED** (a LOST/CHANGED member, a missing/malformed baseline or allowlist, or a C6
  provenance violation — a redesign cannot pass by deleting or reconstructing its baseline);
  **2 = ERROR** (a missing/unreadable required input, an empty DOM snapshot, a bad argument combo).
  A `CHANGED` member (the key survived, the accessible name did not) is REFUSED unless an allowlist
  entry names that surviving `key` with a non-empty reason and authority.
- **Provenance (`-TestedCommit`):** the baseline's captured commit must be an ancestor of the tested
  commit, its introducing commit must be non-empty, and the product subtree must be UNCHANGED up to
  the baseline and CHANGED after it — so a baseline reconstructed after the redesign is REFUSED.
- **`-SelfTest`** runs **ten numbered controls** (a planted removal reddens; a pristine pair passes;
  a rename reports CHANGED with both names; a conditional member absent outside/inside its condition
  passes/fails; an identity-less member is UNASSERTABLE; an allowlist entry with reason+authority
  passes; one missing authority is refused; an absent baseline is refused on the real entry path; a
  reconstructed-after-change baseline is refused in a throwaway git fixture) and ends
  `RESULT: CLEAN (10 controls)`. It is pinned by `test-scripts.ps1` and run by the CI
  `docs-validate` leg.
- **Reachability:** it holds no shell grant of its own. The tester reaches it through the committed
  runner `.opencode/tests/pipeline-hygiene/fixtures/run-structure-retained.ps1` (which propagates
  its exit code and prints `EXIT: <n>`); the harness `-SelfTest` pin and the CI `docs-validate`
  `-SelfTest` step reach it directly. `opencode.json` is unchanged.

## 7. Composition gate

```
pnpm --filter @fredo/ui composition:gate       # the whole suite (all rules + controls)
pnpm --filter @fredo/ui composition:selftest   # the nine-control self-test only
```

A deterministic, **report-only** SOURCE-SCANNER (Spec #3305) for the anti-slop
*composition* tells — the sibling of the contrast gate (#3033) at
`apps/ui/src/app/theme/composition/`, under the same architecture (policy-free
producer → one oracle → literal-pinned allowlist + waiver ratchet). Colour is the
contrast gate's dimension; composition covers radii / shadows / gradients /
spacing / heading scale / spinner-vs-skeleton. It scans the authored product
source (`apps/ui/src/**/*.{ts,tsx}` MINUS `NON_SOURCE` MINUS
`apps/ui/src/app/theme/**`, the scale authority) with a declared prop vocabulary
over comment-stripped source —  no app, no webview, no telemetry.

- **Seven rules** (`rules.ts`), bounds in `constants.ts`:

  | ruleId | tier | bound (per surface = file) |
  |--------|------|----------------------------|
  | `distinct-radii` | reflex | distinct > `RADII_MAX` (3) |
  | `distinct-shadows` | reflex | distinct > `SHADOWS_MAX` (3) |
  | `distinct-gradients` | reflex | distinct > `GRADIENTS_MAX` (1) |
  | `spacing-value-count` | reflex | distinct > `SPACING_MAX` (6) OR one value across >= `SPACING_UNIFORM_MIN_SITES` (4) sites |
  | `heading-skipped-levels` | **floor** | a heading-level gap within `[min..max]` |
  | `heading-sizes-per-view` | reflex | distinct > `HEADING_SIZES_MAX` (2) OR levels not non-decreasing in source order |
  | `spinner-where-skeleton` | reflex | renders `Spinner` while it also renders/imports `Skeleton` |

- **Modes / exit codes** (`gateExitCode(mode, evaluation)`, `gate.ts`): **2 = fail
  closed** — an instrument error (a malformed or over-cap waiver) OR a STALE
  waiver (one that suppresses nothing), in EVERY mode including `advisory`;
  **1 = fail** — an unwaived **floor** finding in `blocking`, or ANY finding in
  `strict`; **0 = pass**. `advisory` (the current landing,
  `COMPOSITION_GATE_MODE`) prints findings and never fails the build.
- **The scale authority is excluded** — `apps/ui/src/app/theme/**` DEFINES the
  scales, so it is not scanned. A value supplied by an identifier
  (`boxShadow={boxShadow}`, `gap={tokens.space.md}`) is OUT of the literal
  vocabulary and produces no hit — a DECLARED coverage boundary (G-445), not a
  silent miss.
- **Read-only**: the gate never writes a source, the allowlist or the waiver set
  (both are PR diffs). `COMPOSITION_WAIVERS` is a DERIVED set (G-511, header names
  the run), frozen at `COMPOSITION_WAIVER_MAX` so it cannot silently grow.
- **`-SelfTest`** — `composition:selftest` runs **NINE controls** (7 reddening,
  one per rule; 1 non-vacuity clean fixture; 1 stale-waiver → exit 2) and prints
  exactly `SELFTEST: PASS (9 controls)`. It is pinned by `test-scripts.ps1`
  (`ui-composition: -SelfTest passes all nine controls`, which FIRST asserts
  `scanComposition.ts` exists so a deleted detector reddens by name) and run by
  the CI `ui-validate` leg as the step **`Composition gate (advisory)`**.

## 8. Playbook byte ceilings

```
powershell -NoProfile -File .opencode/scripts/check-playbook-ceilings.ps1 [-Root <dir>] [-SelfTest]
```

Enforces one recorded byte ceiling per governed role playbook (the 11 role playbooks
in `docs/agentic-pipeline/playbooks/`; `references.md` is excluded by name as the
curated store). The ceilings are LITERALS in the script, never derived from the tree
at check time - a derived ceiling would read the grown file and pass, which is the
vacuity this guard exists to prevent. `-Root` defaults to the checkout containing the
script (two levels above `$PSScriptRoot`), so it measures the same in the repo root and
in a `.worktrees/<N>` checkout; playbooks are read at
`<Root>/docs/agentic-pipeline/playbooks`.

`ondisk` in the TABLE line counts the GOVERNED playbooks present on disk (the `*.md`
files minus the named exclusion): a clean tree reads `ondisk == entries == compared`; an
extra unrecorded `*.md` raises `ondisk` above `entries`, and a recorded-but-absent
playbook leaves `ondisk` below `entries` - both fail closed with exit 2 naming the
offender. The excluded `references.md` is never counted, and its ABSENCE is itself a
fail-closed error (the exclusion is a POSITIVE presence check, not a subtraction).

- **Output, one line each - five families:**
  - `ROOT=<resolved absolute root>`
  - `TABLE measuredAt=<40-hex> entries=<n> ondisk=<n> compared=<n> excluded=references.md`
  - `MEASURED n=<n>` (summary) plus one `MEASURED <name> bytes=<n> ceiling=<n> delta=<int>`
    row per playbook at or below its ceiling (`delta=0` is the ratchet; negative = under)
  - `VIOLATION <name> bytes=<n> ceiling=<n> delta=+<k>` - one per playbook past its ceiling
  - `PROBLEM: <reason>` (one per fail-closed offense) and the final `RESULT:` line
- **Result lines:** `RESULT: WITHIN CEILINGS (n=<n>)`, `RESULT: GROWN (violations=<k>)`,
  `RESULT: FAIL-CLOSED (<n> problem(s))`.
- **Exit codes, house polarity:** **0 = within every ceiling** (or `-SelfTest` clean);
  **1 = one or more playbooks past their ceiling** (or a failed control); **2 =
  fail-closed** - the instrument could not judge: an unreadable/missing file, an empty
  or unstamped table, a recorded-vs-on-disk mismatch in EITHER direction, or a missing
  `references.md` (a stale exclusion).
- **`-SelfTest`** runs **21 numbered controls** and prints `CONTROL k/21 <name>
  PASS|FAIL (<detail>)` then exactly `RESULT: CLEAN (21 controls)`. One growth control
  per table entry is DERIVED from the table, so a playbook added tomorrow adds its
  control; the set includes the pristine/at-ceiling/under-ceiling arms, both closed-class
  directions, the empty/unstamped table, a missing `references.md`, and two
  REAL-entry-path controls (the shipped checker on a grown tree, and a mutated copy on
  the real tree). The harness `selftest-count` pin asserts the exact `(21 controls)`
  string, so removing a control reddens by name.
- **Reachability:** it holds **no shell grant of its own** (a child process is not a
  grant; `opencode.json` is unchanged). The harness drives it directly, and every role
  reaches it through
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-ceilings.ps1"`.

## 9. Families fixture driver

```
powershell -File .opencode/tests/pipeline-health-measures/fixtures/families-fixture.ps1 `
    -Action <Run|Up|Down|SelfTest> [-World <base|extended|one>] [-Issue <N>] [-All] [-Json] `
    [-TokenExport <repo-relative path>] [-StoreDir <path>]
```

The committed driver for the `families` fixture world (Spec #3614 AC1) — no per-round
ad-hoc probe is needed. It lives under `.opencode/tests/pipeline-health-measures/fixtures/`
and plants BOTH roots the token join reads: the record JSONL under a throwaway
`FREDO_MOCK_STORE` store and the dispatch records under `<root>/.opencode/tmp/936001/` and
`936002/`, plus `<store>/families-export.json`; invokes the shipped read with CWD at the
repo/worktree root; prints the output plus `EXITCODE=<n>`; and sweeps the store and both
dispatch dirs in `finally`.

- **Actions:** `Run` (default) plants, runs the read and prints `EXITCODE=<n>`;
  `Up` plants only and prints `STORE=`, `EXPORT=`, `DISPATCH_DIRS=`, `FREDO_MOCK_STORE=`;
  `Down -StoreDir <path>` sweeps the store and both dispatch dirs; `SelfTest` is hermetic.
- **Worlds:** `base` (default) = `936001`/`936002`, sessions `ses_fam_936001`/`ses_fam_936002`
  (the two-slice `revises:#936001` family); `extended` = `936301-936303`, `936310-936311`,
  `936320`, `936330`, `936340` (dangling -> `936399`), `936401-936403`, `936411-936412`;
  `one` = `936421`. `extended` and `one` are record-only (NO dispatch dirs).
- **Namespace rule and drift refusal:** every family fixture id/session is the shipped
  builder's `936xxx` allocation (`New-MockHealthFamilyStore`,
  `.opencode/scripts/test-scripts.ps1:5806-5841`). `-Action SelfTest` prints `SELFTEST: PASS`
  (exit 0) and refuses a mismatch with `DRIFT: <detail>` (exit 1) when its ids/sessions
  disagree with that builder or with the committed export fixtures' matched session ids — a
  drift is refused, not absorbed. Exit 2 = the driver could not run (a missing dependency, or
  a pre-existing dispatch dir — named, never clobbered).
- **Never concurrent with the harness:** `.opencode/scripts/test-scripts.ps1` takes a RUN
  LOCK and its C-13 builder plants the same `.opencode/tmp/936001`/`936002` dirs; the driver
  refuses if either exists.
- **Reachability:** the tester and the qa-expert hold `powershell -File .opencode/tests/*`
  (direct); the developer (and the other `run-exitcode.ps1 -Command` holders) reach it with
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/pipeline-health-measures/fixtures/families-fixture.ps1 -Action SelfTest"`.
  No permission change is owed (`opencode.json` is unchanged).

## Notes

- Every script here is read-only — it never writes to the repo, the event log, or GitHub.- After editing either script, run `-SelfTest` and then the pipeline harness
  (`test-scripts.ps1`), which pins every self-test.
- The plan census is a *pre-flight*: the state machine's A3 guard independently
  refuses the same placeholders at the planning exit, so the two agree by design.

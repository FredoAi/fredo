---
name: source-trust-lint
description: Mechanically lints one research record's shape, citations and evidence ledger with the offline script check-source-trust.ps1 — the top decision block, the closed outcome vocabulary, the six pinned headings, the ledger's five mandatory fields, the claim grammar, repo path:line resolution and the bare-URL scan. Use before handing a spike or research record to a reviewer, when a citation is missing an accessed date or an excerpt, when a load-bearing claim has no ledger row, when a record is reported as failing a citation gate, or when you need the closed set of violation codes the linter emits.
---

# Source-trust lint — the mechanical citation check

## What this skill does

Runs the citation/link linter `.opencode/scripts/check-source-trust.ps1` over ONE research record and
prints one line per violation, each naming its code, file and line. It is the author's, reviewer's and
tester's local check of the citation half of `docs/agentic-pipeline/source-trust-standard.md`.

The linter judges presence, shape, locator form and resolvability only. It never judges whether a
source supports a claim, never measures an excerpt against its 25-word cap, and never reads the prose of
`## Decision` beyond the outcome token.

## When to use it

- **Before a record goes to review.** A spike or research record is written to the standard; run the
  linter and fix every line it prints before handing it over.
- **A citation is incomplete.** A ledger row has no accessed date, no excerpt or anchor, or its source
  is not a re-fetchable locator.
- **A claim has no ledger row.** A `[load-bearing]` claim in `## Findings` is not named by any
  `supports` cell.
- **You need the code list.** The violation codes are single-sourced in this file — the standard points
  here rather than repeating them.
- **You want to prove the instrument.** `-SelfTest` drives the linter's own controls, hermetically.

## Procedure / Steps

### 1. Run the offline check (the default)

Both spellings below are granted to the consumer set and are equivalent; use the one your brief names.

```
powershell -File .opencode/scripts/check-source-trust.ps1 -File <record.md>
powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -File <record.md>
```

The default run opens no socket. Its report is printed to stdout in this order:

```
FILE=<path>
LINK-CHECK: skipped (offline default; pass -ResolveLinks to attempt http(s) resolution)
VIOLATION <CODE> <path>:<line> :: <detail>
GAP LINK-UNVERIFIED <path>:<line> :: <url> <reason>
RESULT: CONFORMING (violations=0)
```

`RESULT:` is one of `RESULT: CONFORMING (violations=0)`, `RESULT: VIOLATIONS (n=<n>)` or
`RESULT: FAIL-CLOSED (<reason>)`. Violations are printed in document order, and `n=<n>` equals the
number of printed `VIOLATION` lines. A violation line never prints a bare count: it names its code, its
file and its line.

### 2. Read the flags and the exit code

| Flag | Meaning |
|---|---|
| `-File <path>` | the record to check; required unless `-SelfTest` |
| `-ResolveLinks` | opt in to resolving the ledger's `https://` sources (off by default) |
| `-MaxLinks <n>` | how many links resolution may attempt; default `20` |
| `-TimeoutSecs <n>` | per-link probe bound in seconds; default `5` |
| `-SelfTest` | run the hermetic self-test instead of checking a record |

| Exit code | Meaning |
|---|---|
| `0` | conforming — zero violations |
| `1` | one or more violations |
| `2` | fail-closed — the linter could not run (unreadable or missing file, an unbound argument, a missing or ambiguous `-File`) or requested link resolution was left unverified |

An invocation the linter cannot interpret exits `2`; it never defaults a flag and never reports a
broken invocation as a violation.

### 3. The violation codes (closed set — 14, and no fifteenth)

| Code | Fires when |
|---|---|
| `SHAPE-TOP-BLOCK` | the first content after the H1 is not the four-line block `- **Question:**`, `- **Outcome:**`, `- **Date:**`, `- **Evidence ledger:**` in that order, or a second such block appears later (`duplicate top decision block`) |
| `SHAPE-OUTCOME` | the `- **Outcome:**` value's first token is outside the closed vocabulary `adopted`, `rejected`, `inconclusive`, `no-change` |
| `SHAPE-HEADING` | one of the six pinned H2 headings (`## Question`, `## Method`, `## Evidence ledger`, `## Findings`, `## Decision`, `## Review`) is missing or out of order |
| `SHAPE-LEDGER-COLUMNS` | the `## Evidence ledger` table is absent, or its columns are not `claim \| source \| accessed \| excerpt \| supports` in that order |
| `FINDINGS-CLAIM-GRAMMAR` | a `## Findings` bullet does not match `- **C-<n>** [<class id>] <claim>` with the class id in `A0`, `A`, `B`, `C`, `UNVERIFIED` |
| `CLAIM-NO-LEDGER-ROW` | a `[load-bearing]` claim in `## Findings` is named by no ledger row's `supports` |
| `LEDGER-SOURCE-MISSING` | a ledger row's `source` cell is blank |
| `LEDGER-SOURCE-UNLOCATOR` | a ledger row's `source` is neither an `https://` URL (including `https://doi.org/...`) nor a repo `path:line` locator |
| `LEDGER-ACCESSED-MISSING` | a ledger row's `accessed` cell is blank or not ISO `YYYY-MM-DD` |
| `LEDGER-EXCERPT-MISSING` | a ledger row's `excerpt` cell is blank or is none of a quoted excerpt, a section anchor (`§<section>`) or the literal `ACCESS GAP: <what was attempted> — <what failed>` |
| `LEDGER-SUPPORTS-UNKNOWN` | a ledger row's `supports` cell names a claim that is not a `[load-bearing]` claim in `## Findings` |
| `SOURCE-UNRESOLVED` | a repo `path:line` source does not resolve (file absent, or the line exceeds the file's length), or — with `-ResolveLinks` — an `https://` source fails to resolve and its row records no `ACCESS GAP:` |
| `ACCESS-GAP-NOT-UNVERIFIED` | a ledger row carries an `ACCESS GAP:` excerpt whose `supports` claim is not classed `UNVERIFIED` |
| `CITATION-BARE-URL` | an `http(s)://` URL appears in the record body before `## Review` outside a `## Evidence ledger` table row (one line per URL token) |

**There is no fifteenth violation code.** The one gap code, `LINK-UNVERIFIED`, is not a violation: it
prints as `GAP LINK-UNVERIFIED <path>:<line> :: <url> <reason>` and ends the run fail-closed with exit
`2`.

### 4. Resolve the links (opt-in and bounded)

```
powershell -File .opencode/scripts/check-source-trust.ps1 -File <record.md> -ResolveLinks
powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -File <record.md> -ResolveLinks -MaxLinks 10 -TimeoutSecs 3
```

`-ResolveLinks` replaces the `LINK-CHECK: skipped ...` line with
`LINK-CHECK: attempted=<n> resolved=<n> unresolved=<n> unverified=<n>`. A link the probe cannot attempt
(network unavailable, sandbox denied) or one beyond `-MaxLinks` prints a `GAP LINK-UNVERIFIED` line and
ends the run `RESULT: FAIL-CLOSED (<n> link(s) unverified)` with exit `2` — never `0`. Resolution is
opt-in precisely so a default run never fans out network requests.

### 5. Prove the instrument — `-SelfTest`

```
powershell -File .opencode/scripts/check-source-trust.ps1 -SelfTest
powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -SelfTest
```

The self-test is hermetic: the link probe is a stub, no socket is opened, and the only files it writes
are `%TEMP%` fixtures it removes again. It prints one `CONTROL <n> PASS <name> -- <observed>` line per
control and ends `RESULT: CLEAN (28 controls)` with exit `0`. A failing control ends
`RESULT: SELFTEST FAILED (<k> of <n> controls failed)` with exit `1`.

### 6. The two fixtures

| Fixture | Role | Expected reading |
|---|---|---|
| `docs/agentic-pipeline/source-trust-worked-example.md` | conforming | `RESULT: CONFORMING (violations=0)`, exit `0` |
| `research/spikes/3469-settings-design-direction.md` | seeded defect | `RESULT: VIOLATIONS (n=42)`, exit `1` — 4 `SHAPE-TOP-BLOCK`, 1 `SHAPE-OUTCOME`, 6 `SHAPE-HEADING`, 1 `SHAPE-LEDGER-COLUMNS`, 30 `CITATION-BARE-URL` over 29 lines |

### 7. Who may run it (the consumer set)

`ui-ux-expert`, `software-architect`, `developer`, `tester` and `toolsmith` hold the
`source-trust-lint` skill allow and BOTH shell spellings above. The other six agents
(`product-owner`, `qa-expert`, `machinist`, `curator`, `auditor`, `orchestrator`) hold neither the
skill nor either spelling. The set is minimal and enumerated; a skill entry alone is not a grant.

## Examples

**A spike record passes its mechanical check:**

```
powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -File docs/agentic-pipeline/source-trust-worked-example.md
FILE=docs/agentic-pipeline/source-trust-worked-example.md
LINK-CHECK: skipped (offline default; pass -ResolveLinks to attempt http(s) resolution)
RESULT: CONFORMING (violations=0)
```

Exit `0`. The worked example's appendix sits after `## Review`, so its example URLs are outside the
bare-URL scan.

**A ledger row lost its accessed date:**

```
VIOLATION LEDGER-ACCESSED-MISSING research/records/my-record.md:22 :: 29 Dec 2026
```

Fix the cell to ISO `YYYY-MM-DD` and re-run until the `RESULT:` line reads conforming.

**A claim is load-bearing but no row supports it:**

```
VIOLATION CLAIM-NO-LEDGER-ROW research/records/my-record.md:31 :: C-2
```

Add a ledger row whose `supports` cell reads `C-2`, or drop the `[load-bearing]` tag if the claim is
context only.

**A link could not be checked:**

```
GAP LINK-UNVERIFIED research/records/my-record.md:20 :: https://example.org/spec probe unavailable
RESULT: FAIL-CLOSED (1 link(s) unverified)
```

Exit `2`. An unverified link is never a pass: record the attempt as an access gap in the row, or re-run
in an environment where the probe can reach it.

## Resources

- The linter: `.opencode/scripts/check-source-trust.ps1` (read-only on the record).
- The standard it enforces: [docs/agentic-pipeline/source-trust-standard.md](../../../docs/agentic-pipeline/source-trust-standard.md).
- The conforming fixture: [docs/agentic-pipeline/source-trust-worked-example.md](../../../docs/agentic-pipeline/source-trust-worked-example.md).
- The seeded-defect fixture: `research/spikes/3469-settings-design-direction.md`.
- The harness pins: `source-trust-lint: -SelfTest passes`, `source-trust-lint: the worked example is the
  conforming fixture`, `source-trust-lint: #3469 is the seeded-defect demonstration`,
  `source-trust-lint and websearch grants reach their documented holders and no others` — run
  `powershell -File .opencode/scripts/test-scripts.ps1`.
- The state machine that routes a spike record through the gates: [.opencode/skills/pipeline-state/SKILL.md](../pipeline-state/SKILL.md).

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
`-WarnOnly` reports problems but exits 0 (advisory). `-SelfTest` runs the three
built-in controls.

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
controls of this gate (the census keeps its own three). The record formats are the contract in
`docs/agentic-pipeline/playbooks/ui-ux-expert.md` ("The design record").

## Notes

- Every script here is read-only — it never writes to the repo, the event log, or GitHub.
- After editing either script, run `-SelfTest` and then the pipeline harness
  (`test-scripts.ps1`), which pins every self-test.
- The plan census is a *pre-flight*: the state machine's A3 guard independently
  refuses the same placeholders at the planning exit, so the two agree by design.

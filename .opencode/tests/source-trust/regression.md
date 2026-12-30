# source-trust — Regression

> "Must NOT change" baseline for the source-trust standard (#3540, slice A). The slice lands three
> new documents under `docs/agentic-pipeline/` and edits four documents. It must touch no product
> code, no human-owned file (`AGENTS.md`, `opencode.json`), no governed playbook, no script, no
> permission rule and no machine wiring — slices B (#3541) and C (#3542) own those.
>
> **Read-base for every literal: the tested tip** (`spec/3540` head). Run this file alongside
> `.opencode/tests/planning-census/` (the planning-exit census), `.opencode/tests/pipeline-hygiene/`
> (the gates and the harness) and `.opencode/tests/references-query/` (the query route).

## Invariants (must NOT change)

- [x] **R-1 (the docs prose absence guard stays green).** Run
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-navigation-prose-retired.ps1"`
      from the repo root and quote `Scanned files:`, `HITS:` and `RESULT:`. **Expected:**
      `EXITCODE=0`; `Scanned files:` above 0 (quote the count); `HITS: 0 (0 not covered by the
      evidence allowlist)`; `RESULT: CLEAN (zero deleted-navigation references in the scanned
      prose roots)`. **FAILS IF:** exit 1 or 2, `Scanned files: 0` (a failed instrument), or any
      `RESULT: FAIL`. **Edge:** the guard scans `docs/` AND `.opencode/tests/` — the three new
      documents, the four edited documents AND this suite (`.opencode/tests/source-trust/`) are in
      its universe; an allowlisted hit elsewhere is reported without failing and does not redden
      the row. **Defect world:** a new document or a suite case carrying one of the guard's A–E
      tokens reads a hit line naming the new path.
- [x] **R-2 (the duplication pin stays `new=0`).** Run
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-duplication.ps1 -Baseline research/spikes/3406-playbook-trim/baseline.txt"`,
      then `powershell -File .opencode/scripts/test-scripts.ps1`, and quote the duplication lines.
      **Expected:** the direct run exits 0 with
      `POPULATION files=… chars=… windows=… excluded=references.md`, `hits=N new=0` and
      `RESULT: CLEAN (files=… windows=… new=0)`; the harness line
      `playbook-duplication: pristine (delta form, new=0)` reads PASS. **FAILS IF:** `new` above 0,
      a `NEWREGION` line appears, or the harness line FAILs. **Edge:** the worked example lives at
      `docs/agentic-pipeline/source-trust-worked-example.md`, outside
      `docs/agentic-pipeline/reference/`; the store is scanned as the store, excluded only from the
      governed set. **Defect world:** a references.md bullet copied from a playbook, or the worked
      example placed under `docs/agentic-pipeline/reference/`, reads `new=1`.
- [x] **R-3 (the references-query pin stays green).** Run
      `powershell -File .opencode/scripts/test-scripts.ps1` and quote the
      `references-query P13: the 13 AC2 surfaces carry the route (the pre-change form is the control)`
      line, then read `docs/agentic-pipeline/common-rules.md` and quote its
      `avoid repeating past failures` line. **Expected:** the harness line reads PASS;
      `common-rules.md` contains `references-query` and exactly ONE line matching
      `avoid repeating past failures`, and that line names `references-query`. **FAILS IF:** the pin
      FAILs or the line is absent or changed. **Edge:** the line is quoted to confirm its text; the
      pin's population is 13 surfaces; the rest of the file's `references-query` mentions are
      unconstrained. **Defect world:** the §1/§3 re-cut touching line 61 reads zero or two matching
      lines.
- [x] **R-4 (no governed playbook is edited).** Run
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/playbooks` and list the paths.
      **Expected:** the list is exactly `docs/agentic-pipeline/playbooks/references.md` (the
      excluded store); none of the 11 governed playbooks appears. The dispatcher-run census
      (`check-plan-drivability.ps1 -Issue 3540`) reports its co-change child
      `RESULT: CLEAN (capsules=4 governed-edits=0 …)`. **FAILS IF:** any governed playbook path
      appears or the co-change child prints a `PROBLEM: COCHANGE` line. **Edge:** no recording-table
      path is owed because zero governed edits exist; the 11 byte-ceiling rows at
      `check-playbook-ceilings.ps1:124-136` are untouched — a `run-exitcode.ps1` run of
      `check-playbook-ceilings.ps1` reads `RESULT: WITHIN CEILINGS`. **Defect world:** an edit to a
      governed playbook (e.g. `qa-expert.md`, `tester.md`) reads that path.
- [x] **R-5 (no product code, no human-owned file).** Run
      `git diff --name-only origin/main HEAD -- apps` and
      `git diff --name-only origin/main HEAD -- AGENTS.md opencode.json`. **Expected:** both print
      nothing (empty output, exit 0). **FAILS IF:** any path prints. **Edge:** `AGENTS.md` and
      `opencode.json` are human-owned; no new script, permission rule or machine wiring lands in
      this slice (slices B and C own those). **Defect world:** an `apps/**` path or a human-owned
      file in the diff reads that path.
- [x] **R-6 (the four non-landing section citations stay byte-identical).** Run
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/playbooks/tester.md docs/agentic-pipeline/playbooks/orchestrator.md docs/agentic-pipeline/playbooks/curator.md .opencode/skills/retro-analysis/SKILL.md`,
      then the control
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/common-rules.md`. **Expected:**
      the four files print nothing (byte-identical); the control prints
      `docs/agentic-pipeline/common-rules.md` (non-empty). **FAILS IF:** one of the four appears in
      the diff or the control reads empty (a failed instrument). **Edge:** these are the four
      non-landing `common-rules` section citations (`tester.md:88`, `orchestrator.md:163`,
      `curator.md:63`, `retro-analysis/SKILL.md:213`); `references.md` IS in the landing set and is
      not pinned byte-identical. **Defect world:** a §3 re-cut that also edits a cited playbook
      reads that path.
- [x] **R-7 (the three new documents stay within their line caps).** Read the three new documents
      and count their lines. **Expected:** `docs/agentic-pipeline/source-trust-standard.md` at most
      450 lines; `docs/agentic-pipeline/templates/research-record-template.md` at most 80 lines;
      `docs/agentic-pipeline/source-trust-worked-example.md` at most 220 lines. **FAILS IF:** any
      exceeds its cap. **Edge:** count by reading the file to its last line; the cap is the
      role-context readability budget, not a minimum. **Defect world:** an over-cap document reads
      the over-cap count.
- [x] **R-8 (every shipped-tree sentence is bound to the claim allowlist F-1..F-7).** Read each new
      document and each edited pointer; for every sentence that describes the shipped tree or
      repo, name the allowlist row F-1 to F-7 that permits it, and quote any sentence that makes a
      shipped-tree claim. **Expected:** every shipped-tree sentence maps to one of F-1 to F-7; no
      sentence states a tree fact outside the allowlist. **FAILS IF:** a sentence describes a tree
      mechanism or behaviour not bound to F-1 to F-7. **Edge:** the normative content (tier
      vocabulary, ledger field set, source preference order, process rules, shape contract) is new
      normative content, not a tree claim, and is not judged by this row. **Defect world:** a
      fabricated tree claim (a script or gate that does not exist) reads an unbound sentence.

## Overlapping suites to run alongside

- `.opencode/tests/planning-census/` — the planning-exit census and its composed child gates.
- `.opencode/tests/pipeline-hygiene/` — the gate wrappers and the harness.
- `.opencode/tests/references-query/` — the shared-store query route R-3 protects.
- `.opencode/tests/navigation-prose-retirement/` — the prose absence guard's own suite (R-1's
  instrument).

## Pre-change readings (for discrimination, not receipts)

At the planning tip `c6b896ed` the three new documents do not exist, so every `[NEW]` case in
`functional.md` is red; R-1 … R-6 and R-8 are green today and must stay green (R-7 has no subject
until the files exist). No invariant above is expected to flip — a FAIL on R-1 … R-8 is a regression,
not a criterion unproven.

---

## Round 1 evidence — tested tip `b4db8e08873684e4a17c5d79340a6ed695706bcc` (`spec/3540`)

All 8 `R-` invariants executed and PASS.

- **R-1, PASS** — `run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-navigation-prose-retired.ps1"` → `Scanned files: 691`, `HITS: 372 (0 not covered by the evidence allowlist)`, `RESULT: CLEAN (372 hit(s), all covered by the evidence allowlist)`, `EXITCODE=0` (allowlist branch; fails-if conditions all green — re-run after the suite edits: identical counts).
- **R-2, PASS** — direct duplication run: `POPULATION files=19 chars=4293072 windows=4290051 excluded=references.md`, `hits=13 new=0`, `RESULT: CLEAN (files=19 windows=4290051 new=0)`, `EXITCODE=0`; harness line `playbook-duplication: pristine (delta form, new=0) ... PASS` (harness Total 547 / Passed 546 / Failed 1 — the one Failed case is `ui-composition: -SelfTest` with `pnpm` not recognised, an environment blocker named under S-3).
- **R-3, PASS** — harness line `references-query P13: the 13 AC2 surfaces carry the route (the pre-change form is the control) ... PASS`; `common-rules.md:61` reads "Pipeline state is tracked by the state machine (`.opencode/scripts/pipeline-state.rs`); its per-issue event log lives in `.opencode/state/issues/*.jsonl`. Before starting new work, run `--action health` and query `docs/agentic-pipeline/playbooks/references.md` for the records that apply — see the `references-query` skill (never read the file whole) — to avoid repeating past failures." — contains `references-query`, exactly one `avoid repeating past failures` line, byte-unchanged (`git diff` touches only line 39).
- **R-4, PASS** — `git diff --name-only origin/main HEAD docs/agentic-pipeline/playbooks` → `docs/agentic-pipeline/playbooks/references.md` only (no governed playbook); `check-playbook-ceilings.ps1` → `RESULT: WITHIN CEILINGS (n=11)`, `EXITCODE=0`. (Dispatcher-run `check-plan-drivability.ps1` is not in the tester's grant; the plan's REG-4 records its `RESULT: CLEAN (capsules=4 governed-edits=0 universe=11)`.)
- **R-5, PASS** — `git diff --name-only origin/main HEAD apps` empty; `git diff --name-only origin/main HEAD AGENTS.md opencode.json` empty (both exit 0).
- **R-6, PASS** — four-file diff (tester.md, orchestrator.md, curator.md, retro-analysis/SKILL.md) empty; control `git diff --name-only origin/main HEAD docs/agentic-pipeline/common-rules.md` prints `docs/agentic-pipeline/common-rules.md`.
- **R-7, PASS** — `source-trust-standard.md` 219 lines (≤ 450); `research-record-template.md` 34 lines (≤ 80); `source-trust-worked-example.md` 67 lines (≤ 220).
- **R-8, PASS** — shipped-tree sentences mapped to F-1..F-7: `3469` OS3 bare URL (F-2), spike-record convention "record, not code" (F-1), `telemetry-query` skill in `## Information sources, in preference order` (F-7); everything else is new normative content (tiers, ledger, shape, process rules). No fabricated script/gate referenced.


# Concurrency-policy functional tests

Derived from the #3549 QA Plan. **Verification policy: `static`** - every acceptance
criterion in this spec is a property of the COMMITTED docs (a doc's text, a pointer, a
no-edit control, an absence sweep over committed docs) or of the committed checks; there is
no running system, no webview and no `telemetry_spans` leg.

**Read base (G-550 / G-443).** The pre-change base is `6751d2de` (`main`). Every reading
marked BASE was taken there at planning by the QA Expert; the tester re-executes every row
at the spec-branch tip and records the tip sha it read.

**Symbols (the paths the plan's capsules name; the tester confirms them against the POSTED
`## Triage Plan` comment's `**Landing set:**` row - never against scratch):**

- `HOME` = `docs/agentic-pipeline/reference/orchestrator-guidance.md` SEC 11
  (`## 11. Overlap, attention and the human's queue`, base line 659) - the ONE home of the
  concurrency operating point (ST-1; contract C1). The new paragraph is APPENDED after the
  existing 661-667 paragraph, which stays byte-identical: the diff on this file is purely
  additive (ZERO `-` lines).
- `POINTER` = `docs/agentic-pipeline/state-machine.md`, the Orchestrator row of "What Each
  Agent Reads From the State" (base line 596) - the committed entry point the Orchestrator
  receives at wake (ST-2; contract C2). ONE sentence appended inside that row's final cell,
  naming `reference/orchestrator-guidance.md` and SEC 11, restating no lane count,
  orchestrator count or rationale.
- `NO-EDIT` = `docs/agentic-pipeline/playbooks/references.md` (the store: its `### G-506`
  record and its 2026-11-26 `## Pipeline Mechanics` sequencing entry, base line 38) stays
  BYTE-IDENTICAL (contract C3 = NO edit). A control, not a deliverable.
- `DOCS` = the committed-docs sweep universe, the `-Path` list in F-8:
  `docs\*.md`, `docs\adr\*.md`, `docs\archive\*\*.md`, `docs\agentic-pipeline\*.md`,
  `docs\agentic-pipeline\playbooks\*.md`, `docs\agentic-pipeline\reference\*.md`,
  `docs\agentic-pipeline\templates\*.md`, `docs\agentic-pipeline\evaluations\*.md`,
  `.opencode\agents\*.md`, `.opencode\skills\*\*.md`, `README.md`, `CONTRIBUTING.md`,
  `AGENTS.md`. **Excluded by name (G-430):** `research/**` (spike records),
  `.opencode/tests/**` (this suite spells the swept signature patterns and would be a hit
  against itself), `.opencode/tmp/**` (untracked scratch - `.gitignore:231` at base).
- `SWEEP` = the tester's granted search form. The tester holds NO Grep/Glob tool and NO
  direct `check-playbook-duplication.ps1` grant (`opencode.json:368-494`); it holds
  `powershell -File .opencode/scripts/run-exitcode.ps1*` (`opencode.json:444`):

      powershell -File .opencode/scripts/run-exitcode.ps1 -Command "Select-String -Path <globs> -Pattern '<p1>','<p2>'"

  Comma-separated `-Pattern` values, never a `|` alternation and never a `;` - both are
  shell-denied (`opencode.json:487-493`); no `..` in the string either (`opencode.json:427`).
  A content assertion matches normalised whitespace, case-insensitively (C1/C2 wording).

**Signature patterns (word-scoped so `plane` cannot match).**

- `P-TOPO`: `'planning lane','implementation lane','concurrent orchestrator','lane topology'`
- `P-THREE`: `'three lanes','three-lane','\bLane C\b'` - the word boundary is load-bearing:
  the bare token matches inside "plane c" (BASE measured: 5 false positives across `docs\`
  and `.opencode\tests\`).

---

## AC-1 - the operating model is stated in a committed doc

- [ ] F-1 (R-1; ST-1) **structural.** The topology sentence at `HOME` SEC 11.
  Command: `read` `HOME` from the `## 11.` heading, or `SWEEP` over `HOME` with
  `-Pattern 'planning lane','implementation lane'`; quote the sentence.
  Expected: the SEC 11 statement states `one planning lane and one implementation lane`
  (case-insensitive, whitespace-normalised) as the operating point.
  **Reddens when:** the sentence is absent; either phrase returns 0 hits in `HOME`; or the
  topology exists only in `.opencode/tmp/queue-lanes.md` (untracked - `.gitignore:231`).
  Edge: a re-wrapped line is fine (normalise whitespace); both lane kinds must be named -
  one alone is a FAIL.

- [ ] F-2 (R-1; ST-1) **structural.** The retired three-lane trial.
  Command: `SWEEP` over `HOME` with `-Pattern 'three-lane','three lanes'`; quote the hit line
  and its neighbours. Expected: the statement carries `three-lane trial` with `tried and
  retired` AND the failure mode `dropped reports`. **Reddens when:** 0 hits in `HOME`; the
  trial is not recorded as tried-and-retired; or `dropped reports` is absent from the
  statement.
  Edge: BASE `three lanes` and `three-lane` return 0 hits in `DOCS` (measured at
  `6751d2de`) - the sentence is new text the slice introduces. The retirement wraps across
  lines: read the sentence, not the physical line.

- [ ] F-3 (R-1; ST-1) **structural.** The cap and the attention rationale.
  Command: `SWEEP` over `HOME` with `-Pattern 'concurrent orchestrator','attention'`.
  Expected: the statement carries `3 concurrent orchestrators` in a maximum framing
  (`at most`) AND states that the limit is `attention` rather than capacity (extra streams
  add inventory, not throughput). **Reddens when:** the cap names 2 or 4; or the rationale
  sentence is absent from the statement.
  Edge: the C1 contract deliberately does NOT use the phrase `attention budget` in the home
  (it keeps F-8's `attention budget` control at its two `curator.md` hits) - do NOT require
  that phrase here: `attention` + `not throughput` is the reading. BASE
  `docs/agentic-pipeline/playbooks/curator.md:29` and `:79` carry "attention budget" for the
  guardrail store's own budget - never evidence for this row.

## AC-2 - a reader reaches the statement from the Orchestrator's entry point, agreeing with G-506

- [ ] F-4 (R-2; ST-2) **structural.** The pointer in the state-machine doc.
  Command: `SWEEP` over `POINTER` with `-Pattern 'orchestrator-guidance.md'`; `read` the
  Orchestrator row of "What Each Agent Reads From the State" (base line 596) and quote it.
  Expected: the Orchestrator row names `reference/orchestrator-guidance.md` AND SEC 11, and
  restates NO lane count, orchestrator count or rationale. **Control:** the same pattern over
  `docs\agentic-pipeline\common-rules.md` returns 0 hits (the search is aimed).
  **Reddens when:** 0 hits; the pointer sits in another row or doc; or the row restates the
  topology.
  Edge: the pointer is appended INSIDE a markdown table row - it must carry no `|` (a pipe
  would split the row into a new column and break the table). A pointer without the SEC 11
  target does not resolve.

- [ ] F-5 (R-2; ST-1, ST-2) **structural.** Agreement with the committed root-lease rule
  (G-506), and no rewrite of it.
  Legs:
  (a) `SWEEP` over `HOME` with `-Pattern 'root lease','G-506'` -> the statement carries
  `within the root lease rule above (G-506)` and `does not alter it`;
  (b) `SWEEP` over `HOME` with `-Pattern 'parallel testing','two testing','concurrent
  testing','two root'` -> 0 hits;
  (c) `git diff --name-only 6751d2de HEAD -- docs/agentic-pipeline/playbooks/references.md`
  -> NO output line (the store is byte-identical: its `### G-506` record and its 2026-11-26
  sequencing entry are untouched);
  (d) `git diff 6751d2de HEAD -- docs/agentic-pipeline/reference/orchestrator-guidance.md`
  -> the diff is PURELY ADDITIVE, ZERO `-` lines (the `## 11.` heading at base 659 and the
  existing 661-667 paragraph are byte-identical);
  (e) `git diff 6751d2de HEAD -- docs/agentic-pipeline/state-machine.md` -> the only changed
  line is the Orchestrator row (base 596); no change to the root-lease row (base 115) or the
  health/WIP rows (base 124).
  **Reddens when:** any leg fails.
  Edge: a hit in (b) that is an explicit negation ("no parallel testing") is NOT a
  contradiction - quote it and pass leg (b). In (d) the load-bearing reading is the `-` line
  count = 0; a zero diff in (d) or (e) means ST-1/ST-2 did not land.

## AC-3 - the deferral is recorded and the operating point is not raised

- [ ] F-6 (R-3; ST-1) **structural.** The deferral, and the operating point not raised.
  Legs:
  (a) `SWEEP` over `HOME` with `-Pattern 'deferred operator decision','human gate','not
  capacity'` -> the statement carries `deferred operator decision` and `human gate, not
  capacity` and records that the document does not raise the operating point;
  (b) `SWEEP` over `DOCS` with `-Pattern 'two planning lanes','two implementation lanes','2
  planning lanes','4 concurrent orchestrators'` -> 0 hits in `DOCS`.
  **Reddens when:** the deferral clause is absent; or a committed doc states a higher
  operating point.
  Edge: quoting the sentence is the receipt - never a keyword count. A deferral that names
  no operator/human gate is a FAIL. The scope diff is F-11's leg.

## AC-4 - ONE committed home, duplication check green, no second home

- [ ] F-7 (R-4; ST-1, ST-2) **structural.** The committed duplication predicate still passes
  in DELTA mode, and its harness pins are green.
  Command (tester-granted wrapper, `opencode.json:444`):

      powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-duplication.ps1 -Baseline research/spikes/3406-playbook-trim/baseline.txt"

  Expected: `POPULATION files=<n> chars=<n> windows=<n> excluded=references.md` (quote
  `<n>`; 19 at `6751d2de` = 12 playbooks incl. `references.md` + 7 `reference/*.md`); a
  `hits=<k> new=0` line; `RESULT: CLEAN (files=<n> windows=<n> new=0)`; `EXITCODE=0`.
  **Control (same wrapper, NO `-Baseline`):** `RESULT: DUPLICATE (hits=89)` and
  `EXITCODE=1` - the committed baseline carries 89 regions at `6751d2de` (a different
  non-zero count is quoted; the gate is that `hits` is NON-ZERO); a `hits=0` reading there
  means the scan is not reading the tree.
  **Reddens when:** exit 1 with a `NEWREGION ` line (a new 160-character shared window);
  exit 2 / `RESULT: FAIL-CLOSED` (instrument error); or the control reads `hits=0`.
  Edge: the scanned universe is `docs/agentic-pipeline/playbooks/*.md` +
  `docs/agentic-pipeline/reference/**/*.md` (`check-playbook-duplication.ps1:270-322`):
  `HOME` (`reference/orchestrator-guidance.md`) is INSIDE it, the pointer doc
  (`state-machine.md`) is NOT in it, and the store is untouched. The committed baseline
  carries NO `reference/` entry (0 matches for `reference/` at `6751d2de`) - so any
  160-char normalised window the new SEC 11 paragraph shares with another universe member
  is a `NEWREGION`; the delta `new=0` reading is a REAL gate, not a technicality.
  Harness leg: `powershell -File .opencode/scripts/test-scripts.ps1` (RUN LOCK - never
  concurrent with another harness run or a build) exits 0 and PASSes `playbook-duplication:
  pristine (delta form, new=0)`, `playbook-duplication: selftest-count`,
  `playbook-duplication: planted-control (two worlds, one predicate)`, `playbook-ceilings:
  green-root`, `trim-loss: heading-and-id-census`, `trim-loss: home-subject-census`,
  `trim-loss: disposition-partition`, `split-policy pin: playbook clauses (31) present in
  the served playbooks`.

- [ ] F-8 (R-4; ST-1, ST-2) **structural.** No SECOND committed doc restates the lane topology.
  Command: `SWEEP` over `DOCS` with `-Pattern 'planning lane','implementation lane','three
  lanes','three-lane','concurrent orchestrator','lane topology','\bLane C\b'` using the
  `-Path` list in `DOCS`. Expected: every hit sits in `HOME` SEC 11 (the statement itself);
  0 hits in `POINTER`, the store and every other committed doc. **Controls (same run):**
  `HOME` returns >= 1 hit for the list (a zero outside is absence, not a broken scan), and
  `SWEEP` over `DOCS` with `-Pattern 'attention budget'` returns 2 hits -
  `docs/agentic-pipeline/playbooks/curator.md:29` and `:79` at `6751d2de`.
  **Reddens when:** a hit outside `HOME`; or `POINTER` restates a topology value, a count or
  a rationale in its own words. **Defect reading:** a hit in `state-machine.md`,
  `pipeline.md`, `pipeline-rationale.md` or a playbook other than `HOME`.
  Edge: `references.md` is in `DOCS` via `docs\agentic-pipeline\playbooks\*.md` and carries
  historical batch notes with "lane" in OTHER senses (e.g. `references.md:5093` - the #2969
  plan's sub-task lanes "Lane A"/"Lane B") - none matches the list at BASE (0 hits
  measured), which is why the sweep does NOT use bare "Lane A"/"Lane B". BASE: the list
  returns 0 hits in `DOCS`. `research/**` and `.opencode/tests/**` are excluded by name.

## AC-5 - decision provenance, and nothing describes three lanes as current

- [ ] F-9 (R-5; ST-1) **structural.** `HOME` carries its decision provenance at the
  operating point.
  Command: `SWEEP` over `HOME` with `-Pattern '2026-11-27'` and `-Pattern 'operator
  directive','re-decide'` (`-Context 2,2` if wanted). Expected: the SEC 11 statement carries
  `operator directive`, the date `2026-11-27` and `re-decide`, at the operating point (the
  same SEC 11 block as the topology). **Reddens when:** no `2026-11-27` in `HOME`; the date
  sits outside SEC 11; or the statement reads as timeless (no directive, no re-decidable
  clause).
  Edge: a non-ISO rendering of the same date is acceptable only if it is the same date and
  the directive token is present - quote it and disclose the form; the AC's own literal is
  the ISO date. The date's origin is `.opencode/tmp/queue-lanes.md:3` and `:16` (scratch -
  never cited in the committed doc).

- [ ] F-10 (R-5; ST-1, ST-2) **structural.** Nothing in the committed docs still describes
  three lanes as CURRENT.
  Command: `SWEEP` over `DOCS` with `-Pattern 'three lanes','three-lane','\bLane C\b'
  -Context 1,1`. Expected: every `three lanes`/`three-lane` hit lies in `HOME` SEC 11 and is
  the RETIREMENT record (the hit line or its context carries `tried`/`retired`/`was`/`abandoned`);
  0 hits in every other committed doc; `\bLane C\b` returns 0 hits in `DOCS`.
  **Reddens when:** a hit outside `HOME`; a hit inside `HOME` that reads three lanes as the
  current/chosen operating point; or any `Lane C` hit.
  **Defect reading:** a sentence such as "three lanes: planning, implementation, testing" in
  a committed doc.
  Edge: `HOME` legitimately contains "three lanes" in its retired-trial history - this row
  does NOT assert a bare zero: it grades the POLARITY of every hit (G-477/G-478). A naive
  `'three lanes' -> 0` expectation would FAIL the correct implementation. BASE: 0 hits for
  both patterns in `DOCS`.

- [ ] F-12 (R-4, R-5; ST-1, ST-2) **structural.** The store stays byte-identical and carries
  no second home.
  Command: `git diff 6751d2de HEAD -- docs/agentic-pipeline/playbooks/references.md` (expect
  NO output); `SWEEP` over the store with `-Pattern 'planning lane','implementation lane',
  'three lanes','three-lane','concurrent orchestrator','lane topology','two specs in
  implementation'`; `read` the `## Pipeline Mechanics` SEQUENCING POLICY bullet 3 (base line
  38). Expected: the store shows ZERO diff (contract C3 = NO edit: its `### G-506` record and
  the 2026-11-26 sequencing entry are untouched); the topology pattern list returns 0 hits in
  the store at the tip (BASE 0 at `6751d2de`); `two specs in implementation` returns 1 hit
  (base line 38) - a dated conditional trial ("Stage 2 is a TRIAL, not an adoption"), quoted
  and dispositioned, NOT a lane claim. **Reddens when:** the store shows any diff, or the
  ST-2 pointer edit spills into `references.md`.
  Edge: this row demands NO artifact - it is the no-edit control for the store (no capsule
  owns a store edit). The base `two specs in implementation` hit at `:38` is EXPECTED and
  stays: do NOT FAIL it - quote it and record the disposition.

## Scope

- [ ] F-11 (SCOPE; ST-1, ST-2) **structural.** Docs only.
  Command: `git diff --name-only 6751d2de HEAD`. Expected: the diff lists exactly the TWO
  declared paths `docs/agentic-pipeline/reference/orchestrator-guidance.md` and
  `docs/agentic-pipeline/state-machine.md` - plus `.opencode/tests/concurrency-policy/**` if
  the machine persisted this suite into the branch's history. No other path: no
  `docs/agentic-pipeline/playbooks/references.md`, no `apps/**`, no `.opencode/scripts/**`,
  no `.opencode/pipeline.json`, no `opencode.json`, no `AGENTS.md`, no
  `docs/ENGINEERING_RULES.md`, no `docs/*.md` product doc, no playbook or template.
  **Reddens when:** any other path appears - the issue body's docs-only constraint is
  absolute. **Defect reading:** `opencode.json` or an `apps/**` path in the name list.
  Edge: the `tests-commit` persistence at `planning -> implementation` can place
  `.opencode/tests/concurrency-policy/**` in the diff: that is the ONE allowed non-docs
  entry.

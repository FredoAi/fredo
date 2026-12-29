# Playbook trim functional tests

Derived from the #3415 QA Plan. **Verification policy: `static`** - every acceptance
criterion in this spec is a byte count, a ledger text, an executed scan or a committed
pin - there is no running system to observe and no `telemetry_spans` leg applies.

**Read base (G-550):** readings are taken at the tested tip of `spec/3415`. The
pre-change baseline commit is `8397371` (the planning base). Every row below names the
TREE CONDITION its receipt is taken in (G-443) - a reading taken in a worktree, a
scratch copy or a resolved commit is only valid for that tree.

**Granted entry point.** The tester holds `powershell -File .opencode/tests/*` and
`powershell -File .opencode/scripts/run-exitcode.ps1*`, but NOT
`check-playbook-ceilings.ps1` / `check-playbook-duplication.ps1` directly, and NOT the
`-NoProfile` form of the tests route. Every row therefore spells either

    powershell -File .opencode/tests/playbook-trim/verify-playbook-trim.ps1

(which drives both instruments itself and prints one `CHECK n/11 <name> PASS|FAIL` line
per reading), or the allowlisted `run-exitcode.ps1` wrapper. A row whose command is
spelled differently is a disclosed substitution, not the row as written.

**The suite runner's own contract.** `verify-playbook-trim.ps1` exits 0 with
`RESULT: CLEAN (11 checks)`, exits 1 with `RESULT: FAILED (k check(s) did not pass)`
and exits 2 with `RESULT: FAIL-CLOSED (<reason>)` when a required input is absent. It
writes nothing under `docs/`, `research/` or `.opencode/scripts/`; its only scratch is
under `$env:TEMP` and is removed in a `finally` block.

**Supersession (round 2) - PASTE-READY for the `## Tests Runs` verdict.** The posted
plan's row text for REQ-1d and REQ-2d is superseded by the re-cut durable rows below
(F-5 / F-9, re-cut in round 1 by the `## Fix Plan`):

> Rows REQ-1d and REQ-2d are executed in their **re-cut durable form** (`functional.md`
> F-5 / F-9, re-cut in round 1 by the `## Fix Plan`). The posted plan's row text is
> SUPERSEDED: REQ-1d leg (d) demanded a landing order its own authority (G-606) does not
> require and that no commit on this history satisfies; REQ-2d leg (a) named a
> cross-commit read the tester's surface cannot produce from a 136 KB blob. AC-1/R-1b and
> AC-2/R-2 are neither narrowed nor amended - the rows now assert those clauses' own
> words.

---

## AC-1 - three playbooks at or below 40,000 bytes, ceiling table re-cut

- [ ] F-1 (REQ-1a) **structural.** The three trimmed playbooks measure at or below
  40,000 bytes AND their recorded rows read the 40,000 LITERAL.
  Command: `powershell -File .opencode/tests/playbook-trim/verify-playbook-trim.ps1`
  (CHECK 1/11 and CHECK 2/11). Expected: `RESULT: WITHIN CEILINGS`, and CHECK 2's
  detail reads `orchestrator.md=<bytes>/40000 tester.md=<bytes>/40000
  qa-expert.md=<bytes>/40000` with every `<bytes> <= 40000`.
  **Reddens when:** either half is missing - a registered ceiling equal to the measured
  size reads green on a COMPLETELY UNTRIMMED tree (`MEASURED orchestrator.md
  bytes=194038 ceiling=194038 delta=0`), which is why the 40,000 literal is asserted
  separately from the `<=` reading. **Defect reading:** `orchestrator.md: recorded
  ceiling 194038, expected the 40000 literal` and/or `orchestrator.md: measured 194038
  is over 40000`.
  Edge: a file trimmed to 39,999 still passes (the bound is "at or below", not "equal");
  a file at exactly 40,000 passes.

- [ ] F-2 (REQ-1b) **structural.** The five ratchet rows record their MEASURED size
  (`delta=0`) - the no-growth half of AC-1.
  Same command (CHECK 3/11). Expected: detail `5 ratchets at delta=0` for
  `curator.md`, `machinist.md`, `product-owner.md`, `toolsmith.md`, `ui-ux-expert.md`.
  **Reddens when:** a row records a number above the measured size (headroom that lets
  the file grow unnoticed) - detail names `<name>: delta=<n>, expected 0 (no-growth
  ratchet)`. **Defect reading:** the row is a target, not a ratchet.

- [ ] F-3 (REQ-1b2) **structural.** The parent's three trim-target rows (#3406:
  `software-architect.md` 40000, `developer.md` 30000, `auditor.md` 40000) are
  UNCHANGED and still met.
  Same command (CHECK 4/11). Expected: `3 parent targets unchanged and met`.
  **Reddens when:** this slice re-cuts a neighbour's row to its measured size (undoing
  the parent's AC) or a parent file regrows past its target.
  **Defect reading:** `software-architect.md: recorded 39779, expected the #3406 target
  40000`.

- [ ] F-4 (REQ-1c) **structural.** The table is CLOSED-WORLD: every governed `*.md` on
  disk has a row, every row has a file, and `references.md` is excluded by name.
  Same command (CHECK 1/11) - expected `TABLE ... entries=11 ondisk=11 compared=11`.
  **Reddens when:** a twelfth playbook appears with no recorded ceiling (exit 2,
  `on-disk playbook has no recorded ceiling: <name>`) or a recorded row's file is
  absent (exit 2, `recorded playbook is absent from disk`). Both are FAIL-CLOSED (2),
  never a green: an instrument that cannot judge is not a finding.

- [ ] F-5 (REQ-1d, **RE-CUT by Spec #3613**) **seam.** The `$MeasuredAt` documented rule is ONE
  sentence: the stamp names the last commit whose measured files were byte-identical to the
  table that PRECEDED the landing (the carrying commit's immediate predecessor); the carrying
  commit is its successor; the empty-diff receipt holds only when the landing touches no
  measured file.
  Legs: (a) CHECK 5/11 asserts the stamp is a full 40-hex sha and is NOT the
  pre-#3415 stamp `4004fd1e2e938a39da12304bbb0457254cb5a109` - a re-cut that forgets
  to re-stamp reads exactly that value; (b) the receipt for a landing that touches NO measured
  file is the empty diff - `git diff --stat <stamp> HEAD -- docs/agentic-pipeline/playbooks`
  prints nothing; for an unsplittable same-commit co-change the receipt is the PREDECESSOR
  relation, not an empty diff (legs (d1)/(d2): the carrying commit `<C>` carries the stamp
  `<S>`, and `<S>`'s measured files are byte-identical to the table at `<C>`'s immediate
  predecessor); (c) **command control:** the same form over a
  path the re-cut DID touch - `git diff --stat <stamp> HEAD --
  .opencode/scripts/check-playbook-ceilings.ps1` - must be NON-empty, proving the
  command is aimed and can print; (d) **the carriage relation (G-606 guardrails 1-3,
  resolved by the `### G-606` record id in `references.md`, never by a line address - the store
  grows on every curation pass, so a line citation expires), which is what R-1b actually
  requires:** `S` := the `$MeasuredAt` literal read from
  `.opencode/scripts/check-playbook-ceilings.ps1` (40 hex;
  `b73eff2d0c9487a1318382c141412ae2f2072671` at this tree) - the symbol, not a line address.
  **(d1)** at the stamp, the table does not name itself: `git show
  <S>:.opencode/scripts/check-playbook-ceilings.ps1` must carry `$MeasuredAt = '<E>'`
  with `E != S` (and `E` not the pre-#3415 stamp `4004fd1e...`). Expected at this tree:
  `$MeasuredAt = 'e0e53cf...'`. **Falsifying:** `$MeasuredAt = '<S>'` at `S` - the table
  names its own commit, the impossible form G-606 forbids; or the line
  absent/unreadable.
  **(d2)** the carrier names the stamp and is not the stamp: `git log -1 --format=%h --
  .opencode/scripts/check-playbook-ceilings.ps1` -> `<C>`; `git show
  <C>:...check-playbook-ceilings.ps1` must carry `$MeasuredAt = '<S>'`. Expected at this
  tree: `C = 927bd88`, `$MeasuredAt = 'b73eff2d...'`. **Falsifying:** `C = S` (the stamp
  names the commit carrying it) or the carrier's table names anything else.
  **(d3)** no ceiling ROW moved after the stamp: `git diff <S> HEAD --
  .opencode/scripts/check-playbook-ceilings.ps1` must contain **no `Bytes =` line**.
  Expected at this tree: `1 file changed, 2 insertions(+), 2 deletions(-)` - quote the
  two changed lines in the verdict so a reader can see they are the stamp's own text.
  **Falsifying:** any `@{ Name = ...; Bytes = ... }` line in that diff - a row was re-cut
  after the stamp without a re-stamp, so the table at the stamp is not the table the
  instrument judges (G-606 guardrail 3: land the measured change, **then** re-stamp).
  **If `S` is ever moved, (d1) re-derives at the new `S`** - nothing here hardcodes a
  commit (G-516).
  The old "must NOT yet carry `Bytes = 40000`" clause is NOT kept in any form: it is a
  claim about landing order that no commit on this history can satisfy, and it is not
  R-1b's text.
  **Reddens when:** the stamp names itself or names the carrier (`C = S`); a ceiling row
  moved after the stamp (a `Bytes =` line in the (d3) diff); a stale pre-trim stamp
  (leg (a) prints `4004fd1e...`); a playbook edit after the stamp (leg (b) non-empty).
  **Defect reading:** **leg (d1)** prints `$MeasuredAt = '<S>'` at the stamp, or
  **leg (d3)** prints a `@{ Name = ...; Bytes = ... }` row.

## AC-2 - the HM-1 ledger note

- [ ] F-6 (REQ-2a) **structural.** `references.md` carries EXACTLY ONE dated note
  stating both historical store addresses and both cited playbook addresses.
  Command: `verify-playbook-trim.ps1` (CHECK 10/11). Expected: `one dated note
  paragraph at lines <s>-<e>` - one blank-line-delimited paragraph carrying all four
  of `references.md:217`, `references.md:229`, `playbooks/qa-expert.md:192`,
  `playbooks/orchestrator.md:241` and a `20YY-MM-DD` date.
  **Reddens when:** the note is absent (`note paragraphs carrying all four
  addresses=0 (expected exactly 1)`), duplicated (`=2`), undated, or split by a blank
  line into two paragraphs so no single paragraph states all four addresses.
  **Defect reading:** `note paragraphs carrying all four addresses=0 (expected exactly
  1)`. Edge: the addresses MAY wrap across lines inside the one paragraph (the
  documented blockquote shape) - the unit is the paragraph, not the physical line.

- [ ] F-7 (REQ-2b) **structural.** No surrounding record is rewritten.
  Command (tested tip; `git diff*` is on the tester's allowlist):
  `git diff --numstat 8397371 HEAD -- docs/agentic-pipeline/playbooks/references.md`
  must print exactly one line whose DELETED column is `0` (a pure addition).
  **Command control:** the same form over `docs/agentic-pipeline/playbooks/
  orchestrator.md` must print a NON-zero deleted column - otherwise the reading is
  blind. **Reddens when:** the note rewrote, reflowed or deleted a neighbouring record
  line. **Defect reading:** `<added>  <deleted>  ...references.md` with `deleted > 0`.

- [ ] F-8 (REQ-2c) **structural** (the placement trap, and the seam where this row
  meets the store's own partition instrument). The note sits AFTER the
  `## Known Failure Modes` heading and BEFORE the first `### G-` record, so no record
  body can swallow it.
  Legs: (a) CHECK 10/11 asserts the ordering and prints all three line numbers;
  (b) the committed `trim-loss: disposition-partition` pin stays green in the harness
  run (`powershell -File .opencode/scripts/test-scripts.ps1`), i.e. the store partition
  re-derivation still equals the inventory's recorded table.
  **Reddens when:** the note is appended at the END of the section - it becomes part of
  the LAST record's body, adds a C2 (line-address) hit for `qa-expert.md` and
  `orchestrator.md`, and the harness reports `partition: qa-expert.md re-derived
  total=<n> c1=<n> c2=<n> differs from the recorded <n>/<n>/<n>`. **Defect reading:**
  that exact line, i.e. a correct-looking note reddening an instrument that has nothing
  to do with it.

- [ ] F-9 (REQ-2d) **seam.** Both cited addresses are HISTORICAL, and the ground is the
  in-tree token predicate the judged tree can prove - the rule MOVED, it was not
  deleted.
  Legs: (a) **the claim, read entirely at the judged tree - the rule MOVED, it was not
  deleted.** For each pointer: (`A11Y-TARGET-SIZE` -> `references.md:217` ->
  `playbooks/qa-expert.md:192`; `--admin` -> `references.md:229` ->
  `playbooks/orchestrator.md:241`):
  **(a1)** the store line the note cites still names the rule by its token:
  `references.md:217` carries `A11Y-TARGET-SIZE`; `references.md:229` carries `--admin`.
  **Falsifying:** the token is absent from the cited store line - the note would cite a
  bare number with no rule identity.
  **(a2)** the cited ordinal in the trimmed playbook does **not** carry the token (this
  is what "historical" means): `qa-expert.md:192` is the `G-461` row (the tip file has
  238 lines, so the ordinal resolves) and carries no `A11Y-TARGET-SIZE` ->
  `carries=False`; `orchestrator.md` has 212 lines, so `:241` is past EOF and cannot
  carry `--admin` -> `carries=False`. Read it from `verify-playbook-trim.ps1` CHECK 11's
  printed `ADDRESS <file>:<line> lines=<n> carries=<bool> reading='...'` lines.
  **Falsifying:** `carries=True` at either ordinal - that address would be CURRENT, so
  the note's "historical" claim would be false for that pointer.
  **(a3)** the token is still present SOMEWHERE in the same file, i.e. the trim moved the
  rule instead of losing it: `A11Y-TARGET-SIZE` at `qa-expert.md:216` and `:223`;
  `--admin` at `orchestrator.md:102`. **Falsifying:** absent from the whole file - the
  rule was DELETED, which is a trim-loss finding and a FAIL of this row, not a note
  defect.
  (b) **C11 is the CONTROL, never the claim** - CHECK 11/11
  (`address-predicate-discriminates`) must print `predicate saw a planted token at BOTH
  addresses`; a printed `carries` reading from a blind predicate is not evidence. The
  `carries` values are now **graded** in the (a2) direction because the row's ground is
  that predicate; they are no longer "printed fact, never a pass condition".
  (c) **DISCLOSURE this row carries, and what it does NOT prove:** the row proves the
  cite is historical in the sense R-2 states (the number no longer resolves to the rule,
  and the rule is resolved by token elsewhere in the same file). It does **not** prove
  the ordinal ever resolved to the rule at base `8397371`: **the base-side line-text read
  was not made**, and it is recorded as not made - never implied. Read-surface routes
  that fail: the 136,271-byte blob `git show 8397371:<path>` exceeds the output cap and
  cannot be sliced (no pipe/`;`), `--output` is ignored for a blob show, and `git log
  -L` prints the tip line as an addition. A route that **would** produce it (`git
  worktree add <scratch> 8397371`, granted at `opencode.json:435-436`) is flagged as
  available and **not** adopted as a pass condition.
  **Edge (replaces the old "do not grade `carries`" edge):** this row is calibrated to
  the trim tree. If a later edit re-collides the token onto the ordinal, the ROW must be
  re-cut and disclosed - a red here is then a signal that the row no longer discriminates
  on that tree, not evidence the note is false.

## AC-3 - every shed rule has exactly one home, nothing dropped

- [ ] F-10 (REQ-3a) **structural.** The heading/id census covers SIX playbooks.
  Command: `powershell -File .opencode/scripts/test-scripts.ps1`, and read the
  `trim-loss: heading-and-id-census` PASS line. Expected: the pin's message begins
  `6 playbooks: every pre-trim heading and id still present` (pre-change it reads `3
  playbooks`). **Reddens when:** the census list was not extended, or any pre-trim
  heading/id of the six is gone from its shipped playbook (`<name>: heading LOST: <h>` /
  `<name>: id LOST: <G-NNN>`). **Defect reading:** the pin throws naming the lost
  heading/id; the count alone is not the reading.

- [ ] F-11 (REQ-3b) **structural.** The scope table is closed over the directory: the
  three rows flip from `ratchet (trim is #3415)` to `trimmed`, and each `trimmed` row
  carries at least one shed-rule row.
  Expected: the same harness run stays green on `trim-loss: heading-and-id-census`
  (which composes `Get-ScopeTableDefects`). **Reddens when:** a `trimmed` row has no
  `| <n> | <name>.md:<line> | ...` row (`scope table: '<name>' is trimmed but carries
  no shed-rule row`) or a governed file has no disposition at all.

- [ ] F-12 (REQ-3c) **structural.** The removed-line reconciliation: one row per
  trimmed playbook with `residual=0` and `rows + inplace == removed`, and `rows` equal
  to the map's own row count for that file.
  Expected: `trim-loss: disposition-partition` green. **Reddens when:** a shed rule is
  deleted rather than moved (`residual != 0`), a map row is missing
  (`records <n> row span(s) but the map carries <m> row(s)`), or the equation is off by
  one. **Defect reading:** `reconciliation: orchestrator.md residual=3 (must be 0)`.

- [ ] F-13 (REQ-3d) **structural** (and a seam with the inventory's KIND vocabulary).
  Every rule key resolves to exactly ONE home.
  Expected: `trim-loss: home-subject-census` green, its message reporting the
  re-executed row count. **Reddens when:** a key is listed twice with different
  destinations (`rule key '<k>' resolves to two destinations (STORE and REFERENCE)`),
  a STORE row names an id the store does not carry, a REFERENCE row's anchor carries no
  `reference/`, or a rule that stays in the playbook no longer cites its id.
  **Edge (RULED in the plan's Discussion):** the parser accepts `CORE`, `REFERENCE` and
  `STORE` only - a `LEDGER`-kind row (documented in the inventory's row schema) reddens as
  `unknown destination kind 'LEDGER'`. The HM-1 note is therefore NOT a shed-rule row (its
  proof is F-6), and the row-schema prose is corrected to the three accepted kinds; the
  tester confirms no `LEDGER` row exists anywhere in the map.

- [ ] F-14 (REQ-3e) **seam.** The planted-loss control reddens BY NAME on a file THIS
  spec trims - the both-directions half of AC-3.
  Expected: `shed-receivers: planted-loss` green, and the pin's arms plant a retired
  `##` heading and a retired `G-NNN` id in at least one of `orchestrator.md`,
  `tester.md`, `qa-expert.md`. **Reading:** quote the arm's target file from the pin's
  body (`read .opencode/scripts/test-scripts.ps1` at `shed-receivers: planted-loss`).
  **Reddens when:** the arms still plant on `auditor.md` only - a control that proves
  the census for files this spec did not touch proves nothing about this trim.
  **Defect reading:** the pin passes green on a trim that dropped an `orchestrator.md`
  heading, because no arm ever planted a loss there.
  **RULED:** the Architect's Discussion ruling directs ST-4 to add one arm on one of the
  three files (the `auditor.md` arms stay), inside the existing `Test-Script` so no new
  script joins the census and the 448 floor is unchanged. This row therefore binds that
  arm, not a method gap.

- [ ] F-15 (REQ-3f) **structural** (vacuity guard). The census baselines for the three
  new files are NON-EMPTY: each `BEGIN HEADINGS <file>` / `BEGIN IDS <file>` block in
  the inventory lists at least one heading and at least one id.
  Reading: open `research/spikes/3406-playbook-trim/inventory.md` at the three blocks
  and quote their first lines. **Reddens when:** a block is empty - an empty block makes
  `Get-TrimCensusDefects` iterate zero times and pass VACUOUSLY (the pin has no
  non-empty assertion of its own). **Defect reading:** `BEGIN HEADINGS orchestrator.md`
  immediately followed by `END HEADINGS orchestrator.md`, with the census green.
  Edge: the baselines must be the PRE-trim sets (taken before the first trim edit); a
  set generated from the post-trim file is a subset of what is present and can never
  redden - the row records the tree the block was taken in (G-443).

## AC-4 - duplication stays clean, route bullets not regressed

- [ ] F-16 (REQ-4a) **structural.** The 160-character predicate stays clean in DELTA
  mode at the tested tip.
  Command: `verify-playbook-trim.ps1` (CHECK 6/11). Expected: `exit=0 new=0=True`,
  `RESULT: CLEAN (files=<n> windows=<n> new=0)` and no `NEWREGION ` line.
  **Liveness control:** the same tree in ABSOLUTE mode reads `hits=89` (the committed
  baseline's 89 pre-existing regions) - a `hits=0` reading there means the scan is not
  reading the tree, not that the tree is clean.
  **Reddens when:** a trimmed block is moved VERBATIM into a `reference/` file whose
  peer is not one of our three - the window text then re-appears in a new pair and the
  reading is `new=1` naming `reference/<file>.md`. **Defect reading:** `RESULT:
  DUPLICATE (hits=<n> new=1)`.

- [ ] F-17 (REQ-4b) **seam.** The predicate is proven in BOTH directions from one
  script, on scratch universes under `$env:TEMP` (never in `docs/`).
  Legs: (a) CHECK 7/11 plants an aperiodic 200-character block in a playbook and a
  reference file and requires `exit=1 hits=1 new=1` plus `NEWREGION` naming BOTH paths
  (`playbooks/qa-expert.md:<off>`, `reference/qa-expert-guidance.md:<off>`);
  (b) CHECK 8/11 plants a window taken FROM the committed baseline into two files and
  requires `exit=0 hits=1 new=0` - retention is not a failure.
  **Reddens when:** the delta mode calls every hit new (leg b red), or never reports a
  new region (leg a red), or names only one endpoint.

- [ ] F-18 (REQ-4c) **structural.** The eleven `## References` route bullets still name
  the query route on their LAST line and are at most 130 characters.
  Command: `verify-playbook-trim.ps1` (CHECK 9/11). Expected: `11/11 route bullets ok`
  with each length printed, and `<name>=<len>` never above 130.
  **Control:** the retired bare bullet (`- references.md`) is fed to the SAME predicate
  in memory and must be caught.
  **Reddens when:** a trimmed file's last bullet reads `- references.md` (no
  `references-query`), the `## References` section was dropped, or a bullet grew past
  130 chars. **Defect reading:** `orchestrator.md: the LAST line names no
  references-query route ('- references.md')`.

- [ ] F-19 (REQ-4d) **structural.** The three trimmed files keep their `## References`
  SECTION (not merely a bullet somewhere in the file) - the section is the contract's
  address.
  Reading: CHECK 9/11 fails with `no ## References section` per file, and the
  per-file lengths printed for exactly 11 governed files. **Reddens when:** the trim
  folded the section into prose to save bytes. **Defect reading:**
  `qa-expert.md: no ## References section`.

---

## Non-functional rows

- [ ] F-20 **structural** (harness floor). The offline harness runs at or above its
  pre-change total with ZERO failures and no previously-passing pin deleted.
  Command: `powershell -File .opencode/scripts/test-scripts.ps1` (takes a RUN LOCK -
  never run it concurrently with another harness run or a build). Expected: the
  `=== Results ===` block reports `Total:` at or above **448**, `Passed:` equal to
  `Total:`, no `Failed:` line, and each of these pins PRESENT and PASS:
  `playbook-ceilings: lowered-targets`, `playbook-ceilings: row-removed`,
  `trim-loss: heading-and-id-census`, `trim-loss: home-subject-census`,
  `trim-loss: disposition-partition`, `shed-receivers: planted-loss`,
  `shed-receivers: planted-duplicate`, `playbook-duplication: pristine (delta form,
  new=0)`, `split-policy pin: playbook clauses (31)`, `references-query P14`.
  **Reddens when:** the total drops below 448 (a pin was deleted), any listed pin is
  absent, or a pin that passed before this change now fails. **Defect reading:** a
  `Total:` below 448 with `Passed:` equal to it - a silently deleted pin reads as green
  because nothing compares the total.

- [ ] F-21 **structural** (scope). No new script joins the `.opencode/scripts/` census,
  and the suite lives under `.opencode/tests/`.
  Reading: the harness census pin is green and this suite is the only new file set;
  `git diff --name-status 8397371 HEAD -- .opencode/scripts` shows no ADDED file (the
  two instruments are re-cut, not added). **Reddens when:** the trim shipped a third
  checker (the census `$scripts` table then misses it and the census pin reddens), or a
  test artifact was placed under `.opencode/scripts/`.

- [ ] F-22 **structural** (scope, prove-a-negative). No product code and no
  human-owned file changed.
  Reading: `git diff --name-only 8397371 HEAD` contains no `apps/**` path, no
  `AGENTS.md`, no `opencode.json`, no `docs/ENGINEERING_RULES.md`, and no
  `apps/tauri/**` path. **Reddens when:** any of those appears - the constraint is
  absolute in the issue body. **Defect reading:** `opencode.json` in the name list.

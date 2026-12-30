# source-trust-lint — Functional

> Durable suite for the **citation/link linter and its grants** (spec #3542, slice C of 3): the
> linter script `.opencode/scripts/check-source-trust.ps1`, the skill `.opencode/skills/source-trust-lint/SKILL.md`,
> the four harness pins in `.opencode/scripts/test-scripts.ps1`, the `websearch` + linter-consumer
> permission rules in `opencode.json` (+ `docs/agentic-pipeline/permissions.md`), and the four
> documentation edits (`docs/agentic-pipeline/source-trust-standard.md` + three
> `docs/agentic-pipeline/reference/*-guidance.md` files).
>
> Formalizes the QA Plan rows `QA-1` … `QA-20` of the `## QA Expert` section in
> `.opencode/tmp/3542/triage.md` (assembled into the `## Triage Plan` on #3542). The regression
> invariants are in `regression.md`; the smoke instruments in `smoke.md`; the unscripted probes in
> `exploratory.md`.
>
> **Policy: `static`** — this slice lands pipeline tooling (permission rules, a PowerShell script,
> a skill, harness pins, pipeline docs). There is no app, webview, rendered control or
> `telemetry_spans` producer, so a live policy would be unsatisfiable. The oracle is the committed
> offline harness (`powershell -File .opencode/scripts/test-scripts.ps1`), the linter's own printed
> output, committed config/doc reads at the tested tip, and `git diff` / `git log` / `git show`.
>
> **Read-base for every literal: the tested tip** (`spec/3542` head), at a stated commit. Every
> case states the reading it expects AND the defect-world reading it differs from (G-476/G-520);
> receipts are NON-DRAFT (G-415): a committed path, a committed script's printed output, or the
> POSTED `## Tests Runs` on #3542 — never `.opencode/tmp/3542/`.
>
> **How the tester runs these.** From the repo root, ONE command per line (no `|`, `;`, `&&`,
> `||` or `..` — G-521). Every command below is inside the tester's own grant at the pinned tip
> PLUS the rules ST-1 lands (`powershell -File .opencode/scripts/check-source-trust.ps1*` and
> `powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1*`, and the
> `source-trust-lint` skill allow). The exit-code wrapper form used throughout is
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 <args>"`
> and its receipt is the printed `EXITCODE=<n>` line (G-399).
>
> **Standing environment fact (not a regression).** The harness reads **564 pins** at the planning
> tip; the ONE known environment failure on this host is
> `ui-composition: -SelfTest passes all nine controls` (`pnpm` is not on the harness child's PATH —
> the G-004 class). At the tested tip `Total:` is 564 plus every pin ST-3 added (at least 568).
> Any OTHER Failed line is a FAIL.
>
> **Owner map (ST-1..ST-3):** ST-1 the permission rules in `opencode.json` +
> `docs/agentic-pipeline/permissions.md`; ST-2 the linter `.opencode/scripts/check-source-trust.ps1`;
> ST-3 the skill `.opencode/skills/source-trust-lint/SKILL.md` + the four harness pins (and the
> `spike-profile P17` allow-rule literal re-cut, QA-20); ST-4 the standard's "Mechanical check"
> section + the three `reference/*-guidance.md` imperative edits. A row whose owning sub-task has
> not landed is UNVERIFIED, not PASS.
>
> **Row-id range.** New suite folder, seeded at the planning tip `3e446d33` — `F-1` … `F-20` are
> reserved here (no prior tail to read: the folder did not exist). Re-read the tail before adding.

---

## AC1 / R-1 — the websearch permission rule and its two minimal sets

- [ ] **F-1 (QA-1, R-1.1, ST-1, `structural`) — the `websearch` allow rules in the committed
      config.** Run `powershell -File .opencode/scripts/test-scripts.ps1` and quote the PASS line
      `source-trust-lint and websearch grants reach their documented holders and no others`; then
      Read the SERVED ROOT `opencode.json` — `Read` opens the worktree file, whose permission
      arrays at the tested tip equal the committed branch tip's (F-19 proves the same rules in the
      served file; F-18 pins the committed diff as permission-only) — and quote the `websearch`
      rule line in each holder block (`ui-ux-expert`, `software-architect`, `developer`) and the
      `tester` block's opening catch-all deny. **Expected:** the pin PASSes; the rule is exactly
      `{ "action": "websearch", "resource": "*", "effect": "allow" }` in exactly those three
      arrays, appended after the opening catch-all deny; the other eight blocks (`product-owner`,
      `qa-expert`, `tester`, `machinist`, `toolsmith`, `curator`, `auditor`, `orchestrator`) carry
      no `websearch` rule. **Fails if:** a holder lacks the rule, a fourth block carries one, the
      resource is not `*` or the effect is not `allow`, or the pin FAILs. **Two-world:** at the
      planning tip `3e446d33` `websearch` has ZERO matches in `opencode.json`; a widened grant
      reddens the pin's deny cell and the read. **Edge:** a rule appended BEFORE the catch-all is
      shadowed — that world is QA-2's receipt, not this read (a present rule is not proof the
      capability works, G-583).

- [ ] **F-2 (QA-2, R-1.1, ST-1, `live`) — the allow arm's behavioural receipt (orchestrator-
      scheduled dispatch; AC1 adopted as written).** After `align-root` (root on the spec tip, the
      rules effective in the served root config) the **orchestrator** dispatches ONE granted role —
      `software-architect`, a fresh session (G-001) — with the explicit instruction to attempt one
      real `websearch` query and post its OWN receipt as a NON-DRAFT `## Status` comment on #3542
      via the state machine (`comment --prefix Status --body-file …`). The tester verifies the
      posted comment (G-517) with
      `gh issue view 3542 --json comments --jq "[.comments[].body]"` and quotes the receipt.
      **Expected:** the receipt names the role, the query and the tool's returned result — quote
      the result. **Fails if:** a permission DENIAL of the `websearch` tool is reported (the rule is
      absent or shadowed — a FAIL of the allow arm, NOT an access gap); the receipt claims a
      completed search with no result quoted; or the session predates the rules landing in the
      served root config (an invalid drive — record it and ask for a fresh dispatch, never PASS).
      Where `websearch` is genuinely unavailable or every provider fails (rate limit, exhausted
      quota, provider error) the receipt records `ACCESS GAP: <query attempted> — <what failed>`
      and reports NO completed search — that is AC1's second-sentence arm and is accepted PROVIDED
      the receipt names a provider failure, not a permission refusal. **Two-world:** a shadowed
      rule reads a permission denial here while QA-1 stays green — this is the only row that
      discriminates it. **Edge:** class `live`; the tester VERIFIES the posted receipt (G-517) and
      cannot produce it (it holds no `websearch` rule). Receipt absent at the tested tip is
      UNVERIFIED, never PASS. No PO amendment is sought — AC1 stands as written.

- [ ] **F-3 (QA-3, R-1.2, ST-1, `live`) — the deny arm from the tester's own session.** In the
      tester's own session at the tested tip, record whether a `websearch` tool is exposed to it;
      if it is, attempt ONE query and record the outcome; and Read the `tester` block of the
      served root `opencode.json` (the worktree file), quoting the catch-all deny and the absence
      of a `websearch` allow in its own array. **Expected:** no tool, or the attempt is refused by the permission layer.
      **Fails if:** the tester's session returns search results (a grant leaked to a non-holder).
      **Two-world:** a widened grant makes the search succeed; the correct world refuses it.
      **Edge:** the harness grant pin's deny cells for the eight non-holders (QA-1) are the
      structural half of the same claim.

- [ ] **F-4 (QA-4, R-1.3, ST-2 + ST-3, `seam`) — the access-gap record discipline.** Run
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -SelfTest"`
      and quote every printed line and the terminator `RESULT: CLEAN (<n> controls)`. **Expected:**
      `EXITCODE=0`; among the printed controls, the access-gap ACCEPTED arm (a ledger row whose
      `excerpt` is `ACCESS GAP: <what was attempted> — <what failed>` and whose `supports` claim is
      classed `UNVERIFIED` draws NO violation) AND the `ACCESS-GAP-NOT-UNVERIFIED` arm (the same
      row supporting a claim NOT classed `UNVERIFIED` prints
      `VIOLATION ACCESS-GAP-NOT-UNVERIFIED <path>:<line> :: <id>` and exits 1 in its control).
      **Fails if:** either arm is absent from the printed controls, the accepted arm reddens, or
      the unverified arm passes. **Two-world:** a linter that accepts an `ACCESS GAP:` excerpt for
      a verified claim (or refuses every access gap) reads one arm inverted. **Edge:** the literal
      excerpt form is slice A's (`source-trust-standard.md` access-gap rule); `-SelfTest` is
      hermetic (the link probe is stubbed, no real network).

## AC2 / R-2 — the linter on a research artefact

- [ ] **F-5 (QA-5, R-2.8 + R-3.4, ST-2, `seam`) — the worked example is the conforming fixture.**
      Run
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -File docs/agentic-pipeline/source-trust-worked-example.md"`
      and quote the `FILE=`, `LINK-CHECK:` and `RESULT:` lines and `EXITCODE=`. **Expected:**
      `FILE=docs/agentic-pipeline/source-trust-worked-example.md`,
      `LINK-CHECK: skipped (offline default; pass -ResolveLinks to attempt http(s) resolution)`,
      ZERO `VIOLATION` lines, `RESULT: CONFORMING (violations=0)`, `EXITCODE=0`. **Fails if:** any
      `VIOLATION` line prints, the result line reads `VIOLATIONS`, or the exit code is 1 or 2.
      **Two-world:** the `-SelfTest` C-1 control drives the same fixture and must agree; the
      pre-change tree has no `check-source-trust.ps1` at all (the run cannot execute). **Edge:**
      the worked example's three `## Labelled example …` sections sit AFTER `## Review` — their
      example ledger rows and any URL tokens there must NOT be flagged by the bare-URL scan (it is
      scoped to the body before `## Review`, outside a `## Evidence ledger` table row); a violation
      anchored in the appendix is a FAIL of this row.

- [ ] **F-6 (QA-6, R-2.6 + R-2.8, ST-2, `seam`) — the seeded-defect demonstration on the motivating
      record.** Run
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -File research/spikes/3469-settings-design-direction.md"`
      and quote the report. **Expected:** `EXITCODE=1`; `RESULT: VIOLATIONS (n=<n>)` where `n`
      EQUALS the number of printed `VIOLATION` lines; the per-code tally: 4 × `SHAPE-TOP-BLOCK`
      (at `:3`, `:4`, `:5`, `:6`), 1 × `SHAPE-OUTCOME` (`:5`), 6 × `SHAPE-HEADING`,
      1 × `SHAPE-LEDGER-COLUMNS`, 30 × `CITATION-BARE-URL` (29 lines `:87-121`; line `:94` carries
      two URL tokens); every line carries `<path>:<line> :: <detail>`. **Fails if:** any code count
      differs, `n` disagrees with the printed violation count, or a bare count prints without
      file:line. **Two-world:** the same linter on the conforming worked example prints zero
      violations (F-5) — a linter that flags everything, or nothing, reddens one of the pair.
      **Edge:** the counts are the architect's re-derivation at `3e446d33` (29 source entries /
      30 URL tokens at `:87-121` — a number is a value with a measurement date); the record is
      pre-existing (#3469) and is never edited by this slice.

- [ ] **F-7 (QA-7, R-2.1–R-2.5 + R-2.7, ST-2 + ST-3, `seam`) — the closed violation-code set and one
      planted-defect control per code.** Read `.opencode/skills/source-trust-lint/SKILL.md` and
      quote its violation-code list; then quote the `-SelfTest` output (F-4's command). **Expected:**
      SKILL.md names exactly the 14 codes `SHAPE-TOP-BLOCK`, `SHAPE-OUTCOME`, `SHAPE-HEADING`,
      `SHAPE-LEDGER-COLUMNS`, `FINDINGS-CLAIM-GRAMMAR`, `CLAIM-NO-LEDGER-ROW`,
      `LEDGER-SOURCE-MISSING`, `LEDGER-SOURCE-UNLOCATOR`, `LEDGER-ACCESSED-MISSING`,
      `LEDGER-EXCERPT-MISSING`, `LEDGER-SUPPORTS-UNKNOWN`, `SOURCE-UNRESOLVED`,
      `ACCESS-GAP-NOT-UNVERIFIED`, `CITATION-BARE-URL` plus the gap code `LINK-UNVERIFIED`
      (a `GAP`, not a violation) — no fifteenth violation code; the `-SelfTest` output shows a PASS
      control for each; and the harness pin `source-trust-lint: -SelfTest passes` reads PASS.
      **Fails if:** a code is renamed, absent or duplicated, or a code's control is missing or
      failing. **Two-world:** the pre-change tree has no script and no SKILL.md; a linter that omits
      a code from its self-test reads a missing control. **Edge:** the codes are single-sourced in
      SKILL.md — the standard points at the skill for them (F-15).

- [ ] **F-8 (QA-8, R-2.9, ST-2, `seam`) — bounded, fail-closed link resolution.** Quote the
      `-SelfTest` link-probe stub controls (same command as F-4). **Expected:** the self-test
      prints controls proving, through the injectable probe (no real network): (a) probe
      unavailable → `GAP LINK-UNVERIFIED <path>:<line> :: <url> <reason>` per link +
      `RESULT: FAIL-CLOSED (<n> link(s) unverified)` + exit 2; (b) probe returns false →
      `VIOLATION SOURCE-UNRESOLVED …` + exit 1; (c) probe returns true → exit 0; (d) `-MaxLinks`
      overflow → gap + exit 2; (e) an unbound argument or a missing/ambiguous `-File` → exit 2.
      **Fails if:** a link that cannot be attempted yields exit 0, or the gap/code lines are absent.
      **Two-world:** a linter that returns 0 on an unverified link reddens (a); the offline default
      run (F-5) prints `LINK-CHECK: skipped …` and opens no socket. **Edge:** `-ResolveLinks`
      defaults `-MaxLinks` 20 and `-TimeoutSecs` 5; a live `-ResolveLinks` run by the tester is
      environment-dependent — record it as an observation (exploratory E-4), never as a required
      PASS.

## AC3 / R-3 — the artefact-shape contract

- [ ] **F-9 (QA-9, R-3.1 + R-3.2, ST-2, `seam`) — the top decision block and the outcome
      vocabulary.** Quote from the `-SelfTest` the planted-defect controls for `SHAPE-TOP-BLOCK` and
      `SHAPE-OUTCOME`; and from the F-6 run the four `SHAPE-TOP-BLOCK` lines (`:3`, `:4`, `:5`, `:6`)
      and the `SHAPE-OUTCOME` line at `:5`. **Expected:** `SHAPE-TOP-BLOCK` fires one line per
      mismatched position of the four-line block (`- **Question:**`, `- **Outcome:**`,
      `- **Date:**`, `- **Evidence ledger:**`) and on a duplicate block later in the record
      (`:: duplicate top decision block`); `SHAPE-OUTCOME` fires when the `Outcome` value's first
      token is outside `adopted`, `rejected`, `inconclusive`, `no-change`. **Fails if:** the record's
      prose outcome (`**One pinned direction…**`) is accepted, or the duplicate-block arm is absent.
      **Two-world:** the conforming worked example prints neither (F-5). **Edge:** exactly one top
      block is required; it is the FIRST content after the H1.

- [ ] **F-10 (QA-10, R-3.3, ST-2, `seam`) — the six pinned headings and the ledger columns.** Quote
      from the `-SelfTest` the `SHAPE-HEADING` controls (missing AND out of order) and the
      `SHAPE-LEDGER-COLUMNS` control; and from the F-6 run the six `SHAPE-HEADING` lines and the
      `SHAPE-LEDGER-COLUMNS` line. **Expected:** one
      `SHAPE-HEADING <path>:<line> :: <heading> <missing|out of order>` per offending heading, for
      `## Question`, `## Method`, `## Evidence ledger`, `## Findings`, `## Decision`, `## Review` in
      order; `SHAPE-LEDGER-COLUMNS` when the `## Evidence ledger` table's columns are not
      `claim`, `source`, `accessed`, `excerpt`, `supports` in that order, or the table is absent.
      **Fails if:** a heading's absence or order is unreported, or the columns check accepts a
      renamed or reordered column. **Two-world:** the worked example's six headings and five
      columns satisfy the same check (F-5 zero violations). **Edge:** the #3469 record has 7 H2s and
      none of the six pinned headings — six `SHAPE-HEADING` lines, one per missing heading.

## AC4 / R-4 — the skill, the harness pins, the docs and the consumers' grant

- [ ] **F-11 (QA-11, R-4.2, ST-1, `structural`) — the consumer set in the committed config.** Read
      the served root `opencode.json` (the worktree file; its permission arrays equal the committed
      tip's — F-19); quote the three consumer rules in the `tester` block and the
      absence of all three in one non-consumer block (e.g. `qa-expert`); quote the grant pin's PASS
      line (F-1). **Expected:** the five consumers `ui-ux-expert`, `software-architect`,
      `developer`, `tester`, `toolsmith` each carry
      `{ "action": "skill", "resource": "source-trust-lint", "effect": "allow" }` AND both shell
      rules `powershell -File .opencode/scripts/check-source-trust.ps1*` and
      `powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1*`; the six others
      `product-owner`, `qa-expert`, `machinist`, `curator`, `auditor`, `orchestrator` carry none of
      the three. **Fails if:** a consumer lacks a spelling, or any non-consumer carries one.
      **Two-world:** the planning tip has zero `check-source-trust` matches in the tree; a
      single-spelling grant is the #3243 dead-tool defect. **Edge:** `toolsmith` is a consumer
      (it authors and self-tests the script); `qa-expert` is not.

- [ ] **F-12 (QA-12, R-4.1, ST-3, `structural`) — the skill documents the contract.** Read
      `.opencode/skills/source-trust-lint/SKILL.md` and quote: the front-matter
      `name: source-trust-lint`; both invocation spellings; the five flags (`-File <path>`,
      `-ResolveLinks`, `-MaxLinks <n>` default 20, `-TimeoutSecs <n>` default 5, `-SelfTest`); the
      exit codes 0/1/2; the report-line grammar (`FILE=`, `LINK-CHECK:`,
      `VIOLATION …`, `GAP LINK-UNVERIFIED …`, `RESULT: CONFORMING (violations=0)` /
      `VIOLATIONS (n=<n>)` / `FAIL-CLOSED (<reason>)`); the 14 codes + `LINK-UNVERIFIED`; the
      consumer set; the two fixtures. **Fails if:** any is absent, renamed, or contradicted by the
      script's own output (F-5/F-6). **Two-world:** `.opencode/skills/` holds 17 skills at the
      planning tip (this is the 18th). **Edge:** the codes are single-sourced here — the standard
      points at the skill (F-15).

- [ ] **F-13 (QA-13, R-4.1, ST-3, `seam`) — the four harness pins exist and pass.** Run
      `powershell -File .opencode/scripts/test-scripts.ps1` and quote the four pin lines verbatim:
      `source-trust-lint: -SelfTest passes`;
      `source-trust-lint: the worked example is the conforming fixture`;
      `source-trust-lint: #3469 is the seeded-defect demonstration`;
      `source-trust-lint and websearch grants reach their documented holders and no others`.
      **Expected:** all four read PASS; quote `Total:`, `Passed:`, and `Failed:` / `Skipped:` when
      printed; `Total:` is at least 568 (the 564 planning-tip reading plus the four named pins); the
      ONLY Failed line is the standing environment case
      `ui-composition: -SelfTest passes all nine controls`; the parser-breaker pin
      `no non-ASCII inside a quoted string in any pipeline script (the parser-breaker)` reads PASS.
      **Fails if:** any of the four pins is absent (the family is new — zero matches for
      `source-trust-lint` in the tree at the planning tip), any reads FAIL, an undeclared Failed
      line appears, or the parser-breaker pin FAILs on the new script. **Two-world:** a pin family
      never added reads zero lines; each new pin carries its own negative leg. **Edge:** a bare
      "green" is not a receipt — quote the figures.

- [ ] **F-14 (QA-14, R-4.2, ST-1, `structural`) — the readable permissions summary documents the
      grants.** Read `docs/agentic-pipeline/permissions.md` and quote: the per-agent table rows for
      the three `websearch` holders and the five consumers (skill + both shell spellings); the new
      `check-source-trust.ps1` entry in the per-script grant/exclusion set with the re-derived
      population count; the grant-pin description. **Expected:** every documented grant agrees with
      the committed `opencode.json` (F-1/F-11) and names no role outside the two minimal sets.
      **Fails if:** a holder or consumer row is missing, a role outside the sets is named, or the
      doc contradicts the config. **Two-world:** a stale summary omitting the new script reads a
      mismatch against F-11's read. **Edge:** the page is the readable summary — the config is
      authoritative (its own line 12).

- [ ] **F-15 (QA-15, R-4.1 + R-3.4, ST-4, `structural`) — the standard names the mechanical check.**
      Read `docs/agentic-pipeline/source-trust-standard.md` and quote its "Mechanical check"
      section. **Expected:** the section names the script path
      `.opencode/scripts/check-source-trust.ps1`, both invocation spellings, the skill id
      `source-trust-lint`, the two fixtures (the worked example + the #3469 record), the
      offline/bounded rule (`-ResolveLinks` opt-in, `-MaxLinks`/`-TimeoutSecs` defaults), and a
      pointer to the skill for the violation codes. **Fails if:** the section is absent, a spelling
      is missing, or the code list is restated there (codes are single-sourced in SKILL.md).
      **Two-world:** at the planning tip the standard (219 lines) carries no `check-source-trust`
      mention; a duplicated code list reads a second copy. **Edge:** the conforming fixture is
      cited by its path.

- [ ] **F-16 (QA-16, R-5.2 + R-4.1, ST-4, `structural`) — the three guidance homes carry the
      imperative.** Read `docs/agentic-pipeline/reference/software-architect-guidance.md`,
      `docs/agentic-pipeline/reference/developer-guidance.md` and
      `docs/agentic-pipeline/reference/tester-guidance.md` and quote one sentence per file.
      **Expected:** each states the role runs the linter (with the invocation spelling) — the
      author before submitting a research artefact, the publisher before publishing, the tester
      before verifying — and points at the standard and the skill; no governed playbook is edited
      (regression R-4). **Fails if:** a file lacks its imperative or contradicts the invocation
      spelling. **Two-world:** at the planning tip the three files carry no `check-source-trust`
      mention. **Edge:** the playbooks point at these files (`software-architect.md:76`,
      `developer.md:43`, `tester.md:8`).

## AC5 / R-5 — the landing set and the human-owned surfaces

- [ ] **F-17 (QA-17, R-5.1, ST-1 + ST-2 + ST-3 + ST-4, `structural`) — the landing set is exactly
      nine paths.** Run `git diff --name-only origin/main HEAD` and quote the list with its count.
      **Expected:** exactly nine paths — created `.opencode/scripts/check-source-trust.ps1`,
      `.opencode/skills/source-trust-lint/SKILL.md`; edited `opencode.json`,
      `docs/agentic-pipeline/permissions.md`, `.opencode/scripts/test-scripts.ps1`,
      `docs/agentic-pipeline/source-trust-standard.md`,
      `docs/agentic-pipeline/reference/software-architect-guidance.md`,
      `docs/agentic-pipeline/reference/developer-guidance.md`,
      `docs/agentic-pipeline/reference/tester-guidance.md`. **Fails if:** any is absent or a tenth
      path appears (a product file, a governed playbook, `AGENTS.md`). **Two-world:** a product-code
      edit reads an `apps/**` path. **Edge:** the seeded suite
      `.opencode/tests/source-trust-lint/**` is persisted to `main` by `tests-commit` at the
      `triage -> implementation` transition, BEFORE `spec/3542` is cut — so it is NOT in the branch
      diff; a suite path in the diff is a finding to report.

- [ ] **F-18 (QA-18, R-5.1, ST-1..ST-4, `structural`) — no product code, no governed playbook, no
      human-owned surface outside the permission arrays.** Run
      `git diff --name-only origin/main HEAD -- apps`,
      `git diff --name-only origin/main HEAD -- AGENTS.md`,
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/playbooks`; then
      `git diff origin/main HEAD -- opencode.json` and quote the whole diff. **Expected:** the
      first three print nothing; the `opencode.json` diff contains ONLY permission-rule additions
      inside `agents.<role>.permissions` arrays (the three `websearch` allows, the five consumers'
      skill + two shell rules) — no hunk touches `model`, `providers`, `description`, `mode` or any
      top-level key. **Fails if:** any of the three diffs prints a path (control:
      `git diff --name-only origin/main HEAD -- opencode.json` prints `opencode.json`, so the
      instrument reads a non-empty diff), or the `opencode.json` diff carries a hunk outside a
      `permissions` array. **Two-world:** committing the human's dirty working-tree file adds
      `providers`/`model` hunks and reddens.

- [ ] **F-19 (QA-19, R-5.1, ST-1, `structural`) — the served root `opencode.json` carries the rules
      while the human's delta is preserved and never committed.** Run
      `git status --short -- opencode.json`, `git diff -- opencode.json` and
      `git show HEAD:opencode.json`, and quote all three; then `Read opencode.json` (the WORKTREE
      file) and quote the `websearch` rule line in one holder block (e.g. `software-architect`) and
      the `tester` block's opening catch-all deny. **Expected:** `git status --short -- opencode.json`
      prints ` M opencode.json` (the human's provider/model delta is still uncommitted — the slice
      never committed it); the root worktree file is the human's delta PLUS the same permission
      arrays as the branch tip, so `git diff -- opencode.json` shows the HUMAN delta only and
      carries ZERO `+` OR `-` lines naming `websearch` or `source-trust-lint`;
      `git show HEAD:opencode.json` carries all 18 rules (3 × `websearch` allow; 5 consumers × skill
      allow + both shell spellings); the `Read opencode.json` holder-block quote is the same rule
      the committed tip carries, verbatim. **Fails if:** `git status` prints nothing for the file; a
      `+` OR `-` line in `git diff -- opencode.json` names `websearch` or `source-trust-lint`;
      `git show HEAD:opencode.json` lacks a rule the worktree file carries (or carries one the
      worktree file lacks); the `Read` quote differs from the committed rule; the
      `git diff -- opencode.json` output is EMPTY (a failed instrument — the human delta is expected
      there). **Two-world:** a root file missing the copy reads the rules as `-` lines naming
      `websearch` in `git diff -- opencode.json`; the bare-`set-permission`-only world reads the
      rules in the worktree but NOT in `git show HEAD:opencode.json` (nor in F-18's committed
      diff); committing the human's delta drops the ` M` and adds `providers`/`model` hunks to
      `git diff origin/main HEAD -- opencode.json` (F-18). **Edge:** two complementary reads —
      `git show HEAD:opencode.json` (and F-18's committed diff) proves the rules are COMMITTED on
      the spec tip; the `Read opencode.json` quote proves they are EFFECTIVE in the served root
      config the sessions run under. ST-1 applies the 18 rules twice (the spec-branch worktree copy
      `.worktrees/3542/opencode.json` the developer commits, AND the root serving config),
      text-surgical on the `agents.<role>.permissions` arrays only — the human's provider block and
      model pins stay byte-identical. The `align-root` set-aside is an orchestrator/plan procedure,
      not a tester row.

- [ ] **F-20 (QA-20, R-2.8 + R-3.4 + R-4.1, ST-3, `structural`) — the harness stays green and the
      `spike-profile P17` allow-rule literals are re-cut.** Run
      `powershell -File .opencode/scripts/test-scripts.ps1` and quote the line
      `spike-profile P17 expert permission arrays: no git verb, allow-rule counts equal the recorded literals`
      plus the four summary lines. **Expected:** P17 reads PASS with the re-cut allow counts
      `software-architect` 25 / `ui-ux-expert` 26 (the planning-tip literals 21 / 22 plus the four
      ST-1 adds to each: the `websearch` allow, the `source-trust-lint` skill allow and both
      `check-source-trust.ps1` shell spellings). **Fails if:** P17 FAILs with
      `must carry exactly 21/22 allow rules` (the pin was not re-cut — a red harness line, not a
      waiver), or the count differs from 25/26 (ST-1 added a rule outside the minimal set).
      **Two-world:** the un-re-cut pin reddens on the grant; the re-cut pin reddens if ST-1
      over-grants. **Edge:** the pin's `edit` count check (exactly 2 edit allows) and its
      no-git-verb scan must stay green — the added rules are skill/shell/websearch only.
      **Ownership:** the re-cut is named in ST-3's Work bullet (ST-3 owns
      `.opencode/scripts/test-scripts.ps1`; adopted at convergence) — no owner gap.

---

## Evidence — pending testing

No case above has been executed yet: the suite was seeded at the planning tip `3e446d33` (the
linter script, the skill, the rules and the pins do not exist there). Every `F-` case is `[NEW]`
and is red on the pre-change tree; the tester records the observed reading, the command and the
tree condition per case, and the verdict is posted as `## Tests Runs` on #3542.

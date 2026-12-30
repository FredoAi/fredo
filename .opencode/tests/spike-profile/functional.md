# spike-profile — Functional

> Durable suite for the **spike run profile** (spec #3541, slice B of 3): the `spike` profile on the
> existing pipeline state machine — profile resolution and context block, staffing by investigation
> type with the verbatim publisher, the closed outcome vocabulary and the no-human-gate decision
> action (`spike-decide`), the spike gate (independent content review + artefact shape), the
> follow-up contract, the docs, the playbooks and the harness pins.
>
> Formalizes the QA Plan rows `QA-1` … `QA-29` of the `## Triage Plan` on #3541. The regression
> invariants are in `regression.md`; the smoke instruments in `smoke.md`; the unscripted probes in
> `exploratory.md`.
>
> **Verification policy: `static`** — this slice lands machine config, the machine's Rust crate,
> pipeline docs, playbooks and harness pins. There is no app, webview, rendered control or
> `telemetry_spans` producer; the oracle is the committed offline harness
> (`powershell -File .opencode/scripts/test-scripts.ps1`, which sets `FREDO_MOCK_GH=1` and drives
> the real machine through its mock adapters), the machine's own read-only verbs, the committed
> checks run through `run-exitcode.ps1`, and committed-path reads at the tested tip.
>
> **Read-base for every literal: the tested tip** (`spec/3541` head). Every row states the reading it
> expects AND the defect-world reading it differs from (G-476/G-520). Receipts are NON-DRAFT
> (G-415): a committed path, a script's printed output, or the POSTED `## Tests Runs`. Never
> `.opencode/tmp/<issue>/`.
>
> **How the tester runs these.** From the repo root, ONE command per line, spelled inside the
> tester's grant (no `|`, `;`, `&&`, `||` or `..` chain — G-521). The committed script run:
> `powershell -File .opencode/scripts/test-scripts.ps1`. The wrapper form:
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/<check>.ps1"`.
> A bare "green" is not a receipt — quote the named line plus the four summary lines.
>
> **Standing environment fact (not a regression).** On this host the harness reads `Total: 547`,
> `Passed: 546`, `Failed: 1`; the single Failed case is
> `ui-composition: -SelfTest passes all nine controls` (`pnpm` is not on the harness child's PATH).
> That ONE line is the known environment gap; any OTHER Failed line is a FAIL.
>
> **Ownership.** The machine profile core + `spike-decide` is **ST-1**; the gate + its wiring is
> **ST-2**; the docs are **ST-3**; the playbooks are **ST-4**; the harness pins and suite alignment
> are **ST-5**. A row whose owning sub-task has not landed is UNVERIFIED, not PASS.

---

## AC1 / R-1 — profile resolution and context

- [ ] **F-1 (QA-1, AC1 / R-1 / ST-1, `seam`):** run `powershell -File .opencode/scripts/test-scripts.ps1`
      and quote the PASS line of the ST-5 spike-context pin (its fixture is created through the
      machine's own `create-issue --profile spike --spike-type ux`). **Expected:** the fixture's
      context block prints, immediately after `Phase owner:` and in this order: `Profile: spike`,
      `Profile author: ui-ux-expert`, `Profile reviewer: software-architect`, `Profile publisher:
      developer`, `Profile gates: pre-registration, artefact-shape, independent-content-review,
      decision-record`, `Profile outcomes: adopt, reject, inconclusive`. Quote the pin line plus the
      four summary lines. **Fails if:** the pin line is absent or FAILs, a `Profile` line is missing
      or out of order, or the gates/outcomes sets differ in member or order. **Two-world:** the
      spike fixture prints the six lines; the real standard-profile issue #3541 (F-3) prints none.
      **Edge:** the values come from `pipeline.json`, not hard-coded text.

- [ ] **F-2 (QA-2, AC1 / R-1 / ST-1, `seam`):** quote the PASS line of the ST-5 pin that asserts the
      `--raw` JSON context. **Expected:** the JSON carries `profile: "spike"`, `profile_author`,
      `profile_reviewer`, `profile_publisher`, `profile_gates` (array of the four gate names) and
      `profile_outcomes` (array of the three outcomes); the standard-profile JSON carries none of
      them (absence, not empty). **Fails if:** a key is missing, renamed or the wrong type, or the
      standard profile emits an empty array/string. **Edge:** `profile_gates` and `profile_outcomes`
      are arrays, in the `pipeline.json` order.

- [ ] **F-3 (QA-3, AC1 / R-1 / ST-1, `live`):** run, at the tested tip,
      `rust-script .opencode/scripts/pipeline-state.rs --issue 3541 --agent tester` and the same
      command with `--raw` appended. **Expected:** issue #3541 (a standard-profile issue) prints NO
      `Profile` -prefixed line in the human block and NO `profile` / `profile_*` key in the JSON;
      quote the block's first lines and the JSON's key list. **Fails if:** any `Profile` line or
      `profile` key appears. **Two-world:** the spike fixture (F-1/F-2) carries them — a defect
      emitting the lines unconditionally reddens THIS row while F-1 stays green; the pre-change tree
      prints none (the block shape is the fork tip's). **Edge:** `profile=standard` recorded
      explicitly reads standard too.

- [ ] **F-4 (QA-4, AC1 / R-1 / ST-1, `seam`):** quote the ST-5 pin legs for the `create-issue`
      refusal ladder. **Expected:** (a) `--profile` outside {`standard`, `spike`} refused naming the
      allowed set; (b) `--profile spike` without `--spike-type` refused naming {`ux`, `technical`,
      `code`}; (c) `--spike-type` without `--profile spike` refused; (d) `--spike-type` outside the
      allowed set refused; EVERY refusal mints nothing (no issue, no `create-issue` event appended);
      positive leg: `--profile spike --spike-type ux` mints and records the `create-issue` event
      attributes `profile=spike` and `spikeType=ux`, and a standard create records neither
      attribute. **Fails if:** a refusal leg prints no refusal or mints, or the positive leg records
      no attribute. **Edge:** the validation runs BEFORE any tracker write.

- [ ] **F-5 (QA-5, AC1 / R-1 / ST-1, `structural`):** read `.opencode/pipeline.json` and quote the
      `profiles.spike` object. **Expected:** exactly `author_by_type` {`ux`: `ui-ux-expert`,
      `technical`: `software-architect`, `code`: `developer`}, `reviewer_by_author` {
      `ui-ux-expert`: `software-architect`, `software-architect`: `ui-ux-expert`, `developer`:
      `software-architect`}, `publisher`: `developer`, `gates`: [pre-registration, artefact-shape,
      independent-content-review, decision-record], `outcomes`: [`adopt`, `reject`, `inconclusive`].
      **Fails if:** `profiles` is absent, a key/value/order differs, or the maps are restated as
      literals in the machine crate's source (read the crate for the role literals — the maps are
      read through `load_config`). **Two-world:** the fork tip has no `profiles` key. **Edge:**
      deleting `profiles` must fail loudly at config load naming the field (a required object, like
      `labels`), never silently resolve standard.

- [ ] **F-6 (QA-6, AC1 / R-1 / ST-1, `live`):** run
      `rust-script .opencode/scripts/pipeline-state.rs --action help` and quote the `spike-decide`
      row. **Expected:** exactly one `spike-decide` row and its gate text reads `orchestrator`.
      **Fails if:** the row is absent, duplicated, or its gate reads `any` or another role.
      **Two-world:** the fork-tip help output carries no `spike-decide` row; a defect registering
      the action with an open gate reads `any` here. **Edge:** the gate table is the same
      `ACTION_SPECS` table `--action help` prints; `cargo test --manifest-path
      .opencode/scripts/pipeline/Cargo.toml` covers the `OUTCOME_EVENT_MAP` pairing.

## AC2 / R-2 — staffing by investigation type and the verbatim publisher

- [ ] **F-7 (QA-7, AC2 / R-2 / ST-1, `seam`):** quote the ST-5 pin legs for the author mapping, one
      fixture per `--spike-type`. **Expected:** `ux` → `Profile author: ui-ux-expert`; `technical`
      → `software-architect`; `code` → `developer`; every spike fixture → `Profile publisher:
      developer`; and the reviewer line follows the author map (`ui-ux-expert` → `software-architect`,
      `software-architect` → `ui-ux-expert`, `developer` → `software-architect`). **Fails if:** a
      fixture prints the wrong author or reviewer, or a publisher other than `developer`. **Two-world:**
      a hard-coded author (always `ui-ux-expert`) passes the ux fixture and reddens the other two;
      the standard fixture prints no author line. **Edge:** the author role is the profile's staffing,
      not the acting `--agent`.

- [ ] **F-8 (QA-8, AC2 / R-2 / ST-1, `structural`):** run
      `git diff --name-only origin/main HEAD -- opencode.json` (expected: empty output, exit 0) and
      the control `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/playbooks/qa-expert.md`
      (expected: prints that path — the instrument reads the diff); then quote the ST-5
      expert-permission pin's PASS line. **Expected:** `opencode.json` is not edited; the two expert
      roles keep `edit: .opencode/tmp/**` + `references.md` and no shell `git` rule; their allow-rule
      counts equal the recorded literals (no new grant). **Fails if:** `opencode.json` appears in the
      diff, the control reads empty, or the expert pin FAILs. **Two-world:** the control path is
      non-empty; the pin FAILs if a git verb or a new allow is added. **Edge:** the `developer` role
      keeps `edit: *` + `git push origin HEAD:spec/*` — the publishing route is precedented, not new.

## AC3 / R-3 — the outcome vocabulary, the decision, and no human gate

- [ ] **F-9 (QA-9, AC3 / R-3 / ST-1, `seam`):** quote the ST-5 pin legs for the `spike-decide` happy
      path. **Expected:** on a spike-profile fixture, `spike-decide --outcome adopt --rationale
      <text> --revisit-trigger <text> --time-box-reading <text> --follow-up none` posts the
      `## Spike Decision` comment carrying `- **Outcome:**`, `- **Rationale:**`, `- **Revisit
      trigger:**`, `- **Time-box reading:**`, `- **Follow-up:**` (and the author footer) and appends
      ONE `spike.decided` event with attributes `outcome`, `revisitTrigger`, `followUp`,
      `timeBoxReading` and outcome token `success`; the path contains NO human acknowledgment step.
      **Fails if:** the comment or the event is missing, an attribute is absent, or a blocking step
      is required. **Two-world:** the fork tip has no such action (F-6); the same verb with a blank
      rationale writes nothing (F-10). **Edge:** a second decision on the same issue is refused (F-10).

- [ ] **F-10 (QA-10, AC3 / R-3 / ST-1, `seam`):** quote the ST-5 refusal-ladder pin legs.
      **Expected:** each refuses naming the violation and writes nothing (no comment, no event):
      (a) an issue whose recorded profile is not `spike`; (b) `--outcome` absent or outside {`adopt`,
      `reject`, `inconclusive`} (e.g. `no-change`); (c) a blank (or whitespace-only) `--rationale`,
      `--revisit-trigger` or `--time-box-reading`; (d) a second `spike-decide` on an issue that
      already carries a `spike.decided` event. **Fails if:** any leg succeeds, writes a record, or
      prints a refusal that names no violation. **Edge:** the ladder order is profile → outcome →
      blanks → duplicate → follow-up → gate, so an earlier predicate never shadows a specific code
      (G-626).

- [ ] **F-11 (QA-11, AC3 / R-3 / ST-1, `seam`):** quote the ST-5 pin legs for the non-adopt block.
      **Expected:** after a recorded `spike.decided` with outcome `reject` or `inconclusive`, every
      transition into `implementation`, `testing`, `audit` or `post-audit` is REFUSED naming the
      recorded outcome; the control leg (an `adopt` fixture, and a spike issue before any decision)
      is admitted. **Fails if:** any of the four transitions succeeds after a reject/inconclusive
      decision, or the control is refused. **Edge:** the block fires before the exit guard; a
      `reject` is success for the record and still starts no build.

- [ ] **F-12 (QA-12, AC3 / AC5 / R-5 / ST-1, `seam`):** quote the ST-5 pin legs for the done-close
      decision requirement. **Expected:** `close-issue --to-phase done` on a spike-profile issue with
      NO `spike.decided` event is refused naming the missing decision; with a recorded decision the
      done requirement is satisfied (the close reaches the cleanup gate); `close-issue --to-phase
      canceled` needs no decision (the early-stop exit). **Fails if:** a spike closes `done` with no
      recorded decision, or `canceled` is refused for want of a decision. **Edge:** a non-spike
      issue's done-close path is unchanged (the existing close pins stay green).

## AC4 / R-4 — the spike gate and the independent content review

- [ ] **F-13 (QA-13, AC4 / R-4 / ST-2, `seam`):** quote the ST-5 pin legs for the gate's POSITIVE
      leg. **Expected:** a conforming fixture artefact — exactly one at
      `research/spikes/<fixture-id>-<slug>.md` (or `<fixture-id>-<slug>/README.md`), the four-line
      top decision block after the H1 (`Question`, `Outcome`, `Date`, `Evidence ledger` in order),
      the six pinned H2 headings `## Question`, `## Method`, `## Evidence ledger`, `## Findings`,
      `## Decision`, `## Review` in that order, an `Outcome:` token mapping to the recorded run
      outcome, `## Review` naming a reviewer role that is NOT the recorded author role, every
      `[load-bearing]` claim `C-<n>` in `## Findings` present in a `supports` cell of the ledger and
      carrying a `- C-<n>: pass` row, no `- C-<n>: fail` row, non-empty `## Decision` — is ADMITTED
      at all three wired points: the testing exit, `audit-record --verdict success`, and
      `spike-decide --outcome adopt` (and `reject`). **Fails if:** a conforming artefact is refused,
      or the gate is not reached at one of the three points. **Two-world:** the single-defect
      mutations (F-14..F-17) are refused — a gate that admits everything reddens them. **Edge:** the
      standard-profile testing exit is unchanged (existing pin green).

- [ ] **F-14 (QA-14, AC4 / R-4 / ST-2, `seam`):** quote the ST-5 pin legs for the reviewer = author
      negative. **Expected:** a `## Review` naming the recorded author role (e.g. a `ux` fixture whose
      review names `ui-ux-expert`), or naming no role, is REFUSED naming the offending role; the
      positive leg (the mapped reviewer, e.g. `software-architect`) passes; the refusal fires at all
      three wired points. **Fails if:** the author-role review is admitted, or the refusal names no
      role. **Edge:** the gate checks the reviewer role is not the recorded author role, from the
      known role set.

- [ ] **F-15 (QA-15, AC4 / R-4 / ST-2, `seam`):** quote the ST-5 pin legs for the fail-row negative.
      **Expected:** a `- C-<n>: fail — <why>` row in `## Review` is REFUSED naming `C-<n>` (a fail
      row wins even beside a pass row for the same id). **Fails if:** the `fail` row is admitted.
      **Edge:** the grammar is `- C-<n>: pass` / `- C-<n>: fail — <why>` inside `## Review`.

- [ ] **F-16 (QA-16, AC4 / R-4 / ST-2, `seam`):** quote the ST-5 pin legs for the unsupported-claim
      negative. **Expected:** a `[load-bearing]` claim `C-<n>` in `## Findings` that is absent from
      every ledger `supports` cell, or lacks a `- C-<n>: pass` row, is REFUSED naming the claim id;
      a ledger row whose `supports` names a claim not tagged `[load-bearing]` (or a missing claim id)
      is refused / reported as the pin asserts. **Fails if:** the unsupported claim passes.
      **Edge:** a context-only claim (no `[load-bearing]` tag, slice A's `C-4` shape) needs NO ledger
      row — the gate must not demand one.

- [ ] **F-17 (QA-17, AC4 / R-4 / ST-2, `seam`):** quote the ST-5 pin legs for the artefact-shape
      negatives. **Expected:** zero candidate artefacts refused naming the pattern; TWO candidates
      refused naming the candidates; a missing or reordered pinned H2 heading refused naming it; a
      missing top-decision-block line refused naming it; an empty `## Decision` refused. **Fails if:**
      any is admitted. **Edge:** both accepted forms are candidates (`<N>-<slug>.md` and
      `<N>-<slug>/README.md`); an artefact for a different issue number is not a candidate;
      `research/spikes/README.md` is never a candidate.

- [ ] **F-18 (QA-18, AC4 / AC3 / R-4 / ST-2, `seam`):** quote the ST-5 pin legs for the PO mapping and
      the `no-change` refusal. **Expected:** `Outcome: adopted` admitted only with the recorded run
      outcome `adopt`; `rejected` only with `reject`; `inconclusive` only with `inconclusive`; an
      artefact carrying `Outcome: no-change` is REFUSED naming the PO route (the Product Owner is the
      only route to a fourth run outcome; the refusal offers the re-record as `rejected`) and is
      NEVER silently translated — nothing is written; an artefact outcome disagreeing with the
      recorded run outcome is refused naming both tokens. **Fails if:** `no-change` is admitted or
      coerced, or a mismatch is coerced. **Edge:** the refusal must name the route — a bare
      token-validation error without the route FAILS.

- [ ] **F-19 (QA-19, AC4 / AC5 / R-4 / R-5 / ST-2, `seam`):** quote the ST-5 pin legs for the
      `inconclusive` gate. **Expected:** `--outcome inconclusive` with a non-empty `--time-box-reading`
      is admitted even when the artefact is absent or non-conforming (a time-box-stopped run ends
      without passing the artefact gate); the same call with a blank time-box reading is refused;
      the reading is recorded on the comment and the event. **Fails if:** `inconclusive` demands the
      artefact gate, or a blank reading is admitted. **Edge:** `inconclusive` still blocks forward
      transitions (F-11); `adopt`/`reject` still require the gate (F-13).

- [ ] **F-20 (QA-20, AC1 / AC4 / R-1 / R-4 / ST-2, `seam`):** quote the ST-5 pin legs for the
      pre-registration planning arm. **Expected:** the planning exit on a spike-profile plan whose
      A2A file lacks `### Spike Pre-registration` (or any of `- **Question:**`, `- **Options:**`,
      `- **Falsification criteria:**`, `- **Time-box:**`) is REFUSED naming the missing block or
      label; the same plan WITH the block is admitted; a non-spike plan carrying no block is
      unchanged (control). **Fails if:** a spike plan without the block converges, or the block
      breaks a non-spike plan. **Edge:** the arm is additive beside the existing convergence checks.

## AC5 / R-5 — the follow-up contract and the time-box reading

- [ ] **F-21 (QA-21, AC5 / R-5 / ST-1, `seam`):** quote the ST-5 pin legs for the follow-up contract.
      **Expected:** `--outcome adopt --follow-up none` is admitted and the record carries the literal
      `none`; `--outcome adopt --follow-up` naming existing issue ids (comma-separated) is admitted
      when every id resolves and the record carries them; `--outcome adopt` with `--follow-up`
      absent is refused; an id that does not resolve is refused BEFORE any record is written;
      `--outcome reject` or `--outcome inconclusive` naming issue ids is refused. **Fails if:** an
      adopt without a follow-up is admitted, a dangling id is written, or a non-adopt outcome
      carries ids. **Edge:** the literal is bare `none`; ids keep their order; the id spelling the
      CLI documents (`#<id>`) is the one used.

- [ ] **F-22 (QA-22, AC5 / R-5 / ST-1, `seam`):** quote the ST-5 pin legs for the time-box reading.
      **Expected:** a blank `--time-box-reading` is refused for EVERY outcome; a non-empty reading is
      recorded on the `## Spike Decision` comment (`- **Time-box reading:**`) and on the `spike.decided`
      event (`timeBoxReading`) — a stopped-by-time-box spike records the reading, never a silent
      extension. **Fails if:** a blank reading is admitted, or the reading is missing from the
      comment or the event. **Edge:** whitespace-only counts as blank.

## ST-3 — the documented contract

- [ ] **F-23 (QA-23, ST-3 / R-1..R-5, `structural`):** read `docs/agentic-pipeline/pipeline.md` and
      quote the sentence carrying each item of its `Run profiles` section. **Expected:** the section
      states the activation key (a `create-issue` `--profile spike` plus `--spike-type`, recorded as
      attributes on the `create-issue` event), the staffing table (author by type, reviewer by
      author, publisher `developer`), the four gates, the outcome vocabulary (`adopt`, `reject`,
      `inconclusive`), the no-human-gate rule, and the mapping between the run outcome and the
      artefact `Outcome:` token including the `no-change` refusal and the PO route. **Fails if:** any
      is absent or contradicts the machine (e.g. admits a fourth outcome or a human gate). **Edge:**
      a section title spelled `Run profiles` under an existing H2 is compliant; the doc must name
      the activation key, not the prose-only "spike" Item type.

- [ ] **F-24 (QA-24, ST-3 / R-1 / R-3, `structural`):** read `docs/agentic-pipeline/state-machine.md`
      and `.opencode/skills/pipeline-state/SKILL.md` and quote the added lines. **Expected:** the
      doc carries the `create-issue` flags (`--profile`, `--spike-type`), the six context lines and
      the six raw keys, the `spike-decide` action row (actor gate `orchestrator`) with its flags
      (`--outcome`, `--rationale`, `--revisit-trigger`, `--time-box-reading`, `--follow-up`), the
      `spike.decided` event, the `## Spike Decision` comment header, the gate wiring (testing exit,
      audit success, adopt/reject decision), profile resolution from the `create-issue` event
      attribute, the pre-registration arm and the non-adopt block; the skill's action table carries
      `create-issue --profile` / `--spike-type` and `spike-decide` and the context lines. **Fails
      if:** any is absent, or a flag, event or header name differs from the plan's binding names.
      **Edge:** the machine edit and `state-machine.md` are ONE landing on the spec branch
      (documented in the same pass).

- [ ] **F-25 (QA-25, ST-3 / R-1 / R-4 / R-5, `structural`):** read `docs/agentic-pipeline/artifacts.md`,
      `docs/agentic-pipeline/staffing.md` and `docs/agentic-pipeline/templates/PO-issue-template.md`
      and quote the added lines; then run
      `git diff --name-only origin/main HEAD -- docs/agentic-pipeline/source-trust-standard.md docs/agentic-pipeline/templates/research-record-template.md research/spikes/README.md`
      (expected: empty output, exit 0). **Expected:** `artifacts.md` carries the `## Spike Decision`
      record, the research-record path (`research/spikes/<N>-<slug>.md` or `<N>-<slug>/README.md`)
      and the `### Spike Pre-registration` block; `staffing.md` carries the spike staffing by
      investigation type plus the verbatim publisher; the PO template's `## Item type` spike line
      names the activation key; slice A's standard, template and `research/spikes/README.md` are
      NOT edited. **Fails if:** any doc line is absent, or one of the three slice-A paths appears in
      the diff. **Edge:** the template edit must not disturb the eight intake sections
      (`intake_missing_sections` unchanged).

## ST-4 — the playbooks

- [ ] **F-26 (QA-26, ST-4 / R-2 / R-4, `structural`):** read the seven edited playbooks and quote one
      sentence per playbook. **Expected:** `orchestrator.md` — dispatch by profile (spike author =
      the profile author role, the publisher capsule, the reviewer dispatch, `spike-decide`, no
      human acknowledgment); `ui-ux-expert.md` — authoring a UX/design/IA/product spike record;
      `software-architect.md` — authoring technical/feasibility/architecture records and reviewing a
      non-technical-authored record; `qa-expert.md` — the independent content review row;
      `developer.md` — the verbatim publisher capsule (copy the author's draft byte-identically to
      the published path and run only the mechanical gates, adding no research judgement);
      `auditor.md` — the spike audit (the gate, the decision); `product-owner.md` — creating a spike
      with `--profile spike --spike-type` and the follow-up contract. **Fails if:** a playbook lacks
      its rule, or a rule contradicts the machine (e.g. gives an author role a git verb or a human
      gate). **Edge:** `docs/agentic-pipeline/reference/**` is out of scope; the added prose shares
      no new duplicated 160-character window (F-27).

- [ ] **F-27 (QA-27, ST-4, `structural`):** run
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-ceilings.ps1"`,
      the duplication check
      `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-duplication.ps1 -Baseline research/spikes/3406-playbook-trim/baseline.txt"`,
      and `powershell -File .opencode/scripts/test-scripts.ps1`. Quote the results. **Expected:**
      `RESULT: WITHIN CEILINGS (n=11)` and `EXITCODE=0`; `hits=N new=0` and
      `RESULT: CLEAN (... new=0)`; the harness lines `playbook-ceilings: green-root`,
      `playbook-duplication: pristine (delta form, new=0)`,
      `trim-loss: heading-and-id-census (P1+P2, closed scope table)`,
      `split-policy pin: playbook clauses (31) present in the served playbooks`,
      `references-query P14: playbook References route (last line, <=130 chars, negative control)`
      and `ceilings checker: the MeasuredAt comment states ONE predecessor rule, lacks the retired
      wording, and keeps the 11 rows + stamp` all read PASS. **Fails if:** any reads FAIL, `new` is
      above 0, or the ceilings result reads GROWN. **Edge:** the RATCHET rows (`ui-ux-expert.md`,
      `product-owner.md`) are re-cut with their `$MeasuredAt` stamp in the same landing; a TARGET row
      is trimmed within its ceiling, never raised.

## ST-5 — the harness pins and the durable suite

- [ ] **F-28 (QA-28, ST-5, `seam`):** run `powershell -File .opencode/scripts/test-scripts.ps1`.
      Quote every PASS line whose subject carries the ST-5 spike pin family (`spike-profile`) and the
      four summary lines (`Total:`, `Passed:`, `Failed:`, `Skipped:`). **Expected:** every
      `spike-profile` pin line reads PASS; `Total:` equals the fork-tip `Total:` (recorded at
      planning: 547) plus the pin count ST-5 declares; the only Failed line allowed is the standing
      `ui-composition: -SelfTest passes all nine controls` environment case; `git status --short`
      after the run shows no leftover planted `research/spikes/<fixture-id>` artefact. **Fails if:**
      a spike pin is absent, any spike pin FAILs, an undeclared Failed line appears, or a fixture
      artefact is left in `research/spikes/`. **Two-world:** the fork tip has zero `spike-profile`
      pin lines (the family is new); each pin carries its own positive and negative leg — a pin with
      no failing leg is a failed instrument (G-577). **Edge:** quote the summary figures — a bare
      "green" is not the receipt.

- [ ] **F-29 (QA-29, ST-5, `structural`):** read (exact-path reads — a glob proves nothing in a
      dot-directory, G-024) `.opencode/tests/spike-profile/functional.md`, `regression.md`, `smoke.md`
      and `exploratory.md`; then run `powershell -File .opencode/scripts/test-scripts.ps1 -DurableSuites`
      and quote the `spike-profile` suite line. **Expected:** all four files present and non-empty;
      `functional.md` carries an `F-` case per QA Plan row; the suite is listed as discovered (a
      suite with no `verify-` runner lists `UNMEASURED SUITE: spike-profile ... no runner` — the
      listing is the receipt, the unmeasured state is disclosed). **Fails if:** a file is missing or
      the suite is absent from the `-DurableSuites` listing. **Edge:** the suite is persisted to
      `main` by `tests-commit` at the `triage -> implementation` transition, so it is NOT in
      `git diff --name-only origin/main HEAD` — a suite path in the branch diff is a finding.

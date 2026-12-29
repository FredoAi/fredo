# pipeline-token-attribution — Functional

Durable suite for **per-spec / per-role / per-phase token attribution** (Spec #3361; **RE-CUT by
Spec #3613** for the `(role, stream)` dispatch record): the dispatch record carries the identifier
of the session it started (`session`, three **written** literals — plus the read-side `legacy`
projection for pre-change records) and its `stream` (`default` when absent or on a legacy
role-keyed record), the machine's read action `tokens` renders the attributed / unattributed /
pending buckets, the `unreadable` coverage line naming each record stem `<role>.<stream>` (legacy:
`<role>.default`), the `unattributable: <n> of <m> records (unattributed=<a> pending=<p>
unreadable=<u>) — role/stream: <comma list or none>` line and a paste-ready
`dispatch_join(session_id, role, phase, stream)` fragment, and Recipe 18 in
`.opencode/skills/telemetry-query/SKILL.md` sums the joined `gen_ai.usage.*` attributes grouped by
`j.role, j.phase, j.stream`.

Plan mapping: **F-1 ↔ QA-1 (R-1/AC-1)**, **F-2 ↔ QA-2 (R-1b)**, **F-3 ↔ QA-3 (R-1c)**,
**F-4 ↔ QA-4 (R-2/AC-2)**, **F-5 ↔ QA-5 (R-2b/AC-5)**, **F-6 ↔ QA-6 (R-3/AC-3)**,
**F-7 ↔ QA-7 (R-3b)**, **F-8 ↔ QA-8 (R-4/AC-4)**, **F-9 ↔ QA-9 (R-5)**, **F-10 ↔ QA-10 (seam)**,
**F-11 ↔ QA-11 (seam)**, **F-12 ↔ QA-12 (seam)**, **F-13 ↔ QA-13 (seam)**,
**F-14 ↔ QA-14 (structural)**, **F-15 ↔ QA-15 (read-only)**, **F-16 ↔ QA-16 (regression)**,
**F-17 ↔ QA-17 (legacy read)**, **F-18 ↔ QA-18 (unreadable coverage)**.

> **The record's two sides (architect R-1d / API Contracts §1) — read this before judging F-2/F-17/F-18.**
> **Write side (frozen):** every writer emits one of exactly three literals — a session id,
> `unattributed`, `pending`. **Read side (lenient by design):** an **absent** `session` key (a record
> that predates the field) is projected to the read-side literal **`legacy`** and surfaced in the
> **`unattributed`** bucket with **`reason=legacy`** — never `pending` (nothing will ever settle it),
> never `attributed`, never `""`/`null`/a guessed id. No writer can emit `legacy`. A record that does
> not parse at all is counted in the report's **`unreadable: N (roles…)`** coverage line instead of
> being dropped, and `dispatch-session` **refuses** a `legacy` record (a re-dispatch overwrites it).

> **The plan's single policy declaration lives in the `## QA Expert` section of the plan** — this
> file does not restate a class. Rows whose reading comes from the store are **gated**: they are
> executable only after a live `telemetry_spans` read succeeds, and they report one of three states
> honestly — **`unestablished`** (the query did not run), **`unreachable`** (it ran and was refused —
> quote the refusal, e.g. `PostgreSQL port unresolved (0)`), **`absent`** (it ran and returned no
> token-bearing rows). **Never `0`** for an unrun/refused/empty read, and never a fixture or an
> estimate in place of a figure.
>
> **Executor and reach.** The tester holds `rust-script .opencode/scripts/pipeline-state.rs*`,
> `powershell -File .opencode/scripts/test-scripts.ps1*`,
> `powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1*`,
> `powershell -File .opencode/scripts/dev-env.ps1*`, `git diff*`, `gh issue view*` and the
> `read`/`grep` tools (`opencode.json:374-391`). It does **not** hold a grant for the
> orchestrator-gated writes (`dispatch`, `dispatch-session`) — those rows read a record the
> **Orchestrator** wrote this round, and are **UNVERIFIED** (with the reason) when it wrote none.
> **Never simulate an unattributed or attributed settle by hand-editing a record.**
>
> **Evidence record (non-draft).** Every row's evidence is the **posted `## Tests Runs` verdict** on
> the feature issue, quoting the file content / command output / query result verbatim. The files
> under `.opencode/tmp/<issue>/` are the *authoring channel* (a re-dispatch overwrites a dispatch
> record; a transition consumes a draft), never the record.
>
> **Hidden-dir reads.** `.opencode/**` state is read by **exact path or a directory listing** — a
> glob that reports "no files found" under a hidden directory is a false negative (G-024).

---

- [ ] **F-1 (R-1 / AC-1) — a real dispatch names the session, and the spans carry that same id.**
  **Executor:** TESTER (reads the Orchestrator's write).
  **Steps:** (1) list `.opencode/tmp/<issue>/` (directory listing, not a glob) and read the record
  for the role actually settled — `dispatch-<role>.<stream>.json` written after this slice, or the
  legacy role-keyed `dispatch-<role>.json` (which projects `stream = "default"`); (2) take the store
  read for that id.
  **Expected:** the record's `session` is a non-empty, whitespace-free opencode session id (observed
  shape `ses_…`; **no hard regex** — an over-strict pattern would refuse a legitimate future id),
  equal to the id the Orchestrator settled; the store returns **≥ 1** row with
  `span_name = 'fredo.llm'` and `session_id` = that id, and `gen_ai.agent.name` on those rows is the
  role.
  **Control / world it differs from:** today's record carries six fields and **no** `session` —
  proved by the legacy role-keyed `.opencode/tmp/3361/dispatch-software-architect.json` (six keys,
  `recordedAt` last; a legacy record reads `stream = "default"`). Reverting the writer makes this
  row red.
  **Fails if:** `session` is missing / `null` / `""` / `"pending"` for a role that ran, **or** the id
  resolves to zero spans while the role's turns exist under a different id (a mis-binding is a
  *fabricated* attribution — worse than a missing one).
  **Gated:** if no dispatch was settled this round, record **UNVERIFIED** with that reason.
  **Data:** ST-1's `--session-id` / `dispatch-session --session-id`; the live store read (D-8).

- [ ] **F-2 (R-1b) — every record written by the new writer carries exactly one of three literals
  (WRITE side).**
  **Steps:** list `.opencode/tmp/<issue>/` (directory listing, not a glob) and read each
  `dispatch-<role>.<stream>.json` written **after** the change (a legacy role-keyed
  `dispatch-<role>.json` projects `stream = "default"`); read the matching `dispatch.recorded` line
  in `.opencode/state/issues/<issue>.jsonl`.
  **Expected:** the `session` key is **present** in every such record and in the event's attributes;
  its value is one of the three **written** literals (a session id, `unattributed`, `pending`) —
  never absent, never `null`, never `""`, and **never `legacy`**; the `stream` key is **present**
  in every such record and event and matches `^[a-z0-9][a-z0-9-]{0,31}$` (`default` when `--stream`
  was omitted).
  **Fails if:** a record written by the new writer lacks the `session` or `stream` key (the
  pre-change shape), or carries `null`/`""`/`legacy` for `session`.
  **Write vs read:** `legacy` is a **read-side** projection of an absent key and is unreachable from
  any writer — so a **post-change** record reading `legacy` means the writer omitted the field and
  reddens this row. A **pre-change** record legitimately reads `legacy`; that is F-17's subject.
  **Non-vacuity:** presence alone is satisfied by any value, so this row asserts **presence AND
  domain** in the same case; the domain half reddens on a blank.
  **Population:** every record for #3361 — quote the count and the roles.
  **Data:** ST-1.

- [ ] **F-3 (R-1c) — the join is exact equality, not role / phase / time-window / prefix matching.**
  **Steps:** (a) run the ST-3 recipe with the ST-2 fragment for the developer session; (b)
  independently count `fredo.llm` spans in the same window with `session_id` = the record's id;
  (c) count **all** `fredo.llm` spans in that window.
  **Expected:** the developer bucket's `spans` equals (b) **exactly**, and (b) is **strictly less
  than** (c) — the other roles' spans are in the same store and window.
  **Fails if:** `spans` equals (c) (a role/window matcher), or the bucket contains a sibling role's
  spans. If (b) == (c), the row is **not shown to discriminate** — record that, do not PASS.
  **Data:** ST-2 (fragment) + ST-3 (recipe) + the live store read (D-8).

- [ ] **F-4 (R-2 / AC-2) — an undeterminable session is a named absence, and it is surfaced.**
  **Steps:** list `.opencode/tmp/<issue>/` and read the record for the role the Orchestrator
  settled `--unattributed --reason "…"` (`dispatch-<role>.<stream>.json`, or the legacy role-keyed
  `dispatch-<role>.json` projecting `stream = "default"`); read the `dispatch.session` line for it;
  run `rust-script .opencode/scripts/pipeline-state.rs --action tokens --issue <n>`.
  **Expected:** the record's `session` == `unattributed`; the issue log carries a `dispatch.session`
  event with `session=unattributed`, the record's `stream`, **and a non-empty `reason`**; the
  report's `unattributed:` block counts that record, prints **`reason=declared`** and its
  `role/stream=<role>/<stream>` detail, and prints `spend=unmeasured`.
  **Fails if:** the record reads `pending`/`legacy`/a guessed id, the reason is empty, the report drops
  the record, prints `0`, or prints it with **`reason=legacy`** (a derived absence must never be read
  as the dispatcher's declaration).
  **Gated:** needs a **genuinely unattributable dispatch** this round (`dispatch-session
  --unattributed` is orchestrator-gated). If none was produced → **UNVERIFIED** with the reason;
  never simulate it by writing the field.
  **Data:** ST-1's `--unattributed --reason` path (D-2).

- [ ] **F-5 (R-2b / AC-5) — an all-unattributed spec reports the bucket, never `0`.**
  **Fixture:** author `.opencode/tmp/993361/dispatch-tester.default.json` and
  `…/dispatch-developer.default.json` in the record's exact shape with `"session": "unattributed"`
  and `"stream": "default"`; run `--action tokens --issue 993361`.
  **Expected:** the output prints the literal `unattributed:` bucket with `records: 2`, **each
  carrying `reason=declared` and `role/stream=<role>/<stream>`**, and `spend=unmeasured`; the
  `unattributable:` line reads `unattributable: 2 of 2 records (unattributed=2 pending=0
  unreadable=0) — role/stream: developer/default, tester/default`; **no token field anywhere reads
  `0`**; `total:` reads `absent`.
  **Control (the same command's other world):** `.opencode/tmp/993362/dispatch-developer.default.json`
  with `"session": "ses_absent_probe"` and `"stream": "default"` (an id with no spans) → the
  **`attributed`** bucket appears with `spans=0` and every token field `absent` (F-7's reading),
  and the `unattributable:` line reads `unattributable: 0 of 1 records (unattributed=0 pending=0
  unreadable=0) — role/stream: none` — so a report that lumps both fixtures into `unattributed`
  reddens.
  **Fails if:** the report prints `total: 0` (the defect world — an implementation that only sums
  what it can join), or omits the bucket (a dropped bucket reads exactly like a spec that spent
  nothing), or prints `0` in a token field, or omits the per-record `reason` (the frozen
  `unattributed` shape always carries `declared` or `legacy`).
  **Not this row:** "total == sum of buckets" — a build that mis-assigns everything satisfies that
  identity, which is why the assertion is the **bucket**, not the total.
  **Cleanup:** remove both scratch dirs after the reading and record the removal.
  **Data:** ST-2's reader (D-7). `--issue N` resolves `.opencode/tmp/<N>/` only (architect QA-4
  resolution) — no GitHub issue and no event log are needed, so a refusal here is a **contract
  defect** to record, not a fallback to improvise.

- [ ] **F-6 (R-3 / AC-3) — the per-(role, phase) token read, with the billed-output identity.**
  **Steps:** run `--action tokens --issue <n>`; paste its `dispatch_join(…) VALUES` block
  **verbatim** into Recipe 18 and run it through the granted wrapper.
  **Expected:** one row per `(role, phase, stream)` with `input` / `output` / `reasoning` /
  `output_billed` / `total` / `spans`; per row `output_billed = output + reasoning` **and**
  `total = input + output_billed`; the report prints the literal statement
  `Reasoning: billed as output (output_billed = output + reasoning)`; two back-to-back reads are
  identical (no agent turn between them).
  **Fails if:** reasoning is folded into `output` with no separate column, `total` omits reasoning
  (`total = input + output ≠ input + output_billed`), or the identity holds on only one row.
  **Gated:** store refused → `unreachable` (quote the refusal); ran and no token-bearing rows →
  `absent`. Never `0`, never a fixture.
  **Data:** ST-2 + ST-3 + the live store read (D-8).

- [ ] **F-7 (R-3b) — absent is not zero, and a count is not a token.**
  **Steps:** read the bucket for `.opencode/tmp/993362/dispatch-developer.json`
  (`session: "ses_absent_probe"`, no spans in the store).
  **Expected:** `spans=0` (a **measured** count) and `input=absent output=absent reasoning=absent
  output_billed=absent total=absent`.
  **Fails if:** any **token** field reads `0` (the fabricated reading R-3b forbids), or `spans`
  reads `absent` (a count was measured and must read `0`).
  **World it differs from:** a `COALESCE(…,0)` reader — Recipe 17's shape — prints `0` in all four
  token fields → red.
  **Data:** ST-2's reader + the F-5 fixture (D-7).

- [ ] **F-8 (R-4 / AC-4) — cost appears only when a price is configured (two legs).**
  **Live leg:** an unpriced read prints `cost: unconfigured` (or `Price: unconfigured`) and **no
  figure anywhere** in the output — including the recipe's `cost_usd` column, which is NULL when no
  joined span carries `cost_usd`.
  **Static leg:** `git diff origin/main...HEAD` over the declared landing set; account for **every**
  added numeric literal (the `86400 * 7` window, the `1000000000` ns divisor, the `::bigint` /
  `::numeric` casts) and confirm `cost_usd` is read straight from the span
  (`attributes_json::jsonb ->> 'cost_usd'`) with **no arithmetic** on it.
  **Expected:** the literal `unconfigured` present; zero price/currency literals in the added lines;
  no `$` figure in the report.
  **Fails if:** the report prints `$0.00` / `0` as a cost, or the diff carries a hardcoded
  per-1M / per-token rate (a token count multiplied by a currency constant) → the static leg reddens
  and the live leg shows a figure.
  **Population:** every added line in the spec diff over `.opencode/scripts/pipeline/src/**` and
  `.opencode/skills/telemetry-query/SKILL.md` — **not** a grep of one file.
  **Data:** ST-3 (the recipe) + ST-2 (the report) + `git diff` (tester grant).

- [ ] **F-9 (R-5 / AC-5) — unjoinable spend is surfaced, never assigned (two legs).**
  **Span leg:** run Recipe 18's `LEFT JOIN … WHERE j.session_id IS NULL` remainder over the same
  window; independently count `fredo.llm` spans whose `session_id` matches **no** `dispatch_join`
  value; also count the window's total `fredo.llm` spans.
  **Expected:** remainder == the independent count; joined `spans` + remainder == the window total;
  no span appears in two buckets. Quote all three numbers.
  **Record leg:** run `--action tokens --all` and confirm the coverage form is **not** scoped to
  #3361 — name one record from another issue's scratch dir (read it first) that appears in the
  output.
  **Fails if:** the two counts differ, the sum identity fails, or `--all` prints only #3361's
  records. A remainder of **0** is a legitimate measured reading **only** when joined == window
  total — quote all three.
  **Data:** ST-3 (remainder form) + ST-2 (`--all`) + the live store read (D-8).

- [ ] **F-10 (seam) — `dispatch-session` exists, is routed, and its settle semantics hold.**
  **Steps:** `--action help`; then `powershell -File .opencode/scripts/test-scripts.ps1`.
  **Expected:** `--action help` lists `dispatch-session` (gate `orchestrator`) **and** `tokens`
  (gate `any`); the harness prints `PASS` for
  `A2-a: run_action arms are calls, set-equal to the dispatched actions` with its count line
  `dispatcher arms=N == ACTION_SPECS-minus-context=N`; and `PASS` for the re-cut settle pins whose
  titles name `dispatch-session` (settles pending, refuses an unrecorded role, refuses a
  conflicting id, NO-OPs on an identical repeat, and refuses a legacy record that predates the
  `session` field — the re-cut pin keyed by `(role, stream)`).
  **Fails if:** the action is in help but not routed (A2-a red) or vice versa; or a settle overwrites
  an existing **different** id (a dispatch starts exactly one session); or a `legacy` record is
  settled into an id (F-17's second leg).
  **Population:** the whole action set (A2-a's set-equality assertion), not the new action alone.
  **Data:** ST-1 (action + pins, D-3).

- [ ] **F-11 (seam) — `--session-id` records verbatim, and the context block renders it.**
  **Steps:** after the Orchestrator dispatches with `--session-id ses_…`, read the record and run
  `--action context --issue 3361 --agent developer`.
  **Expected:** the record's `session` is **byte-equal** to the supplied id; that role's `Dispatch:`
  line carries the same id beside the targeted commit.
  **Fails if:** the id is truncated/shortened, or the context line omits it while the record carries
  it (the record-side half alone is AC-1's precondition, not AC-1).
  **Data:** ST-1 (`--session-id` + the renderer) (D-1).

- [ ] **F-12 (seam) — the `dispatch.session` event.**
  **Steps:** read `.opencode/state/issues/3361.jsonl` for `dispatch.session` lines; read the event
  catalogue in `docs/agentic-pipeline/state-machine.md`.
  **Expected:** ≥ 1 line with `event_name: dispatch.session` and attributes `role` + `session`; the
  unattributed settle's line carries a non-empty `reason` and `session=unattributed`; the attributed
  settle's line carries **no** `reason`; the name appears in the catalogue.
  **Fails if:** the settle moves the record but writes no event, or `reason` appears on an attributed
  settle.
  **Data:** ST-1 (event + catalogue row).

- [ ] **F-13 (seam) — the `dispatch_join` fragment runs unmodified.**
  **Steps:** paste the block `--action tokens --issue 3361` prints into Recipe 18 and run it.
  **Expected:** the block's values are exactly the records' `(session, role, phase, stream)`
  quadruples (cross-read the records; `stream` = `default` when absent); the query executes with the
  fragment pasted **unmodified** — no edit for syntax, quoting or column order.
  **Fails if:** the fragment needs editing, or a value differs from the record (a hand-written
  fragment).
  **Data:** ST-2 (producer) + ST-3 (consumer).

- [ ] **F-14 (structural, paired) — Recipe 18 has no `COALESCE(…,0)` on a token sum, and Recipe 17 is
  untouched.**
  **Steps:** read `.opencode/skills/telemetry-query/SKILL.md` Recipe 18 and Recipe 17.
  **Expected:** Recipe 18's `input` / `output` / `reasoning` sums **and** its `cost_usd` sum carry no
  `COALESCE`; `output_billed = output + reasoning` is stated in the prose; Recipe 18 selects
  `j.role, j.phase, j.stream` and groups `GROUP BY j.role, j.phase, j.stream ORDER BY 1, 2, 3`;
  Recipe 17's text is unchanged (it still COALESCEs to `0` — the **control** proving this row is
  scoped, not a global ban).
  **Fails if:** Recipe 18 coalesces a token sum (then `absent` can never print and F-7 is
  unsatisfiable), or Recipe 17 was edited (a scope violation of the neighbour spec's read).
  **Data:** ST-3.

- [ ] **F-15 (structural) — the machine's read is read-only and writes nothing.**
  **Steps:** run `--action tokens --issue 3361` twice back-to-back; run `--action verify` before and
  after; read the issue JSONL's line count before and after.
  **Expected:** the two runs are byte-identical; `INTEGRITY: OK — record is append-only and
  unmodified` after; the JSONL line count is unchanged; the output carries no write token
  (`DISPATCH RECORDED`, `NO-OP`, `COMMENTED`, `TRANSITIONED`, `CREATED`).
  **Fails if:** an event is appended or a file created by the read.
  **Edge:** take the two runs back-to-back with **no agent turn between them**, and state the order
  in the evidence — a new span legitimately changes the figures.
  **Data:** ST-2.

- [ ] **F-16 (regression) — the existing dispatch mechanism is byte-identical.**
  **Steps:** `powershell -File .opencode/scripts/test-scripts.ps1`.
  **Expected:** `Passed:` equals `Total:` with **no** `Failed:` line; `PASS` for the re-cut pins
  whose titles name `dispatch` (records the target; context reports CURRENT, then STALE on a moved
  tip) and `dispatch-superseded` (places the marker, context reports SUPERSEDED, re-dispatch clears
  it).
  **Fails if:** either pin reddens (the four verdicts, the supersession marker/clearing, or the
  `none recorded` line moved), or `Total:` shrinks (lost coverage).
  **Population:** the whole harness summary — quote `Total:`/`Passed:`, not the two named pins alone.
  **Data:** ST-1's changes; no new data.

- [ ] **F-17 (R-1d, read side) — a record written by the PRE-change writer reads `legacy`, and is
  never dropped or settled.**
  **Fixture:** copy the exact six-field shape of
  `.opencode/tmp/3361/dispatch-software-architect.json` into the legacy role-keyed
  `.opencode/tmp/993363/dispatch-developer.json` (tester-authored, in-repo, deterministic; the
  legacy name projects `stream = "default"`); control dir `.opencode/tmp/993364/` holds the
  **post-change** shape `dispatch-developer.default.json` with a session id and
  `"stream": "default"`.
  **Steps:** run `--action tokens --issue 993363` and `--action tokens --issue 993364`; then (second
  leg) attempt `dispatch-session --role developer --session-id ses_x --issue 993363`.
  **Expected:** the legacy record appears in the **`unattributed`** bucket with **`reason=legacy`**
  and `role/stream=developer/default` —
  **not** `pending` (nothing will ever settle it) and **not** `attributed` — **or** it is named in the
  `unreadable: N (roles…)` line; it **never vanishes**; the control dir lists its record under
  `attributed`. The second leg **REFUSES**, naming the record as predating the `session` field.
  **Fails if:** the legacy record is absent from a report that lists the control's record, or lands in
  **`pending`** (the pre-resolution reading: it claims a settle that can never come), or in
  **`attributed`** (a fabricated attribution), or prints without `reason=legacy`; or the settle
  succeeds (writing an id no span can carry is the fabricated attribution AC-2 forbids most strictly).
  **World it differs from:** before the change `read_dispatch_records` drops the record outright
  (`filter_map` + `.ok()?`, `app/dispatch.rs:84-101`), so the pre-change tree prints no such record
  at all → red.
  **Population:** every pre-change record in `.opencode/tmp/3361/` (the planning-round roles are not
  re-dispatched) plus the fixture.
  **Reach:** the refusal leg is `dispatch-session` (orchestrator-gated) — run it through ST-1's
  `dispatch-session: refuses a legacy record (it predates the session field)` harness pin (F-10), or
  have the Orchestrator execute it; the tester cannot. A tester who cannot run the leg records it as
  not-executed with that reason, never as PASS.
  **Data:** ST-1's read contract + the `legacy` projection + the refusal (D-6).

- [ ] **F-18 (R-1d, coverage) — a record that does not parse is COUNTED, not dropped.**
  **Fixture:** `.opencode/tmp/993365/dispatch-developer.default.json` with truncated JSON (a copy
  of the record's shape with its last 20 characters removed) beside a valid post-change record
  `.opencode/tmp/993365/dispatch-tester.default.json`.
  **Steps:** run `--action tokens --issue 993365`.
  **Expected:** the report prints the `unreadable` coverage line with the count **`1`** and the
  record stem **`developer.default`** (the re-cut stem is `<role>.<stream>`, legacy
  `<role>.default`), **and** still lists the valid record under `attributed`; the run completes and
  prints the report (an unparseable record is a reading, never fatal).
  **Fails if:** the count reads `0` while the malformed file is present, the stem is not named, the
  valid record is also lost (one bad file must not suppress its neighbours), or the action errors out
  instead of reporting.
  **World it differs from:** `read_dispatch_records` drops the bad record silently, so a pre-change
  tree prints no `unreadable` line at all — a report that omits the key is indistinguishable from a
  clean directory, which is why the key's **presence with a non-zero count** is the discriminator;
  F-5's control run supplies the `unreadable` zero case (count `0`, stems `none`).
  **Population:** every `dispatch-` record in that dir — 2 files, 1 malformed.
  **Data:** ST-2's coverage line (D-10).

# pipeline-health-measures — Functional

Durable suite for the **split between the operator's intentional gate and pipeline-active time**
in the pipeline `health` report (Spec #3452): the awaiting-operator measure (span
`backlog -> planning`, same vector as queue wait), two labelled throughputs (wall-clock
`includes awaiting-operator` and pipeline-active `excludes awaiting-operator`), a named WIP
`in_flight` set, a recomputed Little's Law over the pipeline-active rate with a verdict floor of
2 completed specs, the before/after measure table and the record-source citations.

Plan mapping: **F-1 ↔ R-1.1**, **F-2 ↔ R-1.2**, **F-3 ↔ R-1.3**, **F-4 ↔ R-1.4**, **F-5 ↔ R-2.1**,
**F-6 ↔ R-2.2**, **F-7 ↔ R-2.3**, **F-8 ↔ R-2.4**, **F-9 ↔ R-2.4**, **F-10 ↔ R-3.1**,
**F-11 ↔ R-3.2**, **F-12 ↔ R-3.3**, **F-13 ↔ R-3.4**, **F-14 ↔ R-4.1**, **F-15 ↔ R-4.2**,
**F-16 ↔ R-4.3**, **F-17 ↔ R-4.3**, **F-18 ↔ R-4.4**, **F-19 ↔ R-5.1**, **F-20 ↔ R-5.2**,
**F-21 ↔ R-5.2**, **F-22 ↔ R-5.2**, **F-23 ↔ R-5.2**, **F-24 ↔ R-5.2 (real-record receipt)**,
**F-25 ↔ R-5.3**, **F-26 ↔ R-5.4**, **F-27 ↔ R-6.1**, **F-28 ↔ R-6.2**.

> **Read this before judging any case.** The plan's single verification-policy declaration lives in
> the `## QA Expert` section of the plan; this file restates no class. The receipt is the **verb's
> own output** and the **harness pin's returned message** — quote the command and its output
> verbatim into the posted `## Tests Runs` verdict. A pin's word `PASS` alone is not a reading.

> **Row-id reservation (G-549).** This folder is new (read at tip
> `1815542801bef59673dc17a6151feeb865750a87`, provisional). Re-read the folder before promotion; a
> collision is re-cut then, never appended beside.

> **Fixtures are committed-helper built, never hand-authored.** Family fixture worlds are driven by
> the committed driver `.opencode/tests/pipeline-health-measures/fixtures/families-fixture.ps1`
> (`-Action Run|Up|Down|SelfTest`, `-World base|extended|one`), itself built on the committed
> helpers in `.opencode/scripts/test-scripts.ps1:3937-4037` (`Get-MockHealthTs` /
> `New-MockHealthEvent` / `New-MockHealthStore` / `Add-MockHealthLog` / `Invoke-MockHealthStore` /
> `ConvertFrom-MockHealthJson`) under `FREDO_MOCK_STORE`; the fixture-id namespace for the family
> fixtures is the shipped builder's `936xxx` allocation (`New-MockHealthFamilyStore`,
> `test-scripts.ps1:5806-5841`; a drift is refused by the driver `-Action SelfTest`). Health-store
> fixture issue ids sit in the harness's reserved high range where ids `0`/`633` would be excluded
> by name. Hidden-dir reads use exact paths or directory listings (G-024).

> **Evidence classes (G-583).** `seam` = harness fixture through a committed seam (production
> supplies the event record); `structural` = committed doc/census/diff read; `live` = the shipped
> CLI verb over the real record (operator -> `pipeline-state.rs --action health` ->
> `commands/health.rs`). Tree condition (G-443): seam/structural rows are taken on the `spec/3452`
> tip at the tested commit with ST-1..ST-4 landed and the crate built, in an isolated mock-store
> root; live rows at the repo root on `spec/3452` over `.opencode/state/issues/*.jsonl` as read at
> that moment.

---

- [ ] **F-1 (R-1.1 — the operator's gate is its own measure, present arm).**
  **Steps:** on the ST-3 awaiting-present fixture (a spec with `phase.started backlog` then a
  strictly later `phase.started planning`), run `--action health` and `--action health --json`;
  read the Awaiting operator line and `awaiting_operator`.
  **Expected:** one human line
  `Awaiting operator: {hrs:.1}h avg (backlog -> planning, {measured_specs} measured specs) — the operator's intentional dwell between backlog and planning while a planned item waits for the operator to start implementation; not a defect, not pipeline-active time; included in wall-clock throughput; excluded from pipeline-active throughput, cycle time and Little's Law [record: .opencode/state/issues/*.jsonl]`;
  unit hours, population = the fixture's anchor-bearing count, span `backlog -> planning`;
  JSON `awaiting_operator.span = "backlog -> planning"`, `.unit = "hours"`, `.meaning` = the same
  literal, `.measured_specs` = that count, `.hrs` = the hand-derived mean.
  **Fails if:** unit, population, span or meaning is absent; another span/unit prints;
  `measured_specs` differs from the hand-derivable anchor-bearing count; `hrs` differs from the
  hand-derived mean. Mutation: drop the meaning clause, or add a spec with both anchors while
  keeping a hardcoded `measured_specs = 1`.
  **World it differs from:** defect world prints a bare `Awaiting operator: Xh` with no
  population, span or meaning, or carries the meaning only in JSON.
  **Data:** ST-3 (awaiting-present fixture + pin); contract from ST-1 (`AwaitingOperator`).

- [ ] **F-2 (R-1.2 — awaiting-operator UNMEASURED arm; G-618 negative).**
  **Steps:** on a fixture root holding ≥1 spec issue where NO spec carries both anchors (a spec
  created straight into planning, or backlog-canceled specs only), run `--action health` and
  `--action health --json`; read `spec_issues`.
  **Expected:** human exactly
  `Awaiting operator: n/a (backlog -> planning, 0 measured specs) — no spec carries both a backlog anchor and a planning start; the operator's intentional dwell is unmeasured, not 0h [record: .opencode/state/issues/*.jsonl]`;
  JSON `awaiting_operator.hrs = null`, `measured_specs = 0`, `state = "unestablished"`,
  `span = "backlog -> planning"`, `unit = "hours"`; `spec_issues` non-zero.
  **Fails if:** the line prints `0.0h` or any number; `state = "present"`; an anchor-less spec is
  folded in as zero dwell (defect world: `measured_specs >= 1` and `hrs = 0.0`).
  **Data:** ST-3 (awaiting-unmeasured fixture + pin).

- [ ] **F-3 (R-1.3 — `awaiting_operator` JSON object and one-vector identities).**
  **Steps:** run `--action health --json` on the F-1 present fixture and the F-2 unmeasured
  fixture; read `awaiting_operator` and `little_law.queue_wait_hrs` / `.queue_wait_specs`.
  **Expected:** exactly the 7 keys `hrs, meaning, measured_specs, source, span, state, unit`; on
  both fixtures `awaiting_operator.hrs == little_law.queue_wait_hrs` and
  `awaiting_operator.measured_specs == little_law.queue_wait_specs` (`null == null`, `0 == 0` on
  the unmeasured fixture); `awaiting_operator.source == ".opencode/state/issues/*.jsonl"`.
  **Fails if:** a key is missing/renamed/extra, or either identity fails. Mutation: compute
  awaiting-operator from its own vector including anchor-less specs as zero (on F-2's fixture
  `measured_specs >= 1` while `queue_wait_specs = 0`).
  **Data:** ST-3 (identity pin); ST-1/ST-2.

- [ ] **F-4 (R-1.4 — every pipeline figure states includes/excludes awaiting-operator).**
  **Steps:** on a fixture carrying ≥1 anchored completed spec, ≥1 in-flight spec and ≥1 backlog
  spec, run `--action health`; read the block in the published order (Awaiting operator ->
  Throughput wall -> Throughput active -> Cycle time -> Queue wait -> Little's Law -> WIP block ->
  four KPI lines -> Trunk bypasses -> Record integrity).
  **Expected:** wall-clock throughput line contains `includes awaiting-operator`; pipeline-active
  throughput line contains `excludes awaiting-operator`; Cycle time line contains
  `EXCLUDES awaiting-operator`; Little's Law measured line contains `EXCLUDES awaiting-operator`
  for both rate and cycle inputs; Queue wait line contains `this IS the awaiting-operator dwell`;
  WIP block contains `awaiting-operator specs (latest phase.started backlog) are excluded`;
  published block order holds.
  **Fails if:** a clause is absent or has wrong polarity (cycle says includes, wall says excludes)
  or the block order moves. Mutation: revert one line to its pre-change text.
  **Data:** ST-3 (fixture + pin).

- [ ] **F-5 (R-2.1 — two labelled throughput lines, populations and windows, no unlabelled line).**
  **Steps:** on a ≥2-spec fixture with ≥1 completed spec, run `--action health` and
  `--action health --json`; read every line containing `Throughput`; compare with
  `throughput_specs`, `throughput_window_hrs`, `throughput_pipeline_active_specs`,
  `throughput_pipeline_active_window_hrs`.
  **Expected:** exactly two throughput lines —
  `Throughput (wall-clock, includes awaiting-operator): {per_hr:.3} issues/hr ({specs} specs over {window_hrs:.1}h arrival window — earliest spec first event -> last-arriving spec first event) — {THROUGHPUT_WALL_MEANING} [record: .opencode/state/issues/*.jsonl]`
  and
  `Throughput (pipeline-active, excludes awaiting-operator): {per_hr:.3} issues/hr ({specs} completed specs over {window_hrs:.1}h pipeline-active window — union of each completed spec's planning -> terminal interval) — {THROUGHPUT_ACTIVE_MEANING} [record: .opencode/state/issues/*.jsonl]`;
  no line matches `^Throughput:`; each line's specs/window equals the JSON figure.
  **Fails if:** any unlabelled `Throughput:` line exists, a population/window is missing, or the
  human numbers disagree with the JSON (defect world: the single pre-change
  `Throughput: {:.3} issues/hr` line).
  **Data:** ST-3 (wall/active pins); ST-1/ST-2.

- [ ] **F-6 (R-2.2 — wall-clock throughput UNMEASURED below 2 specs; G-618 negative).**
  **Steps:** on the ST-3 `tp-one` fixture (9810: 1 spec with a parseable timestamp) and a
  0-arrival store, run `--action health` and `--action health --json`.
  **Expected:** human
  `Throughput (wall-clock, includes awaiting-operator): unmeasured (fewer than 2 specs — no arrival window) — {THROUGHPUT_WALL_MEANING} [record: .opencode/state/issues/*.jsonl]`;
  JSON `throughput_per_hr = null`, `throughput_window_hrs = null`,
  `throughput_state = "unestablished"`, `throughput_specs = {arrivals}` (1 on tp-one, 0 on the
  no-arrival store); no `0.000 issues/hr`.
  **Fails if:** figure reads 0/0.0; `throughput_window_hrs = 1.0` while unmeasured; state
  `present`; or the retired unlabelled literal survives.
  **Data:** ST-3 (re-cut C-9 `<2`-spec leg + wall-clock unmeasured label pin).

- [ ] **F-7 (R-2.3 — pipeline-active throughput UNMEASURED at 0 completed specs; G-618 negative).**
  **Steps:** on the ST-3 `nodata` fixture (8601/8602: specs in planning, no terminal event), run
  `--action health` and `--action health --json`.
  **Expected:** human
  `Throughput (pipeline-active, excludes awaiting-operator): unmeasured (0 completed specs — no pipeline-active window) — {THROUGHPUT_ACTIVE_MEANING} [record: .opencode/state/issues/*.jsonl]`;
  JSON `throughput_pipeline_active_per_hr = null`,
  `throughput_pipeline_active_window_hrs = null`,
  `throughput_pipeline_active_state = "unestablished"`,
  `throughput_pipeline_active_specs = 0`.
  **Fails if:** figure reads 0.0, state `present`, active line absent, or the verb panics/divides
  by zero (defect world: a `0.000 issues/hr` active line).
  **Data:** ST-3 (active-unmeasured fixture + pin).

- [ ] **F-8 (R-2.4 — pipeline-active window is the UNION of completed-spec intervals).**
  **Steps:** on the ST-3 union fixture (≥2 completed specs; intervals include an overlapping pair
  and a disjoint interval, overlap chosen so raw sum ≠ merged union), run `--action health --json`;
  hand-derive merged-union hours; run the all-disjoint control fixture.
  **Expected:** `throughput_pipeline_active_window_hrs` == merged-union hours (overlaps once);
  `throughput_pipeline_active_specs == completed_specs`;
  `throughput_pipeline_active_per_hr == completed_specs / window_hrs`;
  `throughput_pipeline_active_state = "present"`; `throughput_pipeline_active_meaning` /
  `_source` exact; disjoint control window == sum.
  **Fails if:** overlapping fixture returns the raw unmerged sum; per_hr ≠ completed/window;
  disjoint control differs from its sum (defect world: intervals summed without merging).
  **Data:** ST-3 (union fixture + pin); ST-1 (unit tests).

- [ ] **F-9 (R-2.4 — wall-clock formula and improvement copy equality preserved).**
  **Steps:** on the ST-3 C-8 fixtures tp-a/tp-b/tp-c and the same store's
  `--action improvement --json`, read `throughput_per_hr`, `throughput_specs`,
  `throughput_window_hrs`, `throughput_state`, `throughput_meaning`, `throughput_source`,
  `improvement.raw.throughput_per_hr`; add the +100 h 4th-spec leg.
  **Expected:** `throughput_per_hr == specs / max((last_arrival - first_arrival)/3600, 1.0)`
  (A: 3/2 = 1.5); `throughput_specs` = arrival count; `throughput_window_hrs` = divisor used;
  `throughput_state = "present"`; meaning/source literals exact; bit-equal to
  `improvement.raw.throughput_per_hr` on the ≥2-spec store; 4th spec at +100 h moves it (4/102);
  a `633.jsonl` non-spec log leaves it unchanged.
  **Fails if:** absent/null on ≥2 specs, differs by any ULP from improvement, or the 4th spec does
  not move it (defect world: active-window formula substituted for the wall formula).
  **Data:** ST-3 (re-cut C-8 and C-9 pins).

- [ ] **F-10 (R-3.1 — in-flight set derivation, membership, numeric ascending order).**
  **Steps:** on the ST-3 named-WIP fixture (members in planning/implementation/testing/audit; a
  `close-issue` terminal spec; a passed-audit terminal spec; a restarted-not-terminal spec; a
  backlog spec; two in-flight ids of unequal digit length), run `--action health --json`; read
  `little_law.in_flight` and `little_law.wip`.
  **Expected:** `in_flight` = exactly the specs whose latest `phase.started` is one of the active
  four and which carry no terminal event (`close-issue` or a passing `audit.verdict`), each as
  `{issue, phase}` with the latest phase; terminal and backlog specs absent; restarted-not-terminal
  active spec included; ascending NUMERIC issue id; `wip == in_flight.length`.
  **Fails if:** terminal/backlog spec appears; phase ≠ latest `phase.started`; order is
  lexicographic (unequal-length pair reversed); a member is missing; `wip` ≠ length (defect world:
  count-only read with no `in_flight`, or string sort).
  **Data:** ST-3 (named-WIP fixture + pin); ST-1 (`WipSet`).

- [ ] **F-11 (R-3.2 — WIP empty set prints an established `0`; G-618 negative).**
  **Steps:** on the ST-3 empty-WIP fixture (every spec terminal or backlog / no active
  `phase.started`), run `--action health` and `--action health --json`.
  **Expected:** human `WIP: 0 in flight — {WIP_MEANING}` with no member lines; JSON
  `little_law.wip = 0`, `little_law.in_flight = []`.
  **Fails if:** WIP block blank/n-a/absent; member line appears; `in_flight` missing or non-empty;
  `wip != 0`.
  **Data:** ST-3 (empty-WIP fixture + pin).

- [ ] **F-12 (R-3.3 — `in_flight` element shape and human member lines mirror the JSON set).**
  **Steps:** on the ST-3 named-WIP fixture (non-empty), run both renderings; compare set and order.
  **Expected:** JSON array of objects with exactly `issue` (string) and `phase` (string), sorted
  ascending numeric issue id; `wip == in_flight.length`; no terminal-carrying spec; human prints
  `Little's Law: WIP=<wip> ...` and `WIP: <wip> in flight — {WIP_MEANING}` followed by one
  `  #<issue>  <phase>` line per entry for the same set in the same order.
  **Fails if:** element lacks keys or carries extras; `wip != length`; human member lines missing,
  reordered, or extra/absent; terminal spec appears (defect world: count-only pre-change output).
  **Data:** ST-3 (fixture + pin).

- [ ] **F-13 (R-3.4 — WIP meaning states the awaiting-operator exclusion in both renderings).**
  **Steps:** read the human WIP header line and JSON `little_law.wip_meaning`.
  **Expected:** the published `WIP_MEANING` literal
  `in-flight specs: spec issues whose latest phase.started is planning, implementation, testing or audit and which carry no terminal event (close-issue or a passing audit.verdict); awaiting-operator specs (latest phase.started backlog) are excluded`
  appears byte-identically in both.
  **Fails if:** the awaiting-operator exclusion clause is absent or differs between renderings.
  **Data:** ST-3 (meaning pin).

- [ ] **F-14 (R-4.1 — Little's Law recomputed from the pipeline-active rate).**
  **Steps:** on ST-3 re-derived band fixtures (≥2 completed specs each) and an
  awaiting-operator-bearing fixture where the wall rate differs from the active rate, run
  `--action health --json`; read `rate_per_hr`, `throughput_pipeline_active_per_hr`,
  `avg_cycle_hrs`, `computed_wip`, `deviation`, `tolerance`, `measured`, `verdict`, `consistent`,
  `rate_window_hrs`, `rate_population`.
  **Expected:** `computed_wip == rate_per_hr * avg_cycle_hrs` with
  `rate_per_hr == throughput_pipeline_active_per_hr`; `deviation == abs(computed_wip - wip)`;
  `tolerance == max(0.25 * wip, 1.0)` (`BAND = 0.25`, `FLOOR_ITEMS = 1.0` unchanged);
  `measured == true` (`completed_specs >= 2`); `verdict == "CONSISTENT"` iff
  `deviation <= tolerance`; `consistent == (verdict == "CONSISTENT")`;
  `rate_window_hrs == throughput_pipeline_active_window_hrs`;
  `rate_population == completed_specs`.
  **Fails if:** `computed_wip == throughput_per_hr * avg_cycle_hrs` on the mixed fixture;
  computed ≠ rate * cycle; tolerance computed another way; verdict/consistent disagree (defect
  world: old wall-rate input moves computed/deviation/verdict).
  **Data:** ST-3 (re-derived band fixtures + rate-binding pin); ST-1/ST-2.

- [ ] **F-15 (R-4.2 — measured Little's Law line prints its inputs beside the verdict; JSON keys).**
  **Steps:** on a re-derived band fixture with ≥2 completed specs, run both renderings; read the
  Little's Law line and the `little_law` object.
  **Expected:** human line
  `Little's Law: WIP={wip} computed={computed_wip:.1} {verdict} (rate={rate:.3}/hr over {window_hrs:.1}h pipeline-active [{n} completed specs] — {RATE_MEANING}; cycle={avg:.1}h planning->done [{n} completed specs] — {CYCLE_MEANING}; band +-{band_pct:.0}% floor {floor:.1}) [record: .opencode/state/issues/*.jsonl]`;
  JSON `little_law` carries `rate_per_hr`, `rate_window_hrs`, `rate_population`, `avg_cycle_hrs`,
  `completed_specs`, `tolerance`, `computed_wip`, `deviation`, `verdict`, `measured`,
  `cycle_window = "planning -> terminal"`, `cycle_meaning`, `rate_meaning`, `source`,
  `wip_meaning`, `in_flight`.
  **Fails if:** verdict prints without rate/window/population, cycle/population or band/floor; a
  listed key is missing; a literal differs (defect world: old
  `(cycle=planning->done, band +-25% floor 1.0)` parenthetical with no rate inputs).
  **Data:** ST-3 (inputs pin); ST-1/ST-2.

- [ ] **F-16 (R-4.3 — Little's Law ZERO-completed arm; G-618 negative).**
  **Steps:** on the ST-3 `nodata` fixture 8601/8602, run both renderings.
  **Expected:** human
  `Little's Law: WIP={wip} computed=n/a (insufficient completed data — 0 completed specs; no planning -> terminal cycle) [record: .opencode/state/issues/*.jsonl]`;
  JSON `measured = false`, `completed_specs = 0`, `computed_wip = null`, `deviation = null`,
  `rate_per_hr = null`, `rate_window_hrs = null`, `avg_cycle_hrs = null`; no verdict printed.
  **Fails if:** a number prints for computed_wip/rate; `measured = true`; the 0-completed literal
  differs; a verdict prints (defect world: old `fewer than 2 specs — no arrival window` message or
  `computed_wip = 0.0`).
  **Data:** ST-3 (re-cut nodata leg).

- [ ] **F-17 (R-4.3 — Little's Law ONE-completed arm at the verdict floor; G-618 negative).**
  **Steps:** on the ST-3 `tp-one` fixture (9810: 1 completed spec) and the re-cut C-9 `<2`-spec
  leg, run both renderings.
  **Expected:** human
  `Little's Law: WIP={wip} computed=n/a (insufficient completed data — 1 completed spec; a verdict needs at least 2 completed specs) [record: .opencode/state/issues/*.jsonl]`;
  JSON `measured = false`, `completed_specs = 1`, `computed_wip = null`, `deviation = null`,
  while `rate_per_hr`, `rate_window_hrs`, `avg_cycle_hrs` remain their measured non-null values
  (rate = 1 / that spec's planning -> terminal interval hours; window = cycle = those hours).
  **Fails if:** `measured = true`; rate/window/cycle null (floor over-applied to the rate); the
  0-completed wording prints (defect world: `measured = avg_cycle_hrs.is_some()`).
  **Data:** ST-3 (re-cut C-9 one-completed arm).

- [ ] **F-18 (R-4.4 — today's-population-size INCONSISTENT / CONSISTENT control pair).**
  **Steps:** on the ST-3 control fixtures — 286 spec logs, 277 completed specs each with a 1.0 h
  planning -> terminal interval laid end-to-end (active union 277.0 h, rate 1.0/hr, avg cycle
  1.0 h, computed 1.0) plus 9 non-completed specs; variant neg adds 4 in-flight specs (`wip = 4`),
  variant pos has 1 in-flight spec (`wip = 1`); arrivals spread so `throughput_per_hr != rate_per_hr`
  — run `--action health` and `--action health --json` on both.
  **Expected:** both report `spec_issues = 286`, `completed_specs = 277`, `rate_per_hr = 1.0`,
  `avg_cycle_hrs = 1.0`, `computed_wip = 1.0`, `tolerance = 1.0`. neg: `deviation = 3.0`, verdict
  `INCONSISTENT` in both renderings (human `Little's Law: WIP=4 computed=1.0 INCONSISTENT ...`).
  pos: `deviation = 0.0`, verdict `CONSISTENT` in both renderings.
  **Fails if:** either verdict flips; `deviation != 3.0` (neg) or `!= 0.0` (pos);
  `tolerance != 1.0`; `computed_wip != 1.0`; population smaller than 286/277;
  `throughput_per_hr == rate_per_hr` (wall/active discrimination lost) (defect world: wall-rate
  computed_wip yields different computed/deviation numbers).
  **Data:** ST-3 (control fixture pair built by a committed helper + control pin).

- [ ] **F-19 (R-5.1 — reads are read-only and deterministic; no clock read in new figures).**
  **Steps:** (a) on the isolated fixture root, record state-root file hashes and event count
  before; run `--action health` and `--action health --json` twice each; re-check; (b) run
  `--action verify`.
  **Expected:** the two consecutive reads are byte-identical for both renderings; no file under
  `.opencode/state/**` is created/modified; event count identical before/after (quote the non-zero
  count); `verify` prints `INTEGRITY: OK — record is append-only and unmodified` and exits 0; no
  new figure reads the clock (`Utc::now` only in the pre-existing SLA blocker check).
  **Fails if:** a state file changes, the count moves, two reads differ, or `verify` flags (defect
  world: a read appends an event, or a figure uses `Utc::now`).
  **Data:** ST-3 (determinism/read-only pin); live real-record leg.

- [ ] **F-20 (R-5.2 — existing measures keep values, populations and denominators; only
  `computed_wip`/`deviation`/`verdict` move).**
  **Steps:** compare `--action health --json` before/after per the before/after table on the
  re-derived band fixtures and the real record (F-24); read every listed field.
  **Expected:** `throughput_per_hr`, `queue_wait_hrs`, `queue_wait_specs`, `avg_cycle_hrs`,
  `completed_specs`, `latency.n`, `latency.mean_hrs`/`p50_hrs`/`p95_hrs`,
  `little_law.cycle_definition` (`planning_to_done`), `band` (0.25), `floor_items` (1.0),
  `tolerance` (`max(0.25*wip, 1.0)`), `cycle_note`, `wip` and all other health/metrics keys keep
  their names/values; only `computed_wip`, `deviation`, `verdict` move; surviving human prefixes
  (`Cycle time: {:.1}h avg (planning -> done, {n} completed specs)`,
  `Queue wait: {:.1}h avg (backlog -> planning, {n} measured specs)`, `Little's Law: WIP={wip}`)
  survive.
  **Fails if:** any listed value moves; a population/denominator drops; a constant changes; a
  surviving prefix pin reddens (defect world: a listed figure moved to make identities close).
  **Data:** ST-3 (preservation pin); ST-4 (before/after table).

- [ ] **F-21 (R-5.2 — `improvement.rs` is byte-identical; structural).**
  **Steps:** run
  `git diff --name-only origin/main...HEAD -- .opencode/scripts/pipeline/src/commands/improvement.rs`
  (expect EMPTY) with the control
  `-- .opencode/scripts/pipeline/src/commands/health.rs` (expect NON-EMPTY); read the census's
  out-of-boundary improvement residual rows.
  **Expected:** the improvement diff is EMPTY; the health control diff is NON-EMPTY; the census
  still records `raw.spec_rework_total` / `raw.throughput_per_hr` as the frozen outside-boundary
  copy.
  **Fails if:** `improvement.rs` is in the diff; the control diff is empty; the census residual is
  removed or rewritten to claim improvement moved.
  **Data:** ST-2/ST-3; committed `KPI_CENSUS.md`.

- [ ] **F-22 (R-5.2 — health and improvement throughput copies bit-equal on a ≥2-spec record).**
  **Steps:** on the ST-3 C-9 fixture store, read `health --json .throughput_per_hr` and
  `improvement --json .raw.throughput_per_hr`.
  **Expected:** both doubles bit-equal (quote both).
  **Fails if:** they differ by any ULP, or either is null on ≥2 specs (defect world: one producer
  edited only).
  **Data:** ST-3 (re-cut C-9 pin).

- [ ] **F-23 (R-5.2 — empty-store arm unchanged; G-618 impossibility control).**
  **Steps:** on a store with `.opencode/state/issues/` missing or holding no parseable events, run
  `--action health` and `--action health --json`.
  **Expected:** human prints `No metrics recorded yet.` and exits 0; NO figures at all (no Awaiting
  operator, Throughput, Cycle time, Queue wait, Little's Law or WIP lines); JSON emits no figure
  keys (an absence, not a report of zeros).
  **Fails if:** zeros/report lines print; non-zero exit; figure keys emitted (defect world: a new
  figure placed above the empty-store early return, or a divide-by-zero).
  **Data:** ST-3 (empty-store fixture/leg).

- [ ] **F-24 (R-5.2 — live real-record before/after receipt with population identities; live).**
  **Steps:** on the repo root on `spec/3452` at the tested commit (quote sha), over the real read-only
  record `.opencode/state/issues/*.jsonl`: run
  `rust-script .opencode/scripts/pipeline-state.rs --action health` and `--action health --json`
  twice each; run `--action verify`; run `--action improvement --json` on the same record; quote
  both renderings and the read-time arithmetic.
  **Expected:** (a) identities at read time:
  `awaiting_operator.measured_specs == little_law.queue_wait_specs`;
  `awaiting_operator.hrs == little_law.queue_wait_hrs`;
  `completed_specs == latency.n == throughput_pipeline_active_specs == little_law.rate_population`;
  `little_law.wip == little_law.in_flight.length`;
  `little_law.rate_per_hr == throughput_pipeline_active_per_hr`;
  `little_law.rate_window_hrs == throughput_pipeline_active_window_hrs`;
  `little_law.measured == (completed_specs >= 2)`;
  `computed_wip == rate_per_hr * avg_cycle_hrs` when measured;
  `tolerance == max(0.25 * little_law.wip, 1.0)`;
  `consistent == (verdict == "CONSISTENT")`;
  `excluded = spec_issues - queue_wait_specs` quoted as a count (plan-time read: 286 - 278 = 8,
  re-derived at read time); `throughput_per_hr` bit-equal to
  `improvement.raw.throughput_per_hr`; every `in_flight` member checkable in its record file
  (latest `phase.started` = listed phase, no terminal event; quote the read-time list — never a
  hardcoded one); two reads byte-identical; `verify` prints `INTEGRITY: OK`.
  (b) before/after pair from the same read: `old_wip = throughput_per_hr * avg_cycle_hrs` (plan-time
  read 0.09421572546108606 × 9.612203168872849 = 0.9056) versus reported
  `computed_wip = rate_per_hr * avg_cycle_hrs`; quote both and the difference; if
  `rate_per_hr == throughput_per_hr` the pair is `not shown to discriminate` — record that, do not
  PASS.
  **Fails if:** any identity fails; an `in_flight` member is not checkable in its record; the
  reported `computed_wip` uses `throughput_per_hr`; two reads differ; `verify` flags; a figure is
  absent (defect world: pre-change `health.rs` — no `awaiting_operator`, no `in_flight`/member
  lines, one unlabelled `Throughput:` line, `computed_wip = 0.9056`).
  **Data:** the real record + the shipped CLI verb; posted `## Tests Runs` verdict quoting the
  full output.

- [ ] **F-25 (R-5.3 — before/after table and sibling measure docs land in the same change;
  structural).**
  **Steps:** read committed `docs/agentic-pipeline/state-machine.md`: locate
  `### Measure definitions — before/after (#3452)` as the LAST subsection of
  `## Metrics: The Pipeline's Memory`, immediately before
  `### Anti-metrics — what we deliberately do NOT track`; read its header and every measure row;
  read `.opencode/scripts/pipeline/KPI_CENSUS.md` header/rows,
  `.opencode/skills/pipeline-state/SKILL.md` health row, `.opencode/skills/retro-analysis/SKILL.md`
  Health-report bullet; quote the sentences judged `[NEW]`/`[RETAINED]`.
  **Expected:** columns measure, old definition, new definition, which figures move and why; one
  row per changed measure: Awaiting operator (new); Throughput wall-clock (same formula/value,
  labelled includes, population/window printed); Throughput pipeline-active (new; completed specs
  / union-active hours; excludes); Cycle time (value unchanged; labelled excludes); Queue wait
  (unchanged; equals awaiting-operator dwell); WIP (count unchanged; named `in_flight` added;
  awaiting-operator excluded); Little's Law rate input + `computed_wip`/`deviation`/`verdict`
  (old wall throughput × cycle, new active rate × cycle; values move; old `computed_wip` 0.9056
  on the 2026-12-14 read; band/floor unchanged; `measured` floor >= 2 completed specs;
  unreachable `(true, None)` arm removed). `KPI_CENSUS.md` header reads
  `health=102 metrics-all=9 metrics-issue=10 metrics-by-build=16 families=14 human=8 total=159`
  (RE-CUT by Spec #3592's R-14/F-40: `families=14` and `total=159` are appended, the four
  pre-existing counts and `human=8` unchanged); 27 new leaf
  rows in emitted order + `in_flight[]` array container; `state-machine.md` health action row,
  metric-anchors paragraph, `wipConsistency` catalog row updated; skills rows updated.
  **Fails if:** a measure row/column is missing; the subsection sits elsewhere; a doc still states
  the old formula/labels as live; a header count stays 75/118; the single RETIRED row
  (`agent_calls`) or the improvement residual is dropped.
  **Data:** ST-3/ST-4; committed paths.

- [ ] **F-26 (R-5.4 — every changed figure names the record files it is derived from).**
  **Steps:** on the present-arm fixture, run `--action health` and `--action health --json`;
  inspect every changed human line suffix and the JSON source fields.
  **Expected:** every changed human line (Awaiting operator, Throughput wall, Throughput active,
  Cycle time, Little's Law measured) ends with ` [record: .opencode/state/issues/*.jsonl]`; JSON
  `awaiting_operator.source`, `throughput_source`, `throughput_pipeline_active_source`,
  `little_law.source` all equal `".opencode/state/issues/*.jsonl"`.
  **Fails if:** a changed line lacks the suffix or names another path; a JSON source key is
  absent/wrong (defect world: pre-change lines carry no record citation, JSON has no source keys).
  **Data:** ST-3 (record-source pin).

- [ ] **F-27 (R-6.1 — meaning statements byte-equal human ↔ JSON from one literal).**
  **Steps:** on the present-arm fixture, run both renderings; extract each meaning clause from the
  human line and compare byte-for-byte with `awaiting_operator.meaning`, `throughput_meaning`,
  `throughput_pipeline_active_meaning`, `little_law.cycle_meaning`, `little_law.rate_meaning`,
  `little_law.wip_meaning`.
  **Expected:** all six constants (`AWAITING_OPERATOR_MEANING`, `THROUGHPUT_WALL_MEANING`,
  `THROUGHPUT_ACTIVE_MEANING`, `CYCLE_MEANING`, `RATE_MEANING`, `WIP_MEANING`) appear
  byte-identically in both renderings; `awaiting_operator.meaning` contains `intentional dwell` and
  `not a defect`; `throughput_meaning` contains `INCLUDES awaiting-operator time`;
  `throughput_pipeline_active_meaning`, `cycle_meaning`, `rate_meaning` each contain
  `EXCLUDES awaiting-operator time`.
  **Fails if:** any human meaning differs from its JSON field by any character; a meaning is
  duplicated and drifts (mutation: edit one copy by one char); a constant is absent from either
  rendering.
  **Data:** ST-3 (meaning-equality pin); ST-1 (constants).

- [ ] **F-28 (R-6.2 — before/after reconciliation without backfill or re-interpretation; polarity).**
  **Steps:** quote the Little's Law row of the `state-machine.md` before/after table; run
  `--action verify`; read the six meaning literals; confirm no historical record line changed.
  **Expected:** the table reconciles old figures against new definitions without re-interpreting
  or backfilling any historical figure — it names old `computed_wip = 0.9056` on the 2026-12-14
  record (wall-clock rate) and the new definition (pipeline-active rate), stating which figures
  move and why; `verify` prints `INTEGRITY: OK — record is append-only and unmodified`; every
  changed figure's meaning states what it is and what it excludes/includes (`INCLUDES` /
  `EXCLUDES awaiting-operator` clauses).
  **Fails if:** the table omits the old figure or re-interprets it as a silent correction/backfill;
  a historical record line is modified; a meaning lacks its includes/excludes clause.
  **Data:** ST-4 (committed docs); real record (read-only); meaning literals verified in F-27.

---

## #3592 — the feature-family cost rollup (F-29..F-43)

Durable suite for the **on-demand, read-only feature-family rollup** added to the machine's
CLI surface as the ungated verb `--action families` (Spec #3592): the two-edge family join
(`revises` lineage + shared `feature:*` label), the per-family figures (slices, story points,
the four token figures, wall-clock including awaiting-operator dwell, pipeline-active time,
tokens per story point), the absent/unmeasured vocabulary, the `--token-export` input artifact,
the census + `C-13` pin, and the AC5 edges.

Plan mapping: **F-29 ↔ R-1.1**, **F-30 ↔ R-1.1**, **F-31 ↔ R-1.2**, **F-32 ↔ R-1.3**,
**F-33 ↔ R-1.4**, **F-34 ↔ R-2**, **F-35 ↔ R-2**, **F-36 ↔ R-2**, **F-37 ↔ R-2**,
**F-38 ↔ R-3**, **F-39 ↔ R-4**, **F-40 ↔ R-4**, **F-41 ↔ R-5**, **F-42 ↔ R-5**,
**F-43 ↔ R-1.1/R-2/R-3 (docs)**.

> **Row-id reservation (G-549).** The tail read before this pass was **F-28**; `F-29..F-43` are
> reserved fresh and are **PROVISIONAL** — stamped at tip
> `f4f071291160724defed9a6ad68db4cc95788642`. Re-read this file before promotion; a collision is
> re-cut then, never appended beside.

> **Reading rule.** The plan's single verification-policy declaration lives in the `## QA Expert`
> section of the plan; this file restates no class. The receipt is the **verb's own output** and the
> **harness pin's returned message** — quote the command and its output verbatim into the posted
> `## Tests Runs` verdict. A pin's word `PASS` alone is not a reading.

> **Fixtures (G-172/G-414).** The RECORD fixtures come from the committed mock-store helpers in
> `.opencode/scripts/test-scripts.ps1` (`New-MockHealthEvent` `:3943`, `New-MockHealthStore`
> `:3976`, `Add-MockHealthLog` `:3982`, `Invoke-MockHealthStore` `:3998`,
> `ConvertFrom-MockHealthJson` `:4025`) under `FREDO_MOCK_STORE`; the family fixture worlds are
> driven by the committed driver
> `.opencode/tests/pipeline-health-measures/fixtures/families-fixture.ps1` (`-Action Run -World
> base|extended|one ...`, `-Action SelfTest`). The `--token-export` INPUT files are **committed**
> under `fixtures/` beside this file (`fixtures/README.md` states the session-id contract).
> **`FREDO_MOCK_STORE` does NOT redirect `.opencode/tmp/<id>/`** — the token join reads a
> member's dispatch record from the REAL scratch path (`app/dispatch.rs:200-202`) — at
> `dispatch-<role>.<stream>.json` (Spec #3613), or a legacy role-keyed `dispatch-<role>.json`
> projecting `stream = "default"` — so a fixture that plants no dispatch file reads zero attributed
> sessions.

> **Evidence classes (G-583).** `seam` = a committed in-repo fixture through a committed seam (the
> mock record + the committed export files; production supplies the event record and the export);
> `structural` = a committed doc/census/diff/pin read; `live` = the shipped CLI verb over the real
> record (operator -> `pipeline-state.rs --action families` -> `commands/families.rs` ->
> `app/families.rs::family_rollup`). Tree condition (G-443): seam/structural rows at the tested
> commit with ST-1..ST-4 landed and the crate built, in an isolated mock-store root + the real
> scratch dir; live rows at the repo root over `.opencode/state/issues/*.jsonl` **as read at that
> moment** (every live literal is re-derived at test time, never hardcoded).

---

- [ ] **F-29 (R-1.1 — the JSON contract: the row key set, the 8-key `tokens` object, the population block).**
  **Steps:** on the committed driver's base world (`powershell -File
  .opencode/tests/pipeline-health-measures/fixtures/families-fixture.ps1 -Action Run -World base
  -Json`), flatten `families[0]`, `families[0].tokens` and `population`.
  **Expected:** `families[0]`'s key set is **exactly** the 13 published row keys —
  `family, join, labels, members, pipeline_active_hrs, pipeline_active_state, slices,
  story_points_provenance, story_points_total, sized_slices, tokens, wall_clock_hrs,
  wall_clock_state` (the row binds the keys the plan NAMES; the plan's `## Discussion` flags that
  its binding block says "14 keys" while naming 13, and the 14th name or the corrected count is
  the Architect's to publish **before** `C-13` is written — see the `## Discussion` point);
  `families[0].tokens`'s key set is **exactly** the 8 `cost_usd, input_tokens, output_tokens,
  per_story_point, reasoning_tokens, rows_contributed, sessions_matched, state`; `population`'s key
  set is **exactly** the 13 `dangling_refs, family_rows, join_rule, pipeline_active_meaning,
  slices, source, token_export, token_export_matched, token_export_rows, token_export_unreadable,
  token_window, tokens_meaning, wall_clock_meaning`; `story_points_provenance` is the byte-identical
  literal `commands/health.rs` already emits (`self-reported, unvalidated, not used for
  normalisation`); `members` are STRINGS ascending **numeric**; every key is ALWAYS emitted
  (`labels`/`members` empty arrays, `token_export` the literal `"absent"` — never an omitted key).
  **Fails if:** a key is missing, renamed or extra (e.g. `token` singular, `story_points` for
  `story_points_total`), a conditional key is omitted when empty, or `members` order is
  lexicographic (an unequal-length pair reverses). **Defect world:** an omitted-when-empty key makes
  the census comparator read green while a figure is unrendered.
  **Data:** ST-1 (contract B), ST-2 (the verb); posted `## Tests Runs` verdict quoting both
  flattened key sequences + the comparator's `Ok`.

- [ ] **F-30 (R-1.1 — the human rendering and the one-binding meaning literals).**
  **Steps:** on the live real record (and the committed driver's base world,
  `families-fixture.ps1 -Action Run -World base`), read every human line and each
  `population.*_meaning` leaf.
  **Expected:** the human block carries `=== Feature families ===` then the six header lines
  `Population: <slices> spec issues over <family_rows> families (<unlinked_rows> unlinked) [record:
  .opencode/state/issues/*.jsonl]`, `Join: <JOIN_RULE>`, `Wall-clock: <WALL_CLOCK_MEANING>`,
  `Pipeline-active: <PIPELINE_ACTIVE_MEANING>`, `Tokens: <TOKENS_MEANING>`, `Token source: …`, then
  one block per family — `family <key> — <slices> slices (<members joined by ", ">), join=<join>`
  followed by `story points:`, `tokens:`, `tokens per story point:`, `wall-clock:`,
  `pipeline-active:` — and each of the four meaning literals (`join_rule`, `wall_clock_meaning`,
  `pipeline_active_meaning`, `tokens_meaning`) appears **byte-identically** in the human line and
  its JSON leaf (the `#3452` one-binding rule, `commands/kpi.rs:683-709`).
  **Fails if:** a header or per-family line is missing; a meaning differs by one character between
  the two renderings; a human figure has no JSON counterpart at all (the human-only-figure defect
  that would move `$human` off 8). **Defect world:** the human rendering paraphrases or truncates a
  meaning, or prints a figure with no leaf behind it.
  **Data:** ST-1 (the literals + `human_lines`), ST-2 (the verb); posted verdict quoting the full
  human block and the four JSON leaves.

- [ ] **F-31 (R-1.2 — the absent/unmeasured vocabulary: never a fabricated `0`).**
  **Steps:** on a fixture family whose wall-clock is unmeasured (no parseable member timestamp), its
  pipeline-active is unmeasured (no completed member) and its tokens are unmeasured (no export),
  run both renderings.
  **Expected:** JSON `wall_clock_hrs: null` + `wall_clock_state: "unestablished"`,
  `pipeline_active_hrs: null` + `pipeline_active_state: "unestablished"`, `tokens.state: "absent"`
  with all four token figures `null`; human `wall-clock: unmeasured`, `pipeline-active: unmeasured`,
  `tokens: absent — input/output/reasoning/cost unmeasured`, `tokens per story point: absent`;
  the COUNT fields `slices`/`sized_slices`/`story_points_total`/`rows_contributed` **may** read a
  measured `0`.
  **Fails if:** a TIME or TOKEN figure prints `0`/`0.0h`/`0.000`; a `*_state` reads `present` while
  its figure is `null` (or `absent` while its figure is non-null); `tokens.state` uses
  `unestablished`, or a time `*_state` uses `absent` (the vocabularies are frozen per figure class);
  a genuine measured count `0` is rendered `unmeasured`/`absent`. **Defect world:** `0` substituted
  for "not measured" — the issue's own named failure.
  **Data:** ST-1 (the `Measured` carrier + the two vocabularies, `commands/kpi.rs:679-681,767-769`
  and `app/tokens.rs:190-198`); posted verdict quoting both renderings.

- [ ] **F-32 (R-1.3 — the five pre-existing renderings are unchanged; the census columns hold).**
  **Steps:** over ONE frozen fixture store, run `--action health`, `--action metrics`,
  `--action metrics --issue <N>`, `--action metrics --by-build`, `--action tokens --issue <N>` at
  the tested commit and at the pre-change base (`origin/main`); diff each pair; then run the
  construction check
  `git diff origin/main HEAD -- .opencode/scripts/pipeline/src/commands/health.rs
  .opencode/scripts/pipeline/src/commands/metrics.rs .opencode/scripts/pipeline/src/app/tokens.rs
  .opencode/scripts/pipeline/src/commands/tokens.rs` with the control
  `-- .opencode/scripts/pipeline/src/commands/kpi.rs` (ST-2 re-cuts the recount there); read the
  harness census columns.
  **Expected:** every one of the five renderings is **byte-identical** between the two trees over
  the same store; the named-sources diff is **EMPTY** and the control diff is **NON-EMPTY**; the
  census header reads `health=102 metrics-all=9 metrics-issue=10 metrics-by-build=16 families=14
  human=8 total=159` with every pre-existing row's disposition unchanged.
  **Fails if:** any rendering differs byte-for-byte; a census column moves (e.g. `health=103`, or
  `metrics-all` gains a row); a pinned health/metrics/tokens row changes disposition; the control
  diff is EMPTY (a proof whose control also reads empty is not a proof). **Defect world:** a shared
  helper (a meaning constant, the `kpi.rs` recount line) was edited, moving `health`/`metrics`.
  **Data:** ST-2 (the untouched arms), ST-3 (the census); posted verdict quoting the diff readings +
  the harness `C-1..C-6` result lines.

- [ ] **F-33 (R-1.4 — the `--token-export` present arm, matched-session sums, and `per_story_point`).**
  **Steps:** on the committed driver's base world (members 936001/936002 carrying the fixed
  dispatch sessions `ses_fam_936001`/`ses_fam_936002` in `fixtures/README.md`), run
  `powershell -File .opencode/tests/pipeline-health-measures/fixtures/families-fixture.ps1
  -Action Run -World base -Json -TokenExport
  .opencode/tests/pipeline-health-measures/fixtures/families-export-matched.json`; then the
  **unmatched** control (`-TokenExport .../families-export-unmatched.json`); then the
  **unreadable-row** fixture (`-TokenExport .../families-export-unreadable-row.json`).
  **Expected:** matched leg — `tokens.state: "present"`, `tokens.input_tokens: 1200`,
  `tokens.output_tokens: 400`, `tokens.reasoning_tokens: 100`, `tokens.cost_usd: 1.20` (the sums over
  the TWO matched sessions only; the `ses_other_spec` row is parsed but NOT summed),
  `tokens.rows_contributed: 2`, `tokens.sessions_matched: 2`, `population.token_export` is the path
  as given, `population.token_export_rows: 3`, `population.token_export_matched: 2`,
  `population.token_export_unreadable: 0`, `population.token_window: "undeclared"`;
  `tokens.per_story_point: 340.0` = `(1200+400+100)/5` (the family's story points are 3+2=5, both
  slices sized), measured **iff** `state=="present"` AND the three sums are non-null AND
  `story_points_total > 0`. Unmatched control — `sessions_matched: 0`, `state: "absent"`, all four
  figures `null`, `per_story_point: null`, exit 0. Unreadable-row leg — `token_export_unreadable: 2`
  (surfaced, never dropped), `sessions_matched: 1`, `input_tokens: 800`.
  **Fails if:** a sum includes an UNMATCHED session (the matched leg reading input `8977` **is**
  the population-leak defect), `rows_contributed` counts the whole file, `per_story_point` prints
  while `state == "absent"` or `story_points_total == 0`, a blank-`session_id` row is silently
  dropped instead of counted, or a JSON `null`/absent optional key is coerced to `0`.
  **Data:** ST-1 (the parser + the `Measured` carrier), ST-2 (the flag), ST-4 (Recipe 18f defines the
  accepted grammar); posted verdict quoting all three legs + the arithmetic + the exit codes.

- [ ] **F-34 (R-2 — the `revises` lineage arm, transitive, live + fixture).**
  **Steps:** on the committed driver's `-World extended` fixture
  (`families-fixture.ps1 -Action Run -World extended -Json`), a `create-issue` chain
  `revises:"none"` (root 936401) -> `"936401"` (child 936402) -> `"936402"` (grandchild 936403);
  then over the LIVE real record read a multi-member `revises:#<root>` family.
  **Expected:** ONE row `family: "revises:#936401"`, `join: "revises"`,
  `members: ["936401","936402","936403"]`, `slices: 3` (the edge is TRANSITIVE — the grandchild joins
  through the child); live leg: a `revises:#<root>` family read at the tested commit with its members
  quoted from the record (the Architect measured the `3568 -> 3505` edge; re-derive at read time,
  never hardcode).
  **Fails if:** the chain splits into per-slice families, the grandchild is missed (non-transitive
  join), `members` order is lexicographic, or the live family is absent. **Control:** two disjoint
  chains render as TWO rows. **Defect world:** only the direct parent edge is followed, so a
  grandchild reads `unlinked`.
  **Data:** ST-1 (the union-find join); posted verdict quoting the fixture family + the live family +
  the base it was read at.

- [ ] **F-35 (R-2 — the `feature:*` LABEL arm — PLANTED FIXTURE ONLY, never claimed live).**
  **Steps:** on the committed driver's `-World extended` fixture with >=2 synthetic `create-issue`
  events carrying a PLANTED `featureLabels` attribute sharing ONE slug (936411/936412 with
  `featureLabels:"fam-alfa"`), run `families-fixture.ps1 -Action Run -World extended -Json`.
  **Expected:** ONE row `family: "feature:fam-alfa"`, `join: "feature-label"`,
  `labels: ["fam-alfa"]`, `members` = both ids ascending numeric. **This arm has ZERO live data:**
  the write side exists (`app/issues.rs:461`) but the Architect measured `"featureLabels":"[^"]`
  over `.opencode/state/issues/**` = **0 matches**, so **no row may claim a live label family was
  observed** — the planted fixture is the only reach, and the row states that.
  **Fails if:** the label arm does not join (two rows), `join` reads `unlinked`, the key uses the
  `revises:` form, or the row's own text claims a live observation. **Control:** a single
  `featureLabels` member alone keys its own `feature:<slug>` singleton and is never merged with an
  unrelated spec.
  **Data:** ST-1 (the label edge); posted verdict quoting the fixture store and the planted
  attribute's member count.

- [ ] **F-36 (R-2 — key precedence and the dangling reference).**
  **Steps:** on the committed driver's `-World extended` fixture
  (`families-fixture.ps1 -Action Run -World extended -Json`): family P — 936301
  `featureLabels:"zulu,alfa"`, 936302 `featureLabels:"alfa,zulu"`, 936303 `revises:"936301"`;
  family Q — 936310 root / 936311 child (no label); family R — 936320 `featureLabels:"solo"`
  alone; family S — 936330 unlinked; a member 936340 whose `revises` names `936399`, an id with NO
  `create-issue` event.
  **Expected:** P's key is `feature:alfa` (the **lexicographically-FIRST** shared slug — code-unit
  order, no locale compare — which also **beats** the `revises:#936301` form its own member carries);
  Q's key is `revises:#936310`; R's key is `feature:solo`; S's key is `unlinked:#936330`; the
  dangling id `936399` appears in NO `members` array and `population.dangling_refs >= 1` (surfaced,
  never merged).
  **Fails if:** `revises` wins over a shared slug, the lexicographically-SECOND slug wins
  (`feature:zulu`), insertion order decides, a dangling id is merged into a member list, or
  `dangling_refs` reads `0` while the fixture plants one. **Defect world:** precedence taken from
  the member's own record order, and the missing id silently dropped.
  **Data:** ST-1 (the key-precedence rule + the dangling arm); posted verdict quoting each family's
  `family`/`join` and `population.dangling_refs`.

- [ ] **F-37 (R-2 — the unlinked singleton is explicit, never merged or dropped; LIVE #3592).**
  **Steps:** over the LIVE real record, run `--action families --json --issue 3592`; read that one
  row and the population block; then compare two unrelated unlinked specs' rows.
  **Expected:** #3592's row is **`family: "unlinked:#3592"`, `join: "unlinked"`,
  `members: ["3592"]`, `slices: 1`** — a live, drift-free AC5 specimen (`.opencode/state/issues/3592.jsonl`
  carries `revises:"none"` and no `featureLabels`); two unrelated unlinked specs render as TWO rows
  with DIFFERENT keys; `population.family_rows` counts every family including the unlinked
  singletons and `population.slices` equals the population's `create-issue` count.
  **Fails if:** #3592's row carries any other key or `join`; two unlinked specs share a key (a merge);
  an unlinked spec is absent from `families[]` (a drop); `family_rows` excludes unlinked rows.
  **Defect world:** unlinked specs are filtered out of the read (the issue's own prohibition).
  **Data:** ST-1 (the singleton rule), ST-2 (the `--issue` scope); posted verdict quoting the
  `--issue 3592` row verbatim + `population.family_rows`/`slices` at the read moment.

- [ ] **F-38 (R-3 — token tolerance: three absent arms + the store-DOWN identity).**
  **Steps:** run `--action families` under each of: (a) no `--token-export`; (b) `--token-export
  <a path that does not exist>`; (c) `--token-export` a well-formed array with NO row matching any
  family session (`fixtures/families-export-unmatched.json`); then (d) with the telemetry cluster
  DOWN (or, equivalently, no export) re-run (a). Capture the full output and the exit code of each.
  **Expected:** in (a), (b), (c) — `tokens.state: "absent"`, all four token figures `null`,
  `per_story_point` unmeasured, and EVERY non-token figure still printed (the population block,
  `slices`, `story_points_total`/`sized_slices`, `wall_clock_hrs`, `pipeline_active_hrs`, the family
  lines); exit **0**; no panic. (d)'s output is **byte-identical** to (a)'s — the readable form of
  "the store's state cannot change this read" (the machine never contacts the store:
  `app/tokens.rs:12-23`, `adapters/mod.rs:1-3`, `check-ports-seam.ps1` SM-2).
  **Fails if:** any arm aborts or exits non-zero; a non-token figure is dropped; any token figure
  reads `0`; (d) differs from (a) by any byte. **Defect world:** the read reaches for `psql`/the
  store (`absent` becomes a failure), or fabricates a `0`. Note the store-DOWN leg is a
  **corroboration**: if the cluster cannot be taken down in the round, record (d) as `not shown`
  and rely on the (a)===(c) identity — never a PASS on an arm that did not run.
  **Data:** ST-1 (the `Measured` carrier), ST-2 (the flag's absence arm); posted verdict quoting all
  four readings, the (a)===(d) comparison and every exit code.

- [ ] **F-39 (R-4 — read-only: no event appended, no file written, no spawn; `verify` green).**
  **Steps:** in the isolated fixture root, record the event count over `.opencode/state/issues/*.jsonl`
  and a hash of every file under `.opencode/state/**` BEFORE; run `--action families` and
  `--action families --json`; re-check; run `--action verify`; run the ports/seam guard.
  **Expected:** the event count is **identical** before/after (quote the non-zero count); no file
  under `.opencode/state/**` is created or modified (hash set identical); `--action verify` prints
  `INTEGRITY: OK — record is append-only and unmodified` and exits 0; `check-ports-seam.ps1`'s SM-2
  property stays green (no raw spawn outside the adapter modules) and the read spawns nothing.
  **Fails if:** the count moves, a state file changes, `verify` flags, or a spawn escapes the funnel.
  **Defect world:** the read appends a `families` event or writes a cache/cover file.
  **Data:** ST-1/ST-2/ST-3 (the read-only invariant); posted verdict quoting the before/after counts
  and hashes + the `verify` line.

- [ ] **F-40 (R-4 — the census and pin `C-13`; and the QA-owned count re-cuts).**
  **Steps:** read committed `.opencode/scripts/pipeline/KPI_CENSUS.md` (the `families` rows, the
  counts line, the `$CONTAINER` array line) and `.opencode/scripts/test-scripts.ps1`
  (`$CensusArrayContainers` `:5380`, both `$verbs` literals `:5401`/`:5611`, the C-6 counts
  `:5625-5636`, the pin-id regex `:5618`, pin `C-13`); run the harness and quote the `Test-Script`
  result lines for `C-6` and `C-13`; then read the three QA-owned count re-cuts.
  **Expected:** `KPI_CENSUS.md` carries the **14** `families` rows in the flattener's emitted order
  (`families.families[]` + the 13 `population.*` leaves), the counts line reads `families=14 …
  total=159` with `human=8`, and `$CensusArrayContainers` gains `families`; `test-scripts.ps1` adds
  `families` to BOTH `$verbs` literals, extends the C-6 counts with `families=14`/`total=159`, widens
  the pin-id regex to exactly `C-([1-9]|1[0-3])` (a CLOSED enumeration — **never** `[0-9]{1,2}`),
  and ships pin `C-13` asserting (i) ordered set-equality of the derived sequence against the census
  column, (ii) the derived leaf count is **14**, (iii) the frozen key sets of `families[0]` and of
  `families[0].tokens` (**8** keys), (iv) reddening controls (a planted extra key and a planted row
  swap each redden — the C-5 shape at `:5573-5607`); `$human` stays **8** and exactly ONE `RETIRED`
  row (`agent_calls`) survives. **QA-owned in the same landing:** the three count-literal re-cuts
  already rewritten in `.opencode/tests/pipeline-health-measures/` — `smoke.md` S-3,
  `regression.md` R-1 and `functional.md` F-25 now read `families=14 … total=159`.
  **Fails if:** an emitted key has no census row; the derived leaf count != 14; a frozen key set
  mismatches; the regex widens beyond `1[0-3]`; `$human` moves off 8; the `$verbs` list is not
  extended (a green that reads **nothing** — `Get-CensusRows` silently skips an unlisted verb while
  C-6's total stays 145); or a reddening control fails to redden. **Defect world:** the census pin
  passes because the new verb's rows were never parsed.
  **Data:** ST-3 (`KPI_CENSUS.md` + `test-scripts.ps1`); posted verdict quoting the harness totals,
  the `C-6`/`C-13` returned messages and the three re-cut literals.

- [ ] **F-41 (R-5 — the AC5 edges: single-slice, in-flight, unknown id).**
  **Steps:** (a) on the committed driver's `-World one` fixture (the single member 936421,
  `revises:"none"`, no labels; `families-fixture.ps1 -Action Run -World one` with and without
  `-Json`), run both renderings; (b) on the LIVE record
  run `--action families --issue <a live member whose latest phase.started is active and which
  carries no terminal event>` (re-derive the id at test time — the Architect measured `#3587` in
  flight) and read its family's `wall_clock_hrs` right edge against that member's LAST recorded
  event; (c) `--action families --issue <an id with no create-issue event>`.
  **Expected:** (a) the single-slice family renders with `slices: 1`, `sized_slices <= 1`,
  `join`/`family` per the precedence rule, no error, and no time/token figure reading `0`;
  (b) the in-flight family renders and its `wall_clock_hrs` right edge is **that slice's latest
  recorded event** (quote the record's last `ts` for that member and the derived hours); (c) the
  population block prints with `family_rows: 0` and a named absence line naming the reason, exit 0.
  **Fails if:** a single-slice family errors or prints `0` for a time/token figure; the in-flight
  right edge is guessed, dropped, or left `null` while the member's record carries events; the
  unknown id errors or prints a fabricated family. **Defect world:** an in-flight slice is omitted
  from its family, so the family reads one slice short and a null right edge.
  **Data:** ST-1 (the envelope rule), ST-2 (the scope); posted verdict quoting each reading + the
  live member's record lines.

- [ ] **F-42 (R-5 — the validation ladder: every refusal reachable, each on its own input class).**
  **Steps:** run `--token-export <path>` on a verb other than `families` or `close-issue` (e.g. `health`);
  `--action families --issue 3592 --all`; `--action families --token-export
  fixtures/families-export-object.json`; and the absent-path control `--action families
  --token-export <a path that does not exist>`.
  **Expected:** the cross-verb flag is refused **by name** through the allowlist const
  `TOKEN_EXPORT_VERBS: [&str; 2] = ["families", "close-issue"]`; `--issue` with `--all` is refused by name (two
  scopes on one read); the JSON-object export is refused naming the accepted shape (a bare array)
  **and the rest of the report does NOT print**; the absent path is **NOT** an error —
  `population.token_export: "absent"`, tokens `absent`, exit 0 (a supplied-but-wrong artifact is a
  caller error, distinct from "no artifact"). Each refusal's input class passes every EARLIER
  predicate, so no general rule shadows a specific code (G-626).
  **Fails if:** a refusal arm prints the report anyway; the absent path refuses; the object form is
  silently accepted as an empty export; the mutual-exclusion check fires before the named
  `--token-export` refusal on the same command line, shadowing it; or a refusal exits 0.
  **Defect world:** `--token-export` is accepted (and ignored) on `health`, or a wrong-shaped file
  degrades silently to `absent`.
  **Data:** ST-2 (the flags + the guards); posted verdict quoting each refusal's message + exit code,
  plus the absent-path control output.

- [ ] **F-43 (R-1.1/R-2/R-3 documented — the contract is where its readers look).**
  **Steps:** read committed `docs/agentic-pipeline/state-machine.md` (the action table),
  `.opencode/skills/pipeline-state/SKILL.md` (the read table) and
  `.opencode/skills/telemetry-query/SKILL.md` (Recipe 18f); quote each sentence judged.
  **Expected:** `state-machine.md`'s action table carries a `families` row beside the `tokens` row
  (`:133`) naming the verb, both scopes (`--issue` / `--all`), `--json`, `--token-export` and the
  join rule; `SKILL.md`'s read table carries the same row beside `:49`; `telemetry-query/SKILL.md`
  ships **Recipe 18f** — the per-session query (`GROUP BY s.session_id`), the "no `COALESCE` on a
  token sum" rule carried from Recipe 18, and the "pass it to `--token-export`" instruction; Recipe
  17/18/18b are untouched; the `:42` module-map line is NOT extended (recorded, not silently
  skipped).
  **Fails if:** a doc still states the join/export does not exist, Recipe 18f is absent or its query
  lacks the per-session `GROUP BY`, the two action-table rows are missing, or Recipe 17/18/18b was
  edited. **Defect world:** the shipped verb is undocumented where its readers look (G-398).
  **Data:** ST-4 (the three committed docs); posted verdict quoting each committed sentence at the
  tested commit, tagged `[NEW]`/`[RETAINED]`.

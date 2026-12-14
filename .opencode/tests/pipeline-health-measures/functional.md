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

> **Fixtures are committed-helper built, never hand-authored.** Store fixtures come from the
> committed helpers in `.opencode/scripts/test-scripts.ps1:3367-3458` (`New-MockHealthStore` /
> `Add-MockHealthLog` / `New-MockHealthEvent` / `Get-MockHealthTs` / `Invoke-MockHealthStore` /
> `ConvertFrom-MockHealthJson`) under `FREDO_MOCK_STORE`; fixture issue ids are `>= 900000` where
> ids `0`/`633` would be excluded by name. Hidden-dir reads use exact paths or directory listings
> (G-024).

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
  `health=102 metrics-all=9 metrics-issue=10 metrics-by-build=16 human=8 total=145`; 27 new leaf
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

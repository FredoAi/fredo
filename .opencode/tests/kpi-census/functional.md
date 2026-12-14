# kpi-census — Functional

Durable suite for the KPI census and the four corrections/retirement it records (Spec #3400). Each
case is one `- [ ]` item with an observable expected outcome, the control that must make it fail,
and the capsule that ships its fixture.

> **Read this before judging any case.** The plan's single verification-policy declaration lives in
> the `## QA Expert` section of the plan; this file restates no class. The receipt is the **verb's
> own output** and the **harness's own result line** — quote the command and its output verbatim
> into the posted `## Tests Runs`. A pin's word `PASS` alone is not a reading.

> **Row-id note.** Case ids here are new and independent of `.opencode/tests/pipeline-kpis/`. Case
> **F-9** is deliberately numbered after the finding it proves: the `#3365` finding `F-9 ↔ K1-9` in
> `.opencode/tests/pipeline-kpis/functional.md`, whose assertion had no title naming `K1-9`.

> **Population vocabulary.** `75 / 9 / 10 / 16` are leaf-path counts of the four renderings after
> the `agent_calls` retirement; `8` is the human-only printed-figure count; `118` is the table total.
> A `0` prints only for "looked, and the count is zero"; `null` means unestablished/unmeasured;
> `absent` means a component with no events; a read that cannot parse its source REFUSES non-zero.

---

- [ ] **F-1: Every emitted `health` leaf key has a census row.**
  **Steps:** flatten `--action health --json` (objects recurse depth-first in document order; a
  `$CONTAINER` map collapses to one leaf, a `$CONTAINER` array to one `parent[]` leaf) and compare
  the sequence to `KPI_CENSUS.md`'s `health` column, in order.
  **Expected:** ordered set-equal to the executed **75-path** sequence; the harness prints `PASS`
  for `C-1/AC1: every emitted health key has a census row (census-health)` and the run ends
  `Passed:` == `Total:` at ≥ 423 tests. The four maps `by_agent`, `by_phase`,
  `root_cause_mix_on_restarts`, `rework_cause_mix_on_rounds` are ONE row each; `integrity_problems[]`,
  `overdue_blockers[]`, `trunk_bypass.commits[]` are ONE `[]` row each.
  **Fails if:** an emitted path has no census row, a census row has no emitted path, or a nested leaf
  (`little_law.deviation`) is missing — C-1 prints BOTH sequences and names the offending key.
  **World it differs from:** a census authored against a remembered shape misses a key the verb
  actually emits (or keeps one it stopped emitting); the pin's two printed sequences are what makes
  that visible.
  **Data / capsule:** the rich census fixture (ST-5), built with `New-MockHealthStore` /
  `Add-MockHealthLog` / `Add-MockMachineLog` / `New-MockHealthEvent` / `Get-MockHealthTs` /
  `Invoke-MockHealthStore` / `ConvertFrom-MockHealthJson` (`test-scripts.ps1:3367-3458`).

- [ ] **F-2: Every emitted `metrics --all` leaf key has a census row.**
  **Steps:** flatten `--action metrics --all --json` and compare to the `metrics-all` column.
  **Expected:** ordered set-equal to the 9-path sequence `blocked, blocked_denominator, blocked_rate,
  by_agent, by_phase, events, failures, issues, rework`; harness `PASS` for
  `C-2/AC1: every emitted metrics --all key has a census row (census-metrics-all)`.
  **Fails if:** a path is unwitnessed, or a row is filed under the wrong verb.
  **World it differs from:** a census copied from the `health` section leaves `metrics --all`
  partially unwitnessed; the verb-scoped column catches it.
  **Data / capsule:** the same rich fixture (ST-5); note `metrics --all` reads `issues 282` (every
  id in the directory) while `health` reads `280` (fixture ids filtered) — each row states its own
  population.

- [ ] **F-3: Every emitted `metrics --issue` leaf key has a census row, ten after the retirement.**
  **Steps:** flatten `--action metrics --issue <N> --json`.
  **Expected:** ordered set-equal to `ad_hoc_scripts, blocked_count, events, failures, issue,
  phase_durations_min, rework_loops, rework_root_causes, round, transitions[]` (10 paths);
  harness `PASS` for `C-3/AC1: every emitted metrics --issue key has a census row
  (census-metrics-issue)`.
  **Fails if:** the set drifts by one row in either direction — `agent_calls` reappearing is an
  11th path and must red.
  **World it differs from:** the pre-#3400 verb emits 11 paths (with `agent_calls`); a census
  frozen at 11 rows and a verb at 10 red each other.
  **Data / capsule:** rich census fixture (ST-5); `phase_durations_min` and `rework_root_causes` are
  map-valued → ONE row each, `rework_root_causes` is `{}` on a no-rework store and still one row.

- [ ] **F-4: Every emitted by-build leaf key has a census row, segment shape frozen.**
  **Steps:** flatten `--action metrics --by-build --since <base> --json`.
  **Expected:** ordered set-equal to the 16-path sequence
  `population.events, population.excluded[], population.kpis[], population.sources.issue_logs,
  population.sources.machine_ledger, population.stamped, population.unstamped, segments[],
  unstamped.blocked, unstamped.events, unstamped.failure_rate, unstamped.state_machine_calls,
  unstamped.state_machine_failures, window.hours, window.since, window.until`; harness `PASS` for
  `C-4/AC1: every emitted by-build key has a census row, segment shape frozen
  (census-metrics-by-build)`.
  **Fails if:** a leaf moves, or `segments[]` is expanded per segment — it is ONE `[]` row whose
  population names the frozen six-key element `{blocked, build, events, failure_rate,
  state_machine_calls, state_machine_failures}`.
  **World it differs from:** a per-segment expansion makes the row count depend on the fixture's
  segment count, so a census table would silently rot when the store gains a build.
  **Data / capsule:** the rich fixture must carry at least one build-stamped event, and the leg MUST
  pass an explicit `--since` covering the fixture base `2026-01-01T00:00:00+00:00` (ST-5).

- [ ] **F-5: The census table parses and its per-verb counts match the declared counts.**
  **Steps:** parse every `|`-delimited row of `.opencode/scripts/pipeline/KPI_CENSUS.md`.
  **Expected:** the header count line reads
  `health=75 metrics-all=9 metrics-issue=10 metrics-by-build=16 human=8 total=118`; every row has
  exactly 5 cells; cell 1 ∈ {`health`, `metrics-all`, `metrics-issue`, `metrics-by-build`, and their
  four `(human)` arms}; cell 5 ∈ {`PINNED`, `CORRECTED`, `RETIRED`}; each non-`RETIRED` row's
  population cell is non-empty and its pin cell names a real pin id; harness `PASS` for
  `C-6/AC1: the census table parses and its per-verb counts match the declared census counts
  (census-table)`.
  **Fails if:** a row is 4-cell, wrapped across lines, carries a `|` inside a cell, or a `RETIRED`
  row forgets the population it claimed.
  **World it differs from:** a table authored as prose with an extra pipe parses to a different cell
  count and the pin reddens; a hand-counted 119th row breaks the count assertion.
  **Data / capsule:** the committed census file (ST-5), a non-draft artifact.

- [ ] **F-6: The registry pin compares ORDERED sequences and prints both sides on mismatch.**
  **Steps:** run C-1..C-4; on a deliberate mismatch confirm both sequences are printed.
  **Expected:** the pins walk `PSObject.Properties` in document order and assert ordered
  set-equality per verb; a failure names the extra/missing key AND prints the emitted sequence and
  the census key column. The unmutated fixture passes the same comparator.
  **Fails if:** a same-set reorder passes (set membership instead of sequence), or a failure names
  only one side.
  **World it differs from:** a set comparison accepts a reordered census, so a row that moved to a
  wrong position reads green; F-7c's swap proves the comparator is ordered.
  **Data / capsule:** C-1..C-4 on the rich fixture (ST-5); the comparator's discriminating control is
  C-5 (F-7).

- [ ] **F-7: The three mutation controls each redden, and the pin reports all three.**
  **Steps:** (a) inject an extra key into the parsed emitted object in memory; (b) append a bogus
  census row for a key the payload does not emit; (c) swap two adjacent census rows; run the
  comparator after each.
  **Expected:** each leg FAILS and prints both sequences — (a) names the extra emitted key, (b)
  names the missing key, (c) fails on ORDER; the harness prints `PASS` for
  `C-5/AC2: the comparator bites — extra emitted key, lingering census row, swapped rows
  (census-controls)`, where `PASS` means all three legs reddened as required, and the unmutated
  fixture still passes.
  **Fails if:** any control prints green, the pin only asserts "an error was thrown" without naming
  the key, or a refuse-everything comparator is indistinguishable from a correct one.
  **World it differs from:** a comparator that answers "equal" unconditionally is green on every
  mutation; the three legs are the control that proves it can report a difference.
  **Data / capsule:** in-memory mutations of the parsed object and of an in-memory copy of the
  parsed table (never a write-and-restore of product source, G-447); ST-5.

- [ ] **F-8: The census order is derived from an executed run, not hand-authored.**
  **Steps:** re-run the four renderings and flatten them; compare to the census column order;
  read `pipeline/Cargo.toml:17`.
  **Expected:** the census order equals the flatten order of a fresh executed run;
  `serde_json = "1"` with no `preserve_order` means per-level order is alphabetic by construction,
  so the order is re-derivable by anyone.
  **Fails if:** the row order matches only because someone sorted it by hand, or a new key is
  inserted at a hand-chosen position.
  **World it differs from:** adding `preserve_order` would change emitted order and redden C-1 while
  the census still read correctly — R-15 pins `Cargo.toml` unchanged so that cannot happen silently.
  **Data / capsule:** C-1..C-4 on the rich fixture + the committed `pipeline/Cargo.toml` (ST-5).

- [ ] **F-9: The K1-9 coverage-limit assertion runs under a title that NAMES `K1-9`.**
  **Steps:** read the `Test-Script` title at `test-scripts.ps1:4179`; confirm the three disclosure
  assertions at `:4213-4215` (`silent no-op`, `outcome RECORD`, `errs LOW`) still run under it; read
  the census row for that human-only line.
  **Expected:** the title contains the literal token `K1-9`
  (`K1-1/K1-2/K1-9: tool-call accuracy states its population in both renderings (k1-present)`), the
  harness prints that title as `PASS`, and the census row cites `C-12`.
  **Fails if:** the assertions run under a title naming only K1-1/K1-2, or the census cites a pin id
  no title carries.
  **World it differs from:** on the pre-change tree NO `Test-Script` title contains `K1-9` although
  the disclosure is asserted at `:4213-4215` — a reader mapping `F-9 ↔ K1-9` finds no named pin.
  **Data / capsule:** the existing `k1-present` fixture store (`test-scripts.ps1:4180`), reused; the
  one-token rename is ST-5 (C-12).

- [ ] **F-10: `First-pass rate` states ONE population (present arm).**
  **Steps:** on a 3-spec fixture where `passed_issues != spec_issues.len()` (2 passing — one
  reworked — and 1 open), read the human line and the JSON from the SAME run.
  **Expected:** the line equals
  `First-pass rate: {pct}% ({n}/{spec_issues} specs passed with zero rework)` where
  `{pct} == round(first_pass_rate*100, 0)` and the fraction's denominator token equals the JSON
  `spec_issues`; `pass_k.p == first_pass_rate`. Harness `PASS` for
  `C-7/AC3a: First-pass rate states ONE population (firstpass-one-population)`.
  **Fails if:** the denominator token ≠ `spec_issues` (the defect world reads `134/257`-shaped), or
  the percentage stops deriving from `first_pass_rate`.
  **World it differs from:** the corrected line compares two populations, so on a fixture where
  `passed_issues != spec_issues.len()` the fraction carries a different denominator than the JSON.
  **Data / capsule:** the first-pass fixture (ST-1, C-7); the fixture MUST have the two counts
  differ or the control is undetectable. The swapped-denominator mutation must redden; restore
  green.

- [ ] **F-11: The no-spec population arm says what an empty population means.**
  **Steps:** run `--action health` and `--action health --json` on a store with no `create-issue`.
  **Expected:** the human line reads `First-pass rate: (no specs yet)`; `first_pass_rate` is `null`;
  `pass_k.p` is `null`.
  **Fails if:** the empty arm prints `0%`, a `0/0`-shaped fraction, or a stale `passing issues`
  wording.
  **World it differs from:** F-10's present-arm fixture prints the percentage line and never this
  one; the two expected values DIFFER (G-597 branch pair).
  **Data / capsule:** the no-spec-population fixture (ST-1, C-7).

- [ ] **F-12: `Throughput` wall-clock takes its span over the spec ARRIVAL window (≥2 specs);
  Little's Law's `computed_wip` is recomputed from the pipeline-active rate.**
  **Steps:** on the 3 staggered-arrival C-8 fixture (re-derived by #3452 ST-3 to carry ≥2 completed
  specs — the verdict floor), read `throughput_per_hr`, `throughput_specs`,
  `throughput_window_hrs`, `throughput_state`, `throughput_pipeline_active_per_hr`,
  `little_law.rate_per_hr`, `little_law.avg_cycle_hrs` and `little_law.computed_wip`; then add a
  4th spec arriving 100 h later and re-read.
  **Expected:** `throughput_per_hr == n / max((last_arrival − first_arrival)/3600, 1.0)`
  (`throughput_window_hrs` is the divisor actually used; `throughput_state = "present"` at ≥2
  arrivals) and `little_law.computed_wip == little_law.rate_per_hr × little_law.avg_cycle_hrs`
  with `little_law.rate_per_hr == throughput_pipeline_active_per_hr` (the pipeline-active rate over
  the union of completed specs' planning → terminal intervals) and
  `little_law.measured == (completed_specs >= 2)`; harness `PASS` for the re-cut
  `C-8/AC3b: Throughput's span is the spec arrival window; a non-spec log cannot move it
  (throughput-window)`, whose wall legs keep `throughput_per_hr`; adding the 4th spec MOVES
  `throughput_per_hr`.
  **Fails if:** the wall figure is unchanged by the 4th spec (a vacuous row) or equals the
  all-events-span reading, or `computed_wip` equals `throughput_per_hr × avg_cycle_hrs` instead of
  `rate_per_hr × avg_cycle_hrs` on a fixture where the wall and active rates differ.
  **World it differs from:** the pre-#3400 defect computes over `all` events, including fixture
  logs; the pre-#3452 Little's Law multiplied the wall-clock throughput (INCLUDES awaiting-operator)
  by the planning→terminal cycle (EXCLUDES it) — a mixed-gate product that moved `computed_wip`,
  `deviation` and `verdict`. The corrected figures are pure folds of spec-event intervals.
  **Data / capsule:** the re-cut C-8 fixture A (+ the `+100 h` control leg) with ≥2 completed specs
  — #3452 ST-3 builds the fixture and rewrites the pin assertions.

- [ ] **F-13: A non-spec fixture log cannot move `Throughput` or the pipeline-active figures.**
  **Steps:** fixture B = the re-cut C-8 fixture A + a `633.jsonl` log carrying events at ±1000 h;
  read both.
  **Expected:** `throughput_per_hr` (wall-clock, spec arrival window) AND
  `throughput_pipeline_active_per_hr` / `throughput_pipeline_active_window_hrs` /
  `little_law.rate_per_hr` / `little_law.computed_wip` are byte-identical between A and B — all
  are folds of spec events only.
  **Fails if:** any of those values moves (the defect world takes min/max over `all` events, `633`
  included).
  **World it differs from:** the defect's span is widened by the 633 events and its throughput falls;
  the corrected figures are unchanged.
  **Data / capsule:** re-cut fixture A + fixture B (#3452 ST-3, C-8); the 633 events must sit
  outside A's window so an all-events span would measurably move.

- [ ] **F-14: Fewer than 2 specs is UNMEASURED, never 0 — and the Little's Law verdict floor is 2
  completed specs.**
  **Steps:** run `--action health` and `--action health --json` on a 1-spec (or empty-spec) store
  (the `tp-one` fixture 9810: one completed spec).
  **Expected:** `throughput_per_hr` is `null`, `throughput_window_hrs` is `null`,
  `throughput_state` is `"unestablished"`, `throughput_specs` is the arrival count (1 on tp-one);
  the human line reads
  `Throughput (wall-clock, includes awaiting-operator): unmeasured (fewer than 2 specs — no arrival window) — {THROUGHPUT_WALL_MEANING} [record: .opencode/state/issues/*.jsonl]`;
  `little_law.measured` is `false` and `little_law.computed_wip` is `null` on 1 completed spec
  (the verdict floor) while `rate_per_hr` / `rate_window_hrs` / `avg_cycle_hrs` remain measured
  and the human Little's Law line is the one-completed literal
  `Little's Law: WIP={wip} computed=n/a (insufficient completed data — 1 completed spec; a verdict needs at least 2 completed specs) [record: .opencode/state/issues/*.jsonl]`;
  harness `PASS` for the re-cut C-9 `<2`-spec leg.
  **Fails if:** the figure reads `0`/`0.0`, or the human line prints `0.000 issues/hr`, or
  `measured` is true / `computed_wip` is non-null at one completed spec.
  **World it differs from:** F-12's ≥2-spec fixture prints
  `Throughput (wall-clock, includes awaiting-operator): {:.3} issues/hr ({specs} specs over
  {window_hrs:.1}h arrival window — ...)` and a measured Little's Law verdict; the frozen
  `improvement` copy keeps `0.0` at `improvement.rs:128`, so the two arms are deliberately
  distinguishable and the census records the divergence.
  **Data / capsule:** the `<2`-spec fixture (`tp-one` 9810; #3452 ST-3 re-cuts the C-9 legs).

- [ ] **F-15: `Events by agent:` / `Events by phase:` state EVENT counts over the spec population.**
  **Steps:** on a fixture with 2 actors / 2 phases plus a `633.jsonl` non-spec log, read both human
  renderings and both JSON maps.
  **Expected:** both renderings print the exact labels `Events by agent:` / `Events by phase:`; the
  JSON keys are still `by_agent` / `by_phase`; `sum(by_agent) == sum(by_phase) ==` the fixture's
  spec-event count; harness `PASS` for `C-10/AC3c: Events by agent/phase state event counts and sum
  to the spec-event population (by-agent-labels)`.
  **Fails if:** `Calls by` appears in either rendering, or a sum ≠ the spec-event count.
  **World it differs from:** `sum(by_agent)` must NOT equal `events` (`all.len()`), so a reader
  counting every event (or every issue) reddens; a label that still says `Calls` reddens on text.
  **Data / capsule:** the 2-actor / 2-phase fixture + `633.jsonl` (ST-3, C-10); the fixture must make
  spec-event count ≠ all-event count or the control is vacuous.

- [ ] **F-16: `agent_calls` is RETIRED, not relabelled.**
  **Steps:** run `--action metrics --issue <N> --json` and the human rendering; read the census row.
  **Expected:** no `agent_calls` property in the JSON; the human output matches neither `Agent
  calls` nor `agent_calls`; the census row's disposition is `RETIRED` and its population names what
  it wrongly claimed (`state_machine.call`, one append per context read) plus the rejected
  `context_reads` relabel and its reason; harness `PASS` (C-11).
  **Fails if:** either spelling appears, or the census row says `PINNED`/`CORRECTED`.
  **World it differs from:** on the pre-change tree the key and the line both exist and C-11 fails.
  **Data / capsule:** the inverted `Per-issue metrics` pin (ST-4, C-11) + the census `RETIRED` row
  (ST-5).

- [ ] **F-17: The inverted pin bites, and its positive leg keeps it honest.**
  **Steps:** read the pin body; then (mutation control) re-add `"agent_calls": calls` at
  `metrics.rs:86`, rebuild, re-run the harness; restore, rebuild, re-run.
  **Expected:** the pin asserts absence over BOTH renderings AND still asserts a positive leg — the
  same rendering prints `Round:` and a phase-durations block, so it cannot pass because the verb
  failed. Under the mutation the pin FAILS naming the key; after restore+rebuild it passes.
  **Fails if:** the pin stays green under the mutation, passes on an empty/failed rendering, or the
  restore is not followed by a real rebuild.
  **World it differs from:** a deleted pin is invisible; an inverted one that lost its positive leg
  passes on a broken verb; the mutation is the discriminating leg.
  **Data / capsule:** the pin body (ST-4, C-11) + the mutation lever; the mutation result is recorded
  in the posted `## Developer ST-4 — verification` comment (non-draft).

- [ ] **F-18: The machine skill's key list is corrected in the same commit.**
  **Steps:** read `.opencode/skills/retro-analysis/SKILL.md:22`; search that file for the retired
  spelling; run the same search over the archived prose as a control.
  **Expected:** the per-issue key list names `phase_durations_min`, `rework_loops`, `blocked_count`,
  `transitions` and does NOT name `agent_calls`; `rg -c agent_calls .opencode/skills/retro-analysis/SKILL.md`
  prints no match (exit 1); the control `rg -c "Agent calls" docs/archive/browser-extension` is
  non-empty.
  **Fails if:** the line still names the retired key, or the control is empty (a vacuous search).
  **World it differs from:** the pre-change line names `agent_calls`; a repo-wide absence claim is
  contradicted by archived English prose, so the search is scoped and the control proves it runs.
  **Data / capsule:** the committed skill file + the archived docs (ST-4).

- [ ] **F-19: The two Throughput copies agree at read time (≥2 specs).**
  **Steps:** on a 2+ spec fixture, read `health --json .throughput_per_hr` and the SAME store's
  `improvement --json .raw.throughput_per_hr`.
  **Expected:** the two doubles are bit-equal; harness `PASS` for
  `C-9/AC3b/AC5: the health and improvement Throughput copies are bit-equal on a 2+ spec record
  (throughput-copies-agree)`.
  **Fails if:** they differ by any ULP, or `improvement.rs` was edited instead of `health.rs`.
  **World it differs from:** today's tree FAILS
  (`0.09397179569134434` vs `0.09402890167327851`), so the pin is a real assertion, not a tautology.
  **Data / capsule:** one fixture store, both verbs (ST-2, C-9).

- [ ] **F-20: The census invents nothing.**
  **Steps:** count the disposition column; read the emitted keys; run the two existing
  `rework_per_10_points` absence pins.
  **Expected:** exactly ONE `RETIRED` row (`agent_calls`); no KPI added; `rework_per_10_points`
  absent from every rendering and has no census row; `test-scripts.ps1:3330` and `:4138` are
  byte-identical and green; `--action help`'s action census unchanged.
  **Fails if:** the disposition column has ≠ 1 `RETIRED`, a `rework_per_10_points` row exists, or a
  new KPI is added.
  **World it differs from:** a retirement that "relabels" or a census that invents a row for a
  retired value each reads as a second invention; the counts and the two pins are the control.
  **Data / capsule:** C-6 counts (ST-5) + the two pre-existing pins.

- [ ] **F-21: `pass_k.p` NULL branch — an empty population has no `p`.**
  **Steps:** on a store with an event but no `create-issue`, read `health --json` and the human line.
  **Expected:** `pass_k.p` is `null`, `pass_k.value` is `null`, `pass_k.state` is `unestablished`,
  human `Pass^3: unmeasured (p unmeasured, k=3)`; the census records `pass_k.p` (population: the spec
  population) and `pass_k.state` (population: the VALUE's state, ambiguous alone by design) with
  `K2-5/K2-6` as the pin; harness `PASS` for
  `K2-5/K2-6: the empty and nothing-passed arms are distinguishable`.
  **Fails if:** `p` is `0.0` on the empty population.
  **World it differs from:** F-22's nothing-passed fixture reads a measured `0.0` at the same key —
  the two branches must not collapse.
  **Data / capsule:** the empty-population store from the `K2-5/K2-6` pin (`test-scripts.ps1:4732-4745`).

- [ ] **F-22: `pass_k.p` 0.0 branch — nothing passed is a MEASURED zero.**
  **Steps:** on a store with `create-issue` events and no first-pass spec, read `health --json` and
  the human line.
  **Expected:** `pass_k.p` is a measured `0.0`, `pass_k.value` is `null`, human
  `Pass^3: unmeasured (p=0.0%, k=3)`.
  **Fails if:** `p` is null here, or `value` reads `0.0` (never 0).
  **World it differs from:** F-21's empty population reads `p unmeasured` / `null`; a single shared
  "unmeasured" arm would be indistinguishable and the census's stated discriminator would be false.
  **Data / capsule:** the nothing-passed store from `K2-5/K2-6` (`test-scripts.ps1:4747-4759`); no
  new emitted key is added for this branch (AC5 forbids a new KPI).

- [ ] **F-23: The census is restated in `## Final Status`.**
  **Steps:** at the close gate, read the POSTED `## Final Status` comment; compare its census
  sentence to `KPI_CENSUS.md`.
  **Expected:** the Final Status restates `health=75 metrics-all=9 metrics-issue=10
  metrics-by-build=16 human=8 total=118` and the exactly-one-`RETIRED` fact.
  **Fails if:** the Final Status omits or contradicts the counts.
  **World it differs from:** a plan whose census is a transient planning artifact leaves the closing
  record silent; the restatement is the durable operator-facing claim.
  **Data / capsule:** the posted `## Final Status` (non-draft) + C-6's counts. **Channel note:** the
  Tester cannot read a comment produced after testing — the testing verdict records this row
  `UNVERIFIED (artifact not yet producible)` and the Auditor verifies it at close. Recorded here so
  the clause has an owner and a reading, not silently dropped.

# kpi-census — Regression

The "must not change" baseline for Spec #3400. Each case asserts a surface this slice can break. Row
ids here are **regression** ids (`R-<n>`) and are independent of the plan's requirement ids.

> **Reading rule.** The plan's single verification-policy declaration lives in the `## QA Expert`
> section of the plan; this file restates no class. An "unchanged" claim is bound to a reading of the
> named artifact with a **command control** — the same command over a path the change DOES touch must
> print a non-empty reading. A non-change proof whose control also reads empty is not a proof.

> **Cross-suite note.** `.opencode/tests/pipeline-kpis/` covers the four KPIs (#3365). Its
> regression rows R-2/R-3/R-4/R-7/R-8/R-17/R-18 and smoke S-6 were re-cut by this spec's ST-4; run
> that suite alongside this one. `functional.md:9` and `exploratory.md:7` there are scope notes that
> name this spec as the owner and stay true.

## The pre-existing read surface that must keep working

- [ ] **R-1: The harness baseline holds.**
      `powershell -File .opencode/scripts/test-scripts.ps1` exits 0, `Passed:` equals `Total:`, there
      is no `Failed:` line, and the total is **≥ 423** (the measured baseline; the count may only
      grow).
      **Fails if:** the total drops below 423, `Passed:` < `Total:`, or a `Failed:` line appears.
      **World it differs from:** a new pin that edits an existing one, or a census pin that reddens a
      correct tree, shows up as a drop or a failure here.

- [ ] **R-2: The eight pre-existing health / Little's Law pins stay green; the two band fixtures are
      RE-DERIVED by #3452 ST-3 (≥2 completed specs + the pipeline-active rate), never relaxed.**
      The eight titles print `PASS`:
      `health report exposes first-pass rate and guard fires`,
      `health separates block actions from guard refusals (spec hygiene)`,
      `health WIP is the in-flight population, not the tracked total`,
      `health cycle is planning->done and queue wait is backlog alone`,
      `health blocked count carries its denominator and rate`,
      `Little's Law reports INCONSISTENT outside the band`,
      `Little's Law reports CONSISTENT inside the band`,
      `health retires the story-point-normalised rework intensity`.
      On the re-derived band fixtures the pin bodies assert the corrected identities with ≥2
      completed specs: `computed_wip == little_law.rate_per_hr * little_law.avg_cycle_hrs` where
      `rate_per_hr == throughput_pipeline_active_per_hr` (the union of completed specs' planning ->
      terminal intervals; awaiting-operator excluded), `deviation == |computed_wip - wip|`,
      `tolerance == max(0.25 * wip, 1.0)` (`BAND = 0.25`, `FLOOR_ITEMS = 1.0` unchanged),
      `measured == (completed_specs >= 2)`, consequence verdict CONSISTENT iff
      `deviation <= tolerance` — the old wall-rate values (computed 6.0/4.0, deviation 5.0/0.0) are
      replaced, never kept beside the re-derived ones.
      **Fails if:** a title disappears, a verdict flips, a band constant is relaxed to keep a
      reading green, or a fixture keeps the old wall-rate expectation.
      **World it differs from:** the pre-#3400 fixture created every spec at hour 0 (span collapses
      to the 1 h floor) and the pre-#3452 fixture carried one completed spec and fed `computed_wip`
      from the wall-clock `throughput_per_hr` (a mixed-gate product); #3452 re-derives both
      fixtures to ≥2 completed specs with spec-interval-derived active rate and hand-derived
      expectation values inside the pin bodies.
      **Data / capsule:** the two pin bodies in `test-scripts.ps1` (pin titles above), re-derived by
      #3452 ST-3.

- [ ] **R-3: `by_agent` / `by_phase` keys, member order and values are unchanged.**
      On the F-15 fixture, both JSON maps carry the same member names and per-actor / per-phase event
      counts as a hand-derived count from the fixture; the key names are still `by_agent` /
      `by_phase`.
      **Fails if:** a key is renamed, a member is dropped, or a count moves.
      **World it differs from:** the label change is text-only; a reader that also changed the
      population (e.g. counted calls instead of events) would move a member value.
      **Data / capsule:** C-10's executed JSON (ST-3).

- [ ] **R-4: The first-pass JSON keys are unchanged and `pass_k.p` still reads `first_pass_rate`.**
      `first_pass_rate`, `first_pass_of_passed`, `passed_issues` keep their names and their own
      individually-correct computations; `pass_k.p == first_pass_rate` exactly.
      **Fails if:** a key is renamed, or `pass_k.p` drifts from `first_pass_rate`.
      **World it differs from:** ST-1 changes only the human line's fraction denominator; a
      correction that also changed the JSON float would move the coupled `pass_k.p` and redden the
      existing pin at `test-scripts.ps1:4684`.
      **Data / capsule:** F-10's JSON + the `:4684` pin.

- [ ] **R-5: The non-rate Little's Law fields are unchanged; the rate input, verdict floor and
      additive keys are the defined changes (#3452).**
      `little_law.band` (0.25), `floor_items` (1.0), `cycle_definition` (`planning_to_done`),
      `cycle_note`, `queue_wait_hrs`, `queue_wait_specs`, `avg_cycle_hrs`, `completed_specs`,
      `wip`, and `tolerance = max(0.25 × WIP, 1.0)` keep their names and semantics; the corrected
      surface is: `computed_wip == rate_per_hr * avg_cycle_hrs` (null when `measured` is false),
      `deviation == |computed_wip - wip|` (null when unmeasured), `verdict` recomputed from the
      same inputs, `measured == (completed_specs >= 2)` (the verdict floor), and additive keys
      `in_flight` (array of `{issue, phase}`, `wip == in_flight.length`, sorted ascending numeric
      issue id), `rate_per_hr` (`== throughput_pipeline_active_per_hr`), `rate_window_hrs`
      (`== throughput_pipeline_active_window_hrs`), `rate_population` (`== completed_specs`),
      `cycle_window` (`"planning -> terminal"`), `source` and the `cycle_meaning` / `rate_meaning` /
      `wip_meaning` literals. The awaiting-operator measure is the same vector as queue wait:
      `awaiting_operator.hrs == little_law.queue_wait_hrs` and
      `awaiting_operator.measured_specs == little_law.queue_wait_specs`.
      **Fails if:** a constant moves (band/floor/tolerance formula), a listed unchanged field moves
      or is dropped, or an identity above fails on any record.
      **World it differs from:** #3452 corrects the rate INPUT (pipeline-active instead of
      wall-clock) and the `measured` floor; relaxing `BAND` or the tolerance formula would be the
      tempting shortcut and reddens here.
      **Data / capsule:** the re-derived band fixtures' JSON and the #3452 ST-3 identity pin.

- [ ] **R-6: `spec_rework_total` is still the alias of `rework_total`.**
      Both keys are emitted and read equal (247 = 247 on the live record today).
      **Fails if:** one is removed or they diverge.
      **World it differs from:** the `improvement` copy is separately recorded (R-8); this row is the
      `health` pair only, so removing one would break a consumer while the other still reads.
      **Data / capsule:** F-1's executed JSON.

- [ ] **R-7: `rework_per_10_points` stays absent.**
      No rendering carries the key; `test-scripts.ps1:3330` and `:4138` are byte-identical and green;
      the census has no row for it.
      **Fails if:** the key returns or a pin is edited.
      **World it differs from:** AC5 forbids re-adding it and the census forbids inventing a row for
      a value nobody emits; both are checked.
      **Data / capsule:** the two existing pins + C-6.

- [ ] **R-8: The `improvement` copies are recorded, not edited.**
      `git diff --name-only origin/main...HEAD -- .opencode/scripts/pipeline/src/commands/improvement.rs`
      is EMPTY, with the command control
      `... -- .opencode/scripts/pipeline/src/commands/health.rs` printing a NON-EMPTY list; the
      census records `raw.spec_rework_total` / `raw.throughput_per_hr` with a disposition (outside
      the registry boundary).
      **Fails if:** `improvement.rs` is in the diff, or the census omits the copies.
      **World it differs from:** editing `improvement.rs` to match `health` would satisfy the
      equality by weakening one producer instead of correcting the other (G-546).
      **Data / capsule:** the diff pair + the census rows (ST-2 / ST-5).

## Read-only and shape discipline

- [ ] **R-9: The reads are READ-ONLY.**
      After `health`, `metrics --all`, `metrics --issue` and `metrics --by-build` are each executed,
      `--action verify` prints `INTEGRITY: OK — record is append-only and unmodified` and exits 0,
      and the record's total event count is IDENTICAL before and after the four reads (quote the
      non-zero count).
      **Fails if:** the count moves or `verify` flags.
      **World it differs from:** a census pin that seeds state through a write, or a read that
      appends a `state_machine.call`, moves the count; a zero-population reading is a failed
      instrument, not a PASS (G-469).
      **Data / capsule:** the live record + the four verbs.

- [ ] **R-10: No new emit site and no new action.**
      The spec diff adds no `append_event` / `append_event_attrs` / `append_machine_event` call and
      no new `event_name` literal; `--action help`'s action census is set-equal to the same run on
      `origin/main`.
      **Fails if:** an emit site or an action is added.
      **World it differs from:** `state_machine.call` stays on neither side of K1
      (`kpi.rs:59`, `:728-734`); a retirement that moved it would change K1's population while every
      KPI pin stayed green.
      **Data / capsule:** the diff + the two `--action help` runs.

- [ ] **R-11: No new script and no permission change.**
      No new `.ps1` file appears under `.opencode/scripts/` in the diff, and `opencode.json` is
      byte-identical to `origin/main`; control: `.opencode/scripts/test-scripts.ps1` IS in the diff
      (non-empty).
      **Fails if:** a new script file exists or a permission/agent block changes.
      **World it differs from:** a new `.ps1` would need a `$scripts` census entry and a permission
      grant the plan explicitly avoids; `opencode.json` is human-owned.
      **Data / capsule:** `git diff --name-status origin/main...HEAD -- .opencode/scripts/` and
      `git diff -- opencode.json` (empty).

- [ ] **R-12: The by-build absence check still BITES.**
      `--action metrics --by-build` prints no aggregate `Calls by` and no `Events by agent:` label
      (it is a per-segment block), and the forbidden list at `test-scripts.ps1:3710` names BOTH
      `Calls by` and `Events by agent:` so the check cannot go vacuous.
      **Fails if:** the token list lost either spelling, or the block gained an aggregate label.
      **World it differs from:** retiring the labels without re-cutting the list turns a biting
      absence check into a green that matches nothing.
      **Data / capsule:** the pin body + the by-build human output (ST-3).

- [ ] **R-13: The by-build shape is frozen.**
      `--by-build --json` carries exactly the 16 leaf paths of F-4; `population.excluded[]` and
      `population.kpis[]` are one `[]` row each; a segment with `state_machine_calls == 0` prints
      `insufficient` (human) / `null` (JSON), never `0`.
      **Fails if:** a leaf moves, or a zero-call segment reads `0`.
      **World it differs from:** a zero-call segment printed as `0` is the synthesised-number defect;
      `unstamped` is a separate bucket, never a segment, and segments + bucket must sum to the
      population.
      **Data / capsule:** F-4's run + the zero-call segment fixture (ST-5).

- [ ] **R-14: The empty-store arm is unchanged.**
      On a store with no `*.jsonl`, `--action health` prints `No metrics recorded yet.` and exits 0 —
      not a report of zeros, not a refusal.
      **Fails if:** it prints zeros or refuses.
      **World it differs from:** a throughput denominator of zero must not divide; the shipped arm
      says what an empty store means.
      **Data / capsule:** an empty store.

- [ ] **R-15: No product churn and no new dependency.**
      `git diff --name-only origin/main...HEAD -- apps/` is EMPTY, with the control
      `... -- .opencode/scripts/pipeline/src/` NON-EMPTY; `.opencode/scripts/pipeline/Cargo.toml` is
      unchanged (no new dependency, no `preserve_order`).
      **Fails if:** `apps/` is touched or `Cargo.toml` is edited.
      **World it differs from:** `preserve_order` would silently invalidate F-8's derived census
      order; a new dependency would change the crate's build contract.
      **Data / capsule:** the diff pair + the `Cargo.toml` diff.

- [ ] **R-16: The sibling `pipeline-kpis` suite is re-cut on the same tree.**
      The re-cuts in the plan's "Re-cut rows for `.opencode/tests/pipeline-kpis/**`" subsection are
      landed by ST-4, so no row in `.opencode/tests/pipeline-kpis/{smoke,regression}.md` asserts the
      PRESENCE of `agent_calls` / `Agent calls:` or the old `Calls by …` labels; a search over that
      suite finds the retired spellings only inside absence/negative rows and the scope notes.
      **Fails if:** a presence row survives — the suite would then contradict the product on the same
      tree where C-11 goes green.
      **World it differs from:** a durable row left asserting the retired presence reddens on a
      correct tree (or, worse, is read as the contract by a later tester who re-adds the key).
      **Data / capsule:** the two files' diff (ST-4).

## Overlapping prior suites (run these too when the surface is touched)

- `.opencode/tests/pipeline-kpis/` — the four KPIs (#3365); its regression rows overlap `health` and
  `metrics --issue` and were re-cut by this spec (R-16). Run it alongside.
- `.opencode/tests/pipeline-hygiene/` — the machine's action surface, `--action help` baselines,
  `INTEGRITY`, and the frozen emitted-token shapes. Any change to `commands/*` overlaps it.
- `.opencode/tests/pipeline-token-attribution/` — the sibling read verb (`tokens`) added by #3361;
  it asserts its own `--action help` census and read-only discipline.
- `.opencode/tests/ci-pipeline/` and `.opencode/tests/pipeline/` — the harness's own contract; a new
  pin block changes the harness's total count.

# pipeline-kpis — Regression

The "must not change" baseline for Spec #3365 (**AC1–AC4 only**, post-split 2026-12-11). Each case
asserts a surface this slice does **not** build but can break. Row ids here are **regression** ids
(`R-<n>`) and are independent of the plan's requirement ids (`R-1`..`R-4`).

> **Scope guard, read first.** The KPI census, the registry pin, the three live-example corrections
> (`First-pass rate`'s parenthetical, `Throughput`'s time span, the `Calls by …` labels) and the
> `agent_calls` retirement were split out to **follow-up #3400 and have now LANDED** (spec #3400).
> This suite therefore asserts the POST-#3400 surface: the retired key absent (R-17), the corrected
> labels present (R-2), the corrected figures with their own pins (R-3, R-4). The census suite
> `.opencode/tests/kpi-census/` owns the emitted-key registry comparison; run it alongside this one.

> Every "unchanged" claim is bound as an **empty diff over a named path with a command control** —
> the same command over a path the change DOES touch must print a non-empty reading. A non-change
> proof whose control also reads empty is not a proof.

## The pre-existing read surface that must stay byte-identical (owner: ST-1..ST-6)

- [ ] **R-1: The eight health / Little's-Law pins stay green (titles preserved; the two band
      fixture bodies are re-derived by #3452).**
      `powershell -File .opencode/scripts/test-scripts.ps1` prints `PASS` for
      `health report exposes first-pass rate and guard fires`,
      `health separates block actions from guard refusals (spec hygiene)`,
      `health WIP is the in-flight population, not the tracked total`,
      `health cycle is planning->done and queue wait is backlog alone`,
      `health blocked count carries its denominator and rate`,
      `Little's Law reports INCONSISTENT outside the band`,
      `Little's Law reports CONSISTENT inside the band` and
      `health retires the story-point-normalised rework intensity`.
      The #3365 slice corrected no existing figure; #3452 re-derives the two band fixtures (≥2
      completed specs, `computed_wip` from the pipeline-active rate, band/floor unchanged) and keeps
      all eight titles. A red one means a shared computation broke (e.g. a percentile helper reused
      by `little_law` or a changed fixture expectation).

- [ ] **R-2: `by_agent` / `by_phase` keep their NAMES; the labels state the EVENT population.**
      `--action health --json` and `--action metrics --all --json` carry the keys `by_agent` and
      `by_phase`, and the human lines read `Events by agent:` / `Events by phase:` — the counts are
      EVENTS, not calls (`test-scripts.ps1` C-10; `health.rs:445/447`, `metrics.rs:186/188` under
      #3400). **Reddens when:** a label reverts to `Calls by …`, or a JSON key is renamed — every
      consumer of the report reads those two key names.

- [ ] **R-3: `First-pass rate` states ONE population.** The human line reads
      `First-pass rate: {pct}% ({n}/{spec_issues} specs passed with zero rework)` — the percentage
      and the fraction over the SAME `spec_issues.len()` (`commands/health.rs:378-379` under
      #3400). **Reddens when:** the fraction's denominator is `passed_issues` again (the pre-#3400
      `134/257`-shaped line), or the percentage stops deriving from `first_pass_rate`.

- [ ] **R-4: `Throughput` wall-clock takes its span over the spec population's arrival events;
      Little's Law is recomputed from the pipeline-active rate (#3452).** The JSON
      `throughput_per_hr` is `Option<f64>` derived from the first event of the earliest spec to the
      first event of the last-arriving spec (`commands/health.rs` under #3400), so a non-spec
      fixture log cannot move it; it is printed as
      `Throughput (wall-clock, includes awaiting-operator): ...` beside
      `Throughput (pipeline-active, excludes awaiting-operator): ...` (completed specs / union of
      the completed specs' planning -> terminal intervals), with `throughput_specs`,
      `throughput_window_hrs`, `throughput_state`, `throughput_meaning`, `throughput_source`.
      `little_law.rate_per_hr == throughput_pipeline_active_per_hr`, and `computed_wip` /
      `deviation` / `verdict` are re-derived from that pipeline-active rate and `avg_cycle_hrs`
      (`computed_wip = rate_per_hr * avg_cycle_hrs`; `measured = (completed_specs >= 2)`; band
      `0.25`, floor `1.0` UNCHANGED).
      **Reddens when:** the wall span is taken over `all` events again (the pre-#3400 defect), a
      band constant is relaxed, `computed_wip` is fed from the wall-clock `throughput_per_hr`
      (the pre-#3452 defect), or the unlabelled `Throughput:` line returns.

- [ ] **R-5: `rework_per_10_points` stays absent.** `--action health --json` carries no such key
      (retired by #3360; pinned absent at `test-scripts.ps1:3330`, `:4138`). No new pin may
      reintroduce it.

- [ ] **R-6: `spec_rework_total` stays a byte-identical alias of `rework_total`.** Both are computed
      from the same expression (`commands/health.rs:62` vs `:72`) and read equal today; this spec
      changes neither. A change to one and not the other is the duplicate-population defect this
      spec's census sibling removes.

- [ ] **R-7: `first_pass_rate` (the JSON float) is unchanged, and `pass_k.p` still reads it.**
      `first_pass_rate` remains `first_pass_issues / spec_issues.len()` and `pass_k.p` equals it
      exactly (`commands/kpi.rs:392`; pinned at `test-scripts.ps1:4684`). **Reddens when:** the
      correction changes the JSON float or the coupled `pass_k.p` — the denominator fix is
      human-line only.

- [ ] **R-8: The `improvement` copies are untouched and pinned EQUAL.** `--action improvement --json`
      still re-emits `raw.spec_rework_total` and `raw.throughput_per_hr` from
      `commands/improvement.rs:193`, which this spec does NOT edit, and on a 2+ spec record
      `raw.throughput_per_hr` is bit-equal to `health --json .throughput_per_hr`
      (`test-scripts.ps1` C-9). **Reddens when:** `improvement.rs` is edited, or the two copies
      disagree on a 2+ spec record (they disagreed before #3400: `0.09397179569134434` vs
      `0.09402890167327851`).

- [ ] **R-9: The empty store still says what an empty store means.** On a store with no `*.jsonl`,
      `--action health` prints `No metrics recorded yet.` — not a report of zeros, and not a
      refusal. A KPI implementation that divides by zero here has broken the shipped arm.

- [ ] **R-10: `metrics --all` / `metrics --by-build` keep their shapes.** The aggregate leaves and
      the by-build leaves are unchanged in name and meaning; this spec adds no KPI to `metrics` (the
      four KPIs are `health`-only, so a second copy of one aggregation is exactly the defect class
      this spec exists to avoid).

## Surfaces this slice must not touch (owner: ST-1..ST-4)

- [ ] **R-11: No product-tree churn.** `git diff --name-only origin/main...HEAD -- apps/` is empty,
      with the command control `git diff --name-only origin/main...HEAD --
      .opencode/scripts/pipeline/src/` printing a **non-empty** list.

- [ ] **R-12: No new dependency.** `.opencode/scripts/pipeline/Cargo.toml` is unchanged (the crate
      stays dependency-free — the percentile is hand-rolled nearest-rank, not a statistics crate),
      with the same control.

- [ ] **R-13: No new emit site.** `git diff origin/main...HEAD -- .opencode/scripts/pipeline/src/`
      adds no `append_event` / `append_event_attrs` / `append_machine_event` call and no new
      `event_name` literal. The diff is read-side only; `state_machine.call`, `state_machine.failure`,
      `block`, `unblock`, `human.review`, `phase.started`/`phase.completed`, `audit.verdict` and
      `close-issue` keep their shapes and attribute sets. **`double_recorded` is a READ-side count,
      never an emitted attribute** — a `double_recorded` key inside an event's `attributes` reddens
      this row.

- [ ] **R-14: `opencode.json` is byte-identical to `origin/main`** — human-owned, never
      pipeline-edited.

- [ ] **R-15: `--action help` still enumerates the same action set.** `--k` is an ARGUMENT of
      `health`, not a new action, so the action census must not grow. (The harness pin `A2-a:
      run_action arms are calls, set-equal to the dispatched actions` is the executable form.)

- [ ] **R-16: The fixture-id exclusion still holds.** `health` excludes issue ids `0` and `633` from
      `issues` / `spec_issues` by name (`is_fixture_issue`). A KPI that reads the raw store without
      that filter reintroduces the harness's own fixtures into the operator's headline.

## The AC5 surfaces this slice must LEAVE ALONE (owner: ST-1..ST-4 — the scope guard)

- [ ] **R-17: `agent_calls` / `Agent calls:` are RETIRED.** `--action metrics --issue <N> --json`
      carries **no** `agent_calls` key and the human rendering prints **no** `Agent calls:` line;
      the harness pin at `test-scripts.ps1:1626-1632` (C-11) asserts the absence over BOTH
      renderings and still asserts a positive leg (`Round:` plus the phase-durations block).
      **Reddens when:** either spelling is re-introduced — the census row reads `RETIRED` for the
      population it wrongly claimed (`state_machine.call`, one per context read).

- [ ] **R-18: The machine's emitted-key contract matches its document.**
      `.opencode/skills/retro-analysis/SKILL.md:22` no longer names `agent_calls` in its per-issue
      key list (it keeps `phase_durations_min`, `rework_loops`, `blocked_count`, `transitions`).
      **Reddens when:** the skill's key list and `metrics --issue`'s emitted keys disagree — the
      document must not name a key the verb no longer emits.

## Overlapping prior suites (run these too when the surface is touched)

- `.opencode/tests/pipeline-hygiene/` — the machine's action surface, `--action help` baselines,
  `INTEGRITY`, and the frozen emitted-token shapes. Any change to `commands/*` overlaps it.
- `.opencode/tests/pipeline-token-attribution/` — the sibling read verb (`tokens`) added by #3361;
  it asserts its own `--action help` census and read-only discipline, which a new action argument
  can break.
- `.opencode/tests/ci-pipeline/` and `.opencode/tests/pipeline/` — the harness's own contract and
  the committed action-help baseline; a new pin block changes the harness's total count.
- **When #3400 lands**, its census suite owns the emitted-key-set assertions for `health` and the
  three `metrics` renderings; run it alongside this suite from that point on.

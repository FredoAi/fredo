# pipeline-health-measures — Regression

The "must not change" baseline for Spec #3452 (the operator's gate vs pipeline-active time).
Row ids here are **regression** ids (`R-<n>`) and are independent of the plan's requirement ids.

> **Reading rule.** The plan's single verification-policy declaration lives in the `## QA Expert`
> section of the plan; this file restates no class. An "unchanged" claim is bound to a reading of
> the named artifact with a **command control** — the same command over a path the change DOES
> touch must print a non-empty reading. A non-change proof whose control also reads empty is not a
> proof.

> **Row-id reservation (G-549).** New folder, ids reserved fresh; tip read at
> `1815542801bef59673dc17a6151feeb865750a87` (provisional — re-read before promotion).

---

- [ ] **R-1: The offline harness baseline holds and grows.** 
      `powershell -File .opencode/scripts/test-scripts.ps1` exits 0, `Passed:` equals `Total:`, no
      `Failed:` line, and the total is **≥ the pre-change baseline** measured at `origin/main`
      (quote the baseline total at the fork point, not a stale literal). The census count constants
      in C-1/C-6 are updated in the same landing (`health 75 -> 102`, total `118 -> 145`), the
      `in_flight` array container is added to `$script:CensusArrayContainers` (`:5085`), exactly
      ONE RETIRED row (`agent_calls`) is preserved, and the out-of-boundary `improvement` residual
      rows stay. **RE-CUT by Spec #3592 (R-14):** the header now reads
      `health=102 metrics-all=9 metrics-issue=10 metrics-by-build=16 families=14 human=8 total=159`
      — the four pre-existing counts and `human=8` are unchanged, `families=14`/`total=159` are
      appended by ST-3.
      **Fails if:** the total drops, `Passed:` < `Total:`, a `Failed:` line appears, a census count
      stays 75/118, or a second RETIRED row / a `rework_per_10_points` row is added.

- [ ] **R-2: The eight pre-existing health / Little's Law pins stay green; the two band fixtures
      are RE-DERIVED (≥2 completed specs + active-rate formula), never relaxed.**
      These titles print `PASS`:
      `health report exposes first-pass rate and guard fires`,
      `health separates block actions from guard refusals (spec hygiene)`,
      `health WIP is the in-flight population, not the tracked total`,
      `health cycle is planning->done and queue wait is backlog alone`,
      `health blocked count carries its denominator and rate`,
      `Little's Law reports INCONSISTENT outside the band`,
      `Little's Law reports CONSISTENT inside the band`,
      `health retires the story-point-normalised rework intensity`.
      On the re-derived band fixtures the pin bodies assert the identities
      `computed_wip == rate_per_hr * avg_cycle_hrs` with
      `rate_per_hr == throughput_pipeline_active_per_hr`, `deviation == |computed_wip - wip|`,
      `tolerance == max(0.25 * wip, 1.0)` (`BAND = 0.25`, `FLOOR_ITEMS = 1.0` unchanged),
      `measured == (completed_specs >= 2)`, verdict CONSISTENT iff `deviation <= tolerance`, on
      fixtures carrying ≥2 completed specs; the old hard-coded band values (computed 6.0/4.0,
      deviation 5.0/0.0) are replaced by the re-derived values, never kept beside them.
      **Fails if:** a title disappears, a verdict flips, a band/floor constant is relaxed, or a
      re-derived fixture keeps the old wall-rate expectation.

- [ ] **R-3: `throughput_per_hr` keeps its wall-clock formula and value, and the `improvement`
      copies stay frozen.** 
      `throughput_per_hr == specs / max((last_arrival - first_arrival)/3600, 1.0)` unchanged
      (C-8 A = 3/2 = 1.5; the 4th spec at +100 h moves it to 4/102; a `633.jsonl` non-spec log
      leaves it unchanged); `improvement.rs` is byte-identical
      (`git diff --name-only origin/main...HEAD -- .opencode/scripts/pipeline/src/commands/improvement.rs`
      EMPTY, control `-- .../health.rs` NON-EMPTY); on a ≥2-spec record
      `health.throughput_per_hr` is bit-equal to `improvement.raw.throughput_per_hr`.
      **Fails if:** the wall formula/value moves, `improvement.rs` is in the diff, or the two
      copies differ by any ULP.

- [ ] **R-4: The non-Little's-Law health/metrics surface is unchanged.** 
      `queue_wait_hrs`, `queue_wait_specs`, `avg_cycle_hrs`, `completed_specs`, `latency.n`,
      `latency.mean_hrs`/`p50_hrs`/`p95_hrs`, `little_law.cycle_definition` (`planning_to_done`),
      `little_law.cycle_note`, `little_law.band` (0.25), `little_law.floor_items` (1.0),
      `little_law.tolerance` (`max(0.25 * wip, 1.0)`), `wip`, `first_pass_rate`, `pass_k.p`,
      `by_agent`, `by_phase`, `spec_rework_total == rework_total`, `blocked`/`blocked_denominator`/
      `blocked_rate`, and all K1/K2/K4/K5 figures keep their names, values and populations.
      **Fails if:** a listed field moves or is dropped, or a population/denominator disappears.

- [ ] **R-5: Surviving human prefixes stay green.** 
      The pins asserting `Little's Law: WIP=5 ` (`:3843`), `Cycle time: 4.0h avg (planning -> done,
      1 completed specs)` (`:3892`) and `Queue wait: 2.0h avg (backlog -> planning, 1 measured
      specs)` (`:3893`) stay green (the new meaning/source clauses are appended, not substituted).
      The two-space unmeasured arm `Queue wait:  n/a (backlog -> planning, ...)` survives.
      **Fails if:** one of those prefixes changes or a pin is edited to hide it.

- [ ] **R-6: Read-only, determinism and parallel-safety discipline.** 
      After the health reads, `--action verify` prints `INTEGRITY: OK — record is append-only and
      unmodified`; no event is appended and no file under `.opencode/state/**` changes (event
      count identical before/after, quoted non-zero); two consecutive reads are byte-identical;
      no exclusive lock, root lease, worktree, quiesced env or new store is introduced; the WIP
      list is sorted numerically by issue id (never read_dir order).
      **Fails if:** the count moves, `verify` flags, the reads differ, or a lock/lease/worktree is
      added.

- [ ] **R-7: No new emit site, event, attribute, dependency, sampling or action.** 
      The spec diff adds no `append_event` / `append_event_attrs` / `append_machine_event` call
      and no new `event_name` literal; `.opencode/scripts/pipeline/Cargo.toml` is unchanged (no
      new dependency, no `preserve_order`); `--action help`'s action census is set-equal to
      `origin/main`; no new event attribute/store/sampling appears.
      **Fails if:** an emit site, event name, dependency, sampling or action is added.

- [ ] **R-8: Fixture exclusion and the terminal predicate are untouched.** 
      `is_fixture_issue` still excludes issue ids `0` and `633`; `spec_issues` still filters to
      issues carrying `create-issue`; `is_terminal_event` is still `close-issue` or
      `audit.verdict` with `outcome == "passed"`; a restarted spec (`audit.verdict failed`) is not
      terminal and is not a completed spec; K1–K5 arithmetic untouched.
      **Fails if:** a fixture id leaks into a population, the terminal predicate changes, or a
      restart is counted as terminal.

- [ ] **R-9: The empty-store arm and the unreadable-ledger refusal stay.** 
      On a store with no parseable events, `--action health` prints `No metrics recorded yet.` and
      exits 0 (no zeros, no figures); an unreadable `.opencode/state/machine-landings.jsonl` bails
      (a refusal, not a fabricated figure).
      **Fails if:** the empty store prints a report of zeros/refuses, or an unreadable ledger is
      silently treated as empty.

- [ ] **R-10: `docs/agentic-pipeline/state-machine.md` history and `research/**` stay.** 
      The pre-existing worked example and metric-catalog legend stay intact; the new before/after
      subsection is inserted immediately before `### Anti-metrics — what we deliberately do NOT
      track`; `research/17-flow-and-delivery-metrics.md` is byte-identical (generic definitions,
      not the health rendering); no historical figure in the record is rewritten.
      **Fails if:** the research note is edited, a historical figure is backfilled, or the new
      subsection is placed elsewhere.

- [ ] **R-11: No product-tree churn and no human-owned file edited.** 
      `git diff --name-only origin/main...HEAD -- apps/` is EMPTY (control:
      `... -- .opencode/scripts/pipeline/src/` NON-EMPTY); `opencode.json` and `AGENTS.md` are
      byte-identical to `origin/main`; no new `.ps1` file under `.opencode/scripts/`.
      **Fails if:** `apps/` is touched, a human-owned file changes, or a new script appears.

- [ ] **R-12: Durable rows falsified by this slice are re-cut by REWRITE before the verdict.** 
      `.opencode/tests/kpi-census/functional.md` F-12/F-13/F-14, `.opencode/tests/kpi-census/
      regression.md` R-2/R-5 and `.opencode/tests/pipeline-kpis/regression.md` R-4 (and its R-1
      no-re-derivation clause) no longer assert
      `computed_wip == throughput_per_hr * avg_cycle_hrs`, the unlabelled `Throughput: unmeasured`
      literal, the old band values, or "only `computed_wip` becomes nullable" / "no re-derivation"
      as live prose; they state the corrected definitions and formulas.
      **Fails if:** a stale sentence survives beside a correcting note, or a suite contradicts the
      corrected product on the same tree.

- [ ] **R-13: The sibling suites stay green when run alongside.** 
      `.opencode/tests/kpi-census/` (census pins C-1/C-6 re-cut to 102/145) and
      `.opencode/tests/pipeline-kpis/` (R-4 re-cut) pass on the same tree; their surviving rows
      asserting the wall arrival window and the improvement equality stay true.
      **Fails if:** either suite reddens on the corrected tree or asserts the retired literal.

---

## Spec #3592 — the family rollup's must-not-change baseline (R-14..R-20)

Row-id reservation (G-549): read at tip `f4f071291160724defed9a6ad68db4cc95788642`, tail **R-13**;
`R-14..R-20` are fresh and **PROVISIONAL**.

- [ ] **R-14: The census stays a closed, counted set and `$human` does not move.**
      `powershell -File .opencode/scripts/test-scripts.ps1` exits 0 with `Passed:` == `Total:` and no
      `Failed:` line; the census header reads `health=102 metrics-all=9 metrics-issue=10
      metrics-by-build=16 families=14 human=8 total=159`; C-6's `$human` assertion still prints
      `human-only rows must be 8`; the pin-id regex (`test-scripts.ps1:5618`) accepts exactly
      `C-([1-9]|1[0-3])` — NOT a bare range — and still refuses `C-14`; exactly ONE `RETIRED` row
      (`agent_calls`) survives; `families` is in BOTH `$verbs` literals (`:5401`, `:5611`) so
      `Get-CensusRows` parses its rows instead of silently skipping them.
      **Fails if:** `$human` moves off 8, a pre-existing count moves, the regex widens past `1[0-3]`,
      a second RETIRED row appears, or the verb list is not extended (a green that reads nothing).
      Base: the tested commit vs `origin/main` (G-550).

- [ ] **R-15: The three persisted-suite count quotes are re-cut in the SAME landing (G-555).**
      Read `.opencode/tests/pipeline-health-measures/smoke.md` S-3, `regression.md` R-1 and
      `functional.md` F-25; each now carries `families=14` and `total=159`, and none of the three
      still carries the retired `total=145` count. Receipt: an executed search over the three NAMED
      files — the retired token returns **0 hits**, the control token `families=14` returns **3 hits**
      with the three files named.
      **Allowlist (G-431):** this roadmap row spells the retired token as its own search target and is
      excluded BY PATH from the search universe, so the row is not a hit against itself.
      **Fails if:** one of the three files still carries the retired count, or the control search
      returns fewer than 3 hits (the search did not read the files it claims to).

- [ ] **R-16: The five pre-existing renderings are byte-identical; the named sources are untouched.**
      Over ONE frozen store, `health`, `metrics`, `metrics --issue <N>`, `metrics --by-build` and
      `tokens --issue <N>` print byte-identically at the tested commit and at `origin/main`;
      `git diff origin/main HEAD -- .opencode/scripts/pipeline/src/commands/health.rs
      .opencode/scripts/pipeline/src/commands/metrics.rs .opencode/scripts/pipeline/src/app/tokens.rs
      .opencode/scripts/pipeline/src/commands/tokens.rs` is EMPTY, control
      `-- .opencode/scripts/pipeline/src/commands/kpi.rs` NON-EMPTY (ST-2 re-cuts the recount there).
      **Fails if:** a rendering differs, a named source is in the diff, or the control diff is empty.
      **Not a byte-only assertion (G-585):** the byte pair is the CONTROL for the behavioural reading —
      the five renderings' figures on the frozen store must be the same numbers, not merely the same
      bytes.

- [ ] **R-17: `improvement`'s frozen copies stay frozen.**
      `git diff origin/main HEAD -- .opencode/scripts/pipeline/src/commands/improvement.rs` is EMPTY
      (control: `-- .opencode/scripts/pipeline/src/commands/kpi.rs` NON-EMPTY); the census's
      out-of-boundary `improvement` residual rows (`raw.spec_rework_total`, `raw.throughput_per_hr`)
      are preserved; on a >=2-spec record `health.throughput_per_hr` stays bit-equal to
      `improvement.raw.throughput_per_hr`.
      **Fails if:** `improvement.rs` is in the diff, a residual row is dropped, or the two copies
      differ by any ULP.

- [ ] **R-18: `families` adds no emit site, no event, no attribute, no dependency and exactly one action.**
      The spec diff adds no `append_event`/`append_event_attrs`/`append_machine_event` call and no new
      `event_name` literal; `OUTCOME_EVENT_MAP` carries `("families", OutcomeEvent::None)` in
      `ACTION_SPECS` order; `.opencode/scripts/pipeline/Cargo.toml` is byte-identical to `origin/main`
      (no new dependency, no `preserve_order`); `rust-script .opencode/scripts/pipeline-state.rs
      --action help` lists exactly ONE new action versus `origin/main` and its `families` row declares
      `ActionGate::Any`.
      **Fails if:** an emit site or event name is added, a dependency appears, or the action census
      moves by more (or less) than the one new action.

- [ ] **R-19: The empty-store and torn-line arms do not crash the new read.**
      On a store with `.opencode/state/issues/` missing or holding no parseable events,
      `--action families` prints the population block with `family_rows: 0` and `slices: 0` (counts
      may legitimately read `0`) and exits **0**, with NO invented time/token figure; a torn line in
      an issue log is normalised by `split_torn_json` (`app/metrics.rs:450-492`) rather than aborting
      the read; an unreadable `.opencode/state/machine-landings.jsonl` is not silently treated as an
      empty record.
      **Fails if:** the empty store prints fabricated figures or refuses, a torn line aborts the read,
      or an unreadable ledger is silently treated as empty.

- [ ] **R-20: No product-tree churn and no human-owned file edited.**
      `git diff --name-only origin/main...HEAD -- apps/` is EMPTY (control:
      `... -- .opencode/scripts/pipeline/src/` NON-EMPTY); `opencode.json` and `AGENTS.md` are
      byte-identical to `origin/main`; no new `.ps1` file appears under `.opencode/scripts/`.
      **Fails if:** `apps/` is touched, a human-owned file changes, or a new script appears.

---

## Overlapping prior suites (run these too when the surface is touched)

- `.opencode/tests/kpi-census/` — the emitted-key registry, comparator controls and the four
  corrections/retirement (#3400); its F-12/F-13/F-14 and R-2/R-5 are re-cut by this spec.
- `.opencode/tests/pipeline-kpis/` — the four measurement KPIs (#3365); its R-4 is re-cut by this
  spec, its R-8 (`improvement` copies) stays true.
- `.opencode/tests/pipeline-hygiene/` — the machine's action surface, `--action help` baselines,
  `INTEGRITY`, frozen emitted-token shapes.
- `.opencode/tests/pipeline-token-attribution/` — the sibling read verb (`tokens`) and its
  read-only discipline.
- `.opencode/tests/ci-pipeline/` and `.opencode/tests/pipeline/` — the harness's own contract; a
  new pin block changes the harness's total count.

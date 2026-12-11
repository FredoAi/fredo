# pipeline-kpis — Regression

The "must not change" baseline for Spec #3365 (**AC1–AC4 only**, post-split 2026-12-11). Each case
asserts a surface this slice does **not** build but can break. Row ids here are **regression** ids
(`R-<n>`) and are independent of the plan's requirement ids (`R-1`..`R-4`).

> **Scope guard, read first.** The KPI census, the registry pin, the three live-example corrections
> (`First-pass rate`'s parenthetical, `Throughput`'s time span, the `Calls by …` labels) and the
> `agent_calls` retirement were split out to **follow-up #3400**. In THIS slice those surfaces must
> stay **byte-identical to `origin/main`** — a correction or a removal landing here is a scope
> violation, not a bonus. R-15..R-17 assert exactly that.

> Every "unchanged" claim is bound as an **empty diff over a named path with a command control** —
> the same command over a path the change DOES touch must print a non-empty reading. A non-change
> proof whose control also reads empty is not a proof.

## The pre-existing read surface that must stay byte-identical (owner: ST-1..ST-6)

- [ ] **R-1: The eight health / Little's-Law pins stay green, unmodified.**
      `powershell -File .opencode/scripts/test-scripts.ps1` prints `PASS` for
      `health report exposes first-pass rate and guard fires`,
      `health separates block actions from guard refusals (spec hygiene)`,
      `health WIP is the in-flight population, not the tracked total`,
      `health cycle is planning->done and queue wait is backlog alone`,
      `health blocked count carries its denominator and rate`,
      `Little's Law reports INCONSISTENT outside the band`,
      `Little's Law reports CONSISTENT inside the band` and
      `health retires the story-point-normalised rework intensity`.
      This slice corrects no existing figure and moves no shared computation, so these pins need no
      re-derivation — a red one means a new KPI leaked into a shared helper (e.g. a percentile
      helper reused by `little_law`).

- [ ] **R-2: `by_agent` / `by_phase` keep their NAMES and their LABELS.**
      `--action health --json` and `--action metrics --all --json` still carry the keys `by_agent`
      and `by_phase`, and the human lines still read `Calls by agent:` / `Calls by phase:` exactly
      as at `origin/main`. The label correction is **#3400's**; renaming a key or relabelling here
      breaks every consumer of the report.

- [ ] **R-3: `First-pass rate` is byte-identical to `origin/main`.** The human line still prints the
      percentage over `spec_issues.len()` beside the fraction over `passed_issues`
      (`commands/health.rs:314`) — that mismatch is **#3400's** defect to correct, with its own pin.
      This slice must not "fix" it: `pass_k.p` reads the JSON `first_pass_rate` (`:261`), which is
      already over the spec population and needs no change.

- [ ] **R-4: `Throughput` is byte-identical to `origin/main`.** Its time span is still taken over
      `all` events (`commands/health.rs:122-125`). Correcting the span is **#3400's** (R-5.4 there),
      and with it `little_law.computed_wip` — so no row here asserts a re-derived `computed_wip`,
      and a `Throughput` change in this diff is a scope violation.

- [ ] **R-5: `rework_per_10_points` stays absent.** `--action health --json` carries no such key
      (retired by #3360; pinned absent at `test-scripts.ps1:3330`, `:4138`). No new pin may
      reintroduce it.

- [ ] **R-6: `spec_rework_total` stays a byte-identical alias of `rework_total`.** Both are computed
      from the same expression (`commands/health.rs:62` vs `:72`) and read equal today; this spec
      changes neither. A change to one and not the other is the duplicate-population defect this
      spec's census sibling removes.

- [ ] **R-7: `first_pass_rate` (the JSON float) is unchanged.** It is
      `first_pass_issues / spec_issues.len()` (`commands/health.rs:261`); `pass_k.p` reads it as it
      stands.

- [ ] **R-8: The `improvement` copies are untouched.** `--action improvement --json` still re-emits
      `raw.spec_rework_total` and `raw.throughput_per_hr` (`commands/improvement.rs:193`). This
      slice corrects nothing that feeds them, so the two copies cannot diverge as a result of it.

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

- [ ] **R-17: `agent_calls` / `Agent calls:` are still PRESENT.** `--action metrics --issue <N>
      --json` still carries the `agent_calls` key and the human rendering still prints the
      `Agent calls:` line, and the harness pin at `test-scripts.ps1:1630` still asserts its
      presence. The retirement — and the inversion of that pin — is **#3400's**; a diff that removes
      either here is a scope violation (and would leave #3400 with nothing to retire).

- [ ] **R-18: The machine's emitted-key contract is untouched.**
      `.opencode/skills/retro-analysis/SKILL.md` still names `agent_calls` in its per-issue key list.
      The one-line correction is #3400's companion edit to its own retirement; making it here would
      make the machine's document disagree with the machine's output.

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

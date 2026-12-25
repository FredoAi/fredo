# KPI Census — every emitted leaf key, its population, and its pin

**Census counts:** health=102 metrics-all=9 metrics-issue=10 metrics-by-build=16 families=14 human=8 total=159

This is the registry the `C-1`..`C-6` harness pins compare against (`test-scripts.ps1`). It covers
every leaf key emitted by `health --json`, `metrics --all --json`, `metrics --issue <N> --json`,
`metrics --by-build --json` and `families --json`, plus every human-only printed figure. Each row
states (a) the datum the key measures, the population it is computed over, in one line, and (b) the
pin that proves it — or `RETIRED`.

**Row format (the parser contract):** exactly five `|`-delimited cells per row, one row per physical
line, no `|` inside a cell: `| verb | dotted-key | population | pin | disposition |`. Cell 1 is one
of the nine verb / human arms below. Cell 2 is the dotted key EXACTLY as the flattener emits it
(arrays end in `[]`). Cell 5 is one of `PINNED`, `CORRECTED`, `RETIRED`.

**Flatten rule:** objects recurse depth-first in DOCUMENT order; a last-segment in the `$CONTAINER`
map set collapses to ONE leaf (members skipped) and a last-segment in the `$CONTAINER` array set
collapses to ONE `parent[]` leaf. Scalar / string / bool / null are leaves. Because
`.opencode/scripts/pipeline/Cargo.toml` pins plain `serde_json = "1"` (no `preserve_order`), every
emitted object is a `BTreeMap` and its keys are ALPHABETICAL per level; `ConvertFrom-Json` preserves
that document order, so this column's order is the executed emitted order and a swapped pair of rows
reddens the comparator (ordered, not set, equality).

**`$CONTAINER` map:** `by_agent`, `by_phase`, `root_cause_mix_on_restarts`, `rework_cause_mix_on_rounds`, `phase_durations_min`, `rework_root_causes`.
**`$CONTAINER` array:** `integrity_problems`, `overdue_blockers`, `transitions`, `excluded`, `kpis`, `commits`, `segments`, `in_flight`, `families`.

**Dispositions:** `PINNED` (a key whose value/population this spec did not change; proven by the
named pin), `CORRECTED` (a figure or label this spec changed; the pin proves the corrected form),
`RETIRED` (a key/value removed; exactly one row — `agent_calls`). `rework_per_10_points` has NO row:
it stays retired and is not re-added.

---

## health — `--action health --json`

| verb | key | population | pin | disposition |
|---|---|---|---|---|
| health | audit_fail | one restarted spec = one FAILED audit.verdict over spec_events | C-1 | PINNED |
| health | audit_pass | one PASSING audit.verdict over spec_events | C-1 | PINNED |
| health | awaiting_operator.hrs | mean of phase.started backlog -> phase.started planning in hours over measured_specs specs; null at 0 measured (never 0h) | C-1 | CORRECTED |
| health | awaiting_operator.meaning | the AWAITING_OPERATOR_MEANING literal; byte-equal to the human line | C-1 | CORRECTED |
| health | awaiting_operator.measured_specs | specs carrying both anchors with planning > backlog; == little_law.queue_wait_specs | C-1 | CORRECTED |
| health | awaiting_operator.source | the literal RECORD_SOURCE (.opencode/state/issues/*.jsonl) | C-1 | CORRECTED |
| health | awaiting_operator.span | the literal backlog -> planning | C-1 | CORRECTED |
| health | awaiting_operator.state | present / unestablished (null + state, never a fabricated 0h) | C-1 | CORRECTED |
| health | awaiting_operator.unit | the literal hours | C-1 | CORRECTED |
| health | block_actions | one block event over spec_events | C-1 | PINNED |
| health | blocked | one blocked OUTCOME or block event over spec_events | C-1 | PINNED |
| health | blocked_denominator | the spec population, or all tracked issues on the empty-spec fallback | C-1 | PINNED |
| health | blocked_rate | blocked / blocked_denominator; null on a zero denominator | C-1 | PINNED |
| health | by_agent | one EVENT per actor over spec_events (members skipped) | C-10 | CORRECTED |
| health | by_phase | one EVENT per phase over spec_events (members skipped) | C-10 | CORRECTED |
| health | events | every parsed event in both sinks; fixture ids NOT filtered here | C-1 | PINNED |
| health | first_pass_of_passed | specs passed with zero rework | C-1 | PINNED |
| health | first_pass_rate | first_pass_of_passed / spec_issues.len(); null on an empty spec population | C-1 | PINNED |
| health | guard_fired_events | one guard.fired event over spec_events | C-1 | PINNED |
| health | guard_refusals | one non-block outcome==blocked event over spec_events | C-1 | PINNED |
| health | human_intervention.denominator | the spec population, one observation per spec | C-1 | PINNED |
| health | human_intervention.human_review_events.count | human.review events over the spec population; null when absent | C-1 | PINNED |
| health | human_intervention.human_review_events.state | present/absent of the human.review component | C-1 | PINNED |
| health | human_intervention.intervened_specs | specs with at least one unblock or human.review | C-1 | PINNED |
| health | human_intervention.rate | intervened_specs / denominator; null on a zero denominator | C-1 | PINNED |
| health | human_intervention.raw_action_count | unblock + human.review events over the spec population | C-1 | PINNED |
| health | human_intervention.state | the rate's state (unestablished when the denominator is 0) | C-1 | PINNED |
| health | human_intervention.unblock_events.count | unblock events over the spec population; null when absent | C-1 | PINNED |
| health | human_intervention.unblock_events.state | present/absent of the unblock component | C-1 | PINNED |
| health | integrity | OK unless a log has a duplicate eventId or an out-of-order ts | C-1 | PINNED |
| health | integrity_problems[] | one string per integrity defect; empty array when clean | C-1 | PINNED |
| health | issues | every tracked issue id, fixtures 0/633 excluded | C-1 | PINNED |
| health | latency.mean_hrs | mean of the completed-spec cycle vector; null when none | C-1 | PINNED |
| health | latency.method | the percentile method string (nearest-rank plus floors) | C-1 | PINNED |
| health | latency.n | completed specs; the SAME vector as little_law.completed_specs | C-1 | PINNED |
| health | latency.p50_hrs | nearest-rank p50 of the cycle vector; null below the n>=3 floor | C-1 | PINNED |
| health | latency.p50_state | the p50 value's state (present/unmeasured) | C-1 | PINNED |
| health | latency.p95_hrs | nearest-rank p95 of the cycle vector; null below the n>=20 floor | C-1 | PINNED |
| health | latency.p95_state | the p95 value's state (present/unmeasured) | C-1 | PINNED |
| health | little_law.avg_cycle_hrs | mean planning->terminal cycle; null when no completed cycle | C-1 | PINNED |
| health | little_law.band | the band constant 0.25 (never relaxed) | C-1 | PINNED |
| health | little_law.completed_specs | specs with a planning->terminal cycle | C-1 | PINNED |
| health | little_law.computed_wip | pipeline-active rate_per_hr x avg_cycle_hrs when measured (completed_specs >= 2), else null | C-8 | CORRECTED |
| health | little_law.consistent | deviation <= tolerance (the verdict's boolean) | C-1 | PINNED |
| health | little_law.cycle_definition | the literal planning_to_done | C-1 | PINNED |
| health | little_law.cycle_meaning | the CYCLE_MEANING literal; byte-equal to the human line | C-1 | CORRECTED |
| health | little_law.cycle_note | the human-readable cycle/WIP/band note | C-1 | PINNED |
| health | little_law.cycle_window | the literal planning -> terminal | C-1 | CORRECTED |
| health | little_law.deviation | abs(computed_wip - wip) when measured (completed_specs >= 2), else null | C-1 | CORRECTED |
| health | little_law.floor_items | the floor constant 1.0 (never relaxed) | C-1 | PINNED |
| health | little_law.in_flight[] | one {issue, phase} per in-flight spec (latest active phase.started, no terminal), sorted ascending numeric issue id; [] when wip == 0 | C-1 | CORRECTED |
| health | little_law.measured | true iff completed_specs >= 2 (the verdict floor) | C-1 | CORRECTED |
| health | little_law.queue_wait_hrs | mean backlog->planning wait; null when none measured | C-1 | PINNED |
| health | little_law.queue_wait_specs | specs carrying a backlog anchor | C-1 | PINNED |
| health | little_law.rate_meaning | the RATE_MEANING literal; byte-equal to the human line | C-1 | CORRECTED |
| health | little_law.rate_per_hr | completed specs / pipeline-active union window hours; == throughput_pipeline_active_per_hr; null at 0 completed | C-8 | CORRECTED |
| health | little_law.rate_population | == little_law.completed_specs | C-1 | CORRECTED |
| health | little_law.rate_window_hrs | == throughput_pipeline_active_window_hrs; null at 0 completed | C-1 | CORRECTED |
| health | little_law.source | the literal RECORD_SOURCE (.opencode/state/issues/*.jsonl) | C-1 | CORRECTED |
| health | little_law.tolerance | max(0.25 x wip, 1.0) (never relaxed) | C-1 | PINNED |
| health | little_law.verdict | CONSISTENT / INCONSISTENT derived from consistent | C-1 | PINNED |
| health | little_law.wip | the in-flight spec population == little_law.in_flight length (latest active phase.started, no terminal; awaiting-operator excluded) | C-1 | CORRECTED |
| health | little_law.wip_meaning | the WIP_MEANING literal; byte-equal to the human WIP header | C-1 | CORRECTED |
| health | overdue_blockers[] | one (issue id, minutes overdue) pair per active block past the 240m SLA | C-1 | PINNED |
| health | pass_k.k | the requested run count k (default 3) | C-1 | PINNED |
| health | pass_k.p | the JSON first_pass_rate; null = no population, 0.0 = measured zero | K2-5/K2-6 | PINNED |
| health | pass_k.state | the VALUE's state (ambiguous alone by design; p is the discriminator) | K2-5/K2-6 | PINNED |
| health | pass_k.value | p^k; null when p is null or non-positive | C-1 | PINNED |
| health | passed_issues | specs with a PASSING audit.verdict | C-1 | PINNED |
| health | rework_cause_mix_on_rounds | one rework.rootcause event by rootCause (members skipped) | C-1 | PINNED |
| health | rework_total | one rework transition (testing->implementation) over spec_events | C-1 | PINNED |
| health | root_cause_mix_on_restarts | one FAILED audit.verdict by rootCause (members skipped) | C-1 | PINNED |
| health | sized_issues | passed specs carrying a plausible storyPoints | C-1 | PINNED |
| health | spec_canceled | specs closed as canceled | C-1 | PINNED |
| health | spec_issues | issues created via create-issue, fixtures 0/633 excluded | C-1 | PINNED |
| health | spec_rework_total | rework transitions over spec_events (the alias of rework_total) | C-1 | PINNED |
| health | story_points_provenance | the literal provenance label (self-reported, not used for normalisation) | C-1 | PINNED |
| health | story_points_total | summed storyPoints over sized issues | C-1 | PINNED |
| health | throughput_meaning | the THROUGHPUT_WALL_MEANING literal; byte-equal to the human wall line | C-1 | CORRECTED |
| health | throughput_per_hr | spec count / max((last-first spec arrival)/3600, 1.0); null below 2 specs | C-8 | CORRECTED |
| health | throughput_pipeline_active_meaning | the THROUGHPUT_ACTIVE_MEANING literal; byte-equal to the human active line | C-1 | CORRECTED |
| health | throughput_pipeline_active_per_hr | completed specs / union of completed specs' planning -> terminal intervals (hours); null at 0 completed | C-1 | CORRECTED |
| health | throughput_pipeline_active_source | the literal RECORD_SOURCE (.opencode/state/issues/*.jsonl) | C-1 | CORRECTED |
| health | throughput_pipeline_active_specs | completed_specs; == latency.n | C-1 | CORRECTED |
| health | throughput_pipeline_active_state | present / unestablished | C-1 | CORRECTED |
| health | throughput_pipeline_active_window_hrs | union of completed specs' planning -> terminal intervals in hours; null at 0 completed | C-1 | CORRECTED |
| health | throughput_source | the literal RECORD_SOURCE (.opencode/state/issues/*.jsonl) | C-1 | CORRECTED |
| health | throughput_specs | arrival population: spec issues with a parseable timestamp | C-1 | CORRECTED |
| health | throughput_state | present / unestablished (<2 arrivals) | C-1 | CORRECTED |
| health | throughput_window_hrs | max(arrival span hours, 1.0) - the divisor actually used; null below 2 arrivals | C-1 | CORRECTED |
| health | tool_call_accuracy.denominator | mapped action-outcome records in both sinks (fixtures 0/633 excluded) | C-1 | PINNED |
| health | tool_call_accuracy.double_recorded | action records that recorded their own failure then bailed | C-1 | PINNED |
| health | tool_call_accuracy.numerator | mapped action successes | C-1 | PINNED |
| health | tool_call_accuracy.rate | numerator / denominator; null on a zero denominator | C-1 | PINNED |
| health | tool_call_accuracy.state | the rate's state (present/unestablished) | C-1 | PINNED |
| health | tool_call_accuracy.unknown_action | failure records whose action is not declared | C-1 | PINNED |
| health | tool_call_accuracy.unmeasured | outcome records with no counted action (unknown component) | C-1 | PINNED |
| health | trunk_bypass.boundary | the literal boundary explanation string | C-1 | PINNED |
| health | trunk_bypass.commits[] | one {short, author, subject} per accidental bypass commit in the window | C-1 | PINNED |
| health | trunk_bypass.count | count of accidental bypass commits in the window | C-1 | PINNED |
| health | trunk_bypass.unknown | true when the git read could not answer | C-1 | PINNED |
| health | trunk_bypass.window_hours | the bypass window length (hours) | C-1 | PINNED |

## metrics-all — `--action metrics --all --json`

| verb | key | population | pin | disposition |
|---|---|---|---|---|
| metrics-all | blocked | one blocked OUTCOME or block event over the spec set | C-2 | PINNED |
| metrics-all | blocked_denominator | the spec population, or all tracked issues on the empty-spec fallback | C-2 | PINNED |
| metrics-all | blocked_rate | blocked / blocked_denominator; null on a zero denominator | C-2 | PINNED |
| metrics-all | by_agent | one EVENT per actor over the spec set (members skipped) | C-10 | CORRECTED |
| metrics-all | by_phase | one EVENT per phase over the spec set (members skipped) | C-10 | CORRECTED |
| metrics-all | events | every parsed event in the store; fixture ids NOT filtered here | C-2 | PINNED |
| metrics-all | failures | failure-outcome events over the spec set | C-2 | PINNED |
| metrics-all | issues | every tracked issue id in the directory (fixtures NOT filtered here) | C-2 | PINNED |
| metrics-all | rework | rework transitions over the spec set | C-2 | PINNED |

## metrics-issue — `--action metrics --issue <N> --json` (after the agent_calls retirement)

| verb | key | population | pin | disposition |
|---|---|---|---|---|
| metrics-issue | ad_hoc_scripts | the max count attribute of ad-hoc-scripts events in the issue log | C-3 | PINNED |
| metrics-issue | blocked_count | block events plus blocked outcomes in the issue log | C-3 | PINNED |
| metrics-issue | events | every parsed event in the issue's own log | C-3 | PINNED |
| metrics-issue | failures | failure-outcome events in the issue log | C-3 | PINNED |
| metrics-issue | issue | the issue number the log belongs to | C-3 | PINNED |
| metrics-issue | phase_durations_min | one start->complete duration per phase (members skipped) | C-3 | PINNED |
| metrics-issue | rework_loops | rework transitions in the issue log | C-3 | PINNED |
| metrics-issue | rework_root_causes | one rework.rootcause by rootCause (members skipped) | C-3 | PINNED |
| metrics-issue | round | the retry round from the testing-entry count | C-3 | PINNED |
| metrics-issue | transitions[] | one message per transition event in the issue log | C-3 | PINNED |

## metrics-by-build — `--action metrics --by-build --json`

| verb | key | population | pin | disposition |
|---|---|---|---|---|
| metrics-by-build | population.events | every in-window event across both sinks | C-4 | PINNED |
| metrics-by-build | population.excluded[] | the excluded-source labels (script-errors plus fixture ids 0/633) | C-4 | PINNED |
| metrics-by-build | population.kpis[] | the five frozen segmented KPI names | C-4 | PINNED |
| metrics-by-build | population.sources.issue_logs | in-window events read from state/issues/*.jsonl | C-4 | PINNED |
| metrics-by-build | population.sources.machine_ledger | in-window events read from state/machine-landings.jsonl | C-4 | PINNED |
| metrics-by-build | population.stamped | in-window events carrying fredo.pipeline.build | C-4 | PINNED |
| metrics-by-build | population.unstamped | in-window events with NO build key | C-4 | PINNED |
| metrics-by-build | segments[] | one frozen six-key element {blocked, build, events, failure_rate, state_machine_calls, state_machine_failures} per build | C-4 | PINNED |
| metrics-by-build | unstamped.blocked | blocked events with no build key | C-4 | PINNED |
| metrics-by-build | unstamped.events | events with no build key | C-4 | PINNED |
| metrics-by-build | unstamped.failure_rate | failures/calls for the unstamped bucket; null on zero calls | C-4 | PINNED |
| metrics-by-build | unstamped.state_machine_calls | state_machine.call events with no build key | C-4 | PINNED |
| metrics-by-build | unstamped.state_machine_failures | state_machine.failure events with no build key | C-4 | PINNED |
| metrics-by-build | window.hours | (until - since) in whole hours | C-4 | PINNED |
| metrics-by-build | window.since | the resolved lower bound | C-4 | PINNED |
| metrics-by-build | window.until | the resolved upper bound | C-4 | PINNED |

## families — `--action families --json`

| verb | key | population | pin | disposition |
|---|---|---|---|---|
| families | families[] | one family row per connected component (the two-edge join), ordered slices descending then smallest member id ascending; members ascending numeric; the whole row is ONE leaf (a `$CONTAINER` array member) | C-13 | PINNED |
| families | population.dangling_refs | one id named by a `revises` edge that is not itself a spec in the population (surfaced, never merged) | C-13 | PINNED |
| families | population.family_rows | the scoped family rows (`families[]` length under `--issue <N>`), including the `unlinked` singletons | C-13 | PINNED |
| families | population.join_rule | the JOIN_RULE literal; byte-equal to the human `Join:` line | C-13 | PINNED |
| families | population.pipeline_active_meaning | the PIPELINE_ACTIVE_MEANING literal; byte-equal to the human `Pipeline-active:` line | C-13 | PINNED |
| families | population.slices | the spec population: every issue with a create-issue event, fixtures 0/633 excluded (the ONE population filter) | C-13 | PINNED |
| families | population.source | the literal RECORD_SOURCE (.opencode/state/issues/*.jsonl) | C-13 | PINNED |
| families | population.token_export | the `--token-export` value as given, or the literal absent when none was supplied | C-13 | PINNED |
| families | population.token_export_matched | the family sessions matched by an export row (exact session-id equality) | C-13 | PINNED |
| families | population.token_export_rows | the export's parsed rows carrying a usable session_id | C-13 | PINNED |
| families | population.token_export_unreadable | the export's rows carrying no usable session_id (surfaced, never dropped) | C-13 | PINNED |
| families | population.token_window | the literal undeclared (an external export carries no window) | C-13 | PINNED |
| families | population.tokens_meaning | the TOKENS_MEANING literal; byte-equal to the human `Tokens:` line | C-13 | PINNED |
| families | population.wall_clock_meaning | the WALL_CLOCK_MEANING literal; byte-equal to the human `Wall-clock:` line | C-13 | PINNED |

## human-only printed figures

| verb | key | population | pin | disposition |
|---|---|---|---|---|
| metrics-issue (human) | agent_calls / Agent calls: | state_machine.call, ONE append per CONTEXT READ (not an agent call); relabel to context_reads REJECTED (a third name for one event; the honest count is state_machine_calls in --by-build) | C-11 | RETIRED |
| health (human) | First-pass rate: | one line, ONE population: spec_issues (percentage and parenthetical share it) | C-7 | CORRECTED |
| health (human) | Throughput (wall-clock, includes awaiting-operator): + Throughput (pipeline-active, excludes awaiting-operator): | two labelled lines: wall = spec count / max(arrival span hours, 1) over {specs} arrivals, active = completed specs / union(planning -> terminal) hours; each prints its population, window, meaning and record; no unlabelled Throughput: line; both unmeasured arms print n/a | C-9 | CORRECTED |
| health (human) | Events by agent: | the by_agent event counts, over spec_events | C-10 | CORRECTED |
| health (human) | Events by phase: | the by_phase event counts, over spec_events | C-10 | CORRECTED |
| health (human) | coverage: disclosure line | the K1 silent-no-op / outcome-RECORD / errs-LOW disclosure sentence | C-12 | PINNED |
| metrics-all (human) | Events by agent: | the by_agent event counts, over the spec set | C-10 | CORRECTED |
| metrics-all (human) | Events by phase: | the by_phase event counts, over the spec set | C-10 | CORRECTED |

## Out-of-boundary residual

`improvement --json` also emits two copies of figures this registry owns elsewhere, and they sit
**outside the registry boundary**: the registry covers `health`, the three `metrics` renderings
(`--all`, `--issue <N>`, `--by-build`), `families` and the eight human-only figures, while `improvement`
has no arm among them (the verb set the pins compare against is frozen at `test-scripts.ps1:5401` and
`:5611`). They are recorded here as an **out-of-boundary residual** — named with a disposition, not
dropped and not given a row, because a row would break the parser contract and the 159-row count.

- `improvement --json`'s `raw.spec_rework_total` and `raw.throughput_per_hr` (`improvement.rs:190-194`)
  are **NOT edited** — `improvement.rs` is byte-identical to `main`. The copies are frozen evidence,
  not a second source of truth: this census records them, it never re-derives them. `raw.throughput_per_hr`
  is the wall-clock throughput copy (the same arrival-window formula as `health`'s `throughput_per_hr`,
  the one labelled `Throughput (wall-clock, includes awaiting-operator):` in the human rendering); it is
  NOT the pipeline-active rate (`throughput_pipeline_active_per_hr` / `little_law.rate_per_hr`), which
  this spec adds read-side in `health` only.
- On the **≥2-spec** domain the equality between the two renderings is pinned by **C-9**, which
  asserts `health.throughput_per_hr` and `improvement --json`'s `raw.throughput_per_hr` are bit-equal
  on a 3-spec fixture; `raw.spec_rework_total` aliases `health`'s `spec_rework_total` because both
  count the same `rework` event set.
- On the **`<2`-spec** arm the copies deliberately diverge and the divergence is recorded, not
  hidden: `health` reads `null` and prints `unmeasured` (fewer than 2 specs leaves no arrival
  window), while the frozen `improvement` copy keeps its **`0.0` sentinel** (`improvement.rs:128`).
  That is a **degenerate-arm divergence** — a statement about an arm with no measurable population —
  and it is NOT a read-time disagreement on the operator record (278 specs), where the two copies
  agree as C-9 pins them.

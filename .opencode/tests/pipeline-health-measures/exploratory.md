# pipeline-health-measures — Exploratory

Unscripted probes for the tester. A confirmed finding **promotes** to `functional.md` as a new
`F-` row (keep the origin note). Probe beyond the script — the prompts below are questions, not
cases.

> **Scope note.** The census/registry comparison and the four KPI semantics belong to
> `.opencode/tests/kpi-census/` and `.opencode/tests/pipeline-kpis/`. A finding about the
> awaiting-operator / throughput / WIP / Little's Law definitions belongs here.

## The union window and the rate

- **Nested and touching intervals.** Author a fixture whose completed-spec intervals include one
  nested inside another and two that merely touch at an endpoint. Does the merged union count the
  overlap once and the touching endpoint not add a phantom gap? Read the hand-derived value against
  `throughput_pipeline_active_window_hrs`.
- **Zero-length / sub-second intervals.** A terminal event stamped at the same second as
  `phase.started planning` is excluded by `d > s`; a 1-second interval makes a tiny union and a
  huge rate. Check the rate stays finite and the population (`completed_specs`) matches the interval
  count — a spec counted in the population but excluded from the vector is a population leak.
- **The one-completed identity.** With exactly one completed spec, if `computed_wip` were computed
  it is identically `1.0` (`sum / union`). Confirm the implemented floor routes to the one-completed
  arm (`measured: false`, `computed_wip: null`) and that `rate_per_hr` is still measured — and that
  a 2-completed store is the first that prints a verdict.
- **Tolerance boundary.** A fixture with `deviation == tolerance` exactly (e.g. wip 4, tolerance
  1.0, computed 5.0): the contract says CONSISTENT iff `deviation <= tolerance`. Read which side the
  implementation takes; a strict `<` is a defect to promote.
- **Wall vs active, same record.** On a fixture with a long backlog -> planning dwell, compare
  `throughput_per_hr` (wall) with `rate_per_hr` (active): they must differ by the dwell, and
  `computed_wip` must track the active one. If they coincide, the fixture does not discriminate —
  record that.

## Awaiting-operator and queue wait — one vector, two views

- **Anchor-less specs.** A store with two anchor-bearing specs and three anchor-less specs: does
  `measured_specs` equal the anchor-bearing count (`2`) and `spec_issues - queue_wait_specs` equal
  the excluded count (`3`)? A figure that counts anchor-less specs as zero reddens the identity.
- **Backlog-canceled specs only.** A store of only backlog-canceled specs (no planning start): the
  awaiting-operator line must read the unmeasured literal (`n/a`, `0 measured specs`,
  `hrs: null`), never `0.0h`.
- **Backlog -> planning same timestamp.** A spec whose `phase.started planning` equals its backlog
  timestamp: `p > b` excludes it. Confirm it is excluded from the vector and from the excluded
  count arithmetic consistently.

## WIP set

- **Unequal-length ids and leading zeros.** Two in-flight specs with ids of different lengths (and,
  if the fixture builder allows, a leading-zero id): numeric ascending order flips vs string sort.
  Also check duplicate entries are impossible.
- **Terminal-carrying and restarted specs.** A spec with `close-issue` at phase backlog (canceled)
  and a spec with `audit.verdict failed`: neither belongs to the in-flight set; a spec with a
  passing `audit.verdict` but no `close-issue` is terminal and excluded. Probe each.
- **Latest `phase.started` wins.** A spec that went implementation -> post-audit (no active-four
  latest phase): excluded from WIP. A spec that restarted back to planning after an audit: latest
  phase is active, so it IS in flight.
- **Empty set formatting.** On a zero-WIP store, `in_flight` must be `[]` (not absent, not `null`)
  and the human block must print the `0` header with no stray blank member line.

## Meaning text and record source

- **One literal, both renderings.** On the unmeasured arms as well as the present arms, is the
  meaning/source text the same constant (no paraphrase in the human line, no truncated JSON
  string)? Compare byte-for-byte, including punctuation (`—` vs `-`, `->` vs `→`).
- **Record source on every changed line.** Count changed lines vs lines carrying the
  `[record: .opencode/state/issues/*.jsonl]` suffix; every JSON source field must name the same
  path. Probe whether the WIP/Queue-wait lines keep the published clauses rather than the suffix.
- **Key order and shape.** The emitted JSON is a BTreeMap: confirm `awaiting_operator`,
  `throughput_*` (alphabetical family) and the new `little_law.*` keys sit where the census expects;
  a key inserted out of order reddens C-1.

## Read-only, determinism and environment

- **Two reads with an agent turn between them.** Rerun `--action health --json` after an unrelated
  command: only record-derived figures may change (and only if the record changed); a new figure
  that moves with the clock (e.g. a "since" window) is a defect.
- **Unreadable machine ledger.** Corrupt `.opencode/state/machine-landings.jsonl` in an isolated
  fixture root: `health` must bail (refusal), not print a partial report or a zero.
- **Hidden-dir listing.** Read `.opencode/state/issues` by directory listing, not a glob; confirm
  the fixture count matches (G-024).
- **Known hazard.** If a dev env is up, the `prune` family may hit `os error 32` (harness lock);
  count distinct causes, never failure counts, and do not record it as this measure's failure.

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

---

## The family join (Spec #3592)

- **Cycle in the lineage edge.** Plant `revises` edges forming a cycle (A -> B -> A) and a self-edge
  (C -> C). Does the union-find terminate, and do the members land in ONE family keyed by a root that
  is actually a root? A read that recurses without a visited set hangs; one that picks the wrong root
  emits two families.
- **A member whose parent is dangling.** `revises` naming an id with no `create-issue` event: is the
  child keyed `revises:#<itself>` or `unlinked:#<itself>`? Read which the shipped rule takes and
  check the id is surfaced in `population.dangling_refs` and in NO `members` array. (The plan does not
  pin the child's own key — record what you read rather than asserting one.)
- **Two unlinked specs, one key?** Plant two unlinked specs whose ids differ only in digit count
  (e.g. `90040` and `900040`): the keys must differ and the ordering must be numeric, not
  lexicographic.
- **A shared slug with different case.** `featureLabels:"Alfa"` on one member and `"alfa"` on another:
  do they join? The rule is exact-string equality on the bare slug — record whether case is folded
  (it should not be) and whether the `feature:` key preserves the recorded case.
- **The lexicographic tie, hard.** Two shared slugs where code-unit order and locale order DISAGREE
  (e.g. `"Zeta"` vs `"alpha"` — code-unit puts `Z` before `a`, a locale compare does not). The rule is
  code-unit (`#3509`'s `no locale compare`); a locale-sensitive sort reads the other key.

## The token join and the export

- **The dispatch-record root.** Point `FREDO_MOCK_STORE` at a fixture store and plant ONLY the
  record (no dispatch file under `.opencode/tmp/<id>/` — the keyed
  `dispatch-<role>.<stream>.json`, or a legacy role-keyed `dispatch-<role>.json` projecting
  `stream = "default"`): the token figures must read `absent`, because `dispatch_dir` is NOT
  redirected (`app/dispatch.rs:139-141`). Then plant the dispatch file and watch the same read turn
  `present` — a fixture that only plants the record is a false negative, not a finding.
- **Duplicate export rows for one session.** Two rows naming the same `session_id`: are they summed
  twice, or deduped? The contract sums "the export's per-session figures"; two rows for one session is
  a producer defect — record the reading and whether the population counts agree
  (`rows_contributed` vs `sessions_matched`).
- **A negative or non-numeric token figure.** `{"session_id":"x","input_tokens":-5}` and
  `"input_tokens":"100"`: does the parse refuse, coerce, or drop the row? A coerced `0` is the failure
  mode the whole absent vocabulary exists to prevent.
- **`cost_usd` with no token figures.** A matched session carrying only `cost_usd`: `state` must be
  `present` (a figure WAS read) while the three token sums are `null` — so `per_story_point` stays
  `null`. Check the `state` rule is "any figure read", not "all figures read", and that `per_story_point`
  is not computed with a `null` operand.
- **An export with a BOM / CRLF / trailing whitespace.** `ConvertFrom-Json` on a hand-authored file is
  not what the machine sees; check the machine's own parser tolerates what the wrapper's `-Format json`
  emits (a UTF-8 bare array).

## The read-only and determinism face

- **Two reads with an agent turn between them.** Re-run `--action families --json` after an unrelated
  command: only record-derived figures may move, and only if the record changed. A figure that moves
  with the clock (a "since"/"now" window) is a defect — `token_window` must stay the literal
  `undeclared`.
- **Read order stability.** Family rows sorted `slices` descending then smallest member id ascending;
  a run whose row order changes between two reads against an unchanged record is a determinism defect
  (`read_dir` order leaking in).
- **A family with 500 members.** The join is capped? The relationship registry's 10,000-entry cap is
  the classifier's, not this read's — check a large fixture does not silently truncate a family and
  that `population.slices` still equals the record's `create-issue` count.

## Documentation polarity (G-477/G-478)

- **The action-table row, both directions.** Read the `families` row in `state-machine.md` and
  `SKILL.md`: does it state the join rule, the two scopes and `--token-export` — or merely name the
  verb? A row that names the verb and nothing else leaves the reader to re-derive the join.
- **Recipe 18f's `GROUP BY`.** Does the shipped Recipe 18f group to the SESSION (`GROUP BY
  s.session_id`), or did it land as a copy of Recipe 18's (role, phase) grouping? The machine folds
  sessions, so a role/phase-grouped export cannot join.

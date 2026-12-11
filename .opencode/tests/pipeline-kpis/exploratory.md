# pipeline-kpis — Exploratory

Unscripted probes for the tester. A confirmed finding **promotes** to `functional.md` as a new `F-`
row (keep the origin note). Probe beyond the script — the prompts below are questions, not cases.

> **Scope note.** The KPI census, the registry pin, the three live-example corrections and the
> `agent_calls` retirement are **follow-up #3400's**; probing them here produces a finding for that
> issue, not a FAIL for this one.

## K1 — the outcome population, the per-row token and the double record

- **The success token is per row — probe the class, not the one action.** `audit-record` is the only
  row whose success token is not `"success"` (`app/audit.rs:351-353` writes `passed`). Grep every
  handler for the token it writes on its SUCCESS path (`app/`, `commands/`) and check that each
  non-`"success"` token appears in a map row's `AliasToken`. A handler whose success token is not in
  the map is silently excluded from the numerator — the `audit-record` defect, one action deep.
  F-13 is the scripted form for the one that exists today.
- **The double record, measured rather than assumed.** `remove-worktree` self-records `failed`
  (`app/verb_flows.rs:294`) and then `bail!`s, so the dispatcher appends a second record for one
  call. Probe the OTHER actions that both self-record a failure token and return `Err`: each is a
  `double_recorded` pair, and each makes the rate read slightly low. Read the append and the return
  in the same handler; list every pair you find and compare the count against the live report's
  `double_recorded`.
- **The pair count is per ISSUE, not global.** Author a store where the own record and the dispatcher
  record carry DIFFERENT `issueId`s (a plausible mistake at an emit site): does `double_recorded`
  stay 0 (it pairs on the same issue) and do both records still count as failures? Two failures that
  should have been one pair is the over-count in its worst form.
- **The arm's three reachable cells.** `OWN × blocked` (a `transition` refusal — F-12),
  `MAPPED × failed` (`audit.verdict` restart — F-13) and `OWN × failed` (`remove-worktree` — F-14).
  Probe each cell with an event the product can actually emit; do NOT probe `MAPPED × blocked`, which
  no handler produces (refusal sites emit the ACTION name even for `Alias` rows) — a finding there
  would be about a shape the product cannot record.
- **A `blocked` event on a `None`-row action.** `audit` refuses as `audit` with `outcome:"blocked"`,
  and a `human.review` reject carries `outcome:"failed"`. Do both land in `unmeasured` (the
  contract) or in the denominator (a plausible mistake, because the action IS declared)? F-5's legs 2
  and 3 are the scripted forms; probe the other `None` rows (`context`, `health`, `metrics`,
  `verify`, `prune`, `tokens`).
- **A failure naming an action that WAS declared and has since been removed** from `ACTION_SPECS`:
  `unknown_action` (the honest answer for a store read today) or `unmeasured`? Either is defensible;
  a third reading (silently dropped) is not.
- **A store where EVERY outcome is a failure** (0 successes, 10 failures): does the rate print
  `0.0%` with its denominator, or does something guard a zero numerator? `0.0%` over a non-zero
  denominator is a measurement.
- **The machine ledger alone.** A root with `state/machine-landings.jsonl` and NO issue logs: does
  `health --json` see it, and does K1 count a mapped ledger success? F-1's ledger leg is the
  scripted form; probe the ledger-only root (no issue log at all) and the `land-machine-pr`
  action's own event name.
- **`state_machine.call`'s blocked arm in bulk.** A root with 500 `blocked` calls and 2 real
  successes: the rate must still read `2/2`, not `2/502`. F-6 uses 50; the bulk form tests whether
  anything is sampling.

## K2 — derivation vs assertion

- A store where `p` is 1/3 (3 specs, 1 first-pass): does `p^k` read `0.037`, `0.0370` or `3.7%`?
  Check the human label's decimals against the JSON's full precision — a one-decimal human line and
  a full-precision JSON must not disagree about whether the third decimal exists.
- `--k 1`: it is inside `1..=20`, so it must be accepted — and it must read exactly `p`. A `--k 1`
  that still prints `Pass^3` is an off-by-one in the label.
- `--k 20` on `p = 0.5`: the value underflows to ~`9.5e-7`. Does it print as a rate, as `0.0%`, or as
  `unmeasured`? A rounded-to-zero figure that reads `0.0%` is a fabricated zero — decide and record
  which the implementation does.
- `--k 5` on `audit`, `tokens`, `improvement`: all must be REFUSED naming both the flag and the verb
  (R-2.2). Probe each verb rather than only `metrics` — a per-verb allowlist with one verb missing is
  the plausible half-landed shape.

## K4 — the percentile method

- A distribution with DUPLICATE values around the rank boundary (e.g. ten 1 h and ten 1 h):
  `ceil(q*n)-1` and a "first index >= q*n" implementation agree here — that is the point. Then a
  distribution where they differ, and read which one the implementation is.
- A distribution with a NEGATIVE or zero cycle (a terminal event stamped BEFORE
  `phase.started(planning)`): `cycle_hrs` only pushes when `d > s`, so the spec is excluded — is it
  excluded from `n` too, or does `n` count it and the percentile not? `n == completed_specs` is the
  check.
- A store where `n` is exactly 20 with all values identical: p50 == p95 == that value. Does the
  report still claim a "heavy tail" anywhere in prose? A static tail claim beside a flat
  distribution is a false narrative.
- The `method` string in BOTH renderings after a locale change: the hours use `{:.1}`, so a
  comma-decimal locale would print `10,0h`. Check the rendered figures parse as numbers.

## K5 — components, dedupe and the raw action count

- A spec with an `unblock` AND a `human.review`: counted once in the rate, and `raw_action_count`
  must be 2 while each component's own count is 1. Probe whether `raw_action_count` is a SUM of the
  two components or a third independent counter — a third counter is a second population.
- A `human.review` with `decision: "reject"` (its `outcome` is `failed`): it is a human step, so it
  must still count as an intervention — and K1 must not also count it as a machine failure (the
  overloaded-`outcome` hazard; `human.review` has a `None` row and is on neither side of K1).
- A spec with a `block` event and no `unblock`: is `block` an intervention? The components are
  `unblock` and `human.review`; a blocked-and-abandoned spec would read as zero interventions. Say
  what the report does, and whether that is stated as a limitation.
- `close-issue --to-phase canceled`: a canceled spec is in `spec_issues` and has no intervention —
  does the rate's denominator include canceled specs (it should: intention-to-treat), and does the
  `spec_canceled` count agree with the close-issue events?

## Honesty of the reading

- Run the four KPI reads twice back to back with an agent turn in between: which figures move, and
  is every move attributable to the turn's own events? A figure that moves with no turn is reading
  something it should not.
- Compare the real-store reading with a fixture-store reading of the same authored values: do the
  same numbers print? A divergence means a population filter exists that the fixtures do not model.
- On the real store, read `tool_call_accuracy` and then independently count, by hand from
  `.opencode/state/issues/*.jsonl`, the successes and the failures the contract's predicate block
  describes. A disagreement is either an implementation defect or a predicate the plan states
  imprecisely — say which, with the counts.

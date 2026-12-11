# kpi-census — Exploratory

Unscripted probes for the tester. A confirmed finding **promotes** to `functional.md` as a new `F-`
row (keep the origin note). Probe beyond the script — the prompts below are questions, not cases.

> **Scope note.** The census artifact, the registry pin, the four corrections/retirement and the
> sibling-suite re-cut are this spec's own deliverable. A finding that the census is WRONG (a leaf
> emitted with no row, or a row for a key nobody emits) is a FAIL for this spec; a finding about the
> four KPIs' own semantics belongs to `.opencode/tests/pipeline-kpis/`.

## The flattening rule and the census's derivation

- **E-1: Does every `$CONTAINER` name earn its exemption?** The rule collapses `by_agent`,
  `by_phase`, `root_cause_mix_on_restarts`, `rework_cause_mix_on_rounds`, `phase_durations_min`,
  `rework_root_causes` to one map row and `integrity_problems`, `overdue_blockers`, `transitions`,
  `excluded`, `kpis`, `commits`, `segments` to one `[]` row. Probe a store that puts a NEW map or
  array under a different name (a new attribute key in an event): does it collapse (one row) or
  recurse (many rows)? An emitted object not in `$CONTAINER` recurses and will red C-1 — is that the
  behaviour the census relies on, and is it stated where a reader will find it?
- **E-2: Is the order stable across a store with a different population?** Re-run the four
  renderings against a store whose `by_agent` has different members and a different segment count.
  The dotted-path order should not change (BTreeMap per level); a row that moves would show the
  census was cut against one store's VALUES rather than its KEYS.
- **E-3: Empty vs absent on every leaf.** For every census row whose population is a component with
  zero events (a `count: null` / `{}` map / `[]` array), confirm the emitted JSON carries the key
  with `null`/`{}`/`[]` rather than omitting it. A key that disappears when its population is empty
  makes the flattened sequence change shape and C-1 red on an otherwise correct tree.

## The comparator's own discrimination

- **E-4: Can the comparator distinguish a reorder from an omission?** Mutate a census row by moving
  it to another verb's column (same key, same count, wrong verb). C-5 should still red, and the
  message should name the verb. If it only says "sets differ", a reader cannot tell which direction
  broke.
- **E-5: Does the pin compare the HUMAN rows?** The pin takes only the four bare-verb cells as the
  JSON key column. Add a human-only row for a leaf that does not exist and confirm the JSON pins do
  NOT move (the human rows cannot mask JSON drift), while C-6's count check does move. If a human row
  can satisfy a JSON drift, the boundary is wrong.

## The corrections' arithmetic

- **E-6: Throughput under a pathological arrival window.** Build a store whose earliest and latest
  spec arrivals are seconds apart (all `create-issue` at t0) but whose phase events span hours. The
  corrected figure should use the 1 h floor; the pre-change figure would use the phase span. Confirm
  the value is the floor-derived one and the human line prints three decimals.
- **E-7: The Little's Law band is not relaxed.** On the re-staggered `bandneg` fixture, confirm the
  verdict is still earned: `deviation > tolerance` with `BAND=0.25`. Then move `BAND` to `10.0` in a
  scratch copy and confirm the same store reads CONSISTENT — proving the verdict is a function of the
  band, not a constant string.
- **E-8: First-pass when `passed_issues == spec_issues.len()`.** Every spec passed and none
  reworked: the defect world and the corrected world print the SAME fraction (the two denominators
  coincide). Confirm the fixture used by C-7 has them DIFFER — otherwise the pin cannot discriminate
  and the case is recorded `not yet shown to discriminate`.

## Retirement and the record

- **E-9: Does `agent_calls` survive anywhere it should not?** Search the four renderings and
  `.opencode/skills/retro-analysis/SKILL.md` for the retired spelling. A hit in
  `docs/archive/browser-extension/*` is out of scope (English prose); a hit in `commands/metrics.rs`
  or a rendering is a FAIL. Confirm your search is scoped and quotes its counts.
- **E-10: Is `state_machine.call` still counted anywhere on K1's side?** The retirement removes the
  `--issue` metric only; the `--by-build` bucket (`state_machine_calls`) stays. Confirm the event is
  still on neither side of K1 (`kpi.rs:59`, `:728-734`) and that `--by-build` still reports it — a
  retirement that removed the bucket would silently drop legitimate population.
- **E-11: A second retirement.** If a future change retires another KPI, does the census's
  `RETIRED` count assertion (exactly ONE) force the author to update it deliberately? Probe by
  adding a second `RETIRED` row in a scratch copy: C-6 should red. If it stays green, the "exactly
  one" clause is unenforced.

## The sibling suite on the same tree

- **E-12: Read the sibling suite as a later tester would.** Open
  `.opencode/tests/pipeline-kpis/{smoke,regression}.md` after ST-4's re-cut and ask whether any row
  still instructs the reader to EXPECT the retired key or the old labels. A row that survives only
  as history (quoted as superseded) is compliant; a row that still reads as a live expectation is a
  re-cut miss and belongs to R-16, not a FAIL of the product.

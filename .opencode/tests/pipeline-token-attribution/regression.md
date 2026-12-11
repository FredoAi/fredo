# pipeline-token-attribution — Regression

The "must not change" baseline for Spec #3361. Each case asserts a surface the slice does **not**
build but can break. Row ids here are **regression** ids (`R-<n>`) and are independent of the plan's
requirement ids (`R-1`..`R-5`).

> Every "unchanged" claim is bound as an **empty diff over a named path with a command control** —
> the same command over a path the change DOES touch must print a non-empty reading (a non-change
> proof whose control also reads empty is not a proof).

## The dispatch mechanism that must stay byte-identical (owner: ST-1)

- [ ] R-1: **The four verdicts and the comparison still render.** `test-scripts.ps1` prints `PASS`
      for `dispatch: records the target; context reports CURRENT, then STALE on a moved tip` — the
      reddening arm inside that pin moves the tip and requires `STALE` plus the remedy text, so a
      renderer that lost the comparison reddens it.
- [ ] R-2: **The supersession marker and its clearing still work.** `PASS` for
      `dispatch-superseded: places the marker, context reports SUPERSEDED, re-dispatch clears it`.
- [ ] R-3: **The `none recorded` line still says what an empty directory MEANS.** The same pin
      asserts `Dispatch:\s+none recorded` **and** the `NEVER STARTED` explanation; a renderer that
      only prints the new session field and drops the zero-record arm reddens it.
- [ ] R-4: **The event names are unchanged.** `.opencode/state/issues/<n>.jsonl` still carries
      `dispatch.recorded` (attrs `role`, `target`, `branch`, `round`, `target_source`) and
      `dispatch.superseded`. This spec **adds** `dispatch.session`; it renames and retires nothing.
- [ ] R-5: **The pre-write still precedes the role.** `dispatch` still writes the record before the
      role runs (`commands/dispatch.rs:50-62`) — the #3201 guarantee. A settle action must not move
      the write later. Read the code path and state it; the harness pin's CURRENT/STALE arms depend
      on it.
- [ ] R-6: **The action set stays set-equal.** `PASS` for
      `A2-a: run_action arms are calls, set-equal to the dispatched actions`, quoting its
      `dispatcher arms=N == ACTION_SPECS-minus-context=N` line. A new action in one file only is the
      half-landed state this pin exists to refuse.

## The neighbouring recipe that must not be edited (owner: ST-3)

- [ ] R-7: **Recipe 17 is byte-identical.** `.opencode/skills/telemetry-query/SKILL.md` §
      "Model-Configuration Attribution (Spec #3342)" is unchanged — it keeps its
      `COALESCE(SUM(...), 0)` shape. This spec adds Recipe 18; it corrects nothing in #3342's read.
- [ ] R-8: **The wrapper's guardrails are untouched.** `telemetry-query.ps1` still refuses DDL/DML
      keywords and sets `default_transaction_read_only=on`; Recipe 18 is a `WITH`/`SELECT` read with
      no write. No new `.ps1` is added (the harness `$scripts` census gains no entry).

## Surfaces this slice must not touch (owner: ST-1 / ST-2 / ST-3)

- [ ] R-9: **No plugin change.** `git diff --name-only origin/main...HEAD -- apps/opencode-plugin/`
      is empty, with the command control `git diff --name-only origin/main...HEAD --
      .opencode/scripts/pipeline/src/` printing a **non-empty** list.
- [ ] R-10: **No new dependency.** `.opencode/scripts/pipeline/Cargo.toml` is unchanged (the crate
      stays dependency-free: no PostgreSQL client, no `psql` spawn), with the same control over
      `.opencode/scripts/pipeline/src/`.
- [ ] R-11: **No product tree churn.** `git diff --name-only origin/main...HEAD -- apps/` is empty,
      with the same control.
- [ ] R-12: **Telemetry opt-out semantics unchanged.** `apps/opencode-plugin/src/config.ts` is
      untouched (empty diff, same control). An opted-out host emits no span, so its spend must read
      `absent`/`unattributed` — never `0`. F-7's discipline is the assertion; no opted-out host is
      driven this round.
- [ ] R-13: **`opencode.json` is byte-identical to `origin/main`** — human-owned, never pipeline-edited.
- [ ] R-14: **`metrics` / `health` / `audit` outputs are unchanged** — `--action metrics --issue
      3361`, `--action health` and `--action audit --issue 3361` still print their existing shapes
      (the new `tokens` action must not re-key or absorb them).

## The legacy record shape (owner: ST-1 — the highest-risk regression)

- [ ] R-15: **A pre-change record reads `legacy` and is never erased or mis-bucketed.**
      `.opencode/tmp/3361/` still holds the planning-round records (six fields, no `session`) — the
      architect and UI/UX roles are not re-dispatched in a normal round. The post-change context block
      and `--action tokens --issue 3361` must list them under **`unattributed` with `reason=legacy`**
      (architect R-1d) — **not** `pending` (nothing will ever settle them) and **not** `attributed`.
      They may never vanish: `read_dispatch_records` (`app/dispatch.rs:84-101`) drops a record whose
      parse fails via `.ok()?`, so the `#[serde(default = "legacy_session_state")]` projection is what
      keeps them visible. F-17 drives the same property on a scratch fixture; this row asserts it on
      the round's own files.
- [ ] R-16: **A malformed record is counted, not dropped.** A record that does not parse appears in
      the report's `unreadable: N (roles…)` line, and its valid neighbours still list. Before the
      change the `.ok()?` filter hid it, so a clean-looking report could be missing a role's spend
      entirely. F-18 drives this on a planted fixture.
- [ ] R-17: **A `legacy` record is never settled into an id.** `dispatch-session` refuses it with a
      typed message (it predates the field; nothing was captured), and a re-dispatch overwrites the
      record instead. A settle that writes an id here is a fabricated attribution — the failure AC-2
      forbids most strictly. Carried by ST-1's `dispatch-session:` harness pin (F-10).

## Overlapping prior suites (run these too when the surface is touched)

- `.opencode/tests/pipeline-hygiene/` — the machine's action surface, `--action help` baselines,
  `INTEGRITY`, and the frozen emitted-token shapes. Any change to `commands/*` overlaps it.
- `.opencode/tests/model-config-attribution/` — the span-side sibling (#3342): the same
  `gen_ai.usage.*` key spellings and `cost_usd` this spec's Recipe 18 reads. A key spelling that
  moves there invalidates Recipe 18's sums.
- `.opencode/tests/references-query/` and `.opencode/tests/pipeline/` — the skill/doc surfaces the
  new action is documented in.

# pipeline-kpis — Functional

Durable suite for **the four measurement KPIs** (Spec #3365, re-cut 2026-12-11; K1 predicate amended
the same day): tool-call accuracy over action OUTCOMES (K1), pass^k derived from the observed
first-pass rate (K2), p50/p95 latency beside the mean with a stated nearest-rank method (K4), and the
human-intervention rate with its raw count and separate components (K5).

> **Scope note.** The KPI **census**, the registry pin, the three live-example corrections
> (`First-pass rate`, `Throughput`, `Calls by agent/phase`) and the `agent_calls` retirement were
> split out to **follow-up #3400**. This suite carries **no** census, registry or correction case:
> the suite that ships with #3400 owns them. What this suite asserts about those surfaces is only
> that this slice leaves them **alone** (see R-2, R-4, R-17, R-18 in `regression.md`).

Plan mapping: **F-1 ↔ K1-1**, **F-2 ↔ K1-2**, **F-3 ↔ K1-3**, **F-4 ↔ K1-4**, **F-5 ↔ K1-5**,
**F-6 ↔ K1-6**, **F-7 ↔ K1-7**, **F-8 ↔ K1-8**, **F-9 ↔ K1-9**, **F-10 ↔ K1-10**,
**F-11 ↔ K1-11**, **F-12 ↔ K1-12**, **F-13 ↔ K1-13**, **F-14 ↔ K1-14**, **F-15 ↔ K2-1**,
**F-16 ↔ K2-2**, **F-17 ↔ K2-3**, **F-18 ↔ K2-4**, **F-19 ↔ K2-5**, **F-20 ↔ K2-6**,
**F-21 ↔ K4-1**, **F-22 ↔ K4-2**, **F-23 ↔ K4-3**, **F-24 ↔ K4-4**, **F-25 ↔ K4-5**,
**F-26 ↔ K4-6**, **F-27 ↔ K4-7**, **F-28 ↔ K4-8**, **F-29 ↔ K5-1**, **F-30 ↔ K5-2**,
**F-31 ↔ K5-3**, **F-32 ↔ K5-4**, **F-33 ↔ K5-5**, **F-34 ↔ K5-6**, **F-35 ↔ X-1**,
**F-36 ↔ X-2**, **F-37 ↔ X-3**, **F-38 ↔ X-4**.

> **Read this before judging any case.** The plan's single verification-policy declaration lives in
> the `## QA Expert` section of the plan; this file restates no class. The receipt is the **verb's
> own output** the pin echoes — a pin's word `PASS` alone is not a reading, because a pin can assert
> the wrong thing. Quote the command and its output verbatim into the posted `## Tests Runs` verdict.

> **Three absence-shaped states, and only one of them is a number.** `unestablished` = the
> denominator is zero (K1 renders `unmeasured (0 action outcomes)` with no `unmeasured` key).
> `absent` = a COMPONENT has no events (`absent`, `count: null`, never `0`) — K5's shape only.
> `present` = measured over a non-zero denominator. `0` prints **only** for "looked, and the count is
> zero" over a non-zero denominator (e.g. `unknown_action: 0`, `double_recorded: 0` beside a measured
> rate). `unmeasured` and `absent` are READINGS, not failures.

> **K1's two sides are a PREDICATE, and the predicate is per-row.** Success = the map row's **mapped
> event name** plus **that row's own success token** (`audit-record`'s is `passed`, not `success`).
> Failure = an attributable `state_machine.failure`, **or** any `FAILURE_TOKENS` member
> (`blocked`, `failed`) on an event whose name is a **mapped success name or an action name**
> (`MAPPED ∪ OWN`). `double_recorded` counts the dispatcher+own-record pairs and is **printed, never
> suppressed**. F-13 and F-14 are the two cases that separate a per-row/union predicate from the
> global-token/`ACTION_SPECS`-only one — both **redden on the build as it stands**.

> **Every store case runs on an isolated root** built by the committed helpers
> (`New-MockHealthStore` / `New-MockHealthEvent` / `Add-MockHealthLog` / `Add-MockMachineLog` /
> `Invoke-MockHealthStore`, `.opencode/scripts/test-scripts.ps1:3367-3458`) and torn down after.
> A hand-authored JSONL is not evidence. **Fixture issue ids are `>= 900000`** — ids `0` and `633`
> are excluded from every population by name, so a fixture that reuses them vanishes silently.
> Cases that seed a store are **seam** cases and say so: the seam supplies what production
> supplies; it is NOT evidence that the product isolates itself.

> **Hidden-dir reads.** `.opencode/**` is read by exact path or a directory listing — a glob that
> reports "no files found" under a hidden directory is a false negative (G-024).

**Executor.** The tester holds `powershell -File .opencode/scripts/test-scripts.ps1*`,
`rust-script .opencode/scripts/pipeline-state.rs*`, `git diff*`, `gh issue view*` and the
`read`/`grep` tools. Cases below are phrased against those. A case whose fixture or pin does not
exist is recorded **UNVERIFIED with the missing artifact and its owning ST**, never PASS.

---

## K1 — tool-call accuracy over action OUTCOMES (R-1)

- [ ] **F-1 (R-1.1 / R-1.12 / K1-1 · behavioural) — the figure carries its denominator, its
  `double_recorded`, and the machine ledger is part of its population.**
  **Steps:** run the harness (`powershell -File .opencode/scripts/test-scripts.ps1`) and read the
  pin `K1-a`; it builds root `k1-present` (12 mapped successes + 3 failures, 2 of them unknown) and
  echoes `--action health --json`. Read `tool_call_accuracy`. **Second leg:** the same root gains
  ONE mapped action success written through `Add-MockMachineLog`.
  **Expected:** `numerator` 12, `denominator` 15, `rate` 0.8, `unknown_action` 2, `unmeasured` 0,
  **`double_recorded` 0**, `state` `present` — **seven** DISTINCT keys. Ledger leg: `numerator` 13,
  `denominator` 16, `rate` 0.8125.
  **Fails if:** the object is absent, carries fewer than seven keys, `denominator` ≠ 15, **or the
  ledger leg's numerator stays 12** — a machine-ledger success outside the read means the population
  line and the pin disagree. `double_recorded` must be its own key even at `0` (a measured zero over
  a non-zero denominator, never `absent`); a build that omits it has no way to report the
  double-record over-count. A float-only rate reading passes on a wrong denominator — this case
  exists to refuse it.
  **World it differs from:** at tip `79712c8d` `health --json` has no `tool_call_accuracy` key at
  all, so the pre-change reading is a hard absence.
  **Data:** ST-1 (`k1-present` + `k1-ledger` + `K1-a`).

- [ ] **F-2 (R-1.2 / K1-2 · behavioural) — the human line states numerator, denominator and the
  population phrase, and is byte-unchanged.**
  **Steps:** `--action health` on the same root; read the line beginning `Tool-call accuracy:`.
  **Expected:** ONE line — `Tool-call accuracy: 80.0% (12/15 action outcomes; unknown_action 2;
  unmeasured 0)` — with the numerator, the denominator and the literal phrase `action outcomes` on
  the same line, agreeing with F-1's JSON, and carrying **no `double_recorded` fragment**.
  **Fails if:** the line is rate-only, the phrase is missing, the denominator is a call count, the
  two renderings disagree (they must share ONE source), or a `double_recorded` fragment appears —
  that key is JSON-only, so its appearance means the present-arm line moved.
  **Data:** ST-1.

- [ ] **F-3 (R-1.3 / K1-3 · behavioural) — unknown-action failures move the rate DOWN and the
  declared-only figure is not printed.**
  **Steps:** pin `K1-b`, root `k1-unknown`: 10 successes, 2 declared-action failures, 8
  unknown-action failures.
  **Expected:** `rate` 0.5, `denominator` 20, `unknown_action` 8; the report prints **no** `83.3%`
  and **no** `10/12`. The denominator's population is **action-outcome records — successes +
  failures, including refused declared actions and unknown-action failures** — never attempts and
  never calls.
  **Fails if:** the rate is 83.3% (a declared-action-only population — the false green the operator
  ruling rejects), `unknown_action` is 0/absent, the denominator is 12, or BOTH figures print.
  **World it differs from:** a declared-action-only implementation reads 83.3% on this exact store.
  **Data:** ST-1.

- [ ] **F-4 (R-1.3 / K1-4 · behavioural) — the clean control reads 100%, with a measured zero.**
  **Steps:** pin `K1-c`, root `k1-clean`: 20 successes, 0 failures.
  **Expected:** `rate` 1.0, `denominator` 20, `unknown_action` **0** (the literal zero — the
  denominator is non-zero), `state` present.
  **Fails if:** the clean store reads anything but 100.0%, or `unknown_action` reads `absent`.
  **World it differs from:** without this leg F-3's down-move is satisfied by a rate that never
  moves up (a constant 0).
  **Data:** ST-1.

- [ ] **F-5 (R-1.4 / K1-5 · behavioural) — an uncountable outcome is `unmeasured` on BOTH failure
  tokens.**
  **Steps:** pin `K1-d`, root `k1-none-row`. **Leg 1:** 10 successes, 2 failures on a declared
  action that HAS a success event, 1 `state_machine.failure` whose `action` is a declared action
  whose map row is `None` (`health`). **Leg 2:** the same root plus one `blocked` event on the
  `audit` action's own name (declared, `None` row). **Leg 3:** the same root plus one `human.review`
  event with `outcome:"failed"` (declared, `None` row, failure token `failed`).
  **Expected:** Leg 1 — `denominator` 12, `unmeasured` 1, `unknown_action` 0, `rate` = **10/12 =
  0.833333…** (assert `numerator/denominator` to `1e-9`; human `83.3%`). Leg 2 — `denominator`
  **still 12**, `unmeasured` **2**. Leg 3 — `denominator` **still 12**, `unmeasured` **2**.
  **Fails if:** a `None`-row outcome lands in the denominator (13) or in `unknown_action` (1) — an
  `unmeasured` bucket that swallows unknowns, or a denominator that swallows the uncountable, is the
  hiding place AC1 forbids; **or either failure token is counted as a failure** — R-1.4 covers ANY
  `FAILURE_TOKENS` member on a `None` row, not `blocked` alone, and a `human.review` reject is an
  operator decision, not a machine failure.
  **World it differs from:** a reader treating every declared action as an outcome-owner counts 13
  on every leg; an arm reading only `blocked` on `None` rows misses leg 3 (the denominator stays 12
  for the wrong reason — nothing entered — rather than because the row is unobservable).
  **Data:** ST-1.

- [ ] **F-6 (R-1.5 / K1-6 · behavioural) — `state_machine.call` is on neither side, its `blocked`
  arm included.**
  **Steps:** pin `K1-e` over two roots: `k1-present` and `k1-present+calls` (identical, plus 50
  `state_machine.call` events with mixed `success`/`blocked` outcomes).
  **Expected:** `numerator`, `denominator`, `rate`, `unknown_action`, `unmeasured` and
  `double_recorded` are **byte-identical** between the two roots — in particular the call-heavy
  root's denominator is still 15.
  **Fails if:** the call-heavy root's denominator is 65 (or any value ≠ 15) or its rate moves.
  `state_machine.call` is in neither `MAPPED` nor `OWN` (it is not a declared action and no map row
  names it), so its entry-guard `blocked`/`success` verdict stays on neither side **by
  construction** — a `blocked` call that entered the failure side is exactly the >100% defect.
  **World it differs from:** the retired pair counts context reads as the denominator.
  **Data:** ST-1.

- [ ] **F-7 (R-1.6 / K1-7 · behavioural) — an empty outcome population is `unestablished`, and it
  renders no `unmeasured` key.**
  **Steps:** pin `K1-f`, root `k1-empty` (events present, but no outcome records: only
  `state_machine.call` + `phase.started`).
  **Expected:** `rate` null, `state` `unestablished`, `denominator` 0, and the human line reads
  exactly `Tool-call accuracy: unmeasured (0 action outcomes)`.
  **Fails if:** `0.0` or `1.0` prints, or the empty arm renders `unmeasured 0` / `unmeasured
  absent` — in the unestablished arm `unmeasured` is not rendered at all, and the word `absent`
  belongs to K5's components.
  **Data:** ST-1.

- [ ] **F-8 (R-1.7 / K1-8 · behavioural) — the old 300% fixture cannot exceed 100%.**
  **Steps:** pin `K1-g`, root `k1-old-ratio`: 3 `state_machine.failure` (unknown actions) + 1
  `state_machine.call`.
  **Expected:** `rate` 0.0 inside `[0,1]`, `denominator` 3, and no figure above 100% (no `300`)
  anywhere in either rendering.
  **Fails if:** any value > 1.0 prints, or the denominator is 1 (the call). The failure side now
  also includes refused/failed declared actions (R-1.10), so a correct implementation still reads 3
  here — no such record is present and the call enters neither side.
  **World it differs from:** the retired pair reads 300% on this exact store — this is the AC's
  named fixture.
  **Data:** ST-1.

- [ ] **F-9 (R-1.8 / K1-9 · behavioural) — the report states the coverage limit, all three gaps.**
  **Steps:** `--action health` on any K1 root; read the whole human output. Read it again on
  `k1-selfrecorded`'s second leg, where `double_recorded` is 1.
  **Expected:** a line (or lines) naming all three documented gaps: (a) an action producing NO
  outcome event is invisible (the literal `silent no-op` or `no outcome event`); (b) the unit is the
  outcome **record**; (c) the **double-record consequence** — an action that self-records a failure
  and then bails contributes two records, so the rate is over records and errs **low**, never high.
  **Fails if:** any of the three is absent, or a gap is expressed as an `unmeasured` count (a bucket
  suppresses a class; the ruling forbids it). Without (c) the printed `double_recorded` is an
  unexplained number and the over-count reads as a defect rather than a stated limit.
  **Data:** ST-1.

- [ ] **F-10 (R-1.9 / K1-10 · behavioural) — a project-status sync failure is `unmeasured`, not an
  unknown action.**
  **Steps:** pin `K1-i`, root `k1-sync-status`: 10 successes + 1 `state_machine.failure` carrying
  `site=sync-project-status` and NO `action`.
  **Expected:** `denominator` 10, `unmeasured` 1, `unknown_action` 0, `rate` 1.0.
  **Fails if:** the denominator is 11 (rate 0.909) or `unknown_action` is 1 — a side-effect failure
  is neither the action's failure nor an unknown action.
  **Data:** ST-1.

- [ ] **F-11 (R-1.1 map / K1-11 · structural) — the outcome-event map is TOTAL, ordered, and its
  failure vocabulary is declared.**
  **Steps:** pin `K1-k`; read its printed counts.
  **Expected:** `map rows=N == ACTION_SPECS=N`, with the map's action column **ordered**
  set-equal to `ACTION_SPECS`; a new action without a row reddens and a REORDER reddens; the same pin
  asserts `FAILURE_TOKENS == ["blocked","failed"]` verbatim.
  **Fails if:** the map is shorter than `ACTION_SPECS`, a row names an action absent from
  `ACTION_SPECS`, the comparison is set- rather than order-equality, or the token list is not
  asserted (a silent widening of the failure vocabulary is the class this clause closes).
  **Base:** `ACTION_SPECS` carries 41 entries at tip `79712c8d`
  (`.opencode/scripts/pipeline/src/commands/help.rs:42-84`). Quote the PIN's printed counts; never
  assert the literal 41 (G-550).
  **Data:** ST-1.

- [ ] **F-12 (R-1.10 / R-1.11 / K1-12 · behavioural) — a REFUSED declared action is a failed
  outcome, with three controls.**
  **Steps:** pin `K1-f2`, root `k1-refused`: 10 mapped successes + 2 refused declared actions
  (events named `transition` with `outcome:"blocked"`) + 1 `state_machine.failure` naming an
  undeclared action.
  **Expected:** `numerator` 10, `denominator` **13**, `rate` = **10/13 = 0.769230769…** (assert
  `numerator/denominator` to `1e-9`; human `76.9%`), `unknown_action` 1, `unmeasured` 0,
  `double_recorded` 0.
  **Control 1 (down-move):** the same store WITHOUT the two refusals reads **10/11 = 0.909090…**
  (`90.9%`) — denominator 11→13, rate moves DOWN.
  **Control 2:** adding `state_machine.call` events with `outcome:"blocked"` changes nothing (still
  10 / 13 / 1 / 0) — `state_machine.call` is in neither `MAPPED` nor `OWN`.
  **Control 3:** adding one `block` action event (`outcome:"success"`) moves the numerator 10→11 and
  the denominator 13→14 (`11/14 = 0.785714…`, `78.6%`) while the failure count (`denominator −
  numerator`) stays 3 — one success, never a failure.
  **Fails if:** the denominator is 11 (refusals dropped), the rate is 10/11 WITH the refusals
  present, a `blocked` `state_machine.call` enters (denominator 13+n), the `block` event lands on
  the failure side (failure count 4), or it counts twice on the success side (numerator 12).
  **Arm key:** the arm reads `MAPPED ∪ OWN` × `FAILURE_TOKENS` — never `ACTION_SPECS` alone. This
  case exercises the `OWN × blocked` cell; F-13 covers `MAPPED × failed` and F-14 `OWN × failed`.
  The fourth cell (`MAPPED × blocked`) is not produced by any handler (refusal sites emit the ACTION
  name even for `Alias` rows), so it has no fixture.
  **World it differs from:** pre-R-1.10 the dominant refusal shape (`blocked` on the action's own
  event — `app/transitions.rs` at eight guard sites, each returning `Ok(())`) is on NEITHER side of
  K1, the exact "population chosen to exclude the failures" defect.
  **Data:** ST-1 (`k1-refused` + `K1-f2`).

- [ ] **F-13 (R-1.13 / K1-13 · behavioural — DISCRIMINATING) — the success token is read PER MAP
  ROW, so a passing verdict enters the numerator.**
  **Steps:** pin `K1-f3`, root `k1-audit`: 4 `transition`/`success` records + 1
  `audit.verdict`/`passed` + 1 `audit.verdict`/`failed`.
  **Expected:** `numerator` **5**, `denominator` **6**, `rate` = **5/6 = 0.833333…** (assert
  `numerator/denominator` to `1e-9`; human `83.3%`), `unknown_action` 0, `unmeasured` 0,
  `double_recorded` 0.
  **Leg 2a (the passed leg moves the numerator):** the same store with the `passed` record REMOVED
  reads **4/5 = 0.8** — the `passed` token carries the fifth success.
  **Leg 2b (the `None`-row control):** adding a `human.review` event with `outcome:"failed"` leaves
  the denominator at **6** and raises `unmeasured` to **1**.
  **Fails if:** the rate reads **4/4 = 1.0** (the pre-correction world: a global
  `outcome == "success"` excludes every audit success from the numerator, and an
  `audit.verdict`/`failed` — not a `state_machine.failure`, token not `blocked` — is invisible on
  the failure side); the passed-removed leg does not drop to 4/5 (the token is not read per row); or
  the `human.review` reject enters the denominator (7) or `unknown_action` (1).
  **Why this case exists:** `audit-record` is the ONE action whose success token is not `"success"`
  (`app/audit.rs:351-353`), so a per-row token and a global token list read differently **here and
  nowhere else**. It reddens on the build as it stands.
  **World it differs from:** the current build reads `4/4 = 1.0` on this exact store.
  **Data:** ST-1 (`k1-audit` + `K1-f3`).

- [ ] **F-14 (R-1.14 / K1-14 · behavioural — DISCRIMINATING) — a self-recorded failure counts, and
  a double record is PRINTED, never suppressed.**
  **Steps:** pin `K1-f4`, root `k1-selfrecorded`: 6 successes + 1 `remove-worktree` event with
  `outcome:"failed"` and **no** `state_machine.failure`.
  **Expected:** `numerator` 6, `denominator` **7**, `rate` = **6/7 = 0.857142…** (assert
  `numerator/denominator` to `1e-9`; human `85.7%`), `double_recorded` **0**.
  **Leg 2:** add a `state_machine.failure` with `action:"remove-worktree"` — the denominator becomes
  **8** (`6/8 = 0.75`), `double_recorded` **1**, and **neither** record is suppressed.
  **Fails if:** the first leg reads **6/6 = 1.0** (the pre-correction world, where an action's own
  `failed` record was invisible because the arm read only `state_machine.failure` or `blocked`); or
  the second leg reads 7 with `double_recorded` 0 — a suppression rule cannot tell that pair from a
  failure that produced only the dispatcher record, which is why R-1.14 forbids suppressing; or
  `double_recorded` is absent from the JSON.
  **Direction note:** the over-count errs **low** (a lower rate), the safe direction for a metric
  whose failure mode is reading green — but it must be **visible**, which is why the count is
  printed and F-9 states the consequence.
  **World it differs from:** the current build reads `6/6 = 1.0` on the first leg.
  **Data:** ST-1 (`k1-selfrecorded` + `K1-f4`).

## K2 — pass^k derived from the observed first-pass rate (R-2)

- [ ] **F-15 (R-2.1 / K2-1 · behavioural) — `p`, `k` and `p^k` are printed, and `p^k` is `p**k`.**
  **Steps:** pin `K2-a`, root `k2-p50` (2 specs, both passed, one carrying a rework transition, so
  `p` = 0.5). Read `pass_k` and the human `Pass^` line.
  **Expected:** JSON {`p` 0.5, `k` 3, `value` 0.125, `state` present}; human
  `Pass^3: 12.5% (p=50%, k=3)`; the two agree to `1e-9`.
  **Fails if:** `value` is absent, the human line omits `p` or `k`, or the renderings disagree.
  **Data:** ST-2.

- [ ] **F-16 (R-2.4 / K2-2 · behavioural) — RECOMPUTED from the printed `p` and `k`, on three
  stores.**
  **Steps:** pin `K2-b` over `k2-p50` (p=0.5), `k2-p40` (5 specs, 2 first-pass), `k2-p100` (1 spec,
  first-pass). For each, take the PRINTED `p` and `k`, compute `p**k` by hand, compare.
  **Expected:** 0.125, 0.064, 1.0 — the printed `value` equals the hand recomputation on EVERY
  root, within `1e-9`.
  **Fails if:** the value is constant across roots (a hardcoded 0.125 reddens the p=0.4 and p=1.0
  legs), or it differs from the recomputation.
  **World it differs from:** a representative constant passes any shape check — this case is the
  one that refuses it.
  **Data:** ST-2.

- [ ] **F-17 (R-2.2 / K2-3 · behavioural) — `k` is stated, defaults to 3, and the label's exponent
  moves with it.**
  **Steps:** same `k2-p50` root; run with no `--k`, then with `--k 5`.
  **Expected:** absent `--k` → `k` 3 and the label `Pass^3`; `--k 5` → `k` 5, `value` 0.03125, label
  `Pass^5`.
  **Fails if:** the label stays `Pass^3` at `--k 5` (only the number moved), or `--k` is ignored.
  **Data:** ST-2.

- [ ] **F-18 (R-2.2 / K2-4 · behavioural) — `k` outside `1..=20` is refused by name, and `--k` is
  refused on every verb but `health`.**
  **Steps:** `--k 0`, `--k 21`, `--k abc` on `health`; then `--k 5` on `metrics`.
  **Expected:** non-zero exit; the message names `--k` and the offending value; no figure printed.
  On `metrics --k 5` the message names BOTH `--k` and `metrics`.
  **Fails if:** `--k 0`/`--k 21` is accepted (a silent clamp is a fabricated population),
  `metrics --k 5` is silently ignored (an accepted-and-discarded flag is the trap the next reader
  falls into), or the refusal is a panic/backtrace rather than a named refusal.
  **Data:** ST-2.

- [ ] **F-19 (R-2.3 / K2-5 · behavioural) — an empty spec population is `unmeasured`.**
  **Steps:** root `k2-empty` (no spec issues).
  **Expected:** `pass_k.value` null, `state` `unestablished`, human `Pass^3: unmeasured`.
  **Fails if:** `0.0` prints.
  **Data:** ST-2.

- [ ] **F-20 (R-2.3 / K2-6 · behavioural) — `p` = 0.0 is MEASURED while `p^k` is `unmeasured`.**
  **Steps:** root `k2-nopass` (2 specs, none passed).
  **Expected:** `pass_k.p` **0.0** (measured over 2 specs) and `value` **null** / `unmeasured`.
  **Fails if:** `value` is 0.0 — the naive computation, and exactly the AC's "never 0" clause.
  **World it differs from:** without this case the two unmeasured arms are indistinguishable from a
  measured zero.
  **Data:** ST-2.

## K4 — p50 / p95 beside the mean, with a stated nearest-rank method (R-3)

- [ ] **F-21 (R-3.1 / K4-1 · behavioural) — the four figures come from ONE vector.**
  **Steps:** pin `K4-a` on any K4 root; read `latency` and `little_law.completed_specs`.
  **Expected:** `latency` = {`n`, `mean_hrs`, `p50_hrs`, `p95_hrs`, `p50_state`, `p95_state`,
  `method`}; `latency.n` equals `little_law.completed_specs` on EVERY root; the human line prints
  n, p50, p95 and the mean.
  **Fails if:** `n` disagrees with `completed_specs` (a second vector), or the human line omits any
  of the four figures.
  **Data:** ST-3.

- [ ] **F-22 (R-3.3/3.4 / K4-2 · behavioural) — nearest-rank exact values on a heavy-tailed n=20.**
  **Steps:** pin `K4-b`, root `k4-n20`: 20 completed specs with cycles 1,2,…,18,100,200 h.
  **Expected:** `n` 20, `p50_hrs` **10.0**, `p95_hrs` **100.0**, `mean_hrs` **23.55** (±0.01);
  `mean` is more than 3× below `p95`.
  **Fails if:** `p95` reads `200.0` (a `max` implementation) or `105.0` (linear interpolation) —
  three implementations, three readings, and only nearest-rank reads 100.0 — or `p50` ≠ 10.0.
  **Formula (hand-checkable):** `p_q = sorted[ceil(q*n)-1]`, 0-indexed; `ceil(0.95*20)-1 = 18` →
  the 19th smallest = 100; `ceil(0.5*20)-1 = 9` → 10.
  **Data:** ST-3.

- [ ] **F-23 (R-3.4 / K4-3 · behavioural) — n=19 measures p50 and refuses p95.**
  **Steps:** pin `K4-c`, root `k4-n19` (19 cycles: 1..18 + 100 h).
  **Expected:** `p50_hrs` 10.0 measured; `p95_hrs` null, `p95_state` unmeasured, the literal
  `n too small` present, the floor stated.
  **Fails if:** a p95 prints at n=19 (a sample maximum presented as a percentile).
  **Data:** ST-3.

- [ ] **F-24 (R-3.3/3.4 / K4-4 · behavioural) — the branch PAIR in one reading (n=10).**
  **Steps:** pin `K4-d`, root `k4-n10` (cycles 1..10).
  **Expected:** `p50_hrs` 5.0 measured **and** `p95` unmeasured in the SAME output.
  **Fails if:** both are measured (no p95 floor) or both unmeasured (the p50 floor mis-applied to
  it).
  **Data:** ST-3.

- [ ] **F-25 (R-3.3 / K4-5 · behavioural) — the p50 floor is INCLUSIVE at n=3.**
  **Steps:** pin `K4-e`, root `k4-n3` (cycles 2, 4, 9).
  **Expected:** `p50_hrs` 4.0 measured; `p95` unmeasured.
  **Fails if:** p50 is unmeasured at n=3 (an exclusive floor), or reads 4.5 (interpolation).
  **Data:** ST-3.

- [ ] **F-26 (R-3.5 / K4-6 · behavioural) — n=2 measures neither percentile.**
  **Steps:** pin `K4-f`, root `k4-n2`.
  **Expected:** BOTH percentiles unmeasured with `n too small`.
  **Fails if:** either percentile prints.
  **Data:** ST-3.

- [ ] **F-27 (R-3.5 / K4-7 · behavioural) — n=1 is never a distribution.**
  **Steps:** pin `K4-g`, root `k4-n1`.
  **Expected:** BOTH percentiles unmeasured.
  **Fails if:** `p50` equals the single observed value.
  **World it differs from:** the unfloored formula `sorted[ceil(0.5*1)-1]` returns that value.
  **Data:** ST-3.

- [ ] **F-28 (R-3.2 / K4-8 · behavioural + structural) — the METHOD is stated once and pinned.**
  **Steps:** pin `K4-h`; read the JSON `latency.method` and the human latency line.
  **Expected:** the method string is present in BOTH renderings, byte-identical, naming
  `nearest-rank`, the formula and BOTH floors (`n>=3`, `n>=20`).
  **Fails if:** `method` is absent from either rendering, the two differ (two sources), or it omits
  a floor.
  **World it differs from:** an unstated method makes p95 unreproducible — the AC's stated reason
  for existing.
  **Data:** ST-3.

## K5 — human-intervention rate with its raw count (R-4)

- [ ] **F-29 (R-4.1 / K5-1 · behavioural) — rate, raw intervened count, raw ACTION count and
  denominator in one line.**
  **Steps:** pin `K5-a`, root `k5-known`: 4 specs; spec1 one `unblock`, spec2 one `human.review`,
  spec3/spec4 none.
  **Expected:** `rate` 0.5, `intervened_specs` 2, `denominator` 4, `raw_action_count` **2**,
  `unblock_events.count` 1, `human_review_events.count` 1; human `Human intervention: 50.0% (2/4
  specs; unblock 1, human.review 1)`.
  **Fails if:** the raw count is omitted (it is its own key — the "twice in the raw count" clause
  must be observable without the reader adding two numbers), the denominator is the tracked-issue
  count, or the rate is `events/denominator` (a per-event ratio).
  **Data:** ST-4.

- [ ] **F-30 (R-4.2 / K5-2 · behavioural) — the components are reported SEPARATELY.**
  **Steps:** same root; read `human_intervention.unblock_events` and `.human_review_events`.
  **Expected:** each component under its OWN key with its own `state`/`count`, never merged into one
  number; a store with only unblocks keeps `human_review_events` a separate object.
  **Fails if:** one component's count is the sum of both, or a component key disappears when it is
  empty (F-31's reading then becomes impossible).
  **Data:** ST-4.

- [ ] **F-31 (R-4.3 / K5-3 · behavioural) — an ABSENT component reads `absent`, never `0`.**
  **Steps:** pin `K5-c`, root `k5-unblock-only` (unblocks present, no `human.review`).
  **Expected:** `human_review_events.state` `absent`, `count` **null**; `raw_action_count` **1**
  (the one unblock — the absent component contributes nothing, not a zero); the human rendering
  prints the literal `human.review absent`, and no `0` in that position.
  **Fails if:** `count` is 0 (a fabricated zero) or the key is omitted (indistinguishable from "not
  measured"), or `raw_action_count` is 0.
  **World it differs from:** a `COALESCE`-style counter prints 0 — an inferred intervention is a
  fabricated numerator.
  **Data:** ST-4.

- [ ] **F-32 (R-4.4 / K5-4 · behavioural) — a two-action spec counts ONCE in the rate and TWICE in
  the raw count.**
  **Steps:** pin `K5-d`, root `k5-two-action`: 4 specs, spec1 carries TWO qualifying events
  (2 `unblock`), the rest none.
  **Expected:** `rate` 0.25 (ONE intervened spec), `intervened_specs` 1, `raw_action_count` **2**,
  `unblock_events.count` 2.
  **Fails if:** the rate is 0.5 (per-event), or `raw_action_count` is 1 (deduped away) — the rate
  dedupes per SPEC while the raw count keeps every action.
  **Data:** ST-4.

- [ ] **F-33 (R-4.5 / K5-5 · behavioural) — `manual close` is not a component.**
  **Steps:** pin `K5-e`, two roots differing ONLY in that every spec in the second carries a
  `close-issue` event.
  **Expected:** the rate is IDENTICAL (0.0 over a non-zero denominator) in both, `raw_action_count`
  0 in both, and the human line names exactly the two components (`unblock N, human.review …`) with
  no `manual close` / `close` component.
  **Fails if:** adding `close-issue` moves the rate or the raw count (a 100%-by-construction
  component), or a third component appears beside the two.
  **World it differs from:** the retired component reads 100% on every spec, forever.
  **Data:** ST-4.

- [ ] **F-34 (R-4.6 / K5-6 · behavioural) — an empty spec population is `unmeasured`.**
  **Steps:** root `k5-empty` (no spec issues).
  **Expected:** `rate` null, `state` `unestablished`, human `unmeasured` — never `0`.
  **Fails if:** `0.0` prints.
  **Data:** ST-4.

## Cross-cutting — isolation, read-only, no new instrumentation, regression

- [ ] **F-35 (seam / X-1) — the fixture-root seam isolates, and the real record is untouched.**
  **Steps:** record the line count of `.opencode/state/issues/3365.jsonl` and the output of
  `--action verify`; run the FULL harness; re-read both.
  **Expected:** identical line count and `INTEGRITY: OK`; every store case above ran on a throwaway
  root (`New-MockHealthStore`), `FREDO_MOCK_STORE` was restored in `finally`, and the root was
  removed after.
  **Fails if:** a pin's fixture lands in the real store, or the real store's line count moves.
  **This case supplies what production supplies and is NOT evidence that the product isolates
  itself** (G-525).
  **Data:** ST-1 (the seam exists at `test-scripts.ps1:3406-3458`).

- [ ] **F-36 (structural / X-2) — the four reads append nothing.**
  **Steps:** run `--action health --json`, `--action health`, `--action metrics --all --json` and
  `--action metrics --issue 3365 --json` back to back; then `--action verify`; re-read the issue
  log's line count.
  **Expected:** `INTEGRITY: OK`; the line count is unchanged; the outputs carry no write token
  (`TRANSITIONED`, `COMMENTED`, `CREATED`, `NO-OP`, `DISPATCH RECORDED`).
  **Fails if:** a read appends an event — a KPI changed by being read is self-referential.
  **Data:** ST-1..ST-4 (no new emit site).

- [ ] **F-37 (structural / X-3) — no new instrumentation.**
  **Steps:** `git diff origin/main...HEAD -- .opencode/scripts/pipeline/src/` and
  `git diff --name-only origin/main...HEAD -- apps/`.
  **Expected:** no added `append_event` / `append_event_attrs` / `append_machine_event` call site,
  no new `event_name` literal, no new key inserted into an existing event's attributes; the `apps/`
  diff is EMPTY.
  **Fails if:** an emit site is added (the diff is read-side only) or an attribute is added to an
  existing event. **`double_recorded` is a READ-side count, not an emitted attribute** — a
  `double_recorded` key appearing in an event's `attributes` is exactly this case's failure.
  **Data:** ST-1..ST-4.

- [ ] **F-38 (structural / X-4) — the pre-existing harness pins stay green and the total does not
  drop.**
  **Steps:** run the full harness; compare `Total:` with ST-6's recorded pre-flight baseline in the
  `## Development Summary`.
  **Expected:** `Passed:` equals `Total:` with no `Failed:` line, and these pins still PASS
  **unmodified**: `health report exposes first-pass rate and guard fires`, `health separates block
  actions from guard refusals (spec hygiene)`, `health WIP is the in-flight population, not the
  tracked total`, `health cycle is planning->done and queue wait is backlog alone`, `health blocked
  count carries its denominator and rate`, `Little's Law reports INCONSISTENT outside the band`,
  `Little's Law reports CONSISTENT inside the band`, `health retires the story-point-normalised
  rework intensity`; `Total:` ≥ the recorded baseline.
  **Fails if:** any named pin reddens, or the total drops (lost coverage).
  **World it differs from:** this slice corrects NO existing figure and moves no shared computation,
  so a red named pin means a new KPI leaked into one (e.g. a percentile helper reused by
  `little_law`).
  **Data:** ST-6 (the recorded baseline).

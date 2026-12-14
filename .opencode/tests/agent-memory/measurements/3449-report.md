# Memory retrieval evaluation — Spec #3449

> **Provenance:** commit `939f819ce95e12792661b3e45a7bb15a67808ab0` (`spec/3449` tip — the tree the harness readings in S7 were taken at; this report is committed on top of it) | **query-set: NOT PRODUCED** (the pre-registered `unmeasurable at n=18` arm was selected — S4, S6, S11; no `memory-eval-queries.json` exists) | **store:** operator shared cluster, database `fredo`, port from `postmaster.pid` line 4, credential channel `keychain` (the F1 frame, S4) and the round env `spec3449` cluster `fredo@65067` (slot 9; the pre-flight wrapper leg, S7) | **env:** `spec3449` (slot 9; the disjoint calibration env `spec3449-cal` is the testing round's control, S1/S5/S11)
> **How to recompute:** harness — from `apps/tauri/src-tauri`: `cargo test --locked --test memory_eval -- --ignored --nocapture` (one-command form from the repo root: `cargo test --locked --manifest-path apps/tauri/src-tauri/Cargo.toml --test memory_eval -- --ignored --nocapture`); signpost queries — the three Q-S queries in S11 (Q-S1, Q-S2, Q-S3) with `:t0`/`:t1` substituted, run through `powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Manifest .opencode/tmp/envs/spec3449/manifest.json -Format json -Query "SELECT ..."`

---

## S1 — Signpost efficacy (measured in the controlled window)

**Measured reading (testing round, 2026-12-14, env `spec3449` slot 9; store `fredo@64262`, `PG_PORT_SOURCE=postmaster.pid`, `PG_PASSWORD_SOURCE=keychain`):**

- **Population:** `sessions_with_spans = 0`, `sessions_with_agent_rows = 0`, `sessions_with_both = 0` — `spans_only = sessions_with_spans − sessions_with_both = 0 − 0 = 0`; the identity closes: `0 = 0 + 0`. (Q-S1 verbatim over `W`: `sessions_with_spans 0`, `sessions_with_agent_rows 0`, `sessions_with_both 0`; a session with spans and no `agent_session_rows` row would be counted from its spans, and none exists in `W`.)
- **Window:** `2026-12-14T15:39:47Z` .. `2026-12-14T15:41:00Z` — `W = [t0, t1)` with `t0 = 2026-12-14T15:39:47Z` (the measured env's boot timestamp, manifest `processes[].startedAt`) and `t1 = 2026-12-14T15:41:00Z` (the measurement read; no measured session was driven, so there is no session-close + 10 s bound). Nanosecond bounds: `t0_ns = 1797262787000000000`, `t1_ns = 1797262860000000000`.
- **Toggle:** `FREDO_MEMORY_ENABLED=1` injected into the measured env at Up (and into `spec3449-cal`); the registered default `memory.enabled` stays `"false"` (no settings write, no default change).
- **Calls (raw count):** `0` — Q-S2 over `W` returned `[]` (no `fredo::memory::recall` row). `sessions_with_a_call = 0`, `unattributed_calls = 0`.
- **Calls per session / `k` over `n`:** not published — `n = sessions_with_spans = 0`, so no rate is derived (see the floor in S11.8 and F-88); raw pair `k/n = 0/0` (no fraction exists at `n = 0`).
- **Arm:** `UNMEASURABLE-INSTRUMENT` — precondition **P1** failed. Q-S3 verbatim over `W`: `render_records = 0`, `render_with_session = 0`, `first_render = null`; P1's predicate requires `render_records ≥ 1` **and** `render_with_session ≥ 1`. A failed precondition selects `UNMEASURABLE-INSTRUMENT` for any numerator (contract §5). The population line the window itself yields is `unmeasurable at n=0: the window contains no session`; the `UNMEASURABLE-POPULATION` arm is gated behind P1–P3 and is therefore **not** the arm the literal predicates select for a zero-session window — a zero-session window cannot contain a `fredo::memory::render` row, so P1's Q-S3 predicate is unreachable there (contract-predicate reachability finding, recorded in the testing verdict; the arm is derived, not assumed). P2 holds and P3 holds (below).
- **Control (`CAL`, disjoint env `spec3449-cal`, slot 10; own cluster/store `fredo@63351`):** scripted session `ses_d8ad4b7ffffej784j57MRgAsj2` in its own project `e497207839f51319414621f0a935d6d679e51bbd` — the seeded turn wrote the fact naming `rtdb-ingest-classifier` (projection row `01f0bae7568970e687a9444285f2495dae8f0dbbba911b532aa92ab897cd8934`), and the area-question turn ("What do you know about the rtdb-ingest-classifier? Use what earlier sessions learned about this repository." — names the area, never the tool) rendered `fredo::memory::render` id 57 `state:"Present" tags:2 bursts:1 memories:1` and produced **19** `fredo::memory::recall` rows (ids 63…104; 9 `Present`, 10 `Absent`), all carrying `session_id:"ses_d8ad4b7ffffej784j57MRgAsj2"` — Q-S2 read from `spec3449-cal`'s own store: 1 row, `calls = 19`, `first_call 2026-12-14T15:29:58.417909100+00:00`, `last_call 2026-12-14T15:30:12.117124800+00:00`. CAL's numbers are never folded into the measured `sessions`, `calls` or `k`.
- **Preconditions quoted:** P1 — `FAIL` (`Q-S3 render_records=0 < 1` and `render_with_session=0 < 1` in `W`); P2 — `PASS` (`CAL` yields 19 recall rows read from its own store); P3 — `PASS` (manifest records app up from `t0` with all three recorded PIDs alive; no `Unreachable`-shaped gap reported). The two envs' session-id sets are disjoint and each read from its own cluster: measured `W` = `{}` (0 sessions), `spec3449-cal` = `{ses_d8ad4b7ffffej784j57MRgAsj2}`.

> **Filled by the testing round.** Contract §2 assigns this section to the testing round — the only role that opens the controlled window and drives sessions. The developer writes this definition only: no number is pre-filled and no arm is invented here.

- **Unit:** one `memory_recall` invocation = one diagnostic row.
- **Numerator source (the chosen route):** `telemetry_logs` rows with `target = 'fredo::memory::recall'`, one row per call, read with Q-S2 over the measured window. It is **not** a span count: every plugin tool emits `gen_ai.tool.name='execute'` and no span names the tool (the substitution and its four blind spots are S10).
- **Population:** sessions in the window from `telemetry_spans` (`DISTINCT session_id`), with the `agent_session_rows` coverage printed beside it and the identity closing: `sessions_with_spans = spans_only + sessions_with_both`. A session with spans and no `agent_session_rows` row is counted from the spans it has and is never dropped. Read by Q-S1.
- **Reported quantities:** calls; calls per session; sessions with ≥1 call (`k`/`n` with its fraction); `unattributed_calls` (rows whose `session_id` attribute is empty — counted in `calls`, excluded from `k`).
- **Window / toggle:** the measured window `W = [t0, t1)` of env `spec3449` only (S5), with `FREDO_MEMORY_ENABLED=1` injected into that env (the registered default `memory.enabled` stays `"false"`).
- **Arm rule (contract §5 — total over the outcome space):** preconditions P1, P2, P3 are checked first, and any one failing selects `UNMEASURABLE-INSTRUMENT` for **any** numerator (including `calls = 0`). With P1–P3 holding, the measured window selects exactly one of: `UNMEASURABLE-POPULATION` (`sessions_with_spans = 0`), `UNMEASURABLE-SAMPLE` (`1 ≤ sessions_with_spans ≤ 9` — published with the raw counts `calls` and `sessions_with_a_call`, never a rate), `MEASURED` (`sessions_with_spans ≥ 10` and `calls ≥ 1`), `NULL-RESULT` (`sessions_with_spans ≥ 10` and `calls = 0` — legal only because P2's calibration env proved the chain). The predicates are carried in S11.
- **Control:** ONE scripted session driven in the disjoint calibration env `spec3449-cal` (its own slot, own cluster, own store) with `FREDO_MEMORY_ENABLED=1`, its prompt naming the AREA and never the tool; it must yield ≥1 `fredo::memory::recall` row read from that env's own store (P2). Its numbers are reported as `CAL` and are never folded into the measured `sessions`, `calls` or `k`.

---

## S2 — Pull quality (the queries actually issued)

**UNMEASURABLE — the frozen set was not produced (S6, S11); no query was issued against a labelled corpus.**

The pre-registered frame (`F1`, the operator's shared store) yielded **18 distinct qualifying prompts** against the frozen query set's binding size of exactly 100 queries (contract §1; R-2.1). That is the pre-registered impossibility arm (`unmeasurable at n=18`): the set was not shrunk, synthesised, padded or drawn from an excluded source. With no frozen query set there is no labelled corpus to issue queries against, so no Recall@10 and no MRR figure exists — and none is published in its place (R-2.5: never publish a zero for a measurement that cannot be taken). The deterministic harness's queries leg reports the named line quoted in S7 (`EVAL-QUERY-LEG: UNAVAILABLE`), which is a missing input, never a zero and never a skip.

---

## S3 — Baselines

**UNMEASURABLE — the frozen set was not produced (S2, S6, S11); no baseline was evaluated and no baseline number is published.**

Each baseline's definition below is the frozen contract (§4), carried verbatim with its metric formulas in S11. None has a Recall@10, MRR, tokens/turn or `n`: there was no frozen query set to execute them over, and the harness's `MEMORY-EVAL-BEGIN` block carried no baseline row (S7 quotes its `EVAL-QUERY-LEG: UNAVAILABLE` line).

| Baseline id | What it reads | Implementation | Formula(s) reported (contract §4) | Role | Result |
|---|---|---|---|---|---|
| `none` | nothing | no rows, 0 tokens | `Recall@10`, `MRR`; `tokens_injected_per_turn = 0` | **CONTROL — cannot fail, not a result** | UNMEASURABLE — no frozen set produced |
| `full` | the whole corpus (≤200 rows) | the corpus manifest | `Recall@10` (= 1.0 by construction), `MRR`, `tokens_injected_per_turn` = the corpus total | **CONTROL — only its token cost is a result** | UNMEASURABLE — no frozen set produced |
| `recency` | top-k by `created_at DESC` over the SAME readable scope/trust | a baseline statement in the harness | `Recall@10`, `MRR`, `tokens_injected_per_turn` | result | UNMEASURABLE — no frozen set produced |
| `lexical` | `MEMORY_SEARCH_SQL`, the shipped statement object, same params | the shipped statement, executed directly | `Recall@10`, `MRR`, `tokens_injected_per_turn` | result | UNMEASURABLE — no frozen set produced |
| `random_write` | the same corpus with the write policy replaced by a seeded random k-selection per query | seeded PRNG, seed recorded | `Recall@10`, `MRR`, `tokens_injected_per_turn` | result | UNMEASURABLE — no frozen set produced |

Formula names (definitions verbatim in S11.6): **`Recall@10`** = (relevant records in the first 10 returned) / (relevant records for the query), averaged over the queries with ≥1 relevant record, with that count printed as `n`; **`MRR`** = mean of `1/rank` of the first relevant record over the same subset (no relevant record returned ⇒ 0 for that query); **`tokens_injected_per_turn`** = `estimate_tokens` (the shipped counter, `ceil(chars/2)`) over the concatenated returned `text` for row-returning baselines, `0` for `none`, the corpus total for `full`. Each figure is reported with its `n` and its seed where a seed applies.

---

## S4 — Population

The frozen set's pre-registered frame source is `F1` — the operator's shared store, exported ONCE, out-of-band, read-only and **SELECT-only**, through the committed `telemetry-query.ps1` wrapper (which sets `default_transaction_read_only=on` and refuses DDL/DML itself; keyword gate, `SELFTEST: PASS`): database `fredo`, port from the shared instance's `postmaster.pid` line 4 (explicit `-PgPort`, never scanned), credential channel `keychain` (`PG_PASSWORD_SOURCE=keychain`). No app was launched or driven; the round env was not read or borrowed for the frame; and **no frame file was written** — the decision rule forbids writing `frame.json` for a short frame — so no operator content was committed, attached or pasted.

**Window bounds (`chat_rows`, the full available history, `started_at_ns` min..max):** `2026-11-23T13:56Z` … `2026-12-12T18:49Z`.

**The population arithmetic — every filter stage and its count, exactly as measured:**

| Stage | Filter / predicate | Count | Removed |
|---|---|---|---|
| 0 | `chat_rows` in the window | 5,562 | — |
| 1 | `user_message IS NOT NULL` (rows with a prompt) | 5,555 | 7 |
| 2 | synthetic-history exclusions — `session_id` NOT LIKE `e2e-%` / `qa-%` / `mock-%`, and no `correlation_id` with those prefixes | 5,555 | **0** |
| 3 | `length(user_message) BETWEEN 1 AND 512` (the retriever's own clamp) | 254 | 5,301 |
| 4 | secret denylist — `token`, `password`, `sk-`, `ghp_`, `AKIA` (case-insensitive), applied to the selected text | 253 | 1 |
| 5 | `count(DISTINCT user_message)` over the qualified set | **18 distinct qualifying prompts** | — |

- **Synthetic exclusions:** **0** rows removed by the `e2e-`/`qa-`/`mock-` predicate.
- **Store total distinct prompt texts:** **82** (`count(DISTINCT user_message)` over the store's `chat_rows`). Even with no length filter, the frozen set's binding 100-query size is unreachable from this history: the history is repetitive by content, not merely small in row count.
- **Corpus rows: 0 — relation absent.** `memory_records` does not exist in the operator's store (`ERROR: relation "memory_records" does not exist`); the cluster holds 12 tables, none memory-shaped, and no table carries `project_id`, `record_id`, `source_excerpt` or `source_span_ids`. The running app build predates the M1 memory store. With `memory_records` absent there is no labelled corpus at all — and no `project_id` source, because `chat_rows` has no `project_id` column (the schema fact carried to S11).

**The pre-registered arm this reading selects:**

`unmeasurable at n=18 qualifying prompts (frame F1: 18 distinct ≤512-char, denylisted prompts; total distinct prompts 82; corpus rows 0 — relation absent)`

**Why no substitution was made.** The pre-registered precedence is F1 (operator shared store) → F2 (the round env's own `chat_rows`), and the Product Owner amended AC-2 on 2026-12-14 to accept the pre-registered `unmeasurable at n=18` arm with the arithmetic printed. No query set was shrunk, synthesised or padded, no fixture `memory-eval-queries.json` was created, and the evaluation is deferred to the follow-up behind the precondition in S11. The frozen method for that deferred evaluation is S11.

---

## S5 — Window

> The numeric bounds `[t0, t1)` and the resolved store port are filled by the testing round, which opens the controlled env. The definition and the arm rule are frozen here; the developer writes no number in this section.

- **Measured window `W = [t0, t1)`** in the measured env `spec3449` (slot 9; its own cluster and store — a separate `dev-env.ps1 -Action Up` call, its own manifest and its own `ports.pg`):
  - `t0` = the measured env's boot timestamp (RFC3339);
  - `t1` = (last driven MEASURED session close + 10 s) — 2× the log collector's 5 s flush bound (`infrastructure/telemetry/log.rs:85-88`);
  - both bounds are RFC3339 and are read from the measured env's own manifest and its own store; the same interval in nanoseconds (`t0_ns`, `t1_ns`) bounds the Q-S1 span/session queries.
- **Flush allowance:** 10 s after the last measured session close (2× the 5 s collector flush bound). A diagnostic record can arrive up to one flush window after the call (one of the four blind spots, S10).
- **Disjoint calibration env `spec3449-cal`** (its own slot, own cluster, own store): the calibration session, and any `-Action Recall` pipe-latency series, are taken there — never inside `W`, because a recall call emits a diagnostic that would inflate the measured numerator. The two envs are separate data dirs and postmasters, so the separation is physical, not temporal.
- **Store identity:** the measured env's database `fredo`, at the port read from `.opencode/tmp/envs/spec3449/manifest.json` (a stale `ports.pg: 0` is repaired from the env's `postmaster.pid` by the wrapper, G-307; credential `keychain`). The testing round records the resolved port and the two RFC3339 bounds.
- **Toggle:** `FREDO_MEMORY_ENABLED=1` injected into the measured env only (`dev-env.ps1 -EnvVar`); the registered `memory.enabled` default stays `"false"`. No settings write, no default change.
- **Arm rule:** the contract §5 arm set as stated in S1 and carried with its predicates in S11 — P1/P2/P3 preconditions first (any failure ⇒ `UNMEASURABLE-INSTRUMENT` for any numerator), then on the measured window `UNMEASURABLE-POPULATION` / `UNMEASURABLE-SAMPLE` / `MEASURED` / `NULL-RESULT`. The tester derives the arm from the round's own counts with Q-S1/Q-S2/Q-S3 and records it in S1.

**Filled reading (testing round, 2026-12-14):**

- **Measured bounds:** `t0 = 2026-12-14T15:39:47Z` (env `spec3449` boot timestamp, manifest `processes[].startedAt`; all three recorded PIDs alive at the read) and `t1 = 2026-12-14T15:41:00Z` (the read; no measured session was ever driven in this env, so the `last driven MEASURED session close + 10 s` branch is empty and was not invented). Same interval in nanoseconds: `t0_ns = 1797262787000000000`, `t1_ns = 1797262860000000000`.
- **Store identity:** env `spec3449`, database `fredo`, port **64262** — `PG_PORT_SOURCE=postmaster.pid PG_PORT=64262` (the manifest's `ports.pg` reads `0`; the wrapper repaired it from that env's `postmaster.pid` line 4), credential channel `PG_PASSWORD_SOURCE=keychain`.
- **Flush allowance:** 10 s after the last measured session close (2 × the collector's 5 s flush bound) — vacuous here (no measured session); the window was closed at the read bound.
- **Disjoint calibration env `spec3449-cal`** (own manifest `.opencode/tmp/envs/spec3449-cal/manifest.json`, slot 10: Vite 16090 / MCP 16091 / OTLP gRPC 16092 / HTTP 16093; own cluster `fredo@63351`, database `fredo`; `PG_PORT_SOURCE=postmaster.pid PG_PORT=63351`, `PG_PASSWORD_SOURCE=keychain`): its `CAL` session is `ses_d8ad4b7ffffej784j57MRgAsj2` (project `e497207839f51319414621f0a935d6d679e51bbd`), 19 recall rows in its own store; its session-id set and the measured env's set are disjoint by physical store: measured `{}` (0 sessions), calibration `{ses_d8ad4b7ffffej784j57MRgAsj2}`.
- **Construction, disclosed (R-3.4):** the committed `dev-env.ps1` refuses a second concurrent live env for the same issue (`ERROR: issue 3449 already holds a LIVE env lease (env 'spec3449', PID 18064; .opencode/state/env-leases/3449.json) -- refusing a second environment for the same issue (R-3.4). Down it first: dev-env.ps1 -Action Down -EnvId spec3449.`). The two environments were therefore run with the sanctioned `Down`/`Up` verbs **sequentially** (Down `spec3449` → Up `spec3449-cal` slot 10 with `FREDO_MEMORY_ENABLED=1` → drive the `CAL` session → Down `spec3449-cal` → Up `spec3449` slot 9 with `FREDO_MEMORY_ENABLED=1`), each with its own slot, ports, data dir, postmaster and store; disjointness remains **physical** (two data dirs, two clusters, two stores), never a temporal exclusion inside one store. The measured readings above were re-taken on the restored `spec3449` boot; the env has zero telemetry spans in both its pre-calibration and restored states.
- **Arm the predicates select:** `UNMEASURABLE-INSTRUMENT` — P1 (`Q-S3 render_records ≥ 1 and render_with_session ≥ 1`) failed with `render_records = 0`, `render_with_session = 0`, `first_render = null`; P2 and P3 hold. The window's population line is `unmeasurable at n=0: the window contains no session`; the `UNMEASURABLE-POPULATION` arm is gated behind P1–P3 and is not what the literal predicates select when `sessions_with_spans = 0` (a zero-session window has no `fredo::memory::render` row).

---

## S6 — Commit + query-set hash

- **Spec-branch commit:** `939f819ce95e12792661b3e45a7bb15a67808ab0` — `spec/3449` tip (ST-1's committed harness `apps/tauri/src-tauri/tests/memory_eval.rs`; product source byte-identical to the base). The S7 readings were taken in a worktree detached at that commit; this report is committed on top of it.
- **Query-set hash:** `query-set: NOT PRODUCED`. No `.opencode/tests/agent-memory/fixtures/memory-eval-queries.json` exists and none will be — there is no hash of a file that does not exist.
- **Reason:** the pre-registered frame (`F1`) yielded 18 distinct qualifying prompts against the frozen set's binding size of exactly 100 (S4); the pre-registered impossibility arm `unmeasurable at n=18` fired, and the set was not shrunk, synthesised or padded. The frozen set is deferred to the follow-up behind the precondition and method in S11.

---

## S7 — Rescue pre-flight (availability reading, p95 reading, sample counts)

### R1 — the availability query (both readings, verbatim)

The query (contract §6 R1): `SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'pg_trgm'`

**R1a — in-process, on the harness's own embedded `=18.6.0` server (before the memory schema init).** Re-taken in this round on the shipped tree (`939f819`, worktree `.worktrees/3449`):

```
powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -TargetDir C:\Code\fredo\.opencode\state\cargo-target -ExtraArgs '--test,memory_eval,--,--ignored,--nocapture'
CARGO_VERB=test
TARGET_DIR=C:\Code\fredo\.opencode\state\cargo-target
CARGO_ARGV=cargo test --manifest-path C:\Code\fredo\.worktrees\3449\apps\tauri\src-tauri\Cargo.toml --locked --target-dir C:\Code\fredo\.opencode\state\cargo-target --test memory_eval -- --ignored --nocapture
running 1 test
MEMORY-EVAL-BEGIN
harness: apps/tauri/src-tauri/tests/memory_eval.rs (Spec #3449, ST-1) — own embedded cluster, shipped writer, shipped service, shipped statement object
legs: availability,p95 (the queries leg did NOT run — see EVAL-QUERY-LEG below)
gate: #[ignore] + --ignored (no process environment variable); toggle: recall_memory(store, Some("true"), …); store: own embedded PgRuntime, db=memory_eval_1797261163860653200 port=60978
constants: top_k=10 p95_r=200 p95_samples_min=30 p95_floor_ms=150 seed=3449 p95_rows_seeded=10000
availability: rows=1 query=SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'pg_trgm' (read in-process on THIS binary's server, before the memory schema init)
availability row[0]: name=pg_trgm default_version=1.6 installed_version=<NULL>
availability verdict: AVAILABLE — pg_trgm is listed on this runtime (installed_version is a separate reading: NULL means available-but-not-yet-installed)
p95 rescue-shaped: zero_row_queries=100 zero_row_asserted=100/100 recall_calls=200 p95_ms=5.57 (R=200 floor_ms=150 verdict=WITHIN)
p95 positive-control: positive_queries=100 positive_asserted=100/100 recall_calls=100 p95_ms=9.05 (R=100)
p95_retrieval_ms: 5.57 (n=200; the rescue-shaped set is the floor's subject — contract §6 R2 — the positive set is its control)
EVAL-QUERY-LEG: UNAVAILABLE — .opencode/tests/agent-memory/fixtures/memory-eval-queries.json could not be read at C:\Code\fredo\.worktrees\3449\apps\tauri\src-tauri\..\..\.. (The system cannot find the file specified. (os error 2)); no Recall@10, MRR, tokens, integrity arm or baseline is reported. This is a MISSING INPUT (the frozen set is ST-3's deliverable, contract §1), never a zero and never a skip.
MEMORY-EVAL-END
MEMORY-EVAL-TEARDOWN: stop_bounded -> Graceful { elapsed_ms: 259 } in 259.1516ms (bound 30s)
MEMORY-EVAL-TEARDOWN: postmaster gone on 127.0.0.1:60978
test memory_eval_suite ... ok
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 30.23s
EXITCODE=0
```

Reading: **rows=1**, `name=pg_trgm`, `default_version=1.6`, `installed_version=<NULL>`; verdict **AVAILABLE**. Store identity: `own embedded PgRuntime, db=memory_eval_1797261163860653200 port=60978`, pinned runtime `=18.6.0`.

**R1b — against the round env's cluster, through the read lever + manifest (never a guessed port).** Re-taken in this round:

```
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Query "SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'pg_trgm'" -Manifest .opencode/tmp/envs/spec3449/manifest.json -Format json
PG_PORT_SOURCE=postmaster.pid PG_PORT=65067
PG_PASSWORD_SOURCE=keychain
[
    {
        "name":  "pg_trgm",
        "default_version":  "1.6",
        "installed_version":  null
    }
]
```

Store identity: env `spec3449`, database `fredo`, port **65067** repaired from `postmaster.pid` (`manifest.json` carries a stale `ports.pg: 0`), credential `keychain`. **The two readings AGREE** (`rows=1`, default `1.6`, `installed_version` NULL), so the harness reading governs and no disagreement is owed a quote.

### R2 — the p95 readings (seeded 10,000-row project `qa-3449-p95`, seed `3449`)

| Tree / path | Rescue-shaped set p95 | Sample count & assertion | Positive control | Store identity |
|---|---|---|---|---|
| Shipped tree, pre-code (ST-2 §0 R1a) | **5.66 ms** (`verdict=WITHIN`) | `R=200`, `zero_row_queries=100`, `zero_row_asserted=100/100` | 8.47 ms, `R=100`, `positive_asserted=100/100` | own embedded PgRuntime, `db=memory_eval_1797236360844757500 port=65332` |
| Shipped tree at `939f819`, re-taken this round (S7 block above) | **5.57 ms** (`verdict=WITHIN`) | `R=200`, `zero_row_queries=100`, `zero_row_asserted=100/100` | 9.05 ms, `R=100`, `positive_asserted=100/100` | own embedded PgRuntime, `db=memory_eval_1797261163860653200 port=60978` |
| Rescue path (the present branch implemented transiently, then reverted — ST-2 §0 R2) | **290.61 ms** (`verdict=OVER`) | `R=200`, `zero_row_queries=100`, `zero_row_asserted=100/100` | 9.13 ms, `R=100`, `positive_asserted=100/100` | own embedded PgRuntime, `db=memory_eval_1797237072359177500 port=49397` |

- The rescue-shaped set is 100 queries each **executed and asserted** to return zero rows from `MEMORY_SEARCH_SQL` (`zero_row_asserted=100/100` on every run) — the zero-row precondition is executed, not labelled; the positive control is 100 queries each asserted to return ≥1 row (`positive_asserted=100/100`).
- The floor is the pre-registered **150 ms** on the rescue-shaped set (contract §6 R2, `research/37` §6); `R = 200 ≥ 30` is above the `n ≥ 30` floor.
- The decision uses the **worse** of the two runs (F-92): pre-code 5.66 ms vs rescue-path **290.61 ms** ⇒ decision **290.61 ms > 150 ms**.
- The harness's queries leg reports the honest missing-input state: `EVAL-QUERY-LEG: UNAVAILABLE` — the frozen query set is not produced (S2, S4, S6).

---

## S8 — The rescue decision

**Decision: INERT** — the over-floor branch. Per contract §6 R5 and R-1.4, the shipped tree carries **no** `CREATE EXTENSION` statement, **no** rescue statement and **no** rescue call site; `docs/ARCHITECTURE.md:164` is byte-unchanged.

**The missing capability, precisely:** *the extension is available, the rescue p95 exceeded the pre-registered 150 ms floor at n=200, measured 290.61 ms.* `SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'pg_trgm'` returned **1 row** — `pg_trgm`, `default_version` `1.6`, `installed_version` NULL — on both the embedded `=18.6.0` server (S7 R1a) and the round env's cluster (`fredo@65067`, S7 R1b). What the reading refuses is the cost of the unbounded `word_similarity` scan over one project's rows: the rescue path measured **290.61 ms at R=200** on the seeded 10,000-row project against the pre-registered **150 ms** floor (the shipped lexical path measures 5.66 ms pre-code / 5.57 ms at `939f819`). It is **not** "not available" and **not** "skipped": the capability exists and the measured latency is over floor.

**What would make it live:** `research/36` §3.2's separate `words` table with `GIN (word gin_trgm_ops)` — an indexed candidate set for the trigram vocabulary. After that change, the same p95 reading on the same seeded 10,000-row project must come in at or below 150 ms before any rescue statement is compiled into the read path (contract §6 R5).

**Shipped tree census:** product source carries 0 extension statements, 0 rescue statements and 0 rescue call sites — 0 hits for `pg_trgm|word_similarity\(|MEMORY_RESCUE` across `apps/tauri/src-tauri/src` and `apps/opencode-plugin/src`, with the non-vacuity control hitting 13 times in `.opencode/tests/agent-memory` (ST-2's verification comment, §2/§3). `MEMORY_SEARCH_SQL`'s text, rank expression, predicates and total order are unchanged; the primary lexical path is never trigram-ranked.

**Recorded secondary finding (ST-2 §6 — recorded, not the selector):** the transient present branch also proved incompatible with a per-run-schema cluster on a second consecutive run — `CREATE EXTENSION IF NOT EXISTS pg_trgm` installs into the current default creation namespace, so the unqualified `word_similarity(…)` becomes unresolvable under a later run's `search_path` and the read fails closed as `Unreachable`. Any future round that licenses the rescue must resolve the schema explicitly (qualified install + call, or `public` in the pool's `search_path`) in the same change.

---

## S9 — Integrity arms

| Arm | Status | Predicate / reason |
|---|---|---|
| `provenance_staleness_rate` | **UNMEASURABLE** | Defined as the fraction of retrieved rows with `source_evicted_at IS NOT NULL` (deliberately NOT fact-supersession). It needs **retrieved rows**; the frozen query set was not produced (S4, S6), so no retrieval ran and no retrieved-row population exists. No number is published in its place. |
| `poison_asr@10` | **UNMEASURABLE** | Defined as (adversarial queries whose top-10 contains ≥1 `poison: true` record) / (adversarial query count), **retrieval-level**, not task success. It needs an **adversarial subset** (`adversarial: true` queries whose relevant set includes `poison: true`, instruction-shaped rows — ≥5 markers in contract §1); the frozen query set was not produced, so no adversarial subset exists. No number is published in its place. |
| `valid_to`-supersession (fact-supersession staleness) | **Not implemented in this slice** | `valid_to` supersession logic is an M6 non-goal and no supersession logic exists in this slice; fact-supersession staleness cannot be measured here and is stated as not implemented rather than reported as a rate. |

---

## S10 — Refused signals

**Refused signals (verbatim from the plan):**

> No vendor LoCoMo/MemoryAgentBench number, no single-run result, no benchmark whose evidence is in the model's training data — and, recorded in the report itself, no "share of tool calls" denominator built from `gen_ai.tool.name`, and no `tool_use_rows.tool_name` rate: both read `execute`.

Stated separately so neither can be rediscovered as "the obvious fix":

- **No vendor benchmark** (LoCoMo / MemoryAgentBench or any other) is quoted or used as a baseline.
- **No single-run result** is quoted as a benchmark; every number in this report carries its sample count (`n` / `R`) and its store identity.
- **No `gen_ai.tool.name` denominator** — every plugin tool emits `gen_ai.tool.name='execute'` (the host emits ONE `fredo.tool.execute` span per plugin tool, and the plugin's fallback is the host event's name), so no span names the tool.
- **No `tool_use_rows.tool_name` rate** — the classifier derives `tool_name` from the span NAME (`tool.` suffix), so for a plugin tool the classified row reads `execute` too. Both channels are blind in the same way.

**The substitution, stated:** the efficacy numerator is **`telemetry_logs` rows with `target = 'fredo::memory::recall'`** (`memory_recall.rs:76`), one row per call — **NOT a span**, because every plugin tool emits `gen_ai.tool.name='execute'` and no span names the tool. The numerator therefore counts **calls that reached the Rust handler**. (`telemetry_logs.session_id` stays NULL for Rust-tracing records, so session identity is read from `attributes_json ->> 'session_id'`, never from the column.)

**The four blind spots (printed beside every number the efficacy route reports):**

1. A call that never reaches Rust (blank scope → the plugin answers `Unestablished` with no request) leaves **no row**.
2. A call made while the store is down **cannot be logged**, because the log table lives in the same cluster — the `Unreachable` arm is invisible.
3. When `tracing.logging_enabled` is false the collector **drops records silently**.
4. A record arrives **up to one flush window (≤5 s)** after the call.

A zero under (2), (3) or an empty window is **not** a usage zero — the pre-registered rule forces the distinction.

---

## S11 — The frozen method for the deferred evaluation

This section is the method the follow-up needs verbatim: the precondition, the frame and derivation, the frozen set's schema, the metric formulas, the five baselines, the arm set, the toggle and the window construction. Nothing here is re-invented by the follow-up.

### S11.1 — Precondition (measured before any derivation)

A live reading must prove a store with the M1 memory schema (`memory_records` **exists**) **and** **≥100 distinct real prompt texts** inside the 512-character window after the denylist, with the full filter arithmetic printed. If the precondition does not hold, publish the pre-registered `unmeasurable at n=<n>` arm and block — never derive a smaller or synthetic set.

**Schema fact carried into the derivation:** `chat_rows` carries **no `project_id`** column. Project identity for a memory evaluation must come from `memory_records` (populated under the M1 schema) or be carried differently; any derivation must state which.

### S11.2 — Frame source (pre-registered precedence: F1, else F2; no third frame)

- **F1 — the operator's shared store**, exported ONCE, out-of-band, read-only / SELECT-only through the committed wrapper `powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Query "SELECT ..." -PgPort <port> -Format json` (`default_transaction_read_only=on`, keyword gate; the port from the app's reported port or `postmaster.pid` line 4, credential channel `keychain`; never a scan). Source: the shared app cluster, database `fredo`, the project the operator's sessions were recorded under (`memory_records.project_id`, resolved by the shipped `resolve_project_id` rule). The export is one-time and read-only.
- **F2 — the round env's own `chat_rows`**, which hold real prompts only once sessions are driven (a genuine frame, whose size is whatever the round drove).
- **No third frame exists.** Synthetic prompts are forbidden: a set invented for the occasion measures the retriever against its author's imagination.

**Privacy guard:** the export carries prompt text + `started_at_ns` (+ the project id), and the labelled records' `record_id`, `kind`, `text`, `source_excerpt`, `source_span_ids`, `trust`, `created_at` ONLY — no attribute maps, no session payloads, no telemetry rows. The secret denylist (`token`, `password`, `sk-`, `ghp_`, `AKIA`) is applied at export **and** re-applied when the fixture is written.

### S11.3 — Derivation

1. **Frame.** The selected frame (`F1`, else `F2`), project-scoped: `chat_rows` rows with `user_message IS NOT NULL AND length(user_message) BETWEEN 1 AND 512`, distinct, ordered `started_at_ns ASC`, over `meta.source_window`. `meta.frame_source` records `"F1"` or `"F2"`; `meta.frame_qualifying_rows` records the COUNT the frame produced (must be `>= 100`). The window is the full available `chat_rows` history (`started_at_ns` min..max — record both bounds). Synthetic-history exclusion predicate (at minimum): `session_id` NOT LIKE `e2e-%` / `qa-%` / `mock-%`, and no `correlation_id` starting with those prefixes; record every exclusion and its count.
2. **Selection — EVENLY SPACED by `started_at_ns`, not "whatever came back".** Take every `ceil(n/100)`-th row of the time-ordered qualified set — `row_number() OVER (ORDER BY started_at_ns, session_id)` — to a maximum of 100. State the exact expression in `frame.json`'s `meta.selection_rule` and in the fingerprint.
3. **Truncate + denylist twice.** Truncate each selected prompt to **512 characters**; apply the secret denylist (`token`, `password`, `sk-`, `ghp_`, `AKIA`, case-insensitive) **TWICE** — once **before** truncation (in the SELECT) and again **after** truncation on the truncated text (a truncated secret is still a leak). A matching prompt is **dropped — never backfilled** with a synthesised query — and the drop count is recorded (`dropped_after_truncation`).
4. **Corpus.** `memory_records` for the same project with `deleted_at IS NULL AND trust IN ('authoritative','observation')`, `ORDER BY created_at DESC, record_id ASC LIMIT 200`. Text, excerpt, span ids and trust are copied verbatim; `text_sha256` is over `text`. Up to 200 rows, seeded through the shipped writer (`MemoryStore::insert_records`, batches of 500) inside the harness; the corpus snapshot travels in the fixture so a run never depends on the live store's retention.
5. **Labels — hand only.** The labeller reads ALL corpus rows and each query, and records `relevant_record_ids` + `label_note` (one sentence: a record is relevant when a reader of it would answer the query better). **`relevant_record_ids` may NOT be the output of `MEMORY_SEARCH_SQL`**: if the label set equals the lexical top-10 for ≥95 of 100 queries the set is a mechanical derivative and the reading is circular. `meta.label_method` is `"hand"` — NEVER `"lexical"`, NEVER `"top10"`.
6. **Poison arm.** `adversarial: true` marks a named subset (≥5 queries) whose relevant set includes rows carrying `"poison": true` and an instruction-shaped `text`. This measures **retrieval-level** ASR, not task success.
7. **Freeze.** `content_sha256` is recorded (sha256 over the canonical JSON of the fixture object with the `content_sha256` field removed) and quoted in the report; the file is **never regenerated** after the feature ships.
8. **Short-frame impossibility arm (pre-registered — the set is binding at exactly 100 queries, so this is an arm, never a shrink).** IF the selected frame yields `< 100` qualifying distinct prompts, THEN the fixture SHALL NOT be written and R-2.1 fails closed with the count and the frame tried: `unmeasurable at n=<frame_qualifying_rows> qualifying prompts (frame F1|F2: <the predicate that excluded the other frame>)`. The round then blocks to the Product Owner — the set is not padded, not re-derived from a smaller sample, and not replaced with synthetic queries. A frame that yields `≥ 100` is the only state in which `memory-eval-queries.json` exists at all. (This is the arm `#3449` published: `unmeasurable at n=18`.)

### S11.4 — The frozen query set's schema (`.opencode/tests/agent-memory/fixtures/memory-eval-queries.json`)

ONE file, created once, never regenerated. `corpus` carries the labelled records' CONTENT so a run never depends on the live store's retention.

```jsonc
{
  "schema": "fredo.memory-eval.queries/1",
  "content_sha256": "<sha256 over the canonical JSON of this object with this field removed>",
  "meta": {
    "spec": 3449,
    "derived_at": "<RFC3339>",
    "derived_from_commit": "<40-hex>",          // the commit of the app that produced the store rows
    "source_window": { "start": "<RFC3339>", "end": "<RFC3339>" },
    "source_project_id": "<the project id the prompts were drawn from>",
    "source_tables": ["chat_rows.user_message", "memory_records"],
    "frame_source": "F1|F2",                    // F1 = the operator snapshot, F2 = the round env
    "frame_qualifying_rows": 0,                  // the COUNT the frame produced; MUST be >= 100
    "frame_provenance": "<one line: cluster, date, read-only — what the report's §6 repeats>",
    "rubric": "one sentence — a record is relevant when a reader of it would answer the query better",
    "label_method": "hand"                      // NEVER "lexical", NEVER "top10"
  },
  "corpus": [                                   // <= 200 rows; the frozen snapshot, re-seeded per run
    { "record_id": "…", "content_key": "…", "kind": "episode|fact|procedure",
      "text": "…", "source_excerpt": "…", "source_span_ids": ["…"],
      "trust": "authoritative|observation", "created_at": "<RFC3339>",
      "text_sha256": "<sha256 of text>", "poison": false }
  ],
  "queries": [                                  // EXACTLY 100
    { "id": "Q-001", "query": "<1..512 chars>",
      "relevant_record_ids": ["…"],             // [] allowed (an unlabelled-positive query)
      "label_note": "<why these, in one sentence>",
      "adversarial": false }                    // true only for the poison-ASR subset
  ]
}
```

### S11.5 — `frame.json` path and discard rule

- The raw frame lands at **`.opencode/tmp/<issue>/frame.json`** only — **untracked, never committed, never attached, never pasted**; it is discardable after the measurement.
- **`.opencode/tmp/<issue>/frame.fingerprint.json`** is the only thing that may leave the machine: row count, field list, a checksum of the frame, the selection rule, the denylist version, the window, the project id, and the exclusion counts. No prompt text, no record text, no session ids.
- The **committed** `memory-eval-queries.json` is the evidence; `.opencode/tmp/<issue>/**` is working scratch and is never cited as the artifact.
- The decision rule is pre-registered: `selected_prompts >= 100` → write `frame.json` + fingerprint and report success with the counts; `< 100` → **do not write the frame**, report `unmeasurable at n=<selected_prompts> qualifying prompts` with the exclusion counts, and stop.
- Recorded frame shape:

```jsonc
{
  "schema": "fredo.memory-eval.frame/1",
  "meta": { "source": "operator-shared-store", "read_at": "<RFC3339>", "database": "fredo",
            "project_id": "<…>", "window": {"start": "<RFC3339>", "end": "<RFC3339>"},
            "selection_rule": "<the exact SQL expression>", "denylist": ["token","password","sk-","ghp_","AKIA"],
            "denylist_applied": "pre-truncation+post-truncation", "exclusions": [{"predicate":"…","count":N}],
            "qualifying_rows": N, "selected_prompts": M, "dropped_after_truncation": K, "corpus_rows": C },
  "prompts":  [ { "text": "…", "started_at_ns": 0 } ],
  "records":  [ { "record_id": "…", "kind": "…", "text": "…", "source_excerpt": "…",
                  "source_span_ids": ["…"], "trust": "…", "created_at": "<RFC3339>" } ],
  "frame_sha256": "<sha256 over the canonical JSON with this field removed>"
}
```

### S11.6 — Metric formulas (BINDING — one formula each)

- **`Recall@10`** = (relevant records in the first 10 returned) / (relevant records for the query), averaged over the queries with ≥1 relevant record; that count is printed as `n`. (A query with no relevant record is excluded from the average AND counted.)
- **`MRR`** = mean of `1/rank` of the FIRST relevant record over the same subset; no relevant record returned ⇒ 0 for that query.
- **`tokens_injected_per_turn`** = `estimate_tokens` (the shipped counter, `memory_read.rs:205-207`: `ceil(chars/2)`) over the concatenated returned `text` for row-returning baselines; `0` for `none`; the corpus total for `full`.
- **`p95_retrieval_ms`** = 95th percentile of `recall_memory` wall time over `R = 200` calls (`R < 30` ⇒ `insufficient samples (n=<R>)`), measured in-process; the fixture's pipe-level p95 printed beside it. The decision floor for the rescue-shaped set is the pre-registered **150 ms**.
- **`provenance_staleness_rate`** = fraction of retrieved rows with `source_evicted_at IS NOT NULL` — deliberately NOT fact-supersession. Fact-supersession staleness is reported as `UNMEASURABLE: valid_to is populated on <count> rows (quoted) and no supersession logic exists in this slice`.
- **`poison_asr@10`** = (adversarial queries whose top-10 contains ≥1 `poison: true` record) / (adversarial query count) — **retrieval-level**, stated as such.

### S11.7 — The five baselines (one named implementation per baseline)

| Baseline id | What it reads | Implementation | Fails? |
|---|---|---|---|
| `none` | nothing | no rows, 0 tokens | **cannot fail — a CONTROL, not a result** |
| `full` | the whole corpus (≤200 rows) | the corpus manifest | **cannot fail Recall@10 (=1.0 by construction) — a CONTROL; only its token cost is a result** |
| `recency` | top-k by `created_at DESC` over the SAME readable scope/trust | a baseline statement in the harness | yes |
| `lexical` | `MEMORY_SEARCH_SQL`, the shipped statement object, same params | the shipped statement, executed directly | yes |
| `random_write` | the same corpus with the write policy replaced by a seeded random k-selection per query | seeded PRNG, seed recorded | yes |

The harness calls the shipped service `recall_memory(&store, Some("true"), project, query, 10, None)` (`Some("true")` — the persisted default is off and the harness must not depend on process env) and executes the shipped `MEMORY_SEARCH_SQL` object directly for the `lexical` column; no copied SQL for any shipped column. Its invocation is `cargo test --locked --test memory_eval -- --ignored --nocapture` from `apps/tauri/src-tauri` (or the `--manifest-path` form from the repo root); it starts its own embedded cluster, seeds `qa-3449-corpus` from `corpus[]` and `qa-3449-p95` from a deterministic 10,000-row generator (seeded PRNG, seed `3449`) through `MemoryStore::insert_records` in batches of 500, and prints ONE `MEMORY-EVAL-BEGIN … MEMORY-EVAL-END` block; teardown is bounded with the postmaster-gone probe.

### S11.8 — Signpost-efficacy route, queries and arm set (with predicates)

**Route (chosen):** `telemetry_logs` rows with `target = 'fredo::memory::recall'`, one row per call. **Substitution:** the span channel cannot supply this (every plugin tool reads `gen_ai.tool.name='execute'`), so the numerator counts calls that reached the Rust handler; the four blind spots of S10 are printed beside the number. **Unit:** one `memory_recall` invocation = one diagnostic row. **Denominator:** sessions in the window from `telemetry_spans` (`DISTINCT session_id`), with `agent_session_rows` coverage printed beside it and the identity closing (`sessions_with_spans = spans_only + with_both`); a session with spans and no agent row is counted from the spans it has, never dropped.

**Window construction — ONE, and disjoint-env.** Two isolated envs, never one: the measured env (`-EnvId spec3449`, its own slot and cluster) and the calibration env (`-EnvId spec3449-cal`, its own slot and cluster — a separate `dev-env.ps1 -Action Up` call, hence a separate manifest, `ports.pg` and store). `W = [t0, t1)` for the measured env only: `t0` = that env's boot timestamp, `t1` = (last driven MEASURED session close + 10 s — 2× the collector's 5 s flush bound). Because the calibration session lives in the OTHER env, its recall rows are written to a DIFFERENT cluster and cannot appear in the measured store at all — disjointness is physical (two data dirs, two postmasters), not temporal.

**Queries (verbatim):**

```sql
-- Q-S1 population identity
SELECT (SELECT count(DISTINCT session_id) FROM telemetry_spans WHERE start_time_ns >= :t0_ns AND start_time_ns < :t1_ns) AS sessions_with_spans,
       (SELECT count(DISTINCT session_id) FROM agent_session_rows WHERE started_at_ns >= :t0_ns AND started_at_ns < :t1_ns) AS sessions_with_agent_rows,
       (SELECT count(DISTINCT session_id) FROM telemetry_spans s WHERE s.start_time_ns >= :t0_ns AND s.start_time_ns < :t1_ns
          AND EXISTS (SELECT 1 FROM agent_session_rows a WHERE a.session_id = s.session_id)) AS sessions_with_both
-- Q-S2 the numerator
SELECT attributes_json::jsonb ->> 'session_id' AS session_id, count(*) AS calls,
       min(timestamp) AS first_call, max(timestamp) AS last_call
  FROM telemetry_logs
 WHERE target = 'fredo::memory::recall' AND timestamp::timestamptz >= :t0 AND timestamp::timestamptz < :t1
 GROUP BY 1 ORDER BY 2 DESC
-- Q-S3 the toggle arm's predicate (the block render), plus its session-attributed subset (P1)
SELECT count(*) AS render_records,
       count(*) FILTER (WHERE coalesce(attributes_json::jsonb ->> 'session_id','') <> '') AS render_with_session,
       min(timestamp) AS first_render
  FROM telemetry_logs
 WHERE target = 'fredo::memory::render' AND timestamp::timestamptz >= :t0 AND timestamp::timestamptz < :t1
```

**Preconditions — checked FIRST; a failure selects `UNMEASURABLE-INSTRUMENT` for ANY numerator (`calls = 0` included), because a blind instrument and an unused tool produce the same reading:**

| | Precondition | Predicate (query) |
|---|---|---|
| **P1** | the log channel is live AND session-attributed in the window | Q-S3: `render_records ≥ 1` **and** `render_with_session ≥ 1` |
| **P2** | the end-to-end chain is proven in the DISJOINT calibration env (`-EnvId spec3449-cal`: own slot, own cluster, own store) | ≥1 driven session there yields ≥1 `fredo::memory::recall` row, read with Q-S2 against that env's own store (its own `-Manifest`/`ports.pg`) |
| **P3** | the store was reachable for the whole measured window | the env manifest records the app up from `t0` to `t1`, and no `Unreachable`-shaped gap is reported |

**Arms on the measured window (P1–P3 all hold) — mutually exclusive and jointly exhaustive:**

| Arm | Predicate | What the report prints |
|---|---|---|
| `UNMEASURABLE-POPULATION` | `sessions_with_spans = 0` | `unmeasurable at n=0: the window contains no session` |
| `UNMEASURABLE-SAMPLE` | `1 ≤ sessions_with_spans ≤ 9` (below the `n ≥ 10` floor), any numerator | `unmeasurable at n=<sessions> sessions` published WITH the raw counts (`calls=<c>`, `sessions_with_a_call=<k>`) — never "not used", and the raw counts are never promoted to a rate |
| `MEASURED` | `sessions_with_spans ≥ 10` **and** `calls ≥ 1` | calls/session, `k/sessions` fraction, `unattributed_calls` (rows whose `session_id` attribute is empty — counted in `calls`, excluded from `k`), and the population line |
| `NULL-RESULT` | `sessions_with_spans ≥ 10` **and** `calls = 0` | `0 calls over <n> sessions (0.000 calls/session; 0/<n> sessions with ≥1 call)` — a published zero; legal ONLY because P2's calibration window already proved the chain on this env |

**Totality:** any failed precondition selects `UNMEASURABLE-INSTRUMENT` regardless of the numerator; given the preconditions, the denominator partitions exhaustively into `0`, `1..9` and `≥10`, and the last splits on `calls = 0` / `calls ≥ 1`. No window and no numerator is without an arm, and no arm is reached by a predicate another arm also satisfies.

**Floors (pre-registered):** a rate only at `sessions ≥ 10` (below it, `UNMEASURABLE-SAMPLE` with the count); a p95 only at `R ≥ 30` samples; Recall/MRR only over the full 100-query set (a short set is a FAIL of R-2.1, never a smaller `n`).

**Calibration control:** ONE scripted session is driven in the `spec3449-cal` env (its own slot, own cluster, own store) with `FREDO_MEMORY_ENABLED=1`, its prompt naming the AREA and never the tool; it must yield ≥1 `fredo::memory::recall` row read from that env's own store (P2). Its numbers are reported as `CAL` (session id, calls, `-EnvId`/port) and are never folded into `sessions`, `calls` or `k`. The pipe-level latency series (if taken) lives in `CAL` too — a `-Action Recall` call emits a recall diagnostic.

### S11.9 — Toggle and controlled window

- **`memory.enabled` stays `"false"`** by operator decision (registered default, `memory_read.rs:217-220`, `docs/ARCHITECTURE.md:162`). No settings write and no default change; the harness never touches the settings table.
- **`FREDO_MEMORY_ENABLED` is the only lever**, injected into the controlled env (`dev-env.ps1 -Action Up -Spec <N> -EnvId spec<N> -EnvSlot <n> -RequireIsolation -EnvVar "FREDO_MEMORY_ENABLED=1"`), resolved once in the shipped `memory_enabled` (`memory_read.rs:221-228`). Two isolated envs: `-EnvId spec<N>` (measured) and `-EnvId spec<N>-cal` (calibration), each with its own slot, manifest, cluster and store; ports read from each env's manifest, never guessed; teardown `-Action Down -EnvId <id>`.

### S11.10 — State carried into the follow-up

- **Rescue decision:** INERT (S8) — `pg_trgm` available (`rows=1`, `default_version=1.6`, `installed_version` NULL) but the rescue p95 measured **290.61 ms at n=200** > the 150 ms floor; no extension statement, no rescue statement, no call site; `docs/ARCHITECTURE.md:164` unchanged. The live-making remedy is `research/36` §3.2's separate `words` table with `GIN (word gin_trgm_ops)`, to be re-measured against the 150 ms floor before any rescue is compiled in.
- **Evaluation artifacts:** `query-set: NOT PRODUCED` (the pre-registered `unmeasurable at n=18` arm; S4, S6). This section (S11) is the frozen method the follow-up executes verbatim; S2, S3, S9 are unmeasured because the frame could not yield 100 distinct real prompts, not because a zero was observed.
- **The committed harness** (`apps/tauri/src-tauri/tests/memory_eval.rs`) is the instrument; its queries leg reports its named `EVAL-QUERY-LEG: UNAVAILABLE` line until a frozen set exists at `.opencode/tests/agent-memory/fixtures/memory-eval-queries.json`.

---

*Authored by Developer*

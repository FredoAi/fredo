# agent-memory — Smoke

Feature: **agent-memory**, in two row sets that share this folder — the **store (M1, issue #3142)**:
two PostgreSQL tables, a `MemoryStore` sibling over the shared `EngineHandle`, an additive plugin
emission of project identity, and ONE deterministic model-free session-end projection (S-1…S-6); and
the **signpost (M2a, slice A of issue #3143)**: the bounded renderer, the `memory_block` command and the
plugin context hook behind an off-by-default toggle (S-7…S-9). Neither slice ships a user-visible
surface of its own, so smoke here is: does the app still boot clean, did the memory schema initializer
actually run, and is the cheapest live proof of each row set green? Full detail lives in
`functional.md`; the "must not change" baseline is `regression.md`. This folder is extended per spec,
never recreated.

> **Verification policy: live.** S-1..S-3 are the app-boot checks (both row sets); S-4..S-6 are M1's
> own cheapest live proofs and S-7..S-9 are M2a's. A verdict that never observes a running artifact is
> a FALSE PASS for this suite.
>
> **HD-2 re-check (2026-11-26): NO BOOT-LEVEL CHANGE, and that is a deliberate finding rather than an
> omission.** ST-7 changes the ingest classifier's **row-state derivation** — it runs when a span is
> classified, **not at boot** — so nothing in this file needed re-cutting when HD-2 added the capsule.
> Recorded here so a reader does not look for an HD-2 smoke step that should not exist. The two things
> ST-7 could plausibly break at boot are covered elsewhere: a `crates/telemetry-domain/src/attrs.rs` /
> `classifier/agent.rs` compile break shows up in S-1/S-2 (the app would not start), and the
> schema-registry count is S-4's (ST-1, not ST-7). **ST-7's actual observable is a driven session, not
> a boot** — that is `functional.md` F-16/F-18.
>
> **G-263 SAFETY:** start and stop the instance ONLY through
> `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3142 -EnvId spec3142 -EnvSlot 2 -RequireIsolation`
> and `-Action Down`. Never a bare `postgres`/`pg_ctl`. Time-bound every leg; an observed unbounded
> wait is a FAIL, not a skip.
>
> **Ports, never guessed (G-307):** read `ports.otlpGrpc` / `ports.otlpHttp` / `ports.pg` from
> `.opencode/tmp/envs/spec3142/manifest.json`. A `ports.pg` reading `0` is a stale manifest — re-run
> `-Action Up` (or `-Status`) and pass the fresh port.

## Standard boilerplate (adapted: this slice adds no UI)

- [ ] **S-1:** App window renders — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty `<body>`. (The memory slice adds no surface, so this is purely "the app still starts".)
- [ ] **S-2:** No console errors — `tauri_read_logs(source="console", lines=50)` shows no `Error:` / `Uncaught` / `Maximum update depth exceeded`. **Also** read `telemetry_logs` for `level IN ('ERROR','WARN') AND target LIKE '%storage%' OR target LIKE '%memory%'` over the boot window — a schema-init failure is logged here, not necessarily in the webview console.
- [ ] **S-3:** An existing surface is still reachable — the launcher opens and Mission Monitor renders (the app is not merely "a window": the memory member now sits in the canonical-upsert observer, so a broken observer would show up as a dead Mission Monitor).

## Memory-schema quick paths (the slice's own cheapest proofs)

- [ ] **S-4:** The third schema initializer ran — read
  `SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'memory_%' ORDER BY table_name`.
  **EXPECTED:** both `memory_records` and `memory_tombstones` present after ONE boot, with the three
  indexes visible in `SELECT indexname FROM pg_indexes WHERE tablename LIKE 'memory_%'`.
  **FAIL:** either table or any index missing. (Full assertions: `functional.md` F-9.)
- [ ] **S-5:** Idempotent DDL — `dev-env.ps1 -Action Restart`, then re-read S-4's query.
  **EXPECTED:** the same two tables and three indexes, no error on the second boot, no duplicate-index
  error, and any pre-existing `memory_records` rows survive (no DROP).
  **FAIL:** an error on the second boot or a table/index lost.
- [ ] **S-6:** The store is reachable on the shared pool without a new process — read
  `SELECT count(*) FROM pg_stat_activity WHERE datname='fredo' AND backend_type='client backend' AND pid <> pg_backend_pid()`.
  **EXPECTED:** a bounded count ≤ `PG_POOL_MAX_CONNECTIONS` (8), and no new process. Take the count
  with the app idle and state the instant.
  **Instrument limit (G-469):** do NOT use `count(DISTINCT application_name)` — `application_name` is
  set nowhere in the crate, so it cannot discriminate one pool from three.
  **FAIL:** a count above the cap, or evidence of a second pool/process.

## Smoke-level pass/fail

PASS = S-1..S-3 green (or S-1/S-3 green with S-2's log read clean of memory/storage errors) **and**
S-4..S-6 green. A missing memory table or index after the first boot, an error on the second boot, a
backend count above the pool cap, a second pool/process, or any unbounded wait = **FAIL**.

> **Not smoke:** the provenance/idempotency/tombstone/unscoped proofs (F-1..F-4, F-11) — **and the
> entire HD-2 live-session path (F-16..F-19)** — require a driven session plus a span injection and
> belong to `functional.md`. Do not attempt them here, and do not record a smoke PASS as evidence for
> them. In particular **F-18's still-running control can only be graded by driving the classifier**, so
> a clean boot says nothing about it.

---

# M2a — the memory signpost (slice A, issue #3143): S-7…S-9

The slice's cheapest live proofs: does the fixture's own instrument work, does the block appear for a
seeded project, does nothing appear when the toggle is off, and is the new command actually wired end to
end. Full assertions live in `functional.md` F-20..F-46; the plan row is the source of truth.

> **Drives, ports and safety** as in the header: the env-up lever only
> (`dev-env.ps1 -Action Up -Spec 3143 -EnvId spec3143 -EnvSlot <n> -RequireIsolation`), the toggle via
> `-EnvVar "FREDO_MEMORY_ENABLED=1"` (unset = the control), ports from
> `.opencode/tmp/envs/spec3143/manifest.json` (never guessed), and **never** a bare `postgres`/`pg_ctl` —
> the stop/start legs are the fixture's `-Action StopDb`/`StartDb`.

- [ ] **S-7: the QA fixture's own instrument passes its hermetic self-test** — run
  `powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action SelfTest` (no `-Manifest`
  needed: the self-test exits before any env or port resolution).
  **EXPECTED:** `SELFTEST: PASS (13 controls: …)` with **no** `SELFTEST FAIL:` line; it needs no psql, no
  cluster and no pipe. **(RE-CUT — #3448 added control 13, the recall request line; the M2a literal was
  `PASS (12 controls: …)` and the pre-change fixture prints 12.)** The thirteen groups pin every fixture
  defect the testing rounds have produced, so the
  row is also the fixture's own regression pin: the **WRITE** scope guard refuses `QA-3143-x`
  (case-sensitive) while the **READ** path accepts a product project id; every SQL template **expands** with
  no leftover placeholder and a quote payload is neutralised (`psql -c` never interpolates `:'var'`); the two
  **data-dir predicates** are driven in both directions on a scratch root (`PG_VERSION` startable without
  `postmaster.pid`, the pid file still required to stop); the **start invocation carries the resolved
  port** (`-o "-p <port>"`), with the pre-fix form (no `-o` pair) as the control that must NOT satisfy the
  predicate and port `0` refused rather than defaulted; and the **recall request line** is asserted
  byte-exactly in both directions (see S-10).
  **FAIL:** any failure line, a PASS naming fewer than 13 groups (a self-test that silently skipped its own
  checks), or a self-test that needs a live cluster. This row grades the INSTRUMENT, not the product —
  F-41/F-42 grade the product's transport and surface.

- [ ] **S-8: the block appears for a seeded project and nothing appears when off — the fast probe.**
  **Leg A (on):** bring the env up with `-EnvVar "FREDO_MEMORY_ENABLED=1"`, seed one row
  (`-Action Seed -Shape identifier`), open ONE fresh session in that project's directory, and read the
  render query's newest row. **EXPECTED:** `state=Present`, `1 <= tokens <= 300`, `tags >= 1`, and the
  record's `project_id` equals the session's span `project.id`. **Leg B (off):** bring the env up
  **without** `-EnvVar`, open one fresh session, read the query. **EXPECTED:** every record in that window
  reads `state=Off` and **zero** read `Present`.
  **FAIL:** Leg A has no record or a violated bound; Leg B shows one `Present`; or either leg produces **no
  record at all** (an absent window and a silent path read identically, and the fail-open metric would have
  no denominator).
- [ ] **S-9: the new IPC command is wired end to end over the shipped pipe** — with the app running,
  `-Action Block -Project qa-3143-probe` (a project id that was never seeded).
  **EXPECTED:** exactly ONE reply line, well-formed JSON with `"ok":true` and a `data.state` of
  **`Absent`** (the read succeeded and the project has no live rows), and no `block` key.
  **FAIL:** no reply (the pipe or the command is not wired), an unparseable line, `state` anything other
  than `Absent`/`Present`, or a `block` key on an `Absent` payload. **This is the row that catches "the
  plugin is fine, the command was never dispatched".**

## Smoke-level pass/fail (M2a)

PASS = S-7 green **and** S-8 both legs green **and** S-9 green, with the render query's rows quoted.
A self-test failure, a missing render record, a `Present` in the off window, an unwired command, or any
unbounded wait = **FAIL**. A smoke PASS is never evidence for AC-3/AC-4 (the cluster-stop and delete legs
are `functional.md` F-32/F-37) and never for the two code-hosted suites (F-44).

---

# M2b — the pull tier (issue #3448): S-10, S-11

The slice's cheapest live proofs: does the recall INSTRUMENT work, and does a recall answer at all —
`Present` for a corpus, `Absent` for a project with none. Full assertions live in
`functional.md` F-47…F-75; the plan row is the source of truth.

> **Drives, ports and safety** as in this file's header, with `-Spec 3448 -EnvId spec3448` and ports
> from `.opencode/tmp/envs/spec3448/manifest.json` (never guessed). The cluster legs are the
> fixture's `-Action StopDb`/`StartDb`; **never** `dev-env -Action Down` to simulate an outage.
> **The toggle is `-EnvVar "FREDO_MEMORY_ENABLED=1"`, and it is REQUIRED here:** the registered default
> is `"false"` (operator decision, pending a design review — `functional.md` F-72), so an unset boot
> answers `Unestablished{reason:"off"}` and S-11's both legs would read the toggle instead of the
> retriever. There is no `true` default to fall back on.

- [ ] **S-10: the fixture's own self-test passes, now including the recall request line, the manifest pipe rung and the searchable corpus** — run
  `powershell -File .opencode/tests/agent-memory/fixtures/memory-seed.ps1 -Action SelfTest` (no
  `-Manifest`, no cluster, no pipe, no app).
  **EXPECTED:** `SELFTEST: PASS (15 controls: …)` with **no** `SELFTEST FAIL:` line, and the control
  list naming `recall request line both directions`, `pipe precedence incl. the manifest leg + its
  source` and `seeded corpus searchable + tie-break live`. The recall control asserts the request line
  **byte-exactly** (`{"type":"memory_recall","project_id":…,"session_id":null,"query":…,"limit":5}`),
  that a present session id reaches the line, that a quote/backslash/newline payload round-trips as
  JSON and never emits a literal line break, and that the closed action set is **10**. **Round-2
  additions (fix-plan ST-QA-1/ST-QA-2) — they exist because the self-test was GREEN while the lever was
  broken:** the identifier must live in the SEARCHABLE `text` (in the projection's sentence shape), the
  bulk template must vary `created_at` (two buckets), a corpus name on the zero-identifier shape must
  be refused, and the pipe must resolve from a scratch env manifest with `-PipeName` precedence and a
  printed source (both directions).
  **FAIL if:** any failure line, a PASS naming fewer than **15** controls, a PASS whose list omits the
  recall / manifest-pipe / searchable-corpus controls, or a self-test that needs a live cluster. **This
  row grades the INSTRUMENT, not the product** — an S-10 failure is reported as an instrument failure
  (G-315), and the QA Expert repairs it; it is never recorded as a product FAIL.

- [ ] **S-11: a recall answers, and the two empty worlds are distinguishable — the fast probe.**
  **Both legs run on one env brought up with `-EnvVar "FREDO_MEMORY_ENABLED=1"`** (the registered
  default is `"false"` by operator decision — F-72 — so an unset boot answers the OFF world and this
  row would be void).
  **Leg A (`Present`):** with the app up and a corpus present — `-Action Seed -Project qa-3143-probe`
  (the seeded `text` is now **searchable**: round 1's corpus carried the identifier only in
  `source_excerpt` and could never match) — run
  `-Action Recall -Project qa-3143-probe -Query "rtdb ingest classifier"`.
  **EXPECTED:** exactly ONE reply line **whose `RECALL_REQUEST` prefix names its `pipe` and
  `pipe_source`** (on an isolated env the source reads `manifest`; a `shipped literal` source is the
  instrument defect this repair removed), `state:"Present"`, `count >= 1`, a `RECALL_READ … ids=` list
  that is non-empty, and every id present with that `project_id` in `memory_records`. Also quote the
  fixture's `SEEDED text=…` line — it is the proof the corpus is matchable.
  **Leg B (`Absent`):** the same call against a project that exists but holds no matching row (a
  second seed project with `-Shape template` and a query for a term only the first project carries).
  **EXPECTED:** `state:"Absent"`, `count:0`, `ids=` empty, and **no** block/row content.
  **FAIL if:** no reply (the pipe or the variant is not dispatched), an unparseable line, an
  `Unreachable` while the cluster is up (that would be a real outage or a wiring defect), a `Present`
  with zero rows, or Leg A/Leg B returning the same state.
  **This is the row that catches "the tool was built and the command was never dispatched".**

## Smoke-level pass/fail (M2b)

PASS = S-10 green **and** S-11 both legs green, with both reply lines quoted. A self-test failure, an
unwired variant, a `Present` with zero rows, an `Unreachable` with the cluster up, or any unbounded
wait = **FAIL**. A smoke PASS is never evidence for AC-2 (that is `functional.md` F-52, a real
session calling the tool), for the four-state honesty (F-55/F-57) or for the provenance claim (F-53).


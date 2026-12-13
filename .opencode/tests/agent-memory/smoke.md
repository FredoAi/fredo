# agent-memory — Smoke

Feature: the **agent-memory store (M1)** — two PostgreSQL tables, a `MemoryStore` sibling over the
shared `EngineHandle`, an additive plugin emission of project identity, and ONE deterministic
model-free session-end projection (issue #3142). This slice ships **no user-visible surface**, so
smoke here is: does the app still boot clean, and did the memory schema initializer actually run?
Full detail lives in `functional.md`; the "must not change" baseline is `regression.md`.

> **Verification policy: live.** S-1..S-3 are the app-boot checks; S-4..S-6 are the slice's own
> cheapest live proofs. A static-only verdict is a FALSE PASS for this suite.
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

# Fredo — Architecture Overview

## What Fredo Is

Fredo is a **cross-platform desktop application** for working with AI coding agents. Built with Tauri v2 (Rust backend) and React 19 (TypeScript frontend), it ingests agent telemetry and lifecycle events, normalizes them into canonical objects, and renders them as reactive UI applications in real time.

Agents integrate through two paths:

1. **OpenCode OTLP plugin** — the `fredo-opencode-plugin` exports OTLP metrics, logs, and traces directly to the gRPC receiver (`:4317`) using the OpenTelemetry SDK. It is a native OpenCode **V2** plugin — `Plugin.define({ id: "fredo", setup })` with a `ctx.event.subscribe` loop — and is **V2-only**: there is no V1 hooks-object export, no V1 shim and no dual export
2. **OTLP receivers** — native gRPC/HTTP collectors that ingest OpenTelemetry spans from OpenCode and compatible tools

OTLP telemetry is persisted **raw on receipt** (spans, metrics, and logs — no span dropped) and then classified by the **RTDB ingest classifier** into typed rows (`chat_rows` / `tool_use_rows` / `agent_session_rows`) on the **embedded PostgreSQL cluster** (the shipped default since Spec #2979; the SQLite data path was removed) that stream to the frontend as row deliveries over the `"fredo-stream-event"` IPC channel (the RTDB is the only delivery path; the v1 contract-engine pipeline was deleted). The React UI reacts in real time — no polling.

The **locked target architecture** for the detachable frontend/backend initiative is recorded in [docs/detachable-architecture.md](detachable-architecture.md) — the locked target architecture record — while this document describes the current single-process desktop application.

---

## Design Philosophy

### Application-Based Autonomy

Both the Rust backend and the React UI are organized around **autonomous application modules**. Each application owns its entire vertical slice — models, business logic, state, and presentation. No application reaches into another application's internals. Shared platform services (communication layer, storage, IPC, OTLP) live in `infrastructure/` (Rust) or `shared/` (TypeScript) and are consumed by applications, never owned by them.

### Reactive UI — Rows, Not Polls

The UI does not call the backend to ask for data. Instead, it **subscribes to a typed row query** via `useEventRows(eventType, args, options)` and reacts. The backend registers the subscription, drains the persisted snapshot as full-row `insert` envelopes (the replay leg, terminated by a per-query `replayCompleteQueryId` settle marker), and streams live patches (`insert`/`update`/`remove`) as they land. Applications derive their display state from the module-scoped row store.

### Agent Alignment

Fredo accepts events from two sources. Hook/CLI input is unified into the canonical `FredoEvent` wire format (the `fredo emit` CLI contract and classifier input); OTLP input flows straight into the raw-span store and the row classifier. Both converge on the same RTDB row store:

| Source | Mechanism | Transport |
|--------|-----------|-----------|
| OpenCode OTLP plugin | `fredo-opencode-plugin` (OpenCode V2 `Plugin.define` + `ctx.event.subscribe`) exports OTLP directly to `127.0.0.1:4317` | `OtlpGrpc` |
| OTLP gRPC | `127.0.0.1:4317` (OpenCode spans) | `OtlpGrpc` |
| OTLP HTTP | `127.0.0.1:4318` (OpenCode spans) | `OtlpHttp` |
| `fredo emit` CLI | Named-pipe `CliCommand::EmitEvent` → `InternalAdapter` enrich → row classifier | `Hook` |

> These are the DEFAULT loopback endpoints for the canonical (slot-0) environment. A **local test environment** (`dev-env.ps1 -EnvId <id> -EnvSlot <n>`, Spec #2944) resolves every dimension at runtime from `FREDO_*` env in `infrastructure/env.rs`: the Vite port, the MCP bridge base port, the OTLP gRPC/HTTP ports, the `fredo` CLI pipe (`FREDO_CLI_PIPE`), the data root/DB, and the WebView/app identity. Slot 0 keeps the legacy defaults; slots n≥1 use the contiguous block `16000 + 10*(n-1)`. A port collision fails closed (no scan or fallback).

---

## Communication Layer (`infrastructure/comm/`)

The `comm` module holds the single IPC emitter and the adapter trait. Since the RTDB row pipeline became the only delivery path it is deliberately small — the v1 contract engine (ECE), the OpenCode/Hook adapter, and the OTLP→ECE adapter were deleted; the RTDB row pipeline (`infrastructure/rtdb/`) is the only delivery path.

**The canonical wire vocabulary is no longer here.** `FredoEvent` and its enums (`EventType`, `EventProvider`, `Transport`, `EventState`) live in the domain crate (Spec #3201), `crates/telemetry-domain/src/event.rs`, together with the shared GenAI attribute-extraction rules, the row model with its merge rules, and the ingest classifier. What `comm/` keeps is exactly the part that reaches the platform: `bus.rs` (the `EventBus` emitter), `adapter.rs` (the `CommAdapter` trait), and `adapters/internal.rs` (the `fredo emit` enrichment). `comm/mod.rs` deliberately carries **no** `pub use event::{…}` re-export, so a consumer cannot keep addressing the moved vocabulary through this module.

**Direction invariant — the dependency runs one way, and that one way is correct.** `comm/adapter.rs` and `comm/adapters/internal.rs` import the vocabulary and **stay in the platform**, so the edge is **platform → domain crate**:

> The crate must never depend on the platform; a platform module depending on a domain crate is the correct direction.

The reverse edge is what the boundary criterion forbids, and it is asserted on the **resolved** graph (`.opencode/scripts/verify-domain-boundary.ps1`) rather than on manifests, because a manifest-only check cannot see a transitively re-exposed platform crate. A guard that forbade the correct direction would redden on working code — worse than no guard.

### Core Types

- **`FredoEvent`** — the `fredo emit` CLI wire format and classifier input: `id`, `eventType` (ToolUse | AgentSession | Chat | Infrastructure | Ui | Custom), `state` (Init | Update | Response | Error), `provider` (OpenCode | ClaudeCode | CopilotCli | Internal), `transport` (Hook | OtlpGrpc | OtlpHttp | WebSocket | HttpPost | Internal), `sessionId`, `correlationId`, `toolName`, `payload`, `error`, `metadata`, `timestamp`. Serialized as camelCase. **Demoted, not deleted**: FredoEvent no longer crosses IPC to the webview.
- **`EventBus`** — the single emitter for the `"fredo-stream-event"` Tauri IPC channel. It carries THREE envelope families: RTDB `RowDeliveryBatch` envelopes via `emit_row_delivery_batch` (the ONLY sanctioned RTDB emission path), application-data `ApplicationDeliveryBatch` envelopes (`{"applicationBatch": …}`) via `emit_application_delivery_batch`, and the stream-health liveness heartbeat (`{"streamHealth": …}`) via `emit_stream_health` (Spec #3064). Registered as Tauri state in `lib.rs`.
- **`CommAdapter`** trait — retained and implemented by `InternalAdapter` (the `fredo emit` enrichment).

### Adapters

```
infrastructure/comm/adapters/
└── internal.rs            — InternalAdapter: enriches CLI events with server-side defaults
```

The pure GenAI-attribute extraction helpers the v1 OTLP adapter carried (registry constants, `resolve_op_name`, `otlp_attrs_to_map`, `otlp_attrs_to_payload`, `extract_messages_text`, `req_11_event_state_from_span`, `is_subagent_span`, `TurnTokenDerivation`), together with the bounded parent-prompt cache helpers (`req_1_cache_parent_prompt` and friends — formerly `comm/adapters/parent_prompt_cache.rs`), live in the domain crate at `crates/telemetry-domain/src/attrs.rs` and `crates/telemetry-domain/src/classifier/relationship.rs` (Spec #3201) — one shared extract-rule implementation for the live classifier and the canonical backfill (NFR-6).

---

## Event Flow

```
┌─────────────────────────────────────────────────────────┐
│                    Event Sources                         │
│                                                          │
│  OTLP gRPC    ──→ :4317 ──→ protobuf parse              │
│  OTLP HTTP    ──→ :4318 ──→ JSON/protobuf parse         │
│  fredo emit   ──→ IPC Socket ──→ CliCommand dispatch     │
└───────────────┬──────────────────────────┬──────────────┘
                │                          │
                ▼                          ▼
   Raw ingestion on receipt      RTDB ingest classifier
   (otlp/raw.rs →                (crates/telemetry-domain/src/
   telemetry_spans/metrics/      classifier/ — shared rules in
   logs; zero dropped,           crates/telemetry-domain/src/
   independent of delivery)      attrs.rs; correlation maps +
                                 relationship registry re-keying)
                │                          │
                │                          ▼
                │                  Vec<RowUpsert> → Rtdb
                │                  (crate merge rules →
                │                   durable seq
                │                   → subscriptions)
                │                          │
                │              FlushLoop (~5 ms cadence)
                │                          │
                │        EventBus.emit_row_delivery_batch()
                │                          │
                │    app_handle.emit("fredo-stream-event", RowDeliveryBatch)
                │                          │
                ▼                          ▼
                        Webview — TauriAdapter.onMessage()
                                   │
                        AppProvider (isRowDeliveryBatch /
                        isRowDelivery discrimination)
                                   │
                  StreamContext row store (module-scoped,
                  spread-merge + seq guards + epoch bumps)
                                   │
                        useEventRows(eventType, args)
                                   │
                           application UI re-render
```

When the user interacts with the UI directly (e.g. clicking a button), the flow uses `adapterBridge.invoke(command, args)` → Tauri IPC command → Rust application handler; the resulting rows flow back through the same subscription path.

No raw `FredoEvent` crosses IPC (it is the CLI wire format only); the `"fredo-stream-event"` channel carries only projected envelope families — RTDB `RowDelivery`/`RowDeliveryBatch`, application-data `ApplicationDeliveryBatch`, and the stream-health heartbeat `StreamHealthEnvelope` (`{"streamHealth": …}`, Spec #3064). The **ingest classifier** (`crates/telemetry-domain/src/classifier/`) maps every span/event onto canonical row upserts unconditionally, never gated by subscriptions (R-4a) — that is what makes replay work. Merge rules (KeepFirst / LastNonZero / LastWins, `crates/telemetry-domain/src/merge.rs`) keep init-time data intact across patches; the per-key durable `seq` (`rtdb/store.rs`) guards against stale patches. `telemetry_spans` is never touched by RTDB code (`rtdb/store.rs` asserts the invariant).

### Replay + Live Boundary (P2.3, F-33 fix)

`subscribe_events` is an async command: it registers the live subscriptions FIRST, returns immediately, and hands the snapshot SELECT to `tauri::async_runtime::spawn_blocking` — the replay leg is a background drain (NFR-1). The drain's final ≤512-row chunk of each query carries the per-query `replayCompleteQueryId` settle marker (an empty terminal envelope when nothing remained pending); `useEventRows.ready` resolves on the marker, never on subscribe resolution alone. Batches are chunked at `RTDB_MAX_EMISSION_BATCH = 512` rows per IPC envelope. `flushMs: 0` bypasses coalescing and emits one envelope per patch (AC1-c timing).

### Application-Owned Data Layer (`infrastructure/application_data/`)

An application declares, on the frontend, the data structure it owns plus the source mapping onto already-captured canonical activity (or a closed `sessionRollup` aggregate over it). The backend materializes the declared tables idempotently on every launch, owns the writes, and persists them on the SAME active engine (the embedded PostgreSQL cluster, the shipped default) as `feature_<sanitized featureId>_<table>` (declaration metadata in `feature_data_tables`, deletion tombstones in `feature_data_tombstones`).

- **Materialization is schema-aware.** A same-named table that is not declaration-shaped is quarantined under a `__legacy_<timestamp>` name (never dropped) and the declared schema is created; additive column changes are applied in place, and a column removal/retype is refused with a hard named error. Declarations and their rows survive restarts; a one-time read-only projection backfill seeds a new declared table from canonical history (marker-gated, per-table, set only on success).
- **Projection is unconditional.** A canonical row upsert updates the declared rows whether or not an application UI, read, or watch is open (`R-4.2`). A row-sourced projection costs O(rows of its source); an aggregate recomputes once per distinct group, not once per input row.
- **Read/watch/write surface.** `application_data_declare` (idempotent), `application_data_read` (rows + the scope `version` + the resolved retention bound), `application_data_watch` (table / record / query scope, optional field narrowing, optional atomic initial snapshot), `application_data_unwatch` (per watch), `application_data_write` (application-owned columns only; an unchanged value is a silent no-op), `application_data_delete` (tombstoned, never resurrected). Failures reject with hard named errors that the consumer hooks surface verbatim.
- **Notifications** ride the existing `"fredo-stream-event"` channel as `ApplicationDeliveryBatch` (`{"applicationBatch": …}`) and are discriminated in `AppProvider` BEFORE the RTDB validators. A notification carries the table, the record key, the change kind (`insert`/`update`/`remove`), the changed field names, their current values, and the version at which the change was applied; a removal carries no value. Declared-table retention evicts oldest-first and emits a removal per evicted row. Every read/watch/write is validated against the requesting `applicationId` — one application never observes another's data.

### Known limitation

With Mission Monitor open on a very large corpus (~42k rows), sustained live agent traffic re-triggers per-batch derivations in the renderer and can intermittently saturate the webview (DOM/console probes time out during bursts; quick evals slip through). The main thread and backend stay healthy throughout, and the coalescing guarantees one envelope per drained chunk. Drains typically recover, but at least one ≥13-minute non-recovering webview wedge was observed under an actively-streaming agent during verification — this is webview-side row application under dense live traffic, documented as a known limitation for a possible follow-up.

### Parent-Child Compositing — Cross-Session Merging

Parent-child session merging happens in the **ingest classifier's relationship registry** (row pipeline, `crates/telemetry-domain/src/classifier/relationship.rs`), not in any adapter. Registration sources (ported from the ECE): the OTel span-link `parent.session_id` attribute (primary) and the `session.parent_id` attribute (fallback), with the internal tool-execution-agent exclusion (`build`/`plan`) applied at registration.

- **`child_to_parent` / `parent_to_children`** maps (capped at 10,000 entries, oldest-first eviction) mirror the deleted ECE registry.
- When a child→parent relationship registers, the child's EXISTING rows are COPIED under the parent key (session_id = parent, correlation_id = the child's own per-turn id) carrying the `parent_session_id` + `composited_child_session_id` stamps; every LATER child row also gets a parent-keyed copy while the relationship is registered. **`kind: remove` is ONLY ever emitted for retention eviction — a re-key NEVER removes rows.**

**Join rule:** consumers that join child activity must NEVER key by the re-keyed composite key — keying by the composite key orphans every child tool call (the `⚠ N unattributed` chip defect). **Ownership derivation:** a row can be re-keyed MORE THAN ONCE (multi-hop delegation chains), so ownership of a task dispatch derives PRIMARILY from the correlationId's session prefix (`<sessionId>_<counter>` — every real OTLP corrId carries it), using `compositedChildSessionId` ONLY as the guarded fallback for non-prefixed (legacy/mock) corrIds. The classifier preserves the FIRST `compositedChildSessionId` stamp across re-keys (first-wins — the event's true owner).

---

## RTDB Row Store

Typed rows on the embedded PostgreSQL cluster (the shipped default) behind an LRU cache — the production event pipeline.

### Row types + queries

Three canonical tables on the active engine (embedded PostgreSQL) — `chat_rows`, `tool_use_rows`, `agent_session_rows` — one row per composite key `(session_id, correlation_id)` with a durable per-key monotonic `seq`. The **RTDB query language** (`rtdb/query.rs`) is GraphQL-inspired: `chat(sessionId = "s1") { userMessage, promptTokens }` — typed root per row type, typed-column args with SQL pushdown, hard-named validation errors (typos and type mismatches are rejected, never silently empty). `subscribe_events`/`unsubscribe_events` register/unregister queries; every query gets a unique `queryId`. Every row carries a **`provider`** attribution derived from the OTLP resource identity `service.name` (`fredo-opencode-plugin` → `open_code`, `copilot-cli` → `copilot_cli`, else the documented `unknown` fallback — never the model provider carried by `telemetry_spans.provider`), resolved by ONE shared rule (`crates/telemetry-domain/src/attrs.rs::resolve_provider_token`) used by both the live classifier and a one-shot re-derivation pass (`rtdb/backfill.rs`, gated by its own marker under an independent key) that upgrades a pre-existing migration-defaulted row **in place at the row's own `(session_id, correlation_id)`** — it never re-mints a key, so it creates no parallel rows. The column is appended by an idempotent migration as `provider TEXT NOT NULL DEFAULT 'unknown'`.

The orphaned `contract_events` table (a pre-RTDB v1 data artifact) has zero code references; it is not part of the PostgreSQL store and destructive data cleanup is out of scope.

### Agent memory (the durable, provenance-bearing family — Spec #3142)

Beside the canonical row family, the embedded PostgreSQL cluster carries a **second durable family** that is deliberately *not* RTDB rows: `memory_records` (one row per `(project_id, record_id)`) and `memory_tombstones` (one row per `(project_id, content_key)`). Both are created from ONE DDL source — `PG_MEMORY_DDL` in `infrastructure/storage/engine.rs` — and registered as the **third** slice-3 schema initializer (`register_slice3_pg_schema_inits`), so a fresh cluster has them before any application op and a second boot is an `IF NOT EXISTS` no-op. Access goes through `MemoryStore` (`infrastructure/storage/memory_store.rs`), a sibling of `SpanStore` on the same shared `EngineHandle`: no private connection, no second pool, no process. Reads run inside `begin_read_only`; `project_id` is `NOT NULL`; and a delete stamps `deleted_at` while writing the tombstone in ONE transaction, so a re-projection cannot resurrect a deleted memory. **The writer enforces that on EVERY insert:** `MemoryStore::insert_records` consults `memory_tombstones` first (`tombstoned_keys`, keyed on the `(project_id, content_key)` PAIR) and drops any tombstoned content key — so a content key deleted once is never re-inserted under ANY occurrence key, including a different `record_id` minted by a projection-version bump (`record_id` carries `PROJECTION_VERSION`; `content_key` does not). A skip is logged at `debug` with the rule name and a count only (a content key is never logged), and the insert count keeps its "rows actually inserted" meaning, so a skip is never an error. The row carries its own provenance (`source_excerpt`, `source_span_ids[]`). Of the columns declared ahead of a writer, **`tsv` is not one**: it is a `GENERATED ALWAYS AS (…) STORED` column, so the database populates it from `text` on every insert, and the projection that writes `text` has landed (#3143) — `memory_recall`'s retrieval statement is its FIRST reader, served by `idx_memory_records_tsv_gin` (**The recall read path**, below). `distilled_text`, `embedding` and `embedding_model` remain declared and unpopulated — the shipped projection writes all three as `None` — so a later distillation/embedding phase fills them without a migration. **`tsv` confirmed against the pinned PostgreSQL `18.6.0`:** `GENERATED ALWAYS AS (to_tsvector('english', coalesce(text,'')))` is accepted because `to_tsvector(regconfig, text)` is IMMUTABLE, which a generated expression requires; the named fallback if a target ever rejects the generated form is a plain nullable `tsv tsvector`, left unpopulated (#3142 never queried it).
**Retention does not apply to this family** — unlike `telemetry_spans`/`telemetry_logs`/`telemetry_metrics`, memory rows are retained indefinitely (see `docs/SECURITY.md`), and the span sweep that prunes the provenance is a separate clock.

**The read path (slice A of #3143 — the signpost).** `infrastructure/storage/memory_read.rs` is the ONE renderer of the block a new session's prompt can carry (`render_memory_block`): at most 300 tokens by its own counter (`estimate_tokens`, `ceil(chars / 2)` over Unicode scalars), composed from identifier-shaped tags (AC-1's denylist and the episode template's own stop-tokens excluded), 1–3 verbatim `source_excerpt` bursts, and the project's live-memory count. It decides the **five-state table** in one place — `Off` → `Unestablished` → `Unreachable` → `Absent` → `Present`, in that order — and answers a payload for every branch (it never errors), so the prompt path cannot be broken by a memory fault. Its two reads (`MEMORY_EPOCH_SQL`, `MEMORY_VIEW_ROWS_SQL`) live in `MemoryStore` and run inside `begin_read_only`; the **freshness token** (`count(*)`, `count(*) FILTER (WHERE deleted_at IS NULL)`, `max(created_at)`, `max(deleted_at)`, `max(last_seen_at)`) is read from the database on **every** call and keys a 32-entry per-process cache, so a delete through any path is reflected in the very next render with no restart and no flush. The toggle is the `memory.enabled` settings key — registered `"false"` **by operator decision pending a design review** (turning memory on by default would inject text into every session's prompt on a design the operator has not settled, so off is a decision rather than unfinished work), while an **absent or unreadable persisted value resolves fail-closed OFF** (`setting_is_on(None) == false`, unchanged by this slice) — with `FREDO_MEMORY_ENABLED` (`1|true|on` / `0|false|off`) as the sanctioned override resolved beside it in `memory_enabled`. The render diagnostic goes to the `tracing` target `fredo::memory::render` (persisted into `telemetry_logs` by the shipped `LogBridgeLayer`) carrying `state`, `tokens`, `tags`, `bursts`, `memories`, `project_id` and `session_id` — the block **text is never logged**.

**The recall read path (the pull tier — Spec #3448).** `infrastructure/storage/memory_recall.rs` is the ONE service behind `CliCommand::MemoryRecall` (`recall_memory`): it takes one question and answers one of **four** states — `Present` (the store was consulted and matched ≥1 row), `Absent` (consulted, matched nothing), `Unreachable` (the store could not be consulted — an `Err`, or the end-to-end bound elapsed), and `Unestablished` (no read was made). **Memory being off and an unresolved scope are both `Unestablished`**, told apart by the diagnostic's `reason` (`"off"` / `"scope"`) rather than by a fifth label: the payload carries no `reason` field, and a **stopped database resolves `Unreachable`, never `Absent`** — "could not look" and "nothing there" must never read alike. The decision order is ONE function (`decide_recall`): the toggle, then the shipped unreadable-scope fast path (`'unscoped'` or blank answers with **no** database read at all), then the read; a fault or the 1500 ms bound is `Unreachable`, and the bound is applied **once** — no retry, because a retry inside a fixed budget can only push the call past it. The read is `MemoryStore::search` → `MEMORY_SEARCH_SQL`: `websearch_to_tsquery` + `ts_rank_cd(…, 32)` over the **stored** `tsv` (a `GENERATED … STORED` column, so it is populated on every insert, never left to a later pass), ordered `rank DESC, created_at DESC, record_id ASC` so a repeated query returns the identical `recordId` sequence. **`idx_memory_records_tsv_gin`** — `CREATE INDEX IF NOT EXISTS … ON memory_records USING GIN (tsv)`, the fourth index in `PG_MEMORY_DDL` and still an `IF NOT EXISTS` no-op on a second boot — is what serves the `@@` predicate; no trigram index exists. Trust is an **allowlist**, not an exclusion: `READABLE_TRUST_SQL = trust IN ('authoritative','observation')`, spliced from its owning const beside `READABLE_TRUST_TIERS`, so **both** shipped tiers are readable (authoritative-only would delete most of the corpus — the writer emits `observation` on three of its four branches) and a future third tier is unreadable until it is explicitly added, which is fail-closed by construction. The scope rule stays the ONE shipped spelling (`deleted_at IS NULL AND project_id <> 'unscoped'`, spliced from `READABLE_SCOPE_SQL`), and `valid_to` is deliberately not filtered because the store never populates it. The recall diagnostic goes to `fredo::memory::recall` carrying `state`, `reason` (only for `Unestablished`), `rows`, `query_chars`, `project_id`, `session_id` and `elapsed_ms` — **never the query text and never a row's text**.

### Retained machinery (do NOT remove)

- **`kind: remove` retention-eviction deliveries** (R-2d) — the ONLY remove producer: retention prune routes removals to matching subscribers.
- **`rtdb.backfill.completed` marker** (`rtdb/backfill.rs`) — one-shot canonical backfill of pre-cutover history from `telemetry_spans` (strictly READ-ONLY) through the SAME classifier; idempotent re-merges skip the write.
- **`ready` + `replayCompleteQueryId` settle** (`useEventRows.ts`, `EventSubscription.ts`, `StreamContext.tsx`) — the deterministic replay-settle contract.
- **Drain registry + background replay drain** (`rtdb/commands.rs`) — register-before-snapshot, no gap, no lost update.
- **Retention knobs** (`rtdb/cache.rs`) — SettingsStore KV keys (`rtdb.retention_days` / `rtdb.max_rows`), startup prune + writer-task re-prune.
- **`emit_row_delivery_batch`** (`comm/bus.rs`) — the ONLY sanctioned RTDB emission path.

### Bounded state (NFR-2)

Classifier correlation/relationship maps capped at 10,000 entries (oldest-first eviction, `MAP_CAPACITY`); emission batches chunked at `RTDB_MAX_EMISSION_BATCH = 512`; the FE row-mutation debug log capped at 512 entries with oldest-first eviction.

---

## Rust Backend — Application Modules

```
src-tauri/src/
+-- main.rs                     — dual-mode entry point (GUI vs CLI)
+-- lib.rs                      — AppRuntime composition root; registers EventBus, commands, state
+-- runtime/
|   +-- mod.rs                  — AppRuntime struct
|   +-- capability.rs           — DesktopCapable, CliCapable traits
|   +-- command_manifest.rs     — `COMMAND_MANIFEST`, the ONE list of registered app commands that `build.rs` hands to Tauri's application manifest (Spec #3147; see `## Tauri Capabilities`)
+-- applications/
|   +-- companion_binding/      — the companion's RECORDED TARGET BINDING (Spec #3293 ST-2, AC-3): the ONE host-owned in-memory record of which application AND which window/instance a successful teleport landed in. `state.rs` (the wire models — `CompanionBinding`, the closed `TeleportRefusalReason`/`BindingLossReason`/`BindingChangeReason` vocabularies, `TeleportOutcome`; the `CompanionBindingState` mutex + the pure label→application rule), `commands.rs` (`companion_binding_get` / `companion_binding_teleport`, the `companion-binding:changed` / `companion-binding:lost` broadcasts through the EventBus, and the bound window's `CloseRequested`/`Destroyed` subscription). Written by the SHIPPED `companion-teleport` path (Ctrl+right-click in the destination window); NEVER persisted — a restart must not resurrect a dead binding; cleared ONLY by a loss event or replaced by another successful teleport (never by presence or the idle auto-return)
|   +-- terminal/               — PTY-based AI CLI terminal
|   |   +-- mod.rs              — TerminalApplication (DesktopCapable)
|   |   +-- state.rs            — TerminalState (PTY writer, buffer, killer) + typed CLI/status/error kinds
|   |   +-- commands.rs         — open/spawn/list/IO/close commands, resume/delete, persisted-record events
|   |   +-- persistence.rs      — durable session records (`feature_terminal_sessions`, bounded retention)
|   |   +-- resume.rs           — per-CLI resume argv + bounded (5 s) typed resume outcome
|   |   +-- open_terminal.rs    — `fredo open-terminal` validation + launch-intent dispatch
|   +-- llm_server/             — In-process companion inference (`llama-cpp-4` bindings)
|   |   +-- mod.rs              — persisted setting keys + the module map
|   |   +-- status_keys.rs      — the persisted `llama_server_*` key constants (inert keys kept)
|   |   +-- commands/           — engine lifecycle + status (`engine.rs`), chat turns (`chat.rs`), capability read (`capability.rs`)
|   |   +-- engine/             — the ONE owned engine thread: backend/model load, device enumeration, request shaping, sampling, streaming, MTP, mtmd, detokenization
|   |   +-- engine/engine_config.rs — the five test-only `FREDO_COMPANION_TEST_*` levers (decode path, draft depth, mmap, ubatch, gpu layers), resolved ONCE at start into `EngineConfig` and reported as `requested`/`effective`/`applied`/`notApplied`/`leverSource`/`modelLayers`; a malformed or present-but-blank value REFUSES with the typed `engineConfigInvalid`. Carries the baked shipped constants `SHIPPED_DECODE_PATH` (`Plain`) and `SHIPPED_MMAP` (`Off`)
|   |   +-- engine/decode_path.rs — `DecodePath` + the ONE decode dispatcher: the shipped PLAIN path (one token per step on the target context, no draft session) and the lever-selected SPECULATIVE path, with `SHIPPED_DRAFT_DEPTH` used only by the latter
|   |   +-- engine/reference_config.rs — the committed reference launch (`reference-launch.bat` / `.json`) tokenised by the engine itself, with ORDER-SENSITIVE argv parity pins against the engine's own defaults
|   |   +-- engine/score/       — the companion scoring harness (Spec #3232): the committed fixture set, the structural expectation evaluator, the measured baseline + regression diff, and the persistence path
|   |   +-- engine/kv_cache_spike.rs — the KV-cache measurement spike (Spec #3237): one context per cache candidate at the shipped window, reading `memory_breakdown()`'s `context` axis; driven by `fredo companion score --kv-cache-spike` behind the test-only `FREDO_COMPANION_TEST_KV_CACHE` lever (no shipped default moves)
|   |   +-- skills.rs           — tool-call buffering/validation + the terminal-event plan
|   |   +-- status.rs           — model-driven reply-status extraction (`llm-status`)
|   |   +-- doom_agent.rs       — companion autonomous Doom play (one-shot engine generation)
|   +-- settings/               — Persistent KV settings (SQLite)
|   |   +-- mod.rs              — SettingsApplication
|   |   +-- commands.rs         — save_setting, get_setting
|   +-- setup/                  — OpenCode 2 version gate, PATH management, global plugin install (no OTLP env config), three-file model acquisition, Companion readiness
|   |   +-- mod.rs              — SetupApplication
|   |   +-- commands.rs         — check_cli_installations, install_plugin, check_fredo_in_path, add_fredo_to_path, check_otel_configured, configure_otel, get_setup_plan, check_all_setup, run_setup_step, check_model_files, download_model, check_companion_readiness (`check_all_setup`/`get_setup_plan`/`install_plugin` gate on `MIN_SUPPORTED_OPENCODE_MAJOR`; `install_plugin` copies the one artifact to the global plugins dir via `infrastructure::opencode_service::install_plugin_file` (hash-guarded; never restarts OpenCode's background service); `configure_otel` is a not-required no-op)
|   |   +-- model_download_state.rs — pure required-file manifest (pinned URLs/sizes/SHA-256), on-disk classifier, complete-iff-all-present aggregator
|   |   +-- model_download.rs   — streamed acquisition engine (HTTP Range resume, streaming SHA-256, bounded retry/backoff)
|   +-- screenshot/             — Screen capture (xcap)
|       +-- mod.rs              — Screen capture module
|       +-- commands.rs         — capture_screen_region
|   +-- telemetry/              — Telemetry Tauri commands
|       +-- mod.rs              — TelemetryApplication (DesktopCapable)
|       +-- commands.rs         — telemetry_get_stats, telemetry_purge, telemetry_toggle, telemetry_metrics_toggle, telemetry_logging_toggle, telemetry_logging_set_level
|   +-- pg_supervisor/          — Embedded-PostgreSQL lifecycle supervisor + shared-pool installer (PostgreSQL is the ONLY engine — the KV/application family AND the RTDB/Span stores run on the shared pool; the build-time acquisition mode + SHA-256-pinned archive acquisition and the managed-server lifecycle are unchanged; since Spec #3022 the owner edits the cluster's password/port/log verbosity from Settings → **Database**, applied through a bounded restart that re-points the shared engine via `EngineHandle::swap`; since Spec #3067 an `authMismatch` boot failure — the stored credential drifted from the cluster — also surfaces a prominent, non-modal, consent-gated one-click recovery banner in the app shell, visible WITHOUT opening Settings and never auto-healing because a reset destroys local data, and the storage-unavailable flush-error emitters back off so a failed boot does not flood the log; since Spec #3180 the cluster initialises in its own `<app_data_dir>/postgres/cluster` directory with the postmaster log at the sibling `<app_data_dir>/postgres/log/postgres.log`, a legacy cluster at `<app_data_dir>/postgres` (recognised by `postgresql.conf`) is used as-is, residue at the cluster path is quarantined by rename (never deleted) before `initdb` runs, and a directory that still cannot be initialised surfaces the typed `dataDirNotEmpty` cause; since Spec #3188 an existing-but-EMPTY cluster directory is vacated by the SAME timestamped `<path>.rejected-<timestamp>` rename before `initdb` runs — so `initdb` creates the directory itself and never needs to change an existing directory's permissions (renamed, never deleted, never chmod-dependent) — and a permission refusal that still blocks initialisation surfaces the typed `dataDirPermissionDenied` cause with its remedy, with the `FREDO_PG_CLUSTER_PERMISSION_FAIL` seam driving that refusal deterministically and inert by default)
|       +-- mod.rs              — constants (wall-clock bounds, SettingsStore KV keys, env-gated test overrides) + module tree
|       +-- cluster_dir.rs      — cluster-dir isolation (Spec #3180): resolve the `initdb` target (`<app_data_dir>/postgres/cluster`; the legacy `<app_data_dir>/postgres` when it holds `postgresql.conf`; `FREDO_PG_DATA_DIR` verbatim) + the sibling log dir, quarantine residue by rename (never delete), and the typed `ClusterDirError`; since Spec #3188 it also vacates an existing-but-EMPTY cluster dir by rename before `initdb`, keeps a state-aware typed `ClusterDirError`/`Display`, and exposes the inert-by-default `FREDO_PG_CLUSTER_PERMISSION_FAIL` fault seam so the permission refusal is drivable in-repo
|       +-- runtime.rs          — bounded `PgRuntime` (setup/start/readiness/stop) + synchronous watchdog hard-kill + RAII `Drop` teardown
|       +-- sweep.rs            — PID-marker + `postmaster.pid` recovery (Spec #3551): a stale or malformed lock file is quarantined by rename (`postmaster.pid.stale-<unix_secs>`, never deleted) and a live `postgres.exe` is reclaimed under the unchanged image guard, run at `PgRuntime::start` and in `bootstrap`; the KV PID-marker orphan sweep is unchanged
|       +-- lock.rs             — exclusive PG data-dir lock (single-instance guard, acquired before the sweep) + caller-controlled `acquire_in` lock dir
|       +-- config.rs           — typed `PgSupervisorConfig` sidecar (`<app_data_dir>/postgres-supervisor.json`: non-secret `port` + `logVerbosity`; the password is NEVER a field) — atomic load/save, defaults on absent/malformed, read before the cluster starts (Spec #3022)
|       +-- state.rs            — `start_supervisor`/`stop_on_exit` wiring, `await_ready` gate, `pg_supervisor_status` + `pg_server_log_tail` commands; the config commands `pg_config_get`/`pg_config_apply`/`pg_database_reset` (bounded restart, `EngineHandle::swap` re-point, SQLSTATE-based `failureKind`; Spec #3022)
|       +-- acquisition.rs      — build-time acquisition mode (`runtime-download` default / `bundled` feature) + priced constants + integrity-pinned archive acquisition (reuses the ONE streaming engine)
|       +-- extraction.rs       — verified-archive extraction (streaming tar/gz, single top-level component stripped) + trusted-install marker (`.fredo-pg-extracted`)
|       +-- credentials.rs     — OS-keychain PG loopback credential (service `fredo.postgres`, account `loopback:password`; fixed loopback-only fallback + `FREDO_PG_PASSWORD_FILE`/`FREDO_PG_KEYCHAIN_DISABLED` test seams)
|   +-- db_client/              — Built-in SQL Studio client (Spec #2950): named saved connections + OS-keychain credentials, lazy `pg_catalog` schema browse, `sqlparser`-gated query execution (read-only default; destructive/`unknown` confirmation; plus, since Spec #3080, **server-side** read-only enforcement — `SET default_transaction_read_only = on` applied to every physical connection of a read-only pool via an `after_connect` hook, so PostgreSQL itself rejects a `read`-classified mutating statement with SQLSTATE `25006`), bounded result sets, per-connection history/saved queries, CSV/JSON export; plus, since Spec #3029, ONE seeded built-in connection ("Fredo") to the embedded cluster (database `fredo`, role `postgres`; endpoint resolved live at connect time via the `infrastructure::storage::embedded_pg` seam, keychain-only password, no persisted port or secret)
|       +-- mod.rs              — application module wiring + module tree
|       +-- types.rs            — `Db*` wire types/enums (camelCase serde)
|       +-- state.rs            — `DbClientState` (per-connection `sqlx::PgPool` registry, bounded result cache, app-data state dir)
|       +-- seam.rs             — env-gated failure/state-dir test seams (`FREDO_DBCLIENT_FORCE_FAIL` / `FREDO_DBCLIENT_STATE_DIR`)
|       +-- credentials.rs      — OS-keychain credential store (`keyring`; service `fredo.dbclient`)
|       +-- connect.rs          — connection test/save/list/delete + bounded connect/session
|       +-- schema.rs           — lazy per-level `pg_catalog` browse
|       +-- classify.rs         — quote/comment-aware statement splitter + `sqlparser` classification
|       +-- query.rs            — read-only/destructive/`unknown` safety gates, execution, bounded result cache + pagination
|       +-- commands.rs         — the nine `db_*` Tauri commands
|   +-- doom/                   — Doom Mode runtime + dedicated game window (Spec #2968) + companion autonomous play (Spec #2969) + secret activation + mode lifecycle (Spec #2970) + durable campaign save/resume across sessions (Spec #2972): native in-process pure-Rust engine (`neurodoom` 0.6.7, BSD-3-Clause) behind a Fredo-owned adapter — no child process, no loopback HTTP bridge, no vendored engine source, no toolchain/provisioning; live frame canvas, continuous-clock autoplay loop with an injectable tick seam (Spec #3026), `iddqd`/companion-voice entry, global `doom-mode-changed`, companion voice-suppression gate, dedicated PostgreSQL feature-store resume point (`feature_doom_save`, Spec #3011) advanced on every level transition, playable offline on a fresh install with the bundled shareware `DOOM1.WAD` (Spec #3023) + opportunistic loot/weapon collection along the route (Spec #3054)
|       +-- mod.rs              — application module wiring + module tree
|       +-- engine.rs           — `DoomEngineState`/`DoomSession` over `neurodoom::ClassicEngine`: in-process launch/read_state/step/reset/frame_rgba/stop, the parity observation contract (+ the bounded `walls` geometry appended by `perception.rs`, Spec #3030), bundled-WAD load (+ the `FREDO_DOOM_WAD_PATH` seam), typed `wadMissing`/`wadCorrupt`/`engineStartFailed` errors, and the deterministic `run_bounded_driver` (clock-seam extended, Spec #3023 / #3026) + the additive `front_enemy_hp_start`/`front_enemy_hp_floor` report fields (the re-scoped AC2 hp-reduction observable) and the dead/always-0 `kills` projection (Spec #3053)
|       +-- perception.rs       — bounded wall/obstacle geometry for the model observation: pinned near/sampling-range + ray-count + byte-budget constants, the pure `walls_observation` projection over `neurodoom::perception::PerceptionFrame`, the engine→frame bridge, and the `FREDO_DOOM_FAIL_PERCEPTION` test-only fallback lever (Spec #3030); plus the additive bounded `forward` sensor (per-ray `distance`+`class` wall|door|enemy|floor, `openings`, `doorBearings`, `exitBearing`) as a sibling of `walls` (Spec #3039)
|       +-- navigation.rs       — the deterministic route model over the full `MapData`: a clearance-aware walkable grid + A\* + string-pulling with an ENGINE-ACCURATE passability predicate (headroom ≥ player height, step-up ≤ `DOOM_MAX_STEP_HEIGHT` (probed = 24), door-open clearance), the non-secret-level walkability scan, and `route_plan`/`route_waypoints` (Spec #3039)
|       +-- plan.rs             — the pure deterministic plan executor: one plan step per engine tick, first-class doors (`DoomDoorKind` + `use` + a bounded wait for a passable door), the five re-plan triggers, and the additive `plans`/`replans`/`planIndex` status (Spec #3039)
|       +-- local_route.rs      — `LocalRouteSource`: a deterministic, model-independent `DoomDecisionSource` that derives a plan from `navigation::route_path` and follows it; selected by `FREDO_DOOM_AGENT_DECISION_SOURCE=local` (Spec #3039)
|       +-- combat.rs           — the pure deterministic combat-engagement policy: target selection from the LOS-gated front intel (`enemies[]`), bounded `turn-*` acquisition then one bounded `shoot`/tick while a front target is present, and a low-health disengage (no fire + a bounded back-off); shares ONE front-enemy predicate with `safety_reflex` (Spec #3053)
|       +-- loot.rs             — the pure deterministic loot policy: selects the first in-range `items[]` pickup (within `DOOM_LOOT_ACQUIRE_RANGE`) not blocked by the position-invariant item-kind signature, and emits a route-aligned bounded deflection (`bucket_deflection` ±`DOOM_LOOT_NUDGE_DEGREES`) + a bounded `forward` — the opportunistic collect layer (Spec #3054)
|       +-- clock.rs            — `DoomTickClock` injectable tick seam (`TokioTickClock` production / `FixedTickClock` deterministic) + the continuous-loop pacing/reflex/degraded constants (Spec #3026)
|       +-- state.rs            — `DoomErrorCode`/`DoomLaunchResult`/`DoomStatus` wire types, timeout constants, SettingsStore keys, env seams
|       +-- failure_seam.rs     — `FREDO_DOOM_FAIL_ENGINE_SPAWN` seam: refuses native engine construction before any session exists → `engineStartFailed` (repurposed for the native engine, Spec #3023)
|       +-- actions.rs          — engine action vocabulary (`DOOM_ACTION_*`, `action_vocabulary_json`), translated to `neurodoom::PlayerAction` (Spec #2969 / #3023)
|       +-- autoplay.rs         — autoplay wire contract (`DoomAutoplayPhase`/`ErrorCode`/`Status`/`Result` + tick/failure/timeout budgets); status carries `degraded` (Spec #3026) plus `escapes`/`stuckTicks` (Spec #3031) and `episode`/`map`/`completed` and the code `campaignComplete` (Spec #2972) plus the additive `kills`/`engagements` combat telemetry (Spec #3053)
|       +-- decision.rs         — `ScriptedDecisionSource` deterministic decision lever (+ `delayMs`/`stall` induction entries, Spec #3026) + `FREDO_DOOM_AGENT_*` env seams (Spec #2969)
|       +-- agent.rs            — continuous-clock control loop: advance one tick per injected clock period, poll the pending decision non-blockingly, hold the last intent with a safety reflex (no blind wall-run; no fire without a target), degrade pacing on an unavailable/slow decision (never stop), resume positioning at the campaign coords before the first step, terminal-state discrimination (death → same-level restart; level exit → advance + persist), completion at the campaign end (Spec #2969; transport reworked to the in-process adapter Spec #3023; continuous-clock loop + reflex + degrade Spec #3026)
|       +-- mode.rs             — `DoomModeState` + `DoomModePhase`/`DoomModeOrigin`/`DoomModeStatus`/`DoomModeResult`, enter/exit lifecycle (direct activation — no provisioning phase, Spec #3023), global `doom-mode-changed` broadcast, `FREDO_DOOM_MODE_FAIL_ENTER` failure seam (Spec #2970)
|       +-- save.rs             — `DoomSave`/`DoomSaveStatus`/`DoomCampaign` persistence contract: parse/serialize (rejects unknown version and out-of-range episode/map/skill), typed PostgreSQL feature-store load/store (`feature_doom_save`, singleton `id='singleton'` row, atomic upsert; Spec #3011) + induction-lever env seams (`FREDO_DOOM_SAVE_STATE_DIR`/`FREDO_DOOM_SAVE_FORCE_FAIL`); single-episode shareware campaign constants E1M1–E1M9 with save version 2 (Spec #3023)
|       +-- progress.rs         — `DoomProgressWriter`: one bounded `DoomSave` persisted per campaign transition (best-effort; a write failure never fails the run) (Spec #2972)
|       +-- commands.rs         — open_doom_window, launch_doom_runtime, stop_doom_runtime, get_doom_status, doom_read_state, doom_step, doom_frame_raw, start/stop/get_doom_autoplay, get/reset_doom_save, enter/exit/get_doom_mode_status + exit/close hooks (all route through `engine.rs`; no provisioning commands, Spec #3023)
|   +-- installed_apps/        — Third-party applications — the third-party trust boundary (Spec #3147): a user-picked `.zip` becomes a validated, SHA-256-pinned, INERT directory under `<app_data_dir>/installed-apps/<id>/`, served as a document at the host's own `fredoapp` origin and opened in its own `installed-<id>` window — which since Spec #3502 loads Fredo's own bundle at the host route `index.html?view=installed-app&id=<id>` and frames the third-party `fredoapp` document in a full-viewport cross-origin iframe (Spec #3503 adds the second third-party source: an app folder read in place from the user-chosen addon folder — no archive and no copy — whose declaration is the user's own `fredo-app.json`, re-read and re-validated per call). Nothing from a package is executed during install (the manifest is `serde_json` only); the window's authority is the named companion-host capability set of `capabilities/installed-app-commands.json` — the framed third-party document shares it, including `core:event:allow-emit`, and every command outside the named set stays ACL-refused.
|       +-- mod.rs              — module map, the frozen `InstalledAppRefusalCode` vocabulary (22 `snake_case` wire codes — Spec #3144 adds NO code, reusing `id_not_installed` for a turned-off app and `io_error` for a lifecycle IO failure), `InstalledAppError`/`InstalledAppResult`, the on-disk layout constants (`PACKAGE_MANIFEST_FILENAME`, `INSTALLED_RECORD_FILENAME`, `INSTALLED_FILES_SUBDIR`, `RESERVED_PATH_SEGMENT = "__fredo"`, the host-owned `INSTALLED_APPS_STATE_FILENAME = "installed-apps-state.json"`) and the three archive budgets (4,096 entries / 256 MiB total / 64 MiB per file)
|       +-- manifest.rs         — `fredo-app.json` decode + every field rule with a binding error precedence (malformed → unknown key → version → fields → engines range); `manifestVersion: 1` remains a CLOSED schema and is still accepted; **`manifestVersion: 2` (Spec #3291) adds the optional `capabilities.orderActions` DECLARATION block** — each row declares an action id, label, description, `risk` (`read | changing | destructive`; `unknown` is never declarable), `undoable`, the `consequence` its rule requires and typed arguments; a v1 manifest carrying the key is refused at `capabilities.orderActions`, and the accepted version set is `[1, 2, 3, 4]` so an already-installed package keeps installing and re-reading (the declaration slice ships **no acting leg**); **`manifestVersion: 3` (Spec #3433) adds the optional row key `capabilities.orderActions[i].hostAction`**; **`manifestVersion: 4` (Spec #3504) adds exactly one capability key, `capabilities.localBackend`** — the closed key set `["entry"]` validated by `validate_backend_entry_path` (relative POSIX, no shell metacharacter, no `__fredo` segment, `.exe` on Windows and no denied script extension elsewhere) and `read_local_backend`'s ladder after the order-actions reader, with the capability id `high-risk.local-backend` declared ONLY by the object's presence (listing it in `capabilities.highRisk` is refused `manifest_invalid_field`); the hand-implemented id pattern (the id charset IS the window-label charset — `^[a-z0-9][a-z0-9-]*$`, **no dots**, because the id becomes part of the `installed-<id>` label and Tauri refuses `.` in a label; the two are bound by a test against Tauri's own `is_label_valid` predicate; ≤ 96 chars, `RESERVED_APP_IDS` = the 7 built-in ids); `engines.fredo` semver range checked against `CARGO_PKG_VERSION`; and the declared-data caps, checked LAST so every field rule above keeps its precedence — at most 16 tables, at most 10,000 rows in any table's `retention.maxRows`, at most 100,000 rows across the package (a table that declares no `retention` gets the 10,000-row default; a PRESENT `retention` must carry an integer `maxRows`, because `null` or a `ttlDays`-only object leaves the table with no row bound at all), every one an inclusive limit and published as data in the schema's `x-fredo-data-caps`
|       +-- order_actions.rs   — the installed order-action DECLARATION contract (Spec #3291, slice 1 — `manifestVersion: 2` only): `InstalledOrderAction` + the ONE declarability rule (a declarable `risk`, `read` ⇒ `undoable: false` and no consequence, `!undoable && risk !== 'read'` ⇒ a non-empty consequence, unique ids, named/unique/typed args) refused as `ManifestInvalidField` at the exact field path with **no new refusal code**, plus the per-call host read `read_installed_order_actions` (no cache; resolves the declaration through the ONE published-declaration reader `addon_source::read_published_declaration` — a registry package's canonical `manifest.json` or an addon-folder app's own `fredo-app.json`, registry wins on a shared id, the folder declaration pin verified before parse — fail-closed to zero actions on any refusal, so both install routes read the declaration). Declarations only — nothing acts in this slice; the act leg is #3433
|       +-- archive.rs          — ZIP ingest where every safety rule is Fredo's own decision rather than a crate sanitizer: absolute / drive / UNC / backslash / NUL / `..` / non-regular entry, the reserved `__fredo` segment, then a normalize-join containment check (zip-slip); budgets validated over the DECLARED sizes before any payload is read and re-enforced while writing
|       +-- store.rs            — the on-disk install root (directories ARE the registry — no central index); per-file SHA-256 sorted by path + one aggregate digest; the atomic install (sibling staging directory renamed into place only after `manifest.json`, `record.json` and every payload byte are on disk, so a refusal leaves no partial `<id>/`); the per-directory RESILIENT listing (`list_installed_resilient` — a damaged record/manifest is a `Failing` row, never a failed listing, Spec #3144); and the removal primitive (`remove_install`: rename-aside into `installed-apps-removing/`, then delete); plus the shared install preflight (Spec #3491: `ValidatedInstallSource` + `validate_archive_for_install`) that both `install_archive_with_mode` and the advisory security check call, so archive/manifest/already-installed refusals cannot drift; and the WIRE origin discriminator an entry carries (`AppOrigin`: `installed` | `addon-folder`, with `InstalledAppEntry::from_addon_manifest` projecting a folder-sourced app, Spec #3503); **Spec #3504** adds the manifest pin: `write_staged_install` records `manifestSha256` (the SHA-256 of the canonical `manifest.json` bytes it wrote), `read_manifest_file` reads the bytes once and compares that buffer's digest **before** parsing (verify-then-parse; a legacy record with no pin still lists and reads its manifest), `verify_manifest_pin` requires the pin and its equality, and `validate_archive_for_install` requires the declared `capabilities.localBackend.entry` to exist as a regular file (`entry_missing` at `capabilities.localBackend.entry`)
|       +-- addon_source.rs     — the addon-folder discovery scan + the ONE published-app resolution (Spec #3503, ST-1/ST-2). `scan_addon_apps` reads the configured folder's **direct subdirectories** only — it never recurses into a sub-subfolder, never follows a symlinked subfolder and never reads outside the configured root — validates each one's `fredo-app.json` through the SHIPPED `manifest::parse_manifest` (deliberately **no second parser**, so a folder app and a package obey exactly one rule set), keeps the scan RESILIENT (one malformed folder becomes ONE `InvalidAddonFolder` row naming the subfolder and one of the frozen 22 codes — never an aborted scan, never a suppressed sibling), RESOLVES an R-3.3 duplicate id to the code-unit-first folder name (surfacing the id and both folder names), and it is registry-agnostic: `registry_id_names` collects the install root's directory NAMES only (no `record.json`, no package bytes). `resolve_published_app` is the **ONE** resolution the window path, the `fredoapp` handler and the dispatcher all use, over exactly TWO roots — `<app_data_dir>/installed-apps/` and the configured addon folder — with the registry winning a shared id (the SAME precedence the listing applies, R-3.5, so the listing and the open can never disagree) and a reserved id refused as `id_is_installed_app` before either root is read
|       +-- commands_security.rs — exactly `installed_app_security_check` (Spec #3491): validates the picked archive through the shared `validate_archive_for_install` preflight (same 22-code refusals, no report), builds a bounded data-only digest, runs ONE bounded in-process companion one-shot turn through the `infrastructure/companion` seam (`SECURITY_CHECK_TIMEOUT` 60 s, `SECURITY_CHECK_MAX_TOKENS` 320), and returns an advisory `InstalledAppSecurityCheckOutcome` — `Report` with `pass | not_pass | could_not_complete` and at most 3 sanitized findings (`reason` present only when `could_not_complete`), or `Cancelled` on a dismissed picker. Installs nothing; a non-completed check never reads `pass`; granted to the built-in window class only (`allow-installed-app-security-check`)
|       +-- security_check.rs    — the pure advisory security-check contract (Spec #3491): `InstalledAppSecurityResult` (`pass | not_pass | could_not_complete`, `snake_case`), `InstalledAppSecurityUnavailableReason` (four closed reasons), the `InstalledAppSecurityFinding`/`InstalledAppSecurityReport`/`InstalledAppSecurityCheckOutcome` wire types, the `SECURITY_CHECK_*` bounds, the data-only digest builder (bounded manifest summary/inventory/text excerpts via the `archive` readers; binaries never decoded), the strict reply parser + sanitizer (unknown fields rejected, 240-char cap, control-strip, secret-pattern redaction, 3-finding cap), and the orchestration mapping of every `CompanionOneShotError`/parse failure to `could_not_complete`
|       +-- commands_install.rs — exactly `installed_app_install` (optional `archivePath`; absent ⇒ the native picker via `rfd`) and `installed_apps_list`; the install runs on the blocking pool and the listing is never called at startup. Since Spec #3503 the listing also MERGES the addon folder's valid apps in with `origin: "addon-folder"` (the addon arm reads no `record.json`), applying the R-3.5 cross-origin precedence in the BACKEND so the wire list never carries two rows for one id
|       +-- commands_development.rs — exactly `installed_app_install_development` (Spec #3241): the ONE way to load a build as a DEVELOPMENT build. A separate module so the shipped install command's signature and `commands_install.rs`'s exactly-two-command guard both survive untouched; the marker is written into the staging directory, so the install rename publishes it atomically
|       +-- commands_manage.rs — exactly `installed_app_disable`, `installed_app_enable` and `installed_app_remove` (Spec #3144); disable/enable record the host-owned lifecycle state and close the window when turning off, remove closes the window, removes the install directory (rename-aside then delete), drops the grants and the lifecycle record, and KEEPS stored data
|       +-- commands_addon_folder.rs — exactly `installed_apps_addon_folder_get`, `installed_apps_addon_folder_set` (optional `folderPath`; absent **or blank** ⇒ the native `rfd` FOLDER picker, and a dismissed picker is a successful no-op returning the unchanged status) and `installed_apps_addon_folder_clear` (Spec #3503, ST-1). All three return the ONE wire shape `AddonFolderStatus` — `path` an **ABSENT** key when none is configured (never `null`, G-413), plus `state`, `appCount`, `apps`, `invalidFolders`, `conflicts` and `shadowed` (the R-3.5 shadow report: a valid folder app whose id an installed PACKAGE already provides, so the drop is auditable rather than silent). They are **webview-facing to the BUILT-IN window class only** — registered in `lib.rs`, listed in `runtime/command_manifest.rs`, granted in `permissions/app/default.toml` — and none of them is in the `installed-<id>` window's named companion-host permission set (`capabilities/installed-app-commands.json`), so an `installed-<id>` window reaches none of them. The filesystem work (folder probe, discovery scan, atomic write) runs on `spawn_blocking`; `set` and `clear` then close every live `installed-<id>` window whose id no longer resolves after the change (the shipped `window::close_installed_window` seam, never a window of an id that still resolves). Nothing runs at startup and the document is re-read per call, so a folder changed outside Fredo is observed on the next call
|       +-- lifecycle.rs        — the host-owned lifecycle state (`<app_data_dir>/installed-apps-state.json`, a sibling of the registry): `disabled` + `last_failure_code`, a fail-closed read (missing/corrupt/unknown-version ⇒ nothing disabled, nothing failed) and the `disabled > failing > working` precedence (Spec #3144)
|       +-- acknowledgement.rs  — the host-owned third-party disclosure acknowledgement store (Spec #3463): `<app_data_dir>/installed-apps-acknowledgements.json` (a sibling of the registry, the consent file and the lifecycle file, never inside an integrity-pinned `<id>/` tree), the document versioned `version: 1` (`{ "version": 1, "acknowledged": [<sorted ids>] }`, the constants `ACKNOWLEDGEMENT_STORE_FILENAME` and `ACKNOWLEDGEMENT_STORE_VERSION` living in `mod.rs`), a fail-closed `read_document` (missing/corrupt/unknown-version ⇒ nothing acknowledged; never errors), atomic writes (same-directory temporary file then rename, ids sorted), `is_acknowledged` / `record_acknowledgement` / `forget_acknowledgement`, and the `InstallAcknowledgement` newtype that accepts only the literal token `third-party-insecure-v1` (shared with `installed_app_install` / `installed_app_install_development`)
|       +-- addon_folder.rs     — the host-owned addon-FOLDER document (Spec #3503, ST-1): `<app_data_dir>/installed-apps-addon-folder.json` (a sibling of the registry, the consent file, the lifecycle state and the acknowledgement store — never inside an integrity-pinned `<id>/` tree), versioned (`ADDON_FOLDER_STORE_FILENAME` / `ADDON_FOLDER_STORE_VERSION` in `mod.rs`) and carrying the folder the user chose, with the `addonFolder` key **ABSENT** when none is configured (never `null`). The read is FAIL-CLOSED (`read_addon_folder` never errors: a missing file, unparseable bytes, an unknown key, a blank folder or a `version` this build does not implement all read as *no addon folder configured*), the write is atomic (`write_addon_folder` through a same-directory temporary file and a rename, the `acknowledgement` pattern, so a half-written document is never read), and `probe_folder_state` derives the non-destructive `AddonFolderState` (`unset` | `ok` | `missing` | `unreadable` | `empty`) from one metadata read and at most one directory read — nothing is created, nothing is written, and a path that is a regular FILE reads `unreadable`
|       +-- scheme.rs           — the `fredoapp` URI-scheme handler: routing (`/<id>/` ⇒ the app's entry document, `/<id>/<relative>` ⇒ a file inside the app's own **serve root** — `<id>/files/` for a registry app, the app's own folder for a folder-sourced one, Spec #3503 — `/__fredo/bootstrap.js` ⇒ the host bootstrap, `/__fredo/beacon` ⇒ the snapshot uplink), the source chosen from the ONE `addon_source::resolve_published_app` the window path also uses, verify-at-serve for the registry arm (read once → hash that buffer → compare to the pin → serve THAT buffer) beside the folder arm's relative-traversal serve (`serve_addon_app`: a path that escapes the app's own folder, a non-regular file including a symlink, and the app's own `fredo-app.json` are refused rather than served, R-2.3), the per-document child CSP, the served document, and the bounded beacon ingress (Spec #3244 ST-7); **Spec #3504** adds the per-document local-backend CSP, re-cut by **Spec #3568 ST-4 (branch A)**: `INSTALLED_APP_CSP` stays byte-identical and `installed_app_csp_for(Option<u16>)` returns it for `None` and, for `Some(port)`, the same eight directives in the same order with exactly two changes — `script-src` gains the conditional `'unsafe-eval'` allowance (present iff the live probe proved the shipped baseline refuses the circuit-evaluation path; `'wasm-unsafe-eval'` only if the probe separately proved a core path needs it, which it did not) and `connect-src` gains `connect-src ipc: http://ipc.localhost http://127.0.0.1:<port>` (the exact port, never `:*`, never a second origin); `request_csp` resolves the requesting app's own running backend port so **every `Route::App` response of the running app id** — entry document, module, chunks, eval-worker script — gets the port-bearing policy while its backend runs, and the bootstrap, the beacon and every other app's document keep the baseline; `audit_installed_csp_with_port` is the pure no-widening audit, and the `__fredo-config.backend` document plus the bootstrap's `installed-app-backend-note` are the document-side contract
|       +-- beacon.rs           — the installed-tier snapshot uplink (Spec #3244 ST-7; the outline read pair is RETIRED by Spec #3350 ST-6): the `__fredo/beacon` ingress (size-bounded, nonce-gated, typed failure, an `installed.beacon.ingress` span), the bounded single-use nonce store, the eval statement carrying the shared projector, and the host↔frontend agent-snapshot correlation seam — no new command, no new capability. Spec #3291 adds the reply's `orders` key: a published package's declared order actions, host-read per call through the ONE published-declaration reader (`addon_source::read_published_declaration`; both install routes), carried on the EXISTING reply (present even when the snapshot leg failed, because a closed window can still declare) and ABSENT when nothing is declared — never `null`, never `[]`. The two correlation legs have their own windows: the read leg's `BEACON_TIMEOUT_MS = 2_000` / `BEACON_NONCE_TTL_MS = 2_000` are unchanged, and the act leg (`run_installed_order_steps`) waits `BEACON_RUN_TIMEOUT_MS = 6_000` (bounded below the frontend's `INSTALLED_ORDER_RUN_TIMEOUT_MS = 8_000`), each nonce's TTL following the correlation that minted it
|       +-- bootstrap.js        — host-authored (`include_str!`), Chakra-free loading → usable / loading → failure (with Retry) surface at the app's own origin: 10 s mount watchdog, `window.onerror`/`onunhandledrejection`, and `window.__FREDO_APPLY_THEME__` (the screen-outline reporter it used to define was RETIRED by Spec #3350 ST-6; the installed read rides `agent_seam.js`, which ships `window.__FREDO_REPORT_AGENT__` — `eval`'d by `beacon.rs::report_agent_statement`)
|       +-- window.rs           — `installed-<id>` labels, the host-route window URL (`index.html?view=installed-app&id=<id>` via `installed_app_host_route` and `WebviewUrl::App` — since Spec #3502 the window loads Fredo's own bundle, which frames the third-party `fredoapp` document at `<origin>/<id>/` in a full-viewport cross-origin iframe; the former `WebviewUrl::External` build is retired), the pre-window gate (`resolve_open_target`: it takes the ONE `addon_source::resolve_published_app` resolution, then verifies the whole install record against the bytes on disk for the registry arm — while a folder-sourced app has **no record to verify** (R-2.1b's no-copy rule), so its folder manifest is re-read and re-parsed instead), the singleton build/focus, and the close path. `installed-<id>` is the INSTALLED window class only: the third window class's `companion-overlay` label is built by `infrastructure/companion_overlay.rs` over a third-party window and is never an installed label (Spec #3383)
|       +-- commands_window.rs  — exactly `installed_app_open` (`appId`, optional `acknowledge` → `InstalledAppOpenOutcome`: `opened` or `acknowledgement_required`; an unacknowledged app returns `acknowledgement_required` with no window built) and `installed_app_close` (`appId` → `bool`); the resolution, and — for a registry app — the record verification, run on the blocking pool, the window on the async runtime, and the app's declaration is re-read per call from the arm that owns it (`store::read_manifest_file` for a registry app, `addon_source::read_folder_manifest` for a folder-sourced one)
|       +-- authority.rs      — the installed tier's authority surface (Spec #3146): the caller tier + identity derived from the IPC webview's OWN `installed-<id>` label (`classify_window_label` — never a client-supplied field), the closed capability vocabulary (`CapabilityId` + its high-risk test), the six-code refusal shape, and `read_authority_grants` — the ONE per-call declaration read (no cache; fail-closed to zero reach when the declaration is unreadable). Since Spec #3503 its declaration SOURCE follows the ONE `addon_source::resolve_published_app` resolution, so a folder-sourced app's own `fredo-app.json` reaches the authority path exactly as a registry package's `manifest.json` does (no addon-specific branch, R-4.2)
|       +-- dispatch.rs       — the installed-tier dispatch command `installed_app_invoke` (Spec #3146; it is one entry of the `installed-<id>` window's named companion-host capability set since Spec #3502, and every command outside that named set stays ACL-refused), the ordered action→capability table (`DISPATCH_TABLE`), and the per-call gate (label→identity → published-application resolution → vocabulary → declaration + per-application consent → data scope), the derived app id OVERWRITTEN into any client-supplied `applicationId` before a handler sees it, and the six-code refusal shape. Since Spec #3503 the published-application check uses the ONE `addon_source::resolve_published_app`, so a folder-sourced app reaches the SAME dispatcher with no addon-specific branch (R-4.2). Spec #3504 adds `HOST_ONLY_CAPABILITIES` (the one-member set `[high-risk.local-backend]`): `DISPATCH_TABLE` stays the unchanged eight rows, and the amended ordered-exact-set test requires every `CapabilityId::ALL` arm to be dispatched or host-only
|       +-- local_backend.rs   — the host-owned local-backend manager (Spec #3504): host-internal state reached only from the host's lifecycle hooks (`installed_app_open`, `installed_app_close`, `installed_app_disable`, `installed_app_remove`, `installed_app_consent_revoke`, the installed window's `Destroyed` hook, the `fredoapp` handler and `RunEvent::Exit`) — **no command, no grant, no capability, no event**. `LocalBackendManager` keeps at most one instance per app id (`ensure_started` reuses a live child and reaps a dead one; `stop`, `stop_all` and `stop_all_on_exit` kill the process tree bounded and leave no orphan), allocates an ephemeral port on `127.0.0.1` only and a fresh 122-bit per-instance bearer token (`Uuid::new_v4()`, `Authorization: Bearer <token>`), verifies the declaration before launch (`store::verify_manifest_pin`, the recorded entry, the folder declaration pin), launches the resolved absolute entry path inside the package's serve root **directly** (no shell, no `PATH`, `current_dir` the per-app data dir `<app_data_dir>/installed-apps-backend-data/<id>/`, the exact env set `FREDO_LOCAL_BACKEND_PORT` / `FREDO_LOCAL_BACKEND_TOKEN` / `FREDO_LOCAL_BACKEND_DATA_DIR` / `FREDO_LOCAL_BACKEND_PACKAGE_DIR`), waits for readiness bounded by `LOCAL_BACKEND_READY_TIMEOUT_MS` (8 s, inside the bootstrap's 10 s watchdog), and records the outcome vocabulary (`LocalBackendState` `running | consent_required | failed`; `LocalBackendRefusalCode` `entry_missing | manifest_not_pinned | integrity_mismatch | start_failed`) as the `LocalBackendDocument` embedded as `__fredo-config.backend`. It also owns the folder declaration-pin store `<app_data_dir>/installed-apps-declaration-pins.json` (`version: 1`, fail-closed read, atomic write). The honest limit: the backend runs as the user with the user's own OS privileges, and there is **no OS sandbox**
|       +-- theme_state.rs      — the `ThemePayload`/`ThemeToken` transport types and the backend's in-memory theme mirror the handler inlines at serve time, with a system-colour fallback so a first paint is never unstyled
|       +-- theme_push.rs       — exactly `installed_apps_push_theme`: validate the host's resolved token values (custom-property names only, 256-token cap), write the mirror, and `Webview::eval` the theme into every live `installed-*` window (no database, no file)
+-- infrastructure/
    +-- comm/                   — The single IPC emitter + the adapter trait
    |   +-- mod.rs              — re-exports: EventBus, CommAdapter, InternalAdapter (deliberately NO `event::` re-export — that vocabulary moved to the domain crate, Spec #3201)
    |   +-- bus.rs              — EventBus (emit_row_delivery_batch — the ONLY RTDB emission path)
    |   +-- adapter.rs          — CommAdapter trait
    |   +-- adapters/
    |       +-- mod.rs
    |       +-- internal.rs     — InternalAdapter (fredo emit enrichment)
    +-- companion/              — Shared companion runtime helpers (Spec #2857)
    |   +-- models.rs           — required model-file manifest (pinned names/sizes/SHA-256) + on-disk probe
    |   +-- performance_mode.rs — `PerformanceModeState` (provider-agnostic companion voice/audio suppression gate; read by `voice/` + `llm_server/` without importing `applications/doom`) (Spec #2970)
    |   +-- skills.rs           — the provider-agnostic companion skill contract + `SkillRegistry` (the three shipped static `open_app` / `close_app` / `doom_mode` declarations, which Spec #3243 appends the fourth static `order` skill after via `with_order_support()` — four static skills, still nothing generated)
    |   +-- one_shot.rs         — the provider-agnostic one-shot companion seam (Spec #3491): the `CompanionOneShot` async trait (`one_shot_text`), `CompanionOneShotRequest`, `CompanionOneShotError { Unavailable, NotReady, TimedOut, Unusable }`, the host-managed `CompanionOneShotState` holder and the shared `SECURITY_CHECK_TIMEOUT` (60 s); the engine adapter `EngineCompanionOneShot` lives in `applications/llm_server/engine/stream.rs` and is wired in `lib.rs`, so neither application imports the other
    +-- companion_overlay.rs    — the THIRD window class's host half (Spec #3383): the Fredo-owned always-on-top surface (`OVERLAY_WINDOW_LABEL = "companion-overlay"`) drawn over a third-party application's own window — created on demand (never at startup), then positioned, resized, shown and hidden by the host; the lifecycle is host-driven, and the module carries the class's ONE webview-facing command (`companion_overlay_ready` — the paint gate + layout/presence report)
    +-- voice/                  — Local voice capture, model-audio only (Spec #2877; on-device engine removed in #2914): native capture + one bounded clip session
    |   +-- capture.rs          — native cpal (WASAPI) input stream → mono-mix + resample → 16 kHz chunks; env-gated deterministic WAV feed seam (#2887 — absent unless the feed variable is set, and it opens no device)
    |   +-- session.rs          — single app-global session; the worker owns the capture stream and the bounded model-audio clip
    |   +-- state.rs            — `Stt*` IPC wire types (camelCase), incl. the `readyMs` / `phase` / `limitMs` observables and the `MAX_AUDIO_CLIP_MS` bound
    |   +-- commands.rs         — stt_list_devices, stt_start, stt_stop, stt_cancel, stt_status, stt_take_audio_clip
    +-- rtdb/                   — RTDB row store — the production event pipeline
    |   +-- store.rs            — RtdbStore (engine-selected; never touches telemetry_spans)
    |   +-- cache.rs            — LRU row cache + write-behind queue + retention knobs
    |   +-- project.rs          — RowDelivery / RowDeliveryBatch projection
    |   +-- query/              — the RTDB query language (parse + schema validation)
    |   +-- subscriptions.rs    — SubscriptionRegistry
    |   +-- flush.rs            — FlushLoop (coalescing windows, 512-row chunking, replay settle markers)
    |   +-- health.rs           — ingest-pipeline liveness heartbeat (Spec #3064)
    |   +-- commands.rs         — Rtdb orchestrator + subscribe_events/unsubscribe_events; `impl RowSink for Rtdb` (the domain crate's one port into the platform)
    |   +-- backfill.rs         — canonical backfill from telemetry_spans (read-only)
    +-- application_data/           — application-owned declared tables (declaration → projection → read/watch)
    |   +-- declaration.rs      — declaration model + hard named validation
    |   +-- registry.rs         — persistence, schema-aware materialization, additive migration
    |   +-- store.rs            — ApplicationDataStore (metadata + tombstones; shares the storage engine seam)
    |   +-- projection.rs       — projection engine (row-source + rollup entry points)
    |   +-- session_rollup.rs   — the closed sessionRollup aggregate
    |   +-- watch.rs            — global watch registry (table/record/query + field narrowing)
    |   +-- envelope.rs         — ApplicationRowNotification / ApplicationDeliveryBatch wire types
    |   +-- backfill.rs         — one-time projection backfill (read-only)
    |   +-- lifecycle.rs        — declared-table retention + tombstone guard
    |   +-- commands.rs         — application_data_declare/read/watch/unwatch/write/delete
    +-- storage/
    |   +-- engine.rs           — the storage engine seam: Dialect/StoreEngine/PgEngine + swap-once EngineHandle + pool constants + the read-only canonical handle
    |   +-- mod.rs              — SettingsStore (KV store on the shared engine: synchronous PG-hydrated settings cache + async data plane)
    |   +-- boot_config.rs      — the synchronous JSON boot-config (`postgres_pid` marker; the `FREDO_DATA_DIR` resolver)
    |   +-- settings_cache.rs   — volatile sync settings cache hydrated once from the PostgreSQL `settings` table
    |   +-- application_store.rs    — DynamicTableStore (typed application-level tables on the shared engine)
    |   +-- span_store.rs       — SpanStore (telemetry span persistence on PostgreSQL)
    |   +-- memory_store.rs     — MemoryStore (durable agent memory: tombstoned delete in one transaction, scoped reads that refuse `'unscoped'`; Spec #3142)
    |   +-- memory_read.rs      — the ONE agent-memory block renderer (Spec #3143): the five-state table, the token counter, the tag rule, the block template, the toggle and the freshness-keyed cache, plus the `fredo::memory::render` diagnostic
    +-- telemetry/              — Telemetry tracing + metrics + logging
    |   +-- mod.rs              — SpanCollector + SpanBuffer
    |   +-- metrics_collector.rs — MetricCollector
    |   +-- log.rs              — LogCollector + LogBuffer + LogBridgeLayer
    |   +-- backoff.rs          — per-site `ErrorBackoff` (bounded exponential back-off, base 1 s / ×2 / cap 60 s) gating the repeated storage-unavailable flush-error emissions while the engine is fail-closed; reset on a successful write (Spec #3067)
    +-- ipc.rs                  — local socket server + CliCommand dispatch + the bounded IPC client (`CLI_IPC_TIMEOUT` = 30 s around one connect/write/read, typed `CliIpcTimeout`, no retry)
    +-- cli/                    — clap CLI parser
    |   +-- mod.rs              — Cli root; run() + build_ipc_command()
    |   +-- commands/
    |       +-- mod.rs
    |       +-- emit.rs         — emit event command
    |       +-- setup.rs        — setup subcommand
    +-- otlp/                   — OTLP receivers
        +-- mod.rs              — `ReceiverContext` + the typed `start_with_ports` entry point (the ONE OTLP receiver entry point)
        +-- ingest.rs           — raw span/metric/log → telemetry_* mapping, persisted on receipt
        +-- raw.rs              — raw OTLP persistence helpers (SpanStore::insert_raw_spans)
        +-- grpc.rs             — gRPC receiver (:4317)
        +-- http.rs             — HTTP receiver (:4318)
+-- utils/
    +-- mod.rs                  — utils module root
    +-- error.rs                — anyhow re-exports

```

The agent-telemetry domain rules do **not** live under `src/` — they are a workspace member at `apps/tauri/src-tauri/crates/telemetry-domain/`, a crate that cannot reach the Tauri platform (Spec #3201; AC1's guard asserts it against the resolved graph). Its modules are the four that moved out of `infrastructure/rtdb/`, plus the wire vocabulary that moved out of `infrastructure/comm/event.rs`:

```
crates/telemetry-domain/src/
+-- lib.rs                      — the crate root; the `RowSink` port (the domain rules' ONE dependency on the hosting platform, implemented by `rtdb/commands.rs`)
+-- event.rs                    — FredoEvent (CLI wire format), EventType, EventProvider, Transport, EventState (moved from `infrastructure/comm/event.rs`)
+-- attrs.rs                    — pure GenAI-attribute helpers + registry constants (moved from `infrastructure/rtdb/attrs.rs`)
+-- rows.rs                     — ChatRow / ToolUseRow / AgentSessionRow + field tables (moved from `infrastructure/rtdb/rows.rs`)
+-- merge.rs                    — KeepFirst / LastNonZero / LastWins merge rules (moved from `infrastructure/rtdb/merge.rs`)
+-- classifier/                 — IngestClassifier, split by row family (moved from `infrastructure/rtdb/ingest.rs`)
    +-- mod.rs                  — the classifier + its port-facing entry points
    +-- session.rs              — the agent-session row family (`run_agent` spans)
    +-- turn.rs                 — the chat-turn row family + the per-turn token deltas
    +-- tool.rs                 — the tool-use row family (`execute_tool` spans)
    +-- agent.rs                — per-span classification, agent identity, span timing
    +-- relationship.rs         — child→parent registration, the re-key, instruction injection, and the parent-prompt cache helpers (moved from `infrastructure/comm/adapters/parent_prompt_cache.rs`)
```

The dependency rule is deliberately narrow: general-purpose libraries only, no `tauri`, no settings store, no `path` dependency escaping `crates/`. The permitted edge points the other way — platform modules depend on this crate (`rtdb/store.rs`, `rtdb/backfill.rs`, `rtdb/commands.rs`, `application_data/*`, `comm/adapter.rs`, `comm/adapters/internal.rs`); the reverse must never exist.

### Capability Traits

| Trait | Meaning |
|-------|---------|
| `DesktopCapable` | Application registers Tauri commands and manages Tauri state |
| `CliCapable` | Application can be invoked from the `fredo` CLI |

### DynamicTableStore — Typed Application-Level Store (embedded PostgreSQL)

The `DynamicTableStore` (`infrastructure/storage/application_store.rs`) provides a generic, typed-column store for any application, backed by the shared embedded-PostgreSQL engine (the shipped default since Spec #2979; the SQLite data path was removed). Each application gets namespaced tables (`feature_{application_id}_*`, the frozen `LEGACY_TABLE_PREFIX` — byte-identical to the pre-rename on-disk tables; NO-MIGRATE) with column types TEXT, INTEGER, REAL, or BLOB. Cross-application isolation is enforced — an application cannot access tables belonging to another application.

**Tauri commands** (registered in `lib.rs`):
| Command | Description |
|---------|-------------|
| `application_store_ensure_table` | Create a namespaced table with typed columns |
| `application_store_insert` | Insert rows; returns count |
| `application_store_query` | Query rows with optional WHERE, ORDER BY, LIMIT |
| `application_store_update` | Update matching rows; returns count |
| `application_store_delete` | Delete matching rows; returns count |

**Frontend client**: `shared/lib/applicationStore.ts` wraps each command via `adapterBridge.invoke()`.

**Storage engine seam (slices 2-3 of the PostgreSQL migration).** The KV/application store family (`SettingsStore`, `DynamicTableStore`, `ApplicationDataStore`, and the read-only `ProjectionEngine` + declared-table backfill) no longer opens its own SQLite connection. They share ONE `EngineHandle` (`infrastructure/storage/engine.rs`) — a swap-once handle that starts `Pending` and is installed to PostgreSQL exactly once, on the background task after the slice-1 supervisor's `await_ready` resolves and the startup schema set has been created on the candidate pool. The engine is **PostgreSQL-only**: Spec #3005 removed the SQLite data-plane variant, the engine selector, and the legacy migration/backout subsystem. If the schema-init leg fails, nothing is installed, the handle stays `Pending`, and the data plane fails closed with a structured reason — there is **no SQLite data-plane fallback**. Dynamic identifiers are double-quoted and namespace-validated. `SettingsStore` keeps a synchronous, PG-hydrated settings cache and an async data plane. Slice 3 puts `RtdbStore` and `SpanStore` on the same `EngineHandle` (plus a read-only canonical handle for the backfill/projection paths): all six canonical/telemetry tables are created 1:1 on the active engine and the perf-sensitive write-behind/LRU contract is preserved verbatim (cache 10,000 / queue 4,096 / non-blocking `try_send` / ~30 ms coalescing / one transaction per kind per batch / 60-minute prune / durable `COALESCE(MAX(seq),0)`). **Spec #3142 adds the third slice-3 initializer** — the durable agent-memory family (`memory_records`, `memory_tombstones`; one `PG_MEMORY_DDL` source in `engine.rs`, registered by `register_slice3_pg_schema_inits` beside the rows and telemetry initializers), so a fresh cluster carries eight tables through three initializers and a second boot is an `IF NOT EXISTS` no-op (AC-9). PostgreSQL is the shipped default (slice 6); the shared pool is sized for a single-client desktop (`PG_POOL_MAX_CONNECTIONS` 8) while the embedded **server** is raised to `max_connections = 12` (Spec #3028) so the pool cap no longer EQUALS the server limit and a second client (the built-in PostgreSQL app, or an external `psql`) always has headroom; the server-knob overlay is **reconciled in place** on boot so an existing cluster takes the new value without a data reset. **Spec #3005 deletes the migration/backout subsystem:** the one-shot legacy SQLite copy/parity leg, the `MigrationGate` writer barrier, the `migration.postgres.completed`/`rollback.*` constants, the `migration_status`/`verify_rollback` commands, and the `FREDO_MIGRATION_DIR`/`FREDO_MIGRATION_FORCE_MISMATCH` test seams are all removed. The startup schema set is created on the candidate pool before the handle is installed (fail-closed); PostgreSQL is fresh-install-only and a pre-existing legacy SQLite file is ignored byte-for-byte. The remaining test lever is `FREDO_DATA_DIR` (app-data-dir override).

**Packaging / install + acquisition mode (slice 5).** The embedded-PostgreSQL runtime's acquisition is explicit and **build-time enforced** (`applications/pg_supervisor/acquisition.rs`): the crate default is `runtime-download` (first-run archive fetch, ~0 B installer growth), and an optional compile-time `bundled` Cargo feature embeds the archive (no first-run network; one build-time fetch, documented as outside Fredo's SHA-pinned integrity surface). The `runtime-download` mode acquires the archive through ONE SHA-256-pinned streaming engine (skip-if-verified, `Range` resume, prefix-seeded streaming digest, delete-on-mismatch, bounded retry — the same engine that verifies Companion model files); the `bundled` feature instead embeds the archive via the crate's build-time fetch (no first-run network), outside Fredo's SHA-pinned integrity surface. On `runtime-download` (Windows x86_64) the verified archive is then **extracted by Fredo** (`extraction.rs`): the digest is re-verified against the committed pin and the archive is unpacked with Fredo's own streaming tar/gz extractor, stripping the archive's single top-level component so `bin/`, `lib/`, and `share/` sit directly under the installation directory, which is then marked trusted with the crate version pinned to the exact `18.6.0` — so `postgresql_embedded` adopts the tree and performs **no** archive/version download (`install()`/fetch is never reached). `bundled` keeps the crate's embedded-archive extraction inside `install()` (trust and the version pin are applied only on `runtime-download`); other platforms keep the crate's own self-fetch (documented follow-up). The unpacked payload is the same either way (~164 MB extracted); `bundled` moves the acquisition point, it does not shrink the on-disk footprint. **Spec #3005 removed the `cutover_release_gate`** and the engine selector — PostgreSQL is the unconditional shipped engine (fresh-install-only; a pre-existing legacy SQLite file is ignored byte-for-byte).

**Idempotency**: `application_store_insert` uses `INSERT OR IGNORE`. Duplicate inserts with the same unique key silently succeed without UNIQUE constraint errors. Delivery-level idempotency in the row pipeline is guaranteed by the RTDB durable per-key `seq` (`rtdb/store.rs` `next_seq`, seeded from MAX(seq) in storage — store.rs:628) plus the merge rules (`crates/telemetry-domain/src/merge.rs`) that drop stale patches — no adapter re-delivers events.

### Infrastructure vs Applications

| Layer | Contains | Does NOT contain |
|-------|----------|-----------------|
| `applications/` | Models, service logic, state, Tauri command handlers | Shared platform code |
| `infrastructure/` | EventBus, CommAdapter, InternalAdapter, RTDB row **store** (durable seq, cache, flush, subscriptions, query, projection, health), SettingsStore, DynamicTableStore, IPC socket, CLI parser, OTLP receivers | Domain classification rules, and state owned by an application |
| `crates/telemetry-domain/` | The agent-telemetry **domain rules**: the `FredoEvent` wire vocabulary, the shared GenAI attribute-extraction rules (NFR-6), the canonical row model + merge rules, and the ingest classifier with its relationship registry | Anything that reaches the platform — no `tauri`, no settings store, no store/flush/subscription machinery |

The row asserting that `infrastructure/` carries no domain rules is **true because those rules were moved to a crate, not because the boundary was always clean.** Until Spec #3201 the ingest classifier and the `attrs`/`rows`/`merge` rules — the most domain-rich code in the repository — sat in `infrastructure/`, so the same table was self-contradictory. The extraction is what makes the "Does NOT contain" column a fact the compiler enforces: `crates/telemetry-domain` is a workspace member whose resolved dependency graph cannot reach the platform, and a platform module depending on it is the correct direction (see `## Communication Layer`).

---

## OTLP Receivers

Fredo implements the OpenTelemetry Protocol as a **local-only collector** — no data leaves the machine.

### gRPC Receiver (`:4317`)
- Implements `TraceService`, `MetricsService`, `LogsService` via `tonic`
- Receives OTLP protobuf from OpenCode
- **Raw ingestion on receipt**: every span/metric/log in each export is persisted via `otlp/raw.rs` → `SpanStore::insert_raw_spans`, before and independent of row classification — no span dropped (R1/R2). Row classification runs the RTDB ingest classifier (`crates/telemetry-domain/src/classifier/`) on the same export. Metrics and logs are persisted to `telemetry_metrics`/`telemetry_logs` on both legs.

### HTTP Receiver (`:4318`)
- Axum server handling `POST /v1/traces`, `/v1/metrics`, `/v1/logs`
- Accepts both protobuf (`application/x-protobuf`) and JSON (`application/json`)
- Includes `/health` diagnostic endpoint
- Same raw-ingestion-on-receipt behavior as the gRPC leg

### Trace→Session Correlation
The RTDB ingest classifier (`crates/telemetry-domain/src/classifier/`) maintains the correlation maps (ported from the deleted v1 adapter, same caps and eviction semantics) and processes them during OTLP span classification:

- **`trace_to_session`**: Built from `gen_ai.conversation.id` and `session.id` span attributes during span processing
- **`session_to_parent`**: Built from OTel span links (`parent.session_id` link attribute,  REQ-6) as the primary path, with fallback to `session.parent_id` span attributes for backward compatibility (REQ-9). Supports order-independent parent-child detection regardless of OTLP batch arrival order.
- **`session_to_correlation`**: Maps session IDs to correlation IDs so `correlation_id === session_id` for pure-OTLP sessions, with the per-turn counter (REQ-639) and the ST9 span→correlation reuse guard

`chat` child-span content lands in the canonical chat rows; the Mission Monitor derives its graph from them.

---

## Telemetry Metrics

The `telemetry` module (`infrastructure/telemetry/`) collects OpenTelemetry-compatible metrics from the **non-OTLP (CLI/Hook) event stream**, parallel to span tracing.

> ** (R10, no double-write):** raw OTLP telemetry is persisted **directly by the receivers on receipt** (`otlp/ingest.rs` → `SpanStore`). The OTLP feeding of `SpanCollector`/`MetricCollector` was removed from both receivers — no signal is ever written twice. The collector structs remain alive as the backing Tauri state for `telemetry_toggle`/`telemetry_metrics_toggle` and keep observing the remaining (non-OTLP) dispatch points.

### MetricCollector

Observes the non-OTLP FredoEvent stream. Derives:

| Metric | Type | Description |
|--------|------|-------------|
| `span_count` | Counter | Incremented on span completion (Response/Error), labeled with `span_name` + `status` (`ok`/`error`) |
| `events_received` | Counter | Incremented on every Init event, labeled with `event_type` + `transport` |
| `orphan_spans` | Counter | Incremented by sweep count from SpanCollector's orphan sweep |
| `active_sessions` | Gauge | Snapshot of unique active session IDs (Init state, not yet completed) at flush time |
| `span_duration_ms` | Histogram | Span duration recorded on completion, bucketed: [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000] ms |

### MetricCollection
The `MetricCollector` buffers aggregated metrics in-memory. Counters accumulate; histogram buckets accumulate; gauge values are snapshotted. Pre-aggregated `MetricPoint` rows are flushed to the active engine at configurable intervals (default 60s, configurable via `tracing.metrics_aggregation_s` setting). Flush writes one row per metric label combination — no per-event DB writes.

### SpanStore Extension

- **`telemetry_metrics` table**: `id`, `metric_name`, `metric_type` (counter/gauge/histogram), `labels_json`, `value`, `timestamp` (RFC3339), `aggregation_window_s`. Index on `(metric_name, timestamp)`.
- **`insert_metrics()`**: Batch-inserts pre-aggregated `MetricPoint` rows in a single transaction.
- **Retention + purge**: `delete_expired()` and `purge_all()` cover both `telemetry_spans` and `telemetry_metrics`.

### Settings

| SettingsStore Key | Type | Default | Description |
|-------------|------|---------|-------------|
| `tracing.enabled` | bool | `true` | Master span collection toggle (Phase 1) |
| `tracing.metrics_enabled` | bool | `true` | Metric collection toggle — cached in `AtomicBool` |
| `tracing.metrics_aggregation_s` | int | `60` | Flush interval; settable in UI (10s/30s/60s/120s/300s) |

### UI

The `TelemetrySettings` component (`apps/ui/src/applications/home/components/settings/TelemetrySettings.tsx`) is composed on the shared Settings section design language (`SettingsSectionHeader variant="description-only"` + `SettingsSectionGroup`) and renders its controls under the shell-owned `<h2>Telemetry</h2>` — it contributes no heading or card chrome of its own. The **Metrics** capture toggle sits with **Tracing** and **Logging** in the **What Fredo records** group; the **aggregation window** dropdown selector and the **minimum log level** selector live inside ONE **Advanced › Log detail** disclosure that is collapsed by default; and the **storage stats** readout (span count, metric point count, log count and estimated bytes) renders in the **Storage** group alongside the Retention selector, with a neutral empty state when a successful read finds nothing stored.

### Background Flush Task

A background async task in `lib.rs` runs `MetricCollector.flush_if_needed()` at a 1-second tick. The collector tracks elapsed time since last flush via `Instant` and writes only when the configured aggregation window has elapsed. On shutdown, `flush_all()` drains remaining buffered metrics before the DB connection closes.

---

## Telemetry Logging

The `telemetry` module also collects structured logs from the Rust backend via the `tracing` crate ecosystem, replacing ad-hoc `eprintln!`/`println!` calls.

### LogCollector

Observes `tracing` events through a custom `LogBridgeLayer` implementing `tracing_subscriber::Layer<S>`. Converts `tracing::Event` records into `LogRecord` structs (level, target, message, attributes_json, trace_id, span_id, session_id, timestamp). Buffered in a `LogBuffer` (Mutex-protected Vec) that flushes to the active engine at 5-second intervals or when 500 records accumulate.

### LogBridgeLayer

A custom `tracing_subscriber::Layer` registered on the global `tracing_subscriber::Registry` alongside `fmt::Layer` (console). Converts `tracing` events (from `info!`, `warn!`, `error!`, `debug!`, `trace!` macros) into `LogRecord` structs and routes them to the shared `LogCollector`. Initialized in `lib.rs` before any code path that emits tracing macros — the subscriber uses `set_global_default` (one-time initialization).

### telemetry_logs Table

| Column | Type | Description |
|--------|------|-------------|
| `id` | INTEGER | Auto-increment primary key |
| `timestamp` | TEXT | RFC3339 timestamp of the log event |
| `level` | TEXT | Log level: TRACE, DEBUG, INFO, WARN, ERROR |
| `target` | TEXT | Module path emitting the log |
| `message` | TEXT | Log message text |
| `attributes_json` | TEXT | Structured key=value attributes as JSON |
| `trace_id` | TEXT | Active span's trace ID (null if outside span context) |
| `span_id` | TEXT | Active span's span ID (null if outside span context) |
| `session_id` | TEXT | Session identifier (reserved for future use) |

Indexes: `idx_logs_timestamp`, `idx_logs_level`, `idx_logs_trace_id`, `idx_logs_session_id`.

### Settings

| SettingsStore Key | Type | Default | Description |
|-------------|------|---------|-------------|
| `tracing.logging_enabled` | bool | `true` | Master log collection toggle — cached in `AtomicBool` |
| `tracing.logging_level` | string | `INFO` | Minimum log level filter (TRACE/DEBUG/INFO/WARN/ERROR) |

### UI

The `TelemetrySettings` component renders no separate Logging section: the **Logging** capture toggle sits with **Tracing** and **Metrics** in the **What Fredo records** group, and the **minimum log level** dropdown selector lives inside the same collapsed **Advanced › Log detail** disclosure as the aggregation window selector. The **Storage** group's stats readout includes the log entry count and the estimated storage bytes.

### Migration Scope

~80 `eprintln!`/`println!` calls across 16 production files replaced with appropriate `tracing` macros using structured `key=value` attributes. Test-code calls (e.g., `applications/llm/engine.rs:533`) are excluded.

### Background Flush Task

A background async task in `lib.rs` runs `LogCollector.flush_if_needed()` at a 1-second tick. The collector tracks elapsed time since last flush via `Instant` and writes only when the 5-second window has elapsed or 500 records accumulate. On shutdown, `flush_all()` drains remaining buffered logs before the DB connection closes. Retention cleanup (based on `tracing.retention_days`) covers `telemetry_logs` alongside `telemetry_spans` and `telemetry_metrics`.

---

## In-Process Companion Engine

Companion inference runs **in-process** through the `llama-cpp-4` Rust bindings: the `dynamic-link` build produces the ggml/llama/mtmd runtime as native DLLs, and the canonical payload (`.opencode/scripts/payload-manifest.json`, staged by `.opencode/scripts/stage-engine-payload.ps1` into `engine-payload/`) ships in the installer via `bundle.resources` **beside `fredo.exe` in the install directory** — it is not linked into the executable. There is **no** `llama-server` executable, no child process, and no loopback HTTP transport; the retired out-of-process sidecar and the retired `LlmEngine` / `llama-cpp-2` dependency are gone. The `llm_server` application (`applications/llm_server/`) owns the runtime, and the required model-file manifest lives in the shared `infrastructure/companion/` layer, consumed by both `applications/setup` (readiness/acquisition) and `applications/llm_server` (engine paths).

The engine (backend, models, contexts, MTP session, `MtmdContext`, sampler) lives on **ONE dedicated OS thread** because `LlamaContext` and `MtpSession` are `!Send`/`!Sync`; every command reaches it through a bounded channel, and `tauri::async_runtime::spawn` hosts only the command adapters — no engine value crosses an `.await`. One generation runs at a time (a concurrent turn is refused with the typed `busy` code).

**No TLS stack, and completeness is a total scan — not a name list.** The engine is configured with `LLAMA_OPENSSL=OFF` through the checked-in `[package.metadata.llama-cpp-sys-4.cmake]` table in `apps/tauri/src-tauri/Cargo.toml`, so the httplib inside `llama-common.dll` never links an OpenSSL branch. The invariant does not depend on that lever alone: no staged payload DLL may have a **load-time or delay-load** import of `libssl*`/`libcrypto*`, and both gates assert it — `.opencode/scripts/stage-engine-payload.ps1` import-scans **every staged DLL** (14: 8 core + 6 tool modules) and exits non-zero on a forbidden or unresolved import, and `.opencode/scripts/verify-installer-payload.ps1` requires the **8 core** names present in the produced installer and then import-scans **every payload DLL actually present** (core and any tool module), failing closed on a forbidden or unresolved import. An absent optional tool module is reported as `PAYLOAD_ABSENT_OPTIONAL=<name>` and is not a failure; the artifact gate never requires all 14. Because the produced installer is gated, payload completeness is proven on the shipped artifact, not at build time only.

### Engine Lifecycle
- `launch_llama_server` — bounded engine start on the owned thread: load the pinned model set, apply the persisted `llama_server_backend` mode, enumerate devices from ggml's typed API, and return the typed `CompanionEngineStartResult`. Always returns (never hangs); every failure maps to a `CompanionEngineErrorCode`.
- `start_companion_engine` — the explicit companion start command; it and `launch_llama_server` share the ONE bounded start body, so both return the typed `CompanionEngineStartResult`.
- **Launch auto-start (Spec #3180).** `lib.rs` calls `start_companion_engine_on_launch` immediately after `CompanionEngineState` is managed: a SPAWNED start (so `setup` returns immediately and the webview shell is never blocked) that is process-once, waits up to 60 s for the settings cache to hydrate so a persisted `cpu`/`gpu` mode is honoured, SKIPS when the model files are absent (the status is left untouched, so the surface still reads `notSetUp`), and is bounded by `DEFAULT_START_BUDGET` (120 s). The lazy first-turn `Chat` start remains the fallback, and a manual stop is final (no restart loop).
- `stop_llama_server` — release the model and end the engine thread.
- `get_llama_server_status` — the UI/QA poll target. It keeps its shipped field names (`running` / `healthy` / `port` / `pid` / `configPath` / `logPath` / `lastError`) and adds `starting`, `lastErrorCode`, `backend`, `backendMode`, `devices`, `modelId`, `mtpStats`, `flashAttention`; `starting` is a NON-optional boolean ALWAYS present on the wire (`true` only while a load is in flight, `false` when idle or loaded), while every other NEW optional field is an ABSENT KEY when unset (never `null`), and the pre-existing ones keep their shipped explicit-`null` form. `port` / `pid` are permanently `null` (no process), and `configPath` is empty (no `.bat`). `flashAttention` (`"disabled"` / `"enabled"` / `"auto"`) reports the attention mode the engine's **constructed** context parameters carry (Spec #3236) — it is the mode Fredo asked the contexts to use, **not** a backend echo: under a forced mode llama.cpp skips its own support probe and may silently run its CPU kernel, so the value states the request as constructed and never claims what the GPU did.
- **Status push (Spec #3180).** Both explicit start adapters publish the terminal `llama-server-status` status over the `EventBus` (`COMPANION_ENGINE_STATUS_EVENT`) on completion AND on failure, so the row stops reading "not running" the moment a start settles instead of waiting for the next poll; while a load is in flight the poll reports `starting: true`.
- No orphan can exist: there is nothing to orphan. The `RunEvent::Exit` hook calls `stop_llama_server_on_exit`, which stops the engine thread.

### Backend Mode (AC-24) and Typed Failures (AC-25)
`llama_server_backend` is a closed enum persisted as the lowercase strings `auto | gpu | cpu` (default `auto`); an unparseable value coerces to `auto` on read and never reaches the engine. `cpu` requests zero GPU offload, `auto`/`gpu` request full offload, and `gpu` on a machine with no usable GPU fails with the typed `gpuUnavailable` code — never a silent CPU fallback, and the persisted mode is never overwritten. Companion settings carries the mode as a segmented radiogroup plus a reported-backend/device readout, progressively disclosed under the Companion section's **Advanced** disclosure (`Settings → Companion → Advanced → Companion engine`); the typed failure renders as `companion-engine-error` with the engine's `data-engine-code`, so the user can switch back to `auto`/`cpu` and start again from the same screen.

### Chat Routing
`llm_chat`, `llm_chat_with_image`, `llm_chat_with_audio` and `llm_chat_with_status` preserve the frontend contract (`adapterBridge.llmChat` / `llmChatWithImage`, same argument shapes) and stream from the in-process engine: each decoded token emits `llm-token`, the terminal path emits exactly one `llm-done` and it is always last, and an engine failure emits `llm-error` then `llm-done`, so the UI never hangs. Sampling settings (temp 1.0, top-p 0.95, top-k 64, ctx 131072, threads 6/12) are preserved from the retired launch config and live in `engine/sampling.rs`. The chain order is llama.cpp's default (`temp → top-k → top-p → dist`), pinned at the BUILT chain by `the_built_truncator_chain_is_the_declared_order` with the measurement behind that decision recorded in `.opencode/tests/companion/sampler-order-spike.md`.

### Per-Turn Reasoning Mode (Spec #3233)
Whether the model's reasoning channel is rendered is a **per-turn** policy, not a server-wide switch. `ChatTurn` carries a `reasoning: ReasoningMode` (`Enabled` | `Disabled`); `ChatTurn::text` seeds it to `Disabled`, and a turn opts in explicitly with `.with_reasoning(ReasoningMode::Enabled)`. Chat turns therefore run **thinking-off** by default, while the Doom decision turn opts in explicitly (`.with_reasoning(ReasoningMode::Enabled)`) and stamps the served mode into `DoomDecisionTrace.server_flags`.

The mode is applied at the ONE prompt-shaping rule, `ChatFormat::params_for` (`engine/chat_format.rs`), which render and reverse-parse share: it calls the vendor lever `ChatApplyParams::with_enable_thinking(turn.reasoning == ReasoningMode::Enabled)`, so no rendered prompt is hand-edited and no second shaping path exists. The effective mode of a shaped turn is recorded on `AppliedChatFormat.reasoning_mode` and emitted as a per-turn `reasoning_mode` telemetry field, so two turns in one engine session with different modes are distinguishable.

Because a chat turn can legitimately produce **no visible content** (e.g. the model spends its whole completion budget on the hidden reasoning channel), the terminal path treats that as a **typed failure** rather than silence: the turn settles with a single `llm-error` — `CompanionEngineErrorCode::EmptyReply` carrying the `EMPTY_REPLY_DETAIL` message — before the single trailing `llm-done`. A turn never terminates with zero visible content and no error.

### Model-Audio Turns (#2897; in-process since #3141)
When voice input is enabled and the installed model accepts audio, a captured utterance becomes that turn's user input, encoded through `mtmd` with **no transcript text** accompanying it; the model's reply streams into the shipped companion conversation exactly like a typed message (the reply is rendered; no transcript of the user's audio is shown). Audio capability is probed through the app's own check, which reports `ready` / `unsupported` / `serverUnavailable` and never infers capability from a model name; when the model is unsupported or the engine is not running, the clip is not sent and the UI surfaces the reason. Capture stays bounded by `MAX_AUDIO_CLIP_MS` (~30 s): reaching the bound auto-stops capture, surfaces a visible notice, and delivers the **entire** clip (`at_limit: true`, `truncated: false`). Audio never leaves the machine — it is encoded in-process, so there is no network hop of any kind. Since **#2903** the model-audio turn is skill-aware on the SAME shared path as typed input: it offers the identical companion-skill registry (`open_app`, `close_app`), routes a validated `llm-skill-call` through the same adapter contract, and the ONE shared app-control hook performs the action and settles the same deterministic reply — so a spoken open/close request actually acts, at parity with the typed/companion path, and the reply never claims an action that was not performed.

### Model-Driven Reply Status (#2918)
The companion reply carries a **model-declared status**. The reply is obtained under one `response_format` JSON-Schema object (`fredo_reply`): `{ reply, status }`, `required`, `additionalProperties:false`, with `status` a closed enum — `happy | playful | joking | thinking | working | listening | idle | uwu | love | sad | surprised | sleepy | skeptical | confused | silly | squint | angry | funny` (Spec #3224 widened it to the model-emittable 18 of the 23-member vocabulary). The backend is the ONE parse path (`applications/llm_server/status.rs`, `ReplyEnvelopeExtractor`): it forwards ONLY decoded `reply` characters as `llm-token` (so no raw JSON ever crosses IPC and progressive rendering is preserved) and emits the additive **`llm-status`** event (a `string`, always before `llm-done`). Empty content retries exactly once (`STATUS_EMPTY_RETRY_MAX = 1`); malformed output degrades to a plain reply with the default `happy`.

A turn may not offer `tools` and `response_format` together — the JSON grammar would displace the native tool call. `llm_chat_with_status` therefore separates the concerns: with `offerSkills = true` it runs the shipped tools bodies **with no `response_format`** (so the `open_app` / `close_app` / `llm-skill-call` contract is intact) and, on a content-only prose turn, obtains the status from ONE bounded `{status}` `response_format` pass (`fredo_status`) before `llm-done`; with `offerSkills = false` (joke / tools-free) it uses the single-object `{reply, status}` path. Capability is read from the in-process chat template / grammar support (`engine/chat_format.rs`) — no HTTP probe. When the structured path is unsupported, the turn degrades to the shipped plain-text reply with the default `happy` and no user-visible error. The structured prompt carries the literal word `json` and an example (never free-text-JSON instructions).

The frontend maps the status through the pure `resolveReplyStatus` seam (`shared/components/companion/fredoReplyStatus.ts`, lenient: any of the **18** model-emittable values resolves to itself — the 11 emotions included — while unknown/absent heals to `happy`; `talk` / `error` / teleport / `greeting` are not model-emittable). Its emittable set is order-pinned to the ONE shared contract fixture `fredo_status_contract.json` that the Rust reader (`FREDO_STATUS_VALUES`) pins as well — one file, two readers, never a duplicated copy (Spec #3224). The seam asserts it **only at the successful reply settle**, held for the existing `HAPPY_HOLD_MS` and then released — never while streaming, teleporting, skill-pending, capturing, or on the error path (G-220: no existing state's sole trigger is masked). `clearTimer()` — the ONE shared hold canceller — releases the turn-scoped status on every path that cancels the hold (teleport, interrupt, new generation, unmount, game), so no status can stick.

### Companion Scoring Harness (Spec #3232)
`engine/score/` turns an engine tuning change into a **measured regression delta** instead of an anecdote. A committed fixture set (`engine/score/fixtures.rs` + `engine/score/fixtures/`, never OpenAI-shaped request bodies — every fixture is a product `ChatTurn`) is driven through the SAME `ChatRequest` → `CompanionEngineHandle` path the chat commands use (`engine/score/runner.rs`); each turn is reduced to an observable and scored against its **own** structural expectation (`engine/score/expect.rs`: an expected skill call's name + required args, or a schema required-field predicate) — never a human reading text and never an LLM-as-judge. The evaluator compares a required-arg **identity** case-insensitively (`trim` + lowercase), mirroring the product's own app-identity rule (`appNameMatches` / `open_app`), so the harness asserts what the product does rather than a string case the product ignores. The run's pass set is compared against a committed, **measured** baseline (`engine/score/baseline.rs` + `.opencode/tests/companion/score-baseline.json`, `BASELINE_VERSION = 2`): the baseline is produced by a run and carries a required, fail-closed `provenance { measured, tool, commit }`, so a hand-authored reference set cannot load. Any regression (a fixture that passed and now fails) is named and exits non-zero. Each fixture's record persists as one `companion.score` span through the shared span store (`engine/score/persist.rs`; readable after the process exits — the AC-4 path) on an **explicitly supplied** store endpoint (`--pg-port` / `--manifest`), never a probed port. With the pinned model files absent the harness takes a **named skip** naming the missing files and the `FREDO_COMPANION_MODELS_DIR` lever, and reports **no** pass/fail total — a skip is not a failure. Exposed as `fredo companion score` (`infrastructure/cli/commands/companion_score.rs`), self-contained like `companion probe`.

**The measured baseline IS the shipped configuration (Spec #3281).** `.opencode/tests/companion/` carries the whole measurement apparatus as committed files: `run-decode-ladder.ps1` (the cumulative rung sweep), `run-reference-arms.ps1` (the external `llama-server` arms, staged from a pinned release), `confirm-shipped-config.ps1` (the no-lever confirmation), `capture-reference-backend.ps1` (each arm's own runtime banner) and `reduce-engine-baseline.ps1` (the ONE deterministic reducer). The record `.opencode/tests/companion/engine-baseline.json` is the reducer's output and is **never hand-edited**. Its frozen decision — winner `R2-mmap-off` — is baked into the compiled defaults: `SHIPPED_DECODE_PATH = Plain` and `SHIPPED_MMAP = Off` (`engine/decode_path.rs`, `engine/engine_config.rs`), so the product runs the configuration the measurement selected instead of a configuration no user runs. The draft depth is deliberately not baked: the winner is the plain path, where no draft session exists and the effective depth is `null`.

Three property rules keep that record from becoming a receipt for a different run. **(1) Provenance is produced by the run it describes:** the confirmation block carries its own `confirmation/identity/binary.json` (HEAD, measured UTC, binary SHA-256, clean-tree check) and the reducer **fails closed** when it is absent, so a confirmation cannot inherit the winner rung's stamp or its `engineConfig` — the block's `leverSource` is asserted empty. **(2) A comparison states which variable moved:** each reference arm records its own observed backend (`engine-baseline/<arm>/identity/backend.json`, read from the arm's own banner) and the reducer derives a `reconciliations[]` entry from the two observations — **two readings live there and both are recorded.** #3281 observed the CUDA-asset arm (`llama-b10689-bin-win-cuda-12.4-x64.zip`) running on the **CPU** while the Vulkan-asset arm (`llama-b10689-bin-win-vulkan-x64.zip`) ran on the GPU on the same RTX 3060 / Ryzen 5 3600 / Windows host: that is a CPU-vs-Vulkan difference, **not** CUDA evidence, so #3281's record marked the comparison `explained` (an arm contradicting its own declaration); #3282 repaired the staging (the `cudart` runtime copied beside `llama-server.exe`, both archives pinned by exact name in `reference-assets.json` and verified by bytes + sha256 before launch) so arm A can actually run CUDA, and re-derives the same entry from the banners it captures — the status follows the data, never a typed value — and judges the resulting pair under the pre-registered rule **CG-1** — `decision.cudaGate` records the rule, its commit, both medians, the ratio and the verdict, so **the record, not this document, is the decision**. The CUDA arm stays an **external** prebuilt reference runtime, obtained separately from Fredo: it is never an installer dependency and it is never linked into `fredo.exe`, and Vulkan remains the only GPU inference backend Fredo compiles and ships. The first measured pair under CG-1 read **`open`** (CUDA 133.595 vs Vulkan 83.834 tok/s, ratio 1.594, both arms back-to-back in one session on the RTX 3060 host; absolute figures are not comparable across sessions — the same Vulkan arm read 48.43 tok/s during #3281's loaded session), so the optional pack track is justified but is **blocked** at a prebuilt `ggml-cuda.dll` for the `llama.cpp` revision the in-process engine links; no CUDA compile is attempted and the installer stays Vulkan-only. **(3) A within-noise win says so:** `decision.winnerCaveat` records that the winner's increment over the plain rung lies inside the worst-beats-best band, because the LR-3 median rule selected it — shipping it is the pre-written rule's outcome, not a separately established gain.

**MTP counters are published before the turn settles.** The chat arm publishes its MTP counters onto the status slot *before* it drops the events sender, and the channel close stays the arm's last statement, so a consumer that snapshots on the close (the score runner's per-fixture diff) observes the counters that turn actually settled with rather than the previous turn's. A plain turn reports `0` proposed/`0` accepted by construction; the model-free pins over the arm's ordering and over `generate_plain`'s body hold that invariant without a model load.

### Wizard Step
`check_companion_readiness` reports the model files as the **only** prerequisite — the runtime ships inside Fredo, so there is no install step and no executable to resolve. The Companion setup wizard renders one provisioning row (`modelFiles`) and one lifecycle row (`serverLaunch`, the engine start, typed `role: 'lifecycle'`); the lifecycle row stays in the composed `ready` gate (you cannot chat without a running engine) but is excluded from the prerequisite banner, which names the one thing left to do.

---

## React UI — Reactive Application Modules

```
apps/ui/src/
+-- app/
|   +-- adapters/
|   |   +-- HostAdapter.ts          — interface: onMessage, invoke, llmChat, llmChatWithImage
|   |   +-- TauriAdapter.ts         — @tauri-apps/api via dynamic imports
|   |   +-- DevAdapter.ts           — in-memory emitter + mock LLM
|   +-- providers/
|       +-- AppProvider.tsx         — wires adapter → StreamContext; registers adapterBridge
+-- applications/
|   +-- applicationRegistry.ts          — global application registry (mirrors AppRuntime)
|   +-- allApplications.ts              — Vite glob auto-discovery: `import.meta.glob('./*/index.ts', { eager: true })`
|   +-- home/                       — Home panel + AlertHandler + FredoCompanion
|   +-- terminal/                   — Ghostty terminal (PTY output)
|   +-- settings/                   — Settings persistence service (settingsService + useSettingsWrite — the shared per-control settings write hook)
|   +-- settings-app/               — Settings app (first-class application; grouped sidebar with five task groups + Settings-local search + declarative `SettingsContribution` discovery through the pure `settingsContributions.ts` resolver — validation, first-wins collision, deterministic group→order→title→id ordering, legacy `hasSettings`/`renderSettings()` adapter — + per-contribution error boundary `components/SettingsContributionBoundary.tsx` + immediate-apply sections with per-control inline saved/saving/error feedback and no save footer; shared section design-language primitives `components/SettingsSectionPrimitives.tsx` + `components/SettingsSectionStates.tsx`)
|   +-- mission-monitor/            — Real-time agent activity graph
|   +-- dev-mode/                   — Dev tools + OTLP inspector
|   +-- theming/                    — Theme customization
|   +-- database-client/            — Built-in SQL Studio client (connections, schema tree with a per-node actions submenu, SQL editor, results, history/export; resizable, persisted pane layout)
|   +-- wireframe/                  — Wireframe editor (lazy Konva canvas; local `*.wireframe.json` document; 23 pointer-reachable controls — 12 arrange + 4 file + 5 view plus the `wireframe-undo`/`wireframe-redo` history controls — over an app-local bounded undo history (`WIREFRAME_HISTORY_LIMIT = 100`); deterministic draft in `actions/wireframeDraft.ts`)
+-- shared/
    +-- contexts/StreamContext.tsx  — three-state stream health + the module-scoped RTDB row store
    +-- hooks/streamHealth.ts       — pure stream-health contract (`StreamHealth`, `deriveStreamHealth`) (Spec #3064)
    +-- hooks/useStreamHealthProducer.ts — bounded liveness producer → StreamContext (Spec #3064)
    +-- hooks/useEventRows.ts       — the typed row-subscription hook (replay + live patches)
    +-- classes/
    |   +-- FredoApplicationClass.ts    — abstract base class for grid applications
    |   +-- EventSubscription.ts    — RTDB row wire types (RowDelivery / RowDeliveryBatch)
    |   +-- types.ts                — GridItemConfig
    +-- utils/adapterBridge.ts      — non-React singleton for application → invoke()
    +-- installed-apps/          — the SECOND trust tier (Spec #3147 ST-6): a registry SEPARATE from
    |   |                          `applications/applicationRegistry`. `types.ts` (the camelCase wire
    |   |                          mirrors), `client.ts` (the five command wrappers + typed refusal
    |   |                          narrowing), `store.ts` (module-scoped registry + list-load-failed
    |   |                          verdict), `useInstalledApps.ts` (the `useSyncExternalStore` bindings),
    |   |                          `refusals.ts` (the 22-code copy map + family→severity table),
    |   |                          `RefusalBlocks.tsx` (the two refusal surfaces)
    +-- companion/              — the SURVIVING companion modules: `composerBridge.ts` (the module-scoped composer open/close seam), `composerTarget.ts` (the pure target resolution + `COMPANION_CAPABILITY_LIMITS`), `grounding.ts` (the application-level grounding source — each app registers its own selection/dirty projection; the turn envelope's `context`), `companionBindingStore.ts` (Spec #3293 ST-2 — the per-webview MIRROR of the host-owned binding: `readCompanionBinding` / `subscribeCompanionBinding` / `hydrateCompanionBinding`, hydration ONLY — no product write path), plus `__tests__/`. The application-command publishing path (`manifest.ts`, `publisher.ts`, `useAppCommandIntent.ts`, their fixtures) was removed with the keyboard-navigation engine in Spec #3151; the navigation module tree does not exist.
    +-- window-system/          — window layout, traversal and the three platform chords: `platformChords.ts` (`PLATFORM_CHORDS` + `matchPlatformChord`/`installPlatformChords`, the ONE synchronously-dispatched chord listener), `chordSuppression.ts` (`classifyChordSuppression`/`isChordSuppressed` — the precedence `terminal > modal > text-entry > none`), `traversal.ts` (the plain-`Tab` / `Shift+Tab` window-boundary hand-off), `PlatformChordHost.tsx` (the ONE React host that installs and removes the listener) and `launcherToggleSeam.ts` (`runWindowLauncherToggle`)
    +-- hooks/useReducedMotion.ts — the ONE reduced-motion query shared by the companion and the launcher avatar
    +-- components/
        +-- fredo-avatar/         — shared FREDO avatar (FredoAvatar.tsx, geometry, sizes, css)
        +-- companion/
            +-- FredoCompanion.tsx  — LLM companion rendering the shared FredoAvatar (sm)
            +-- SpeechBubble.tsx    — Positionable bubble with game slot
            +-- features/
                +-- tictactoe/      — Tic-Tac-Toe game (vision-assisted preferred O, validated against the live board)
```

### Keyboard & window system (`shared/window-system/`)

**There is no keyboard-navigation model.** An application owns no key table, declares no surface and
publishes no catalogue: the pointer is how you work inside an application, and the companion is how you
direct Fredo conversationally. The entire global keyboard surface is **three platform chords** plus the
window-boundary `Tab` hand-off, and everything else is ordinary widget behaviour (standard `Tab` order,
arrow keys inside a focused radio group, the launcher grid's roving selection).

#### The three platform chords

`shared/window-system/platformChords.ts` is the ONE chord source: `PLATFORM_CHORDS` declares exactly
three entries and `matchPlatformChord` resolves a keydown against them, while `installPlatformChords` /
`uninstallPlatformChords` own a single plain, **synchronously dispatched** listener.

| Chord | Outcome |
|---|---|
| `primary+space` | toggles the launcher (`runWindowLauncherToggle`, `shared/window-system/launcherToggleSeam.ts`) |
| `primary+tab` | moves focus to the next window (`focusNextWindow`) |
| `primary+shift+tab` | moves focus to the previous window (`focusPreviousWindow`) |

`PlatformChordHost.tsx` is the ONE React host that installs the listener on mount and removes it on
unmount, so there is exactly one chord listener per webview and no second binding source. Nothing else
registers a global key listener.

#### Chord suppression — `terminal > modal > text-entry > none`

`shared/window-system/chordSuppression.ts` decides whether a chord may fire at all.
`classifyChordSuppression` classifies the active element, and the precedence is binding:

1. **`terminal`** — the active element is inside `TERMINAL_ROOT_SELECTOR`
   (`[data-fredo-terminal-root="true"]`);
2. **`modal`** — an `aria-modal` dialog is open (the caller contributes that fact through
   `options.modalOpen`, so the module never queries the document itself);
3. **`text-entry`** — `isTextControl` matches an INPUT / TEXTAREA / SELECT / contenteditable /
   `role=textbox`;
4. **`none`** — nothing suppresses the chord.

`isChordSuppressed` is the predicate the listener consults. A focused terminal therefore receives every
keystroke by focus, and clicking or focusing elsewhere hands the keyboard back to Fredo.

#### The window-boundary `Tab` hand-off

`shared/window-system/traversal.ts` owns the plain `Tab` / `Shift+Tab` hand-off:
`handleWindowBoundaryTab` runs from `installWindowTraversal`'s ONE capture-phase listener and is what
moves focus **across a window boundary** once the current window's focusable elements are exhausted
(`getFocusableElements`, `focusFirstInWindow`, `focusLastInWindow`, `getFocusedWindowId`). Focus is
therefore never trapped in a single window, and this is a traversal hand-off — not an application
command and not a navigation surface.

#### Focus-derived terminal passthrough

A focused terminal session is the keyboard. Because the suppression classification above returns
`terminal` for anything inside `TERMINAL_ROOT_SELECTOR`, the chords decline to fire and every key
reaches the PTY; leaving the session (click-away or a focus change) restores normal behaviour. There is
no dedicated release chord and no key that the product reserves for "exit terminal".

- **Removed (Spec #3009).** The previous configurable hotkeys platform and its keyboard chrome are gone: a user cannot configure a hotkey, and no top-left keyboard status surface is rendered. `>` is ordinary search text in the launcher command bar.

### Companion grounding (`shared/companion/grounding.ts`)

Conversation is the way an application's state reaches a companion turn, and the seam is
**application-level** — each application registers its own projection; nothing is generated for it and
no application publishes a command catalogue.

- `registerCompanionGrounding(appId, provider)` registers one application's synchronous grounding
  source on mount and returns an idempotent disposer; the registry is module-scoped and the LAST
  registration for an `appId` wins (a StrictMode remount replaces rather than duplicates).
- `readCompanionGrounding(appId)` returns a FRESH payload on every call, or `null` when the application
  registered no source — the ungrounded-turn fallback. Nothing is cached.
- `listCompanionGroundingAppIds()` is diagnostics/tests only.

The payload is `CompanionGrounding`: `version` (`COMPANION_GROUNDING_VERSION = 1`), `appId`, `appName`,
`selection` (`count`, `kinds`, `label`, `ids` — `kinds` is index-aligned with `ids`, and `label` is
`null` when nothing is selected) and `dirty` (document-bearing applications only). The consumer bounds
the serialized payload by `COMPANION_CAPABILITY_LIMITS.maxContextBytes` (16384 UTF-8 bytes). There is no
place path, no verb list and no journal in the payload.

### App intelligibility — the description contract and the per-turn injected pair (Spec #3244)

An application declares what it is for, and the companion reads its current screen — with **no per-app
enablement work in Fredo**.

- **The description contract** lives in `shared/app-intelligibility/` (`description.ts`). A built-in
  declares `FredoApplicationClass.description` (a REQUIRED abstract member, so `tsc` refuses a subclass
  without one); an installed package declares `description` in its `fredo-app.json` manifest (structurally
  optional — the `manifestVersion: 1` schema stays closed and the absent-key rule G-413 holds). The ONE
  resolver `resolveAppDescription(appId)` collapses both declaration sites into a single `AppDescription`
  (`{appId, name, description}`) or the typed `noDescription` failure. A blank description counts as
  missing; the failure is the `noDescription` companion reply kind (never the app-open copy, G-505) and
  emits NO turn.
- **The per-turn injected pair** is host-driven and origin-agnostic. Since **Spec #3290** its
  STRUCTURED leg is, for a WHOLE-APP turn, the application's **own component snapshot** read through
  the #3289/#3345 seam (`readAppSnapshot(appId)` in this webview; `readInstalledAppSnapshot` /
  `gatherHostingSnapshots` across the webview boundary — the latter is Spec #3350's). The shape is
  the ONE-member discriminated `StructuredLeg` (`screenSnapshot.ts`): `{leg:'snapshot', snapshot,
  truncated}` or `{leg:'outline-projection', outline}` — never two optional members, so the receipt's
  `structuredLegSource` is a FACT about what was read rather than a preference claim. The snapshot's
  bound is `SCREEN_SNAPSHOT_MAX_COMPONENTS` (120) / `SCREEN_SNAPSHOT_MAX_BYTES` (8192), tail-trimmed
  by `fitSnapshotToBytes`, which DECLARES `truncated`; an over-cap leg never drops the turn (the
  screenshot still carries the pixels) and `{components: []}` is a REAL reading, never a refusal.
  **A REGION turn keeps the projection**, because an `AgentComponent` carries no geometry to filter
  by: the pure projector `simplifyDom(root, maxNodes)` (`screenOutline.ts`) still produces a bounded,
  text-only `ScreenOutline` (`ScreenOutlineNode {role, name, tag, testid?, bbox}`) capped by
  `SCREEN_OUTLINE_MAX_NODES` (120) and `SCREEN_OUTLINE_MAX_BYTES` (8192, enforced by
  `fitOutlineToBytes`); only elements with a non-empty accessible name are projected. **The projector
  itself is RETAINED, not retired** — the installed producer (`agent_seam.js`) consumes
  `__FREDO_SIMPLIFY_DOM__` and the region modality consumes `projectOutlineInRegion`, so the
  `outline_projector.js` carrier, its caps and the lockstep pin all stand. Its SCREENSHOT leg is
  ST-3's `captureTargetRegion(appId, region?)` (`captureTarget.ts`, the optional region added by Spec
  #3246), which resolves the target's physical-pixel rectangle (the DOM recipe for an in-window
  built-in; the host `installed_app_screen_rect` read for a separate installed window — branching on
  the app's ORIGIN, never its id) and captures it FRESH through `capture_target_region` (which
  delegates to the shipped `capture_screen_region`). `screenContext.ts` composes the two into a
  `ScreenSnapshotPair` (the screenshot member keeps its exact name, type and REQUIRED status); the
  turn's injection facts are derived from exactly that pair in ONE place (`CompanionEntity.tsx`'s
  `screenTurnExtras`, the derivation the dispatch path actually runs), never re-derived beside it.
- **A REGION of the placed app can be the subject of the turn (Spec #3246).** The region modality's
  turn-context path scopes the next turn to a rectangle the user drew over the placed app; the
  composer's `Point at an area` point-at-an-area affordance (toggle, attached-area badge, Clear and
  the `data-region-*` hooks) was RETIRED with the clean teleported composer in Spec #3465 — the
  region store/component and this turn-context path remain intact, with no away-mode entry point
  today (flagged for the PO); the region is read at each submit (so an ask-answer turn in `needs-clarification` keeps its subject)
  and cleared when the turn settles, the composer closes, or the placement changes — never remembered
  across turns. Three things change on that turn and nothing else: the outline is restricted to the
  nodes whose box intersects the region (`projectOutlineInRegion`, the SAME walk/name/cap rules as
  `simplifyDom`, so a region outline is a subset at the same cap), the capture is cropped to the
  region's physical sub-rect of the placed app's OWN frame (`captureTargetRegion`'s region leg derives
  it once, through the same screenX/Y × devicePixelRatio recipe as the whole-app rect), and exactly
  ONE `REGION: x,y,w,h` line joins the ONE screen-context message — charged against
  `SCREEN_OUTLINE_MAX_BYTES` BEFORE the outline is fitted, so a truncated screen keeps the line that
  names its subject. The rectangle handed to the host is a sub-rectangle of the placed app's frame BY
  CONSTRUCTION (it is clamped to that frame's DOM rect), and a region turn is REFUSED with a typed
  sentence — no capture, no turn — when the app renders in its own installed-app webview
  (`regionUnsupported`) or its frame is not mounted / does not hold focus (`regionUnavailable`). The
  region is NEVER an order argument: `buildOrderInvocation` and the `order` skill schema are unchanged,
  so a region turn and the typed turn naming the same target produce the SAME
  `OrderInvocation.fingerprint` (AC2), and the receipt distinguishes the two by `regionScope` +
  the physical `regionRect`. A whole-app turn is byte-identical to the pre-#3246 turn: no `region`
  key, no `REGION:` line.
- **How the pair reaches the turn.** `CompanionAskOptions` carries `screen` (the pair) and `description`
  (the resolved view). `buildCompanionTurnMessages` emits **exactly ONE** additional `system` message —
  the app description (+ the `REGION:` line for a region turn) plus the bounded outline — and the
  SCREENSHOT rides as the turn's single image attachment (`LlmChatWithStatusOptions.imageBase64`,
  mutually exclusive with `audioBase64`; absent key when unset). A turn queued behind an in-flight
  generation carries the pair and its description on the queued send (absent keys when the send had
  neither), so a DRAINED turn is still region-scoped and still reports its injection facts (R-1.6).
  With no pair and no grounding the message list is the byte-identical legacy `[persona, user]` pair.
  The Rust `llm_chat_with_status` routes the image through the SAME media path the audio leg uses
  (`skills::skill_turn(…, image)`, which declares `SCREEN_VISUAL_TOKEN_BUDGET`, 1120 — the #3234 budget).
- **The bound app's declared action catalogue is a turn-context message (Spec #3466).** When the turn
  is built for a bound application, the companion turn message list includes that app's **declared
  action catalogue** as **one additional `system` message** — `buildCompanionTurnMessages` emits it
  from `companionCatalogueContent` (the pure `shared/order/orderCatalogue.ts` projection
  `buildOrderCatalogueContext`), at the fixed message order `[grounding?, screen-context?, catalogue?, persona, app-mode?, user]` (the optional `app-mode` slot after the persona is Spec #3508's — see the next bullet).
  The message carries the header `APP ACTION CATALOGUE (<appName> / <appId>):`, one
  line per declared action **in declaration order** (`id`, `label`, `risk`, `undoable`, `consequence`
  or `none`, the `args` schema, and `description`), and the closing `RULE:` line that only a listed id
  may be selected in the `order` skill and that when no listed action fits the companion says plainly
  that `<appName>` cannot do that and calls the `order` skill for nothing. The two unavailable cases
  are explicit and never conflated: a host app declaring zero actions carries the zero-actions marker
  `DECLARED ACTIONS: none`, while an installed-origin app whose declarations are NOT registered in
  this webview carries the other-webview marker `DECLARED ACTIONS: not visible from this webview` —
  a registered installed surface renders its declared actions at `host` scope. The rendered text
  is bounded by `ORDER_CATALOGUE_MAX_BYTES` = **8192** UTF-8 bytes; when the full action list would
  exceed the bound, whole action lines are dropped from the tail and an explicit
  `CATALOGUE TRUNCATED: <shown> of <total> actions shown` marker names the true counts (the catalogue
  is never silently omitted or clipped). A turn with no catalogue (ungrounded/legacy, or no ask
  options) adds no catalogue message, so the legacy `[grounding?, screen-context?, persona, user]`
  shape is byte-identical; the `catalogue` option
  crosses a queued send as an absent-key-when-unset optional so a drained bound turn emits the same
  message. The **`order` offer schema is unchanged**: still exactly `action` plus optional `arguments`,
  with no confirmation-shaped property — the catalogue tells the model which declared ids exist and
  grants it nothing.
- **The bound application's app mode is a turn-context message added alongside the global persona (Specs #3508, #3572).**
  An application declares the **control prompt** the companion adopts when it is bound to that app and
  an optional **live context provider**, through ONE registration seam in
  `shared/app-agent/appMode.ts`: a built-in application calls `registerAppMode(appId, declaration)` in
  its own webview, and a third-party app declares `window.__FREDO_APP_MODE__` in its own document —
  read fresh on every installed-agent report by the host-authored reporter (`agent_seam.js`) and
  carried on the shipped installed-agent beacon/reply contract as the additive `appMode` key (absent
  when none — never `null`) — and registers through the SAME `registerAppMode` seam, fresh per turn.
  `registerAppMode(appId, declaration)` stores one entry per
  app id in a per-webview, module-scoped registry (the last registration for an id wins; the returned
  disposer is idempotent and never removes a newer registration), and `readAppModeTurnData(appId)`
  resolves the per-turn `AppModeTurnData` (`{appId, appName, prompt, context, contextOmitted}`)
  FRESH on every call — the context provider is invoked on every read (never cached) and a read
  never throws. The companion reads it through the shipped agent-bridge facade,
  `agentBridgeFor(appId).query({ kind: 'app-mode' })`; `snapshot()` and the four existing query
  kinds are unchanged. `companionDispatch.ts` receives the resolved data as the `appMode` option
  (type-only import — the registry is never read as a value) and `buildCompanionTurnMessages` emits
  **exactly ONE** additional `system` message at the fixed bound-turn order
  `[grounding?, screen-context?, catalogue?, persona, app-mode?, user]` — after the global Fredo
  persona (`FREDO_CHAT_PERSONA`, byte-identical and in its existing position) and before the user
  message. The app-mode prompt is **added alongside** the global Fredo persona, never replacing it.
  The `\n`-joined message opens with the header `APP MODE (<appName> / <appId>):`, then the
  `PROMPT:` label line and the prompt, then the `CONTEXT:` label line and the serialized, filtered
  context; when the context is absent, empty, malformed or unreadable the `CONTEXT:` block is
  omitted entirely (the prompt-only message); when a built-in provider's filtered context exceeds the
  cap the last line is exactly `CONTEXT OMITTED: over cap` with no context text, while an installed
  third-party app's over-cap context is prompt-only with NO marker on the installed wire. The caps are UTF-8
  bytes: the prompt by `APP_MODE_PROMPT_MAX_BYTES` = **4096** (an over-cap prompt is refused at
  registration, and a third-party app's over-cap prompt drops the whole `appMode` key), the serialized
  filtered context by `APP_MODE_CONTEXT_MAX_BYTES` = **8192** (over
  cap is omitted, never truncated) and the rendered app-mode message by `APP_MODE_MAX_BYTES` =
  **16384**; every entry flagged `hidden: true` or `secret: true` is excluded before serialization
  and before the cap is measured. A third-party app's report is guarded at the same **16384**-byte
  cap on the beacon payload (`BEACON_MAX_BYTES`) — the reporter drops the context first and then the
  whole `appMode` key, so the snapshot leg still lands. **The lifecycle is transient and binding-scoped:** the registry is
  module-scoped per webview and never persisted (no `localStorage`, settings key or backend write),
  app mode attaches only on the whole-binding turn (`addressee.source === 'binding'`), is cleared on
  a binding switch, an unbind, a binding loss or returning home, and crosses a FIFO wait only (the
  `QueuedCompanionSend.appMode` optional key, absent when unset). Returning home clears app mode by
  construction — the home-seat turn passes no ask options, so no app-mode message is built — while it
  does **not** clear the companion's host binding. **App-supplied prompt and context are data, never
  authority:** the app-mode template adds no `RULE:` line, no declared action id and no risk token of
  its own, and the catalogue message remains the sole declared-action list (see
  [SECURITY.md → Companion orders](SECURITY.md#companion-orders-specs-3243-3245)).
- **The live receipt.** Every app-targeted turn reports its injection facts (the `taught` /
  `perAppEntries` witness, `descriptionBytes`, `screenshotBytes`, and a screenshot digest) as the
  optional `injection` argument of `llm_chat_with_status`. Since **Spec #3290** the receipt also names
  **which leg produced the structured input** and its size, retiring the four `simplifiedHtml*`
  fields: `structuredLegSource` (`snapshot` | `outline-projection`, a closed vocabulary), the
  `snapshot*` block (`snapshotComponentCount`, `snapshotBytes`, `snapshotDigest`, `snapshotTruncated`),
  `fellBackForAppId` (a REQUIRED string — `''` means "did not fall back", never an absent key) and
  `boundHostingId` (landed at `''`; its populated form is #3350's). `applications/llm_server/injection.rs`
  persists them into `telemetry_spans` as `span_name = "companion.injection"` (a FRESH `span_id` per
  turn, no `serde(default)` on any new field), which is how AC-2/AC-3/AC-4 are read back.
  `telemetry_logs` is not an accepted receipt (gate gap M9). **The fallback marker is the removal gate
  for the duplicate installed read path:** a *region* turn reads `outline-projection` as its own
  reading subject and records `fellBackForAppId: ''`, so only a whole-app turn with a non-empty
  marker counts as a fallback (the committed census implements exactly that filter).
- **Typed failure, never a blind turn (R-2c).** When a target's pair cannot be produced (the app is not
  mounted in the dispatching webview, or the host capture yields nothing), the composer surfaces a typed
  sentence on the shipped reply surface and does **not** dispatch.
- **The installed tier's outline leg — the boundary WAS revisited, by explicit human decision (Spec #3244
  ST-7).** This section previously recorded that a separate webview (an installed app) has no host-readable
  DOM and must take the typed-signal path "until that boundary is revisited by a human decision". **That
  decision has been taken** (Option A, 2026-11-26, after a four-option review), and the leg now works:
  `applications/installed_apps/beacon.rs` evals a reporter into the installed document which performs a
  **same-origin sub-resource load** to `/__fredo/beacon`, and the host's own `fredoapp` scheme handler
  observes it. **No command of its own and no ACL change** — the uplink rides the scheme
  handler rather than a new command (the installed window's authority is the named companion-host set
  re-cut by Spec #3502, which includes `allow-installed-app-invoke`). Since Spec #3502 the third-party
  app is framed in the host window, so the host's `Webview::eval` lands in the host bundle document
  rather than the framed `fredoapp` document; since Spec #3564 the eval statements call the host
  document's relay (`window.__FREDO_HOST_RELAY__`), which posts to the framed `fredoapp` document over
  the host→frame relay, so this beacon read/act leg reaches the framed document and its report returns
  over the same `/__fredo/beacon` ingress. The ingress is size-bounded, nonce-gated (`unknown`/`expired`/replayed
  dropped), timed out, and emits a typed `installed.beacon.ingress` span on every attempt. The handler's
  fifth contract and the security rationale are documented under the `scheme.rs` contract section below
  ("owns five things and nothing else"); the transport's protections are in
  [SECURITY.md → Screenshot Application](SECURITY.md#screenshot-application).
  **Known limitation, still true and now measured:** a target-framed capture takes whatever is **top-most**
  at the target's rectangle — there is no mechanism to raise an installed window — so with overlapping
  windows a capture can pick up another app's panel (#3244 round 2, proved by a one-variable control).
  **Spec #3246 narrows this for the region modality without closing it, and says so.** A region read is
  the same top-most `xcap` read, so the closure claimed is STRUCTURAL, not a guarantee about pixels: the
  rectangle is clamped to the placed app's own frame (the subject is always that app's area) and a region
  capture is refused while the placed app's webview does not hold focus (`regionUnavailable`) or when the
  app renders in its own installed webview (`regionUnsupported`, no fallback to a whole-app read). The
  residual remains and is recorded, not denied: **an always-on-top overlay drawn over a FOCUSED Fredo can
  still contribute pixels inside the rectangle**, and no sentence in this document (or any row, label or
  reply) claims that region pixels can never be another window's. The user-visible label is
  `Area in <app>` — the SUBJECT of the order, which the construction makes true — never a provenance claim
  about where the pixels came from.


**Wireframe's pointer surface.** Wireframe is driven by **23 pointer-reachable controls** — 12 arrange +
4 file + 5 view in their menu groups, plus the separately-testid'd `wireframe-undo` / `wireframe-redo`
history controls. Its undo/redo is an app-local bounded history (`WIREFRAME_HISTORY_LIMIT = 100`,
`store/wireframeHistory.ts`): at most that many entries are retained, and older entries are evicted.


### Active UI Applications

| Application | showable | Data source | Description |
|---------|----------|-------------|-------------|
| home | ✓ | — | Navigation grid, FredoCompanion |
| terminal | ✓ | — | Ghostty terminal (PTY output from Rust); a focused terminal session receives every keystroke by focus — the platform chords decline to fire while `classifyChordSuppression` reports `terminal`, and clicking away or moving focus hands the keyboard back |
| settings | ✓ | — | Settings app — nine static sections in five task groups (General, Companion, Agent & data, Applications, About), a Settings-local search over sections and setting labels, declarative `SettingsContribution` descriptors from the in-build application registry placed in their declared group/placement (in-section contributions render inside their target static section, never as a nav row), ordered by group→order→title→id by the pure resolver (refused descriptors reported once and never rendered; each contribution rendered inside a per-contribution error boundary), the retained legacy `hasSettings` + `renderSettings()` adapter under Applications' "Application settings" sub-list, and immediate-apply controls with per-control inline saved/saving/error feedback (no save footer) |
| mission-monitor | ✓ | RTDB Chat/ToolUse rows | Row-driven agent activity graph (ReactFlow; height-aware chat chain, recursive per-subagent delegation tree with per-subagent tool ownership); driven entirely by the pointer — rows, the session drawer and the detail panel are click targets, and the app owns no key binding |
| dev-mode | ✗ | RTDB row-mutation log | Dev tools + live row-mutation inspector; driven by the pointer — hidden and reachable only through the Konami sequence, and its controls are ordinary buttons that bind no key |
| theming | ✗ | — | Theme customization (hidden from grid) |
| database-client | ✓ | `db_*` commands + `settingsService` | Built-in SQL Studio client — saved connections (OS-keychain credentials), plus one seeded built-in connection ("Fredo", Spec #3029) to the embedded `fredo` cluster with the endpoint resolved at connect time, lazy schema browser with a per-node actions submenu (Open table data → a new tab running a bounded read-only `SELECT * FROM "<schema>"."<table>" LIMIT <default row limit>` / View columns / New query, Spec #3050), multi-tab SQL editor + bounded results grid, history/saved queries, CSV/JSON export; read-only by default; four independently draggable pane dividers (sidebars + editor/results rows) holding min/max-clamped sizes in a persisted layout document (Spec #3049); driven by the pointer — connections, the schema tree, tabs, results and history are click targets, and the app owns no key binding |
| wireframe | ✓ | Local `*.wireframe.json` document (Rust file commands; no DB/RTDB) | Wireframe editor (Spec #3070; Spec #3071 — layout intelligence) — paged Konva canvas (lazy chunk) with 9 element types covering the 12 component categories (text/heading, button, input, image placeholder, icon, card/container, header, nav bar, sidebar, footer, shape, line), single- and multi-element (shift-click) select/drag/Transformer resize/lock with grouping (group/ungroup/group-lock), snap-to-grid, align left/center/right, distribute, smart alignment guides, and bring-forward/send-backward, a contextual property panel with non-numeric alternatives for every numeric property, zoom/pan/fit/reset, page presets + editable dimensions, Save As/Open/Export PNG via native dialogs (per-command env seams for QA). **The surface is 23 pointer-reachable controls** — 12 arrange + 4 file + 5 view in their menu groups, plus the separately-testid'd `wireframe-undo` / `wireframe-redo` history controls — and undo/redo is an app-local bounded history (`WIREFRAME_HISTORY_LIMIT = 100`, `store/wireframeHistory.ts`), so the controls, the history and the draft all share one authority. The insert menu is the only toolbar-shaped pointer affordance, and the deterministic draft still lives in `actions/wireframeDraft.ts`. Every Wireframe text/control pair is **WCAG 2.2 AA contrast-gated in every shipped preset** (Spec #3086) and reuses the #3118 semantic-token + `tint()` contract with reduced motion honoured through `useReducedMotion()` (`shared/hooks/useReducedMotion.ts`); a live rendered leg reads `data-contrast-*` anchors |
| doom | ✓ | Rust commands (native engine) | Dedicated Doom game-only window — a native in-process pure-Rust engine (`neurodoom` 0.6.7, BSD-3-Clause) behind a Fredo-owned adapter (`engine.rs`; no child process, no loopback HTTP bridge, no vendored source, no toolchain/provisioning), live frames rendered to a canvas, whole-state read + deterministic step (Spec #2968 / #3023); companion autonomous play via a continuous-clock loop with an injectable tick seam — last-intent hold + safety reflex + degraded pacing (Spec #3026) — and a Doom-playing persona + structured-state-only inference and a deterministic scripted lever (Spec #2969); secret activation + mode lifecycle — typed `iddqd` or companion-voice entry, global `doom-mode-changed`, companion voice/audio suppression while active, no discoverable trace (Spec #2970); whole-app Doom theme + armored avatar while active — a mode-scoped token-contract restyle plus an orthogonal armor overlay, byte-exact revert, never offered in settings (Spec #2971); durable campaign save/resume across sessions — one bounded `DoomSave` in the PostgreSQL feature store advanced on every level transition, engine resume via the native `reset`, single-episode E1 map set (E1M1–E1M9), and a confirm-gated fresh start (Spec #2972 / #3023); game-only window + auto-play on open + bounded native-close teardown, no in-window controls (Spec #3007) |

### Theme Contract — the single source of truth (`app/theme/contract/`, Spec #3034)

Frontend colour is declared **once**, in the machine-readable **theme contract** at `apps/ui/src/app/theme/contract/`: `tokens.ts` (every semantic token + the derivation weights), `surfaces.ts` (the surface × interactive-state enumeration, the WCAG floors, and the `CONTRACT_PAIRS` contrast pairs), and `allowlist.ts` (the named data/art permit for non-UI palettes). The theming engine (`app/providers/ThemeProvider.tsx`), the Chakra bridge (`app/theme/system.ts`), and the contrast gate (`app/theme/contrast/`, Spec #3033) all **consume** the contract — the derivation weights that were previously triplicated across the engine, the bridge, and the gate now have one home, so changing a token/derivation re-resolves every surface and every state with **no component-local edit**. The **control-level chrome** for the implicated classes lives in `system.ts`: **outline/ghost buttons** are themed by a Chakra **`button` recipe override** (`theme.recipes.button`, deep-merged over the built-in recipe so it renders in `@layer recipes` and wins the cascade — a `globalCss` rule lands in `@layer base` and cannot win, and Chakra v3.34.0 emits no `data-variant` to select on, Spec #3035), while **selects and radio cards** use `globalCss` plus the shared select recipe in `shared/utils/selectStyles.ts`. Spec #3086 extends the vocabulary to the **Wireframe control classes** — `segmented`, `slider`, `number-input`, `control-ghost`, `status-solid`, `banner` join `SurfaceId`/`SURFACE_IDS` (19 surfaces) and the gate's `PAIR_SPECS` projection, and their Chrome is themed by **Chakra slot-recipe overrides** (`theme.slotRecipes.{segmentGroup,slider,numberInput}`, deep-merged so they emit into `@layer recipes` — the cascade-winning path, never a `globalCss` selector). Spec #3471 adds the recipe-layer **focus-ring** mapping for Chakra's recipe controls, all bridged to `var(--accent-strong)`: `theme.recipes.button` `base` carries `focusRingColor: 'accent.focusRing'`, `theme.slotRecipes.accordion` maps `itemTrigger._focusVisible.outlineColor` onto `accent.focusRing`, and the `input`, `switch`, `numberInput`, `segmentGroup` and `radioCard` slot recipes map their ring colour to the same token — so their focus rings paint the theme accent in `@layer recipes` instead of the stock `colorPalette.focusRing` gray. Spec #3495 re-cut the `segmentGroup` item's `&:has(input:focus-visible)` block to `focusRingColor: 'accent.focusRing'` (the earlier bare `outlineColor` on that outer selector lost to the built-in nested `&:is(:focus, [data-focus])` geometry rule), so the built-in 2 px solid / 2 px offset ring geometry now reads the mapped `--focus-ring-color` var. The `globalCss` `:focus-visible` rule stays the `@layer base` treatment for non-recipe elements. Every new gate row is pre-validated on all 19 shipped presets before any component change (G-235); where a pinned token could not clear a floor on every preset, the row was re-tokened with the SAME row identity (e.g. `status.errorTint` / `status.errorStrong` / `accent.tint`, bounded `color-mix` derivations of an authored status/accent var — never a literal, never a lowered floor). Disabled chrome is the `fg.subtle` token with the interaction response suppressed (never an opacity wash). Feature components source chrome only from semantic tokens / CSS vars or the shared `tint()` helper; the gate's raw-colour audit reports zero non-allowlisted UI hex/rgba under `applications/**` (`.ts`/`.tsx` + `system.ts`).

**A second deterministic design gate** rides the same architecture. The **composition gate** (`apps/ui/src/app/theme/composition/`, Spec #3305) is a report-only CI source scan — a sibling of the contrast gate — that extends the producer → oracle → literal-pinned allowlist + waiver-ratchet shape to the *composition* tells the contrast gate cannot see: distinct border radii / shadows / gradients per surface, the distinct spacing-value count, the heading scale (no skipped levels, ≤2 sizes, non-decreasing order), and spinner-where-a-skeleton. Seven rules across four classes ship, with exactly one hard **floor** (`heading-skipped-levels`; the other six are waivable **reflex**). The first landing is **advisory** (`composition:gate` prints findings; the build is not failed) and its waiver set is derived from a recorded reading; a stale or reasonless waiver is fail-closed (an error, never a pass). It writes no file, and its nine-control self-test is pinned by the pipeline harness.

### Doom Runtime (`applications/doom/`, Spec #2968)

The Doom Mode foundation ships a **dedicated native window** (label `doom`, `index.html?view=doom`) that hosts a **native in-process pure-Rust engine** (`neurodoom` 0.6.7, BSD-3-Clause) driven through a Fredo-owned adapter (`applications/doom/engine.rs`). `open_doom_window` is singleton-per-label + focus-if-exists (mirroring the `terminal` window); the window mount calls the idempotent `launch_doom_runtime`, which constructs the in-process engine at `(episode, map, skill)` from the bundled `apps/tauri/src-tauri/doom/DOOM1.WAD` and returns a typed failure if the engine or WAD cannot start — **there is no child process, no loopback HTTP bridge, and no network listener** (Spec #3023). The observation/control surface is the same Rust command set (native adapter calls, not HTTP): `doom_read_state`, `doom_step` (`{tics,actions}`), and `doom_frame_raw` (the engine's raw 320×200 RGBA framebuffer drawn to the canvas via `putImageData` at ≈30 fps, Spec #3026). Teardown is **bounded and guaranteed on every exit path** (window `CloseRequested`, `RunEvent::Exit`, start failure) by take-and-drop of the session (no thread, no process to join — no orphan is constructible). Failure paths surface typed `DoomErrorCode` states (`engineStartFailed`/`wadMissing`/`wadCorrupt`) **in-window** without crashing the app — entering Doom Mode with a broken engine opens the window and renders the typed error, which the Retry affordance re-checks. Since Spec #3007 the window is **game-only**: it renders ONLY the live frame canvas (+ the visually-hidden `doom-frame-desc` and the minimal transient `starting`/`stopping`/reconnecting states), with NO header, footer, or in-window control except the error state's `doom-retry-button`.

**Engine / licensing decision (Spec #3023, superseding Spec #2968 AC5 / Spec #3012).** The previous RESTful-DOOM stack (vendored GPL-2.0 source, MSYS2 from-source first-use build, loopback HTTP control, supervised child process, Freedoom acquisition, retail-WAD path) is **removed**. The engine is now the pure-Rust, permissively-licensed **`neurodoom` v0.6.7 (BSD-3-Clause)** — an ordinary cargo dependency (not vendored, not shipped as source, no corresponding-source obligation), in-process and deterministic. Game data is the **bundled shareware `apps/tauri/src-tauri/doom/DOOM1.WAD`** (tracked, ~4,196,020 B, E1M1–E1M9) — no Freedoom download and no retail/`DOOM.WAD` path. Because the engine needs no build or download, **Doom Mode is playable offline on a fresh install with no toolchain acquisition**. Full licensing/third-party record: [`docs/THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

### Doom Engine adapter (`applications/doom/engine.rs`, Spec #3023)

The former provisioning subsystem was removed with Spec #3023 — the native engine is a cargo dependency, so there is no first-use build, no MSYS2 toolchain download, no install-dir ask, and no `provisioning` phase. `engine.rs` owns the whole engine lifecycle: `DoomEngineState::launch(map, skill)` constructs a `DoomSession` over `neurodoom::ClassicEngine` from the bundled `DOOM1.WAD` (typed `engineStartFailed`/`wadMissing`/`wadCorrupt` on failure, with no session created); `read_state` emits the parity observation (`tic`/`done`/`outcome`/`level.*`/`player.*` + LOS-gated `enemies`/`items`/`doors`/`exit` + a bounded `walls` array of nearest-obstruction `direction`/`distance`/`blocked` per sampled ray, Spec #3030); `step(tics, actions)` translates the action vocabulary to `neurodoom::PlayerAction` and advances; `reset(episode, map, skill)` re-positions for resume/advance; `frame_rgba` returns the raw 320×200 RGBA framebuffer (the PNG/base64 encode is retired, Spec #3026); and `stop` is take-and-drop (no thread/process to join). The `FREDO_DOOM_WAD_PATH` seam overrides the embedded WAD for QA (absent/corrupt → the typed WAD errors); `FREDO_DOOM_FAIL_ENGINE_SPAWN=1` refuses construction → `engineStartFailed`. Both are inert when unset.

### Doom Autoplay — companion autonomous play (`applications/doom/`, Spec #2969)

The second Doom Mode slice lets the owner **watch the companion play**: a **continuous-clock control loop** (`agent.rs`) drives the same in-process native engine the window already hosts, so the world keeps advancing between the model's decisions (Spec #3026). Each injected clock period (`clock.rs`) advances one engine tick with the persisted intent while a pending decision is polled non-blockingly; when a decision arrives it is validated (`tics` 1–350, `actions` array) and adopted without a stall. Between decisions the last intent is held, except a **safety reflex** overrides obvious self-harm (a blind wall-run is dropped for a bounded step-back; fire is released with no target). An unavailable or slower-than-the-loop decision **degrades the pacing** (a lower simulation rate) and never stops the run; a terminal observation (`done == true` or `outcome == "dead"`) is never re-decided — the loop issues exactly one bounded `engine.reset(episode, map, skill)` restart/advance and resumes. The clock is an **injectable tick seam** (`DoomTickClock`), so the deterministic driver stays byte-reproducible (AC5), and the raw-framebuffer transport is drawn at ≈30 fps. The **plan-based slice (Spec #3039)** replaces the single `{tics, actions}` reply with a bounded **plan** (the `doom_plan` schema; a legacy object is accepted as a single `Hold` step) the loop executes **one step per engine tick**; **doors are first-class** (an `open-door` step faces the door, presses `use`, and waits — bounded — for the door to become passable) and the loop **re-plans on divergence** (blocked ≥ 4, no-progress ≥ K, new front enemy, door-closed, plan exhausted — recorded as the additive `plans`/`replans`/`planIndex` status + a `replan` action-audit record). A **deterministic local route source** (`local_route.rs`) plans from `navigation.rs`'s ENGINE-ACCURATE passability model (sector heights/steps/doors — a two-sided linedef is traversable only when the engine's movement rules allow it), so the Companion **completes a level independently of the model**; the pinned completion target is **E1M1** — the only non-secret shareware level statically routable under the height-aware model (E1M2–E1M7 need lifts/keys, E1M8 has no linedef exit). The loop also keeps the companion **acting between slow decisions** (Spec #3031): when the integer `player` position is unchanged for `DOOM_ESCAPE_STUCK_TICKS` (12) consecutive ticks the loop issues an **unstick/escape** maneuver (a `turn-to` to a clearance heading **plus** a `forward`, so both heading and position change, re-routing after repeated no-net-movement windows) — this is why the run no longer freezes on a shoot-only or turn-in-place intent — and the escape passes are surfaced as the `escapes`/`stuckTicks` status fields; a decision carrying no locomotion is filled with a bounded local forward so the player never idles mid-flight, and an unavailable/timed-out model **degrades but continues** under that policy rather than stopping.

The decision comes from a `DoomDecisionSource`; the shared contract lives in `infrastructure/companion/doom_decision.rs` (the provider-agnostic companion contract home) so neither application imports the other — `lib.rs` is the composition root that selects the source. Two implementations exist: `ModelDoomDecisionSource` (`applications/llm_server/doom_agent.rs`) sends a **schema-constrained** (`response_format: json_schema`, `name: doom_action`) request built by the pure `build_doom_agent_request_body` over the existing `chat::run_stream` shell — the system message is `DOOM_AGENT_SYSTEM_PROMPT` (the Doom-playing persona) and the user message carries **structured game state only** (no `image_url`/`input_audio` part; the framebuffer endpoint is never fed to the model), with a bounded per-request audit JSONL under `FREDO_DOOM_AGENT_LOG_DIR`; the Doom request body uses the shared token budget (a smaller Doom-only bound starved the reasoning-enabled Doom turn and produced empty replies, restored Spec #3026) and an EMPTY reply is classified as a non-fatal unavailable condition — never the fatal malformed stop (Spec #3026); since Spec #3233 the reasoning channel is a **per-turn** policy — this Doom decision turn is the one turn that explicitly opts in (`ReasoningMode::Enabled`) while chat turns run with reasoning disabled by default, where an empty reply is instead a typed `CompanionEngineErrorCode::EmptyReply` (see [Per-Turn Reasoning Mode](#per-turn-reasoning-mode-spec-3233)); and `ScriptedDecisionSource` (`decision.rs`), the deterministic lever behind the same interface (`FREDO_DOOM_AGENT_DECISION_SOURCE=scripted` + `FREDO_DOOM_AGENT_SCRIPT`), which makes the loop verifiable without a live model. The loop is bounded throughout (G-263): `DOOM_AUTOPLAY_MAX_STEPS` (600), `DOOM_AUTOPLAY_MAX_FAILURES` (3 consecutive → typed `Failed`), `DOOM_AUTOPLAY_DECISION_TIMEOUT_S` (30 s), `DOOM_AUTOPLAY_FAILURE_BACKOFF_MS` (250 ms); an unusable decision issues no step and never hangs. Deterministic QA runs the REAL native engine through an in-process `run_bounded_driver` driven by the scripted decision lever (`FREDO_DOOM_AGENT_DECISION_SOURCE=scripted` + `FREDO_DOOM_AGENT_SCRIPT`) and the budget seams (Spec #3023 removed the former feature-gated `doom-stub` engine). Since Spec #3007 the `doom` window is **game-only**: it AUTO-STARTS this loop when it opens and renders NO autoplay control/status chrome (the `doom-autoplay-toggle`/`-status`/`-stop` hooks were removed). The loop is observed through the `doom-autoplay-changed` event and `get_doom_autoplay_status`, and a run failure surfaces only as the minimal `doom-autoplay-note` (a `role="status"` pill) — never a full error panel.

### Doom Companion combat — engage and disengage (`applications/doom/combat.rs`, Spec #3053)

The combat slice makes the companion **fight** rather than walk past enemies. A new pure, deterministic local policy (`combat.rs`) reads the LOS-gated front intel already in the observation (`enemies[]` — `{kind, hp, direction, distance}`) and composes a bounded engagement intent through the retained `effective_intent` chain: a bounded `turn-*` toward a near enemy in a side bucket (acquisition), then exactly one bounded `shoot` per tick while an enemy is in the front arc, re-evaluated every tick until the target dies or leaves the arc. It reconciles the retained `safety_reflex` **structurally** — both consult the ONE `plan::observation_has_front_enemy` predicate — so a legitimately detected front enemy is never suppressed while firing with no front enemy stays suppressed; the #3031 escape window still takes precedence while wedged, and the #3026 loop and #3039 plan/re-plan path are untouched. While health is at or below `DOOM_COMBAT_LOW_HEALTH`, the policy **disengages**: no `shoot` and a bounded back-off (a retreat window that then resumes the route, so it cannot wedge). The acceptance observable (PO-amended, Option D) is a **deterministic hp-reduction on the engaged front enemy** over a bounded real-engine `run_bounded_driver` run — the additive `DoomDriverReport.front_enemy_hp_start`/`front_enemy_hp_floor` (asserted `start > floor`, run-twice field-for-field). The engine's own `level.kills` (and its `DoomDriverReport.kills`/`DoomAutoplayStatus.kills` projections) is a **dead observable** in the pinned `neurodoom` 0.6.7 engine — it never increments `PlayerState.kill_count` — recorded as a documented limitation and never an acceptance criterion. The game-only window carries one additive, event-driven HUD pill (`doom-combat-kills`, text `Kills: {n}`) fed by the existing `doom-autoplay-changed` status.

### Doom Companion looting — opportunistic pickup collection (`applications/doom/loot.rs`, Spec #3054)

The looting slice makes the companion **collect the items and weapons it passes** while it plays. A new pure, deterministic policy (`loot.rs`) reads the bounded LOS-gated `items[]` intel already in the observation and selects the first in-range pickup (`distance <= DOOM_LOOT_ACQUIRE_RANGE`, 512) whose item-kind signature is not the recorded blocked one; it emits a **route-aligned bounded deflection** — the loot `turn-to` is composed BEFORE the route's action set (`effective = loot_actions ++ base`, so the route's own `turn-to` remains the effective bearing and the deflection is advisory on a steering route, effective only where `base` has no `turn-to`) plus a bounded `forward` hold. Because `build_player_action` takes the last `turn-to`, the deflection never cancels or replaces the route's steering — the companion stays in the corridor (AC4) and `#3039`'s deterministic E1M1 completion is unregressed. The seek is window-bounded (`DOOM_LOOT_SEEK_WINDOW_TICKS`, 24) and self-blocks via `loot_signature` (FNV-1a over the sorted item-kind multiset — position-invariant, so a stable item set holds the block and a real collection releases it). Precedence is `escape (#3031) > combat (#3053) > loot (#3054) > route`. The **collection count is a LIVE adapter observable**: `DoomSession` diffs the set of live `MobjFlag::Special` entity ids between observations (the full world, not the bounded list) and projects the additive `level.itemsCollected` (per-world cumulative), mirrored read-only into `DoomAutoplayStatus.itemsCollected`; `player.weapons` projects the engine's `weapon_owned` set in slot order. The engine's own `PlayerState.item_count` (and the `level.items` projection) is a **dead observable** in the pinned `neurodoom` 0.6.7 engine — recorded as a documented limitation and never an acceptance criterion. The game-only window carries one additive, event-driven HUD pill (`doom-loot-hud`, text `Loot: {n}`) fed by the existing `doom-autoplay-changed` status.

### Doom Mode — secret activation + lifecycle (`applications/doom/` + `shared/doom-mode/`, Spec #2970)

The third slice makes Doom Mode **reachable only through its two secret triggers** and leaves **no discoverable trace** before activation. `DoomModeState` (`applications/doom/mode.rs`) is the single Rust source of truth for the mode (`inactive`/`entering`/`active`/`exiting`); `enter_doom_mode` (idempotent: launch runtime → start the playing agent → open the singleton `doom` window → set `active` + suppression; on an engine-launch failure it still opens the window so the typed error renders in-window, Spec #3023) and `exit_doom_mode` (idempotent: stop agent + bounded-stop the runtime → clear suppression → close the window) are exposed alongside `get_doom_mode_status`, and every change broadcasts a **global** `doom-mode-changed` (cross-window; no per-window transient). The mode is **never persisted** — a fresh boot is always `inactive`. The `FREDO_DOOM_MODE_FAIL_ENTER` seam injects an enter failure for QA (no half-entered state).

**Triggers.** The typed trigger is a document-level key-sequence hook (`shared/hooks/useSecretCode.ts`, `DOOM_SECRET_CODE = 'iddqd'`) mounted in `HomeDesktop`; it ignores keydowns originating inside editable controls. The voice trigger is a model-selected companion skill: the ONE shared companion offer (`companion_skill_registry()`, `applications/llm_server/status.rs`), rebuilt FRESH per turn as exactly four static skills (`open_app`, `close_app`, `doom_mode` — the latter with `action: "enter" | "exit"` — plus Spec #3243's `order`) and nothing generated (Spec #3152 removed the per-surface offer with its registry), is offered on the model-audio path (the same accessor the typed path uses, Spec #3073), and the frontend dispatcher (`shared/doom-mode/useDoomModeSkill.ts`) consumes the validated `llm-skill-call`, invokes enter/exit with `origin: "voice"`, and always pushes one deterministic companion reply (the 15 s watchdog never fires). The frontend client (`shared/doom-mode/`) mirrors the Rust wire, seeds from `get_doom_mode_status`, subscribes to `doom-mode-changed`, and drives the module-scoped `performanceGate` store.

**Secrecy (AC3).** `registerApplication(doomFeature)` is dropped and `DoomFeature`/`DoomEntry` are deleted, so Doom Mode appears in no launcher/app-grid tile, no Settings→Apps row, no settings nav, and no help/hotkey listing; the `?view=doom` route remains (opened only by `open_doom_window`, not a discoverable control). Since Spec #3007 the `doom` window is **game-only** and carries NO in-window exit affordance (`doom-exit-button` removed): the post-activation exits are the **native OS window close** (Alt+F4 / title-bar — the only exit for the window) and the companion enter/exit bubble replies (the `doom_mode {action:"exit"}` voice skill).

### Doom Theme + Armored Avatar — the mood (`app/theme/` + `shared/doom-mode/` + `FredoAvatar`, Spec #2971)

The fourth slice makes the mode an **event**: while Doom Mode is engaged (`phase !== 'inactive'`), the whole app restyles to a Doom-inspired palette and the avatar's body re-tints to the Doom accent. The restyle is **token-first** — `DOOM_PALETTE` (`apps/ui/src/app/theme/doomTheme.ts`, a color-only record) is applied as a **mode-scoped layer inside `ThemeProvider`** (the single CSS-variable writer) AFTER the per-token override pass and BEFORE the JS on-accent contrast block, so the composition order is `base < preset < override < Doom`. Because the theme effect always restarts from the base pass, leaving the mode restores every variable byte-exactly with **zero storage writes** (`setOverride`/`setPreset`/`resetTheme` are never called); `--accent-contrast` is recomputed from the Doom accent while engaged. The palette is **never added to `themePresets`/`allPresets`**, so it cannot appear in Settings → Appearance (secrecy). One module-scoped boolean store (`apps/ui/src/shared/doom-mode/doomVisual.ts`, mirroring `performanceGate`) is driven by `useDoomMode` and read by the theme layer via `useSyncExternalStore`, so engagement survives component/window remounts (never a `useRef`). Since **#3210** the SVG armour overlay (`<g id="fredo-armor" data-layer="armor">` + `svg[data-doom-armor="true"]`) was deleted with the SVG render path, so engagement no longer paints anything; since **#3223** it instead drives the character's authored **armour performance**: the two shipped avatar consumers read the same store, pass a plain boolean to `FredoAvatar`, and `useAvatarRenderer` bridges it into the renderer's PARALLEL Doom channel (`setDoomPerformance`, six `DOOM_CLIPS` — `doom-in`/`doom-out` one-shots on the mixer's `finished`, `doom-idle`/`doom-mg`/`doom-sword` weapon idles, and a deterministic 9 s/1.333 s `doom-shoot` flourish ended by its own timer because that clip loops). The 12-state vocabulary is untouched — Doom is an overlay performance, never a thirteenth state — the phase is observed through `data-avatar-clip` only, and a teleport suspends the overlay and hands it back on arrival. `html.doom-mode` / `html[data-doom-mode="engaged"]` are the DOM hooks.

**Suppression (AC4).** While active, the companion's voice/audio **input pipeline** is suppressed via the provider-agnostic `PerformanceModeState` (`infrastructure/companion/performance_mode.rs`): `stt_start` is refused with the typed `disabled` code and the model-audio turn (`llm_chat_with_audio` / the `llm_chat_with_status` audio leg) is refused; the launcher voice affordance is gated silently (no voice-error alert). The same gate suppresses the companion's audio **output** seam (`shared/companion/companionSpeech.ts`, shipped by Spec #3243): while Doom Mode is active no order reply is spoken — the sink reads the module-scoped `performanceGate` and records `claimed: false`, so the sentence is carried by the polite live region instead. Suppression is cleared on every exit path and fully restored afterward. There is still **no companion TTS surface beyond the order outcome**: the welcome greeting, the joke stream and the game stay visual-only, so no audio is emitted while the mode is engaged.

### Doom Save/Resume — durable progress across sessions (`applications/doom/`, Spec #2972)

The fifth slice makes a Doom run **durable across sessions**. The campaign resume point is one bounded `DoomSave` (`save.rs` — `{version, episode, map, skill, seed, completed, updatedAt}`, scalars only) stored as ONE typed row (`id='singleton'`) in the dedicated PostgreSQL feature table `feature_doom_save` (application `doom`, table `save`; one atomic `INSERT ... ON CONFLICT(id) DO UPDATE`), materialized pre-install by the PG schema-init registry (Spec #3011 — the earlier `SettingsStore` settings key `doom_save_v1` is retired; no SQLite). The test-only levers `FREDO_DOOM_SAVE_STATE_DIR` (a JSON state dir, temp-file-then-rename) and `FREDO_DOOM_SAVE_FORCE_FAIL=read|write` (in-process fault injection on the PG path) induce the corrupt/failed-write paths, both inert when unset (Spec #3011; they replace the retired `FREDO_DOOM_SAVE_FILE` seam). `start_doom_autoplay(app, maxSteps?, freshStart?)` resolves a `DoomCampaign`: `freshStart == true` → the initial level (E1M1 / skill 3 / seed 0, persisted only after the first advance); otherwise `save::load` (a valid save, or the initial level on absent/corrupt/unreadable data — never a crash). Before the first step the loop issues exactly one native `engine.reset(episode, map, skill)` to position the in-process engine at the resume point. On a **level exit** (`done && outcome != "dead"`) the campaign advances `map+1` within E1 (no episode wrap — single-episode shareware map set, Spec #3023) and `progress.rs` (`DoomProgressWriter`) persists the new point on every transition; a **death** (`outcome == "dead"`) restarts the same level without advancing or persisting; exiting E1M9 persists `completed = true` and stops with `phase = completed`, `code = campaignComplete`. A `completed:true` save is valid and terminal — a resume never silently starts a fresh run. Since Spec #3007 the `doom` window is **game-only** and renders NO save chrome — the `doom-save-status`, `doom-progress-complete`, and `doom-fresh-start-button`/`-confirm`/`-cancel` testids are REMOVED; the resume point and completion state are read at the data level (`get_doom_save` / `get_doom_autoplay_status`) and a fresh run starts only via `start_doom_autoplay({freshStart:true})`; `get_doom_save`/`reset_doom_save` expose the saved point. Writes are bounded and best-effort — a store failure is logged and never fails the run.

### Doom game-only window + auto-play + close-teardown (`applications/doom/`, Spec #3007)

The #3007 slice reverses the `doom` window from an instrument panel to a **pure game surface**. The window renders ONLY `doom-root` → `doom-frame-canvas` (+ the visually-hidden `doom-frame-desc`) plus the minimal transient states — a centered `starting`/`stopping` overlay (each `role="status"`) and the top-right `doom-frame-reconnecting` note (the latter keeps the last frame painted). Nineteen prior hooks were REMOVED (title/status/exit/engine-location/state-readout/campaign-controls/save-status/progress-complete/fresh-start/toggle/stop/status/elapsed/error/step/start), so the window has **no header, footer, or in-window control** except the `error` state's `doom-retry-button`; the top-right notes live in one absolute `pointerEvents:"none"` column so nothing reflows the canvas (G-273). The removal is bound by a suite assertion of DOM-absence (not `display:none`, G-170 reverse).

**Auto-play.** Entering Doom Mode (`enter_doom_mode`) remains the entry starter (`start_doom_autoplay(app, None, None)` — resume-by-default), and the window, once `phase === 'ready'` with the autoplay neither active nor completed, invokes the SAME idempotent `start_doom_autoplay` as a repair. There is **no second control path** — no new command/wire type/event; `DoomAutoplayState::try_begin` guarantees exactly one loop. A run failure surfaces only as the minimal `doom-autoplay-note` (`role="status"` `aria-live="polite"`; the code's human copy + detail ≤120 chars) — never a full error panel; the canvas keeps its last frame.

**Close-to-exit (the only exit).** The `doom` window registers no JS `onCloseRequested` listener (its `destroy` is ACL-denied), so the native OS close proceeds; Rust `teardown_doom_on_window_close` folds the existing primitives in a fixed order: stop the playing agent (`DoomAutoplayState::request_stop`, the SAME primitive as `stop_doom_autoplay`) → bounded engine stop (`stop_doom_on_window_close`, ≤ `DOOM_STOP_TIMEOUT_S=5` + hard-kill fallback, G-263) → clear Doom Mode + suppression and publish `doom-mode-changed`. The `DoomModeOrigin` exit-button path is retired with the button; the voice/`exit_doom_mode` path is unchanged.

### Doom fine-tuning dataset + export (`applications/doom/`, Spec #3032)

The dataset slice captures a **fine-tuning dataset** of the companion's play: ONE **raw per-decision record** per decision attempt, correlated `observation → model output → executed action(s) → next state → shaped reward → terminal`, appended as a single **local append-only JSONL** at `<app-data>/doom-dataset/doom-dataset.jsonl` (**no SQLite** — a local file only). The record faithfully captures the #3039 **plan contract**: `decision.plan` (the adopted `DoomPlan`, not the legacy `{tics,actions}`), `execution.steps[]` (per-step executed actions + index + `controller` ∈ `plan|legacy|reflex|fallback`), `execution.replans[]` (the five re-plan reasons), and the observation including the additive `forward` sensor; `runId` is on every record and the terminal `{kind, levelResult}` (`exited|dead|timeout|aborted`) is stamped at run end. Capture is **opt-in** (`doom_dataset_enabled` SettingsStore setting, default off; `FREDO_DOOM_DATASET_ENABLED` overrides) and **local-only (no egress)**; retention rotates at `DOOM_DATASET_FILE_MAX_BYTES` (32 MiB) and evicts oldest-first to ≤256 MB / 500k records, deferring eviction while an export runs. Export has **two entry points with different trust levels** (Spec #3078): the **webview** command `export_doom_dataset` takes **no path argument** — it opens a native `rfd` save dialog and writes only to the user-picked file (`Ok(None)` on cancel, nothing written); the **headless CLI** `fredo doom export-dataset --format raw|sft|dpo --out <path>` → `export_doom_dataset_cli` confines `--out` to `<dataset dir>/exports/` (a plain relative path is joined under it; absolute, drive/UNC-prefixed and `..`-bearing paths are refused with a typed error), and a blank/absent `--out` writes `<dataset dir>/exports/doom-dataset-<ts>.<ext>`. This **replaces** the two retired capped audit files (`doom-agent-requests.jsonl` / `doom-agent-actions.jsonl`).

### Zone Layouts (`shared/window-system/`, Spec #2980)

The main window is a **zone-managed workspace** (a forward revision of #2949's arrangement UX): the user defines zone layouts in a dedicated **Layout** section of the Settings surface and snaps a window into a zone by holding an activation chord and dragging the window header. The zone model lives in a **module-scoped store** (`apps/ui/src/shared/window-system/zoneLayoutStore.ts`, mirroring the module-scoped store pattern), exposed through `useZoneLayout()` (`useSyncExternalStore`, stable snapshot ref until a real mutation); the pure template/split/rect math sits in `zoneLayout.ts` — zone rects are fractions 0..1 of the measured workspace and rendered window rects are px (`zone.rect × workspace`, `gap/2` inset per side, clamped to MIN 320×200).

The configuration — enabled flag, active layout, defined layouts, zone gap, activation chord, and the window→zone assignments — persists under ONE key (`Fredo_layout_zones`, v1) via `settingsService`, debounced and gesture-suppressed; the legacy `Fredo_workspace_layout` key is purged (never migrated). On boot `hydrateZoneLayout()` hydrates and `reopenZonedWindows()` reopens the assigned windows un-maximized so the zones paint on the first paint; a failed settings read during that hydration is **observed** — an additive `getZoneLayoutHydrationFailure()` on the store, fed by a read-failure channel on `settingsService.get` that fires only with a Tauri host present and a thrown `get_setting` — and the Layout section renders an actionable `layout-settings-load-error` state (with a recovery leg) instead of silently showing the defaults as if they were persisted; the write surface, the persisted `Fredo_layout_zones` document and the IPC commands are unchanged (#3496). An assignment whose window is unregistered/closed renders a degraded placeholder (`zone-degraded-<windowId>`) and leaves siblings unchanged. A window is a `WindowEntry` joined to a zone assignment on `entry.id` — `windowStore`/`windowTypes`/`WindowFrame` are unchanged, so a window with no assignment keeps the freeform float / full-bleed (#2924) behaviour.

Rendering lives in `WindowManager` (the zone partition + `ZoneOverlay` + the rewritten `WorkspacePane`), with settings hosted by `LayoutSettings.tsx` + `ZoneLayoutEditor.tsx` wired into `SettingsSurface.tsx` as a static Layout section. The activation chord is **modifier-only**, tracked from the window header's pointer-event modifier flags (a pure modifier is not a `KeyStroke`, so the #2946 keymap engine is untouched). A successful chord-drag commit un-maximizes the target so it renders as a zoned pane; a gap/outside release or Escape leaves the window unchanged, and a user's explicit maximize-after-placement is still full-bleed. Zone chrome is token-first (no hardcoded colours; tints via `tint()`/`color-mix`) and keyboard-reachable. The shipped #2949 9-region arrangement model — the workspace arrangement toolbar/presets, the grip region overlay, `PaneDivider`/`LayoutMenu`, and the launcher "Arrange" well — was REMOVED in #2980, leaving exactly one arrangement model.

### Launcher open-apps row (`applications/home/components/launcher/`, Spec #2954)

The open-apps surface lives INSIDE the engaged launcher, not on the desktop. When the launcher is engaged (command bar focused or a query present) and at least one window is open, `LauncherOpenAppsRow` (`[data-testid="launcher-open-apps"]`, `role="region"` / `aria-label="Open apps"`) renders immediately above the APPS grid, listing exactly the currently-open windows (`[data-testid="launcher-open-app-entry-<windowId>"]`, one per window). Activating an entry dispatches the kernel's `focusWindow` (restore/raise); the per-entry close control (`[data-testid="launcher-open-app-close-<windowId>"]`, rendered only when `canClose`) dispatches `closeWindow`, and the entry leaves the row. The row and the grid filter from the SAME `query` via the pure `filterOpenWindows` helper, so a non-matching open app leaves the row as the user types. The row is ABSENT at rest, absent while `>` is typed as ordinary search text, and absent with zero windows (no empty container). The persistent desktop dock and the Settings → Appearance dock-position control were removed in this spec; `measureBottomOffsetPx()` now returns `BOTTOM_STACK_MIN_PX` unconditionally. The window kernel stays read-only here — the row only dispatches `focusWindow`/`closeWindow` and carries no keyboard roving of its own.

### FredoApplicationClass

Every UI application extends `FredoApplicationClass`:

```typescript
abstract class FredoApplicationClass<TProps = {}> {
  // Required
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly icon: IconType;
  abstract render(props?: TProps): ReactElement;

  // Optional
  readonly gridConfig: GridItemConfig;   // { closable, maximizable }
  readonly showable: boolean = true;
  readonly isMultiWindow: boolean = false;
  readonly settingsContribution?: SettingsContribution;  // declarative settings contribution (Spec #3489)
  readonly hasSettings: boolean = false;                 // LEGACY adapter path — only when settingsContribution is absent
  renderSettings?(): ReactElement;                       // LEGACY adapter path — only when settingsContribution is absent

  // Lifecycle hooks
  onMount?(): void | Promise<void>;
  onUnmount?(): void | Promise<void>;
}
```

**Settings contributions (Spec #3489).** An application declares settings through `settingsContribution?: SettingsContribution` — a declarative descriptor (`id` `<appId>.<slug>`, `title`, `group`, `placement: 'section' | 'in-section'` with required `targetSectionId` for in-section, finite `order`, optional `keywords`, `saveSemantics: 'immediate'`, `render()`). The pure resolver `resolveSettingsContributions` (`applications/settings-app/settingsContributions.ts`) validates each descriptor (a reserved static section id is refused as `reservedId` before the `<appId>.<slug>` shape check; duplicate ids are first-registered-wins), synthesizes the legacy adapter for an application that still declares only `hasSettings: true` + `renderSettings()` (`id: <appId>.settings`, `title: app.name`, `group: 'applications'`, `placement: 'section'`, `order: 100`, ignored when a `settingsContribution` is present), and orders accepted entries by group (catalogue index) → order → title → id in code-unit order. Refused descriptors are reported once per unique message and never rendered; each accepted contribution renders inside `SettingsContributionBoundary`, whose fallback message is `This app's settings could not be displayed.`

**Agent-readable surface (Spec #3289, Landing A).** Every application also declares the components an agent may read, via `FredoApplicationClass.agentComponents()`. The declaration is published through the ONE Fredo-owned seam (`apps/ui/src/shared/app-agent/` — the sole `@ui-sdk/*` importer, where the beta is pinned), registered once per entry by `registerAppAgents()` (`apps/ui/src/main.tsx` and the served `apps/tauri/src/main.tsx`). A conformance check (`shared/app-agent/conformance.ts`) enumerates the application registry and reports, per application and per status, whether a snapshot with ≥1 named component is obtainable from the running app — reddening when an in-scope application exposes none, and never counting the ratified exemption set (`{ Doom, terminal, launcher }`) as coverage. The snapshot is the application's **own declaration** — the `@ui-sdk` agent bridge is **not** the read path (it can only see `@ui-sdk/*` primitives).

**Live and reachable in every hosting webview (Spec #3345, Landing B).** The snapshot is **live state**, not a build-time constant — an application's `agentComponents()` reads its own current state (the sampled `wireframe` projects its module-scoped document store, populated before the first React commit), so a visible change is reflected on the next read and a freshly opened application is populated immediately (no "wait one render"). The read is obtainable in **every webview an application renders in**: the main webview and an application's own `app-<appId>` window — which run Fredo's own bundle — each answer a **host-mediated gather** (`shared/app-agent/hosting.ts` `gatherHostingSnapshots` + `hostingResponder.ts` `installHostingResponder`, installed once per entry in `apps/ui/src/main.tsx` and the served `apps/tauri/src/main.tsx`) over the **already-granted event channel**, and a third-party app's `fredoapp` document answers through a **host-injected, host-authored, vendored seam** (`applications/installed_apps/agent_seam.js`, injected by `Webview::eval` over the existing `/__fredo/beacon` uplink, the same pattern as `bootstrap.js`/`outline_projector.js`); since Spec #3502 the `installed-<id>` window loads Fredo's own bundle at the host route `index.html?view=installed-app&id=<id>` and frames that document in a full-viewport cross-origin iframe, so the `Webview::eval` lands in the host bundle document rather than the framed `fredoapp` document; since Spec #3564 the eval statements call the host document's relay (`window.__FREDO_HOST_RELAY__`), which posts to the framed `fredoapp` document over the host→frame relay, so this read leg reaches the framed document and its report returns over the same `/__fredo/beacon` uplink. The seam added **no new command and no new capability** of its own; the installed window's authority is the named companion-host capability set re-cut by Spec #3502 (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — the framed third-party document shares it, and everything outside it stays ACL-refused), `INSTALLED_APP_CSP` is byte-identical, and the snapshot shape (`AgentComponent`/`AppSnapshot`) and the ratified exemption set (`{ Doom, terminal, launcher }`) are unchanged. The **host** (`applications/app_agent_gather.rs`) is the only authority that sees every webview, so it enumerates the **expected** hosting set — an absent or silent webview reads *not-obtained* rather than being dropped. The check's report (`shared/app-agent/conformance.ts`) therefore carries a `hostings` slice — one `HostingRow` per `(application, hosting webview)` — that NAMES both the `appId` and the `hostingId` when an application is readable in one hosting and not another (the `apps` slice stays the main-webview reading, unchanged). Each window is addressable by a **stable per-window identity** — its Tauri window label (`shared/window-system/windowIdentity.ts`, `readHostingWebviewId()`: `main` | `terminal` | `doom` | `app-<appId>` | `installed-<id>`), distinct per window and never `'main'` for an application window — which is the identity issue #3293 uses as a teleport destination.

### Row Subscriptions

Applications read live agent activity through the **RTDB row store** — a GraphQL-inspired typed query system over the canonical rows:

- **`useEventRows(eventType, args, options)`** (`shared/hooks/useEventRows.ts`) — subscribes one typed row query (`'Chat' | 'ToolUse' | 'AgentSession'` root, typed-column args with SQL pushdown). Returns `rows` (the partition map), a monotonic `epoch` (advances only on real mutations — memo/effect off the primitive, never on map identity), `ready` (resolves on the backend's per-query `replayCompleteQueryId` settle marker, never on subscribe resolution alone), and `error`. `options.replay: true` restores the persisted snapshot as full-row inserts before live patches flow.
- **Merge semantics** (module-scoped store, `StreamContext.tsx`): `insert` = full-row set with spread-merge so init-time fields are never wiped; `update` = `{ ...row, ...patch }` with seq-guarded stale-patch drops; `remove` = delete key (only ever retention eviction). No TTL, no cap on live rows — replay replaces hydration.
- **Consumer-side filtering**: the backend filters per-query by the declared args, but the partition map is shared per event type — arg-scoped consumers filter their own rows client-side (epoch-keyed memo), the documented extraction pattern (`mission-monitor`).
- **Row subscriptions** — applications consume typed RTDB rows via `useEventRows` (the only application-facing data contract; the v1 contract machinery was deleted).

### StreamContext — connection status + the row store

`StreamContext` carries the real three-state stream-health status — produced by a backend ingest-pipeline liveness heartbeat (`infrastructure/rtdb/health.rs`: `EventBus::emit_stream_health` on the `"fredo-stream-event"` channel plus the read-only `stream_health` probe command, driven on the frontend by `useStreamHealthProducer` on ONE bounded interval, ≤1 probe per tick) — not a mount constant (Spec #3064). **Since Spec #3194 both carriers also carry an optional `ingestFailure { receiver, port, code, message }`** (absent when no failure was recorded): a failed OTLP bind is a typed fact — `code: "addrInUse" | "bindFailed"` — instead of a bare `ingestConnected:false`, and the GUI is the only process that binds those ports (there is no attach mode). The telemetry LED line reads `Port <port> is in use` (or `Could not start`) with the raw evidence in its mono detail line, while `Streaming`, `Telemetry stalled` and `Stream stopped` stay byte-identical. The shared accessor is `useStreamHealth()` → `{ health, isConnected }` with `isConnected = health === 'healthy'`, so `degraded` (IPC alive, ingest silent past the bounded window) is distinct from `down` (IPC unavailable). The RTDB row store is module-scoped (survives application mount/unmount cycles per the AGENTS.md persistence rule). Row deliveries routed by AppProvider are applied with the semantics above; a bounded (512-entry) row-mutation log feeds the debug surfaces (Dev Mode's live stream viewer). The former `StreamStatus` bottom-center activity LED was removed in the #2830 consolidation — desktop status is now a single top-right LED in `LauncherChrome` (`home/components/launcher/LauncherChrome.tsx`). Since Spec #3052 that LED is a **whole-system health** readout: `LauncherShell` calls the shared `useFredoHealth` hook (`apps/ui/src/shared/hooks/useFredoHealth.ts`, with the frozen types + pure derivation in `fredoHealth.ts`), which polls the existing backend sources (`check_companion_readiness`/`check_model_files`, `get_llama_server_status`, `pg_supervisor_status`) on a bounded interval plus the real stream-health status (`useStreamHealth()` → `{ health, isConnected }`, Spec #3064), folds them worst-wins into one aggregate state (`healthy`/`degraded`/`down`), and renders a single hover/focus tooltip enumerating each enabled subsystem (Agent telemetry, Companion engine, Companion model, Postgres) with its own state; a never-configured companion reads neutral ("Not set up") and does not by itself degrade the LED. Since Spec #3180 an in-flight engine load reads the neutral `unknown` / "Starting" state (never `down` / "Not running"), and every `down` row carries the typed cause in `detail`, a next-step `remedy`, and the raw `technicalDetail` (the engine's typed `code` / `lastError`, or the Postgres error) rendered beneath it. `LauncherChrome` receives the result via the `health` prop (replacing the former stream-only `isOnline` prop).

### FredoEvent Shape

```typescript
interface FredoEvent {
  id: string;
  eventType: 'ToolUse' | 'AgentSession' | 'Chat' | 'Infrastructure' | 'Ui' | 'Custom';
  state: 'Init' | 'Update' | 'Response' | 'Error';
  provider: 'opencode' | 'claudeCode' | 'copilotCli' | 'internal';
  transport: 'hook' | 'otlpGrpc' | 'otlpHttp' | 'webSocket' | 'httpPost' | 'internal';
  sessionId: string;
  correlationId?: string;
  toolName?: string;
  payload?: any;
  error?: { message: string; code?: string; details?: any };
  metadata?: any;
  timestamp: string;
}
```

### HostAdapter — Swappable Transport

```
HostAdapter (interface)
├── TauriAdapter   → @tauri-apps/api via dynamic imports  [production]
└── DevAdapter     → in-memory emitter + mock LLM         [Vite dev server]

Methods: onMessage(), invoke(), llmChat(), llmChatWithImage()
```

The `adapterBridge` singleton allows non-React code (e.g. `FredoApplicationClass` methods) to call `invoke()`, `llmChat()`, and `llmChatWithImage()`.

---

## Agentic UI

Fredo defines its own Agentic UI model instead of adopting AG-UI (agent→frontend SSE event
stream: transient, conversation-scoped) or MCP-UI / MCP Apps (tool→sandboxed-iframe widget
linked via `_meta.ui.resourceUri`): both are one-way, present-tense renderings — *what the
agent says* or *what the tool wants to show right now*. Fredo subscribes to *what happened,
durably* — and closes the loop both ways.

### Apps (plugins)

Every UI surface is an **app** — an autonomous `FredoApplicationClass` module (`apps/ui/src/applications/*/`,
auto-discovered via `allApplications.ts`, registered with `registerApplication()`). An app never fetches;
it declares what it cares about and reacts:

- **Reactive subscription** — `useEventRows(eventType, args, options)` over the RTDB row store.
  `replay: true` restores the persisted snapshot as full-row inserts (late-joiners get full state),
  then live `insert`/`update`/`remove` patches keep it fresh. Display state derives via `useMemo`
  off the `epoch` counter (advances only on real mutations), never by polling.
- **Surviving store** — the row store is module-scoped (`StreamContext.tsx`), so app mount/unmount
  cycles never lose state; replay replaces hydration.

### Bidirectional by construction: agent <=> UI <=> human

Communication and interaction are always designed in both directions — no one-way streams,
no dead widgets:

```
agent → UI:    OTLP / fredo emit → classifier → RowDeliveryBatch → row store → re-render
human → agent: UI action → adapterBridge.invoke() → Tauri command → Rust handler → new rows → same subscription path
agent → human → agent: agent acts, UI reacts, human interrupts (select, rename, approve, play),
               that interruption re-enters as rows and becomes agent context
```

Every app is therefore a **typed row subscription + an invoke back-channel**. Mission Monitor is
the reference: the full delegation graph rebuilds from replayed rows after restart, then tracks
live traffic on the identical path — observable, replayable, interruptible.

---

## FredoCompanion

The animated companion on the Home panel renders the **shared `FredoAvatar` component** at the **160 × 160 (1:1) Home seat** (`AVATAR_SEAT.home`, `size="home"`, height derived from the declared square aspect since **#3284**); the away/floating overlay renders the **80 × 80 (1:1)** box (`AVATAR_SEAT.overlay`, `AVATAR_SM`, `FREDO_AVATAR_ASPECT_SQUARE` — the SAME ratio as the 160 × 160 home seat, Spec **#3465**):

- **Shared avatar**: `apps/ui/src/shared/components/fredo-avatar/` — `FredoAvatar.tsx` (the ONE render shell: `AvatarPoster` always mounted + the injected three.js canvas when the host can render it, exposing the stable `data-avatar-render` / `data-avatar-clip` / `data-avatar-motion` / `data-avatar-body-color` hooks and, since **#3283**, the additive `onRenderStatusChange` report the consumer turns into the `data-avatar-anim` wrapper gate), `AvatarPoster.tsx` (the two-pass poster: an accent-tinted body mask plus the authored-detail raster, filling the exact reserved box before the asset loads and whenever live 3D is unavailable), `avatarClips.ts` (the 23 state ⇄ clip contract — the 12 status states plus the 11 emotions, Spec #3224 — plus the one `resolveAvatarMotion` rule), `avatarAnimationSource.ts` (**#3283** — the ONE whole-element-motion rule: `renderer` iff `render === 'live' && motion === 'play'`, else `css`, surfaced as the `data-avatar-anim` consumer-wrapper attribute; the wrapper keyframes are GATED on it, never deleted), `avatarMotionProbe.ts` (**#3283** — the shipped, allocation-free per-frame motion probe: a 600-slot pre-allocated ring written by the renderer and read in the running webview as `window.__fredoAvatarMotionProbe`; no build-mode guard, no `getComputedStyle`, no layout read), `doomClips.ts` (the PARALLEL six-clip Doom performance contract + the module-scoped weapon cursor), `doomPerformance.ts` (the module-scoped Doom state machine: `idle ⇄ entering ⇄ holding ⇄ flourishing → exiting`, one `desiredEngaged` mirror + `settle()` on every one-shot completion, the deterministic flourish, suspension and reduced motion), `avatarAsset.ts` (the module-cached GLB/poster loader — a real file, never inlined), `three/` (`avatarRenderer.ts` the imperative renderer + the test-only factory seam + the parallel `setDoomPerformance` channel, `avatarPalette.ts` the live accent/detail tint resolver, `avatarCapability.ts` the WebGL2 probe that never calls `getContext` on a WebGL-less host, `avatarFraming.ts` the frozen orthographic framing fractions), `useAvatarRenderer.ts` (renderer create/update/dispose + the palette bridge + the Doom store bridge), `fredoAvatarSizes.ts` (`AVATAR_SM`/`AVATAR_MD`; the aspect is a frozen literal), `fredoAvatarStates.ts` (the single-source status vocabulary), `fredoAvatarResolver.ts` (the one pure display-state resolver), `fredoIdleBeats.ts` (Spec **#3286** — the idle-beat declaration: the 16-member `FREDO_IDLE_POOL`, the per-state `FREDO_IDLE_BEAT_HOLD_MS` hold derived from each authored clip, and the pure seeded `selectIdleBeat` selector), `qaAvatarFlowLever.ts` (the DEV-only QA levers — the flow override plus, since **#3286**, the reduced-motion and Doom-cadence overrides; inert in a production build), `fredoAvatarIdle.css` (the shared consumer-wrapper idle bob + accent glow + per-status motion, reused by both surfaces and GATED on `data-avatar-anim='css'` since **#3283** — on the 3D renderer path these keyframes do not run at all, they are the poster / still / reduced-motion presentation's only animator; `prefers-reduced-motion` suppresses it), and `apps/ui/src/shared/hooks/useFredoRestingCadence.ts` (the shared resting-cadence hook driving the varied idle-pool beat). The launcher renders the same component at `sm` (80×80) and applies the same wrapper motion on its own wrapper (`.fredo-avatar-idle`) — one consistent, alive mascot across both surfaces (#2852). Since **#3210** the hand-authored SVG avatar is **DELETED** (one render path): the character is the shipped GLB rendered through the injected renderer on a single lazily-created WebGL2 context (30 fps cap, paused while hidden, disposed on unmount), the body family is tinted live from `--accent-primary` (the expression tone derives as the `--accent-strong` 55/45 sRGB mix in JS) while wardrobe/brass/FX keep their authored colours, and the committed two-pass poster fills the exact reserved footprint before load and whenever live 3D is unavailable (a lost context degrades to the poster, never a blank seat). The state union is single-sourced and resolved through one pure seam; since **#2918** the companion feeds a model-declared reply status into it (`resolveReplyStatus`, default `happy`, asserted only at the reply settle — see the In-Process Companion Engine section).
- **States (#2854, extended #3210)**: idle (the resting clip — the poster's pose), talk (the speaking clip; the mouth only animates while the reply streams, otherwise its first frame is held — also the ambient-message base state), teleport-out (the dissolve clip, normalised into the 800 ms window since Spec **#3465** (`TELEPORT_OUT_MS`), then the box is empty), teleport-in (the arrival clip, 800 ms (`TELEPORT_IN_MS`); reduced motion keeps the shipped still frame + opacity-only fades at the same 800 ms), **thinking** (while an LLM response is pending), **joking** (while a joke streams), **happy** (joke completion, a Tic-Tac-Toe terminal outcome, or a launcher tile open), **playful** (a pool-drawn resting beat — since **#3286** `useFredoRestingCadence` draws each ≈12 s beat from the 16-member `FREDO_IDLE_POOL` and holds it for that state's authored clip length (`FREDO_IDLE_BEAT_HOLD_MS`, 1.333 s today), replacing the retired flat ≈1.8 s `playful` beat), **listening** (while voice capture is live), **working** (while a skill/tool executes; a bounded ≈900 ms beat so it is observably rendered), **error** (a failed reply or a non-success skill settle), and **greeting** (a bounded ≈1.5 s welcome beat, after which the same ambient message falls through to the base `talk` clip). Since **#3210** each resolved state renders the **same-named authored clip** on the character (12 then; the vocabulary is **23** since **#3224** — the 12 status states plus the 11 emotions `uwu`/`love`/`sad`/`surprised`/`sleepy`/`skeptical`/`confused`/`silly`/`squint`/`angry`/`funny`; `AvatarClipName` = `FredoAvatarState`), the clip is surfaced as `data-avatar-clip`; the deleted flat expression overlay no longer exists. **Whole-element motion has exactly ONE owner at a time (Spec #3283):** on the 3D path the renderer's mixer owns it and the consumer-wrapper keyframes are gated off (`data-avatar-anim="renderer"`), while the poster / still / reduced-motion presentations keep the shipped wrapper keyframes unchanged (`data-avatar-anim="css"`) — a state change no longer remounts the wrapper, so it never re-presents the poster, never re-creates the mixer and never restarts a running keyframe. Each transient status returns to rest (a 15 s watchdog guards LLM-bound states). The companion renders all 23 states (and since **#2918**, widened by **#3224**, the model may select among the **18** model-emittable values — `happy`/`playful`/`joking`/`thinking`/`working`/`listening`/`idle` plus the 11 emotions — for a reply's bounded settle, while any non-member or absent status heals to `happy`); the launcher mascot renders idle/thinking/happy/playful through the same shared vocabulary. While Doom Mode is engaged the avatar's body re-tints to the Doom accent **and** plays the authored armour performance (Spec #3223): `doom-in` → a weapon idle → `doom-out`, cycling shotgun → machine gun → energy sword across consecutive engagements, with `data-avatar-clip` as the one phase/weapon readout (the armour materials keep their authored colours).
- **Personality**: "friendly robot who loves programming, tells jokes, plays Tic-Tac-Toe"
- **Jokes**: 20 topics (recursion, git, CSS, regex, etc.)
- **Streaming**: Token-by-token accumulation with `<end_of_turn>`/`<start_of_turn>` stripping
- **Cross-window teleport (Spec #3465 — apps-only destination)**: Tauri global `companion-teleport` events broadcast to all webview windows (dev mode — no Tauri host — teleports locally via `startTeleportOut`, guarded `IS_TAURI` branch). **Teleport targets only another application window** — `terminal`, `doom`, `app-<appId>` or `installed-<id>`, the destination predicate shared by the shipped emitters/listener (`isTeleportDestinationLabel`, the exact TS mirror of the host's `is_teleport_destination_label` in `applications/companion_binding/state.rs`). **The home window (`main`) is NOT a teleport destination**: the emitters/listener are inert for it (Ctrl+right-click at home emits nothing, records no binding and starts no motion; a `toWindow: 'main'` event is ignored by every window — no teleport, no `markAway`, no presence/hosting change), and a direct host invocation naming `main` is refused `homeDestination`, leaving the previous binding byte-identical. Since **#3293 ST-2** a successful teleport also WRITES the recorded target binding (`applications/companion_binding`): the destination window (the one whose identity the payload names) calls `companion_binding_teleport` with its own label and, for an application hosted in the main window, the landing-point application; the host records the `CompanionBinding` (`appId` + `hostingId`), broadcasts `companion-binding:changed`, and every webview mirrors it in `shared/companion/companionBindingStore.ts`. A refused teleport is TYPED (`unknownWindow` / `homeDestination` / `windowClosed` / `windowMinimized` / `teleportInFlight` / `targetNotAddressable`), surfaces ONE sentence from `boundTargetCopy.ts` and leaves the previous binding byte-identical; a lost bound window raises `companion-binding:lost` and clears it. The binding is never persisted and is never touched by presence or the idle auto-return. Returning home is NEVER a teleport: the idle auto-return, remote `companion-presence` show/idle-settle, and a bound window closing (`companion-binding:lost` → `close_overlay`, presence clears) bring Fredo back to the home seat unchanged.
- **Interaction**: Single-click → joke; double-click → Tic-Tac-Toe; Ctrl+right-click → teleport
- **Command-bar chat (#2871)**: while the companion is active (present at the home seat — `isVisible && !isAway`), the launcher command bar doubles as a chat input. The bar's field is **multiline (#2883)**: a query longer than the bar wraps onto additional visible lines inside the field's content box — never under the Enter hint or the collapse/minimize control — growing from its 48 px base height and capped at 108 px (five lines), then scrolling internally; `Shift+Enter` inserts a newline at the caret, while `Enter` keeps exactly the action described here and never inserts a newline. Enter is **smart** (#2882 replaced the exact-full-name rule): a TYPED query is matched as a whole, case-insensitively, against each app's displayed name — a prefix of that name (`set` → Settings) or a whole word / contiguous run of whole words inside it (`Miss`, `monitor` → Mission Monitor) — and a match launches that app **regardless of the companion's state** (present, away, off, or replying), the top-ranked (earliest matching) rendered result winning an ambiguity; any other query is sent to the companion LLM as a **single-shot** message (no transcript/memory) and the streamed reply renders in the companion's `SpeechBubble` **reply surface (#2883)** — a two-tier card: today's **240×120** base tier while the text fits, growing with the arriving reply up to `min(560, available)` wide × `clamp(120, contentHeight, available)` tall and re-evaluated as content arrives (never a fixed box showing only the opening lines). It is placed inside the launcher-measured band (`above` the seat by default, else beside it) so it stays entirely within the window and intersects neither the command bar nor its field. Since **#2886** it also never intersects **Fredo's avatar footprint** or the **app tiles**: the placement is derived in viewport px from the **measured avatar rect** (the `.fredo-companion-avatar` wrapper box — 160×160 at the Home seat since #3284, 80×80 (1:1) at the away overlay since #3465; never the bubble-only `fredo-companion-surface` wrapper, whose in-flow height is 0) plus the band (`barrierTop` = the lower of the command-bar box top and the `#fredo-launcher-grid` resting top, so the tiles are covered by the same barrier), it keeps a bound **`REPLY_AVATAR_CLEARANCE` = 14 px** strip on the placement axis with the **facing edge pinned** at `footprint ± 14` (growth is one-directional and the separation is constant at every size), it ranks `above > right > left` at the seat (`below` is the away overlay's last resort only) **rejecting** any candidate that would intersect the footprint, break the clearance or leave the region, and when no candidate is viable it degrades to the reduced extent + the #2883 scroller (`scrollable`, height first then width — never the separation, floored at `REPLY_MIN_USABLE_W` 160 × `REPLY_MIN_USABLE_H` 48) rather than covering him; `data-reply-placement` exposes the chosen side next to `data-reply-tier`/`data-reply-kind`. The launcher keeps the app tiles mounted and hit-testable for the whole time a message surface is displayed — sending a bar message no longer unmounts the grid — so the tiles stay visible and clickable while a reply, welcome or joke is read. The **away overlay** (`CompanionEntity surface="overlay"`, rendered by `main.tsx` outside `LauncherShell`) is the **stacked Calm Column** (Spec **#3465**): the response bubble sits **above** the 80×80 (1:1) avatar and the clean teleported composer sits **below** it (only the text input, Send, Close and — while an order is in flight — the order ticker; it renders no `for <app>` target chip, no `bound to <app>` badge, no `Point at an area` region toggle and no context/claim row, and its placement rank is `below > above > right > left` with `data-composer-placement="below"` and the ≥14 px facing clearance), and it ranks the same reply candidates against the same measured footprint plus the launcher region published through the module-scoped `companionGeometry` registry (the #2870 ST-2c cross-subtree pattern), so a teleported Fredo is never covered and the bar/tiles stay clear there too. A reply longer than the largest surface that fits stops at the cap and scrolls internally — the whole answer stays reachable, with a labelled **Newest** control to return to the newest text when the reader has scrolled back (the reading position otherwise holds as new tokens arrive). A reply being read does not auto-dismiss: the pointer over the surface or keyboard focus inside it cancels a countdown that had already started, and the reply clears only after the pointer/focus leaves (a 2000 ms grace); while protected it also suppresses the companion's idle auto-return. Short content is untouched — a one-line query keeps the 48 px field with no scrollbar and a reply that fits keeps the 240×120 base tier. There is no fragment matching: `Missing all the time` is sent, never launched, and the non-empty non-match `openSelected()` fall-through is retired. The hint chip is label-driven (`showHint = Boolean(hintLabel)`, the `chatAvailable` gate retired) and names Enter's action in every state — open the matched app, send to Fredo, `no match`, or the busy `Fredo is replying…` — derived from the same decision function the handler consumes. The bar shows a busy state (`aria-busy`, read-only input, `Fredo is replying…` hint) for the whole stream, and Enter never starts a second stream (a typed app match still opens its app while a reply is streaming). Dispatch goes through the per-window `CompanionEntity` registry (`askActiveCompanion`), reusing the entity's shared generation core and single-in-flight/stale-token guard; `llm-error` is routed through a typed `onError` channel and mapped to a readable sentence (never the raw backend string). A bar message uses a general chat persona; the single-click joke path keeps its joke persona. With the companion OFF or away, the bar is filter/launch only. Reduced motion keeps the streaming cursor static.
- **Hold-to-dictate into the bar — one speech path, model audio (local transcription removed in #2914; #2882 superseded the #2878 two-surface routing)**: capture is reachable ONLY from the launcher bar: **Ctrl+Space brings the bar to the front and focuses its search field — nothing else** (it never starts or stops a session and never closes the bar; the #2823 non-launcher-text-control pass-through carve-out is retained), and **holding Space in the focused, EMPTY search bar** starts a `launcher`-origin capture after a bounded 200 ms hold. **SCOPE NOTE (Spec #3243):** this bullet describes the LAUNCHER BAR's gesture only. The companion's order field has its own, FIELD-SCOPED hold-Space gesture (`shared/order/orderGesture.ts`) that delegates every precedence decision to this one's shipped pure functions (`launcherSpaceHold.ts`) and adds only the field's own target predicate and its field-blur cancel — it adds no `document`/`window` listener and is **not a fourth platform chord** (the three chords elsewhere in this document are unchanged). Listening runs only while Space is held, and the bar cue — the `Listening` chip and `Listening…` placeholder plus a polite text announcement — is honest: it appears ONLY while capture is genuinely live, so it indicates the capture for its whole duration and never claims to be listening before it is. A sub-threshold tap writes exactly one ordinary space and never opens the microphone — as does any Space in a non-empty query, or a hold with voice input disabled (no capture, no error). There is exactly ONE speech path: on release (or Stop) the session commits the captured clip and the launcher delivers it **exactly once** to the in-process companion engine as that turn's `input_audio` content part — encoded through `mtmd`, **no transcript of the user's audio is produced or shown** — and the model's reply streams into the companion conversation like a typed message. Capture stays bounded by `MAX_AUDIO_CLIP_MS` (~30 s): reaching the bound auto-stops capture, surfaces a visible notice, and keeps the **entire** clip (`at_limit: true`, `truncated: false`). Cancel (Escape or the bar's cancel control) discards the capture and never dispatches; a session that never went live restores the pre-session text once and never dispatches. The companion-origin capture path is retired with `CompanionListeningBubble`; the bar cue alone indicates capture. The path is opt-in, all-local (loopback only, no egress), and visibly indicated for its whole duration; capture is announced on a polite live region and cued by text, never colour or animation alone.
- **Reply-resilient composing + send disposition (#2892)**: the launcher command bar stays editable WHILE a reply bubble is on screen (streaming or complete) — no reply state sets the field read-only — and the "Fredo is replying…" status (placeholder, `aria-busy`, accent dot, Enter hint) is truthful: it keys on the companion's actual generation (`replyInFlight`), not on the read/hold flag, and it clears at every settle even with the pointer resting on the bubble. Hover/focus on the bubble changes ONLY its hold-open window; the read-held reply still suppresses idle auto-return (the `isInUse` predicate is unchanged). A send while a reply is in flight is never dropped: it is accepted (the bar clears only on an accepted outcome) and, per the **Settings → Companion** disposition (`Fredo_companion_send_during_reply`, default `queue`, or `interrupt`), it either queues FIFO — shown as `Queued — waiting for Fredo…` and auto-dispatched exactly once when the in-flight reply settles — or supersedes the in-flight generation (a logical supersession: the stale callbacks and pending hold timers are invalidated). The reply bubble's leave grace is configurable (`Fredo_companion_reply_leave_grace_ms`, default 2000 ms, clamp 0–60000 ms; the control is shown in seconds), with the shipped hold-open rules otherwise unchanged.
- **Companion app-open skill (#2893)**: the launcher ask path (typed or dictated) is skill-aware — the registered `open_app` skill is offered to the model, and when it selects it the app opens the named application with the deterministic reply committed first and the open dispatched after a bounded beat (`APP_OPEN_REPLY_BEAT_MS`). The visible reply is deterministic copy (`Opening <App Name>`; unknown ⇒ `I couldn't find "<name>"`; ambiguous ⇒ asks which; failure ⇒ `I couldn't open <name>…`); unknown/ambiguous open nothing, and non-app-open messages keep exactly today's chat behaviour (zero spurious opens). Identity resolution is a single frontend rule (application `id` or display name, the launcher's whole-query matcher) shared by the CLI and companion paths; execution goes through `fredo open-app`.
- **Model-audio app control (#2903, revises #2897)**: the model-audio turn is skill-aware on the SAME shared app-control path as typed input. The audio request offers the identical companion-skill registry (`open_app` plus `close_app`) as OpenAI-style `tools` (`tool_choice: auto`, `parallel_tool_calls: false`) through one shared request renderer, the audio adapter carries the validated `llm-skill-call` over the additive `onSkillCall` channel, and the ONE shared hook (`useAppOpenRequests`) executes it — open through `fredo open-app`, close through the window store's `closeWindow` (guarded by an open-check) — then settles the deterministic reply. The typed and model-audio paths share the same registry and hook, so app-control coverage and outcomes are identical across both (parity by construction); the model never claims an action it did not perform — the deterministic reply replaces any streamed prose, a skill-pending generation never settles on a raw prose claim, and an unsupported/unrecognized name performs zero actions and says so.
- **Companion turn offer (Spec #3152; widened to four by Spec #3243) — four STATIC skills, no per-application command path.**
  The companion turn is offered exactly `open_app` / `close_app` / `doom_mode` / `order`, produced by the
  **zero-argument** `companion_skill_registry()` (`applications/llm_server/status.rs`) from
  `SkillRegistry::with_order_support()` — `open_app`, `close_app` and `doom_mode` are registered by the
  SAME constructors that shipped them, so their names, order, descriptions and parameter schemas are
  byte-identical to the pre-#3243 baseline; `order` is registered AFTER the three. The registry is rebuilt
  FRESH on every model turn and is **handle-free**: nothing is generated, no application publishes a
  command catalogue, and no application-specific skill is offered or resolved. `open_app` takes an
  `app` name, `close_app` takes an `app` name, `doom_mode` takes `action: "enter" | "exit"`, and `order`
  takes `action` (the application's declared action id) plus an optional `arguments` object — its schema
  declares **exactly those two properties and no confirmation-shaped one**, so there is no argument a
  model could fill to authorise its own action. The validated `llm-skill-call` is what the frontend acts
  on; an unknown, ambiguous or malformed selection performs no action and says so. Adding an application
  cannot add a companion skill. The bound app's **declared action catalogue now arrives in the turn
  context** as an additional `system` message (Spec #3466 — described under the turn-context bullets
  above), while the `order` offer schema above is **unchanged**: still exactly `action` plus `arguments`
  and no confirmation-shaped property.
- **The order loop (Spec #3243) — a placed order is one action, gated, undoable, and spoken.**
  A *placement* is the instruction composer open over a RESOLVED app target (not a new windowing
  concept: teleport stays the only relocation). It mints a **fresh identity** per placement in the
  module-scoped placement store (`shared/placement/placementStore.ts`), carried on every turn's
  `companion.injection` receipt as the REQUIRED `placementId` (`''` when unplaced) — so two placements of
  the same app are provably two placements and nothing is recalled across them; the store is transient
  (never persisted) and holds no transcript. **A MOVE re-scopes the placement in place** — a resolved-target
  change while the composer stays open updates the placement's app and RETAINS its `placementId` /
  `startedAtSeq` (`rescopePlacement`), because a move does not end a placement: the in-flight order's record
  stays readable (keyed on that identity, `shared/order/orderFlight.ts`) and keeps naming the app resolved at
  submit, while the NEXT order targets the new app; only a leave-then-reopen mints a new identity. The
  confirmation carries the app name it was published for, so the dialog and both of its controls name that
  app even if the flight goes away mid-choice. The placed app DECLARES its order surface
  (`shared/order/orderActions.ts`) and REGISTERS it on its own mount — Wireframe's shell
  calls `registerWireframeOrderSurface()` in a mount effect and disposes it in the
  cleanup, so the registry an order is classified against holds a live surface only while
  the app that owns it is mounted (a declaration with no call site leaves the registry
  empty and every order `unknown`); the receipt carries `orderActionCount` + `orderSurfaceDigest` (the
  derived empty-table digest when the app declares none) **and** the REQUIRED `orderSurfaceScope`
  (`'host' | 'otherWebview'`), so the count is readable: it is a run-derived reading of THIS webview's
  registry, and a `0` beside `otherWebview` means the target renders in its own installed-app webview,
  where its declarations are not visible from here — never "this app exposes no actions" (FINDING
  #3245-1, corrected together with the receipt that makes it true). The declared surface is read by the
  receipt's OWN builder (`buildCompanionInjectionFacts`), not passed in by a call site, so a turn cannot
  lose that fact by forgetting; `orderSurfaceScope` derives from registry presence — `orderSurfaceScopeFor`
  returns `host` when `readOrderSurface(appId)` is non-null, with the app's ORIGIN as the unregistered
  fallback (`otherWebview` only for an installed-origin app whose declarations are not registered in
  this webview) — never from the count it qualifies. Every app-targeted turn also carries the REQUIRED `regionScope` (`'app' | 'region'`) and —
  for a region turn only — the PHYSICAL `regionRect` (absent key for a whole-app turn), so the receipt
  distinguishes a region turn from its typed equivalent while their `OrderInvocation` identity stays
  equal. The classification is stated as DATA in
  `shared/order/orderClassification.ts`: `ORDER_CLASSIFICATION_MODEL` carries exactly one row per member
  of the closed `read | changing | destructive | unknown` vocabulary (`ORDER_RISK_CLASSES`, still the ONE
  runtime enumeration) and binds the acceptance wording to the product's class name — `read` IS the
  **benign** class (`term: 'benign'`), so benign / changing / destructive meet in one enumerable place
  instead of in prose — and the per-action table is DERIVED through `classifyOrderAction`
  (`orderClassificationTable()`), never transcribed, so a row cannot disagree with the gate.
  `classifyOrder` still **fails closed** — an unknown app, an unknown action id or an unreadable
  declaration classifies `unknown`, never defaulted to `read` — but `unknown` is a VERDICT, never a
  declaration: registration REFUSES an action that declares it, and `classifyOrderAction` returns the
  frozen fail-closed value for one that bypassed registration. A verdict is then ANSWERED before it can
  be refused: `resolveOrderDecision()` (pure — it executes nothing, mints nothing, consumes nothing)
  **ASKS** when the app is placed, declares actions, and the selected id is simply not one of them — the
  question is composed by `orderAskWhichActionReply()` from the app's OWN declared labels (at most three,
  then `(and N more)`), pushed once as an `ambiguous` reply and carried as the ticker row's text under
  `data-order-state="needs-clarification"` (the sixth state, appended after the shipped five) — and the
  unanswerable cases (no placement, an app declaring no actions, a declaration that cannot be classified)
  still REFUSE in the shipped copy, because a question with no answerable options is worse than the
  refusal. **Totality is asserted, not intended:** `readOrderCoverage()` / `assertOrderCoverageTotal()`
  require every declared action across the registry to classify to a non-`unknown` class AND every
  declared id to have its executor, and every executor its declaration — one direction alone would report
  `4 of 4` while a NEW action still had no mechanism behind it. A `changing` or `destructive`
  invocation executes only against an **unconsumed, fingerprint-matching user-minted
  grant** (`shared/order/confirmGate.ts`) consumed once by the confirmation control's own user event —
  structurally, the model has no channel to mint one — and an undoable change registers exactly one undo
  record whose closure is the APP's own inverse (no second history). **The unit is the RUN, and it
  REPLACES the turn funnel (Spec #3433).** The dispatcher accumulates a generation's `order` selections in
  arrival order (`useOrderSkillDispatch`), materialises them as ONE ordered run when the turn closes on
  the shipped `llm-done`/`llm-error` terminal events (no second timer), gates the run ONCE on its own
  `OrderInvocation`-shaped datum (`run.gateInvocation` — the reserved blank action-id lane, so no
  single-action grant can authorise a run) and never per step, then executes the steps IN ORDER. The
  retired funnel's displacement arbitration is gone deliberately: a run's ordered steps are ALL admitted,
  so "one thing at a time" would refuse a lawful second step; what replaces it is the one-gate-per-run
  property — the gate is consulted exactly once per run, which is what the arbitration stood in for. The
  first step that neither `performed` nor `unchanged` HALTS the run (`failed` or `refused`): every LATER
  step is recorded `not-run` (never omitted) and the ONE settle sentence names the halt. A step
  classifying `unknown` still dominates — a `refused-unknown` run opens no dialog, runs nothing, and
  records every step `not-run` under the run's own verdict, so a failed lookup can never become a blind
  act. A run carries at most `ORDER_RUN_MAX_STEPS` = 8 steps; an over-long, unrenderable or empty run is
  refused by name rather than narrowed to a renderable subset. Wireframe's declared order surface now
  exposes the app's real editing capabilities — extended from the original four-action demo to **14**
  classified, executor-paired actions (`wireframe.selection.describe`, `wireframe.document.describe`,
  `wireframe.document.compose`, `wireframe.element.add`, `wireframe.element.update`,
  `wireframe.element.fill`, `wireframe.element.duplicate`, `wireframe.element.delete`,
  `wireframe.element.toggleLock`, `wireframe.element.reorder`, `wireframe.group.create`,
  `wireframe.group.ungroup`, `wireframe.page.setPreset`, `wireframe.document.new`) [NEW] — and
  `wireframe.document.compose` (label `Compose layout`, risk `changing`, undoable) is the path for a
  build of more than eight elements: ONE confirmed, gated step (the same one-gate confirmation as
  every changing step) that commits the whole composed set as ONE entry in the app's own stale-safe
  wireframe history, inside the unchanged `ORDER_RUN_MAX_STEPS` = 8 bound [NEW]. A one-selection `dispatchOrderSelection`
  with no turn open is its own ONE-step run — the shipped single order (the same sentence, gate and
  executor) — and emits no refusal. The run datum, its identity and its total renderability live in
  `shared/order/orderRun.ts`; the per-attempt record rides the turn's flight (`shared/order/orderFlight.ts`
  `run`), placement-scoped and single-run. The outcome is rendered from the one
  copy source `shared/order/orderReply.ts` and spoken through `shared/companion/companionSpeech.ts` (one
  utterance at a time; a host with no voice records `claimed: false` and the sentence routes to the
  polite region instead). The order field's **hold-Space gesture** is FIELD-SCOPED: it delegates every
  precedence decision to the shipped `launcherSpaceHold` pure functions
  (`resolveOrderHoldKeyDown` / `resolveOrderHoldKeyUp` / `orderSpaceWriteForVerdict`), adds only the
  field's own target predicate and the field-blur cancel, adds **no** `document`/`window` listener, and
  is **not a fourth platform chord** — the three chords are unchanged.

- **The agent-bridge facade (Spec #3466) — one in-webview observation and act surface over the same
  order loop.** `shared/app-agent/agentBridge.ts` exposes ONE bound application through the
  ui-sdk-style facade `agentBridgeFor(appId, options?)` → `{ snapshot(), query(request), act(steps) }`,
  built on top of the existing `shared/app-agent` seam and the `shared/order` action layer. `snapshot()`
  returns the bound app's observation `{ appId, components, catalogue, observeOnly }` (or `null` — the
  shipped typed gap — when this webview holds no app source for the id), and `query()` answers the
  typed reads `catalogue`, `components`, `grounding` and `act-allowed`; `snapshot()` and `query()`
  change nothing. `act(steps)` converts each `{ actionId, args }` step to the shipped selection shape
  and delegates to the ONE shipped dispatcher and gate — `dispatchOrderSelections` → `buildOrderRun` →
  `resolveOrderConfirmation` → `executeOrderRun` — so the order safety gate is unchanged: closed risk
  classification (with `unknown` failing closed), the user-minted confirmation for
  `changing`/`destructive`, stale-safe undo, and the run identity/fingerprint; every step goes through
  that shipped path. **Observe-only** (`AgentBridgeOptions.observeOnly`, else the Vite build flag
  `VITE_FREDO_AGENT_BRIDGE_OBSERVE_ONLY=1`) keeps `snapshot()`/`query()` permitted while refusing
  **every** `act(steps)` call — for any step risk, `read` included — as the dispatcher's FIRST check,
  before classification, any grant-store contact, any confirmation dialog and any executor, with the
  visible typed refusal `orderObserveOnlyRefusedReply(appName)`. **Hidden/secret** component entries
  (an `agentComponents()` entry declaring `hidden: true` or `secret: true`) are excluded from snapshots
  and observations (`readAppSnapshot`, `snapshot()`, `query({ kind: 'components' })` and the
  screen-context snapshot leg), while an unflagged entry serializes byte-identically. Change delivery:
  a bridge run is stamped `source: 'agent'`, and for each performed step the registered surface's
  optional `FredoOrderSurface.onChange` receives one frozen `AgentChangeEvent` (`source: 'agent'`,
  `appId`, `actionId`, `label`, `args`, `runFingerprint`, `outcome: 'performed'`); a throwing listener
  is caught and never faults the run, and a `source: 'user'` run emits no event. The facade is
  in-webview TypeScript with no new Rust command, IPC surface or wire change; `@ui-sdk/*` stays
  imported only by `shared/app-agent/index.ts` (SDK pin unchanged).

- **Terminal orders (Specs #3295, #3421) — a second declared surface: the first `destructive` one addressed to a SESSION, and its bounded, attributed `read`.**
  The companion can type a confirmed payload into the PTY of the terminal session the user has bound Fredo
  to (#3293), and type nothing anywhere else; it can also **read** that session's recent output (#3421).
  **The surface declares two actions, and the declarations are the population:** `terminal.run_command`
  (`risk: 'destructive'`, `undoable: false`, with its `consequence`) and `terminal.read_output`
  (`risk: 'read'`, `undoable: false`, and **no** `consequence` — registration refuses a read that declares
  one), both in `shared/order/terminalOrderSurface.ts`, both registered from the terminal's own mount by
  `registerTerminalOrderSurface()` — the same one-mount/one-disposer shape as Wireframe — with the executor
  census keyed by the explicit `TerminalOrderActionId` union, so a declaration without its executor is a
  **compile** error and the registry-wide coverage totality (`readOrderCoverage()` /
  `assertOrderCoverageTotal()`) covers it in both directions.
  **The target is the bound session, never the focused window:** `applications/terminal/`
  `boundSession.ts` publishes the terminal's selection into a module-scoped registry (the companion's tree
  runs in a different React tree) and resolves exactly the shipped four absence states
  (`present` / `unestablished` / `unreachable` / `absent`), with `sessionId: ''` for every non-present one.
  **The publisher reconciles, because the resolver may not:** the resolver's contract forbids it calling
  `list_terminal_sessions`, so `TerminalWindow` publishes only a session whose `status === 'running'` (a
  persisted record, a closed session and a client-only `pending-` id all publish `null`) and the resolver
  adds the belt that a blank id is `absent` — a `present` state can therefore never carry `''`, even if a
  registry entry goes stale between publish and resolve. **The write is verbatim by construction:** the
  executor writes `args.text` plus **only** `TERMINAL_SUBMIT_SEQUENCE` (`'\r'`), never re-reads model input,
  and the confirmation's payload disclosure is derived from that same `args.text`, so displayed and written
  cannot be two values — and because the payload is a fingerprint argument, a one-character change is a
  different invocation with no grant. The executor contract gained **one** arm —
  `{ status: 'pending'; settle(): Promise<SettledOrderOutcome> }` — because the shipped outcome was
  synchronous when its only instance was in-process while a PTY write is async IPC: the dispatcher keeps the
  flight in its running state, awaits `settle()` inside an async IIFE with a `.catch`, then settles and
  pushes the ONE reply; `settle()` may not itself return `pending`. **The record is durable and outlives the
  window:** `applications/terminal/orderAudit.ts` writes through the shipped application store
  (`feature_terminal_order_runs`) — no new command, permission or capability — where the **returned count is
  the fact** (the frontend wrapper swallows every error and returns `0`; the Rust insert returns
  `rows_affected` under `ON CONFLICT DO NOTHING`), so any count other than exactly 1 refuses
  `audit-unavailable` and writes **zero bytes**. Ordering is insert `pending` → PTY write → atomic UPDATE,
  so a crash leaves a truthful `pending` row; the write and the record are deliberately **not** one
  transaction, and that limit is disclosed rather than asserted away. The order record itself lives in
  `shared/components/companion/OrderTicker.tsx` and is mounted in the **seat** as a sibling of the
  `aria-hidden` reply wrapper — portalled to `document.body` and positioned fixed from the avatar's measured
  `avatarRect`, with the contract `max(frameZ) < ORDER_TICKER_SEAT_Z (1300) < dialogZ`, because a maximised
  in-window app frame otherwise paints over it (the same stacking class the confirmation dialog carries). A
  terminal the user has moved to its **own** window is a typed `unreachable` refusal, because the order
  dispatcher does not exist in that webview.

  **The read (`terminal.read_output`) is bounded, attributed and honest about what it clipped (#3421).** It
  returns at most the last **`TERMINAL_READ_TAIL_BOUND_BYTES` = 1024 raw buffer bytes** of the bound session
  — 1/256 of that session's 256 KiB retained buffer (`OUTPUT_BUFFER_CAP`) — enforced in the executor, so
  `get_pty_buffer` still returns the whole buffer and the bound is the DECLARATION's, never a choice the
  model can make. The result is **attributed** to the session the bytes came from (`sessionId` in both the
  facts and the sentence, never the app id), and the two counts are **raw buffer bytes**
  (`returnedBytes` / `retainedBytes`), so "1024 bytes returned" beside a shorter rendered string is not a
  contradiction. A clipped read is **marked as such**, and the attribution plus the clipping disclosure are
  the sentence's FIRST segment (`Read the last 1024 of 2048 bytes of session … - the beginning was clipped.`)
  **preceding the tail**, which follows after one newline — because the order ticker paints exactly one
  clamped row, anything placed after the tail would be invisible there. The tail itself is normalised
  (escape sequences stripped, `\r\n` and lone `\r` rendered `\n`) and is the buffer's **most recent** bytes,
  never its first. A zero-byte buffer is a **finding** with its own sentence (`Read 0 bytes of session … -
  there is no output in it yet.`), and a session that cannot be read — a rejected `get_pty_buffer`, the
  shipped command's one error — settles the typed `unreadable` outcome, never an empty result that reads as
  "no output". Because a `read` is granted **without a confirmation** (`confirmGate.ts`: `read ⇒ granted`,
  the grant store neither consulted nor consumed), the read never prompts; it also writes **no**
  `feature_terminal_order_runs` row, so that table keeps meaning "runs of `terminal.run_command`" and its
  `action_id` column can still only ever hold the write's id. Its three dispatch sites — the bound-target
  key, the terminal executor adapter and the `performed` settle — handle the read in the same change that
  declares it.

- **The installed order-action DECLARATION and the two-tier census (Spec #3291, slice 1 — declaration & reach; the act leg lands in #3433).**
  A third-party app now declares its order actions in its **own package manifest**
  (`manifestVersion: 2`, `capabilities.orderActions`) rather than in the host's registry: the host
  validates every row at install against the ONE declarability rule
  (`applications/installed_apps/order_actions.rs`), reads the declaration **per call** with no cache,
  and carries it on the existing installed-agent reply's `orders` key (absent when nothing is
  declared — never `null`/`[]`; present even when the snapshot leg failed, because a closed window can
  still declare). The frontend registers it through the **same** shipped registry and executor census
  (`registerInstalledOrderSurface` in `shared/order/orderClassification.ts`, **called** from
  `shared/app-agent/index.ts` — no second registry), so `readOrderCoverage()` now reports both tiers:
  the built-in population and — via `readInstalledOrderPopulation()` — the installed one, with an
  explicit `installedPopulation: 'observed' | 'not-observed'` marker (an unobserved read is never a
  `0`) and `installedFailures` for a failed read. The exempt-surface **datum** is declared, not
  inferred: **Doom (decided) + the launcher (proposed)** for this component-action path; the
  **terminal is NOT exempt** — it is a declared, classified, gated surface whose two actions are
  inside the census and the shipped gate (the read-contract exemption set `{ Doom, terminal,
  launcher }` above is a different contract and is unchanged). The census fails closed on an
  unclassified reachable action, an executor with no declaration and a declaration with no executor
  (`assertOrderCoverageTotal()`), and the slice ships two committed instruments: a host **absence
  sweep** over the Vite root (exactly one order-dispatch entry, 0 additional, with
  zero-scan/planted-token/cardinality controls) and the installed-tier capability pin
  re-executed (re-cut by Spec #3502 to the named companion-host set). **The act leg's census value is now a REAL executor descriptor (Spec #3433).** Where
  #3291 paired each declaration with a frozen pairing datum that said no mechanism existed,
  `installedOrderExecutorFor(record)` derives an `InstalledOrderExecutorDescriptor` —
  `kind: 'installed-host-instruction'`, the declaration's `actionId`, and `mode: 'invoke' | 'local'`
  (`invoke` IFF the row declares a `hostAction`, `local` otherwise) — and that descriptor is the id's
  census value. It names a real route rather than a schedule: the host's run carrier
  (`runInstalledOrderSteps` → a `steps` request on the one installed-agent event pair, with `outcomes` +
  `snapshotBound` in the reply). `assertOrderCoverageTotal()` stays FAILABLE — it throws for a declaration
  with no descriptor and for a descriptor with no declaration — so the pairing is no longer a tautology,
  and the built-in census is untouched. The declarations reach that registry through the ONE population
  wire, `shared/app-agent/useInstalledOrderPopulation.ts`, mounted in TWO production places — the home
  dashboard (`Home.tsx`, beside the dispatcher) and the installed host route (`InstalledAppHost.tsx`,
  whose window can dispatch an installed-target order, so the host window registers the declared surface
  on mount, Spec #3564 ST-8): it refreshes the installed-app store and re-reads the declared population
  on mount and on any install/remove/disable, so a cold boot registers the surfaces without a manual
  re-read.

- **The tscircuit editor's companion control — the first third-party app with a declared order surface and an app mode (Spec #3507, Slice 1: the read surface; Spec #3581: the editing surface and the bounded `code` disclosure; Spec #3584: the offline export substrate; Spec #3587: the declared export action and its handler arm).**
  The shipped tscircuit editor package (`third-party-apps/tscircuit-editor/`, appId
  `tscircuit-editor`, `manifestVersion: 4`) declares **seven** order actions in its own
  `capabilities.orderActions` — the two Slice 1 read rows, the four editing rows added by
  Spec #3581, and the seventh export row added by Spec #3587, in that declaration order, every
  row **app-local** (none carries a `hostAction`, so
  `installedOrderExecutorFor` derives `mode: "local"`): `tscircuit.design.read` (label
  `Read the design`) and `tscircuit.preview.run` (label `Run preview`), both `risk: "read"`,
  `undoable: false`, `args: []`, preserved unchanged; then `tscircuit.design.create` (label
  `Create design`, `risk: "changing"`, `undoable: true`, args `name` optional and `code` optional),
  `tscircuit.code.edit` (label `Edit circuit code`, `risk: "changing"`, `undoable: true`, args
  `code` required), `tscircuit.design.save` (label `Save design`, `risk: "changing"`, `undoable:
  false`, args `name` optional, consequence `Replaces a previously saved copy of this design.`)
  and `tscircuit.design.load` (label `Load design`, `risk: "destructive"`, `undoable: false`, args
  `designId` required, consequence `Replaces the design currently open; unsaved changes are
  lost.`); then the seventh declared row `tscircuit.export.manufacture` (label `Export fabrication
  files`, `risk: "changing"`, `undoable: false`, arg `format` optional — a string argument only,
  the four accepted values being the bridge's contract below — consequence `Writes files locally through the editor's local backend; not removed by undo; local only, no hosted ordering.`,
  and no `hostAction`, so app-local). No other action is declared; a non-`read` action declares a
  `consequence` iff it is not undoable. The offline export substrate Spec #3584 (Slice 2B-1)
  shipped — bridge v3 `exportManufacture`, the local-backend `POST /api/exports/write` route and
  the bundled `circuit-json-to-*` converters (below) — now carries the Spec #3587 declared
  `tscircuit.export.manufacture` row and its `fredo-order-step` handler arm. **Catalogue visibility reads the ONE published declaration
  source per call:** the host validates the seven rows against
  `applications/installed_apps/order_actions.rs` and resolves the declaration per call through
  `addon_source::read_published_declaration` — a registry package's canonical `manifest.json` or an
  addon-folder app's own `<folder>/fredo-app.json`, with the registry winning a shared id and the
  folder declaration pin verified before the declaration is parsed, fail-closed to zero actions on
  any refusal — so **both** install routes carry the seven rows on the installed-agent reply's
  `orders` key. The installed host window (`InstalledAppHost.tsx`, identity
  `installed-tscircuit-editor`) mounts the shipped population
  hook `useInstalledOrderPopulation()`, which registers the declarations through
  `registerInstalledOrderSurface` — so the companion's
  `agentBridgeFor('tscircuit-editor').query({ kind: 'catalogue' })` reads them at `host` scope
  (`orderActionCount: 7`, `orderSurfaceScope: 'host'`) in the same webview. **The app mode is the
  shipped third-party declaration:** the wrapper (`main.js`) sets
  `window.__FREDO_APP_MODE__ = { prompt: TSCIRCUIT_APP_MODE_PROMPT, context: tscircuitAppModeContext }`
  in its framed `fredoapp` document — read fresh by the host-authored reporter on every
  installed-agent report, never cached — and `tscircuitAppModeContext()` builds
  `{ version: 1, appId: 'tscircuit-editor', entries }` from the editor control bridge's live
  state (`design.name` ≤ 128 chars, `design.mainFile` ≤ 256 chars, `design.fileCount`,
  `design.files` ≤ 512 chars and omitted when longer, `design.code` ≤ 4096 UTF-8 bytes on a
  code-point boundary, `design.codeTruncated: 'true'` iff it was cut, `preview.status` in
  `idle | running | rendered | error`, `preview.error` ≤ 512 bytes only when the status is
  `error`, and — added by Spec #3581 — `design.saved` ≤ 512 chars, the comma-joined saved
  designs' ids in ascending order, present as the empty string when the saved list is empty and
  omitted when longer, and `design.savedCount`, the decimal saved-design count), returning `null`
  when the bridge is absent (prompt-only); the prompt is the exact literal within 4096 bytes and
  the serialized context stays within 8192 bytes, and the context reaches the bound turn through
  the shipped `[grounding?, screen-context?, catalogue?, persona, app-mode?, user]` slot order.
  **The editor control bridge is `version: 3` (Spec #3584 adds `exportManufacture`) and carries
  the write/undo half** (`window.__FREDO_TSCIRCUIT_EDITOR__`, added to
  `scripts/tscircuit-app/upstream.patch` and the regenerated bundle):
  `getState()` returns the editor's in-memory `designName`, `files[{path, content}]`,
  `mainFilePath`, `currentFile`, `previewStatus`, `previewError`, `lastRunCode` and
  `hasCircuitJson` plus Spec #3581's `savedDesigns[{designId, name}]` sorted by `designId`
  (refreshed on mount and after save/load through `GET /api/designs/list`), and never throws;
  `runPreview()` triggers the editor's own Run and resolves
  `{ status: 'rendered' | 'error', error }`, bounded by `TSCIRCUIT_PREVIEW_TIMEOUT_MS` = 15000 ms
  (`{ status: 'error', error: 'timeout' }`), and never rejects — no network request.
  `createDesign({ name?, code? })` and `editCode({ code })` apply to the editor's live in-memory
  workspace through the editor's own state and record at most **one** pending undo snapshot (the
  newest bridge change); `undoLastChange()` reverts that change only while the current editor
  state still equals its post-state (a canonical snapshot digest — stale-safe), else clears the
  record and returns `false`, and the editor's own Undo calls `undoLastChange()` first before
  falling back to its native undo; `loadDesign` clears the pending snapshot and `saveDesign`
  leaves it valid, and neither registers an undo record. The backend-backed methods resolve,
  never reject: a missing/non-running backend (`window.__FREDO_INSTALLED__.backend.state !==
  'running'`) or a failed loopback call resolves `{ status: 'failed', detail:
  'backend-unavailable' }`, and a 404 load resolves `{ status: 'failed', detail:
  'design-not-found' }`. **The bridge observes the editor's own run completion:** RunFrame's
  `onRunCompleted({ hasExecutionError, errors })` is wired into the bridge, so an execution error
  records `previewStatus: 'error'` and `previewError` (the first error's message, capped at 512
  UTF-8 bytes) with `hasCircuitJson: false` and settles the pending preview
  `{ status: 'error', error }`; `onRenderFinished` remains the success terminal (`rendered`) and
  `onError` an additional error signal. `runPreview()` therefore resolves `{ status: 'error',
  error }` when the editor's own run reports an execution error, and never rejects. **The handler
  is the wrapper's own `fredo-order-step` listener:** every arm answers exactly once. The two
  read arms are unchanged — `tscircuit.design.read` answers `{ status: 'unchanged' }` (files
  present), `{ status: 'failed', detail: 'no-design' }` (no files) or `{ status: 'refused',
  detail: 'editor-unavailable' }` (no bridge); `tscircuit.preview.run` answers `{ status:
  'performed' }` (rendered), `{ status: 'failed', detail: 'preview-error' }` (execution error) or
  `{ status: 'refused', detail: 'editor-unavailable' }` — and Spec #3581 adds the four editing
  arms, each validating its declared arguments and calling the matching bridge v2 method:
  `tscircuit.design.create` → `createDesign({ name?, code? })`, `tscircuit.code.edit` →
  `editCode({ code })`, `tscircuit.design.save` → `saveDesign({ name? })`, `tscircuit.design.load`
  → `loadDesign({ designId })`; Spec #3587 adds the export arm, `tscircuit.export.manufacture`,
  which validates its declared `format` argument's string type (non-plain-object args or a
  non-string `format` answer `{ status: 'failed', detail: 'invalid-arguments' }` without calling
  the bridge; a string `format` is forwarded) and calls `bridge.exportManufacture({ format? })`
  (`format` passed only when present), answering `{ status: 'performed' }` or `{ status: 'failed',
  detail }`. The closed detail-token set is `no-design`, `preview-error`,
  `invalid-arguments`, `design-not-found`, `backend-unavailable`, `editor-unavailable`,
  `handler-error`, `action_not_declared`, `no-circuit` and `unsupported-format`; invalid arguments answer `{ status: 'failed', detail:
  'invalid-arguments' }` without calling the bridge, a missing bridge or method answers `{ status:
  'refused', detail: 'editor-unavailable' }`, a thrown call answers `{ status: 'failed', detail:
  'handler-error' }`, and any undeclared id (such as `tscircuit.board.fabricate`, which the
  editor does not declare) answers `{ status: 'refused', detail: 'action_not_declared' }`. **Reads run unconfirmed and
  change nothing:** the shipped gate grants a `read` with no confirmation dialog and no grant
  minted or consumed, and neither read action writes a design file or persisted state — while the
  app-mode prompt and context are information, not authority (they add no action, change no risk
  class and mint no confirmation; the prompt carries no `RULE:` line and no declared action id;
  the catalogue remains the sole declared-action list). **Named limitation:** the installed
  carrier's per-step outcome carries only `status` and `detail`, and `applyInstalledOutcomes`
  drops `detail` for a performed/unchanged step, so a read's content does not travel in the
  settle sentence (`Done - <label> in tscircuit Editor`) — it reaches the companion on the
  **next bound turn** through the fresh app-mode context (the provider is invoked per
  installed-agent report). **The saved-design library is the local backend's (Spec #3581,
  `scripts/tscircuit-app/backend`, `std` only, rebuilt and staged as
  `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`):** beside the existing
  routes — under the same loopback bind, bearer-token auth, CORS origin, access-log line and
  `$FREDO_LOCAL_BACKEND_DATA_DIR` write confinement — it serves `POST /api/designs/save`
  (`{ name? }`; omitted uses the working design's current name; a blank name is `400
  invalid_request`; writes the working design's files to `designs/saved/<design_id>.json` where
  `design_id = design_slug(name)` matches `^[a-z0-9][a-z0-9-]*$` and is at most 64 chars,
  overwriting a same-id saved copy; answers `{ design: { design_id, name, updated_at,
  file_count } }`), `GET /api/designs/list` (`{ designs: [{ design_id, name, updated_at,
  file_count }] }` ordered by `design_id` ascending) and `POST /api/designs/load` (`{ design_id
  }`; replaces the working design's files + name from the saved copy, rewrites
  `designs/default.json`, pushes a `FILE_UPDATED` event for every loaded path and returns the
  working design `{ version: 1, id, name, files, updatedAt }`; `400 invalid_request` on a
  missing/invalid id, `404 not_found` when no saved copy exists). A saved copy uses the working
  design's own `designs/default.json` shape, the existing `/api/files/*` flow and the working
  file shape are unchanged, and save/load write only through this local backend under the
  editor's #3504 local-backend consent. **The offline fabrication-export substrate (Spec #3584,
  Slice 2B-1) extends the same bridge and local backend:** bridge v3 adds
  `exportManufacture(args?: { format?: string })` — format `all` (default) | `gerber` | `bom` |
  `pnp`, composing `gerber/<filename>`, `bom.csv` and `pick_and_place.csv` from the retained
  `lastCircuitJson` and resolving `{ status: 'performed', exportId, files }` or
  `{ status: 'failed', detail }` with detail one of `invalid-arguments`, `unsupported-format`,
  `no-circuit`, `backend-unavailable`, `handler-error`, never rejecting — and the local backend
  serves `POST /api/exports/write` behind the same loopback bearer gate: it validates the export
  id and every `files[{ path, content }]` relative POSIX path (containment; all validation
  before any directory creation or write) and writes under
  `$FREDO_LOCAL_BACKEND_DATA_DIR/exports/<designId>/<exportId>/` with `designId =
  design_slug(<working design's current name>)` falling back to `default`. The
  `circuit-json-to-gerber`, `circuit-json-to-bom-csv` and `circuit-json-to-pnp-csv` converters
  are bundled into the editor bundle — exact-pinned dependencies plus
  `src/fredo-export-converters.ts` in `scripts/tscircuit-app/upstream.patch`, installed through
  the shipped `globalThis.tscircuitDynamicImportResolver(name, fallback)` seam so non-converter
  module ids fall through — so the editor's own Fabrication Files flow and the bridge compose
  fabrication files with no `/api/<name>/latest/+esm` or external request. **Named limitation:**
  `exportManufacture`'s caller is the wrapper's `fredo-order-step` export arm (the declared
  `tscircuit.export.manufacture` row, Spec #3587) — the bridge's `{ status: 'performed', exportId,
  files }` result is not carried in the installed outcome, which carries only `status` and
  `detail` (a performed export answers `{ status: 'performed' }`), so `exportId` and `files` are
  observable on disk / in the backend access log rather than in the settle sentence; the editor's
  own Fabrication Files control flow exercises the bundled converters live. **The bounded `code` payload-style disclosure is the one
  deliberate gate amendment (Spec #3581, PO Option A):** the shipped run renderability bounds
  every step's rendered arguments at `ORDER_RUN_MAX_STEP_TEXT` = 192 painted chars
  (`apps/ui/src/shared/order/orderRun.ts`); a declared `code` argument is instead admitted as a
  payload-style disclosure mirroring the shipped `text` payload group. `code` is excluded from
  the rendered `name: value` argument lines and from the 192-painted-char budget (the step's
  OTHER rendered arguments stay under 192 painted chars), a step is payload-bearing when its
  args own `text` OR `code`, and at most ONE payload-bearing step per run is admitted
  (`second-payload` unchanged). A `code` value up to **16 384 UTF-8 bytes**
  (`ORDER_RUN_MAX_CODE_BYTES`) is shown **verbatim and never clipped** in the confirmation's ONE
  scroll region (the shipped payload group, `maxHeight` 132px, `overflowY: auto`, labelled `The
  circuit code that will be applied`) with its byte summary, and carries no terminal submit row
  (`[data-order-submit]`) and no session attribution (`[data-order-session]`); a `code` payload
  over the bound (or a non-string `code`) refuses the run as `unrenderable-args` / `over-budget`
  **before the gate** with the shipped refusal sentence and nothing executed (no confirmation,
  no handler). The shipped `text` payload branch and its bound are unchanged; the closed
  `OrderRunUnrenderableCause` union (`over-budget` | `second-payload`) and the refusal reply
  wording are unchanged, and every other gate invariant is preserved (closed risk vocabulary,
  user-minted single-use confirmation, the `order` offer schema of exactly `action` plus
  optional `arguments`, observe-only refusal of every act, halt-on-first-failure with later
  steps `not-run`, app-local rows). The disclosure adds no host command, capability grant,
  `core:*` permission, CSP change, consent surface or general file-write surface. **The host's act leg has its own correlation
  window:** the installed-agent listener waits `BEACON_RUN_TIMEOUT_MS = 6_000` ms for the run leg
  (`steps` present, `run_installed_order_steps`) — bounded below the frontend's
  `INSTALLED_ORDER_RUN_TIMEOUT_MS = 8_000` so the host settles first with a typed reason — while
  the read leg's shipped `BEACON_TIMEOUT_MS = 2_000` ms and `BEACON_NONCE_TTL_MS = 2_000` ms are
  unchanged; each nonce's TTL follows the correlation that minted it (the act leg's 6 000 ms
  window or the read leg's 2 000 ms). Spec #3581 adds **no** host source change:
  `apps/tauri/**` and `apps/opencode-plugin/**` are zero-diff, and the only `apps/ui` source
  diffs on this slice are `apps/ui/src/shared/order/orderRun.ts` and
  `apps/ui/src/shared/components/companion/OrderConfirmation.tsx` (plus their QA-owned suites);
  the bounded `code` disclosure adds no host command, capability grant (`core:*` included), CSP
  change, consent surface or general file-write surface. Slice 1's deliberate host change set was
  exactly `apps/tauri/src-tauri/src/applications/installed_apps/order_actions.rs` and
  `apps/tauri/src-tauri/src/applications/installed_apps/beacon.rs` (and their test modules), while
  `apps/ui/**` and `apps/opencode-plugin/**` remained zero-diff; no transport, host command,
  capability grant, consent scope or general file-write surface is added by either slice, and the
  editor stays behind #3463's warning/acknowledgement gate and #3504's local-backend consent.

- **Setup gating (#2855; one prerequisite since #3141)**: **Settings → Companion** renders a setup wizard as its ONLY content until the machine is ready — i.e. the required model files are present AND the in-process engine is running. The wizard reports each prerequisite independently (`checking | missing | installed | error`). The runtime ships inside Fredo, so there is **no install step**: the model files are the only thing the user provisions, and the second row is the engine start (a lifecycle row). Once the files are present and the engine is running, the normal Companion controls (toggle + behaviour settings, voice input, the Teleport tip, and the engine group under the **Advanced** disclosure) replace the wizard. Since Spec #3180 the engine also starts at launch when the model files are present (spawned, bounded, once per process), so on a fresh install the wizard resolves itself without the user walking the lifecycle row; that row remains as the status/retry surface after a skipped or failed start. The engine group (backend mode + reported-backend readout) also renders below the wizard — inside the collapsed **Advanced** disclosure — whenever the model files are installed, so a failed `gpu` start can be recovered on the same screen.
- **Model-file acquisition (#2856)**: the wizard's **Model files** step lists the three required companion files individually — model `gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf`, vision `mmproj-BF16.gguf`, and speculative draft `MTP/mtp-gemma-4-E2B-it-Q4_0.gguf` — each with its own state (`missing | downloading | present | error`); the filenames/sizes/SHA-256 are pinned to a fixed Hugging Face revision. The user starts acquisition in-app; the in-flight file shows determinate progress and files already present are skipped; a partial set never reads complete and the summary names exactly the missing/truncated file(s); an interrupted transfer resumes from its persisted offset via HTTP `Range` with a bounded retry, and each file is verified by streaming SHA-256. Files land under `<models_dir>/gemma-4-e2b-it-qat/`. The engine (`model_download.rs` + `model_download_state.rs`) is shared by the `download_model` command and the CLI mirror.
- **Home seat + one Fredo (#2853, re-modelled in #2870)**: the launcher's centre slot is Fredo's **home seat**, rendered unconditionally as a 160 × 160 (1:1, `AVATAR_SEAT.home`) slot plus its `mb="4"` margin (the 80 × 80 (1:1) `AVATAR_SM`/`AVATAR_SEAT.overlay` box is now the away/floating overlay, #3284/#3465) — the command bar never shifts (the old `!companionPresent` gate that unmounted the slot is removed). `isAway` (a transient, never-persisted `CompanionContext` flag, synced over the existing `companion-presence` broadcast with an `away` field) records whether Fredo is home; the seat renders the shared interactive `CompanionEntity` when the companion is ON and home, the decorative `FredoAvatar` when OFF, and the token-native `EmptySeat` placeholder when away. **Turning the companion ON activates the role in place — it never relocates Fredo, and no bottom-right/corner position state exists.** The interactive body (`CompanionEntity.tsx`) is shared by the seat and the fixed away overlay; **teleport (Ctrl+right-click) is the only relocation mechanism, and it targets only another application window — a request naming the home window/seat is refused (Spec #3465), so Fredo stays home; returning home is never a teleport** (the idle auto-return and bound-window loss paths above still bring him back), and every relocation (TELEPORT/`markAway`) clears any stale auto-hide state so the relocated Fredo is present at its new location. The welcome greeting fires **exactly once per profile** — on the **first-ever visible session** (a fresh launch, where the companion is now visible by default, or a manual OFF→ON while the persisted `Fredo_companion_welcome_seen` flag is absent), never on every OFF→ON turn-on: it presents `showMessage(WELCOME_TEXT, 4000)` — the `SpeechBubble` welcome bubble, fade-only under `prefers-reduced-motion` — and then persists `Fredo_companion_welcome_seen`, so later launches never re-present it. After an idle period with no interaction Fredo auto-returns home — default **60 s**, configurable in **Settings → Companion** (key `Fredo_companion_idle_timeout`, integer seconds, range 5–3600 via `usePersistedSetting`; invalid/cleared/≤0 values fall back to 60, out-of-range values clamp). Any interaction (click/joke, double-click/game, Ctrl+right-click teleport) resets the timer, and an open Tic-Tac-Toe, an active joke stream, or a reply being read (pointer over it or keyboard focus inside it, #2883) *suppresses* the return while in use (continuous-interaction gate). Auto-return is transient — it never rewrites the persisted visibility preference. The idle timer is **host-owned** (`isHosting = away && isInThisWindow`; only the window currently displaying the companion arms it) and transient presence is synced across webview windows via the global `companion-presence` broadcast, so the main-window seat shows the empty placeholder while the companion is hosted in the terminal window and is re-occupied on the host's idle-settle.

### Tic-Tac-Toe
- Player = X, Companion = O
- **Authoritative live board**: `useGameState` owns occupancy, turn and winner; companion O moves are validated against the authoritative live board — an occupied, out-of-range or malformed decision falls back to a legal empty cell (the first empty cell in index order), never an occupied cell and never a wedged board
- **Vision-assisted preferred cell**: screenshot of board → `capture_screen_region` → LLM vision prompt → parse digit 0-8 as the preferred cell (the model's digit is not trusted unvalidated)
- **Fallback**: a capture or model failure still settles with a legal O on an empty cell (first empty cell), clears thinking and returns the turn (or the terminal outcome)
- Embedded in the `SpeechBubble` component's **game card** (`208×268px` fixed dimensions — a surface distinct from the two-tier text reply, which grows with its content and scrolls, #2883)

---

## Mission Monitor

Mission Monitor is the row-driven agent activity graph (ReactFlow). It derives its entire graph from typed RTDB rows — no v1 deliveries exist anywhere.

- **Data source**: `useEventRows('Chat', {}, { replay: true })` + `useEventRows('ToolUse', ...)` — the module-scoped row store. Replay restores the persisted snapshot as full-row inserts, settled by the per-query `replayCompleteQueryId` marker; live patches continue on the same path. The Mission Monitor replay args are bounded by a mount-stable `now − 7d` recency cutoff (`lib/replayWindow.ts`) and, on a warm reopen (application remount in the same app session), a module-scoped `updatedAt > watermark` delta arg so the drain returns only rows the surviving store does not hold. The session drawer unlocks **progressively** (#2835 ST-9-R3): `useDeliverySessions` opens its `loaded` gate on row presence (`rows.size > 0`) after the persisted snapshot loads — an oversized multi-batch replay fires ONE early epoch bump at its first row-bearing batch (`StreamContext.tsx`), so the list renders from the first drained rows instead of parking until the drain end. `ready` remains the completeness signal (resolves only on the settle marker); an empty store still parks until the (empty) drain settles, so the true-empty state is unchanged.
- **Graph builder**: `useMissionMonitor()` → `lib/rowDerivation.ts` derives ReactFlow nodes/edges from ALL typed chat/tool rows (cross-session, not filtered by sessionId) so the selected session's chat chain is complete. `insert` creates nodes, `update` merges metadata (spread-merge; init-time data survives), `end`-state rows set final status. Subagent dispatches (`subagent`, legacy `task`) split out of the tool-association path into SubagentNode state (keyed by dispatch correlationId, gated by the `build`/`plan` internal-agent exclusion) — the SubagentNode is the dispatch's sole representation; every mission-monitor consumer identifies a dispatch tool call through the one shared predicate `isSubagentDispatchTool` in `lib/rowDerivation.ts` (exact membership in `SUBAGENT_DISPATCH_TOOL_NAMES`). **Embedded chat tools**: resolved non-dispatch tool calls attach to the anchor chat node's payload (`AgentNodePayload.tools`, deterministically `byStartTimeThenCorrId`-ordered) instead of creating a companion node; the standalone ToolsNode class was deleted. **Transitional-turn suppression**: completed chat nodes with an empty `agentReply` (a transitional tool-call turn) are suppressed at emission (builder state kept intact) and the chain re-anchors to the nearest visible chat node. Row payloads are parsed at most once per row object per session (a module-scoped memo guarded by the raw JSON string, #2893) and the tool-row sort is a plain comparator, so a mount derive over a large corpus no longer blocks the main thread.
- **Node types**: Agent (Chat) and SubagentNode (driven from the parent's `subagent` / legacy `task` dispatch row + the classifier's parent-child compositing stamps, not from subagent chat rows). The standalone ToolsNode was removed: chat tool calls render inside the chat node as an embedded `── TOOLS (N) ──` accordion, hidden entirely when the chat has no tool calls. The dead ToolNode/FileNode machinery was removed.
- **Tool call details**: double-clicking any part of an embedded tool accordion item opens the scoped tool-call detail view (`ToolCallDetailView`: Status/Duration/Input/Output) via `stopPropagation`, so ReactFlow's `onNodeDoubleClick` never selects the parent chat node. Single-click still toggles only the item's expansion. Missing call details degrade to safe absent-states.
- **Recursive delegation tree**: tool ownership and nesting extend to every depth of the delegation chain. A subagent's tools attach to that subagent's own embedded tools section (never the root chat node); nested `subagent` / legacy `task` dispatches render sub-subagent nodes, producing readable multi-level chains. The classifier's relationship registry (`crates/telemetry-domain/src/classifier/relationship.rs`) propagates the parent-session relationship, with the `build`/`plan` internal-agent exclusion applied at registration, so per-subagent ownership holds at every depth.
- **SubagentNode payload extraction**: the node displays subagent identity from the parent dispatch (`subagent`, legacy `task`) row's canonical payload keys — projected by the classifier's attr extractors (`crates/telemetry-domain/src/attrs.rs`) from the plugin's flat child attrs (`child_session_id` at dispatch time; the full `child_agent` / `child_total_tokens` / `child_total_cost_usd` / `child_total_messages` set plus per-family breakdown on the completed child's `fredo.session` span with `dispatch_tool_call_id` / `dispatch_parent_session_id`) onto `childSessionId` / `childAgent` / `childTokens` / `childCost` / `childMessages`. The live `subagent` dispatch is asynchronous — the dispatch-tool span ends before the child closes — so the child completion is merged onto the parent dispatch row's `raw_json` after the child closes **and onto every existing ancestor-keyed composited copy of that dispatch row** (same `correlationId`, `session_id` = the ancestor), so the selected-session view's nested SubagentNode shows the child totals; the legacy `task` path is synchronous and also attaches the completion to the still-pending dispatch span. TOTAL = sum of the four families when the breakdown is present, else falls back to aggregate `childTokens`. Instruction/output text extraction follows lifecycle-aware priorities.
- **Edge types**: a `calls` edge connects each SubagentNode to its parent ChatNode (`EDGE_STYLES.calls`). The SubagentNode companion column renders right of the chat chain, lanes stepping rightward per nesting level. No Tool→File edges — the non-chat tool/file node classes were removed.
- **Detail Panel**: slide-in panel on node click showing type/ID/token counts/timestamps/duration plus an Estimated Cost row for node targets. Hides on background click or Escape. Start/End derive from the row's span-timing fields (`startedAtNs`/`endedAtNs`), converted by the graph builder to RFC3339 `payload.startTime`/`payload.endTime`.
- **Session token bar**: a compact flex strip at the top of the Mission Monitor main view — the first (top) row of the panel, above the canvas — shows the selected session's token usage as six figures (`In:`/`Ca:`/`Re:`/`Ou:` parent-only, plus `SUBAGENTS` and `TOTAL`). Cache = `cacheReadTokens` only. Session totals derive from the session's chat rows via `computeSessionTokenTotals()` plus the SUBAGENTS figure via `computeSubagentTokenTotals()`. **Estimated cost** is subagent-inclusive: parent Σ `cost_usd` + Σ `childCost` over qualifying task keys.
- **Node layout**: chat chain positions are height-aware — `y = prev.y + (prev.height ?? 320) + 28` (measured ReactFlow heights, `CHAIN_GAP = 28`, `DEFAULT_NODE_HEIGHT = 320`). Height changes reflow the chain incrementally. Chain stays vertical, oldest-at-top.
- **Layout**: Mission Monitor renders exactly one deterministic layout — the Chain layout described above. The floating layout-mode toggle, the entire live d3-force simulation engine, and the production-dead `computeForceLayout` residue pass were all removed; the deterministic chain + SubagentNode companion geometry is the only layout. The residue rectangular de-overlap (`resolveRectOverlaps`) is retained for any non-live residue geometry.
- **Live-session selection follow**: when a new session id first appears in the live row store while the panel is open, selection follows it automatically unless the user has explicitly picked a session this lifetime.
- **Session History**: derived from the replayed RTDB Chat rows merged with the persisted DynamicTableStore snapshot, deduplicated by `sessionId`. Auto-collapsing sidebar, session search/filter, capped at 50 persisted sessions. Each row shows a Name line — the session's first non-empty chat-row `userMessage`, else the timestamp label fallback — with a hover-revealed edit button for an inline rename (persisted to the `session_names` DynamicTableStore table). **Deletion tombstones**: deleting a session records a durable `deleted_sessions` tombstone so RTDB replay can never resurrect it after an app restart. **Node status chrome**: Agent/Subagent nodes render plain neutral theme-token styling — no status text/badges or status-driven borders.
- **Multi-CLI identity**: the session list sources OpenCode and GitHub Copilot sessions side by side from the closed `sessionRollup` projection, which carries a canonical `provider` fact column (copied verbatim from the canonical chat row via the one shared `resolve_provider_token` rule — never re-derived in the projection). Each session-list row and the selected session's header render a themeable CLI chip (`lib/cliLabel.ts` + `components/CliLabel.tsx`) resolved from that field — semantic tokens only. An absent/unrecognized provider renders an explicit, visually distinct `Unknown CLI` fallback and is never presented as OpenCode. The plain-shell `Terminal` session type is not an agent and is excluded by the renderable-activity qualification (no canonical rows → no rollup row).

---

## Performance Guardrails

All subsystems have bounded growth — preventing the progressive degradation (sluggish → UI freeze) observed after 2-4+ hours of use.

| Subsystem | Bound | Mechanism |
|-----------|-------|-----------|
| RTDB classifier correlation maps (9) | 10,000 entries each | Oldest-first eviction (`MAP_CAPACITY`, `crates/telemetry-domain/src/attrs.rs`) |
| RTDB relationship registry `child_to_parent`/`parent_to_children` | 10,000 entries | Oldest-first eviction |
| RTDB emission batch | 512 rows | `RTDB_MAX_EMISSION_BATCH` chunking (`rtdb/flush.rs`) |
| RTDB replay drain | Background (`spawn_blocking`) | Never blocks the main thread (F-33) |
| FE row-mutation debug log | 512 entries | Oldest-first eviction (`StreamContext.tsx`) |
| FE replay-drain marker buffer | 256 markers | Oldest-first eviction (`StreamContext.tsx`) |
| Mission Monitor graph rebuild | O(N_new) per batch | Incremental node/edge updates (was O(N_total)) |
| Mission Monitor persisted sessions | 50 sessions | Oldest pruned (`persistence.ts`) |
| SpanCollector `session_span_stack` | Cleaned on completion | `span_id` popped on Response/Error lifecycle |
| TerminalState `output_buffer` | 10 MB | Oldest data truncated when cap exceeded |

**Rust backend bounds** are in `apps/tauri/src-tauri/src/`:
- `infrastructure/rtdb/cache.rs` — LRU row cache + bounded write-behind queue
- `infrastructure/telemetry/mod.rs` — Span stack pop on completion
- `applications/terminal/state.rs` — Output buffer cap

…and, for the rules that moved out of `src/` (Spec #3201), in `apps/tauri/src-tauri/crates/telemetry-domain/src/`:
- `classifier/` + `attrs.rs` (`MAP_CAPACITY`) — correlation + relationship map caps with oldest-first eviction at every write site

**Frontend bounds** are in `apps/ui/src/`:
- `shared/contexts/StreamContext.tsx` — bounded row-mutation log + replay-drain registry
- `applications/mission-monitor/lib/graph.ts` — Map/Set caps
- `applications/mission-monitor/hooks/useMissionMonitor.ts` — Incremental graph updates

---

## Agent Integration Points

| Integration | How it works |
|-------------|-------------|
| **OpenCode OTLP plugin** | The `fredo-opencode-plugin` exports OTLP metrics, logs, and traces directly to `127.0.0.1:4317` (gRPC) via the OpenTelemetry SDK. It is a native OpenCode **V2** plugin: the module default-exports `Plugin.define({ id: "fredo", setup })` and consumes the host's event stream through `ctx.event.subscribe` — **V2-only**, with no V1 hooks-object export, no V1 shim and no dual export. Capture is **default-on** (the `FREDO_TELEMETRY` opt-out disables it). Replaces the previous CLI-based `fredo opencode-plugin` event forwarding. |
| **OTLP telemetry** | Configure OpenCode to send OTLP to `127.0.0.1:4317` (gRPC) or `127.0.0.1:4318` (HTTP). Fredo persists every raw span/metric/log on receipt — provider-agnostic, no span dropped — and classifies spans into RTDB rows via the ingest classifier (`crates/telemetry-domain/src/classifier/`), which resolves the canonical op by `gen_ai.operation.name` (`run_agent`/`chat`/`execute_tool`, helpers in `crates/telemetry-domain/src/attrs.rs`) with generic heuristics and derives row state from `endTimeUnixNano` (present → Response, absent → Init). Raw span names (`fredo.session`, `fredo.llm`, `fredo.tool.*`, or any provider's) are preserved as received in `telemetry_spans`. |
| **GitHub Copilot CLI OTLP** | The Copilot CLI exports OTLP **HTTP** (plaintext `http://127.0.0.1:4318`; the CLI offers no gRPC) with `OTEL_SERVICE_NAME=copilot-cli` — no Fredo-side configuration. Fredo persists the raw signals and the SAME classifier maps them, attributing `provider = copilot_cli` from the resource `service.name` via the one shared rule. Two Copilot specifics are handled **provider-scoped** (so OpenCode rows stay byte-identical): its `invoke_agent` root is promoted to an agent-session row (an `invoke_agent` span with any other/absent identity still maps to a chat row), and a chat row that *continues* an exchange re-carries that exchange's captured prompt (Copilot splits one turn across two `chat` spans; OpenCode re-emits the prompt on every span). Tool outcome/duration fall back to `error.type` + span timing when the flat OpenCode keys are absent; content is off by default (structural rows only). Enablement + the exact non-silent degradation: `docs/telemetry-reference.md` §4. |
| **`fredo emit` CLI** | Named-pipe `CliCommand::EmitEvent` → `InternalAdapter::enrich` → RTDB row classifier. Payload-shape conventions in `.opencode/skills/fredo-cli-events/SKILL.md`. |
| **`fredo open-app` CLI (#2893)** | Named-pipe `CliCommand::OpenApp` → the app's request registry emits `app-open-request` to the `main` window → the webview resolves the identity with the launcher's whole-query matcher and opens the application through the home window opener, then confirms the structured outcome. Bounded: 5 s confirmation / 10 s child; an unknown identity opens nothing and exits non-zero; app-not-running keeps the shared exit-2 fallback. Since Spec #2955 the open honours the app's per-app window presentation (main window vs its own window). Documented in `docs/CLI_GUIDE.md`. |
| **Agent-memory signpost (`memory_block`, Spec #3143)** | Named-pipe `CliCommand::MemoryBlock` → the ONE Rust renderer (`infrastructure/storage/memory_read.rs::render_memory_block`) → `MemoryBlockPayload`. The OpenCode plugin's context hook fires **once per model request** and appends the returned `block` as a new element **after `system[0]`** (never rewriting or reordering the authoritative first element), tolerating an **absent `sessionID`**; every non-`Present` state answers with no `block` key, so a memory fault appends nothing and the prompt assembly completes normally. **Internal-only, not user-reachable** — no `fredo` CLI subcommand emits it and `docs/CLI_GUIDE.md` does not list it. The five states (`Off`/`Absent`/`Present`/`Unreachable`/`Unestablished`) are the payload + `fredo::memory::render` diagnostic contract, **not** something the prompt displays. |
| **Agent-memory recall (`memory_recall` tool, Spec #3448)** | The model-facing tool the signpost points at — the **pull** tier beside the block's **push**. Tool id **`memory_recall`** (the exact string the model calls), declared in `apps/opencode-plugin/src/memory-recall-tool.ts` and registered through the installed SDK's `Context.tool` member in the V2 `setup`, beside the context hook, inside a `try/catch` that degrades to "no recall tool" with ONE warn so a failed registration can never break `setup`. The **argument schema is bounded and carries no scope**: `{ query: string (1..512, required), limit?: integer (1..20, default 5) }`, `additionalProperties: false`, and **no `project`/`projectId`/`scope` key** — the project id is resolved once at setup and is never callable by the model. The call rides the SAME named pipe as the block (`memory.ts` holds the ONE pipe client) as `{"type":"memory_recall", "project_id":…, "session_id":<id\|null>, "query":…, "limit":<effective>}` → `CliCommand::MemoryRecall` → `dispatch_memory_recall` → `memory_recall::recall_memory`. The **result is the payload as compact, deterministic `JSON.stringify`** — `{state, rows, count}`, identical in shape across all four states — and the tool **never throws and never returns a failure result** for an infrastructure fault: a stopped store answers `Unreachable` as a value. **Internal-only, not user-reachable** — no `fredo` CLI subcommand emits the variant and `docs/CLI_GUIDE.md` does not list it; the host's advertised tool list is the whole surface. |
| **Terminal application (#2934; extended #2935; reworked #2940; reworked #2942; presentation mode #2947)** | **Window presentation (Spec #2955, generalizing #2947):** a Settings → **Apps** section lists every showable, non-factory app and, per app, persists whether it opens inside the main Fredo window (`same-window`, the default) or in its own native OS window (`new-window`); the choice is one control-plane key `app_window_presentation` (a JSON map) read synchronously by the Rust backend, with the legacy `terminal_presentation_mode` key as a one-way fallback. A generic `app-<id>` window renders any registered app via the `?view=app&id=` route, separate windows are per-app singletons (focus-if-exists), and a mode change tears down the superseded host; every terminal event is routed per-emit to the active host, and a mode change with a live host ends the superseded host through the window-close tree-kill path (records retained → resumable) behind a confirmation. The `terminal` application hosts **multiple concurrent CLI sessions in one native window** (`terminal`) with a compact vertical session sidebar whose pane stays the dominant surface (live sessions and the persisted **Previous** records share one column), supporting **rename** (the record `title` is the single name source) — the session kinds are **Terminal** (a plain OS shell: PowerShell on Windows, `$SHELL` elsewhere — the default for a new session), **OpenCode** and the **GitHub Copilot CLI**, modelled by one `SessionKind` enum (wire values `shell` / `opencode` / `copilot`) with a Settings default-type control. Session state is a session-keyed map; PTY I/O is session-scoped (`get_pty_buffer` / `write_pty_input` / `resize_pty` take a `sessionId`; `list_terminal_sessions` / `spawn_terminal_session` / `close_terminal_session` / `close_terminal_window`), and output/exits stream as the window-targeted `terminal-output` / `terminal-exited` / `terminal-sessions-changed` events. **Every session is persisted as a record** (`feature_terminal_sessions` in PostgreSQL: session kind (column `cli`: `shell` / `opencode` / `copilot`), working directory, title, created/last-active timestamps, and the optional CLI-native session id — never credentials), bounded at `MAX_RECORDS = 100` with oldest-`last_active_at` eviction. Closing the window terminates every session's process tree (`taskkill /T` on Windows) while **keeping every record**; reopening lists them (`list_persisted_terminal_sessions`) and **resumes** one through the CLI's own mechanism (`resume_terminal_session` — OpenCode `--session <id>` / `--continue`, Copilot `--continue`; a `shell` record reopens a fresh shell in its directory with no CLI-native resume claim) with a typed, bounded (5 s pre-flight) outcome that never substitutes a wrong/partial session; `delete_terminal_session_record` removes only Fredo's record. The **`fredo open-terminal [--cli <shell\|opencode\|copilot>] [--dir <path>]`** command opens (or focuses) the window and delivers a one-shot window `terminal-open-request` intent the webview consumes to start the chosen session kind in the chosen folder (the intent is held in a pending handshake and drained once the webview's listeners register, so a cold `open-terminal` — no window yet — still starts the session) (validation runs before anything opens: unknown CLI → `invalid-cli`, missing dir → `invalid-directory`, malformed → `invalid-argument`, all exit 1; app-not-running keeps the shared exit-2 fallback). Copilot launch resolves the platform launcher (a `.cmd` shim on Windows, run through the command interpreter) and applies the PowerShell-6+ prerequisite gate only to a launcher form that actually executes PowerShell; launch failures surface as typed in-window states. |
| **LLM application** | In-process companion inference through the `llama-cpp-4` Rust bindings on one owned engine thread — no `llama-server` executable, no child process, no loopback HTTP. `llm_chat` / `llm_chat_with_image` / `llm_chat_with_audio` / `llm_chat_with_status` stream `llm-token` deltas and settle with exactly one `llm-done`. |
| **Companion skills (#2893; extended to model audio #2903; ONE shared offer #3073; STATIC THREE widened to FOUR by #3243)** | `llm_chat_with_skills` (typed) and the model-audio turn (`llm_chat_with_audio`, now skill-aware) offer the provider-agnostic companion-skill registry to the model as OpenAI-style `tools` (`tool_choice: auto`, `parallel_tool_calls: false`) and emit a validated `llm-skill-call` when the model selects one; the ONE shared frontend hook executes it. Every offer site (typed, model-audio, and the status path's tools attempt) obtains its registry from the ONE shared accessor `companion_skill_registry()` (`applications/llm_server/status.rs`), which is a zero-argument, handle-free function returning exactly four STATIC skills (`open_app`, `close_app`, `doom_mode`, `order`) through `SkillRegistry::with_order_support()` — the first three byte-identical to their pre-#3243 declaration and `order` appended after them, whose two-property schema (`action` + `arguments`) carries no confirmation-shaped key. Nothing is generated and no per-surface skill exists (Spec #3152 retired the published-surface registry, its two IPC commands and the application-command relay; Spec #3243 re-added ONE static skill, not a publish path) — so the spoken and typed offers cannot drift and no cached or published state can change the offer. The managed launch config enables the Jinja chat-template engine (`--jinja`) so the pinned model's native tool-call template is honoured (optional template override available). Raw tool-call JSON is never rendered — the visible reply is deterministic copy. |

### Classifier Row-State Mapping

The ingest classifier derives each row's `state` from span timing (helpers in `crates/telemetry-domain/src/attrs.rs`): `endTimeUnixNano` present → `Response`, absent → `Init`; session (`run_agent`) spans derive their **row** state from span timing like every other row (REQ-11 — `row_event_state_from_op`), while the **delivered** `EventState` stays `Init` for the ECE/`SpanCollector` contract (REQ-609), and a `0` end time means the span is still in flight so its row stays `Init` (a presence test would mark every in-flight session complete on its first export). Token deltas (`promptTokens`, `cacheReadTokens`) are per-turn DELTAS against the classifier's session-cumulative baselines (`crates/telemetry-domain/src/classifier/turn.rs::derive_turn_tokens` — clamped ≥ 0 with baseline reset on compaction/out-of-order; `cacheReadTokens` is injected ONLY as the derived per-turn delta, never the raw cumulative). Subagent-session markers (`is_subagent`, `agent.type`) are preserved in the row payload; the payload projector (`otlp_attrs_to_payload`) injects the canonical fields (`userMessage`, `agentReply`, `promptTokens`, `completionTokens`, `reasoningTokens`, `childSessionId`/`childTokens`/… ) so the frontend reads one canonical path (contract-trust rule — no multi-path fallbacks). The plugin emits the subagent markers (`is_subagent`, `agent.type`) and, for a subagent dispatch, `child_session_id` on the dispatch-tool span (`fredo.tool.subagent` live / `fredo.tool.task` legacy) at dispatch time; the full child-completion flat attrs (`child_agent`, `child_total_tokens`, `child_total_cost_usd`, `child_total_messages` and the per-family breakdown) plus the dispatch-link attrs (`dispatch_tool_call_id`, `dispatch_parent_session_id`) are emitted on the completed child's `fredo.session` span at child close for the async `subagent` lifecycle (legacy `task` is synchronous and also attaches them to the still-pending dispatch span). The classifier merges the projected camelCase child fields onto the parent dispatch `tool_use_rows.raw_json` and every existing ancestor-keyed composited copy of that dispatch row — the projector (`otlp_attrs_to_payload`) maps the attrs onto camelCase keys.

---

## Launch Modes

The `fredo` binary resolves its mode at startup **before** clap parses argv (`infrastructure/launch.rs`):

- the sole `["<exe>", "--background"]` vector starts the resident app with **no window** (the login-launch shape);
- every other argument vector takes the pre-existing path byte-for-byte — CLI parse → `CliCommand` over the IPC socket → exit;
- the bare invocation launches the GUI.

`--background` is deliberately **not** a clap argument, so `--help`, `--version` and every subcommand are unchanged and `--background emit` stays a parse error. The same installed binary is both the desktop launcher and the `fredo` CLI in PATH.

The mode is carried into the single-instance probe: a **foreground** launch asks an already-resident instance to show its main window (`CliCommand::OpenMainWindow`), while a **background** launch sends a silent `CliCommand::Ping` — reusing the show verb would pop a window at sign-in and defeat the mode. The main window is configured `visible: false`; a foreground launch shows it at `RunEvent::Ready` (not in `setup`, where the configured window may not be materialised yet), a background launch leaves it hidden while IPC, the OTLP receivers and the ingest pipeline run, and `ensure_main_window` carries a `show()` leg so a hidden window can be revealed.

**Login entry (Spec #3193).** Settings → **Background capture** manages one per-user value — `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\FredoIngest`, `REG_SZ`, bounded `reg.exe`, no elevation — whose command is exactly `"<current_exe>" --background` (one builder, `applications/settings/autostart.rs`). At startup **and** on every toggle the entry is normalised by one decision table: a legacy `"<exe>" ingest` value owned by this executable is rewritten in place (enabled state preserved), an own-current value issues no write, and a value the product does **not** own is never touched by startup or by disable (enabling rewrites it — the recovery path). Non-Windows reports the surface as unavailable instead of failing.

**Capture status (Spec #3195).** The Settings → **Background capture** pane reports whether capture is actually running by polling the existing `stream_health` probe through the adapter bridge — one bounded interval per mount, no new command, no new IPC surface — and renders `Capture: Running` / `Capture: Not running` with the typed `ingestFailure` cause when a receiver failed to start, or `Capture: Status unavailable` when the probe itself rejects (an unreadable probe is never rendered as "not running"). The login-entry toggle is a *separate* fact: no toggle state is ever rendered as capture state, and capture is described as running whenever the process runs (including with no Fredo window open); it ends when the process ends — on quit, a crash, a force-kill, or a reboot before sign-in.

### The resident shell

Fredo is a **resident** desktop process: the window is a view of the process, not the process itself.

**One owner.** One Fredo process owns both halves of the runtime. The embedded PostgreSQL cluster is started by that process under its **exclusive data-dir lock** (`applications/pg_supervisor/lock.rs`, acquired before the orphan sweep), and the OTLP receivers are bound by that same process — `start_with_ports` is the ONE receiver entry point, and a bind that fails is a typed `addrInUse` / `bindFailed` fact rather than a silent absence. There is no second owner: no descriptor-published cluster and no non-GUI peer. A cluster left behind by a hard kill is recovered by the next start's `postmaster.pid` quarantine (`applications/pg_supervisor/sweep.rs`, run at `PgRuntime::start` and in `bootstrap`): a stale or malformed lock file is quarantined by rename (`postmaster.pid.stale-<unix_secs>`, never deleted) so the boot proceeds, and a live `postgres.exe` is reclaimed under the image guard; a PID whose image is not `postgres.exe` is never killed.

**Closing the window does not stop capture.** Closing the main window destroys the webview — the default close path stays the destroy path, and no `CloseRequested` handler turns it into a hide. The runtime is guarded by ONE exit gate (the `RunEvent::ExitRequested` arm in `lib.rs`): an exit carrying no code — the last-window-closed path — is prevented while a notification-area icon is installed (`app_lifecycle::should_prevent_exit` ⇒ `code.is_none() && tray_installed`). Capture continues with no window, because the cluster, the receivers and the ingest pipeline all live in the process.

**The notification area is the control surface.** The icon's menu is a NATIVE OS menu — it has to be, since a menu hosted by the destroyed webview would die with it — offering exactly two verbs in this order: **`Open`**, a separator, then **`Quit`**. `Open` shows a hidden window (the login-launch shape, whose window is declared `visible: false`) or rebuilds a destroyed one, then focuses it (`app_lifecycle::ensure_main_window`). `Quit` ends the process and runs the bounded teardown described below.

**A second launch hands off.** Before any runtime is created (`AppRuntime::new()`), a launch probes this environment's IPC pipe with a bounded connect — a 1500 ms cap, never a bind — so a cold start can never be blocked by it. If a resident instance answers, the second process exits without starting a second cluster, without binding the OTLP ports, without a second notification-area icon and without a second window. The probe is **mode-aware**: a foreground launch asks the resident instance to show its main window (`CliCommand::OpenMainWindow`), while a background login launch asks only a silent `CliCommand::Ping`, so it never pops a window at sign-in. The data-dir lock and the bind-or-fail receivers remain the structural one-owner guarantee for the cold-launch race in which both processes probe before either serves the pipe.

**Quit is bounded.** The `RunEvent::Exit` hook tears down in one pass: the in-process companion engine, then embedded PostgreSQL (`stop_on_exit`, wall-clock capped at 5 s with a `taskkill /T /F` hard-kill fallback and a marker-sweep backstop), then the Doom engine's take-and-drop session. Quit never blocks on a hung server.

**When capture stops.** Capture *is* the process, so it runs for exactly as long as the process does. It ends on **quit** (the notification-area `Quit` item, which routes through the one quit primitive every quit surface shares), on a **crash**, on a **force-kill**, or on a **reboot before sign-in** — the login entry is a per-user `HKCU` `Run` value (Spec #3193), so nothing starts before a user signs in. None of these is a defect: they are the accepted boundary of a resident desktop process, and the next start re-establishes capture and recovers any `postmaster.pid` lock file the hard kill left behind — a stale or malformed one is quarantined by rename and only a live `postgres.exe` is reclaimed under the image guard (`applications/pg_supervisor/sweep.rs`).

**The one degraded case.** If the notification-area icon fails to build, `mark_tray_installed` is never flipped; the exit gate reads that bit, so the app degrades to the pre-resident behaviour (closing the last window exits, logged) instead of orphaning a windowless process the user cannot reach. That is why the exit decision is a pure function of `(code, tray_installed)` rather than an unconditional `prevent_exit`.

---

## IPC Protocol

The local socket accepts newline-delimited JSON. Each message is a `CliCommand`.

### Socket Path

| OS | Path |
|----|------|
| Windows | `\\.\pipe\fredo-ipc` |
| macOS / Linux | `/tmp/fredo-ipc.sock` |

> The pipe name is **environment-scoped** (Spec #2944): `FREDO_CLI_PIPE` overrides it, so a selected local test environment's `fredo` CLI targets only that environment's app. Unset, the legacy default above applies.

### CliCommand Schema

```jsonc
// Generic FredoEvent emission
{ "type": "emit_event", "event": { "id": "...", "eventType": "tool_use", ... } }
// Open a Fredo app/application by stable id or display name (#2893)
{ "type": "open_app", "identity": "Mission Monitor" }
// Render the agent-memory block for one project (#3143 — INTERNAL-ONLY)
{ "type": "memory_block", "project_id": "prj_abc123", "session_id": null }
// Recall this project's earlier memories matching a query (#3448 — INTERNAL-ONLY)
{ "type": "memory_recall", "project_id": "prj_abc123", "session_id": null,
  "query": "rtdb ingest retry budget", "limit": 5 }
```

**`memory_block` is internal-only, not user-reachable.** No `fredo` CLI subcommand emits it and
`docs/CLI_GUIDE.md` therefore does not list it: the variant exists for the OpenCode plugin's
context hook, which is its only caller. `project_id` is the scope key; `session_id` is
**diagnostic only** (it never participates in scope or cache keying) and serializes as an explicit
`null` when absent — it decodes from either an explicit `null` or an absent key. The answer rides
the shipped `CliResponse` with `data` = the block payload: `state`, `block` (an **absent key**
unless the state is `Present`), and the always-present `tokens` / `tags` / `bursts` / `memories`
counts (0 when not applicable, so a reader never has to distinguish "missing" from "zero").

**`memory_recall` is internal-only, not user-reachable.** No `fredo` CLI subcommand emits it and
`docs/CLI_GUIDE.md` therefore does not list it — the **omission is the statement**, not an oversight:
the variant exists for the plugin's `memory_recall` tool, which is its only caller, and nothing a
user types on a command line reaches it. `project_id` is the scope key, resolved **once** by the
plugin at setup from its setup context and never callable by the model (the tool's argument schema
carries no scope key of any kind). `session_id` is **diagnostic only** (it never participates in
scope, ranking or keying) and serializes as an explicit `null` when absent — no
`skip_serializing_if`, the same spelling `memory_block` pins — and it decodes from either an explicit
`null` or an absent key. `query` is the question in the asker's own words, server-clamped to 512
characters; `limit` is **required on the wire** (so it has no absent-key branch) and is server-clamped
to `1..=20`, with `5` as the plugin's schema default. The answer rides the shipped `CliResponse`
with `data` = the recall payload: `state` (`Present` / `Absent` / `Unreachable` / `Unestablished`),
`rows` and `count` — the last two ALWAYS present, `count` being `rows.len()`, so `0` is a value and
never a missing field. A fault answers a **state**; it is never `CliResponse::err` and never a tool
failure.

**The five-state vocabulary is an IPC/diagnostic contract, not a prompt surface.** The payload's
`state` is exactly `Off`, `Absent`, `Present`, `Unreachable` or `Unestablished`, decided in that
order by the renderer; all five are `memory_block` **payload** states and `fredo::memory::render`
**diagnostic** states. The session's prompt only ever sees block-present or block-absent — every
non-`Present` state answers with no `block` key — so "could not look" (`Unreachable`) and "nothing
there" (`Absent`) stay distinguishable in the diagnostic record and are never collapsed into a
prompt line (and the block itself never says either).

**The agent-memory context hook (`memory_block`'s only caller).** The OpenCode plugin registers a
context hook that fires **once per model request**, while the system-prompt array is being
assembled: it asks the app for this project's block over the pipe and appends the returned `block`
as a **new element after `system[0]`** — the authoritative first element is never rewritten,
reordered or replaced — and appends nothing at all when the reply carries no block. The hook
tolerates an **absent `sessionID`**: the block is project-scoped, so the same question is asked
either way. It never composes or re-formats a line (the block is composed only in Rust), and every
failure path appends nothing.

### IPC Dispatch Flow

```
CLI client (fredo emit ...)
  → connect to local socket
  → send CliCommand JSON
  → dispatch_command()
      └── EmitEvent → dispatch_emit_event()
            → InternalAdapter::enrich(event)  (stamp defaults)
            → IngestClassifierState::ingest_event(&enriched)  (RTDB rows)

CLI client (fredo open-app ...)
  → connect to local socket
  → send CliCommand JSON ({ "type": "open_app", "identity": "..." })
  → dispatch_command()
      └── OpenApp → dispatch_open_app()
            → emit "app-open-request" to the main window  (bounded 5 s wait)
            → webview resolves the identity and opens via the home window opener
            → confirm_app_open_request(outcome) → CLI prints the machine-readable result

Plugin context hook (per model request; internal-only)
  → connect to local socket
  → send CliCommand JSON ({ "type": "memory_block", "project_id": "...", "session_id": ... })
  → dispatch_command()
      └── MemoryBlock → dispatch_memory_block()
            → memory_read::render_memory_block()  (state table, freshness token, cache)
            → CliResponse data = the block payload  (block absent unless Present)

Plugin tool call (per model question; internal-only, the ONE pipe client)
  → connect to local socket
  → send CliCommand JSON ({ "type": "memory_recall", "project_id": "...", "session_id": null,
                            "query": "...", "limit": 5 })
  → dispatch_command()
      └── MemoryRecall → dispatch_memory_recall()  (toggle read from the settings cache)
            → memory_recall::recall_memory()  (four-state decision, ONE 1500 ms bound, no retry)
                  → MemoryStore::search() → MEMORY_SEARCH_SQL  (begin_read_only)
                        served by idx_memory_records_tsv_gin  (the @@ predicate)
            → CliResponse data = the recall payload  (state / rows / count, always all three)
```

---

## Tauri Capabilities

Defined in `capabilities/default.json`:

| Permission | Why required |
|-----------|-------------|
| `core:default` | Standard window management |
| `core:event:allow-listen` | Webview subscribes to Tauri events (fredo-stream-event, llm-token, etc.) |
| `core:event:allow-emit` | Rust backend emits events to webview |
| `core:window:allow-create` | Backend opens new WebviewWindow (terminal) |
| `core:window:allow-close` | Backend closes the terminal window |
| `core:window:allow-start-dragging` | Window drag support |
| `core:window:allow-set-title` | Dynamic window title updates |

### The application command manifest (Spec #3147)

`build.rs` registers an application manifest — `tauri_build::AppManifest::commands(COMMAND_MANIFEST)` — where `COMMAND_MANIFEST` lives in `src/runtime/command_manifest.rs` (the ONE list of registered application commands; `build.rs` `include!`-s the file, so it stays import-free and compiles in both crates). Registering it flips Tauri's IPC authority gate on: `resolve_access` now runs for every command against every window label, and `tauri_build` autogenerates one `allow-<command>`/`deny-<command>` permission per entry under `permissions/autogenerated/` (gitignored build output).

Command access therefore flows through **three** files that must agree — and the overlay window class reaches its own named subset through a **fourth** capability file (Spec #3383):

| File | Role |
|------|------|
| `src/runtime/command_manifest.rs` (`COMMAND_MANIFEST`) | The one list of registered commands; `build.rs` hands it to `AppManifest::commands(...)` |
| `permissions/app/default.toml` | The hand-authored app-manifest **default permission set** — one `allow-<command>` grant per listed command (underscores slugified to dashes) |
| `capabilities/app-commands.json` | Grants that `default` set to `["main", "terminal", "doom", "app-*"]` — the built-in window class |
| `capabilities/overlay-commands.json` | Grants a **named** subset of the same autogenerated `allow-<command>` permissions (never the `default` set) to exactly `["companion-overlay"]` — the third window class (Spec #3383) |

A command reaches a built-in window only through all three. A command registered in `lib.rs` but absent from `COMMAND_MANIFEST` gets no permission, so no capability can grant it and it is denied (and, under `removeUnusedCommands`, dropped) in every window — hence two unit guards in `runtime::command_manifest::tests`: `every_registered_command_is_in_the_manifest` parses the real `generate_handler![]` block out of `lib.rs` and asserts the **superset** direction only (registered ⇒ listed; the reverse is deliberately not asserted because later sub-tasks append entries ahead of their registration), and `every_registered_command_is_granted_to_the_built_in_windows` asserts each registered command is granted and the capability still targets all four built-in labels — with ONE deliberate, named exemption: the overlay-only command (`companion_overlay_ready`, Spec #3383) is granted to the overlay window class and **not** to the built-in windows, because adding it to `permissions/app/default.toml` would hand it to every built-in window. That guard asserts the exemption as an **assertion**, not an absence — the grant exists in the overlay capability, whose window class is exactly `companion-overlay`, and the built-in set does **not** carry it — and carries a non-vacuity control.

**A third-party app's window holds a named companion-host capability set, and nothing else (Spec #3146, re-cut by Spec #3502).** `capabilities/installed-app-commands.json` is the only file whose `windows` list matches an installed label (`["installed-*"]`), and it declares no `webviews` and no `remote`; every other capability (`default.json`, `app-commands.json`, `mcp-bridge-dev.json`, `overlay-commands.json`) matches no installed label. Since Spec #3502 its `permissions` are exactly the ordered eight-entry named companion-host set: `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status` and `allow-installed-app-invoke` — every `core:*` entry lies within the three-entry `core:event` allowlist, and every command outside that named set stays ACL-refused (no `core:default`, no `core:window:*`, no other `core:*`, no voice/STT or order-action grant, no `webviews` reach). **The framed third-party document shares this named companion-host capability set, including `core:event:allow-emit`** — the host window's ACL is its capability set and a frame at the same `fredoapp` origin in the same webview makes the same request shape — and everything outside the named set remains ACL-refused. The boundary is **cardinality plus exact set**, not zero: a second capability matching `installed-*`, an extra permission outside the named set, a `core:*` outside the named event allowlist, or a per-application capability file each removes the guarantee and must be an explicit, reviewed decision (the committed guard pins the ordered named set and its reddening controls fail closed on each widening). `permissions/app/default.toml` is a permission set referenced from a capability, never a capability itself. The declared local backend (Spec #3504) changes nothing in this count: it is host-run and adds no command, no permission entry, no capability file and no `core:*` grant (see *The manifest pin and the declared local backend* below).

`mcp-bridge:default` is **not** part of the production capability: it lives only in `capabilities/mcp-bridge-dev.json`. That capability is inert in a release build because the plugin is registered under `#[cfg(debug_assertions)]` (`src/lib.rs:169-179`) — no bridge port is bound and no bridge command exists. All five capability files (`default.json`, `mcp-bridge-dev.json`, `app-commands.json`, `installed-app-commands.json`, `overlay-commands.json`) are auto-loaded in every build (no explicit `app.security.capabilities` list is used), so release-absence comes from that runtime gate.

**The companion overlay is a THIRD window class (Spec #3383).** `capabilities/overlay-commands.json` is the only capability whose `windows` list is `["companion-overlay"]`, and it grants a **named seven-entry list** and nothing else: `core:event:allow-listen`, `core:event:allow-unlisten`, `allow-companion-binding-get`, `allow-installed-apps-list`, `allow-llm-chat-with-skills`, `allow-llm-chat-with-status` and `allow-companion-overlay-ready`. It holds no `core:default`, no `core:window:*` (create/close/set-title/start-dragging), no `core:app:*`, no `core:event:allow-emit`, no `shell:*` grant and no installed-document access; it matches no built-in pattern and no installed label, so no built-in capability reaches the overlay label and the overlay receives none of the built-in permission set. The two `core:event` entries are the shipped event transport's **minimum**, not a convenience: the `companion-teleport` arrival is a Tauri global event the overlay's own bundle must `listen` for itself, and the host cannot receive on a webview's behalf; `unlisten` is its paired cleanup, without which every overlay remount leaks a listener. Everything about the window itself — geometry, always-on-top flag, position, size, show/hide and teardown — is **host-driven** (`infrastructure/companion_overlay.rs`), so no webview-side setter exists and no `core:window:*` grant is held. `BUILT_IN_WINDOW_PATTERNS` (still `["main", "terminal", "doom", "app-*"]`) and `capabilities/app-commands.json` are **byte-unchanged** by this class: appending the overlay label to the built-in patterns would hand the overlay the union of the built-in sets, which is exactly the over-grant the design refuses, and the overlay's own audit (G-O1…G-O8 in `runtime/capability_guard.rs`) asserts the third class separately — exactly one capability matching it, its ordered window list and its ordered seven permissions, no other capability matching it, no capability spanning both classes, and the built-in class unchanged. The overlay is Fredo's **own** bundle (`index.html?view=overlay`) — never an `installed-<id>` document — so nothing is injected into a third-party document, and the built-in in-window companion path is unchanged. **The overlay class stays shipped and untouched pending its retirement (#3563), and Spec #3502 retires the host-side `installed-*`→overlay re-address:** a companion teleport to an `installed-<id>` window now mounts the companion in that host window from the global `companion-teleport` (the destination window mounts it), and no `companion-overlay` window is created for it; `companion_overlay::close_overlay` stays in the loss path (idempotent).

No capability grants a shell-plugin command: `shell:allow-open`, `shell:allow-spawn` and `shell:allow-execute` were removed because no product source calls the shell plugin (`tauri_plugin_shell::init()` remains registered at `src/lib.rs:167` but is inert without a grant). Backend process spawning uses `std::process::Command` / `portable_pty`.

**CSP and global Tauri.** The production CSP (`app.security.csp`) keeps `script-src 'self' blob: 'wasm-unsafe-eval'` (no `'unsafe-inline'`), retains `style-src 'self' 'unsafe-inline'` for Chakra UI v3 / emotion runtime styles, and leaves `img-src`, `connect-src` and `worker-src blob:` unchanged. **Since Spec #3502 both host policies (`app.security.csp` and `app.security.devCsp`) also carry `frame-src http://fredoapp.localhost fredoapp:`** so the host bundle may frame a third-party `fredoapp` document — no wildcard, no `'self'`, no second origin (asserted by the guard `the_host_csp_frames_only_the_fredoapp_origin`). `app.security.devCsp` is the dev-only policy that still permits `script-src 'unsafe-inline'` for Vite HMR. `app.withGlobalTauri` is `false`, so a shipped webview has no `window.__TAURI__`; product code uses `__TAURI_INTERNALS__` only. The dev-only `tauri.dev.conf.json` override (merged by `tauri dev --config`) restores `withGlobalTauri: true` for the MCP driver in development.

### The `fredoapp` origin (Spec #3147 ST-3)

A third-party app is a **document at an origin the host does not own**. `lib.rs` registers the custom URI scheme `fredoapp` (`Builder::register_uri_scheme_protocol`), which Tauri exposes as `fredoapp://localhost` on macOS/Linux and `http://fredoapp.localhost` on Windows/Android — distinct from the host's `tauri://localhost` / `http://tauri.localhost` and from the dev server's `http://localhost:5174`. Both spellings arrive at the handler with `<id>/<relative>` in the URL path, so routing is path-based and platform-agnostic.

`applications/installed_apps/scheme.rs` owns five things and nothing else:

| Concern | Rule |
|---|---|
| Routing | `/<id>/` serves the app's `entry.document`; `/<id>/<relative>` serves a file **only** if it resolves inside `<id>/files/`; `/__fredo/bootstrap.js` and `/__fredo/beacon` are the two host paths. `record.json`/`manifest.json` live outside `files/` and have no route, so they are unreachable; nothing is ever listed. |
| Integrity at serve time (AC-4.4, CWE-367) | Each requested file is read **once**, that same buffer is hashed, the hash is compared to the install record, and **that buffer** is served. An unrecorded file has no route (the record is the whitelist). |
| The child's policy | The handler authors `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src ipc: http://ipc.localhost; base-uri 'none'; form-action 'none'` on every response. The child's policy is per-document; the host's own policy (`app.security.csp` / `app.security.devCsp` in `tauri.conf.json`) is injected only for Tauri's own asset protocol, and since Spec #3502 both host CSPs carry `frame-src http://fredoapp.localhost fredoapp:` so the host bundle may frame the third-party document — no wildcard, no `'self'`, no second origin (asserted by the guard `the_host_csp_frames_only_the_fredoapp_origin`); the child's baseline policy is unchanged by that directive. `connect-src` keeps the IPC transport reachable deliberately, so an installed app's command attempt is refused by the **ACL** rather than by the network. **Per-document port policy (Spec #3504; re-cut by Spec #3568 ST-4 branch A):** `INSTALLED_APP_CSP` is unchanged and every non-declaring document keeps it byte-identically; while the declaring app's local backend runs, **every `Route::App` response of the running app id** (entry document, module, chunks, eval-worker script) gets the port-bearing policy — the baseline's eight directives in the same order with exactly two changes: `script-src` gains the **conditional `'unsafe-eval'` allowance** (present iff the live probe proved the shipped baseline refuses the circuit-evaluation path; `'wasm-unsafe-eval'` only if the probe separately proved a core path needs it, which it did not) and `connect-src` gains `connect-src ipc: http://ipc.localhost http://127.0.0.1:<port>` — the exact host-chosen port, never a wildcard port (`:*`) and never a second origin (`installed_app_csp_for` / `request_csp`, audited by `audit_installed_csp_with_port`). |
| The served document | The app's HTML with the host-authored `<style>` (the theme custom properties + the panel styles) and `__fredo/bootstrap.js` injected. The bootstrap owns the loading → usable / loading → failure (with Retry) lifecycle, in the same document, at the same origin. Since Spec #3564 the `/__fredo/bootstrap.js` response body is composed of four parts served as one script — the bootstrap, the outline projector, the agent seam and the frame-side relay (`relay.js`) — so the served document markup is unchanged and no extra `<script>` tag is added. |
| **The snapshot uplink** (Spec #3244 ST-7; the outline read pair RETIRED by Spec #3350 ST-6) | `/__fredo/beacon` is a bounded **child→host ingress**: the host `eval`s a reporter (the `theme_push.rs:83-103` statement shape, carrying the shared projector) into an `installed-*` window, the reporter loads a **same-origin sub-resource** `new Image().src = "/__fredo/beacon?nonce=<n>&d=<base64(json)>"` (already permitted by the child policy's `img-src 'self'` — **no CSP change**), and this handler observes it, validates the per-turn **nonce**, and stores the decoded agent snapshot for the companion turn. The ingress treats its payload as **untrusted input**: size-bounded (`BEACON_MAX_BYTES`), nonce-gated with unknown/expired/replayed nonces dropped, a bounded timeout, no unbounded buffering, and a **typed, non-silent** failure — every attempt (accepted or rejected) emits an `installed.beacon.ingress` span into `telemetry_spans`. Since Spec #3502 the third-party app is framed in the host window: the `Webview::eval` lands in the host bundle document (not the framed `fredoapp` document); since Spec #3564 the eval statements call the host document's relay (`window.__FREDO_HOST_RELAY__`), which posts to the framed `fredoapp` document over the host→frame relay so the reporter projects the framed document's DOM and its report returns over the same `/__fredo/beacon` ingress, and the live theme push reaches the framed document over the same relay; the consent-revoke reload is preserved (reloading the host window re-creates the iframe). |

**The fifth concern is a human-approved expansion, not a slip-in.** A second serve under the reserved `__fredo/` segment, and a handler that is now an **uplink** as well as a server, is a security-surface decision **approved by the human on 2026-11-26** (Option A, chosen after a four-option review): the alternative — a host-owned reply **command** — would have added a second command to the installed tier and broken the isolation invariant this section pins. **The beacon adds no grant of its own:** it is granted by no capability (the scheme handler is `Builder::register_uri_scheme_protocol`, never a `COMMAND_MANIFEST` entry) — the capability surface was later re-cut deliberately by Spec #3502 to the named companion-host set (see above), not by this slice. The reserved-path unit pin is **re-cut** (not deleted) to admit `/__fredo/beacon` while every other reserved path stays a miss.

Because the child policy's `connect-src` allows only the IPC transport, the bootstrap loads the app's module with `import()` (`script-src 'self'`), never `fetch()` — a fetch of an app file would be blocked by our own policy.

The theme is inlined at serve time from `installed_apps::theme_state` (an in-memory mirror the host pushes into), so a **correctly-themed first paint needs no IPC**; with an empty mirror a documented system-colour fallback is used. When the entry document no longer matches its pin, the handler serves a host-authored failure document carrying `startupFailure: "integrity_mismatch"` — not one byte of the mutated document, and never an HTTP error page no script can decorate.

Every request emits one `tracing` line on target `fredo::installed_apps` with message `installed-app serve`, the request `url`, and a `mode` field (`released | development | none`) — the host-side instrument the QA serve-line receipt greps for, and the host's own identification of *what* it is serving. `mode` is on **every** request for a third-party app (the entry document, its module, an icon, a retry re-serve), resolved through the same presence check the painted surfaces read; a request that names no third-party app (`/__fredo/bootstrap.js`, the beacon uplink) carries `none`, so an absent value is never ambiguous with `released` (Spec #3241, R-3.5).

### Installing a package, and the window it opens (Spec #3147 ST-2 / ST-4)

**Install is a pure file operation.** `installed_app_install` reads a user-picked `.zip` and writes a validated, hashed, **inert** tree under `<app_data_dir>/installed-apps/<id>/` — `manifest.json` (the normalized manifest), `record.json` (the file → SHA-256 pins) and `files/` (every package file at its archive-relative path). Nothing in the package is interpreted as code, a command, or a URL: the manifest is decoded with `serde_json` and nothing else, so the "nothing is executed" property holds by construction. The directory tree **is** the registry (there is no central index), so one corrupt record can only corrupt one application.

**Development builds (Spec #3241).** A package can also be loaded as a **development build** through `installed_app_install_development`, which is the same pipeline plus one file: `<id>/development.json` (`{"version":1,"development":true}`), written **into the staging directory** before the rename. The mark is therefore published by the same atomic move that publishes the application — a development build that exists unmarked is not constructible, and a failed development install leaves no marker behind. **Presence IS the fact**: an absent marker means a normal install, and a present-but-unreadable or unknown-version file still reads *development* (the fail-safe direction — the file can only exist because a development install created it, and a normal install never writes it). The mode is a **host-side load decision and never a package declaration**: it is not a `fredo-app.json` key, `MANIFEST_TOP_LEVEL_KEYS` is unchanged, and no generator can emit a "development package". It is carried on the projection as `InstalledAppEntry.mode` (`released | development`, **always present**, exactly like `state`/`capabilities`), read once per directory inside `list_installed_resilient` so every consumer inherits it. It also marks the two host-side identification surfaces: the OS window title becomes `Development — <displayName>` (the marker **leads**, because an OS title bar elides the tail at the 560 px minimum width) and the served document carries a host-authored fixed band reading `Development build — not a normally installed application.` **The mode never enters the authority path** — `read_authority_grants` reads only the canonical manifest and the consent file, so a development build has exactly the reach of the same archive installed normally; the command is granted to the built-in window class only, and the 22-code refusal vocabulary is unchanged (a development install reuses it).

The rules that refuse a package are Fredo's own, not a crate's sanitizer: entry names are rejected (not silently relocated) for absolute/drive/UNC prefixes, backslashes, NUL, empty/`.`/`..` segments, link or any non-regular entry type, and the host-reserved `__fredo/` segment, followed by a normalize-join containment check. Three budgets are validated over the archive's **declared** sizes before any payload is read — 4,096 entries, 256 MiB total, 64 MiB per file — and re-enforced while writing, so a lying header cannot fill the disk. The whole install is staged in a sibling directory and renamed into place only when every byte is on disk, so a refusal (including a mid-copy I/O failure) leaves no partial `<id>/`.

**Every open resolves first, then builds a separate native window.** For an installed package, `installed_app_open` re-verifies the whole install record *before* any window exists, so a tampered file reports `integrity_mismatch` on the surface the user clicked from rather than inside a child document; a **folder-sourced** app has no install record to verify — its declaration is the user's own `fredo-app.json`, re-read and re-validated at open (an unreadable or vanished folder is refused, never served from missing bytes) — so no integrity property is claimed for it. A resolved app opens in its own native window labelled `installed-<id>` built at the host route — `WebviewUrl::App(installed_app_host_route(id))`, i.e. `index.html?view=installed-app&id=<id>` — so the window loads Fredo's own bundle, which renders the `InstalledAppHost` route: a full-viewport cross-origin `<iframe>` at the third-party app's `fredoapp` document URL (`<origin>/<id>/`, with the static `installed-app-host-unknown` fallback for an invalid or absent id). The former `WebviewUrl::External(<origin>/<id>/)` build was retired by Spec #3502; the window-build audit now asserts the host route (one `WebviewWindowBuilder::new`, zero `WebviewUrl::External`, one `WebviewUrl::App` carrying `installed_app_host_route`, with an inverted reddening control). Re-opening focuses the one existing window (per-app singleton); closing destroys the window, and destroying the window is how a third-party app stops running (there is no `unmount` in the contract). No installed window of any kind exists at startup.

**The third-party warning and recorded acknowledgement (Spec #3463).** Installing or opening a third-party app is gated on an explicit user-facing insecurity warning and a recorded acknowledgement, per the human-accepted trust-model condition that any relaxation of the installed tier's isolation is acceptable only behind that warning and acknowledgement. **The condition is extended by Spec #3502's relaxation:** the third-party app now opens as a Fredo app (the host-route window framing its `fredoapp` document, with the named companion-host capability set the framed document shares) **behind this same warning and acknowledgement gate** — an unacknowledged third-party app never opens as a Fredo app (it returns `acknowledgement_required` and builds no window), and a declined acknowledgement opens nothing. The Settings install actions (`Install application package...`, `Load development build...`) and the Launcher open / "Send Fredo over" paths present one shared `role="alertdialog"` warning dialog (`shared/installed-apps/ThirdPartyWarningDialog.tsx`) with explicit acknowledge and decline controls; nothing is picked, installed, opened, bound or teleported until the user explicitly acknowledges, and declining shows a visible decline message (`installed-apps-install-declined` in Settings, `launcher-installed-app-open-declined` in the Launcher). On the host side, `installed_app_install` and `installed_app_install_development` require the `acknowledgement` token `third-party-insecure-v1` (anything else is an IPC argument refusal before the archive is read, the picker opened or the install root touched) and record the acknowledgement for the installed id on success; `installed_app_open` returns `opened` or `acknowledgement_required`, taking an optional `acknowledge` flag (`{ appId, acknowledge: true }` only when acknowledging) and recording the acknowledgement for that id before continuing the normal open flow, while `acknowledgement_required` builds, focuses or presents no `installed-<id>` window. The recorded acknowledgements live in the host-owned acknowledgement store `acknowledgement.rs` (`<app_data_dir>/installed-apps-acknowledgements.json`, version 1, fail-closed reads on missing/corrupt/unknown-version, atomic writes); removing an application forgets its acknowledgement best-effort.

**The advisory companion security check (Spec #3491).** `installed_app_security_check` reads a picked third-party package as data (the ZIP index, the validated `fredo-app.json` manifest and bounded text excerpts — never executing a package file, writing no file and doing no network I/O) and returns a brief advisory report from the in-process companion: one overall result (`pass`, `not_pass`, or `could_not_complete` with one closed reason — `companion_unavailable | companion_not_ready | timed_out | unusable_output`), at most three sanitized findings (`finding` + `whyItMatters`, 240-char cap, control-stripped, secret-redacted), and no raw model reply, prompt, internal instruction or secret material. It is advisory only: the result vocabulary is never an `InstalledAppRefusalCode` (the 22-code set is unchanged), it installs nothing, never blocks an install, and a companion that is unavailable, not ready, timed out or returns unusable output is reported honestly as `could_not_complete`, never as `pass`. The command reaches the engine through the `infrastructure/companion/one_shot.rs` seam (`EngineCompanionOneShot` adapter in `llm_server`, wired in `lib.rs`; no cross-application import), refuses `NotReady` when the engine is unhealthy without lazily starting it, shares `validate_archive_for_install` with the install path so existing archive/manifest/already-installed refusals are byte-identical and come first, and is granted to the built-in window class only — `installed_app_security_check` is not in the `installed-<id>` window's named companion-host permission set (`capabilities/installed-app-commands.json`), so an installed window cannot reach it. **The user-visible report dialog, legend and install/decline decision ship in the same flow (Spec #3531).** On both install paths (`Install application package...` and `Load development build...`), after the user acknowledges the #3463 warning, Settings invokes `installed_app_security_check` with no `archivePath` (so the native picker opens once) and, when a report resolves, opens the shared `SecurityCheckReportDialog` before any install command runs. The dialog shows the package identity, the overall result as a visible text word — `Pass` or `Not pass` for a completed check, and `Could not complete` (never `Pass`) when the check could not complete — up to three plain-language findings (`finding` + `whyItMatters`), and an always-present legend stating this is only a small-model security check, not a guarantee or a full audit, and that the decision to install is the user's. The report is advisory, never a gate: the install and decline actions remain available for every result (`Not pass` and `Could not complete` never block an install), the user's install choice is the only caller of `installed_app_install` / `installed_app_install_development` and passes the report's resolved `archivePath` (no second picker), declining (or Escape/backdrop) installs nothing and renders the `installed-apps-security-declined` strip, a dismissed picker closes the flow silently, and a rejected check renders the existing `InstalledAppRefusal` with no report dialog.

**The manifest pin and the declared local backend (Spec #3504).** A third-party app may declare a **local backend** — a program from its own package that Fredo starts for the app, bound to loopback, and stops with it. The declaration is `capabilities.localBackend` (closed key set `["entry"]`), legal at `manifestVersion: 4` only (a v1–v3 manifest carrying it is refused `manifest_unknown_field` at `capabilities.localBackend`), whose presence declares the host-only capability id `high-risk.local-backend` — its ONE declaration route; listing it in `capabilities.highRisk` is refused `manifest_invalid_field` at `capabilities.highRisk[i]`. The capability vocabulary is the closed five ids (`data.tables`, `high-risk.database-query`, `high-risk.database-reset`, `high-risk.process-spawn`, `high-risk.local-backend`), `HOST_ONLY_CAPABILITIES` is the one-member set, `DISPATCH_TABLE` is unchanged (eight rows), and `CapabilityRefusalCode` stays six. The capability is consent-gated per application at start time (a grant never starts a live window's backend; the next open does). The host launches the resolved absolute entry path inside the package's own serve root **directly** (no shell, no `PATH` lookup), on a host-chosen ephemeral `127.0.0.1` port with a fresh per-instance bearer token (`Authorization: Bearer <token>`), verifies the declaration before launch, keeps at most one instance per app, and stops it (process tree killed, bounded) on window close, disable, remove, consent revoke and Fredo exit; a failed start opens the app in the `failed` state with a `LocalBackendRefusalCode` (`entry_missing`, `manifest_not_pinned`, `integrity_mismatch`, `start_failed`). The exact env set is `FREDO_LOCAL_BACKEND_PORT`, `FREDO_LOCAL_BACKEND_TOKEN`, `FREDO_LOCAL_BACKEND_DATA_DIR` and `FREDO_LOCAL_BACKEND_PACKAGE_DIR`, with `current_dir` the per-app data directory `<app_data_dir>/installed-apps-backend-data/<id>/`. While its backend runs, every `Route::App` response of the running app id (entry document, module, chunks, eval-worker script) gets the port-bearing CSP — the baseline with the conditional `'unsafe-eval'` allowance in `script-src` (present iff the live probe proved the shipped baseline refuses the circuit-evaluation path; `'wasm-unsafe-eval'` only if separately proven, which it was not) and the exact loopback origin in `connect-src`; `INSTALLED_APP_CSP` is unchanged and every other document keeps it byte-identically. **The manifest-integrity precondition is met in the same change:** `record.json` carries `manifestSha256` over the canonical `manifest.json` bytes, `read_manifest_file` verifies that digest before parsing (verify-then-parse over one buffer) and the pre-open verification (`scheme::verify_install`) verifies it when present, so a tampered manifest is refused `integrity_mismatch` before a window exists (a legacy record with no pin still lists and reads its manifest; the local-backend start refuses it `manifest_not_pinned`); for a folder-sourced app, `fredo-app.json` is pinned at consent grant in `<app_data_dir>/installed-apps-declaration-pins.json` (`{ "version": 1, "pins": { "<id>": "<sha256 hex>" } }`, fail-closed read, atomic write) and verified on every declaration read while a pin is recorded (mismatch → `integrity_mismatch`, zero reach). The backend runs as the user, with the user's own OS privileges, and there is **no OS sandbox**; the local backend adds no command, no permission entry, no capability file and no `core:*` grant — the manager (`local_backend.rs`) is host-internal state reached only from the host's lifecycle hooks.

**Theme.** The active theme's resolved CSS custom-property values are captured in the host (`shared/installed-apps/themeCapture.ts`), validated and mirrored backend-side (`theme_push.rs`), inlined into the served document at serve time (so a correctly-themed first paint needs no IPC) and re-evaluated into every live installed window on change. **Since Spec #3502 the third-party app is framed in the host window, so the `Webview::eval` lands in the host bundle document (not the framed `fredoapp` document); since Spec #3564 the theme eval statement calls the host document's relay (`window.__FREDO_HOST_RELAY__`), which posts the theme payload to the framed `fredoapp` document over the host→frame relay, so live theme push reaches the framed document and applies through its `window.__FREDO_APPLY_THEME__` hook without a reload; the host route's own canvas re-tints with the user's theme.**

### The addon folder: the second third-party source (Spec #3503)

Beside a package, a third-party app can be **read in place from a user-chosen addon folder**. The folder is a host-owned document `<app_data_dir>/installed-apps-addon-folder.json` (a sibling of `installed-apps/`, of the consent file, the lifecycle state and the acknowledgement store — never inside an integrity-pinned `<id>/` tree), read **fail-closed** (missing, unparseable or unknown-version reads as *no addon folder configured*). Discovery reads only the folder's **direct subdirectories** and each one's `fredo-app.json` plus the two entry files it names — it never recurses into a sub-subfolder, never follows a symlinked subfolder and never reads outside the configured root — and each app is listed under the `id` its manifest declares (the folder's own name is not the identity; a folder declaring one of the seven in-build ids is refused `id_reserved` and not listed). The folder source travels the **same** open path and the **same** authority path as a package (ONE resolution shared by the open path, the `fredoapp` handler and the installed-tier dispatcher, with no addon-specific branch), adds **no** command, permission entry or capability file of its own, and is subject to the **same** #3463 warning-and-acknowledgement gate; its `installed-<id>` window holds the same named companion-host capability set as a package app's (`capabilities/installed-app-commands.json`, re-cut by Spec #3502), the framed document shares that set, and every command outside it remains ACL-refused.

**The trust premise — stated as what the folder arm DOES, never as a denial.** A folder the user chooses is **user-managed**: the app's bytes are the user's and the user is their author, so there is **no whole-file hash pin for the app's own files — and none is claimed** (the per-file SHA-256 record is the *package* source's property, verified at serve for a package) — with ONE exception (Spec #3504): a folder-sourced app's declaration (`fredo-app.json`) is pinned at consent grant for `high-risk.local-backend` in `<app_data_dir>/installed-apps-declaration-pins.json` (`{ "version": 1, "pins": { "<id>": "<sha256 hex>" } }`, a sibling of `installed-apps/`, read fail-closed, written atomically), verified on every declaration read while a pin is recorded (mismatch → `integrity_mismatch`, zero reach), dropped on revoke, and re-pinned on a later grant. What the folder arm enforces is: **confinement** to the app's own folder by the relative-traversal rule (a request is served only when its **own** path resolves, with no traversal, to a regular file inside the serve root of the application named by its first path segment, and a folder-sourced app's own `fredo-app.json` is never served); **single-root resolution** (app folders are read from the configured folder only, besides the `<app_data_dir>/installed-apps/` registry of already-installed packages); and a **declaration re-read and re-validated at each surface that depends on it, failing closed to zero reach when it cannot be read**. A folder-sourced app's declaration is therefore protected by that integrity pin while the capability is granted, not by an absence of file writes: the local backend a declaring app may run is host-started from the app's own folder and runs as the user with the user's own OS privileges (no OS sandbox), so it is contained by package-contained code, loopback-only reachability, the per-instance token and the host-owned lifecycle rather than by isolation. This is **not** per-caller isolation and none is claimed — the handler is id-keyed, so a same-origin request naming *another* valid app id resolves to **that** app's own files, exactly as it does for a registry-sourced package, and that shared-origin, id-keyed model is unchanged by this spec.

### Third-party applications: what slice 1 does not do

These are deliberate, accepted scope boundaries of the third-party tier (Specs #3147 and #3146) — not defects:

| Limitation | Why it holds |
|---|---|
| A third-party app cannot join the keyboard/navigation dispatch tree. | Its launcher entry is a plain button, and the installed document is a separate cross-origin document framed in its `installed-<id>` host window — it opens through `openInstalledApp(id)` and is driven by the pointer inside that document, so nothing a third-party app does reaches the host window's keyboard handling. |
| A third-party app cannot declare backend **commands** of its own. | `manifestVersion: 1` **does** define `capabilities` — it is the schema's eighth key (`manifest.rs:186-195`) — but a package declares capabilities, never commands. `capabilities.version` is `1` (`mod.rs:130`), the vocabulary is the closed five ids — `data.tables`, `high-risk.database-query`, `high-risk.database-reset`, `high-risk.process-spawn` and `high-risk.local-backend` (Spec #3504, host-only: no dispatch row) (`authority.rs:81-145`) — and the `installed-<id>` window's named companion-host capability set grants `installed_app_invoke` (alongside the companion-host entries; everything outside the named set stays ACL-refused), so a third-party app can invoke only the eight dispatchable actions its own manifest declared (`dispatch.rs:91-100`). A declared local backend (Spec #3504) is host-run and adds no command of its own: the host starts and stops it (`local_backend.rs`), and it is not reachable through `installed_app_invoke`. An absent `capabilities` key is **zero reach**, not a permissive default (`manifest.rs:886-897`). |
| A third-party app opens only in its own `installed-<id>` window — never inside the main window. | The window is built at the host route and frames the `fredoapp` document in a cross-origin iframe; the main window's document does not frame a third-party app. |
| Re-opening re-fetches and re-evaluates the app's module every time. | Closing destroys the document, and each response carries `Cache-Control: no-store` so a re-verified document is never served from a cache. There is no module cache across close/reopen, so the first-open cost is paid on every open. |
| Package artifacts are **unsigned** in v1. | There is no registry, update, or signature path. Trust in a package is the user's judgement at install time; the per-file SHA-256 record is verified at load to detect **post-install tampering**, which is a different guarantee from proving who authored the bytes. |

### Third-party applications in the UI: the second trust tier (Spec #3147 ST-6)

A third-party app is **never** a registered Fredo application. That is the whole point of the two-tier model: an app that arrived as a package (or that is read from the addon folder, Spec #3503) must not become an in-build app merely because it loaded successfully.

**One app inventory, two labelled source classes, one way to open (Spec #3503, AC3) — stated as what the USER observes, never as a claim about the machinery behind it.** The launcher shows every app Fredo offers through **one** app list, each entry carrying its **source class** — `in-build` for an app Fredo ships with, `third-party` for a package the user installed or an app folder read from the user's addon folder — as a **worded** badge *and* in the entry's composed accessible name (never by colour alone), and the user opens an entry of either class the same way: by activating it. The two classes are deliberately **not** equivalent behind that surface, and the paragraphs above say how: an in-build app renders Fredo's own bundle and holds the built-in capability surface, while a third-party app is a `fredoapp` document framed in its `installed-<id>` host window, whose named companion-host capability set the framed document shares (everything outside that named set is ACL-refused). The one list is the user-facing claim; the named companion-host boundary is the security claim (`docs/SECURITY.md` § Tauri Capabilities).

**The separate registry.** `apps/ui/src/shared/installed-apps/` holds a module-scoped registry with `getInstalledApps()`, `subscribeInstalledApps(listener)`, `refreshInstalledApps()`, `recordInstalledApp(entry)` and the `useInstalledApps()` / `useInstalledAppsStatus()` hooks. The directory is `shared/` **deliberately**: `applications/allApplications.ts` eagerly globs `./*/index.ts`, so any directory under `applications/` is auto-imported into the host bundle. Nothing in `shared/installed-apps/` calls `registerApplication()`, and `getApplications()` (the pinned seven-id set) cannot observe an installed app.

**Where the two entry points live.**

| Surface | File | What it does |
|---|---|---|
| Settings → Third-party apps | `applications/settings-app/components/InstalledAppsSettings.tsx` | A **static** section of `SettingsSurface.tsx`, placed in the **Applications** group (second, after Apps; NOT a `SettingsContribution` — it is a static section of the shell, not an in-build-registry contribution resolved by `resolveSettingsContributions`). Chooses a package (`installed_app_install`), renders the named refusal or a success strip, and lists the installed packages with their state; since Spec #3503 it also carries the **addon-folder block** (Choose folder / Change folder / Clear, the folder's own condition stated plainly, and the per-app invalid-folder and shadowed-id rows) and lists the apps read from that folder alongside the packages. Each row carries its management controls — Turn off / Turn on (`installed_app_disable` / `installed_app_enable`) and Remove (`installed_app_remove`, after a data-disclosure dialog) — and there is deliberately **no Open control** here — one open surface. |
| Launcher → the `THIRD-PARTY APPS` shelf | `applications/home/components/launcher/LauncherInstalledAppsSection.tsx` | A **sibling** of `LauncherAppGrid` in `LauncherShell.tsx`, gated on the same `engaged` flag and rendered only when its filtered list is non-empty. Each entry is an ordinary `chakra.button` calling `openInstalledApp(id)`; opening a third-party app is a plain pointer activation that launches the app's own native window, so the host window's keyboard handling never sees it. |

**The development-mode mark on both list surfaces (Spec #3241).** Both surfaces render the mode through **one** component, `apps/ui/src/shared/installed-apps/InstalledAppModeBadge.tsx`, so the painted word cannot drift between them. It is text-bearing (never colour-only), takes a **required** `testId` prop (each surface owns its own bound hook — `installed-apps-entry-mode` / `launcher-installed-app-mode`) and a `size` (`row` | `shelf`), and renders **nothing at all** for `released` — the absence IS the released state, so an unmarked row/entry is byte-identical to what it was before this feature. Both surfaces also carry `data-app-mode` (`released | development`) on the row/entry, **always present**, as a **separate** fact from the lifecycle `data-app-state` (the two never fold together: a turned-off or failing development build is both). The launcher entry marks **two channels of one carrier** — the painted chip *and* the button's accessible name, because `aria-label` replaces the subtree's accessible name: the ONE composer `appInventoryAccessibleName(entry)` (`shared/app-inventory/appInventory.ts`, Spec #3503 ST-3 — it **retires** the former `installedAppEntryAccessibleName`) now ALWAYS carries the entry's **source class** as a worded clause — `<displayName>, in-build app` for an in-build entry, `<displayName>, third-party app` for a third-party one — and retains the development clause **third**: `<displayName>, third-party app, development build` for a development build (lower-case `development build`, a deliberately spoken form — a mid-name capital can be spelled out by some readers). A released entry's accessible name is therefore **no longer** the bare `displayName`, byte-identical to before: the class clause is always present, because both tiles' `aria-label` masks their subtree and a painted badge alone is never announced (R-3.1). The settings pane also carries the shipped way to *load* a development build: `installed-apps-install-development-button`, a text button whose visible label IS its accessible name (`Load development build...`).

**States the settings pane distinguishes.** `loading` (skeleton rows), `empty` (`installed-apps-empty`, and the list is NOT rendered — the shipped absence rule), `populated`, `refusal` (F1–F6, `role="alert"` + `data-refusal-code`), `success` (`role="status"` polite), and **`list-load-failed`** — a failed list read renders the shared `SettingsErrorState` (`installed-apps-list-error`) carrying the frozen `data-refusal-code` and a Retry action, never a blank pane and never the empty state, so "nothing is installed" and "listing broke" can never be confused.

**Refusals live on TWO surfaces, one per code, never both.** The 22 codes split into the install-time families F1–F6 (rendered in the settings pane by `InstalledAppRefusal`) and the load-time families F7–F8 (`integrity_mismatch`, `integrity_record_corrupt`, `id_not_installed`, `id_is_installed_app`). F7–F8 are refused **before any window exists**, so the failure has no child document to live in — it is reported by `InstalledAppOpenRefusal` in the launcher (`launcher-installed-app-error`), the surface the user clicked from. Both read the ONE family → severity table in `refusals.ts`, and the copy map (`INSTALL_REFUSAL_COPY`, 22 sentences) is pinned by a completeness + distinctness unit test.

**The command transport.** `shared/installed-apps/client.ts` wraps the five commands (`installPackage`, `listInstalledApps`, `openInstalledApp`, `closeInstalledApp`, `pushTheme`) through `adapterBridge.invoke()` — no static `@tauri-apps/api` import. A rejection is narrowed into a typed `InstalledAppsCommandError` carrying one of the 22 frozen codes, and `installedAppErrorFrom` turns ANY caught value (a raw wire object, a string, `null`, an absent-key `field`) into a renderable `{ code, detail, field? }` — so a malformed rejection can never crash a pane.

**The absent-key rule reaches the DOM.** `InstalledAppEntry.description` and `InstalledAppError.field` arrive as **absent keys** (never `null`) when unset; the pane renders the description line only when the key is present, so no `undefined`/`null` leaks into a row.

**Lifecycle state and management (Spec #3144).** Each row shows one state word — `Working`, `Failing` or `Turned off` (`data-app-state` ∈ `working | failing | disabled`, precedence `disabled > failing > working`) — and `working` is a claim about the host's *record* ("no recorded failure"), never a claim that the application is running. The state lives in ONE host-owned file, `<app_data_dir>/installed-apps-state.json` (a sibling of the registry and of the consent file, never inside an integrity-pinned `<id>/`), versioned `1` and written atomically; a missing, corrupt or unknown-version file reads fail-closed as "nothing disabled, nothing failed" (it can only ever remove a refusal, never create reach). `InstalledAppEntry` carries the additive `state` (required) and `failureCode` (absent key unless `failing`, one of `integrity_mismatch | integrity_record_corrupt | io_error`) members. **The listing is per-directory resilient:** one damaged `record.json`/`manifest.json` produces a `Failing` row carrying its witness code and never hides the other applications (the shipped `list_installed` aborted the whole listing on one damaged install — that defect is fixed by `list_installed_resilient`). **Turn off** records the disabled flag and closes the application's window; the open path refuses a turned-off application with the reused `id_not_installed`, creates no window and records no outcome; **Turn on** needs no Fredo restart (the state is re-read per call). **Remove** closes the window, removes the install directory (rename aside into `<app_data_dir>/installed-apps-removing/`, then delete — a failed removal is never half), drops the application's grants and its lifecycle record, and **KEEPS its stored data**; the dialog discloses the kept-data outcome before the confirm. **No new refusal code is added** — the 22-code vocabulary is frozen, and a lifecycle IO failure reuses `io_error`.


---

### Settings → Credits (Spec #3206)

Settings gains a static **Credits** section — the last item of the static nav group (after Third-party apps, before the registry-driven `Applications` group). It is a legal reference document rather than a console: the third-party components Fredo bundles or depends on, Fredo's own dual licence with both texts readable in-app, the CC BY 4.0 design reference, and the DOOM trademark / non-affiliation notice, in the canonical doc's own reading order.

**One content authority — generated, never hand-copied.** The pane renders `apps/ui/src/applications/settings-app/credits/credits.generated.ts`, produced by `scripts/generate-credits.mjs` (root script `pnpm credits:generate`) from the canonical `docs/THIRD_PARTY_NOTICES.md` (§1–§4 and §7 only; §5–§6 contribute nothing) plus the root `LICENSE-MIT` and `LICENSE-APACHE-2.0`. The artifact is **checked in**, and no build step regenerates it — deliberately: CI runs `build` before `test:run`, so a build-time regeneration would make the drift gate vacuous. `credits/__tests__/creditsGenerator.test.ts` byte-compares the committed artifact against a fresh generation (both sides EOL-normalised) and **fails the suite on drift**, naming the regeneration command, while the generator itself fails closed on a doc shape it cannot read.

**Files.** `applications/settings-app/credits/CreditsSettings.tsx` (the pane), `credits/externalLink.ts` (the ONE `adapterBridge.invoke('open_external_link')` seam — no client-side URL validation, so there is exactly one authority), and the generated module. Every activatable affordance is a `Button` that calls the backend command: the pane contains no `<a href>` and no `target="_blank"` — a same-tab anchor would navigate the Settings document away (`default-src 'self'` does not restrict top-level navigation) and `_blank` is cancelled by wry. Licence bodies are plain `<pre>` text, never markdown-rendered and never linkified, so an `http://` address inside a licence text cannot become activatable. The command's accept/refuse posture is documented in `docs/SECURITY.md` § Opening an external link.

**Shared section design language (Spec #3471, extended #3488).** The section renders on the shared Settings section foundation: `apps/ui/src/applications/settings-app/components/SettingsSectionPrimitives.tsx` (`SettingsSectionHeader`, `SettingsSectionGroup`, `SettingsSettingRow`, `SettingsControlField`, `SettingsAdvancedDisclosure`, `SettingsResetButton`, and — #3488 — `SettingsDestructiveConfirm`) and `SettingsSectionStates.tsx` (`SettingsLoadingSkeleton`, `SettingsEmptyState`, `SettingsErrorState`, `SettingsStatusRegion`) — both token-only and in the `AUDITED_FILES` literal scan. Credits composes `SettingsSectionHeader` (`variant="heading"`) for its `h2` + subtitle and four `SettingsSectionGroup`s for its `h3` groups; its one runtime error state — the refused upstream link — renders inline under the clicked control through `SettingsErrorState` (`testId="credits-link-error"`, `role="alert"`, `data-refusal-code`) instead of a bespoke error block, while the pane's own heading level stays `h4`. `settingsCatalog.ts` exports the additive `SettingsAnchorProps` / `settingsAnchorAttributes` anchor hook (spread on the shared row/field primitives' root, composed by the unchanged `SettingsSectionShell` lookup); `settingsService.set` returns `SettingsWriteResult` (`{ ok: true }`, or `{ ok: false, error }` with the rejection verbatim and never rejecting) so a failed write can surface at the control, preserving every existing key, default and serialization.

**Shared reset + destructive-confirmation contract (Spec #3488).** `SettingsResetButton` keeps its shipped icon trigger (with `variant="text"` adding a labelled outline trigger, and the exported `SETTINGS_SECTION_RESET_LABEL` naming a section reset) and its `role="alertdialog"` confirmation (initial focus Cancel, focus return to the trigger or the section `h2`, default `settings-reset-dialog`). Setting `acknowledgeLabel` adds an acknowledgement checkbox (`settings-reset-ack`) that resets unchecked on every open and gates the confirm until checked. `SettingsDestructiveConfirm` is the ONE destructive-confirmation primitive for irreversible actions: a `role="alertdialog"` modal whose initial focus is Cancel, whose Cancel/Escape/dismiss calls `onCancel` and performs nothing, whose acknowledgement gates the confirm, whose `onConfirm` fires at most once, whose `busy` disables both actions and suppresses dismissal, and whose `error` renders an inline verbatim `role="alert"` line. Both title their dialog with `Dialog.Title` (never a heading element) and carry `_motionReduce` suppression; the default `settings-destructive-*` testids are pinned by unit tests.

---

## Tauri Commands

All commands registered in `generate_handler![]` in `lib.rs`:

> **Registration is not grant.** Since Spec #3147 an application manifest is registered in `build.rs`, so a command in this table reaches a window only if it is also in `COMMAND_MANIFEST`, granted by `permissions/app/default.toml`, and the window matches `capabilities/app-commands.json` (the built-in class). See [The application command manifest](#the-application-command-manifest-spec-3147) above.

| Command | Application | Description |
|---------|---------|-------------|
| `subscribe_events` | rtdb | Register RTDB row queries (async; registers live subs, returns queryIds, drains the snapshot in the background — F-33) |
| `unsubscribe_events` | rtdb | Unregister queries; discards pending deliveries (no post-unsubscribe emission) |
| `stream_health` | rtdb | Read-only ingest-pipeline liveness probe → `{seq, ingestConnected, ageMs, forced, ingestFailure?}` (Spec #3064; the optional `ingestFailure {receiver, port, code, message}` is added by Spec #3194 and is **absent** unless a receiver failed to start); returns `Err` under the inert-by-default `FREDO_STREAM_HEALTH_FORCE=down` test seam |
| `application_data_declare` | ApplicationData | Idempotent declare + schema-aware materialization of application-owned tables (returns per-table revision/created) |
| `application_data_read` | ApplicationData | Read current rows for a scope with the scope `version` and the resolved retention bound (rows + version are taken atomically) |
| `application_data_watch` | ApplicationData | Register a table/record/query watch with optional field narrowing and an optional atomic initial snapshot; returns the watchId |
| `application_data_unwatch` | ApplicationData | Stop the named watches only; every other watch keeps delivering |
| `application_data_write` | ApplicationData | Write application-owned columns on a declared row (an unchanged value is a silent no-op — no version bump, no notification) |
| `application_data_delete` | ApplicationData | Delete a declared row and tombstone it (emits a removal; the projection never re-creates it) |
| `save_setting` / `get_setting` | settings | Persist/retrieve KV settings from SettingsStore. `save_setting` (and `save_control_setting` on the control plane) validates the THREE sensitive path keys — `llama_server_companion_dir`, `terminal_copilot_path`, `terminal_pwsh_path`: a non-empty value must be absolute, control-character-free and `..`-free; every other key is stored unchanged (Spec #3078; `llama_server_path` was removed with the out-of-process runtime in #3141, and any persisted value is inert and never deleted) |
| `open_external_link` | settings | Hand a validated `https` URL to the OS default browser → `()`, or a typed refusal — `external link refused: <code>` (`not-https` / `malformed` / `no-host` / `userinfo` / `loopback-host`) decided PURELY before any I/O, or `external link failed: <os error>` after the hand-off was attempted. The only webview-reachable OS-launch path (Spec #3206; see `docs/SECURITY.md` § Opening an external link) |
| `open_terminal_window` | terminal | Resolve binary, open PTY, spawn child |
| `list_terminal_sessions` | terminal | List terminal session status |
| `get_pty_buffer` | terminal | Return buffered PTY output |
| `write_pty_input` | terminal | Write keyboard input to PTY |
| `resize_pty` | terminal | Resize PTY to new rows/cols |
| `close_terminal_window` | terminal | Kill child, release PTY, close window |
| `check_cli_installations` | setup | Detect the OpenCode CLI and its major — `opencode: false` when the major is below the supported minimum or cannot be determined — plus the global Fredo plugin's presence |
| `install_plugin` | setup | Copy the plugin artifact into the global plugins directory (`~/.config/opencode/plugins/fredo.js`), gated on OpenCode 2 and failing loud when the artifact is absent; the copy is hash-guarded (an unchanged re-install writes nothing); it never stops or restarts OpenCode's background service; returns the one `[fredo] …` line naming the resolved file |
| `get_plugin_source_path` | setup | Return bundled plugin source path |
| `check_fredo_in_path` | setup | Check if `fredo` is on PATH |
| `add_fredo_to_path` | setup | Add Fredo to system PATH |
| `check_otel_configured` | setup | Report whether the capture point (the global Fredo plugin) is installed |
| `configure_otel` | setup | Not required — idempotent no-op; writes no environment variable |
| `get_setup_plan` | setup | List pending setup steps (`skipped` / `needed` / `blocked`) carrying the OpenCode version-gate message |
| `check_all_setup` | setup | Run all setup checks (`opencode` = `error` with the gate message; `otel` = `ok`, not required) |
| `run_setup_step` | setup | Execute a single setup step |
| `check_model_files` | setup | Report per-file state for the three required model files (legacy `gguf_exists`/`mmproj_exists` fields preserved) |
| `download_model` | setup | Download the three required model files with per-file progress, skip-present, HTTP `Range` resume, and streaming SHA-256 verification |
| `check_companion_readiness` | setup | Report the Companion prerequisite set — the required model files are the ONLY one since #3141 — and overall readiness |
| `stt_list_devices` | voice | Enumerate cpal input devices, mark the system default, and report the persisted selection |
| `stt_start` / `stt_stop` / `stt_cancel` / `stt_status` | voice | Drive the single app-global model-audio capture session (typed `SttErrorCode` on every failure; a duplicate start is an idempotent `alreadyListening`) |
| `launch_llama_server` | llm_server | Bounded in-process engine start; returns the typed `CompanionEngineStartResult` (`success` / `code` / `detail` / `backend` / `devices`) — always resolves, never hangs |
| `start_companion_engine` | llm_server | The explicit companion start command — the SAME bounded start body as `launch_llama_server`, returning the same typed `CompanionEngineStartResult` (always resolves, never hangs) |
| `stop_llama_server` | llm_server | Stop the in-process engine (release the model, end the engine thread) |
| `get_llama_server_status` | llm_server | Report `running` / `healthy` / `starting` plus the additive `lastErrorCode` / `backend` / `backendMode` / `devices` / `modelId` / `mtpStats` / `flashAttention`; `starting` is ALWAYS present on the wire (`true` only while a load is in flight), `port`/`pid` are always `null` and `configPath` is empty (in-process) |
| `llm_chat` | llm_server | Chat on the in-process engine (streams tokens) |
| `llm_chat_with_image` | llm_server | Chat with an image through the loaded `mtmd` projector |
| `llm_chat_with_skills` | llm_server | Skill-aware chat: offers the companion-skill registry as OpenAI-style `tools` and emits a validated `llm-skill-call`; the legacy `llm_chat` path is unchanged |
| `llm_chat_with_status` | llm_server | Companion reply with a model-declared status (#2918): `offerSkills=true` runs the shipped tools bodies (no `response_format`) and adds a bounded `{status}` pass on content-only prose; `offerSkills=false` uses the single `{reply,status}` object; emits the additive `llm-status` before `llm-done` |
| `stt_audio_capability` | llm_server | Read the loaded projector's audio support (`ready` / `unsupported` / `serverUnavailable`) — backend-owned, never inferred from a model name |
| `run_open_app_cli` | app_open | Spawn `fredo open-app <identity>` and return its bounded outcome (the companion's execution path reuses the CLI) |
| `confirm_app_open_request` | app_open | Complete a pending `fredo open-app` request from the webview with the structured outcome |
| `capture_screen_region` | screenshot | Capture screen region as base64 PNG |
| `open_doom_window` | doom | Open (or focus) the singleton native `doom` window (`index.html?view=doom`) |
| `launch_doom_runtime` | doom | Idempotent launch of the in-process native engine (construct at `(episode,map,skill)` from the bundled `DOOM1.WAD` → typed `engineStartFailed`/`wadMissing`/`wadCorrupt` if it cannot start) |
| `stop_doom_runtime` | doom | Take-and-drop teardown of the in-process engine session (no child process, no engine thread) |
| `get_doom_status` | doom | Report `DoomStatus` (`running`/`ready`/`phase`/`lastError`/`code`; no `port`/`pid` — the engine is in-process) |
| `doom_read_state` | doom | Native `engine.read_state()` — the whole game observation (parity JSON) |
| `doom_step` | doom | Native `engine.step({tics,actions})` — deterministic advance, returns the post-step state |
| `doom_frame_raw` | doom | Native `engine.frame_rgba()` — the raw 320×200 RGBA framebuffer bytes (no PNG/base64), drawn by the canvas via `putImageData` (Spec #3026) |
| `start_doom_autoplay` | doom | Start the continuous-clock autoplay loop (companion plays; optional `maxSteps` — the tick budget; optional `freshStart` to start at the campaign initial instead of resuming) → `DoomAutoplayResult`; `NotReady` when the engine isn't ready |
| `stop_doom_autoplay` | doom | Cooperatively and boundedly stop the autoplay loop |
| `get_doom_autoplay_status` | doom | Report `DoomAutoplayStatus` (`phase`/`running`/`steps`/`decisions`/`failures`/`degraded`/`lastTic`/`escapes`/`stuckTicks`/`outcome`/`episode`/`map`/`completed`/`code`) |
| `enter_doom_mode` | doom | Idempotent Doom Mode entry (optional `origin`): launch runtime → start the playing agent → open the `doom` window → set `active` + companion suppression → `DoomModeResult`; on an engine-launch failure the window is STILL opened so the typed error renders in-window, and the mode rolls back to `inactive` (no half-entered state) |
| `exit_doom_mode` | doom | Idempotent Doom Mode exit (optional `reason`): stop the agent + bounded-stop the runtime → clear suppression → close the `doom` window → `DoomModeResult` |
| `get_doom_mode_status` | doom | Report `DoomModeStatus` (`phase`/`active`/`voiceSuppressed`/`origin`/`enteredAt`/`lastError`/`code`) |
| `get_doom_save` | doom | Report the persisted `DoomSaveStatus` resume point (`hasSave`/`episode`/`map`/`skill`/`seed`/`completed`/`updatedAt`); never fails |
| `reset_doom_save` | doom | Discard the persisted save (explicit) → `DoomSaveStatus` with `hasSave=false` |
| `companion_overlay_ready` | companion_overlay | The overlay's paint gate + stacked layout/presence report — `{ generation, width, height, present, composerOpen?, rendered?, avatarSeatX, avatarSeatY }` → `()`: the overlay's own bundle reports its stacked client box (`reply above / 80×80 avatar / composer below`) and presence once its surface is painted, so the host shows the surface only after a real paint; `composerOpen` is the host's focus edge (focused only on the closed→open transition of an already-painted surface), `rendered` is the observability block (logged, never gating), and `avatarSeatX`/`avatarSeatY` are REQUIRED numbers — the avatar's seat inside the reported box (Spec #3465), from which the host derives the window origin (`avatarScreenTopLeft − seat`) on resize and on every retrack. A report from a stale `generation` (a previous overlay instance) is refused with a `warn!` line while the show gate stays closed. The host decides visibility — the command never shows or hides anything. Granted to the **overlay** window class only (Spec #3383) |
| `installed_app_install` | installed_apps | Validate, hash and atomically install a picked `.zip` (optional `archivePath`; absent ⇒ native picker) → `InstalledAppEntry`, or a typed `InstalledAppError` naming one of the 22 refusal codes. Requires the `acknowledgement` token `third-party-insecure-v1` (absent or any other value is refused as an IPC argument error before anything is read, picked or written) and records the acknowledgement for the installed id on success (Spec #3463) |
| `installed_app_install_development` | installed_apps | The **development load**: the same install pipeline as `installed_app_install`, plus `development.json` written into the staging tree so the published install is already marked → `InstalledAppEntry` with `mode: "development"`. Granted to the **built-in** window class only, so an installed document cannot load another application (Spec #3241). Requires the same `acknowledgement` token `third-party-insecure-v1` and records the acknowledgement for the installed id on success (Spec #3463) |
| `installed_apps_list` | installed_apps | List validated install directories → `Vec<InstalledAppEntry>` (the only install-root reader; never called at startup) |
| `installed_app_open` | installed_apps | Re-verify the whole install record, then build (or focus) the singleton `installed-<id>` window at the `fredoapp` document URL → `InstalledAppOpenOutcome` (`opened` or `acknowledgement_required`); takes an optional `acknowledge` argument (absent unless `true`) and requires a recorded acknowledgement — an unacknowledged app without `acknowledge: true` returns `acknowledgement_required` and builds or focuses no window, while `acknowledge: true` records the acknowledgement and continues to `opened` (Spec #3463); a tampered or corrupt record is refused before any window exists |
| `installed_app_close` | installed_apps | Destroy the app's window (which destroys its document) → `bool` (`false` when no such window, which is a successful answer) |
| `installed_apps_push_theme` | installed_apps | Validate the host's resolved theme tokens, write the serve-time mirror, and eval the theme into every live `installed-*` window (no database, no file) |
| `installed_app_disable` | installed_apps | Turn a third-party app off: record the host-owned disabled state and close its window if open → `InstalledAppEntry` (state `disabled`), or a typed refusal naming a frozen code (Spec #3144) |
| `installed_app_enable` | installed_apps | Turn a third-party app back on: clear the disabled state → `InstalledAppEntry` (state `working`/`failing`); opening again needs no Fredo restart (Spec #3144) |
| `installed_app_remove` | installed_apps | Remove a third-party app: close its window, remove its install directory (rename-aside then delete), drop its grants and lifecycle record, and KEEP its stored data → `InstalledAppRemovalOutcome` (`{appId, removed, dataKept, dataTables}`) (Spec #3144) |
| `installed_app_security_check` | installed_apps | Advisory companion security check for a picked package (Spec #3491): optional `archivePath` (absent/blank ⇒ native picker; dismissed ⇒ `Cancelled`) → shared `validate_archive_for_install` refusal (same 22 codes, no report) → bounded data-only digest → one bounded in-process one-shot turn → `InstalledAppSecurityCheckOutcome::Report { report }` (`result` `pass | not_pass | could_not_complete`, ≤3 sanitized findings, `reason` only when `could_not_complete`; never `pass` when the check could not complete). Installs nothing and is never an install refusal; granted to the built-in window class only (`allow-installed-app-security-check`) |
| `application_store_ensure_table` | storage | Create a typed-column application namespaced table |
| `application_store_insert` | storage | Insert rows into an application namespaced table |
| `application_store_query` | storage | Query rows with optional WHERE/ORDER BY/LIMIT |
| `application_store_update` | storage | Update rows matching WHERE clause |
| `application_store_delete` | storage | Delete rows matching WHERE clause |
| `telemetry_get_stats` | telemetry | Return span count, metric point count, log count, and storage bytes |
| `telemetry_purge` | telemetry | Delete all rows from telemetry_spans, telemetry_metrics, and telemetry_logs |
| `telemetry_toggle` | telemetry | Enable/disable span collection via SettingsStore `tracing.enabled` |
| `telemetry_metrics_toggle` | telemetry | Enable/disable metric collection via SettingsStore `tracing.metrics_enabled` |
| `telemetry_logging_toggle` | telemetry | Enable/disable log collection via SettingsStore `tracing.logging_enabled` |
| `telemetry_logging_set_level` | telemetry | Set minimum log level filter via SettingsStore `tracing.logging_level` |

---

## Startup Sequence

1. Initialize `SettingsStore` (synchronous settings cache hydrated from the embedded PostgreSQL `settings` table; the data plane runs on the shared embedded-PostgreSQL engine) — managed via `app.manage()`
2. Manage `CompanionEngineState` (the in-process engine handle + its owned thread) — no child process exists, so there is nothing to sweep — and immediately call `start_companion_engine_on_launch` (Spec #3180): a SPAWNED, bounded, process-once start that waits for settings hydration, honours the persisted backend mode, and SKIPS when the model files are absent, so a fresh install reaches a working companion without walking the setup step. The lazy first-turn start remains the fallback, and the terminal outcome is pushed on `llama-server-status`
2b. Manage `DoomEngineState` (the in-process native engine session — no child process or thread to sweep)
2c. Manage `DoomAutoplayState` + `DoomDecisionSourceState` (the autoplay loop state and the selected decision source — model or scripted — constructed in the composition root)
2d. Manage `DoomModeState` + `PerformanceModeState` (the Doom Mode lifecycle state and the companion voice/audio suppression gate)
3. Initialize `TerminalState` (PTY terminal) — managed via `app.manage()`
4. Manage `EventBus` (the single `"fredo-stream-event"` emitter)
5. Open `RtdbStore`, build the LRU cache + registry + FlushLoop, manage `Rtdb` + the ingest classifier, spawn the flush task (~5 ms) and the write-behind task (~30 ms), set retention defaults + startup prune, spawn the canonical backfill (read-only over `telemetry_spans`; one-shot completion marker)
6. Start IPC socket server (`tauri::async_runtime::spawn`)
7. Start OTLP receivers (gRPC :4317 + HTTP :4318)
8. Register all Tauri command handlers via `generate_handler![]`
9. Launch Tauri webview window — configured `visible: false`; shown at `RunEvent::Ready` for a foreground launch, left hidden for `--background` (Spec #3193)

---

## Archived Components

| Component | Was | Replaced by |
|-----------|-----|-------------|
| `apps/browser-extension` | Chrome extension host | `apps/tauri` |
| `apps/vscode-extension` | VS Code webview host | `apps/tauri` |
| `apps/tools-mcp` | Node.js MCP/SSE backend (Redis Streams) | Not yet reimplemented |
| `apps/ai-sidecar` | Node.js AI CLI sidecar | PTY-based `terminal` application |
| `apps/marketplace-plugin` | Original hook-based OpenCode plugin | OTLP receiver + the ingest classifier in the domain crate (`crates/telemetry-domain/src/classifier/`) |
| `applications/llm` (the retired in-process `LlmEngine` + `llama-cpp-2`) | Direct in-process llama.cpp bindings requiring a CMake/VS native build | The in-process `llama-cpp-4` engine (`applications/llm_server/engine/`) — #3141 replaced the intermediate managed `llama-server` child process with it |
| UI: agents, chatbot, embeddings, memory, telemetry | Stub applications | Consolidated into Mission Monitor |

---

## Further Reading

| Document | Contents |
|----------|----------|
| [docs/SETUP.md](SETUP.md) | Local development setup, model configuration |
| [docs/CLI_GUIDE.md](CLI_GUIDE.md) | Fredo CLI commands, OTLP setup |
| [docs/SECURITY.md](SECURITY.md) | Security model, capabilities, input handling |
| [docs/detachable-architecture.md](detachable-architecture.md) | Locked target architecture record for the detachable frontend/backend initiative: host/shell ownership, connection contract, security and trust, product and rollout, migration phases, Android enablement, non-goals |

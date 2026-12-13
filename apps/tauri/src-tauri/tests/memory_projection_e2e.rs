//! Durable agent memory — the session-end trigger and the deterministic
//! projection, driven END TO END (Spec #3142, ST-5).
//!
//! # What this binary proves
//!
//! Every leg drives the **shipped reachable trigger** for real: a terminal
//! `agent_session` row goes through `IngestClassifier::ingest_event` — the SAME
//! IPC / `fredo emit` funnel the product uses (`infrastructure/ipc.rs` →
//! `ingest_event`) — into the composed `Rtdb`, whose `ingest_row_upsert` offers
//! every canonical upsert to the installed [`MemoryUpsertObserver`]. Nothing
//! here calls a synthetic `on_row_upsert`: a leg that fails means the product
//! path is broken, not that a test helper is.
//!
//! The legs:
//!
//! - **`ipc-funnel`** (Q-1, AC-1): a session with a project identity, one chat
//!   turn and one persisted span yields exactly ONE live `kind='episode'` row
//!   with a non-empty `text`/`source_excerpt` and a `source_span_ids` array
//!   whose every member RESOLVES in `telemetry_spans`.
//! - **`idempotent`** (Q-2, AC-2): re-driving the terminal row over unchanged
//!   inputs inserts nothing and mutates nothing (`created_at`,
//!   `source_excerpt` and `record_id` byte-identical). The re-drive carries a
//!   DIFFERENT project identity so the leg also proves the re-run really
//!   happened — a zero that no run could produce is vacuous.
//! - **`tombstone`** (Q-3, AC-3): delete → re-run → 0 new rows, the row stays
//!   absent from every read helper, and a `memory_tombstones` row exists.
//! - **`unscoped`** (Q-4, AC-4): a session with no resolvable project identity is
//!   STORED under `'unscoped'` and readable by NO helper — including a query
//!   issued for the literal `'unscoped'`.
//! - **`no-spans`** (Q-19/Q-13's refusal): a terminal session with zero spans
//!   produces no memory row, the refusal is the TYPED `provenance.no_source_spans`
//!   rule (not an engine error), and the terminal row stays durable/readable.
//!
//! # Offline gate
//!
//! The whole binary is gated behind `FREDO_TEST_PG=1` (the `tests/storage_engine_pg.rs`
//! contract): a plain `cargo test --locked` executes it as an immediate no-op.
//! Run the real suite with:
//!
//! ```text
//! FREDO_TEST_PG=1 cargo test --locked --test memory_projection_e2e
//! ```
//!
//! # G-263 safety
//!
//! ONE embedded server per binary, started once, torn down by ONE owning scope
//! (`PgRuntime`'s bounded stop + RAII hard-kill), with the post-stop port probe
//! asserting the postmaster is gone.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::json;

use fredo_lib::infrastructure::application_data::declaration::{
    SessionRollupKind, SessionRollupProjection,
};
use fredo_lib::infrastructure::application_data::projection::{
    clear_row_upsert_observer, install_row_upsert_observer, MemoryUpsertObserver, ProjectionEngine,
    MEMORY_FACT_TERMINAL_STATES,
};
use fredo_lib::infrastructure::application_data::session_rollup::{compute_facts, RollupGroup};
use fredo_lib::infrastructure::application_data::store::ApplicationDataStore;
use fredo_lib::infrastructure::otlp::raw::RawSpan;
use fredo_lib::infrastructure::rtdb::cache::{PendingWrite, RtdbCache};
use fredo_lib::infrastructure::rtdb::commands::Rtdb;
use fredo_lib::infrastructure::rtdb::flush::{FlushLoop, RowEmitter};
use fredo_lib::infrastructure::rtdb::project::RowDelivery;
use fredo_lib::infrastructure::rtdb::store::RtdbStore;
use fredo_lib::infrastructure::rtdb::subscriptions::SubscriptionRegistry;
use fredo_lib::infrastructure::storage::application_store::DynamicTableStore;
use fredo_lib::infrastructure::storage::memory_projection::{
    MemoryProjection, ProjectionRefusal, RULE_NO_SOURCE_SPANS,
};
use fredo_lib::infrastructure::storage::memory_store::{MemoryKind, MemoryStore};
use fredo_lib::infrastructure::storage::span_store::SpanStore;
use fredo_lib::infrastructure::storage::{EngineHandle, PgEngine, StoreEngine};
use fredo_lib::PgRuntime;

use telemetry_domain::classifier::IngestClassifier;
use telemetry_domain::event::{EventProvider, EventState, EventType, FredoEvent, Transport};

// ── Gate + fixtures ──────────────────────────────────────────────────────────

const GATE_ENV: &str = "FREDO_TEST_PG";
const PG_DATA_DIR_ENV: &str = "FREDO_PG_DATA_DIR";
/// Finite teardown bound (G-263).
const STOP_BOUND: Duration = Duration::from_secs(30);

/// The project every attributable leg writes under.
const PROJECT_A: &str = "e2e-3142-proj-a";
/// The SECOND project the idempotency/tombstone legs use to prove a re-run ran.
const PROJECT_B: &str = "e2e-3142-proj-b";

const SESSION_IPC: &str = "e2e-3142-ipc";
const SESSION_IDEMPOTENT: &str = "e2e-3142-idem";
const SESSION_TOMBSTONE: &str = "e2e-3142-tomb";
const SESSION_UNSCOPED: &str = "e2e-3142-unscoped";
const SESSION_NO_SPANS: &str = "e2e-3142-nospans";
/// The resurrection leg's session (round 2, F-3): the tombstoned content key it
/// leaves behind must refuse a DIFFERENT `record_id` that maps to it.
const SESSION_RESURRECT: &str = "e2e-3142-resurrect";
/// The AC-3 liveness discriminator (round 2, F-2): a FRESH session in the SAME
/// project must still insert, so the deleted session's zero is the tombstone's
/// doing and not a dead trigger chain.
const SESSION_TOMBSTONE_FRESH: &str = "e2e-3142-tomb-fresh";

fn pg_enabled() -> bool {
    matches!(std::env::var(GATE_ENV).as_deref(), Ok("1"))
}

/// `<repo>/.opencode/tmp/3142` — the issue's sanctioned scratch dir.
fn repo_tmp() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("..")
        .join(".opencode")
        .join("tmp")
        .join("3142")
}

fn unique_schema(tag: &str) -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{tag}_{nanos}")
}

async fn build_pool(url: &str, schema: &str) -> sqlx::PgPool {
    let options: sqlx::postgres::PgConnectOptions =
        url.parse().expect("parse the embedded connection URL");
    let pool = sqlx::postgres::PgPoolOptions::new()
        .min_connections(1)
        .max_connections(4)
        .acquire_timeout(Duration::from_secs(5))
        .connect_with(options.options([("search_path", schema)]))
        .await
        .expect("connect the PostgreSQL pool");
    sqlx::query(&format!("CREATE SCHEMA IF NOT EXISTS \"{schema}\""))
        .execute(&pool)
        .await
        .expect("create the per-scenario schema");
    pool
}

// ── The harness: the production composition, minus the AppHandle ─────────────

/// One scenario's composed world.
///
/// It is the live wiring with the GUI shell removed: the real `RtdbStore` +
/// write-behind cache + flush loop behind `Rtdb`, the real classifier over the
/// `RowSink` port, and the real memory member installed on the ONE canonical
/// upsert seam. The production composite's ORDER (engine → memory) is a
/// structural fact pinned by `tests/feature_data_while_closed.rs`; this suite
/// installs the memory member itself and flushes the canonical rows to
/// PostgreSQL before driving the terminal row, so it does not depend on the
/// engine's in-flight overlay.
struct Harness {
    classifier: Arc<IngestClassifier>,
    cache: Arc<RtdbCache>,
    rx: tokio::sync::mpsc::Receiver<PendingWrite>,
    projection: Arc<MemoryProjection>,
    span_store: SpanStore,
    pool: sqlx::PgPool,
}

impl Harness {
    async fn new(pool: sqlx::PgPool) -> Self {
        let handle = EngineHandle::new_pending();
        let rtdb_store =
            Arc::new(RtdbStore::open(handle.clone()).expect("open the RTDB store"));
        handle.install(StoreEngine::Postgres(Arc::new(PgEngine {
            pool: pool.clone(),
            url: String::new(),
        })));
        rtdb_store.ensure_schema().await.expect("canonical row schema");
        let memory_store = MemoryStore::open(handle.clone()).expect("open the memory store");
        memory_store.ensure_schema().await.expect("memory schema");
        let span_store = SpanStore::open(handle.clone()).expect("open the span store");
        span_store.ensure_schema().await.expect("span schema");

        let projection =
            Arc::new(MemoryProjection::open(handle.clone()).expect("open the projection"));
        let engine = Arc::new(
            ProjectionEngine::new(
                handle.clone(),
                Arc::new(ApplicationDataStore::open(handle.clone()).expect("application meta")),
                Arc::new(DynamicTableStore::open(handle.clone()).expect("application store")),
            )
            .expect("projection engine"),
        );

        // The ONE install (never a second call): the memory member on the
        // canonical-upsert seam, exactly where the product composite puts it.
        let member = Arc::new(MemoryUpsertObserver::new(projection.clone(), engine));
        install_row_upsert_observer(member);

        let (cache, rx) = RtdbCache::new(rtdb_store);
        let registry = Arc::new(SubscriptionRegistry::new());
        let emitter: RowEmitter = Arc::new(|_: &[RowDelivery], _: Option<&str>| {});
        let flush = Arc::new(FlushLoop::new(emitter));
        let rtdb = Arc::new(Rtdb::new(cache.clone(), registry, flush));
        let sink: Arc<dyn telemetry_domain::RowSink> = rtdb;
        let classifier = Arc::new(IngestClassifier::new(sink));

        Harness {
            classifier,
            cache,
            rx,
            projection,
            span_store,
            pool,
        }
    }

    /// Drain the write-behind queue into PostgreSQL — the group the projection
    /// reads must be PERSISTED, and this suite does not run the GUI writer task.
    async fn flush_rows(&mut self) {
        let mut batch = Vec::new();
        while let Ok(pending) = self.rx.try_recv() {
            batch.push(pending);
        }
        if !batch.is_empty() {
            self.cache
                .flush_pending(batch)
                .await
                .expect("flush the write-behind rows into PostgreSQL");
        }
    }

    /// Persist one `telemetry_spans` row for `session` — the provenance source.
    async fn insert_span(&self, session: &str, span_id: &str) {
        let span = RawSpan {
            trace_id: format!("trace-{session}"),
            span_id: span_id.to_string(),
            parent_span_id: None,
            span_name: "run_agent".to_string(),
            span_kind: "INTERNAL".to_string(),
            start_time_ns: 1_700_000_000_000_000_000,
            end_time_ns: Some(1_700_000_001_000_000_000),
            status_code: "OK".to_string(),
            status_message: None,
            session_id: session.to_string(),
            attributes_json: Some(format!("{{\"project.id\":\"{PROJECT_A}\"}}")),
            events_json: None,
            provider: Some("opencode".to_string()),
            transport: Some("otlp_http".to_string()),
            event_type: Some("agent_session".to_string()),
            ingested_at: "2026-12-13T00:00:00Z".to_string(),
        };
        self.span_store
            .insert_raw_spans(&[span])
            .await
            .expect("persist the raw span");
    }

    async fn ingest(&self, event: FredoEvent) -> usize {
        self.classifier.ingest_event(&event).await
    }

    /// Drive one chat turn for `session` (the group the projection renders).
    ///
    /// The classifier's `ingest_event` return value counts relationship COPIES,
    /// not rows, so the effect is asserted instead: the canonical chat row must
    /// exist at `(session, correlation == session)` in PostgreSQL.
    async fn drive_chat(&mut self, session: &str, user_message: &str) {
        let mut event = FredoEvent::new(EventType::Chat, EventState::Response);
        event.provider = EventProvider::OpenCode;
        event.transport = Transport::Internal;
        event.session_id = session.to_string();
        event.payload = Some(json!({
            "userMessage": user_message,
            "agentReply": "done",
        }));
        self.ingest(event).await;
        self.flush_rows().await;
        let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM chat_rows WHERE session_id = $1")
            .bind(session)
            .fetch_one(&self.pool)
            .await
            .expect("count the session's chat rows");
        assert_eq!(rows, 1, "the chat turn must classify into a canonical row");
    }

    /// Drive the TERMINAL `agent_session` row through the IPC funnel.
    async fn drive_terminal_row(
        &mut self,
        session: &str,
        correlation: Option<&str>,
        payload: serde_json::Value,
    ) {
        let expected = correlation.unwrap_or(session).to_string();
        let mut event = FredoEvent::new(EventType::AgentSession, EventState::Response);
        event.provider = EventProvider::OpenCode;
        event.transport = Transport::Internal;
        event.session_id = session.to_string();
        event.correlation_id = correlation.map(str::to_string);
        event.payload = Some(payload);
        self.ingest(event).await;
        self.flush_rows().await;
        let state: Option<String> = sqlx::query_scalar(
            "SELECT state FROM agent_session_rows WHERE session_id = $1 AND correlation_id = $2",
        )
        .bind(session)
        .bind(&expected)
        .fetch_optional(&self.pool)
        .await
        .expect("read the terminal row");
        assert_eq!(
            state.as_deref(),
            Some("response"),
            "the terminal session row must be persisted as terminal at its own key"
        );
    }

    /// The projection is SPAWNED off the ingest path, so every read waits on it
    /// with a bounded poll (never a fixed sleep claimed as proof).
    async fn await_memory_rows(&self, session: &str, want: i64) -> i64 {
        let mut count = self.memory_rows(session).await;
        for _ in 0..120 {
            if count >= want {
                return count;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
            count = self.memory_rows(session).await;
        }
        count
    }

    async fn memory_rows(&self, session: &str) -> i64 {
        sqlx::query_scalar("SELECT count(*) FROM memory_records WHERE scope_session_id = $1")
            .bind(session)
            .fetch_one(&self.pool)
            .await
            .expect("count the session's memory rows")
    }

    /// The same bounded poll over a PROJECT's rows — the re-run discriminator
    /// (a re-drive under a different project must mint its own row, which is what
    /// proves the re-run actually happened).
    async fn await_memory_rows_for_project(&self, project: &str, want: i64) -> i64 {
        let mut count = self.memory_rows_for_project(project).await;
        for _ in 0..120 {
            if count >= want {
                return count;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
            count = self.memory_rows_for_project(project).await;
        }
        count
    }

    async fn memory_rows_for_project(&self, project: &str) -> i64 {
        sqlx::query_scalar("SELECT count(*) FROM memory_records WHERE project_id = $1")
            .bind(project)
            .fetch_one(&self.pool)
            .await
            .expect("count the project's memory rows")
    }

    async fn tombstone_count(&self, project: &str) -> i64 {
        sqlx::query_scalar("SELECT count(*) FROM memory_tombstones WHERE project_id = $1")
            .bind(project)
            .fetch_one(&self.pool)
            .await
            .expect("count the project's tombstones")
    }

    /// How many of `span_ids` actually resolve in `telemetry_spans`.
    async fn resolved_span_count(&self, span_ids: &[String]) -> i64 {
        sqlx::query_scalar("SELECT count(*) FROM telemetry_spans WHERE span_id = ANY($1)")
            .bind(span_ids)
            .fetch_one(&self.pool)
            .await
            .expect("resolve the provenance ids")
    }
}

impl Drop for Harness {
    fn drop(&mut self) {
        clear_row_upsert_observer();
    }
}

/// Give a "nothing must happen" leg the bounded window the spawned trigger could
/// have used, so its zero is measured rather than assumed.
async fn settle() {
    tokio::time::sleep(Duration::from_millis(600)).await;
}

// ── The ONE gated test (one embedded server per binary) ──────────────────────

#[tokio::test(flavor = "multi_thread")]
async fn memory_projection_suite() {
    if !pg_enabled() {
        eprintln!("memory_projection_e2e: skipping — set {GATE_ENV}=1 to run the gated PG suite");
        return;
    }

    let tmp = repo_tmp();
    std::fs::create_dir_all(&tmp).expect("create .opencode/tmp/3142");
    let data_dir = tmp.join("pgdata-memory-e2e");
    let app_dir = tmp.join("pgtest-app-memory-e2e");
    std::fs::create_dir_all(&data_dir).expect("create the FS-1 data dir");
    std::fs::create_dir_all(&app_dir).expect("create the runtime app dir");
    std::env::set_var(PG_DATA_DIR_ENV, &data_dir);

    let mut runtime = PgRuntime::new(&app_dir, "fredo-test-password".to_string());
    runtime.setup().await.expect("embedded PostgreSQL setup (bounded)");
    runtime
        .apply_server_knobs()
        .expect("server-memory knob overlay");
    runtime.start().await.expect("embedded PostgreSQL start (bounded)");
    // The real owners run this between `start` and `probe_ready`; on a fresh
    // cluster the bootstrap database has not been renamed yet (idempotent).
    runtime
        .migrate_database_identity()
        .await
        .expect("database-identity migration (bounded)");
    runtime.probe_ready().await.expect("embedded PostgreSQL readiness (bounded)");
    let url = runtime.connection_url();
    let port = runtime.port();

    // Phase 1 — the IPC funnel leg (AC-1: the whole chain, one project).
    {
        let pool = build_pool(&url, &unique_schema("memory_ipc")).await;
        let mut harness = Harness::new(pool.clone()).await;
        harness.drive_chat(SESSION_IPC, "fix the ingest classifier").await;
        harness.insert_span(SESSION_IPC, "span-e2e-3142-ipc").await;
        harness
            .drive_terminal_row(
                SESSION_IPC,
                None,
                json!({ "agentName": "qa-3142", "project.id": PROJECT_A }),
            )
            .await;

        let count = harness.await_memory_rows(SESSION_IPC, 1).await;
        assert_eq!(
            count, 1,
            "an attributable terminal session must leave exactly ONE episode (AC-1); \
             produced-then-one, never a vacuous zero"
        );

        let records = harness
            .projection
            .store()
            .read_records(PROJECT_A)
            .await
            .expect("read the project's memories");
        assert_eq!(records.len(), 1, "exactly one readable record for the project");
        let record = &records[0];
        assert_eq!(record.kind, MemoryKind::Episode);
        assert_eq!(record.scope_session_id.as_deref(), Some(SESSION_IPC));
        assert_eq!(record.project_id, PROJECT_A);
        assert!(!record.text.trim().is_empty(), "AC-1: non-empty text");
        assert!(
            !record.source_excerpt.trim().is_empty(),
            "AC-1: non-empty source_excerpt"
        );
        assert!(
            record.source_excerpt.contains("fix the ingest classifier"),
            "the excerpt is the session's own words: {:?}",
            record.source_excerpt
        );
        assert!(
            !record.source_span_ids.is_empty(),
            "AC-1: a memory never carries an empty provenance array"
        );
        let resolved = harness.resolved_span_count(&record.source_span_ids).await;
        assert_eq!(
            resolved as usize,
            record.source_span_ids.len(),
            "every source_span_ids member must RESOLVE in telemetry_spans: {:?}",
            record.source_span_ids
        );
        assert!(
            record.source_span_ids.iter().any(|id| id == "span-e2e-3142-ipc"),
            "the session's own span is part of the provenance: {:?}",
            record.source_span_ids
        );

        // The terminal row itself is durable and terminal (the trigger's subject).
        let state: String = sqlx::query_scalar(
            "SELECT state FROM agent_session_rows WHERE session_id = $1 AND correlation_id = $1",
        )
        .bind(SESSION_IPC)
        .fetch_one(&pool)
        .await
        .expect("the terminal row is persisted at its own key");
        assert_eq!(state, "response");
        drop(harness);
        pool.close().await;
    }

    // Phase 2 — idempotency (AC-2) with a discriminator that proves the re-run ran.
    {
        let pool = build_pool(&url, &unique_schema("memory_idem")).await;
        let mut harness = Harness::new(pool.clone()).await;
        harness.drive_chat(SESSION_IDEMPOTENT, "write the tombstone leg").await;
        harness.insert_span(SESSION_IDEMPOTENT, "span-e2e-3142-idem").await;
        harness
            .drive_terminal_row(
                SESSION_IDEMPOTENT,
                None,
                json!({ "agentName": "qa-3142", "project.id": PROJECT_A }),
            )
            .await;
        assert_eq!(
            harness.await_memory_rows(SESSION_IDEMPOTENT, 1).await,
            1,
            "count_before must be >= 1 or the delta-0 reading below is vacuous"
        );

        let before = harness
            .projection
            .store()
            .read_records(PROJECT_A)
            .await
            .expect("snapshot the project's records");
        assert_eq!(before.len(), 1);
        let snapshot = before[0].clone();

        // Re-drive the SAME session through a FRESH per-turn correlation id (the
        // `<sessionId>_<n>` own-row form), with a DIFFERENT project identity.
        let per_turn = format!("{SESSION_IDEMPOTENT}_2");
        harness
            .drive_terminal_row(
                SESSION_IDEMPOTENT,
                Some(&per_turn),
                json!({ "agentName": "qa-3142", "project.id": PROJECT_B }),
            )
            .await;

        // The re-run PROVABLY ran: the second project minted its own row.
        assert_eq!(
            harness.await_memory_rows_for_project(PROJECT_B, 1).await,
            1,
            "the re-drive must actually project (a run that never happened cannot \
             make this zero meaningful)"
        );

        // …and the original occurrence is untouched (AC-2).
        let after = harness
            .projection
            .store()
            .read_records(PROJECT_A)
            .await
            .expect("re-read the project's records");
        assert_eq!(after.len(), 1, "a re-projection inserts 0 new rows");
        assert_eq!(after[0].record_id, snapshot.record_id);
        assert_eq!(
            after[0].created_at, snapshot.created_at,
            "created_at must be byte-identical (never re-stamped)"
        );
        assert_eq!(
            after[0].source_excerpt, snapshot.source_excerpt,
            "source_excerpt must be byte-identical (never re-derived in place)"
        );
        assert_eq!(
            harness.tombstone_count(PROJECT_A).await,
            0,
            "an idempotent re-run writes no tombstone"
        );
        drop(harness);
        pool.close().await;
    }

    // Phase 3 — tombstone (AC-3): delete → re-run → 0, absent, tombstone present.
    {
        let pool = build_pool(&url, &unique_schema("memory_tomb")).await;
        let mut harness = Harness::new(pool.clone()).await;
        harness.drive_chat(SESSION_TOMBSTONE, "delete me and stay deleted").await;
        harness.insert_span(SESSION_TOMBSTONE, "span-e2e-3142-tomb").await;
        harness
            .drive_terminal_row(
                SESSION_TOMBSTONE,
                None,
                json!({ "agentName": "qa-3142", "project.id": PROJECT_A }),
            )
            .await;
        assert_eq!(
            harness.await_memory_rows(SESSION_TOMBSTONE, 1).await,
            1,
            "rows_before must be 1 — a delete that never had a row returns false and \
             the 0-insert reading would be vacuous"
        );

        let record_id = harness
            .projection
            .store()
            .read_records(PROJECT_A)
            .await
            .expect("read before the delete")[0]
            .record_id
            .clone();
        assert!(
            harness
                .projection
                .store()
                .delete(PROJECT_A, &record_id)
                .await
                .expect("delete the record"),
            "the delete must stamp a live row (true, not a no-op)"
        );
        assert_eq!(
            harness.projection.store().read_records(PROJECT_A).await.expect("read").len(),
            0,
            "AC-3: the deleted record is absent from read_records"
        );
        assert!(
            harness
                .projection
                .store()
                .read_record(PROJECT_A, &record_id)
                .await
                .expect("read one")
                .is_none(),
            "AC-3: the deleted record is absent from read_record"
        );
        assert_eq!(
            harness.tombstone_count(PROJECT_A).await,
            1,
            "AC-3: a (project_id, content_key) tombstone exists"
        );

        // ── (1) SAME-project re-run, called DIRECTLY: produced-then-zero ───────
        // The session's own `raw_json` is the byte-identical input the trigger
        // used, and `record_id`/`content_key` depend only on
        // (project, kind, session, PROJECTION_VERSION), so this call lands on the
        // SAME keys. A run that errored or never ran cannot return `Ok(0)`.
        let tomb_raw_json: String = sqlx::query_scalar(
            "SELECT raw_json FROM agent_session_rows \
             WHERE session_id = $1 AND correlation_id = $1",
        )
        .bind(SESSION_TOMBSTONE)
        .fetch_one(&pool)
        .await
        .expect("read the terminal row's own raw_json");
        let tomb_group = RollupGroup {
            session_id: SESSION_TOMBSTONE.to_string(),
            ..Default::default()
        };
        let tomb_facts_config = SessionRollupProjection {
            kind: SessionRollupKind::SessionRollup,
            exclude_dispatch_names: vec!["build".to_string(), "plan".to_string()],
            terminal_states: MEMORY_FACT_TERMINAL_STATES.to_vec(),
        };
        let tomb_facts = compute_facts(&tomb_group, &tomb_facts_config);
        assert_eq!(
            harness
                .projection
                .project_session(SESSION_TOMBSTONE, &tomb_group, &tomb_facts, &tomb_raw_json)
                .await
                .expect("a re-projection after a delete is not an error"),
            0,
            "AC-3: re-projecting the SAME session under the SAME project inserts 0 rows"
        );

        // ── (2) the SHIPPED trigger, same project, with a liveness discriminator
        // A per-turn correlation id (`{session}_2`) is the own-row form the
        // predicate accepts; the payload keeps `project.id: PROJECT_A`, so this
        // re-drives the SAME project the row was deleted from — the round-1 leg's
        // `PROJECT_B` re-drive could never re-project `PROJECT_A` at all.
        let per_turn = format!("{SESSION_TOMBSTONE}_2");
        harness
            .drive_terminal_row(
                SESSION_TOMBSTONE,
                Some(&per_turn),
                json!({ "agentName": "qa-3142", "project.id": PROJECT_A }),
            )
            .await;
        // The discriminator: a FRESH session in the SAME project still inserts, so
        // the zero below is the tombstone's doing and not a dead trigger chain.
        harness
            .drive_chat(SESSION_TOMBSTONE_FRESH, "a fresh session still writes")
            .await;
        harness
            .insert_span(SESSION_TOMBSTONE_FRESH, "span-e2e-3142-tomb-fresh")
            .await;
        harness
            .drive_terminal_row(
                SESSION_TOMBSTONE_FRESH,
                None,
                json!({ "agentName": "qa-3142", "project.id": PROJECT_A }),
            )
            .await;
        assert_eq!(
            harness.await_memory_rows(SESSION_TOMBSTONE_FRESH, 1).await,
            1,
            "the liveness discriminator: a fresh session in the SAME project inserts"
        );

        // …and the deleted session's content is untouched: its one row is the
        // soft-deleted original, zero LIVE rows, and the tombstone is intact.
        assert_eq!(
            harness.memory_rows(SESSION_TOMBSTONE).await,
            1,
            "the deleted session keeps exactly its one (deleted) row — nothing added"
        );
        let live_for_session: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM memory_records \
             WHERE project_id = $1 AND scope_session_id = $2 AND deleted_at IS NULL",
        )
        .bind(PROJECT_A)
        .bind(SESSION_TOMBSTONE)
        .fetch_one(&pool)
        .await
        .expect("count the session's live memory rows");
        assert_eq!(
            live_for_session, 0,
            "AC-3: zero LIVE rows for the deleted session after the same-project re-drive"
        );
        assert!(
            harness
                .projection
                .store()
                .read_record(PROJECT_A, &record_id)
                .await
                .expect("read one after the re-drive")
                .is_none(),
            "AC-3: the record stays absent from read_record after the re-drive"
        );
        assert_eq!(
            harness.tombstone_count(PROJECT_A).await,
            1,
            "AC-3: the tombstone survives the re-drive (and is not duplicated)"
        );
        // A second delete is an honest no-op, never an error and never a second
        // tombstone.
        assert!(
            !harness
                .projection
                .store()
                .delete(PROJECT_A, &record_id)
                .await
                .expect("a second delete is not an error"),
            "a second delete of an already-deleted row reports false"
        );
        assert_eq!(harness.tombstone_count(PROJECT_A).await, 1);
        drop(harness);
        pool.close().await;
    }

    // Phase 3b — THE FAILABILITY LEG (round 2, F-3): a tombstoned `content_key`
    // must block a DIFFERENT `record_id` that maps to it. This is the exact shape
    // a `PROJECTION_VERSION` bump produces — the version is in `record_id`
    // (`memory_projection.rs`) and NOT in `content_key` — so an occurrence-key
    // conflict clause alone cannot stop the resurrection. RED on the un-fixed
    // tree (1 inserted / 1 row); GREEN only when the store consults the tombstone.
    {
        let pool = build_pool(&url, &unique_schema("memory_resurrect")).await;
        let mut harness = Harness::new(pool.clone()).await;
        harness
            .drive_chat(SESSION_RESURRECT, "prove the tombstone blocks a new record id")
            .await;
        harness
            .insert_span(SESSION_RESURRECT, "span-e2e-3142-resurrect")
            .await;
        harness
            .drive_terminal_row(
                SESSION_RESURRECT,
                None,
                json!({ "agentName": "qa-3142", "project.id": PROJECT_A }),
            )
            .await;
        assert_eq!(
            harness.await_memory_rows(SESSION_RESURRECT, 1).await,
            1,
            "produced-then-one: the leg needs a real row to delete before its zero means anything"
        );

        // The pre-delete record, cloned verbatim — `record_id`, `content_key`, and
        // every other field, so the variant below differs in ONE thing only.
        let produced = harness
            .projection
            .store()
            .read_records(PROJECT_A)
            .await
            .expect("read the produced record")[0]
            .clone();
        assert!(
            !produced.record_id.is_empty() && !produced.content_key.is_empty(),
            "the produced record carries both keys"
        );
        assert!(
            harness
                .projection
                .store()
                .delete(PROJECT_A, &produced.record_id)
                .await
                .expect("delete the produced record"),
            "the delete must stamp the live row (true)"
        );
        assert_eq!(
            harness.tombstone_count(PROJECT_A).await,
            1,
            "the delete leaves exactly one tombstone for (project_id, content_key)"
        );

        // The PROJECTION_VERSION-bump shape: SAME content key, NEW record id.
        let mut variant = produced.clone();
        variant.record_id = format!("{}-v2", produced.record_id);
        assert_eq!(
            variant.content_key, produced.content_key,
            "the version lives in record_id, not in content_key — this is the resurrection shape"
        );
        assert_eq!(
            harness
                .projection
                .store()
                .insert_records(std::slice::from_ref(&variant))
                .await
                .expect("the insert must not error"),
            0,
            "AC-3's second clause: a tombstoned content key must refuse a DIFFERENT record id"
        );
        let physically_written: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM memory_records WHERE project_id = $1 AND record_id = $2",
        )
        .bind(PROJECT_A)
        .bind(&variant.record_id)
        .fetch_one(&pool)
        .await
        .expect("count the variant row");
        assert_eq!(
            physically_written, 0,
            "the refused row is physically never written (not merely counted out)"
        );

        // GREEN-GREEN control (G-522): the gate is keyed to the tombstone, not a
        // blanket refusal of writes — an untombstoned content key still inserts.
        let mut other = produced.clone();
        other.record_id = format!("{}-other", produced.record_id);
        other.content_key = format!("{}-other", produced.content_key);
        assert_eq!(
            harness
                .projection
                .store()
                .insert_records(std::slice::from_ref(&other))
                .await
                .expect("a fresh content key inserts"),
            1,
            "a candidate whose content key carries NO tombstone must still be written"
        );
        let other_written: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM memory_records WHERE project_id = $1 AND record_id = $2",
        )
        .bind(PROJECT_A)
        .bind(&other.record_id)
        .fetch_one(&pool)
        .await
        .expect("count the control row");
        assert_eq!(
            other_written, 1,
            "the control row IS written — the skip is the tombstone's, not a blanket refusal"
        );
        drop(harness);
        pool.close().await;
    }

    // Phase 4 — unscoped isolation (AC-4): stored, but readable by NO helper.
    {
        let pool = build_pool(&url, &unique_schema("memory_unscoped")).await;
        let mut harness = Harness::new(pool.clone()).await;
        harness.drive_chat(SESSION_UNSCOPED, "a project-less session").await;
        harness.insert_span(SESSION_UNSCOPED, "span-e2e-3142-unscoped").await;
        // No `project.id`, no `project.directory` — the identity is unresolvable.
        harness
            .drive_terminal_row(SESSION_UNSCOPED, None, json!({ "agentName": "qa-3142" }))
            .await;
        assert_eq!(
            harness.await_memory_rows(SESSION_UNSCOPED, 1).await,
            1,
            "AC-4: the unscoped memory is STORED (the scope is never dropped)"
        );

        // The STORE channel: the row really exists under the sentinel.
        let stored: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM memory_records WHERE project_id = 'unscoped' \
             AND scope_session_id = $1",
        )
        .bind(SESSION_UNSCOPED)
        .fetch_one(&pool)
        .await
        .expect("count the unscoped rows");
        assert_eq!(stored, 1, "the store channel must be non-empty");
        let record_id: String = sqlx::query_scalar(
            "SELECT record_id FROM memory_records WHERE project_id = 'unscoped' \
             AND scope_session_id = $1",
        )
        .bind(SESSION_UNSCOPED)
        .fetch_one(&pool)
        .await
        .expect("read the unscoped record id");

        // The READ channel: every helper answers zero, including the literal.
        assert!(
            harness
                .projection
                .store()
                .read_records("unscoped")
                .await
                .expect("a literal 'unscoped' read is a dead end, not an error")
                .is_empty(),
            "AC-4: read_records('unscoped') returns zero rows"
        );
        assert!(
            harness
                .projection
                .store()
                .read_record("unscoped", &record_id)
                .await
                .expect("a literal 'unscoped' read is a dead end")
                .is_none(),
            "AC-4: read_record('unscoped', …) returns None"
        );
        assert!(
            harness
                .projection
                .store()
                .read_records(PROJECT_A)
                .await
                .expect("a real project read")
                .is_empty(),
            "AC-4: an unscoped row never leaks into a real project's read"
        );
        drop(harness);
        pool.close().await;
    }

    // Phase 5 — the no-span refusal (AC-1's provenance refusal; Q-13's error path).
    {
        let pool = build_pool(&url, &unique_schema("memory_nospans")).await;
        let mut harness = Harness::new(pool.clone()).await;
        // NO chat turn, NO span: the only rows this session has are its own
        // terminal agent row (exactly what an IPC-only emit produces).
        harness
            .drive_terminal_row(
                SESSION_NO_SPANS,
                None,
                json!({ "agentName": "qa-3142", "project.id": PROJECT_A }),
            )
            .await;
        settle().await;

        assert_eq!(
            harness.memory_rows(SESSION_NO_SPANS).await,
            0,
            "a session with no resolvable span must produce NO memory row"
        );
        let anywhere: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM memory_records WHERE source_span_ids = '{}'",
        )
        .fetch_one(&pool)
        .await
        .expect("scan for an empty provenance array");
        assert_eq!(
            anywhere, 0,
            "an empty provenance array is never inserted anywhere (AC-1)"
        );

        // The terminal row is durable and readable — the refusal never
        // propagated into the ingest path.
        let state: String = sqlx::query_scalar(
            "SELECT state FROM agent_session_rows WHERE session_id = $1 AND correlation_id = $1",
        )
        .bind(SESSION_NO_SPANS)
        .fetch_one(&pool)
        .await
        .expect("the terminal row survives the refusal");
        assert_eq!(state, "response");

        // The refusal is the TYPED provenance rule, not an engine error: the
        // caller can downcast and log the rule (and never the content).
        assert!(
            harness
                .projection
                .store()
                .read_records(PROJECT_A)
                .await
                .expect("read")
                .is_empty(),
            "no memory row exists for the span-less session"
        );
        let empty_group = RollupGroup {
            session_id: SESSION_NO_SPANS.to_string(),
            ..Default::default()
        };
        // The fact config is the writer's own (the shipped rollup pair), built
        // here from the EXPORTED terminal-state constant so the suite cannot pass
        // against a config the writer does not use.
        let facts_config = SessionRollupProjection {
            kind: SessionRollupKind::SessionRollup,
            exclude_dispatch_names: vec!["build".to_string(), "plan".to_string()],
            terminal_states: MEMORY_FACT_TERMINAL_STATES.to_vec(),
        };
        let facts = compute_facts(&empty_group, &facts_config);
        let error = harness
            .projection
            .project_session(SESSION_NO_SPANS, &empty_group, &facts, "{}")
            .await
            .expect_err("no span, no memory");
        let refusal = error
            .downcast_ref::<ProjectionRefusal>()
            .expect("the refusal is a TYPED value carrying its RULE");
        assert_eq!(
            refusal.rule, RULE_NO_SOURCE_SPANS,
            "the rule names the prohibition, never the session's content"
        );

        drop(harness);
        pool.close().await;
    }

    // ── G-263 teardown: finite bound + guaranteed hard-kill + no orphan ──────
    let started = Instant::now();
    let outcome = runtime.stop_bounded(STOP_BOUND).await;
    let elapsed = started.elapsed();
    eprintln!("memory_projection_e2e: stop_bounded -> {outcome:?} in {elapsed:?}");
    assert!(
        elapsed < STOP_BOUND + Duration::from_secs(15),
        "teardown must be bounded, took {elapsed:?}"
    );
    let addr = format!("127.0.0.1:{port}");
    let still_up = std::net::TcpStream::connect_timeout(
        &addr.parse().expect("parse the resolved port"),
        Duration::from_millis(500),
    )
    .is_ok();
    assert!(
        !still_up,
        "the postmaster must not accept connections on {addr} after stop_bounded"
    );
}

//! Spec #3142 HD-2 / ST-7 — span-derived terminal session rows, END TO END.
//!
//! # What this binary proves
//!
//! A **real-shaped OTLP envelope** goes through `IngestClassifier::ingest_otlp`
//! (the same entry point both receivers use) after the raw spans are persisted —
//! exactly the order `otlp/http.rs` and `otlp/grpc.rs` run:
//!
//! 1. `serde_json::from_value::<ExportTraceServiceRequest>` → `raw_spans_from_export`
//!    → `SpanStore::insert_raw_spans` (the raw-persistence leg);
//! 2. `classifier.ingest_otlp(Transport::OtlpHttp, &value)` on the SAME value.
//!
//! The positive leg's session span (`gen_ai.operation.name = "run_agent"`, i.e.
//! `OP_SESSION`) carries a **non-zero** `endTimeUnixNano`, so the classifier
//! must derive a TERMINAL row — which fires the memory projection through the
//! installed observer. The assertions are the whole chain:
//!
//! - (a) `agent_session_rows.state == 'response'` at exactly ONE key (no second
//!   key minted — the correlation-minting input keeps its pinned `Init`);
//! - (b) the observer fired and the projection ran (a memory row appears);
//! - (c) a `kind='episode'` row with non-empty `text`/`source_excerpt` and a
//!   `source_span_ids` array whose every member RESOLVES in `telemetry_spans`.
//!
//! # The failable control (G-476)
//!
//! The SAME envelope with `endTimeUnixNano: "0"` — the shape an in-flight span
//! takes through `with-serde`, where a uint64 is always serialized — must yield
//! `init`, **no projection**, and zero memory rows. A presence test on the key
//! would mark this session complete on its first export; that is the defect the
//! zero-read guard exists to prevent, so this leg is the one that reddens if
//! anyone "simplifies" `row_event_state_from_op` back to a presence check.
//!
//! # Offline gate
//!
//! Gated behind `FREDO_TEST_PG=1` (the `tests/storage_engine_pg.rs` contract).
//!
//! ```text
//! FREDO_TEST_PG=1 cargo test --locked --test session_terminal_pg
//! ```

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use fredo_lib::infrastructure::application_data::projection::{
    clear_row_upsert_observer, install_row_upsert_observer, MemoryUpsertObserver, ProjectionEngine,
};
use fredo_lib::infrastructure::application_data::store::ApplicationDataStore;
use fredo_lib::infrastructure::otlp::raw::raw_spans_from_export;
use fredo_lib::infrastructure::rtdb::cache::{PendingWrite, RtdbCache};
use fredo_lib::infrastructure::rtdb::commands::Rtdb;
use fredo_lib::infrastructure::rtdb::flush::{FlushLoop, RowEmitter};
use fredo_lib::infrastructure::rtdb::project::RowDelivery;
use fredo_lib::infrastructure::rtdb::store::RtdbStore;
use fredo_lib::infrastructure::rtdb::subscriptions::SubscriptionRegistry;
use fredo_lib::infrastructure::storage::application_store::DynamicTableStore;
use fredo_lib::infrastructure::storage::memory_projection::MemoryProjection;
use fredo_lib::infrastructure::storage::memory_store::MemoryStore;
use fredo_lib::infrastructure::storage::span_store::SpanStore;
use fredo_lib::infrastructure::storage::{EngineHandle, PgEngine, StoreEngine};
use fredo_lib::PgRuntime;

use opentelemetry_proto::tonic::collector::trace::v1::ExportTraceServiceRequest;

use telemetry_domain::classifier::IngestClassifier;
use telemetry_domain::event::Transport;

// ── Gate + fixtures ──────────────────────────────────────────────────────────

const GATE_ENV: &str = "FREDO_TEST_PG";
const PG_DATA_DIR_ENV: &str = "FREDO_PG_DATA_DIR";
const STOP_BOUND: Duration = Duration::from_secs(30);

/// The project the envelope's session span attributes carry.
const PROJECT: &str = "e2e-3142-terminal";
/// The completed session (positive leg).
const SESSION_ENDED: &str = "e2e-3142-terminal-ended";
/// The still-in-flight session (the failable control).
const SESSION_IN_FLIGHT: &str = "e2e-3142-terminal-live";

const TRACE_ID: &str = "aaf7651916cd43dd8448eb211c803170";

fn pg_enabled() -> bool {
    matches!(std::env::var(GATE_ENV).as_deref(), Ok("1"))
}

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

fn attr(key: &str, value: &str) -> Value {
    json!({ "key": key, "value": { "stringValue": value } })
}

/// The real OpenCode plugin's wire shape: `fredo.session`'s classifier identity
/// is `gen_ai.operation.name = "run_agent"` (the direct registry arm) on a
/// `fredo-opencode-plugin` resource.
///
/// `session_end` is the ONLY difference between the two legs — a completed
/// session span ends, an in-flight one carries `"0"`. The chat span always
/// completes (it is the session's content, not its lifetime).
fn envelope(session: &str, session_end: &str, session_span: &str, chat_span: &str) -> Value {
    json!({
        "resourceSpans": [{
            "resource": { "attributes": [ attr("service.name", "fredo-opencode-plugin") ] },
            "scopeSpans": [{ "spans": [
                // The chat turn FIRST: the session span completes last in a real
                // session (the plugin's BatchSpanProcessor exports mid-session and
                // the root ends when the session does).
                {
                    "name": "llm",
                    "traceId": TRACE_ID,
                    "spanId": chat_span,
                    "startTimeUnixNano": "1100000000",
                    "endTimeUnixNano": "4000000000",
                    "attributes": [
                        attr("gen_ai.operation.name", "chat"),
                        attr("session.id", session),
                        attr("gen_ai.input.messages",
                             "[{\"role\":\"user\",\"parts\":[{\"type\":\"text\",\"content\":\"record the terminal state\"}]}]"),
                        attr("gen_ai.output.messages",
                             "[{\"role\":\"assistant\",\"parts\":[{\"type\":\"text\",\"content\":\"done\"}]}]"),
                        attr("gen_ai.response.model", "claude-sonnet-4")
                    ]
                },
                {
                    "name": "run_agent",
                    "traceId": TRACE_ID,
                    "spanId": session_span,
                    "startTimeUnixNano": "1000000000",
                    "endTimeUnixNano": session_end,
                    "attributes": [
                        attr("gen_ai.operation.name", "run_agent"),
                        attr("session.id", session),
                        attr("gen_ai.agent.name", "opencode"),
                        attr("project.id", PROJECT)
                    ]
                }
            ]}]
        }]
    })
}

// ── The harness: the receivers' own composition, minus the HTTP server ───────

struct Harness {
    classifier: Arc<IngestClassifier>,
    cache: Arc<RtdbCache>,
    rx: tokio::sync::mpsc::Receiver<PendingWrite>,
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
        MemoryStore::open(handle.clone())
            .expect("open the memory store")
            .ensure_schema()
            .await
            .expect("memory schema");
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
        // The memory member on the canonical-upsert seam — the only observer this
        // binary installs (the production composite's order is pinned by
        // `tests/feature_data_while_closed.rs`).
        install_row_upsert_observer(Arc::new(MemoryUpsertObserver::new(projection, engine)));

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
            span_store,
            pool,
        }
    }

    /// Post ONE envelope exactly as the receivers do: persist the raw spans
    /// first, then classify the same JSON through `ingest_otlp`.
    async fn ingest(&mut self, value: &Value) -> usize {
        let request: ExportTraceServiceRequest = serde_json::from_value(value.clone())
            .expect("the envelope is standard OTLP/JSON (hex ids, camelCase keys)");
        let raw = raw_spans_from_export(&request, "otlp_http");
        assert_eq!(raw.len(), 2, "the envelope carries the chat span and the session span");
        let inserted = self
            .span_store
            .insert_raw_spans(&raw)
            .await
            .expect("persist the raw spans before classification");
        assert_eq!(inserted, 2, "both spans reach telemetry_spans");

        let rows = self
            .classifier
            .ingest_otlp(Transport::OtlpHttp, value)
            .await;
        self.flush_rows().await;
        rows
    }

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
}

impl Drop for Harness {
    fn drop(&mut self) {
        clear_row_upsert_observer();
    }
}

// ── The ONE gated test (one embedded server per binary) ──────────────────────

#[tokio::test(flavor = "multi_thread")]
async fn session_terminal_suite() {
    if !pg_enabled() {
        eprintln!("session_terminal_pg: skipping — set {GATE_ENV}=1 to run the gated PG suite");
        return;
    }

    let tmp = repo_tmp();
    std::fs::create_dir_all(&tmp).expect("create .opencode/tmp/3142");
    let data_dir = tmp.join("pgdata-terminal");
    let app_dir = tmp.join("pgtest-app-terminal");
    std::fs::create_dir_all(&data_dir).expect("create the FS-1 data dir");
    std::fs::create_dir_all(&app_dir).expect("create the runtime app dir");
    std::env::set_var(PG_DATA_DIR_ENV, &data_dir);

    let mut runtime = PgRuntime::new(&app_dir, "fredo-test-password".to_string());
    runtime.setup().await.expect("embedded PostgreSQL setup (bounded)");
    runtime
        .apply_server_knobs()
        .expect("server-memory knob overlay");
    runtime.start().await.expect("embedded PostgreSQL start (bounded)");
    runtime
        .migrate_database_identity()
        .await
        .expect("database-identity migration (bounded)");
    runtime.probe_ready().await.expect("embedded PostgreSQL readiness (bounded)");
    let url = runtime.connection_url();
    let port = runtime.port();

    // Phase 1 — a COMPLETED session span derives a terminal row and a memory.
    {
        let pool = build_pool(&url, &unique_schema("terminal_ended")).await;
        let mut harness = Harness::new(pool.clone()).await;
        let value = envelope(
            SESSION_ENDED,
            "9000000000",
            "aaad6b7169203171",
            "aaad6b7169203172",
        );
        assert!(
            harness.ingest(&value).await >= 2,
            "the envelope classifies a session row and a chat row"
        );

        // (a) ONE terminal row at ONE key.
        let rows: Vec<(String, String)> = sqlx::query_as(
            "SELECT correlation_id, state FROM agent_session_rows WHERE session_id = $1",
        )
        .bind(SESSION_ENDED)
        .fetch_all(&pool)
        .await
        .expect("read the session's agent rows");
        assert_eq!(
            rows.len(),
            1,
            "a completed session span must occupy exactly ONE (sessionId, correlationId) \
             key — a second key would mean the correlation-minting input was rewired: {rows:?}"
        );
        assert_eq!(rows[0].1, "response", "REQ-11 on the ROW: a completed span is terminal");
        assert!(
            rows[0].0.starts_with(&format!("{SESSION_ENDED}_")),
            "the row keeps the per-turn key the session-keyed classifier mints: {}",
            rows[0].0
        );
        let ended_at_ns: Option<i64> =
            sqlx::query_scalar("SELECT ended_at_ns FROM agent_session_rows WHERE session_id = $1")
                .bind(SESSION_ENDED)
                .fetch_one(&pool)
                .await
                .expect("read ended_at_ns");
        assert_eq!(
            ended_at_ns,
            Some(9_000_000_000),
            "`state` and `ended_at_ns` agree by construction (one span_timing_ns read)"
        );

        // (b) the observer fired and the projection ran.
        assert_eq!(
            harness.await_memory_rows(SESSION_ENDED, 1).await,
            1,
            "the terminal row must fire the memory projection (exactly one episode)"
        );

        // (c) the episode row, with resolving provenance.
        let (kind, text, excerpt, span_ids, project_id): (
            String,
            String,
            String,
            Vec<String>,
            String,
        ) = sqlx::query_as(
            "SELECT kind, text, source_excerpt, source_span_ids, project_id \
             FROM memory_records WHERE scope_session_id = $1",
        )
        .bind(SESSION_ENDED)
        .fetch_one(&pool)
        .await
        .expect("read the episode");
        assert_eq!(kind, "episode");
        assert_eq!(project_id, PROJECT, "the span's project.id scopes the memory");
        assert!(!text.trim().is_empty(), "AC-1: non-empty text");
        assert!(!excerpt.trim().is_empty(), "AC-1: non-empty source_excerpt");
        // Provenance precedence is the documented one: the JOIN leg wins whenever
        // it resolves (here the chat span, whose row was flushed with its own
        // start stamp), and the session-level fallback covers a group with no
        // joinable rows. Either way the array is non-empty and every member
        // RESOLVES — which is what AC-1 constrains.
        assert!(
            !span_ids.is_empty(),
            "AC-1: a memory never carries an empty provenance array"
        );
        assert!(
            span_ids.iter().any(|id| id == "aaad6b7169203172"),
            "the chat turn's span is in the provenance: {span_ids:?}"
        );
        let resolved: i64 =
            sqlx::query_scalar("SELECT count(*) FROM telemetry_spans WHERE span_id = ANY($1)")
                .bind(&span_ids)
                .fetch_one(&pool)
                .await
                .expect("resolve the provenance ids");
        assert_eq!(
            resolved as usize,
            span_ids.len(),
            "every source_span_ids member must resolve in telemetry_spans: {span_ids:?}"
        );

        drop(harness);
        pool.close().await;
    }

    // Phase 2 — THE FAILABLE CONTROL: the same envelope with `"0"` end time.
    {
        let pool = build_pool(&url, &unique_schema("terminal_live")).await;
        let mut harness = Harness::new(pool.clone()).await;
        let value = envelope(
            SESSION_IN_FLIGHT,
            "0",
            "aaad6b7169203181",
            "aaad6b7169203182",
        );
        harness.ingest(&value).await;

        let rows: Vec<(String, String)> = sqlx::query_as(
            "SELECT correlation_id, state FROM agent_session_rows WHERE session_id = $1",
        )
        .bind(SESSION_IN_FLIGHT)
        .fetch_all(&pool)
        .await
        .expect("read the in-flight session's agent rows");
        assert_eq!(rows.len(), 1);
        assert_eq!(
            rows[0].1, "init",
            "the zero-read guard: `endTimeUnixNano: \"0\"` is an UNENDED span, so the \
             row stays Init (a presence test would call it complete on first export)"
        );
        let ended_at_ns: Option<i64> =
            sqlx::query_scalar("SELECT ended_at_ns FROM agent_session_rows WHERE session_id = $1")
                .bind(SESSION_IN_FLIGHT)
                .fetch_one(&pool)
                .await
                .expect("read ended_at_ns");
        assert_eq!(ended_at_ns, None, "an unended span records no end time either");

        // No projection: the member never sees a terminal state. Bounded wait so
        // the zero is measured, not assumed.
        tokio::time::sleep(Duration::from_millis(600)).await;
        assert_eq!(
            harness.memory_rows(SESSION_IN_FLIGHT).await,
            0,
            "an in-flight session must produce NO memory — this leg reddens if the \
             presence test replaces the zero-read guard"
        );
        let anywhere: i64 = sqlx::query_scalar("SELECT count(*) FROM memory_records")
            .fetch_one(&pool)
            .await
            .expect("count every memory row");
        assert_eq!(anywhere, 0, "the control leg writes no memory row at all");

        drop(harness);
        pool.close().await;
    }

    // ── G-263 teardown: finite bound + guaranteed hard-kill + no orphan ──────
    let started = Instant::now();
    let outcome = runtime.stop_bounded(STOP_BOUND).await;
    let elapsed = started.elapsed();
    eprintln!("session_terminal_pg: stop_bounded -> {outcome:?} in {elapsed:?}");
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

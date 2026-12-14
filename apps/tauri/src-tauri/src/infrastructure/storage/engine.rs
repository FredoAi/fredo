//! Storage engine seam (Spec #2975, ST-1; PostgreSQL-only since Spec #3005 ST-6).
//!
//! The ONE seam every migrated store consumes, so no consumer invents its own
//! connection or dialect. It defines the engine types, the swap-once shared
//! handle, the read-only canonical seam, the identifier-quoting rule, and the
//! pool sizing constants.
//!
//! PostgreSQL is the ONLY engine. The SQLite data plane was removed by Spec
//! #2979 CU-2; the SQLite control plane and its file-database dependency were
//! removed by Spec #3005 ST-6. The one synchronous pre-PostgreSQL key lives in
//! [`super::boot_config`] and the synchronous settings plane is the volatile
//! [`super::settings_cache::SettingsCache`].

use anyhow::Result;
use std::sync::{Arc, Mutex, MutexGuard, RwLock};

// -- Pool + server tuning constants (Spec #2975 Q-6; Spec #3028 connection policy)

/// Shared-pool sizing: `max_connections` inside the required 5-10 band
/// (REQ-5/EARS-5.1). **UNCHANGED by Spec #3028** — this is the tuned band. The
/// embedded server limit ([`PG_SERVER_MAX_CONNECTIONS`]) is raised ABOVE it so
/// the pool can no longer hold every server slot (the observed 8/8 saturation).
pub const PG_POOL_MAX_CONNECTIONS: u32 = 8;
/// Embedded-server `max_connections` (Spec #3028): the single HIGHEST of the
/// three connection-count values. Budget: 8 (shared pool) + 2 (the built-in PG
/// app) + 2 spare (an external `psql` + the superuser reserve) = 12. MUST stay
/// strictly greater than both [`PG_POOL_MAX_CONNECTIONS`] and
/// [`PG_DBCLIENT_MAX_OPEN_CONNECTIONS`] — the headroom invariant is pinned by
/// the same-module unit test below (a re-introduced equality fails CI).
pub const PG_SERVER_MAX_CONNECTIONS: u32 = 12;
/// Built-in PostgreSQL app open-connection cap (Spec #3028). Each open PG-app
/// connection is its OWN one-slot pool, so this stays strictly below the server
/// limit and fits the server's headroom above the shared pool cap.
pub const PG_DBCLIENT_MAX_OPEN_CONNECTIONS: u32 = 2;
/// Keep one warm connection; the rest are opened on demand.
pub const PG_POOL_MIN_CONNECTIONS: u32 = 1;
/// Bound every pool acquisition (G-263: no unbounded wait).
pub const PG_POOL_ACQUIRE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(5);
/// Reap idle connections after 10 minutes.
pub const PG_POOL_IDLE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(600);
/// Recycle every connection after 30 minutes.
pub const PG_POOL_MAX_LIFETIME: std::time::Duration = std::time::Duration::from_secs(1800);

/// Test-only shared-pool occupancy seam (Spec #3028, ST-4 / G-275/G-300).
///
/// Set to a positive integer `n` to make [`build_pg_pool_inner`] spawn a holder
/// that acquires and holds `min(n, PG_POOL_MAX_CONNECTIONS)` connections for the
/// rest of the test process's lifetime — driving the SHARED application pool to
/// full occupancy so AC3/R-3 ("pool at full occupancy ⇒ an extra client still
/// connects") is exercised literally. DEFAULT-INERT: unset / `0` / `false` adds
/// no task and no connection, so the build is byte-identical in normal use. It is
/// a test seam, never a user-configurable setting, and it never changes
/// [`PG_POOL_MAX_CONNECTIONS`].
pub const FREDO_PG_POOL_TEST_HOLD_ENV: &str = "FREDO_PG_POOL_TEST_HOLD";

/// The hot PostgreSQL statements the slice-3 stores prepare ONCE and reuse
/// (`sqlx::query(...).persistent(true)`), per Q-6 (Spec #2976).
///
/// These nine statements dominate the write-behind / point-read / prune paths.
/// Every other statement uses sqlx's default one-shot path; the pool's
/// per-connection statement cache is the sqlx default (no change), and the pool
/// sizing constants above stay verbatim (Q-6).
///
/// - three `*_rows` full-row upserts (REQ-3): `chat_rows` / `tool_use_rows` /
///   `agent_session_rows`
/// - three point reads (REQ-6): `get_chat_row` / `get_tool_use_row` /
///   `get_agent_session_row`
/// - the durable-seq seed (REQ-7): `SELECT COALESCE(MAX(seq), 0) …`
/// - the two prune `DELETE … RETURNING` forms (REQ-8): retention + global cap
pub const PG_PERSISTENT_STATEMENTS: [&str; 9] = [
    "chat_rows_upsert",
    "tool_use_rows_upsert",
    "agent_session_rows_upsert",
    "get_chat_row",
    "get_tool_use_row",
    "get_agent_session_row",
    "max_seq",
    "prune_retention",
    "prune_global_cap",
];

// -- Dialect ------------------------------------------------------------------

/// Which SQL dialect the active engine speaks. Returned by
/// [`StoreEngine::dialect`].
///
/// Since Spec #2979 CU-2 the data plane is PostgreSQL-only, so this enum has a
/// single variant; it is retained as the serialized status token (CU-3 extends
/// the status wire).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dialect {
    Postgres,
}

// -- Engines ------------------------------------------------------------------

/// ONE shared async PostgreSQL pool for the migrated family. Built once by ST-2
/// on the background task after the supervisor's readiness resolves; installed
/// exactly once into an [`EngineHandle`].
pub struct PgEngine {
    pub pool: sqlx::PgPool,
    pub url: String,
}

/// The active data-plane engine. Cloned into every migrated store.
///
/// Since Spec #2979 CU-2 the migrated stores are PostgreSQL-only, so this enum
/// has a single variant. The synchronous control plane is the volatile
/// [`super::settings_cache::SettingsCache`] (Spec #3005 ST-2), not a file DB.
#[derive(Clone)]
pub enum StoreEngine {
    Postgres(Arc<PgEngine>),
}

impl StoreEngine {
    /// The SQL dialect this engine speaks (always PostgreSQL).
    pub fn dialect(&self) -> Dialect {
        Dialect::Postgres
    }

    /// The read-only canonical reader for this engine (AC3 / REQ-9).
    ///
    /// The ONE handle every canonical reader (the canonical backfill, provider
    /// re-derivation, and the declared-table backfill) consumes: the shared
    /// PostgreSQL pool, whose reads are wrapped in [`begin_read_only`]. `None`
    /// only when no engine is available.
    pub fn canonical_reader(&self) -> Option<CanonicalReader> {
        let StoreEngine::Postgres(engine) = self;
        Some(CanonicalReader::Postgres(engine.pool.clone()))
    }

    /// The active PostgreSQL pool (REQ-9).
    pub fn pg_pool(&self) -> &sqlx::PgPool {
        let StoreEngine::Postgres(engine) = self;
        &engine.pool
    }
}

// -- The read-only canonical seam (Spec #2976, ST-1) --------------------------

/// The read-only canonical reader (AC3 / REQ-9).
///
/// Since Spec #2979 CU-2 the data plane is PostgreSQL-only, so the reader always
/// carries a clone of the shared [`sqlx::PgPool`]; every read is wrapped in a
/// read-only transaction via [`begin_read_only`].
///
/// No canonical reader invents its own connection: the handle is derived from
/// [`StoreEngine::canonical_reader`], which follows the active engine.
#[derive(Clone)]
pub enum CanonicalReader {
    /// The shared PostgreSQL pool; wrap reads in [`begin_read_only`].
    Postgres(sqlx::PgPool),
}

/// The PostgreSQL analogue of `PRAGMA query_only=ON`: begin a
/// `START TRANSACTION READ ONLY` transaction on the shared pool (REQ-9).
///
/// Every write through the returned transaction is rejected by PostgreSQL, so a
/// canonical reader can never mutate `telemetry_spans` / `*_rows`. A rejected
/// write aborts only the transaction — the connection returns to the pool on
/// drop and writers are unaffected. Bounded by the pool's own acquire timeout
/// (G-263).
pub async fn begin_read_only(
    pool: &sqlx::PgPool,
) -> Result<sqlx::Transaction<'static, sqlx::Postgres>> {
    pool.begin_with("START TRANSACTION READ ONLY")
        .await
        .map_err(|error| anyhow::anyhow!("[pg:read-only] {error}"))
}

// -- The swap-once handle -----------------------------------------------------

/// The swap-once shared handle held by every migrated store (`Arc`-cloned).
///
/// Starts **pending** (no data-plane engine); [`Self::install`] performs the ONE
/// `Pending -> PostgreSQL` transition when the managed server becomes ready.
/// Until then, a data-plane operation fail-closes with a structured error
/// ([`Self::pg`]) rather than serving from SQLite (R-3.2). A reader that already
/// captured the previous `Arc` keeps completing on that engine — the swap never
/// invalidates an in-flight read.
pub struct EngineHandle {
    inner: RwLock<Option<Arc<StoreEngine>>>,
}

impl EngineHandle {
    /// A handle with no data-plane engine installed yet. The supervisor installs
    /// the PostgreSQL pool once the managed server is ready.
    pub fn new_pending() -> Arc<Self> {
        Arc::new(EngineHandle {
            inner: RwLock::new(None),
        })
    }

    /// Wrap an already-built engine (test/eager construction).
    pub fn new(engine: StoreEngine) -> Arc<Self> {
        Arc::new(EngineHandle {
            inner: RwLock::new(Some(Arc::new(engine))),
        })
    }

    /// The active engine, or `None` while the PostgreSQL pool is not installed.
    pub fn engine(&self) -> Option<Arc<StoreEngine>> {
        lock_read(&self.inner).clone()
    }

    /// The ONLY path to PostgreSQL: install `engine` exactly once.
    ///
    /// Swap-once semantics: only the first `Pending -> PostgreSQL` transition
    /// replaces the active engine; every later call is a no-op (first-wins), so
    /// a second install can never replace an active pool.
    pub fn install(&self, engine: StoreEngine) {
        let mut guard = lock_write(&self.inner);
        if guard.is_none() {
            *guard = Some(Arc::new(engine));
        }
    }

    /// Re-point the active engine (config-apply restart path ONLY). Unconditional
    /// replace; unlike `install` (first-wins), later callers see the new Arc.
    ///
    /// Spec #3022 ST-3: a pinned `config.port` or a changed password moves the
    /// pool URL, so the running storage engine must be re-pointed at the rebuilt
    /// pool. The swap-once [`Self::install`] would silently no-op here, leaving
    /// the app serving a dead pool. A reader that captured the previous `Arc`
    /// still completes on that engine — the swap never invalidates an in-flight
    /// read (same guarantee as `install`).
    pub fn swap(&self, engine: StoreEngine) {
        *lock_write(&self.inner) = Some(Arc::new(engine));
    }

    /// The active engine, or a structured fail-closed error when the PostgreSQL
    /// pool is not installed yet (R-3.2: a data-plane op never serves from
    /// SQLite).
    pub fn engine_or_err(&self) -> Result<Arc<StoreEngine>> {
        self.engine().ok_or_else(|| {
            anyhow::anyhow!(
                "[storage] engine not ready: the PostgreSQL pool is not installed yet (fail-closed, R-3.2)"
            )
        })
    }

    /// The active PostgreSQL engine, or a structured fail-closed error when the
    /// pool is not installed yet (R-3.2: a data-plane op never serves from
    /// SQLite).
    pub fn pg(&self) -> Result<Arc<PgEngine>> {
        match self.engine() {
            Some(engine) => {
                let StoreEngine::Postgres(pg) = engine.as_ref();
                Ok(Arc::clone(pg))
            }
            None => Err(anyhow::anyhow!(
                "[storage] engine not ready: the PostgreSQL pool is not installed yet (fail-closed, R-3.2)"
            )),
        }
    }
}

// -- Identifier quoting -------------------------------------------------------

/// Double-quote a dynamic SQL identifier, doubling any embedded `"` (Q-9).
///
/// The ONLY identifier-quoting rule; identifiers are derived solely from
/// [`crate::infrastructure::storage::application_store::DynamicTableStore::validate_namespace`].
pub fn quote_ident(ident: &str) -> String {
    format!("\"{}\"", ident.replace('"', "\"\""))
}

// -- Lock helpers (poison-recovering; no `unwrap`) ----------------------------

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn lock_read<T>(rwlock: &RwLock<T>) -> std::sync::RwLockReadGuard<'_, T> {
    rwlock.read().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn lock_write<T>(rwlock: &RwLock<T>) -> std::sync::RwLockWriteGuard<'_, T> {
    rwlock.write().unwrap_or_else(|poisoned| poisoned.into_inner())
}

// -- PostgreSQL pool build (Spec #2975, ST-2) ---------------------------------

/// Wall-clock bound on the WHOLE pool build + schema init (G-263). Every leg of
/// the build is additionally bounded by the pool's own acquire timeout.
pub const PG_POOL_BUILD_BOUND: std::time::Duration = std::time::Duration::from_secs(30);

/// A named stage of the bounded pool build. The **FS-4** injectable fault seam
/// (`FREDO_PG_POOL_FORCE_FAIL`, owned by `applications::pg_supervisor`) forces the
/// build to fail AT one of these stages, so the fail-closed `Pending` outcome
/// (no engine installed; there is NO SQLite data-plane fallback) is observable
/// without corrupting a real data dir (G-275).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PgPoolStage {
    /// Establish the pool (real connections to the managed server).
    Connect,
    /// Create the shared `settings` KV schema on the new pool.
    SchemaInit,
}

impl PgPoolStage {
    /// Parse a fault-seam value into a stage. `None` for blank/unset;
    /// `1`/`true`/`yes`/`connect` => [`PgPoolStage::Connect`]; a schema spelling
    /// => [`PgPoolStage::SchemaInit`]; any other non-blank value still forces a
    /// failure (at `Connect`), so a simple truthy toggle is enough.
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "" => None,
            "schema" | "schema-init" | "schema_init" | "schemainit" => Some(PgPoolStage::SchemaInit),
            _ => Some(PgPoolStage::Connect),
        }
    }

    /// The stage's stable name, used in the structured failure reason.
    pub fn name(self) -> &'static str {
        match self {
            PgPoolStage::Connect => "connect",
            PgPoolStage::SchemaInit => "schemaInit",
        }
    }
}

/// Build ONE bounded `sqlx::PgPool` against `url`, then run the shared schema
/// init.
///
/// Fail-closed contract (REQ-3/EARS-3.2): ANY error or timeout returns `Err` and
/// no pool — the caller installs nothing and the app stays on SQLite. `force_fail`
/// is the **FS-4** fault seam (G-275): when `Some`, the build fails at that named
/// stage without touching a real data dir (REQ-3/EARS-3.3).
pub async fn build_pg_pool(url: &str, force_fail: Option<PgPoolStage>) -> Result<PgEngine> {
    match tokio::time::timeout(PG_POOL_BUILD_BOUND, build_pg_pool_inner(url, force_fail)).await {
        Ok(result) => result,
        Err(_) => Err(anyhow::anyhow!(
            "[pool] the pool build exceeded its {PG_POOL_BUILD_BOUND:?} wall-clock bound"
        )),
    }
}

async fn build_pg_pool_inner(url: &str, force_fail: Option<PgPoolStage>) -> Result<PgEngine> {
    // FS-4: fail at the named stage, deterministically, before connecting.
    if force_fail == Some(PgPoolStage::Connect) {
        return Err(forced_pool_failure(PgPoolStage::Connect));
    }

    let pool = sqlx::postgres::PgPoolOptions::new()
        .min_connections(PG_POOL_MIN_CONNECTIONS)
        .max_connections(PG_POOL_MAX_CONNECTIONS)
        .acquire_timeout(PG_POOL_ACQUIRE_TIMEOUT)
        .idle_timeout(Some(PG_POOL_IDLE_TIMEOUT))
        .max_lifetime(Some(PG_POOL_MAX_LIFETIME))
        .connect(url)
        .await
        .map_err(|error| anyhow::anyhow!("[pool:connect] {error}"))?;

    // FS-4: fail after the pool connected but before schema init.
    if force_fail == Some(PgPoolStage::SchemaInit) {
        return Err(forced_pool_failure(PgPoolStage::SchemaInit));
    }

    ensure_settings_schema(&pool)
        .await
        .map_err(|error| anyhow::anyhow!("[pool:schemaInit] {error}"))?;

    // ST-4 test-only occupancy seam: DEFAULT-INERT. When
    // `FREDO_PG_POOL_TEST_HOLD=<n>` is set to a positive integer, spawn a holder
    // that takes `min(n, PG_POOL_MAX_CONNECTIONS)` shared-pool connections for
    // the rest of the test process's lifetime, so AC3's literal full-occupancy
    // leg can be driven. Unset / `0` / `false` spawns nothing and adds no
    // connection, so the normal build stays byte-identical.
    let test_hold = std::env::var(FREDO_PG_POOL_TEST_HOLD_ENV).ok();
    if let Some(hold) = pool_test_hold(test_hold.as_deref()) {
        spawn_pool_test_holder(pool.clone(), hold);
    }

    Ok(PgEngine {
        pool,
        url: url.to_string(),
    })
}

fn forced_pool_failure(stage: PgPoolStage) -> anyhow::Error {
    anyhow::anyhow!(
        "[pool:{}] forced failure via the FS-4 fault seam",
        stage.name()
    )
}

// -- Test-only pool-occupancy seam (Spec #3028, ST-4) -------------------------

/// Resolve the [`FREDO_PG_POOL_TEST_HOLD_ENV`] occupancy seam value.
///
/// PURE and env-free so it is unit-pinned without mutating the process
/// environment (G-222). Returns `Some(n)` only for a positive integer `n`;
/// unset, blank, `0`, `false` (any case), or any non-numeric value yields
/// `None`, keeping the seam INERT by default (no task, no extra connection).
pub fn pool_test_hold(raw: Option<&str>) -> Option<u32> {
    let raw = raw?.trim();
    if raw.is_empty() || raw.eq_ignore_ascii_case("false") {
        return None;
    }
    match raw.parse::<u32>() {
        Ok(n) if n > 0 => Some(n),
        _ => None,
    }
}

/// Spawn the test-only occupancy holder: acquire and hold `min(hold,
/// PG_POOL_MAX_CONNECTIONS)` connections for the rest of the process lifetime.
///
/// Spawned via [`tauri::async_runtime::spawn`] (never `tokio::spawn` — it panics
/// with "no reactor"; G-275). The holder is fire-and-forget: the bounded build
/// path never awaits it. Each acquire is bounded by the pool's
/// [`PG_POOL_ACQUIRE_TIMEOUT`]; the final wait is a parked, never-resolving
/// future with no external resource, so there is no unbounded await (G-263).
fn spawn_pool_test_holder(pool: sqlx::PgPool, hold: u32) {
    let hold = hold.min(PG_POOL_MAX_CONNECTIONS);
    tauri::async_runtime::spawn(async move {
        let mut held = Vec::with_capacity(hold as usize);
        for _ in 0..hold {
            match pool.acquire().await {
                Ok(connection) => held.push(connection),
                // A failed acquire ends the attempt; the connections acquired so
                // far stay held for the process lifetime regardless.
                Err(_) => break,
            }
        }
        // Park forever, keeping `held` alive across the await point.
        std::future::pending::<()>().await;
        drop(held);
    });
}

/// Create the shared `settings` KV schema on a PostgreSQL pool (idempotent).
pub async fn ensure_settings_schema(pool: &sqlx::PgPool) -> Result<()> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )",
    )
    .execute(pool)
    .await?;
    Ok(())
}

// -- Slice-3 PostgreSQL schema init (Spec #2976, ST-1) ------------------------

/// The PostgreSQL DDL for the three RTDB canonical `*_rows` tables + their
/// indexes (REQ-2), 1:1 with the SQLite schema (`rtdb/store.rs::ensure_schema`;
/// C1 type map `TEXT→TEXT`, `INTEGER→BIGINT`, `REAL→DOUBLE PRECISION`).
///
/// The single PostgreSQL DDL source for these tables: the startup schema-init
/// registry ([`StorageEngineState::register_slice3_pg_schema_inits`]) and the
/// store's `ensure_schema` PostgreSQL arm both route here, so the DDL is never
/// re-declared (NFR-6 spirit). `provider` is `NOT NULL DEFAULT 'unknown'`, the
/// composite `(session_id, correlation_id)` is the PK, and re-running is a no-op.
pub const PG_RTDB_ROWS_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS chat_rows (
    session_id                  TEXT NOT NULL,
    correlation_id              TEXT NOT NULL,
    seq                         BIGINT NOT NULL,
    started_at_ns               BIGINT,
    ended_at_ns                 BIGINT,
    updated_at                  TEXT NOT NULL,
    state                       TEXT NOT NULL,
    user_message                TEXT,
    agent_reply                 TEXT,
    prompt_tokens               BIGINT,
    completion_tokens           BIGINT,
    cache_read_tokens           BIGINT,
    cost_usd                    DOUBLE PRECISION,
    model                       TEXT,
    parent_session_id           TEXT,
    composited_child_session_id TEXT,
    raw_json                    TEXT NOT NULL,
    provider                    TEXT NOT NULL DEFAULT 'unknown',
    PRIMARY KEY (session_id, correlation_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_started ON chat_rows(started_at_ns);
CREATE INDEX IF NOT EXISTS idx_chat_session_time ON chat_rows(session_id, started_at_ns);
CREATE INDEX IF NOT EXISTS idx_chat_updated ON chat_rows(updated_at);
CREATE TABLE IF NOT EXISTS tool_use_rows (
    session_id                 TEXT NOT NULL,
    correlation_id             TEXT NOT NULL,
    seq                        BIGINT NOT NULL,
    started_at_ns              BIGINT,
    ended_at_ns                BIGINT,
    updated_at                 TEXT NOT NULL,
    state                      TEXT NOT NULL,
    tool_name                  TEXT,
    tool_success               BIGINT,
    tool_error                 TEXT,
    duration_ms                BIGINT,
    tool_input_json            TEXT,
    tool_output_json           TEXT,
    is_subagent                BIGINT,
    raw_json                   TEXT NOT NULL,
    provider                   TEXT NOT NULL DEFAULT 'unknown',
    PRIMARY KEY (session_id, correlation_id)
);
CREATE INDEX IF NOT EXISTS idx_tool_started ON tool_use_rows(started_at_ns);
CREATE INDEX IF NOT EXISTS idx_tool_session_time ON tool_use_rows(session_id, started_at_ns);
CREATE INDEX IF NOT EXISTS idx_tool_updated ON tool_use_rows(updated_at);
CREATE TABLE IF NOT EXISTS agent_session_rows (
    session_id                 TEXT NOT NULL,
    correlation_id             TEXT NOT NULL,
    seq                        BIGINT NOT NULL,
    started_at_ns              BIGINT,
    ended_at_ns                BIGINT,
    updated_at                 TEXT NOT NULL,
    state                      TEXT NOT NULL,
    total_tokens               BIGINT,
    total_messages             BIGINT,
    total_cost_usd             DOUBLE PRECISION,
    agent_name                 TEXT,
    raw_json                   TEXT NOT NULL,
    provider                   TEXT NOT NULL DEFAULT 'unknown',
    PRIMARY KEY (session_id, correlation_id)
);
CREATE INDEX IF NOT EXISTS idx_agent_started ON agent_session_rows(started_at_ns);
CREATE INDEX IF NOT EXISTS idx_agent_session_time ON agent_session_rows(session_id, started_at_ns);
CREATE INDEX IF NOT EXISTS idx_agent_updated ON agent_session_rows(updated_at);
"#;

/// The PostgreSQL DDL for the three telemetry tables + their indexes (REQ-2),
/// with the C1 type map (`INTEGER→BIGINT`, `REAL→DOUBLE PRECISION`, and
/// `GENERATED ALWAYS AS IDENTITY` identity columns).
///
/// The single PostgreSQL DDL source for these tables (see [`PG_RTDB_ROWS_DDL`]).
/// `telemetry_spans` keeps the `span_id` PK and the `WHERE status_code = 'ERROR'`
/// partial index; `telemetry_logs.id` / `telemetry_metrics.id` are
/// `BIGINT GENERATED ALWAYS AS IDENTITY`.
pub const PG_TELEMETRY_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS telemetry_spans (
    trace_id        TEXT NOT NULL,
    span_id         TEXT PRIMARY KEY,
    parent_span_id  TEXT,
    span_name       TEXT NOT NULL,
    span_kind       TEXT NOT NULL DEFAULT 'INTERNAL',
    start_time_ns   BIGINT NOT NULL,
    end_time_ns     BIGINT,
    status_code     TEXT NOT NULL DEFAULT 'UNSET',
    status_message  TEXT,
    session_id      TEXT NOT NULL,
    attributes_json TEXT,
    events_json     TEXT,
    provider        TEXT,
    transport       TEXT,
    event_type      TEXT,
    ingested_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_telemetry_spans_trace_id ON telemetry_spans(trace_id);
CREATE INDEX IF NOT EXISTS idx_telemetry_spans_start_time ON telemetry_spans(start_time_ns);
CREATE INDEX IF NOT EXISTS idx_telemetry_spans_session ON telemetry_spans(session_id, start_time_ns);
CREATE INDEX IF NOT EXISTS idx_telemetry_spans_event_type ON telemetry_spans(event_type, start_time_ns);
CREATE INDEX IF NOT EXISTS idx_telemetry_spans_error ON telemetry_spans(status_code) WHERE status_code = 'ERROR';
CREATE TABLE IF NOT EXISTS telemetry_logs (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    timestamp       TEXT NOT NULL,
    level           TEXT NOT NULL,
    target          TEXT NOT NULL,
    message         TEXT NOT NULL,
    attributes_json TEXT DEFAULT '{}',
    trace_id        TEXT,
    span_id         TEXT,
    session_id      TEXT
);
CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON telemetry_logs(timestamp);
CREATE INDEX IF NOT EXISTS idx_logs_level ON telemetry_logs(level);
CREATE INDEX IF NOT EXISTS idx_logs_trace_id ON telemetry_logs(trace_id);
CREATE INDEX IF NOT EXISTS idx_logs_session_id ON telemetry_logs(session_id);
CREATE TABLE IF NOT EXISTS telemetry_metrics (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    metric_name          TEXT NOT NULL,
    metric_type          TEXT NOT NULL,
    labels_json          TEXT DEFAULT '{}',
    value                DOUBLE PRECISION NOT NULL,
    timestamp            TEXT NOT NULL,
    aggregation_window_s BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_metrics_name_time ON telemetry_metrics(metric_name, timestamp);
"#;

/// The PostgreSQL DDL for the durable agent-memory family (Spec #3142, ST-1):
/// `memory_records` + `memory_tombstones` + their indexes.
///
/// The single PostgreSQL DDL source for these two tables (the [`PG_RTDB_ROWS_DDL`]
/// / [`PG_TELEMETRY_DDL`] rule — no second DDL source, no runtime `CREATE TABLE`
/// elsewhere). It is registered as the THIRD slice-3 initializer
/// ([`StorageEngineState::register_slice3_pg_schema_inits`]), so the family exists
/// on a fresh cluster before any application op.
///
/// Shape notes (all binding for the memory writer):
/// - `PRIMARY KEY (project_id, record_id)` — one record identity per project, so
///   an occurrence re-projection is an `ON CONFLICT DO NOTHING` no-op (AC-2).
/// - `project_id` is `NOT NULL`: the caller resolves it (falling back to the
///   literal `'unscoped'`), so a row can never be project-less (AC-4/AC-5).
/// - `kind` and `trust` carry `CHECK` domains; `'unknown'` is not a trust tier.
/// - `deleted_at` marks a deleted-but-retained record; `memory_tombstones` holds
///   `(project_id, content_key)`, the aggregate-delete key that makes a delete
///   survive a re-projection (AC-3).
/// - `distilled_text` / `embedding` / `embedding_model` are declared NOW and left
///   unpopulated — nothing fills them yet, and #3448 adds no row migration (its
///   only schema statement is the idempotent additive GIN index below).
/// - `tsv` is a `STORED` generated column over `text` (the pinned PostgreSQL
///   **18.6.0** accepts it: `to_tsvector(regconfig, text)` is IMMUTABLE, which a
///   generated expression requires). The recall query (`MEMORY_SEARCH_SQL` in
///   `storage/memory_store.rs`) is its FIRST consumer, served by
///   `idx_memory_records_tsv_gin`. Named fallback if a target ever rejects the
///   generated form: declare a plain nullable `tsv tsvector` and leave it
///   unpopulated — the recall path would then answer `Absent` for every query
///   until a writer populated it.
///
/// `IF NOT EXISTS` on every statement is what makes the initializer idempotent:
/// a second startup re-runs this text as a no-op (AC-9).
pub const PG_MEMORY_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS memory_records (
    record_id            TEXT        NOT NULL,
    content_key          TEXT        NOT NULL,
    project_id           TEXT        NOT NULL,
    kind                 TEXT        NOT NULL CHECK (kind IN ('fact','episode','procedure')),
    text                 TEXT        NOT NULL DEFAULT '',
    source_excerpt       TEXT        NOT NULL DEFAULT '',
    source_span_ids      TEXT[]      NOT NULL DEFAULT '{}',
    scope_session_id     TEXT,
    trust                TEXT        NOT NULL CHECK (trust IN ('authoritative','observation')),
    confidence           DOUBLE PRECISION,
    importance           DOUBLE PRECISION,
    reinforcement_count  INTEGER     NOT NULL DEFAULT 0,
    start_time_ns        BIGINT,
    created_at           TEXT        NOT NULL,
    last_seen_at         TEXT,
    valid_from           TEXT,
    valid_to             TEXT,
    deleted_at           TEXT,
    source_evicted_at    TEXT,
    distilled_text       TEXT,
    embedding            BYTEA,
    embedding_model      TEXT,
    tsv                  tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(text,''))) STORED,
    PRIMARY KEY (project_id, record_id)
);
CREATE INDEX IF NOT EXISTS idx_memory_records_project ON memory_records(project_id, kind);
CREATE INDEX IF NOT EXISTS idx_memory_records_scope   ON memory_records(project_id, scope_session_id);
CREATE INDEX IF NOT EXISTS idx_memory_records_content ON memory_records(project_id, content_key);
CREATE INDEX IF NOT EXISTS idx_memory_records_tsv_gin ON memory_records USING GIN (tsv);
CREATE TABLE IF NOT EXISTS memory_tombstones (
    project_id   TEXT NOT NULL,
    content_key  TEXT NOT NULL,
    deleted_at   TEXT NOT NULL,
    PRIMARY KEY (project_id, content_key)
);
"#;

/// Create the three RTDB canonical `*_rows` tables on a PostgreSQL pool
/// (idempotent). Runs the PostgreSQL arm of `RtdbStore::ensure_schema`.
pub fn ensure_rtdb_rows_schema_on_pg(pool: &sqlx::PgPool) -> Result<()> {
    super::application_store::block_on_pg(async {
        sqlx::raw_sql(PG_RTDB_ROWS_DDL).execute(pool).await.map(|_| ())
    })?;
    Ok(())
}

/// Create the three telemetry tables on a PostgreSQL pool (idempotent). Runs the
/// PostgreSQL arm of `SpanStore::ensure_schema` / `ensure_logs_schema` /
/// `ensure_metrics_schema`.
pub fn ensure_telemetry_schema_on_pg(pool: &sqlx::PgPool) -> Result<()> {
    super::application_store::block_on_pg(async {
        sqlx::raw_sql(PG_TELEMETRY_DDL).execute(pool).await.map(|_| ())
    })?;
    Ok(())
}

/// Create the two agent-memory tables on a PostgreSQL pool (idempotent).
///
/// Runs [`PG_MEMORY_DDL`] — the single DDL source for `memory_records` /
/// `memory_tombstones` (Spec #3142, ST-1). Registered as the third slice-3
/// initializer so a fresh cluster has the memory family before any application
/// op; every statement is `IF NOT EXISTS`, so a second boot is a no-op (AC-9).
pub fn ensure_memory_schema_on_pg(pool: &sqlx::PgPool) -> Result<()> {
    super::application_store::block_on_pg(async {
        sqlx::raw_sql(PG_MEMORY_DDL).execute(pool).await.map(|_| ())
    })?;
    Ok(())
}

impl StorageEngineState {
    /// Register the eight canonical slice-3 tables' PostgreSQL schema initializers
    /// (REQ-2) for the three stores, so `lib.rs` can wire them PRE-install (ST-7).
    ///
    /// Appends three initializers — one per store — to the [`PgSchemaInit`]
    /// registry: `chat_rows` / `tool_use_rows` / `agent_session_rows`
    /// ([`ensure_rtdb_rows_schema_on_pg`]), `telemetry_spans` /
    /// `telemetry_logs` / `telemetry_metrics` ([`ensure_telemetry_schema_on_pg`]),
    /// and `memory_records` / `memory_tombstones` ([`ensure_memory_schema_on_pg`],
    /// Spec #3142 ST-1).
    /// They run against the candidate pool BEFORE it is installed, so the eight
    /// tables exist before any application op. Like every registered initializer, a
    /// failure is fail-closed (the pool is never installed).
    pub fn register_slice3_pg_schema_inits(&self) {
        self.register_pg_schema_init(Arc::new(ensure_rtdb_rows_schema_on_pg));
        self.register_pg_schema_init(Arc::new(ensure_telemetry_schema_on_pg));
        self.register_pg_schema_init(Arc::new(ensure_memory_schema_on_pg));
    }
}

// -- Engine status (Spec #2975, ST-2) -----------------------------------------

/// Serialize [`Dialect`] as its lowercase wire name (`"postgres"`), the shape
/// `storage_engine_status` exposes to the webview.
impl serde::Serialize for Dialect {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(match self {
            Dialect::Postgres => "postgres",
        })
    }
}

/// Read-only observable storage-engine status (the live hook for the fail-closed
/// seam). `engine` is the TARGET dialect (always `postgres` since CU-2);
/// `ready` is `true` only once the PostgreSQL pool is installed into the handle;
/// `fallback_reason` carries the structured failure when the leg failed and the
/// handle stayed `Pending` (R-1.4). There is no SQLite data-plane fallback.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageEngineStatus {
    /// The target engine's dialect (always PostgreSQL).
    pub engine: Dialect,
    /// `true` once the PostgreSQL pool is installed; `false` while the handle is
    /// `Pending` (pre-install or a fail-closed leg).
    pub ready: bool,
    /// Why the engine is not ready (the structured fail-closed reason), when it
    /// is not.
    pub fallback_reason: Option<String>,
}

/// A PostgreSQL schema initializer run against the **candidate** pool BEFORE it
/// is installed into the swap-once handle (Spec #2975 ST-2 rework).
///
/// Registered at startup in `lib.rs` (the application-data metadata tables + the
/// terminal record table). `Fn` (not `FnMut`) so it can be cloned out of the
/// registry and run without holding the registry lock.
pub type PgSchemaInit = Arc<dyn Fn(&sqlx::PgPool) -> Result<()> + Send + Sync>;

/// Shared engine state handed to the supervisor's background pool build and
/// exposed by [`storage_engine_status`]: the swap-once handle, the fail-closed
/// reason recorded when the pool could not be installed, and the startup schema
/// initializers run on the candidate pool pre-install.
pub struct StorageEngineState {
    handle: Arc<EngineHandle>,
    fallback_reason: Mutex<Option<String>>,
    schema_inits: Mutex<Vec<PgSchemaInit>>,
}

impl StorageEngineState {
    /// Wrap the swap-once handle and share it as Tauri state. PostgreSQL is the
    /// ONLY data-plane engine (Spec #3005 ST-3 removed the selector).
    pub fn new(handle: Arc<EngineHandle>) -> Arc<Self> {
        Arc::new(Self {
            handle,
            fallback_reason: Mutex::new(None),
            schema_inits: Mutex::new(Vec::new()),
        })
    }

    /// Register a schema initializer to run against the candidate pool BEFORE
    /// the engine is installed. Populated at startup so the full startup schema
    /// set exists on PostgreSQL before any application operation.
    pub fn register_pg_schema_init(&self, init: PgSchemaInit) {
        lock(&self.schema_inits).push(init);
    }

    /// Run every registered initializer against `pool`, in registration order.
    /// The FIRST error wins and stops the run, so the caller installs NOTHING
    /// (fail-closed). The registry lock is released before any initializer runs.
    pub fn run_pg_schema_inits(&self, pool: &sqlx::PgPool) -> Result<()> {
        let inits: Vec<PgSchemaInit> = lock(&self.schema_inits).clone();
        for init in inits {
            init(pool)?;
        }
        Ok(())
    }

    /// Test-only: the number of registered initializers, so a pin can assert
    /// registration without a live PostgreSQL server.
    #[cfg(test)]
    pub(crate) fn schema_init_count(&self) -> usize {
        lock(&self.schema_inits).len()
    }

    /// The swap-once handle (cloned into the supervisor's pool build).
    pub fn handle(&self) -> Arc<EngineHandle> {
        Arc::clone(&self.handle)
    }

    /// Install the ONE PostgreSQL engine (first-wins on the swap-once handle).
    pub fn install_postgres(&self, pg: PgEngine) {
        self.handle.install(StoreEngine::Postgres(Arc::new(pg)));
    }

    /// Record why the engine stayed on SQLite. The FIRST reason wins, so the
    /// original failure is never masked by a later one.
    pub fn set_fallback_reason(&self, reason: String) {
        let mut guard = lock(&self.fallback_reason);
        if guard.is_none() {
            *guard = Some(reason);
        }
    }

    /// The recorded fail-closed reason, if any.
    pub fn fallback_reason(&self) -> Option<String> {
        lock(&self.fallback_reason).clone()
    }

    /// The read-only status snapshot. `ready` is derived from the swap-once
    /// handle: it is `true` only once the PostgreSQL pool is installed (R-1.4).
    pub fn status(&self) -> StorageEngineStatus {
        StorageEngineStatus {
            engine: Dialect::Postgres,
            ready: self.handle.engine().is_some(),
            fallback_reason: self.fallback_reason(),
        }
    }
}

/// The live-observable engine-status hook (read-only, no state mutation).
#[tauri::command]
pub async fn storage_engine_status(app: tauri::AppHandle) -> StorageEngineStatus {
    use tauri::Manager as _;
    match app.try_state::<Arc<StorageEngineState>>() {
        Some(state) => state.status(),
        None => StorageEngineStatus {
            engine: Dialect::Postgres,
            ready: false,
            fallback_reason: None,
        },
    }
}

// -- Tests --------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    // -- connection-count headroom invariant (Spec #3028) ----------------------

    /// The embedded server limit MUST leave headroom above BOTH client caps: the
    /// shared pool and the built-in PG app. When the server limit equals the pool
    /// cap (the pre-#3028 `max_connections = 8`), the pool can hold every server
    /// slot and an extra client is refused `too many clients already`. The
    /// assertions are const-evaluated, so a re-introduced equality fails to
    /// COMPILE (and therefore CI), not merely at test runtime.
    #[test]
    fn server_max_connections_leaves_headroom_above_the_pool_and_pg_app_caps() {
        const { assert!(PG_SERVER_MAX_CONNECTIONS > PG_POOL_MAX_CONNECTIONS) };
        const { assert!(PG_SERVER_MAX_CONNECTIONS > PG_DBCLIENT_MAX_OPEN_CONNECTIONS) };
    }

    // -- test-only pool-occupancy seam (Spec #3028, ST-4) ----------------------

    /// The occupancy resolver is INERT unless a positive integer is present. It
    /// reads no process env (G-222), so this pin is deterministic under any
    /// suite order.
    #[test]
    fn pool_test_hold_is_inert_unless_a_positive_integer() {
        assert_eq!(pool_test_hold(None), None);
        for inert in [
            "", "   ", "0", "00", "false", "FALSE", "False", "true", "abc", "-1", "1.5",
        ] {
            assert_eq!(pool_test_hold(Some(inert)), None, "{inert:?} must be inert");
        }
        assert_eq!(pool_test_hold(Some("1")), Some(1));
        assert_eq!(pool_test_hold(Some("2")), Some(2));
        assert_eq!(pool_test_hold(Some("8")), Some(8));
        assert_eq!(pool_test_hold(Some(" 9 ")), Some(9));
        assert_eq!(pool_test_hold(Some("999")), Some(999));
    }

    /// A lazily-connected pool: enough to build a `PgEngine` for the type/handle
    /// tests without a live server.
    fn make_pg_engine(url: &str) -> PgEngine {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .min_connections(0)
            .max_connections(1)
            .connect_lazy(url)
            .expect("lazy pool should build without connecting");
        PgEngine {
            pool,
            url: url.to_string(),
        }
    }

    // -- dialect helpers ------------------------------------------------------

    #[tokio::test]
    async fn store_engine_reports_its_dialect() {
        let pg = StoreEngine::Postgres(Arc::new(make_pg_engine(
            "postgres://postgres:secret@127.0.0.1:5432/fredo",
        )));
        assert_eq!(pg.dialect(), Dialect::Postgres);
        assert!(!pg.pg_pool().is_closed());
    }

    // -- quote_ident ----------------------------------------------------------

    #[test]
    fn quote_ident_wraps_a_plain_identifier() {
        assert_eq!(
            quote_ident("feature_mission_monitor_items"),
            "\"feature_mission_monitor_items\""
        );
    }

    #[test]
    fn quote_ident_doubles_embedded_quotes() {
        assert_eq!(quote_ident("weird\"name"), "\"weird\"\"name\"");
        assert_eq!(quote_ident("a\"b\"c"), "\"a\"\"b\"\"c\"");
    }

    #[test]
    fn quote_ident_handles_the_empty_identifier() {
        assert_eq!(quote_ident(""), "\"\"");
    }

    // -- swap-once handle -----------------------------------------------------

    #[tokio::test]
    async fn engine_handle_starts_pending_and_fails_closed() {
        let handle = EngineHandle::new_pending();
        assert!(handle.engine().is_none(), "the handle starts pending");
        // R-3.2: a data-plane op with no engine must fail closed with a
        // structured error — never serve from SQLite.
        let error = handle.pg().err().expect("pending handle must fail closed");
        assert!(error.to_string().contains("engine not ready"), "{error}");
    }

    #[tokio::test]
    async fn engine_handle_installs_postgres_at_most_once() {
        let handle = EngineHandle::new_pending();

        // First install: Pending -> Postgres.
        let first_url = "postgres://postgres:secret@127.0.0.1:5432/fredo_first";
        handle.install(StoreEngine::Postgres(Arc::new(make_pg_engine(first_url))));
        let installed = handle.engine().expect("installed");
        assert_eq!(installed.dialect(), Dialect::Postgres);
        let StoreEngine::Postgres(pg) = installed.as_ref();
        assert_eq!(pg.url, first_url);

        // Second install is a no-op (first-wins).
        let second_url = "postgres://postgres:secret@127.0.0.1:5432/fredo_second";
        handle.install(StoreEngine::Postgres(Arc::new(make_pg_engine(second_url))));
        let StoreEngine::Postgres(pg) = handle.engine().expect("installed").as_ref().clone();
        assert_eq!(pg.url, first_url, "install must run at most once");
    }

    #[tokio::test]
    async fn engine_handle_swap_unconditionally_replaces_the_active_engine() {
        let handle = EngineHandle::new_pending();

        // A reader captures the pre-swap engine before the replace.
        let first_url = "postgres://postgres:secret@127.0.0.1:5432/fredo_first";
        handle.install(StoreEngine::Postgres(Arc::new(make_pg_engine(first_url))));
        let captured = handle.engine().expect("installed");
        let StoreEngine::Postgres(pg) = captured.as_ref();
        assert_eq!(pg.url, first_url);

        // (b) `swap` replaces unconditionally: a subsequent per-op resolve returns
        // the NEW engine, unlike `install` (first-wins).
        let second_url = "postgres://postgres:secret@127.0.0.1:5432/fredo_second";
        handle.swap(StoreEngine::Postgres(Arc::new(make_pg_engine(second_url))));
        let StoreEngine::Postgres(pg) = handle.engine().expect("re-pointed").as_ref().clone();
        assert_eq!(pg.url, second_url, "swap must replace the active engine");

        // (a) `install` stays first-wins: the slot is already Some after the swap,
        // so a later install is a no-op and the swapped engine survives.
        let third_url = "postgres://postgres:secret@127.0.0.1:5432/fredo_third";
        handle.install(StoreEngine::Postgres(Arc::new(make_pg_engine(third_url))));
        let StoreEngine::Postgres(pg) = handle.engine().expect("installed").as_ref().clone();
        assert_eq!(
            pg.url, second_url,
            "install remains first-wins; it must not replace the swapped engine"
        );

        // The captured pre-swap reader still completes on its original engine
        // (no in-flight invalidation).
        let StoreEngine::Postgres(pg) = captured.as_ref();
        assert_eq!(pg.url, first_url, "a captured Arc keeps its engine");
    }

    // -- Read-only canonical seam (Spec #3005 ST-6 re-home) -------------------
    //
    // The retired SQLite read-only guard (`PRAGMA query_only=ON`) is now
    // PostgreSQL's `START TRANSACTION READ ONLY` (see `begin_read_only` below).
    // The write-rejection property is pinned against a live server in the gated
    // `tests/storage_engine_pg.rs` read-only phase (G-290 coverage re-home).

    // -- ST-2: pool-build fault seam -----------------------------------------

    #[test]
    fn pg_pool_stage_parse_maps_the_fault_seam_values() {
        assert_eq!(PgPoolStage::parse(""), None);
        assert_eq!(PgPoolStage::parse("   "), None);
        assert_eq!(PgPoolStage::parse("1"), Some(PgPoolStage::Connect));
        assert_eq!(PgPoolStage::parse("true"), Some(PgPoolStage::Connect));
        assert_eq!(PgPoolStage::parse("connect"), Some(PgPoolStage::Connect));
        assert_eq!(PgPoolStage::parse("Connect"), Some(PgPoolStage::Connect));
        assert_eq!(
            PgPoolStage::parse("schemaInit"),
            Some(PgPoolStage::SchemaInit)
        );
        assert_eq!(
            PgPoolStage::parse("schema_init"),
            Some(PgPoolStage::SchemaInit)
        );
        // An unrecognized non-blank value still forces a failure (at connect).
        assert_eq!(PgPoolStage::parse("bogus"), Some(PgPoolStage::Connect));
    }

    #[tokio::test]
    async fn build_pg_pool_forced_connect_failure_returns_err_without_connecting() {
        // Port 1 is never dialled: the FS-4 seam fails BEFORE any network attempt,
        // so this is bounded and deterministic without a live server.
        let result =
            build_pg_pool("postgres://postgres:pw@127.0.0.1:1/none", Some(PgPoolStage::Connect))
                .await;
        assert!(result.is_err(), "the FS-4 seam must fail the build");
        let error = result.err().expect("error");
        let text = error.to_string();
        assert!(text.contains("[pool:connect]"), "{text}");
        assert!(text.contains("FS-4"), "{text}");
    }

    // -- ST-2: engine status --------------------------------------------------

    #[test]
    fn storage_engine_state_starts_on_postgres_without_a_fallback_reason() {
        let handle = EngineHandle::new_pending();
        let state = StorageEngineState::new(handle);
        let status = state.status();
        assert_eq!(status.engine, Dialect::Postgres);
        assert!(
            !status.ready,
            "the handle starts Pending, so the engine is not ready"
        );
        assert_eq!(status.fallback_reason, None);
    }

    #[test]
    fn storage_engine_state_keeps_the_first_fallback_reason() {
        let handle = EngineHandle::new_pending();
        let state = StorageEngineState::new(handle);
        state.set_fallback_reason("[pool:connect] forced".to_string());
        state.set_fallback_reason("[start] later".to_string());
        assert_eq!(
            state.status().fallback_reason.as_deref(),
            Some("[pool:connect] forced"),
            "the FIRST failure reason must survive"
        );
        // A failed build leaves the handle pending and not ready (fail-closed).
        assert!(state.handle().engine().is_none());
        assert!(!state.status().ready);
    }

    #[tokio::test]
    async fn storage_engine_state_installs_postgres_once() {
        let handle = EngineHandle::new_pending();
        let state = StorageEngineState::new(handle);
        state.install_postgres(make_pg_engine("postgres://postgres:secret@127.0.0.1:5432/fredo"));
        assert_eq!(state.status().engine, Dialect::Postgres);
        assert!(state.status().ready, "an installed pool is ready");
        // A second install is a no-op (first-wins on the swap-once handle).
        state.install_postgres(make_pg_engine("postgres://postgres:secret@127.0.0.1:5432/other"));
        assert_eq!(state.status().engine, Dialect::Postgres);
        assert!(state.status().ready);
    }

    // ST-5 (#3005): the migration-outcome state (`record_migration_outcome` /
    // `migration_status_view`) retired with the one-shot migration subsystem. The
    // fresh-install / legacy-ignore coverage is re-homed to the gated
    // `tests/storage_engine_pg.rs` legacy-ignore phase (G-290). The fail-closed
    // reason contract is still pinned by
    // `storage_engine_state_keeps_the_first_fallback_reason` above.

    // -- ST-2 rework: startup schema-init registry ----------------------------

    #[tokio::test]
    async fn run_pg_schema_inits_runs_every_initializer_in_order() {
        let handle = EngineHandle::new_pending();
        let state = StorageEngineState::new(handle);

        // A fresh registry is empty: running it is a no-op.
        let pg = make_pg_engine("postgres://postgres:secret@127.0.0.1:5432/fredo");
        state.run_pg_schema_inits(&pg.pool).unwrap();

        let order = Arc::new(Mutex::new(Vec::<u8>::new()));
        let first = Arc::clone(&order);
        state.register_pg_schema_init(Arc::new(move |_pool| {
            first.lock().unwrap().push(1);
            Ok(())
        }));
        let second = Arc::clone(&order);
        state.register_pg_schema_init(Arc::new(move |_pool| {
            second.lock().unwrap().push(2);
            Ok(())
        }));

        state.run_pg_schema_inits(&pg.pool).unwrap();
        assert_eq!(*order.lock().unwrap(), vec![1, 2], "registration order");
        // The registry is retained: a re-run executes every initializer again.
        state.run_pg_schema_inits(&pg.pool).unwrap();
        assert_eq!(*order.lock().unwrap(), vec![1, 2, 1, 2]);
    }

    #[tokio::test]
    async fn run_pg_schema_inits_stops_at_the_first_error() {
        use std::sync::atomic::{AtomicBool, Ordering};

        let handle = EngineHandle::new_pending();
        let state = StorageEngineState::new(handle);

        state.register_pg_schema_init(Arc::new(|_pool| Err(anyhow::anyhow!("[init] boom"))));
        let ran = Arc::new(AtomicBool::new(false));
        let trailing = Arc::clone(&ran);
        state.register_pg_schema_init(Arc::new(move |_pool| {
            trailing.store(true, Ordering::SeqCst);
            Ok(())
        }));

        let pg = make_pg_engine("postgres://postgres:secret@127.0.0.1:5432/fredo");
        let error = state.run_pg_schema_inits(&pg.pool).unwrap_err();
        assert!(error.to_string().contains("[init] boom"), "{error}");
        assert!(
            !ran.load(Ordering::SeqCst),
            "an initializer after the first error must not run"
        );
    }

    #[test]
    fn storage_engine_status_serializes_camel_case_with_lowercase_dialect() {
        let status = StorageEngineStatus {
            engine: Dialect::Postgres,
            ready: false,
            fallback_reason: Some("[pool:connect] forced".to_string()),
        };
        let json = serde_json::to_value(&status).unwrap();
        assert_eq!(json["engine"], "postgres");
        assert_eq!(json["ready"], false);
        assert_eq!(json["fallbackReason"], "[pool:connect] forced");
        assert_eq!(
            serde_json::to_value(Dialect::Postgres).unwrap(),
            serde_json::json!("postgres")
        );
    }

    // -- ST-1: read-only canonical seam ---------------------------------------

    #[tokio::test]
    async fn canonical_reader_and_pg_pool_follow_the_active_engine() {
        let engine = StoreEngine::Postgres(Arc::new(make_pg_engine(
            "postgres://postgres:secret@127.0.0.1:5432/fredo",
        )));
        match engine.canonical_reader().expect("a postgres reader") {
            CanonicalReader::Postgres(pool) => assert!(!pool.is_closed()),
        }
        assert!(!engine.pg_pool().is_closed());
    }

    #[tokio::test]
    async fn begin_read_only_fails_closed_on_an_unreachable_pool() {
        let pg = make_pg_engine("postgres://postgres:pw@127.0.0.1:1/none");
        let error = begin_read_only(&pg.pool)
            .await
            .expect_err("must fail");
        assert!(error.to_string().contains("[pg:read-only]"), "{error}");
    }

    // -- ST-1: six-table PostgreSQL schema init -------------------------------

    #[test]
    fn slice3_pg_ddl_declares_the_six_tables_one_to_one() {
        for table in ["chat_rows", "tool_use_rows", "agent_session_rows"] {
            assert!(
                PG_RTDB_ROWS_DDL.contains(&format!("CREATE TABLE IF NOT EXISTS {table}")),
                "missing {table}"
            );
        }
        for table in ["telemetry_spans", "telemetry_logs", "telemetry_metrics"] {
            assert!(
                PG_TELEMETRY_DDL.contains(&format!("CREATE TABLE IF NOT EXISTS {table}")),
                "missing {table}"
            );
        }
        assert!(PG_RTDB_ROWS_DDL.contains("PRIMARY KEY (session_id, correlation_id)"));
        assert!(PG_RTDB_ROWS_DDL.contains("DEFAULT 'unknown'"));
        assert!(PG_TELEMETRY_DDL.contains("TEXT PRIMARY KEY"));
        assert!(PG_TELEMETRY_DDL.contains("DOUBLE PRECISION"));
        assert!(PG_TELEMETRY_DDL.contains("WHERE status_code = 'ERROR'"));
        assert_eq!(
            PG_TELEMETRY_DDL.matches("GENERATED ALWAYS AS IDENTITY").count(),
            2,
            "telemetry_logs.id and telemetry_metrics.id are the identity columns"
        );
    }

    #[test]
    fn register_slice3_pg_schema_inits_registers_one_init_per_store() {
        let handle = EngineHandle::new_pending();
        let state = StorageEngineState::new(handle);
        assert_eq!(state.schema_init_count(), 0);
        state.register_slice3_pg_schema_inits();
        assert_eq!(
            state.schema_init_count(),
            3,
            "one initializer per store (RtdbStore + SpanStore + MemoryStore, Spec #3142 ST-1)"
        );
    }

    // -- ST-1 (#3142): the agent-memory DDL family ----------------------------

    /// Collapse runs of whitespace so a DDL assertion never encodes column
    /// padding (the DDL is aligned for reading, not for byte-matching).
    fn collapsed(ddl: &str) -> String {
        ddl.split_whitespace().collect::<Vec<_>>().join(" ")
    }

    #[test]
    fn pg_memory_ddl_declares_both_tables_and_the_tombstone_key() {
        let ddl = collapsed(PG_MEMORY_DDL);
        for table in ["memory_records", "memory_tombstones"] {
            assert!(
                ddl.contains(&format!("CREATE TABLE IF NOT EXISTS {table}")),
                "missing {table}"
            );
        }
        // The record identity is (project_id, record_id) — one identity per
        // project, so a re-projection is an ON CONFLICT DO NOTHING no-op.
        assert!(ddl.contains("PRIMARY KEY (project_id, record_id)"));
        // The tombstone PK is the aggregate-delete key the writer consults.
        assert!(ddl.contains("PRIMARY KEY (project_id, content_key)"));
        // project_id is NOT NULL: a row can never be project-less.
        assert!(ddl.contains("project_id TEXT NOT NULL"));
    }

    #[test]
    fn pg_memory_ddl_pins_the_domains_and_the_declared_now_columns() {
        let ddl = collapsed(PG_MEMORY_DDL);
        // The kind + trust domains are CHECKed, so an unknown value can never land.
        assert!(ddl.contains("CHECK (kind IN ('fact','episode','procedure'))"));
        assert!(ddl.contains("CHECK (trust IN ('authoritative','observation'))"));
        // The provenance array defaults to '{}' and the writer REFUSES an empty
        // array (a '{}' row is the untraceable memory AC-1 forbids).
        assert!(ddl.contains("source_span_ids TEXT[] NOT NULL DEFAULT '{}'"));
        // Declared now and unpopulated — nothing fills them, and the recall slice
        // (#3448) adds no row migration: its only schema statement is the
        // idempotent additive GIN index over `tsv`.
        for column in [
            "distilled_text TEXT",
            "embedding BYTEA",
            "embedding_model TEXT",
        ] {
            assert!(ddl.contains(column), "missing declared-now column {column}");
        }
        // The generated full-text column (STORED is accepted by the pinned PG
        // 18.6.0: to_tsvector(regconfig, text) is IMMUTABLE). The recall query
        // (`MEMORY_SEARCH_SQL`) is its FIRST consumer, served by
        // `idx_memory_records_tsv_gin`.
        assert!(
            ddl.contains(
                "tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(text,''))) STORED,"
            ),
            "the tsv column must be a STORED generated column"
        );
        // The EXACT index set (G-590): the three btrees plus #3448's GIN index over
        // the STORED tsv. A fifth index, or a dropped one, reddens here — this loop
        // and the count below are the set's only consumers.
        for index in [
            "idx_memory_records_project",
            "idx_memory_records_scope",
            "idx_memory_records_content",
            "idx_memory_records_tsv_gin",
        ] {
            assert!(
                ddl.contains(&format!("CREATE INDEX IF NOT EXISTS {index}")),
                "missing index {index}"
            );
        }
        // The GIN index is GIN over `tsv` — no operator class needed for `@@`, and
        // a btree spelling here would not serve the recall predicate at all.
        assert!(
            ddl.contains("idx_memory_records_tsv_gin ON memory_records USING GIN (tsv)"),
            "the recall index must be GIN over the tsv column"
        );
    }

    #[test]
    fn pg_memory_ddl_is_idempotent_by_construction() {
        // Every statement is IF NOT EXISTS, so running the initializer twice (two
        // startups on one cluster, AC-9) is a no-op. A bare CREATE would redden.
        assert_eq!(PG_MEMORY_DDL.matches("CREATE TABLE IF NOT EXISTS").count(), 2);
        let index_count = PG_MEMORY_DDL.matches("CREATE INDEX IF NOT EXISTS").count();
        println!("PG_MEMORY_DDL index statements: {index_count}");
        assert_eq!(
            index_count, 4,
            "three btree indexes + #3448's GIN index (was 3 before it landed)"
        );
        assert_eq!(
            PG_MEMORY_DDL.matches("CREATE TABLE ").count(),
            PG_MEMORY_DDL.matches("CREATE TABLE IF NOT EXISTS").count(),
            "a CREATE TABLE without IF NOT EXISTS would make a second boot fail"
        );
        assert_eq!(
            PG_MEMORY_DDL.matches("CREATE INDEX ").count(),
            PG_MEMORY_DDL.matches("CREATE INDEX IF NOT EXISTS").count(),
            "a CREATE INDEX without IF NOT EXISTS would make a second boot fail"
        );
    }

    #[test]
    fn persistent_statement_knobs_cover_the_nine_hot_statements() {
        assert_eq!(PG_PERSISTENT_STATEMENTS.len(), 9);
        for kind in [
            "chat_rows_upsert",
            "tool_use_rows_upsert",
            "agent_session_rows_upsert",
        ] {
            assert!(PG_PERSISTENT_STATEMENTS.contains(&kind), "{kind}");
        }
        assert!(PG_PERSISTENT_STATEMENTS.contains(&"max_seq"));
        assert_eq!(
            PG_PERSISTENT_STATEMENTS
                .iter()
                .filter(|s| s.starts_with("prune_"))
                .count(),
            2,
            "the two prune DELETE ... RETURNING forms"
        );
    }
}

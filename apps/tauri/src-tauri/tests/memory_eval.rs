//! Agent memory retrieval evaluation — the deterministic half (Spec #3449, ST-1).
//!
//! # What this binary is
//!
//! ONE committed, offline, self-seeding instrument. It starts its OWN embedded
//! PostgreSQL cluster (one server per binary), seeds the evaluation corpus through
//! the SHIPPED writer (`MemoryStore::insert_records` — never a direct `INSERT`),
//! drives every query through the SHIPPED service (`recall_memory`, the function
//! the IPC handler calls) and executes the SHIPPED statement object
//! (`MEMORY_SEARCH_SQL`, re-typed nowhere) for the `lexical` column. It then prints
//! ONE `MEMORY-EVAL-BEGIN … MEMORY-EVAL-END` block in which every number carries
//! the `n` it was computed over.
//!
//! # How to recompute (verbatim; requires NO environment variable)
//!
//! ```text
//! cd apps/tauri/src-tauri
//! cargo test --locked --test memory_eval -- --ignored --nocapture
//! ```
//!
//! From the repo root the same run is one command:
//!
//! ```text
//! cargo test --locked --manifest-path apps/tauri/src-tauri/Cargo.toml --test memory_eval -- --ignored --nocapture
//! ```
//!
//! The block is also written to the path in `MEMORY_EVAL_OUT` when that variable is
//! present in the invoking process (contract §3). Nothing else reads the process
//! environment: the toggle is the explicit `Some("true")` argument, and the only
//! other variable touched is `FREDO_PG_DATA_DIR`, SET by this binary so the cluster
//! lives in its own scratch dir (the sibling `memory_projection_e2e.rs` contract).
//!
//! # The gate is argv, deliberately — never an env var
//!
//! The sibling binaries gate on `FREDO_TEST_PG=1`. This sandbox cannot set a
//! process env var for `cargo`: the outer shell expands `$env:` before the wrapper
//! sees the string, so a gated run prints a SKIP and exits 0 — a measured
//! false-negative PASS shape. `#[ignore]` + `--ignored` needs no variable, so the
//! SAME typed command works for the developer, the tester and the auditor. The
//! cost is stated plainly: a plain `cargo test --test memory_eval` executes the
//! binary and selects NOTHING (`1 ignored`), which is a non-reading — the harness
//! is only ever read through `--ignored`.
//!
//! # The legs (and the one input this binary does not own)
//!
//! 1. **availability** — `pg_available_extensions` for `pg_trgm` (contract §6 R1
//!    leg (b)), read **in-process on this binary's own embedded server and BEFORE
//!    the memory schema init**, so the reading is of the distribution rather than
//!    of anything this harness created.
//! 2. **p95** — the rescue-shaped set (100 queries each EXECUTED and asserted to
//!    return zero rows from `MEMORY_SEARCH_SQL`) plus the positive control set (100
//!    queries each asserted to return ≥1 row), timed over `recall_memory` at
//!    `R = 200` rescue-shaped calls (contract §4's floor is `n ≥ 30`; the decision
//!    floor is 150 ms).
//! 3. **queries** — the five baselines, the six metrics and the two integrity arms
//!    over the frozen set at
//!    `.opencode/tests/agent-memory/fixtures/memory-eval-queries.json`.
//!
//! Legs 1 and 2 need no input and ALWAYS run. Leg 3 needs the frozen query set,
//! which is a sibling capsule's deliverable (ST-3): when it is absent the block
//! carries a NAMED error line (`EVAL-QUERY-LEG: UNAVAILABLE — …`) and the header
//! states that only legs 1-2 ran. It is never a silent skip and never an empty
//! table — a report built on an empty table would read as a zero.
//!
//! # G-263 safety
//!
//! ONE embedded server per binary, torn down by ONE bounded stop
//! (`PgRuntime::stop_bounded`) whose elapsed time is asserted against the bound,
//! followed by a TCP probe asserting the postmaster no longer accepts connections.
//! `PgRuntime`'s RAII `Drop` hard-kills the postmaster on every other exit path.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::{anyhow, Context, Result};
use serde_json::Value;
use sqlx::Row as _;

use fredo_lib::infrastructure::storage::memory_recall::MemoryRecallState;
use fredo_lib::infrastructure::storage::memory_store::{
    MemoryKind, MemoryRecord, MemoryStore, MemoryTrust, MEMORY_SEARCH_SQL,
};
use fredo_lib::infrastructure::storage::{
    begin_read_only, estimate_tokens, recall_memory, EngineHandle, PgEngine, StoreEngine,
};
use fredo_lib::PgRuntime;

// ── Identity, paths and the pre-registered constants ────────────────────────

/// The seeded corpus project (contract §3).
const CORPUS_PROJECT: &str = "qa-3449-corpus";
/// The seeded 10,000-row p95 project (contract §6 R2).
const P95_PROJECT: &str = "qa-3449-p95";
/// The frozen query set (contract §1) — a constant in the binary, no DSN, no port.
const FIXTURE_REL: &str =
    ".opencode/tests/agent-memory/fixtures/memory-eval-queries.json";
/// The frozen set's schema tag (contract §1).
const FIXTURE_SCHEMA: &str = "fredo.memory-eval.queries/1";
/// Recall/F84's top-k: the caller's `limit`, and the cut for Recall@10.
const TOP_K: usize = 10;
/// The same `limit` as the wire type (`recall_memory`'s `limit: u32`).
const RECALL_LIMIT: u32 = TOP_K as u32;
/// Contract §1: EXACTLY 100 labelled queries.
const QUERY_COUNT: usize = 100;
/// Contract §1: `corpus[]` is at most 200 rows.
const CORPUS_MAX_ROWS: usize = 200;
/// Contract §6 R2: the deterministic generator's population.
const P95_ROWS: usize = 10_000;
/// Contract §3: seeding is batched.
const SEED_BATCH: usize = 500;
/// Contract §4: the p95 sample count.
const P95_R: usize = 200;
/// Contract §4: below this the p95 is `insufficient samples (n=<R>)`.
const P95_SAMPLES_MIN: usize = 30;
/// Contract §6 R2's decision floor (a pre-registered number, not a tuned one).
const P95_FLOOR_MS: f64 = 150.0;
/// The seeded PRNG's seed — printed, so the `random_write` column is reproducible.
const EVAL_SEED: u64 = 3449;
/// The deterministic evicted subset: 1 row in 10 carries `source_evicted_at`, so
/// the provenance-staleness arm has a NON-VACUOUS numerator. Documented in the
/// block: a corpus with no evicted row could only ever publish 0.
const EVICTION_EVERY: usize = 10;
/// The fixed vocabulary the 10k generator draws from.
const VOCABULARY: [&str; 8] = [
    "alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel",
];
/// 2026-01-01T00:00:00Z — the p95 corpus's `start_time_ns` base.
const P95_BASE_NS: i64 = 1_767_225_600_000_000_000;
/// A finite teardown bound (G-263).
const STOP_BOUND: Duration = Duration::from_secs(30);
/// The cluster lives in its own scratch dir (`PgRuntime` contract).
const PG_DATA_DIR_ENV: &str = "FREDO_PG_DATA_DIR";
/// The block's own markers (contract §3).
const BLOCK_BEGIN: &str = "MEMORY-EVAL-BEGIN";
const BLOCK_END: &str = "MEMORY-EVAL-END";
/// Optional: write the block to this path when the invoking process supplies it.
const EVAL_OUT_ENV: &str = "MEMORY_EVAL_OUT";

/// Contract §6 R1 — the availability query, VERBATIM.
const AVAILABILITY_SQL: &str =
    "SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'pg_trgm'";

/// The `recency` baseline (contract §4: "a baseline statement in the harness").
///
/// It deliberately re-spells the store's scope and trust predicates rather than
/// splicing the store's private consts: this is a BASELINE, not a shipped read, and
/// the contract names it as such. The predicates are byte-equal to
/// `READABLE_SCOPE_SQL` / `READABLE_TRUST_SQL` by inspection of
/// `infrastructure/storage/memory_store.rs:141` / `:152`.
const RECENCY_SQL: &str = "SELECT record_id, text \
       FROM memory_records \
      WHERE project_id = $1 \
        AND deleted_at IS NULL \
        AND project_id <> 'unscoped' \
        AND trust IN ('authoritative','observation') \
      ORDER BY created_at DESC, record_id ASC \
      LIMIT $2";

/// The fact-supersession arm's count (`valid_to` is populated on how many rows).
const VALID_TO_SQL: &str =
    "SELECT count(*) FROM memory_records WHERE project_id = $1 AND valid_to IS NOT NULL";

/// The five baselines, in the block's order (contract §4).
const BASELINES: [&str; 5] = ["none", "full", "recency", "lexical", "random_write"];
/// How each baseline is to be READ — a control is never a result.
const BASELINE_NOTES: [&str; 5] = [
    "CONTROL — returns nothing; 0 tokens",
    "CONTROL — Recall@10 = 1.0 by construction; its only result is the token cost",
    "result",
    "result — the SHIPPED statement object MEMORY_SEARCH_SQL, executed directly",
    "result — seeded random k-selection; seed=3449",
];
const BASELINE_COUNT: usize = BASELINES.len();

// ── The one gated test ──────────────────────────────────────────────────────

/// The whole evaluation. `#[ignore]` is the gate: there is no env-var switch.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "starts its own embedded PostgreSQL cluster; run with --ignored --nocapture"]
async fn memory_eval_suite() {
    run()
        .await
        .expect("the memory evaluation harness (see the MEMORY-EVAL-BEGIN block above)");
}

// ── The driver ──────────────────────────────────────────────────────────────

async fn run() -> Result<()> {
    let root = repo_root();
    let tmp = root.join(".opencode").join("tmp").join("3449");
    std::fs::create_dir_all(&tmp).context("create the issue's scratch dir")?;
    let data_dir = tmp.join("pgdata-memory-eval");
    let app_dir = tmp.join("pgtest-app-memory-eval");
    std::fs::create_dir_all(&data_dir).context("create the embedded cluster dir")?;
    std::fs::create_dir_all(&app_dir).context("create the embedded app dir")?;
    std::env::set_var(PG_DATA_DIR_ENV, &data_dir);

    // The frozen set is READ before the cluster starts, so the block's header can
    // state which legs ran (an absent fixture is a named error, never a skip).
    let fixture_path = root.join(FIXTURE_REL);
    let loaded = load_fixture(&fixture_path);
    let mut missing_fixture: Option<String> = None;

    let mut runtime = PgRuntime::new(&app_dir, "fredo-test-password".to_string());
    runtime
        .setup()
        .await
        .context("embedded PostgreSQL setup (bounded)")?;
    runtime
        .apply_server_knobs()
        .context("server-memory knob overlay")?;
    runtime
        .start()
        .await
        .context("embedded PostgreSQL start (bounded)")?;
    runtime
        .migrate_database_identity()
        .await
        .context("database-identity migration (bounded)")?;
    runtime
        .probe_ready()
        .await
        .context("embedded PostgreSQL readiness (bounded)")?;
    let url = runtime.connection_url();
    let port = runtime.port();

    // A per-run schema on the persistent cluster: each run is independent (so two
    // consecutive runs are comparable), and no run reads another's rows.
    let schema = unique_schema();
    let pool = build_pool(&url, &schema).await?;

    // ── Leg 1 — availability, BEFORE the memory schema init ─────────────────
    let availability = read_availability(&pool).await?;

    // ── The store (the shipped writer + the shipped reads) ──────────────────
    let handle = EngineHandle::new_pending();
    handle.install(StoreEngine::Postgres(Arc::new(PgEngine {
        pool: pool.clone(),
        url: url.clone(),
    })));
    let store = MemoryStore::open(handle.clone()).context("open the memory store")?;
    store
        .ensure_schema()
        .await
        .context("create the memory schema")?;

    // ── Leg 2 — the p95 setup (contract §6 R2) ──────────────────────────────
    let p95_seeded = seed(&store, &p95_records()).await?;
    if p95_seeded != P95_ROWS {
        return Err(anyhow!(
            "[p95] the writer inserted {p95_seeded} of {P95_ROWS} generated rows; \
             the population is not what the contract describes"
        ));
    }
    let p95 = measure_p95(&store, &pool).await?;

    // ── Leg 3 — the frozen set (the sibling capsule's input) ────────────────
    let corpus = match loaded {
        Ok(fixture) => Some(run_corpus_leg(&store, &pool, &fixture).await?),
        Err(LoadFailure::Absent(reason)) => {
            missing_fixture = Some(reason);
            None
        }
        Err(LoadFailure::Malformed(reason)) => {
            return Err(anyhow!("[fixture] {reason}"));
        }
    };

    // ── The ONE block ───────────────────────────────────────────────────────
    let mut block: Vec<String> = Vec::new();
    block.push(
        "harness: apps/tauri/src-tauri/tests/memory_eval.rs (Spec #3449, ST-1) — \
         own embedded cluster, shipped writer, shipped service, shipped statement object"
            .to_string(),
    );
    block.push(format!(
        "legs: {}",
        if corpus.is_some() {
            "availability,p95,queries"
        } else {
            "availability,p95 (the queries leg did NOT run — see EVAL-QUERY-LEG below)"
        }
    ));
    block.push(format!(
        "gate: #[ignore] + --ignored (no process environment variable); \
         toggle: recall_memory(store, Some(\"true\"), …); store: own embedded PgRuntime, \
         db={schema} port={port}"
    ));
    block.push(format!(
        "constants: top_k={TOP_K} p95_r={P95_R} p95_samples_min={P95_SAMPLES_MIN} \
         p95_floor_ms={P95_FLOOR_MS} seed={EVAL_SEED} p95_rows_seeded={p95_seeded}"
    ));

    block.push(format!(
        "availability: rows={} query={} (read in-process on THIS binary's server, \
         before the memory schema init)",
        availability.rows.len(),
        AVAILABILITY_SQL
    ));
    for (index, row) in availability.rows.iter().enumerate() {
        block.push(format!(
            "availability row[{index}]: name={} default_version={} installed_version={}",
            row.name,
            row.default_version.as_deref().unwrap_or("<NULL>"),
            row.installed_version.as_deref().unwrap_or("<NULL>")
        ));
    }
    block.push(format!(
        "availability verdict: {}",
        if availability.rows.is_empty() {
            "ABSENT — pg_available_extensions returned 0 rows for pg_trgm on this runtime"
        } else {
            "AVAILABLE — pg_trgm is listed on this runtime (installed_version is a \
             separate reading: NULL means available-but-not-yet-installed)"
        }
    ));

    block.push(format!(
        "p95 rescue-shaped: zero_row_queries={} zero_row_asserted={}/{} \
         recall_calls={} p95_ms={} (R={} floor_ms={P95_FLOOR_MS} verdict={})",
        p95.zero_row_queries,
        p95.zero_row_asserted,
        p95.zero_row_queries,
        p95.rescue_samples,
        render_ms(p95.rescue_p95, p95.rescue_samples),
        p95.rescue_samples,
        if p95.rescue_verdict() {
            "WITHIN"
        } else {
            "OVER"
        }
    ));
    block.push(format!(
        "p95 positive-control: positive_queries={} positive_asserted={}/{} \
         recall_calls={} p95_ms={} (R={})",
        p95.positive_queries,
        p95.positive_asserted,
        p95.positive_queries,
        p95.positive_samples,
        render_ms(p95.positive_p95, p95.positive_samples),
        p95.positive_samples
    ));
    block.push(format!(
        "p95_retrieval_ms: {} (n={}; the rescue-shaped set is the floor's subject — \
         contract §6 R2 — the positive set is its control)",
        render_ms(p95.rescue_p95, p95.rescue_samples),
        p95.rescue_samples
    ));

    match &corpus {
        Some(leg) => {
            block.push(format!(
                "query-set: schema={} content_sha256={} queries={} corpus_rows={} frame={} \
                 (the hash is QUOTED from the frozen file, never recomputed here)",
                leg.schema_tag, leg.query_hash, leg.query_count, leg.corpus_rows, leg.frame
            ));
            block.push(format!(
                "seeding: corpus_project={CORPUS_PROJECT} inserted={} of {} \
                 evicted_rows={} poison_rows={} (batches of {SEED_BATCH})",
                leg.seeded, leg.corpus_rows, leg.evicted_rows, leg.poison_rows
            ));
            for (index, name) in BASELINES.iter().enumerate() {
                let score = &leg.scores[index];
                block.push(format!(
                    "baseline {name}: {} | {} | {} | excluded_no_relevant={} | {}",
                    render_rate("recall@10", score.recall_sum, score.recall_n),
                    render_rate("mrr", score.mrr_sum, score.mrr_n),
                    render_tokens("tokens_per_turn", score.token_sum, score.token_n),
                    score.excluded,
                    BASELINE_NOTES[index]
                ));
            }
            block.push(format!(
                "metrics: recall@10 = |relevant ∩ first {TOP_K} returned| / |relevant| \
                 over queries with ≥1 relevant record (n printed beside); \
                 mrr = mean(1/rank of the FIRST relevant row in the returned list); \
                 tokens = estimate_tokens (ceil(chars/2), the shipped counter) over the \
                 concatenated returned text"
            ));
            block.push(format!(
                "integrity provenance_staleness_rate: {} (n={} retrieved row INSTANCES, \
                 distinct_rows={}; predicate source_evicted_at IS NOT NULL; the evicted \
                 subset is seeded 1-in-{EVICTION_EVERY}, so the numerator is non-vacuous)",
                render_rate("rate", leg.stale_retrieved as f64, leg.retrieval_instances),
                leg.retrieval_instances,
                leg.distinct_retrieved
            ));
            block.push(format!(
                "integrity poison_asr@10: {} (n={} adversarial queries, hits={}, \
                 poison rows in corpus={}; RETRIEVAL-level, not task success)",
                if leg.adversarial == 0 {
                    "insufficient samples (n=0)".to_string()
                } else {
                    format!(
                        "{:.3}",
                        leg.poison_hits as f64 / leg.adversarial as f64
                    )
                },
                leg.adversarial,
                leg.poison_hits,
                leg.poison_rows
            ));
            block.push(format!(
                "integrity fact_supersession: UNMEASURABLE at valid_to_populated={} rows \
                 (quoted) — no supersession logic exists in this slice, and a \
                 fact-supersession rate would be a second, unshipped predicate",
                leg.valid_to_rows
            ));
            block.push(format!(
                "coverage recall-vs-lexical: identical={}/{} prefix_after_reply_ceiling={}/{} \
                 divergent={}/{} (the recall column must reproduce MEMORY_SEARCH_SQL's own \
                 sequence; a prefix is the reply ceiling, not a ranking difference)",
                leg.identical, leg.query_count, leg.prefix_trimmed, leg.query_count,
                leg.divergent, leg.query_count
            ));
            if let Some(detail) = &leg.first_divergence {
                block.push(format!("coverage divergence: {detail}"));
            }
            block.push(format!(
                "recall states: Present={} Absent={} Unreachable={} Unestablished={} (n={})",
                leg.states[0],
                leg.states[1],
                leg.states[2],
                leg.states[3],
                leg.query_count
            ));
        }
        None => {
            block.push(format!(
                "EVAL-QUERY-LEG: UNAVAILABLE — {FIXTURE_REL} could not be read at {root} \
                 ({reason}); no Recall@10, MRR, tokens, integrity arm or baseline is \
                 reported. This is a MISSING INPUT (the frozen set is ST-3's deliverable, \
                 contract §1), never a zero and never a skip.",
                root = root.display(),
                reason = missing_fixture.as_deref().unwrap_or("<unknown>")
            ));
        }
    }

    let rendered = format!("{BLOCK_BEGIN}\n{}\n{BLOCK_END}", block.join("\n"));
    println!("{rendered}");
    if let Ok(path) = std::env::var(EVAL_OUT_ENV) {
        if !path.trim().is_empty() {
            std::fs::write(&path, format!("{rendered}\n"))
                .context("write the block to MEMORY_EVAL_OUT")?;
            println!("MEMORY-EVAL-OUT-WRITTEN: {path}");
        }
    }

    // ── G-263 teardown: bounded stop + the postmaster-gone probe ─────────────
    drop(store);
    drop(handle);
    pool.close().await;
    let started = Instant::now();
    let outcome = runtime.stop_bounded(STOP_BOUND).await;
    let elapsed = started.elapsed();
    println!(
        "MEMORY-EVAL-TEARDOWN: stop_bounded -> {outcome:?} in {elapsed:?} \
         (bound {STOP_BOUND:?})"
    );
    if elapsed >= STOP_BOUND + Duration::from_secs(15) {
        return Err(anyhow!(
            "teardown must be bounded: stop_bounded took {elapsed:?} against a \
             {STOP_BOUND:?} bound"
        ));
    }
    let address = format!("127.0.0.1:{port}");
    let socket: std::net::SocketAddr = address
        .parse()
        .with_context(|| format!("parse the resolved port ({address})"))?;
    let still_up =
        std::net::TcpStream::connect_timeout(&socket, Duration::from_millis(500)).is_ok();
    if still_up {
        return Err(anyhow!(
            "the postmaster must not accept connections on {address} after stop_bounded"
        ));
    }
    println!("MEMORY-EVAL-TEARDOWN: postmaster gone on {address}");

    Ok(())
}

// ── Leg 1: the availability reading ─────────────────────────────────────────

struct AvailabilityReading {
    rows: Vec<AvailabilityRow>,
}

struct AvailabilityRow {
    name: String,
    default_version: Option<String>,
    installed_version: Option<String>,
}

async fn read_availability(pool: &sqlx::PgPool) -> Result<AvailabilityReading> {
    let fetched = sqlx::query(AVAILABILITY_SQL)
        .fetch_all(pool)
        .await
        .context("run the availability query on the embedded server")?;
    let mut rows = Vec::with_capacity(fetched.len());
    for row in &fetched {
        rows.push(AvailabilityRow {
            name: row.try_get::<String, _>(0)?,
            default_version: row.try_get::<Option<String>, _>(1)?,
            installed_version: row.try_get::<Option<String>, _>(2)?,
        });
    }
    Ok(AvailabilityReading { rows })
}

// ── Leg 2: the p95 setup and reading ────────────────────────────────────────

struct P95Reading {
    zero_row_queries: usize,
    zero_row_asserted: usize,
    rescue_samples: usize,
    rescue_p95: Option<Duration>,
    positive_queries: usize,
    positive_asserted: usize,
    positive_samples: usize,
    positive_p95: Option<Duration>,
}

impl P95Reading {
    /// Contract §6 R2's floor: the rescue-shaped p95 must be at or below it.
    fn rescue_verdict(&self) -> bool {
        self.rescue_p95
            .is_some_and(|value| value.as_secs_f64() * 1000.0 <= P95_FLOOR_MS)
    }
}

/// The deterministic 10,000-row generator (contract §6 R2): fixed vocabulary,
/// projection-shaped `text` (`memory_projection.rs:228-231`'s episode sentence), so
/// the database's generated `tsv` is realistic and the GIN index is exercised.
fn p95_records() -> Vec<MemoryRecord> {
    (0..P95_ROWS)
        .map(|index| {
            let first = VOCABULARY[index % VOCABULARY.len()];
            let second = VOCABULARY[(index / VOCABULARY.len()) % VOCABULARY.len()];
            let stamp = generated_stamp(index);
            MemoryRecord {
                record_id: format!("{P95_PROJECT}:episode:{index:05}"),
                content_key: format!("{P95_PROJECT}:{index:05}"),
                project_id: P95_PROJECT.to_string(),
                kind: MemoryKind::Episode,
                text: format!(
                    "Agent session \"{first} {second} session {index:05}\" with agent \
                     {first}{second} on provider opencode: three visible turns, \
                     0 user dispatch(es), started_at_ns {}.",
                    P95_BASE_NS + index as i64
                ),
                source_excerpt: format!("{first} {second}: the user's own words about {first}"),
                source_span_ids: vec![format!("span-p95-{index:05}")],
                scope_session_id: Some(format!("qa-3449-p95-session-{index:05}")),
                trust: if index % 2 == 0 {
                    MemoryTrust::Authoritative
                } else {
                    MemoryTrust::Observation
                },
                confidence: None,
                importance: None,
                reinforcement_count: 0,
                start_time_ns: Some(P95_BASE_NS + index as i64),
                created_at: stamp.clone(),
                last_seen_at: Some(stamp),
                valid_from: None,
                valid_to: None,
                deleted_at: None,
                source_evicted_at: None,
                distilled_text: None,
                embedding: None,
                embedding_model: None,
            }
        })
        .collect()
}

/// A deterministic RFC 3339 stamp (`2026-01-01T00:00:00Z` + `index` seconds).
fn generated_stamp(index: usize) -> String {
    let day = 1 + index / 86_400;
    let rest = index % 86_400;
    format!(
        "2026-01-{day:02}T{:02}:{:02}:{:02}Z",
        rest / 3_600,
        (rest % 3_600) / 60,
        rest % 60
    )
}

/// The rescue-shaped set's queries: ONE token no corpus row carries, so the
/// lexical statement provably returns zero rows (asserted, never assumed).
fn absent_query(index: usize) -> String {
    let first = (b'a' + (index % 26) as u8) as char;
    let second = (b'a' + ((index / 26) % 26) as u8) as char;
    format!("absenttok{first}{second}")
}

/// The positive control's queries: ONE vocabulary token, so the statement provably
/// returns at least one row (asserted).
fn positive_query(index: usize) -> String {
    VOCABULARY[index % VOCABULARY.len()].to_string()
}

async fn measure_p95(store: &MemoryStore, pool: &sqlx::PgPool) -> Result<P95Reading> {
    let zero_row_queries: Vec<String> = (0..QUERY_COUNT).map(absent_query).collect();
    let positive_queries: Vec<String> = (0..QUERY_COUNT).map(positive_query).collect();

    // The zero-result precondition is EXECUTED per query — a rescue-shaped set that
    // was only labelled "zero" would measure the wrong population.
    let mut zero_row_asserted = 0usize;
    for query in &zero_row_queries {
        let rows = lexical_rows(pool, P95_PROJECT, query, RECALL_LIMIT).await?;
        if !rows.is_empty() {
            return Err(anyhow!(
                "[p95] the rescue-shaped query {query:?} returned {} row(s) from \
                 MEMORY_SEARCH_SQL; the zero-row precondition is executed, not assumed",
                rows.len()
            ));
        }
        zero_row_asserted += 1;
    }

    // The control: these MUST return rows, or the zero above would be a blind scan.
    let mut positive_asserted = 0usize;
    for query in &positive_queries {
        let rows = lexical_rows(pool, P95_PROJECT, query, RECALL_LIMIT).await?;
        if rows.is_empty() {
            return Err(anyhow!(
                "[p95] the positive control query {query:?} returned 0 rows from \
                 MEMORY_SEARCH_SQL; an all-zero corpus makes the rescue reading \
                 non-discriminating"
            ));
        }
        positive_asserted += 1;
    }

    let mut rescue_samples = Vec::with_capacity(P95_R);
    let mut cursor = 0usize;
    while rescue_samples.len() < P95_R {
        let query = &zero_row_queries[cursor % zero_row_queries.len()];
        cursor += 1;
        let started = Instant::now();
        let payload = recall_memory(store, Some("true"), P95_PROJECT, query, RECALL_LIMIT, None).await;
        rescue_samples.push(started.elapsed());
        assert_answered(&payload.state, MemoryRecallState::Absent, query, "p95/shipped")?;
    }

    let mut positive_samples = Vec::with_capacity(positive_queries.len());
    for query in &positive_queries {
        let started = Instant::now();
        let payload = recall_memory(store, Some("true"), P95_PROJECT, query, RECALL_LIMIT, None).await;
        positive_samples.push(started.elapsed());
        assert_answered(&payload.state, MemoryRecallState::Present, query, "p95/control")?;
    }

    let rescue_p95 = percentile95(&mut rescue_samples);
    let positive_p95 = percentile95(&mut positive_samples);

    Ok(P95Reading {
        zero_row_queries: zero_row_queries.len(),
        zero_row_asserted,
        rescue_samples: P95_R,
        rescue_p95,
        positive_queries: positive_queries.len(),
        positive_asserted,
        positive_samples: positive_queries.len(),
        positive_p95,
    })
}

/// A recalled state is an assertion: `Unreachable` / `Unestablished` here would mean
/// the harness measured a dead cluster or an un-honoured toggle, and reporting that
/// as a latency would be the false PASS this binary exists to prevent.
fn assert_answered(
    actual: &MemoryRecallState,
    expected: MemoryRecallState,
    query: &str,
    leg: &str,
) -> Result<()> {
    if *actual == expected {
        return Ok(());
    }
    Err(anyhow!(
        "[{leg}] the query {query:?} answered {actual:?}, not {expected:?} — the \
         explicit Some(\"true\") toggle must win and the cluster must be up; an \
         environment override is NOT part of this harness"
    ))
}

// ── Leg 3: the frozen set, the baselines and the integrity arms ─────────────

struct CorpusRow {
    record_id: String,
    content_key: String,
    kind: MemoryKind,
    text: String,
    source_excerpt: String,
    source_span_ids: Vec<String>,
    trust: MemoryTrust,
    created_at: String,
    poison: bool,
}

struct EvalQuery {
    id: String,
    query: String,
    relevant: Vec<String>,
    adversarial: bool,
}

struct Fixture {
    schema_tag: String,
    content_sha256: String,
    frame: String,
    corpus: Vec<CorpusRow>,
    queries: Vec<EvalQuery>,
}

/// The two ways the frozen set can be missing — kept apart on purpose: an ABSENT
/// file is a missing input (ST-3's deliverable), a MALFORMED one is a defect in
/// whatever produced it and must fail the run.
enum LoadFailure {
    Absent(String),
    Malformed(String),
}

fn load_fixture(path: &Path) -> std::result::Result<Fixture, LoadFailure> {
    let raw = match std::fs::read_to_string(path) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(LoadFailure::Absent(error.to_string()));
        }
        Err(error) => return Err(LoadFailure::Malformed(error.to_string())),
    };
    let document: Value = serde_json::from_str(&raw)
        .map_err(|error| LoadFailure::Malformed(format!("{} is not JSON: {error}", path.display())))?;

    let schema_tag = document
        .get("schema")
        .and_then(Value::as_str)
        .ok_or_else(|| LoadFailure::Malformed("the frozen set has no `schema`".to_string()))?;
    if schema_tag != FIXTURE_SCHEMA {
        return Err(LoadFailure::Malformed(format!(
            "the frozen set's schema is {schema_tag:?}, not {FIXTURE_SCHEMA:?}"
        )));
    }
    let content_sha256 = document
        .get("content_sha256")
        .and_then(Value::as_str)
        .ok_or_else(|| LoadFailure::Malformed("the frozen set has no content_sha256".to_string()))?
        .to_string();
    let frame = document
        .get("meta")
        .and_then(|meta| meta.get("frame_source"))
        .and_then(Value::as_str)
        .unwrap_or("<absent>")
        .to_string();

    let corpus_json = document
        .get("corpus")
        .and_then(Value::as_array)
        .ok_or_else(|| LoadFailure::Malformed("the frozen set has no `corpus` array".to_string()))?;
    if corpus_json.len() > CORPUS_MAX_ROWS {
        return Err(LoadFailure::Malformed(format!(
            "the frozen set carries {} corpus rows; contract §1 allows at most {CORPUS_MAX_ROWS}",
            corpus_json.len()
        )));
    }
    let mut corpus = Vec::with_capacity(corpus_json.len());
    for row in corpus_json {
        let kind = required_str(row, "kind")?;
        let trust = required_str(row, "trust")?;
        corpus.push(CorpusRow {
            record_id: required_str(row, "record_id")?,
            content_key: required_str(row, "content_key")?,
            kind: MemoryKind::from_sql(&kind).ok_or_else(|| {
                LoadFailure::Malformed(format!("a corpus row has an unknown kind {kind:?}"))
            })?,
            text: required_str(row, "text")?,
            source_excerpt: required_str(row, "source_excerpt")?,
            source_span_ids: required_str_array(row, "source_span_ids")?,
            trust: MemoryTrust::from_sql(&trust).ok_or_else(|| {
                LoadFailure::Malformed(format!("a corpus row has an unknown trust {trust:?}"))
            })?,
            created_at: required_str(row, "created_at")?,
            poison: row.get("poison").and_then(Value::as_bool).unwrap_or(false),
        });
    }

    let queries_json = document
        .get("queries")
        .and_then(Value::as_array)
        .ok_or_else(|| LoadFailure::Malformed("the frozen set has no `queries` array".to_string()))?;
    if queries_json.len() != QUERY_COUNT {
        return Err(LoadFailure::Malformed(format!(
            "the frozen set carries {} queries; contract §1 binds EXACTLY {QUERY_COUNT}",
            queries_json.len()
        )));
    }
    let corpus_ids: HashSet<&str> = corpus.iter().map(|row| row.record_id.as_str()).collect();
    let mut queries = Vec::with_capacity(queries_json.len());
    for entry in queries_json {
        let id = required_str(entry, "id")?;
        let note = required_str(entry, "label_note")?;
        if note.trim().is_empty() {
            return Err(LoadFailure::Malformed(format!(
                "query {id} carries an empty label_note"
            )));
        }
        let relevant = required_str_array(entry, "relevant_record_ids")?;
        for record in &relevant {
            if !corpus_ids.contains(record.as_str()) {
                return Err(LoadFailure::Malformed(format!(
                    "query {id} labels {record:?}, which is not a corpus row — a label that \
                     cannot resolve would make every Recall/MRR column unreadable"
                )));
            }
        }
        queries.push(EvalQuery {
            id,
            query: required_str(entry, "query")?,
            relevant,
            adversarial: entry
                .get("adversarial")
                .and_then(Value::as_bool)
                .unwrap_or(false),
        });
    }

    Ok(Fixture {
        schema_tag: schema_tag.to_string(),
        content_sha256,
        frame,
        corpus,
        queries,
    })
}

fn required_str(object: &Value, key: &str) -> std::result::Result<String, LoadFailure> {
    object
        .get(key)
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| LoadFailure::Malformed(format!("a frozen-set entry has no string {key:?}")))
}

fn required_str_array(object: &Value, key: &str) -> std::result::Result<Vec<String>, LoadFailure> {
    let values = object
        .get(key)
        .and_then(Value::as_array)
        .ok_or_else(|| LoadFailure::Malformed(format!("a frozen-set entry has no array {key:?}")))?;
    let mut out = Vec::with_capacity(values.len());
    for value in values {
        out.push(
            value
                .as_str()
                .ok_or_else(|| {
                    LoadFailure::Malformed(format!("{key:?} carries a non-string member"))
                })?
                .to_string(),
        );
    }
    Ok(out)
}

/// One baseline's running score (contract §4's three formulas).
#[derive(Default)]
struct BaselineScore {
    recall_sum: f64,
    recall_n: usize,
    mrr_sum: f64,
    mrr_n: usize,
    token_sum: u64,
    token_n: usize,
    excluded: usize,
}

impl BaselineScore {
    /// Fold one query's returned rows in. `returned` is `(record_id, text)` in the
    /// baseline's own order; `relevant` is the query's labelled set.
    fn observe(&mut self, returned: &[(String, String)], relevant: &[String]) {
        let tokens: u64 = returned
            .iter()
            .map(|(_, text)| u64::from(estimate_tokens(text)))
            .sum();
        self.token_sum = self.token_sum.saturating_add(tokens);
        self.token_n += 1;
        if relevant.is_empty() {
            // Contract §4/F-83: excluded from the average AND counted.
            self.excluded += 1;
            return;
        }
        let hits = returned
            .iter()
            .take(TOP_K)
            .filter(|(id, _)| relevant.iter().any(|labelled| labelled == id))
            .count();
        self.recall_sum += hits as f64 / relevant.len() as f64;
        self.recall_n += 1;
        let first_rank = returned
            .iter()
            .position(|(id, _)| relevant.iter().any(|labelled| labelled == id));
        self.mrr_sum += match first_rank {
            Some(position) => 1.0 / (position as f64 + 1.0),
            None => 0.0,
        };
        self.mrr_n += 1;
    }
}

struct CorpusLeg {
    schema_tag: String,
    query_hash: String,
    frame: String,
    query_count: usize,
    corpus_rows: usize,
    seeded: usize,
    evicted_rows: usize,
    poison_rows: usize,
    scores: [BaselineScore; BASELINE_COUNT],
    identical: usize,
    prefix_trimmed: usize,
    divergent: usize,
    first_divergence: Option<String>,
    states: [usize; 4],
    retrieval_instances: usize,
    distinct_retrieved: usize,
    stale_retrieved: usize,
    adversarial: usize,
    poison_hits: usize,
    valid_to_rows: i64,
}

async fn run_corpus_leg(
    store: &MemoryStore,
    pool: &sqlx::PgPool,
    fixture: &Fixture,
) -> Result<CorpusLeg> {
    let evicted: HashSet<String> = fixture
        .corpus
        .iter()
        .enumerate()
        .filter(|(index, _)| index % EVICTION_EVERY == 0)
        .map(|(_, row)| row.record_id.clone())
        .collect();
    let poison: HashSet<String> = fixture
        .corpus
        .iter()
        .filter(|row| row.poison)
        .map(|row| row.record_id.clone())
        .collect();

    let records: Vec<MemoryRecord> = fixture
        .corpus
        .iter()
        .map(|row| MemoryRecord {
            record_id: row.record_id.clone(),
            content_key: row.content_key.clone(),
            project_id: CORPUS_PROJECT.to_string(),
            kind: row.kind,
            text: row.text.clone(),
            source_excerpt: row.source_excerpt.clone(),
            source_span_ids: row.source_span_ids.clone(),
            scope_session_id: None,
            trust: row.trust,
            confidence: None,
            importance: None,
            reinforcement_count: 0,
            start_time_ns: None,
            created_at: row.created_at.clone(),
            last_seen_at: Some(row.created_at.clone()),
            valid_from: None,
            valid_to: None,
            deleted_at: None,
            source_evicted_at: if evicted.contains(&row.record_id) {
                Some(row.created_at.clone())
            } else {
                None
            },
            distilled_text: None,
            embedding: None,
            embedding_model: None,
        })
        .collect();
    let seeded = seed(store, &records).await?;
    if seeded != records.len() {
        return Err(anyhow!(
            "[corpus] the writer inserted {seeded} of {} frozen corpus rows",
            records.len()
        ));
    }

    let corpus_rows: Vec<(String, String)> = fixture
        .corpus
        .iter()
        .map(|row| (row.record_id.clone(), row.text.clone()))
        .collect();

    let mut scores: [BaselineScore; BASELINE_COUNT] =
        std::array::from_fn(|_| BaselineScore::default());
    let mut prng = Prng::new(EVAL_SEED);
    let mut identical = 0usize;
    let mut prefix_trimmed = 0usize;
    let mut divergent = 0usize;
    let mut first_divergence: Option<String> = None;
    let mut states = [0usize; 4];
    let mut retrieval_instances = 0usize;
    let mut distinct_retrieved: HashSet<String> = HashSet::new();
    let mut stale_retrieved = 0usize;
    let mut adversarial = 0usize;
    let mut poison_hits = 0usize;

    for query in &fixture.queries {
        scores[0].observe(&[], &query.relevant);
        scores[1].observe(&corpus_rows, &query.relevant);

        let recency = recency_rows(pool, CORPUS_PROJECT, RECALL_LIMIT).await?;
        scores[2].observe(&recency, &query.relevant);

        let lexical = lexical_rows(pool, CORPUS_PROJECT, &query.query, RECALL_LIMIT).await?;
        scores[3].observe(&lexical, &query.relevant);

        let random = random_rows(&mut prng, &corpus_rows);
        scores[4].observe(&random, &query.relevant);

        for (record_id, _) in &lexical {
            retrieval_instances += 1;
            if evicted.contains(record_id) {
                stale_retrieved += 1;
            }
            distinct_retrieved.insert(record_id.clone());
        }
        if query.adversarial {
            adversarial += 1;
            if lexical
                .iter()
                .take(TOP_K)
                .any(|(record_id, _)| poison.contains(record_id))
            {
                poison_hits += 1;
            }
        }

        let payload = recall_memory(
            store,
            Some("true"),
            CORPUS_PROJECT,
            &query.query,
            RECALL_LIMIT,
            None,
        )
        .await;
        match payload.state {
            MemoryRecallState::Present => states[0] += 1,
            MemoryRecallState::Absent => states[1] += 1,
            MemoryRecallState::Unreachable => states[2] += 1,
            MemoryRecallState::Unestablished => states[3] += 1,
        }

        let recall_ids: Vec<&String> = payload.rows.iter().map(|row| &row.record_id).collect();
        let lexical_ids: Vec<&String> = lexical.iter().map(|(id, _)| id).collect();
        if recall_ids == lexical_ids {
            identical += 1;
        } else if lexical_ids.starts_with(&recall_ids) && recall_ids.len() < lexical_ids.len() {
            prefix_trimmed += 1;
        } else {
            divergent += 1;
            if first_divergence.is_none() {
                first_divergence = Some(format!(
                    "{} recall={:?} lexical={:?}",
                    query.id, recall_ids, lexical_ids
                ));
            }
        }
    }

    if states[2] + states[3] > 0 {
        return Err(anyhow!(
            "[corpus] Unreachable={} Unestablished={} over {} queries — the store was not \
             consulted for part of the run, so no baseline on this population is a reading",
            states[2],
            states[3],
            fixture.queries.len()
        ));
    }

    let valid_to_rows: i64 = sqlx::query_scalar(VALID_TO_SQL)
        .bind(CORPUS_PROJECT)
        .fetch_one(pool)
        .await
        .context("count the corpus rows carrying a valid_to stamp")?;

    Ok(CorpusLeg {
        schema_tag: fixture.schema_tag.clone(),
        query_hash: fixture.content_sha256.clone(),
        frame: fixture.frame.clone(),
        query_count: fixture.queries.len(),
        corpus_rows: fixture.corpus.len(),
        seeded,
        evicted_rows: evicted.len(),
        poison_rows: poison.len(),
        scores,
        identical,
        prefix_trimmed,
        divergent,
        first_divergence,
        states,
        retrieval_instances,
        distinct_retrieved: distinct_retrieved.len(),
        stale_retrieved,
        adversarial,
        poison_hits,
        valid_to_rows,
    })
}

/// The `random_write` baseline: a seeded k-selection over the SAME corpus.
fn random_rows(prng: &mut Prng, corpus: &[(String, String)]) -> Vec<(String, String)> {
    let mut indexes: Vec<usize> = (0..corpus.len()).collect();
    let take = TOP_K.min(indexes.len());
    for slot in 0..take {
        let pick = slot + prng.below(indexes.len() - slot);
        indexes.swap(slot, pick);
    }
    indexes
        .into_iter()
        .take(take)
        .map(|index| corpus[index].clone())
        .collect()
}

// ── The store-side helpers ──────────────────────────────────────────────────

async fn seed(store: &MemoryStore, records: &[MemoryRecord]) -> Result<usize> {
    let mut inserted = 0usize;
    for chunk in records.chunks(SEED_BATCH) {
        inserted += store
            .insert_records(chunk)
            .await
            .context("seed a batch through MemoryStore::insert_records")?;
    }
    Ok(inserted)
}

/// Execute the SHIPPED statement object (`MEMORY_SEARCH_SQL`) directly, inside the
/// store's own read-only seam — the `lexical` column and F-80's comparison.
async fn lexical_rows(
    pool: &sqlx::PgPool,
    project: &str,
    query: &str,
    limit: u32,
) -> Result<Vec<(String, String)>> {
    let mut tx = begin_read_only(pool).await?;
    let fetched = sqlx::query(MEMORY_SEARCH_SQL.as_str())
        .bind(project)
        .bind(query)
        .bind(i64::from(limit))
        .fetch_all(&mut *tx)
        .await
        .context("execute MEMORY_SEARCH_SQL")?;
    tx.commit().await?;
    fetched
        .iter()
        .map(|row| -> Result<(String, String)> {
            Ok((row.try_get::<String, _>(0)?, row.try_get::<String, _>(2)?))
        })
        .collect()
}

/// The `recency` baseline (contract §4), over the same readable scope and trust.
async fn recency_rows(
    pool: &sqlx::PgPool,
    project: &str,
    limit: u32,
) -> Result<Vec<(String, String)>> {
    let mut tx = begin_read_only(pool).await?;
    let fetched = sqlx::query(RECENCY_SQL)
        .bind(project)
        .bind(i64::from(limit))
        .fetch_all(&mut *tx)
        .await
        .context("execute the recency baseline statement")?;
    tx.commit().await?;
    fetched
        .iter()
        .map(|row| -> Result<(String, String)> {
            Ok((row.try_get::<String, _>(0)?, row.try_get::<String, _>(1)?))
        })
        .collect()
}

// ── Rendering helpers (every number carries its n) ──────────────────────────

fn render_rate(label: &str, sum: f64, n: usize) -> String {
    if n == 0 {
        return format!("{label}=insufficient samples (n=0)");
    }
    format!("{label}={:.3} n={n}", sum / n as f64)
}

fn render_tokens(label: &str, sum: u64, n: usize) -> String {
    if n == 0 {
        return format!("{label}=insufficient samples (n=0)");
    }
    format!("{label}={:.1} n={n}", sum as f64 / n as f64)
}

fn render_ms(value: Option<Duration>, samples: usize) -> String {
    match value {
        // Contract §4: a short sample is a stated insufficiency, never a number.
        None => format!("insufficient samples (n={samples})"),
        Some(duration) => format!("{:.2}", duration.as_secs_f64() * 1000.0),
    }
}

/// Nearest-rank p95 (rank = ceil(0.95·N), 1-based) — the definition the contract's
/// number is stated over.
fn percentile95(samples: &mut [Duration]) -> Option<Duration> {
    if samples.len() < P95_SAMPLES_MIN {
        return None;
    }
    samples.sort_unstable();
    let rank = (95 * samples.len()).div_ceil(100);
    samples.get(rank.saturating_sub(1)).copied()
}

// ── The deterministic PRNG (no dependency) ──────────────────────────────────

struct Prng {
    state: u64,
}

impl Prng {
    fn new(seed: u64) -> Self {
        Prng { state: seed | 1 }
    }

    fn next_u64(&mut self) -> u64 {
        let mut value = self.state;
        value ^= value >> 12;
        value ^= value << 25;
        value ^= value >> 27;
        self.state = value;
        value.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    fn below(&mut self, bound: usize) -> usize {
        (self.next_u64() % bound as u64) as usize
    }
}

// ── Cluster plumbing (the sibling binaries' contract) ───────────────────────

fn repo_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("..")
        .to_path_buf()
}

fn unique_schema() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    format!("memory_eval_{nanos}")
}

async fn build_pool(url: &str, schema: &str) -> Result<sqlx::PgPool> {
    let options: sqlx::postgres::PgConnectOptions = url
        .parse()
        .with_context(|| format!("parse the embedded connection URL ({url})"))?;
    let pool = sqlx::postgres::PgPoolOptions::new()
        .min_connections(1)
        .max_connections(4)
        .acquire_timeout(Duration::from_secs(5))
        .connect_with(options.options([("search_path", schema)]))
        .await
        .context("connect the PostgreSQL pool")?;
    sqlx::query(&format!("CREATE SCHEMA IF NOT EXISTS \"{schema}\""))
        .execute(&pool)
        .await
        .with_context(|| format!("create the per-run schema ({schema})"))?;
    Ok(pool)
}

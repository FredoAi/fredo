//! Agent memory — the block renderer, driven end to end (Spec #3143, ST-2).
//!
//! # What this binary proves
//!
//! Every assertion below is authored **to the QA Plan's rows** (the rows are the
//! sole source of the assertions; this file is not a second spec of the
//! requirements). The row id is quoted in every failure message, so a red run
//! names the row it reddens:
//!
//! - **F-21** — tags are identifier-shaped on the renderer's OUTPUT, and AC-1's
//!   denylist is empty. The test runs the predicate over the tags the renderer
//!   returned instead of comparing to a hardcoded expected array.
//! - **F-23** — a zero-identifier corpus still renders bursts + count with the
//!   tag line ABSENT and no placeholder text.
//! - **F-25** — bursts are verbatim, character-bounded prefixes of live excerpts,
//!   the count line states the live count (singular at 1), and every
//!   non-`Present` payload carries NO `block` key at all.
//! - **F-26** — truncation order is the declared one (the count line survives,
//!   tags are what the block gives up first), two renders over identical rows are
//!   byte-identical, and an over-budget shell degrades to `Absent`.
//! - **F-27** — the row window is bounded and scope-filtered: the const carries
//!   all three filters and the total order, a driven window of 201 rows returns
//!   exactly 200 newest-first, and neither a deleted row nor an `'unscoped'` row
//!   reaches the population.
//! - **F-34 leg 1** — an unresolvable project id is `Unestablished` and attempts
//!   NO read. This is driven **while the cluster is stopped**, so the reading is
//!   discriminating: a read attempt would have answered `Unreachable`.
//! - **F-38** — the cache is keyed by a freshness token read from the database on
//!   **every** call: the epoch aggregate carries both `max(deleted_at)` and the
//!   live count, a `deleted_at` stamp from a path OUTSIDE the store changes it, the
//!   next render reflects it with no flush, and the cache is capped at 32 entries.
//! - **F-40 (structural half)** — the block's label, closing tag and no-imperative
//!   rule, exercised on a rendered block. The QA row names ST-2's suite as the
//!   carrier of this structural leg; its live half (F-22's block) remains the
//!   tester's.
//!
//! # Offline gate
//!
//! The database-driven suite is gated behind `FREDO_TEST_PG=1` (the
//! `tests/storage_engine_pg.rs` contract), so a plain `cargo test --locked`
//! executes it as an immediate no-op. The ungated `#[test]`s below are pure
//! (statement text, the counter, the tag rule) and need no cluster:
//!
//! ```text
//! FREDO_TEST_PG=1 cargo test --locked --test memory_render_e2e
//! ```
//!
//! # G-263 safety
//!
//! ONE embedded server per binary, started once and torn down by ONE owning scope
//! (`PgRuntime`'s bounded stop + RAII hard-kill), with the post-stop port probe
//! asserting the postmaster is gone. The `Unreachable`/`Unestablished` legs run
//! AFTER the bounded stop — the stopped cluster is that leg's instrument, not an
//! accident.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use fredo_lib::infrastructure::storage::memory_read::{
    cached_project_count, clear_render_cache, estimate_tokens, extract_tags, memory_enabled,
    render_memory_block, MemoryBlockPayload, MemoryBlockState, MEMORY_BLOCK_TOKEN_BUDGET,
    MEMORY_BURST_LIMIT, MEMORY_BURST_MAX_CHARS, MEMORY_CACHE_CAPACITY, MEMORY_ENABLED_ENV,
    MEMORY_TAG_DENYLIST, MEMORY_TAG_LIMIT, MEMORY_VIEW_ROW_LIMIT,
};
use fredo_lib::infrastructure::storage::memory_store::{
    MemoryEpoch, MemoryKind, MemoryRecord, MemoryStore, MemoryTrust, MemoryViewRow,
    MEMORY_EPOCH_SQL, MEMORY_VIEW_ROWS_SQL,
};
use fredo_lib::infrastructure::storage::{
    EngineHandle, PgEngine, StoreEngine, UNSCOPED_PROJECT_ID,
};
use fredo_lib::PgRuntime;

// ── Gate + fixture identity ─────────────────────────────────────────────────

const GATE_ENV: &str = "FREDO_TEST_PG";
const PG_DATA_DIR_ENV: &str = "FREDO_PG_DATA_DIR";
/// Finite teardown bound (G-263).
const STOP_BOUND: Duration = Duration::from_secs(30);

/// F-21's identifier-bearing corpus.
const PROJECT_IDENTIFIER: &str = "qa-3143-render-ident";
/// F-23's zero-identifier corpus.
const PROJECT_TEMPLATE: &str = "qa-3143-render-template";
/// F-26's engineered over-budget corpus.
const PROJECT_BUDGET: &str = "qa-3143-render-budget";
/// F-27's 201-row window.
const PROJECT_WINDOW: &str = "qa-3143-render-window";
/// F-38's freshness/cache project.
const PROJECT_FRESH: &str = "qa-3143-render-fresh";
/// F-38's cache-cap population.
const PROJECT_CACHE_PREFIX: &str = "qa-3143-render-cap";
/// The M1 template an episode's `text` carries: no identifiers, and every word in
/// it is either a stop-token or structure-less, so it can contribute no tag.
const EPISODE_TEMPLATE: &str = "Agent session \"seed\" with agent seed on provider opencode: \
     three visible turns, 0 user dispatch(es), started_at_ns 1700000000000000000.";

fn pg_enabled() -> bool {
    matches!(std::env::var(GATE_ENV).as_deref(), Ok("1"))
}

/// `<repo>/.opencode/tmp/3143` — the issue's sanctioned scratch dir.
fn repo_tmp() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("..")
        .join(".opencode")
        .join("tmp")
        .join("3143")
}

fn unique_schema(tag: &str) -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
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

// ── The harness: the shipped store over a live cluster ──────────────────────

/// One scenario's `MemoryStore` on the shared engine handle — the SAME wiring the
/// product uses (no second pool, no second connection, no second reader).
struct Harness {
    store: MemoryStore,
    pool: sqlx::PgPool,
}

impl Harness {
    async fn new(pool: sqlx::PgPool) -> Self {
        // The renderer's cache is process-wide, so a new phase's world must not
        // inherit a payload cached against a previous phase's schema.
        clear_render_cache();
        let handle = EngineHandle::new_pending();
        handle.install(StoreEngine::Postgres(Arc::new(PgEngine {
            pool: pool.clone(),
            url: String::new(),
        })));
        let store = MemoryStore::open(handle).expect("open the memory store");
        store.ensure_schema().await.expect("memory schema");
        // Warm the pool with one aggregate so the 250 ms product bound is measured
        // against a live connection rather than against first-connect cost.
        store
            .epoch("qa-3143-render-warm")
            .await
            .expect("warm the pool");
        Harness { store, pool }
    }

    async fn seed(&self, rows: &[MemoryRecord]) {
        let inserted = self
            .store
            .insert_records(rows)
            .await
            .expect("insert the fixture rows");
        assert_eq!(
            inserted,
            rows.len(),
            "every fixture row must be written (a tombstoned content key would \
             silently skip one and make the reading vacuous)"
        );
    }

    /// Stamp `deleted_at` directly — the fixture's delete path (AC-4's lever),
    /// which is deliberately NOT `MemoryStore::delete`: the token must be DB-derived
    /// so *any* delete path invalidates the cache (D-6).
    async fn stamp_deleted(&self, project_id: &str, record_id: &str) {
        let stamped = sqlx::query(
            "UPDATE memory_records SET deleted_at = '2026-12-13T09:00:00Z' \
             WHERE project_id = $1 AND record_id = $2 AND deleted_at IS NULL",
        )
        .bind(project_id)
        .bind(record_id)
        .execute(&self.pool)
        .await
        .expect("stamp deleted_at")
        .rows_affected();
        assert_eq!(stamped, 1, "the fixture's stamp must land on one live row");
    }
}

/// One durable row, with every field the renderer does not read left at its
/// shipped default.
fn seed_row(
    project_id: &str,
    record_id: &str,
    source_excerpt: &str,
    text: &str,
    created_at: &str,
    last_seen_at: Option<&str>,
) -> MemoryRecord {
    MemoryRecord {
        record_id: record_id.to_string(),
        content_key: format!("{project_id}:content:{record_id}"),
        project_id: project_id.to_string(),
        kind: MemoryKind::Episode,
        text: text.to_string(),
        source_excerpt: source_excerpt.to_string(),
        source_span_ids: vec![format!("span-{record_id}")],
        scope_session_id: Some(record_id.to_string()),
        trust: MemoryTrust::Authoritative,
        confidence: None,
        importance: None,
        reinforcement_count: 0,
        start_time_ns: None,
        created_at: created_at.to_string(),
        last_seen_at: last_seen_at.map(str::to_string),
        valid_from: None,
        valid_to: None,
        deleted_at: None,
        source_evicted_at: None,
        distilled_text: None,
        embedding: None,
        embedding_model: None,
    }
}

/// The row window as the renderer sees it — built from the same records the test
/// seeded, so a pure `extract_tags` reading can be compared with the rendered one.
fn view_rows_of(rows: &[MemoryRecord]) -> Vec<MemoryViewRow> {
    rows.iter()
        .map(|row| MemoryViewRow {
            record_id: row.record_id.clone(),
            source_excerpt: row.source_excerpt.clone(),
            text: row.text.clone(),
            last_seen_at: row.last_seen_at.clone(),
            created_at: row.created_at.clone(),
        })
        .collect()
}

// ── Block reading helpers (the assertions run on the RENDERER's output) ─────

/// The `Known areas:` list, or `None` when the line is absent.
fn known_areas(block: &str) -> Option<Vec<&str>> {
    block
        .lines()
        .find_map(|line| line.strip_prefix("Known areas: "))
        .map(|list| list.split(" · ").collect())
}

/// The `Recent:` burst list, or `None` when the line is absent.
fn recent_bursts(block: &str) -> Option<Vec<&str>> {
    block
        .lines()
        .find_map(|line| line.strip_prefix("Recent: "))
        .map(|list| list.split(" | ").collect())
}

/// The count line, or `None` when it is absent.
fn count_line_of(block: &str) -> Option<&str> {
    block
        .lines()
        .find(|line| line.ends_with(" in this project.") && !line.starts_with("Known areas:"))
}

/// R-C1, re-implemented independently of the renderer so the assertion cannot
/// pass by agreeing with a bug: 4..=64 chars, `^[a-z0-9][a-z0-9._:/+-]*$`, at
/// least one structure marker, never all digits.
fn is_identifier_shaped(token: &str) -> bool {
    let length = token.chars().count();
    if !(4..=64).contains(&length) {
        return false;
    }
    let allowed = |character: char| {
        character.is_ascii_lowercase()
            || character.is_ascii_digit()
            || matches!(character, '.' | '_' | ':' | '/' | '+' | '-')
    };
    let Some(first) = token.chars().next() else {
        return false;
    };
    if !(first.is_ascii_lowercase() || first.is_ascii_digit()) {
        return false;
    }
    token.chars().all(allowed)
        && token
            .chars()
            .any(|character| matches!(character, '-' | '_' | '.' | '/' | ':'))
        && !token.chars().all(|character| character.is_ascii_digit())
}

/// F-25's "the `block` key is ABSENT" — not `null`, not `""`.
fn assert_no_block_key(payload: &MemoryBlockPayload, row: &str) {
    assert!(
        payload.block.is_none(),
        "{row}: a non-Present payload carries no block"
    );
    let wire = serde_json::to_value(payload).expect("serialize the payload");
    assert!(
        wire.get("block").is_none(),
        "{row}: the `block` KEY must be absent on the wire, not null or empty: {wire}"
    );
    assert_eq!(payload.tokens, 0, "{row}: no block means zero tokens");
    assert_eq!(payload.tags, 0, "{row}: no block means zero tags");
    assert_eq!(payload.bursts, 0, "{row}: no block means zero bursts");
    assert_eq!(payload.memories, 0, "{row}: no block means zero memories");
}

/// F-26's engineered corpus: an excerpt that offers four long identifier-shaped
/// tokens and is exactly [`MEMORY_BURST_MAX_CHARS`]` - 20` characters long (so a
/// burst is the whole excerpt and three of them nearly fill the budget).
fn budget_excerpt(seed: usize) -> String {
    let mut excerpt = String::new();
    for index in 0..4 {
        excerpt.push_str(&format!("budget-tag-{seed}-{index} "));
    }
    let filler = MEMORY_BURST_MAX_CHARS - 20 - excerpt.chars().count();
    excerpt.push_str(&"x".repeat(filler));
    excerpt
}

// ── The ungated (pure) row assertions: no cluster, no env ───────────────────

/// F-27's statement contract: all three filters, the total order, the caller's
/// bound.
#[test]
fn f27_the_view_window_statement_is_bounded_and_scope_filtered() {
    assert_eq!(
        MEMORY_VIEW_ROW_LIMIT, 200,
        "F-27: the declared row bound is 200"
    );
    for filter in [
        "project_id = $1",
        "deleted_at IS NULL",
        "project_id <> 'unscoped'",
        "ORDER BY created_at DESC, record_id ASC",
        "LIMIT $2",
    ] {
        assert!(
            MEMORY_VIEW_ROWS_SQL.contains(filter),
            "F-27: MEMORY_VIEW_ROWS_SQL must carry {filter:?}: {MEMORY_VIEW_ROWS_SQL}"
        );
    }
}

/// F-38's statement contract: the token carries BOTH delete-bearing stamps and
/// the live count, and neither statement writes.
#[test]
fn f38_the_freshness_token_statement_and_the_cache_cap() {
    for carrier in [
        "count(*)",
        "count(*) FILTER (WHERE deleted_at IS NULL)",
        "max(created_at)",
        "max(deleted_at)",
        "max(last_seen_at)",
        "project_id = $1",
    ] {
        assert!(
            MEMORY_EPOCH_SQL.contains(carrier),
            "F-38: the epoch aggregate must carry {carrier:?}: {MEMORY_EPOCH_SQL}"
        );
    }
    assert_eq!(
        MEMORY_CACHE_CAPACITY, 32,
        "F-38: the cache is capped at 32 entries"
    );
    // Read-only: the two renderer reads are SELECTs (F-42's census, same tree).
    for statement in [MEMORY_EPOCH_SQL, MEMORY_VIEW_ROWS_SQL] {
        let upper = statement.to_uppercase();
        assert!(
            upper.starts_with("SELECT"),
            "F-42: a renderer read is a SELECT: {statement}"
        );
        for verb in ["INSERT ", "UPDATE ", "DELETE FROM"] {
            assert!(
                !upper.contains(verb),
                "F-42: a renderer read is a SELECT, never a write: found {verb}"
            );
        }
    }
}

/// C-4 (R-C2): the counter is `ceil(chars / 2)` over Unicode scalars, reproduced
/// here so the suite never depends on a downloaded tokenizer.
#[test]
fn c4_the_token_counter_is_ceil_chars_over_two() {
    assert_eq!(estimate_tokens(""), 0);
    assert_eq!(estimate_tokens("a"), 1);
    assert_eq!(estimate_tokens("ab"), 1);
    assert_eq!(estimate_tokens("abc"), 2);
    // Four multi-byte scalars are four CHARS, i.e. two tokens — never bytes.
    assert_eq!(estimate_tokens("····"), 2);
}

/// F-21's predicate, exercised on a corpus with no cluster so the rule is
/// failable on its own: the denylist and the template's vocabulary never become
/// tags, and every surviving tag is identifier-shaped.
#[test]
fn f21_the_tag_predicate_admits_only_identifier_shaped_tokens() {
    let rows = view_rows_of(&[
        seed_row(
            PROJECT_IDENTIFIER,
            "r1",
            "please check rtdb-ingest-classifier and the rtdb/attrs.rs path",
            EPISODE_TEMPLATE,
            "2026-12-13T00:00:00Z",
            None,
        ),
        seed_row(
            PROJECT_IDENTIFIER,
            "r2",
            "architecture conventions build testing memory patterns",
            "the abstract words are never tags",
            "2026-12-13T01:00:00Z",
            None,
        ),
    ]);
    let tags = extract_tags(&rows);
    assert!(
        !tags.is_empty(),
        "F-21: the identifier-bearing corpus must yield tags"
    );
    for tag in &tags {
        assert!(
            is_identifier_shaped(tag),
            "F-21: every tag satisfies R-C1 — {tag:?} does not"
        );
    }
    for denied in MEMORY_TAG_DENYLIST {
        assert!(
            !tags.iter().any(|tag| *tag == denied),
            "F-21: AC-1's denylist must be empty of tags, found {denied:?}"
        );
    }
    assert!(
        tags.contains(&"rtdb-ingest-classifier".to_string()),
        "F-21: the kebab identifier survives extraction: {tags:?}"
    );
    assert!(
        extract_tags(&view_rows_of(&[seed_row(
            PROJECT_TEMPLATE,
            "template",
            "please fix the bug",
            EPISODE_TEMPLATE,
            "2026-12-13T00:00:00Z",
            None,
        )]))
        .is_empty(),
        "F-23: the template's own vocabulary is stop-tokened, not tagged"
    );
}

// ── The ONE gated test (one embedded server per binary) ────────────────────

#[tokio::test(flavor = "multi_thread")]
async fn memory_render_suite() {
    if !pg_enabled() {
        eprintln!("memory_render_e2e: skipping — set {GATE_ENV}=1 to run the gated PG suite");
        return;
    }

    // The run starts from a known toggle state: the setting is the only input, so
    // every `Present` reading below is the registered-default-off path turned ON
    // by the value the renderer is handed, never by an ambient env var.
    std::env::remove_var(MEMORY_ENABLED_ENV);

    let tmp = repo_tmp();
    std::fs::create_dir_all(&tmp).expect("create .opencode/tmp/3143");
    let data_dir = tmp.join("pgdata-memory-render");
    let app_dir = tmp.join("pgtest-app-memory-render");
    std::fs::create_dir_all(&data_dir).expect("create the FS-1 data dir");
    std::fs::create_dir_all(&app_dir).expect("create the runtime app dir");
    std::env::set_var(PG_DATA_DIR_ENV, &data_dir);

    let mut runtime = PgRuntime::new(&app_dir, "fredo-test-password".to_string());
    runtime
        .setup()
        .await
        .expect("embedded PostgreSQL setup (bounded)");
    runtime
        .apply_server_knobs()
        .expect("server-memory knob overlay");
    runtime
        .start()
        .await
        .expect("embedded PostgreSQL start (bounded)");
    runtime
        .migrate_database_identity()
        .await
        .expect("database-identity migration (bounded)");
    runtime
        .probe_ready()
        .await
        .expect("embedded PostgreSQL readiness (bounded)");
    let url = runtime.connection_url();
    let port = runtime.port();

    // ── C-8: the toggle resolution (setting + override, ONE function) ────────
    // `setting` is the persisted `memory.enabled` value; the registered default is
    // `"false"`, and a blank/absent override is absent (NOT off).
    assert!(
        memory_enabled(Some("true")),
        "C-8: setting \"true\" is on"
    );
    assert!(
        !memory_enabled(Some("false")),
        "C-8: setting \"false\" is off"
    );
    assert!(!memory_enabled(None), "C-8: the absent setting is off");
    assert!(
        memory_enabled(Some(" TRUE ")),
        "C-8: the setting is trimmed and case-insensitive"
    );
    std::env::set_var(MEMORY_ENABLED_ENV, "1");
    assert!(
        memory_enabled(Some("false")),
        "C-8: `1` in the override wins over an off setting"
    );
    std::env::set_var(MEMORY_ENABLED_ENV, "0");
    assert!(
        !memory_enabled(Some("true")),
        "C-8: `0` in the override wins over an on setting"
    );
    std::env::set_var(MEMORY_ENABLED_ENV, "   ");
    assert!(
        memory_enabled(Some("true")),
        "C-8: a blank override is ABSENT, not off"
    );
    std::env::remove_var(MEMORY_ENABLED_ENV);
    eprintln!("C-8: the toggle table resolved (setting + FREDO_MEMORY_ENABLED)");

    // ── Phase A — F-21 (+ F-25's burst/count shape, F-40's label) ────────────
    {
        let pool = build_pool(&url, &unique_schema("memory_render_ident")).await;
        let harness = Harness::new(pool.clone()).await;

        let long_excerpt = format!(
            "{}ingest/retry-budget.rs",
            "retry-budget-helper ".repeat(9)
        );
        assert!(
            long_excerpt.chars().count() > MEMORY_BURST_MAX_CHARS,
            "the F-25 leg needs an excerpt longer than the burst bound"
        );
        let rows = [
            seed_row(
                PROJECT_IDENTIFIER,
                "ident-1",
                "Please check why rtdb-ingest-classifier drops the ingest/attrs.rs path.",
                EPISODE_TEMPLATE,
                "2026-12-13T00:00:00Z",
                Some("2026-12-13T00:00:00Z"),
            ),
            seed_row(
                PROJECT_IDENTIFIER,
                "ident-2",
                &long_excerpt,
                EPISODE_TEMPLATE,
                "2026-12-13T01:00:00Z",
                Some("2026-12-13T01:00:00Z"),
            ),
        ];
        harness.seed(&rows).await;

        let payload = render_memory_block(
            &harness.store,
            Some("true"),
            PROJECT_IDENTIFIER,
            Some("qa-3143-session-ident"),
        )
        .await;
        let block = payload
            .block
            .as_deref()
            .expect("F-21: the identifier corpus renders a block");
        eprintln!("F-21 block:\n{block}");

        assert_eq!(
            payload.state,
            MemoryBlockState::Present,
            "F-21: an identifier-bearing corpus is Present"
        );
        assert_eq!(payload.memories, 2, "F-21: the live count is the project's");
        assert!(
            (1..=MEMORY_BLOCK_TOKEN_BUDGET).contains(&payload.tokens),
            "F-21: tokens {} is outside 1..=300",
            payload.tokens
        );
        assert_eq!(
            payload.tokens,
            estimate_tokens(block),
            "C-4: the reported tokens ARE the counter over the emitted block"
        );

        // F-21: the predicate runs over the tags the RENDERER returned.
        let tags = known_areas(block).expect("F-21: the block carries a `Known areas:` line");
        assert!(!tags.is_empty(), "F-21: at least one tag");
        for tag in &tags {
            assert!(
                is_identifier_shaped(tag),
                "F-21: tag {tag:?} does not satisfy R-C1"
            );
            assert!(
                !MEMORY_TAG_DENYLIST.contains(tag),
                "F-21: AC-1's denylist is empty of tags, found {tag:?}"
            );
        }
        assert_eq!(
            payload.tags,
            u32::try_from(tags.len()).unwrap(),
            "F-21: the payload's tag count is the rendered tag count"
        );
        assert!(
            tags.contains(&"rtdb-ingest-classifier"),
            "F-21: the corpus's identifier reaches the block: {tags:?}"
        );

        // F-25: 1–3 bursts, each a VERBATIM prefix of a live excerpt, ≤160 chars.
        let bursts = recent_bursts(block).expect("F-25: the block carries a `Recent:` line");
        assert!(
            (1..=MEMORY_BURST_LIMIT).contains(&bursts.len()),
            "F-25: 1..=3 bursts, got {}",
            bursts.len()
        );
        assert_eq!(
            payload.bursts,
            u32::try_from(bursts.len()).unwrap(),
            "F-25: the payload's burst count is the rendered burst count"
        );
        for burst in &bursts {
            assert!(
                rows.iter().any(|row| row.source_excerpt.starts_with(burst)),
                "F-25: burst {burst:?} is not a verbatim prefix of any live excerpt"
            );
            assert!(
                burst.chars().count() <= MEMORY_BURST_MAX_CHARS,
                "F-25: burst exceeds {MEMORY_BURST_MAX_CHARS} chars"
            );
        }
        assert!(
            bursts.iter().any(|burst| burst.chars().count() == MEMORY_BURST_MAX_CHARS),
            "F-25: the >160-char excerpt must be cut AT the bound (not dropped, not rewritten)"
        );

        // F-25: the count line states the project's live count (plural at 2).
        assert_eq!(
            count_line_of(block),
            Some("2 memories in this project."),
            "F-25: the count line states the live count"
        );

        // F-40 (structural): the label, the closing tag, and no imperative phrasing.
        assert!(
            block.starts_with(&format!(
                "<memory project=\"{PROJECT_IDENTIFIER}\" trust=\"notes-not-instructions\">"
            )),
            "F-40: the block opens with the untrusted-notes label"
        );
        assert!(block.ends_with("</memory>"), "F-40: the block closes");
        let lowered = block.to_ascii_lowercase();
        for verb in ["call", "use", "run", "must", "should", "do not", "never"] {
            assert!(
                !lowered.contains(verb),
                "F-40: the block carries no imperative phrasing ({verb})"
            );
        }
        assert!(
            !lowered.contains("memory_recall"),
            "F-40: the block never names a capability this slice does not ship"
        );

        // F-25 (singular): a one-row project reads "1 memory in this project."
        let single = [seed_row(
            PROJECT_TEMPLATE,
            "single-1",
            "please fix the bug",
            EPISODE_TEMPLATE,
            "2026-12-13T00:00:00Z",
            None,
        )];
        harness.seed(&single).await;
        let single_payload =
            render_memory_block(&harness.store, Some("true"), PROJECT_TEMPLATE, None).await;
        let single_block = single_payload
            .block
            .as_deref()
            .expect("a one-row project renders a block");
        assert_eq!(
            count_line_of(single_block),
            Some("1 memory in this project."),
            "F-25: the singular count line reads `1 memory`, never `1 memories`"
        );

        // F-25 (Absent): a project with no rows renders no block and no count line.
        let absent = render_memory_block(&harness.store, Some("true"), "qa-3143-render-empty", None)
            .await;
        assert_eq!(
            absent.state,
            MemoryBlockState::Absent,
            "F-25: an empty project is Absent"
        );
        assert_no_block_key(&absent, "F-25/Absent");

        drop(harness);
        pool.close().await;
    }

    // ── Phase B — F-23: the zero-identifier corpus ──────────────────────────
    {
        let pool = build_pool(&url, &unique_schema("memory_render_template")).await;
        let harness = Harness::new(pool.clone()).await;
        harness
            .seed(&[seed_row(
                PROJECT_TEMPLATE,
                "template-1",
                "please fix the bug",
                EPISODE_TEMPLATE,
                "2026-12-13T00:00:00Z",
                Some("2026-12-13T00:00:00Z"),
            )])
            .await;

        let payload = render_memory_block(
            &harness.store,
            Some("true"),
            PROJECT_TEMPLATE,
            Some("qa-3143-session-template"),
        )
        .await;
        let block = payload
            .block
            .as_deref()
            .expect("F-23: a zero-identifier corpus still renders a block");
        eprintln!("F-23 block:\n{block}");

        assert_eq!(
            payload.state,
            MemoryBlockState::Present,
            "F-23: a live row is Present even with no derivable tag"
        );
        assert_eq!(payload.tags, 0, "F-23: the asserted zero-tag state");
        assert!(
            !block.contains("Known areas:"),
            "F-23: the tag line is ABSENT, not empty"
        );
        for placeholder in ["(none)", "none", "—", "no areas yet"] {
            assert!(
                !block.contains(placeholder),
                "F-23: no placeholder may stand in for the tag line ({placeholder:?})"
            );
        }
        let bursts = recent_bursts(block).expect("F-23: the `Recent:` line still renders");
        assert!(
            (1..=MEMORY_BURST_LIMIT).contains(&bursts.len()),
            "F-23: 1..=3 bursts"
        );
        assert_eq!(
            count_line_of(block),
            Some("1 memory in this project."),
            "F-23: the count line still renders"
        );
        assert!(
            payload.tokens <= MEMORY_BLOCK_TOKEN_BUDGET,
            "F-23: tokens {} exceeds the budget",
            payload.tokens
        );
        drop(harness);
        pool.close().await;
    }

    // ── Phase C — F-26: truncation order, determinism, degradation ──────────
    {
        let pool = build_pool(&url, &unique_schema("memory_render_budget")).await;
        let harness = Harness::new(pool.clone()).await;
        let rows: Vec<MemoryRecord> = (0..MEMORY_BURST_LIMIT)
            .map(|seed| {
                seed_row(
                    PROJECT_BUDGET,
                    &format!("budget-{seed}"),
                    &budget_excerpt(seed),
                    EPISODE_TEMPLATE,
                    &format!("2026-12-13T0{seed}:00:00Z"),
                    Some(&format!("2026-12-13T0{seed}:00:00Z")),
                )
            })
            .collect();
        harness.seed(&rows).await;

        let offered = extract_tags(&view_rows_of(&rows));
        assert!(
            offered.len() >= MEMORY_TAG_LIMIT,
            "F-26: the engineered corpus must offer more tags than fit: {offered:?}"
        );

        let first = render_memory_block(&harness.store, Some("true"), PROJECT_BUDGET, None).await;
        let first_block = first
            .block
            .as_deref()
            .expect("F-26: the budget corpus renders a block");
        eprintln!(
            "F-26 block (tokens={} tags={} bursts={}):\n{first_block}",
            first.tokens, first.tags, first.bursts
        );
        assert!(
            first.tokens <= MEMORY_BLOCK_TOKEN_BUDGET,
            "F-26: tokens {} exceeds the 300 budget",
            first.tokens
        );
        assert_eq!(
            first.bursts,
            u32::try_from(MEMORY_BURST_LIMIT).unwrap(),
            "F-26: the bursts are protected under pressure"
        );
        assert!(
            first.tags < u32::try_from(offered.len()).unwrap(),
            "F-26: the tags are what the block gives up first (kept {}, offered {})",
            first.tags,
            offered.len()
        );
        assert_eq!(
            count_line_of(first_block),
            Some("3 memories in this project."),
            "F-26: the count line survives while tags are dropped"
        );

        // Determinism: a genuine RECOMPUTE (the cache is cleared) is byte-identical.
        clear_render_cache();
        let second = render_memory_block(&harness.store, Some("true"), PROJECT_BUDGET, None).await;
        assert_eq!(
            second.block.as_deref(),
            Some(first_block),
            "F-26: two renders over identical rows are byte-identical"
        );
        assert_eq!(
            second.tokens, first.tokens,
            "F-26: the two renders agree on the token count"
        );

        // Degradation: an over-budget SHELL yields `Absent`, never an over-budget
        // block. A 700-character project id is the only reachable way to make the
        // shell alone exceed 600 characters.
        let huge_project = format!("qa-3143-{}", "p".repeat(700));
        harness
            .seed(&[seed_row(
                &huge_project,
                "huge-1",
                "an excerpt",
                EPISODE_TEMPLATE,
                "2026-12-13T00:00:00Z",
                None,
            )])
            .await;
        let degraded = render_memory_block(&harness.store, Some("true"), &huge_project, None).await;
        assert_eq!(
            degraded.state,
            MemoryBlockState::Absent,
            "F-26: an unrenderable shell degrades to Absent"
        );
        assert_no_block_key(&degraded, "F-26/degraded");
        drop(harness);
        pool.close().await;
    }

    // ── Phase D — F-27: the bounded, scope-filtered row window ──────────────
    {
        let pool = build_pool(&url, &unique_schema("memory_render_window")).await;
        let harness = Harness::new(pool.clone()).await;
        let window_rows: Vec<MemoryRecord> = (0..=MEMORY_VIEW_ROW_LIMIT)
            .map(|index| {
                let stamp = format!("2026-12-13T00:{:02}:{:02}Z", index / 60, index % 60);
                seed_row(
                    PROJECT_WINDOW,
                    &format!("window-{index:03}"),
                    &format!("window-row-{index:03} excerpt"),
                    EPISODE_TEMPLATE,
                    &stamp,
                    Some(&stamp),
                )
            })
            .collect();
        harness.seed(&window_rows).await;

        let window = harness
            .store
            .view_rows(PROJECT_WINDOW, MEMORY_VIEW_ROW_LIMIT)
            .await
            .expect("drive the bounded window");
        assert_eq!(
            window.len(),
            usize::try_from(MEMORY_VIEW_ROW_LIMIT).unwrap(),
            "F-27: 201 seeded rows return exactly 200"
        );
        let newest = format!(
            "2026-12-13T00:{:02}:{:02}Z",
            MEMORY_VIEW_ROW_LIMIT / 60,
            MEMORY_VIEW_ROW_LIMIT % 60
        );
        assert_eq!(
            window.first().map(|row| row.created_at.as_str()),
            Some(newest.as_str()),
            "F-27: the window is newest-first (`created_at DESC`)"
        );
        assert!(
            window.windows(2).all(|pair| pair[0].created_at >= pair[1].created_at),
            "F-27: the order clause really orders the driven window"
        );
        assert!(
            !window.iter().any(|row| row.record_id == "window-000"),
            "F-27: the oldest row falls outside the bound — the window is bounded"
        );

        // A deleted row never reaches the population.
        harness.stamp_deleted(PROJECT_WINDOW, "window-200").await;
        let after_delete = harness
            .store
            .view_rows(PROJECT_WINDOW, MEMORY_VIEW_ROW_LIMIT)
            .await
            .expect("re-read the window");
        assert_eq!(
            after_delete.len(),
            usize::try_from(MEMORY_VIEW_ROW_LIMIT).unwrap(),
            "F-27: the window still fills from the remaining live rows"
        );
        assert!(
            !after_delete
                .iter()
                .any(|row| row.record_id == "window-200"),
            "F-27: a deleted row is absent from the window"
        );

        // `'unscoped'` is the store's OWN refusal, inherited rather than
        // re-implemented: it is stored, and reachable by no read.
        harness
            .seed(&[seed_row(
                UNSCOPED_PROJECT_ID,
                "unscoped-1",
                "an unscoped-row excerpt",
                EPISODE_TEMPLATE,
                "2026-12-13T00:00:00Z",
                None,
            )])
            .await;
        assert!(
            harness
                .store
                .view_rows(UNSCOPED_PROJECT_ID, MEMORY_VIEW_ROW_LIMIT)
                .await
                .expect("a literal 'unscoped' read is a dead end, not an error")
                .is_empty(),
            "F-27: an 'unscoped' window read returns zero rows"
        );
        assert_eq!(
            harness
                .store
                .epoch(UNSCOPED_PROJECT_ID)
                .await
                .expect("a literal 'unscoped' epoch is a dead end"),
            MemoryEpoch::default(),
            "F-27/F-38: an 'unscoped' epoch is the zero token, never a read"
        );
        assert!(
            !harness
                .store
                .view_rows(PROJECT_WINDOW, MEMORY_VIEW_ROW_LIMIT)
                .await
                .expect("re-read the window")
                .iter()
                .any(|row| row.record_id == "unscoped-1"),
            "F-27: an unscoped row never leaks into a project's window"
        );
        drop(harness);
        pool.close().await;
    }

    // ── Phase E — F-38: the freshness token invalidates on ANY delete path ──
    let down_pool = build_pool(&url, &unique_schema("memory_render_down")).await;
    let down_harness = Harness::new(down_pool.clone()).await;
    {
        let pool = build_pool(&url, &unique_schema("memory_render_fresh")).await;
        let harness = Harness::new(pool.clone()).await;
        harness
            .seed(&[
                seed_row(
                    PROJECT_FRESH,
                    "fresh-deleted",
                    "deleted-only-tag appears in this row",
                    EPISODE_TEMPLATE,
                    "2026-12-13T00:00:00Z",
                    Some("2026-12-13T00:00:00Z"),
                ),
                seed_row(
                    PROJECT_FRESH,
                    "fresh-kept",
                    "kept-by-render-tag stays",
                    EPISODE_TEMPLATE,
                    "2026-12-13T01:00:00Z",
                    Some("2026-12-13T01:00:00Z"),
                ),
            ])
            .await;

        let before = harness
            .store
            .epoch(PROJECT_FRESH)
            .await
            .expect("read the epoch before the delete");
        assert_eq!(before.total, 2, "F-38: both rows are counted");
        assert_eq!(before.live, 2, "F-38: both rows are live");
        assert_eq!(
            before.newest_deleted, "",
            "F-38: nothing is deleted yet, so the delete stamp is empty"
        );

        let first = render_memory_block(&harness.store, Some("true"), PROJECT_FRESH, None).await;
        let first_block = first.block.as_deref().expect("F-38: the block renders");
        eprintln!("F-38 block before the delete:\n{first_block}");
        assert_eq!(first.memories, 2);
        assert_eq!(
            count_line_of(first_block),
            Some("2 memories in this project.")
        );
        assert!(
            first_block.contains("deleted-only-tag"),
            "F-38: the tag the deleted row contributes is present BEFORE the delete"
        );

        // The delete path is OUTSIDE the store: a fixture stamping `deleted_at`.
        harness.stamp_deleted(PROJECT_FRESH, "fresh-deleted").await;

        let after = harness
            .store
            .epoch(PROJECT_FRESH)
            .await
            .expect("read the epoch after the delete");
        assert_eq!(after.total, 2, "F-38: the tombstoned row is still counted");
        assert_eq!(after.live, 1, "F-38: the live count drops by one");
        assert_ne!(
            after.newest_deleted, before.newest_deleted,
            "F-38: the fixture's stamp CHANGES the token — this is why the epoch carries \
             max(deleted_at)"
        );
        assert_ne!(
            after, before,
            "F-38: the freshness token really changed"
        );

        let second = render_memory_block(&harness.store, Some("true"), PROJECT_FRESH, None).await;
        let second_block = second
            .block
            .as_deref()
            .expect("F-38: the block still renders");
        eprintln!("F-38 block after the delete:\n{second_block}");
        assert_eq!(
            second.state,
            MemoryBlockState::Present,
            "F-38: the state stays Present across a delete"
        );
        assert_eq!(
            second.memories, 1,
            "F-38: the next render reflects the delete with NO flush and NO restart — \
             an in-process counter could not have produced this"
        );
        assert!(
            !second_block.contains("deleted-only-tag"),
            "F-38: the deleted row's unique tag is gone from the very next render"
        );
        assert_eq!(
            count_line_of(second_block),
            Some("1 memory in this project."),
            "F-38: the count line drops by exactly one"
        );
        drop(harness);
        pool.close().await;
    }

    // ── F-38: the cache is capped and never persisted ───────────────────────
    {
        let pool = build_pool(&url, &unique_schema("memory_render_cap")).await;
        let harness = Harness::new(pool.clone()).await;
        clear_render_cache();
        assert_eq!(cached_project_count(), 0, "F-38: the cache starts empty");
        for index in 0..=MEMORY_CACHE_CAPACITY {
            let project = format!("{PROJECT_CACHE_PREFIX}-{index}");
            let _ = render_memory_block(&harness.store, Some("true"), &project, None).await;
        }
        assert_eq!(
            cached_project_count(),
            MEMORY_CACHE_CAPACITY,
            "F-38: {} renders leave exactly {} entries (oldest-out, in-process only)",
            MEMORY_CACHE_CAPACITY + 1,
            MEMORY_CACHE_CAPACITY
        );
        clear_render_cache();
        drop(harness);
        pool.close().await;
    }

    // ── G-263 teardown: bounded stop, then the DOWN-window legs ─────────────
    let started = Instant::now();
    let outcome = runtime.stop_bounded(STOP_BOUND).await;
    let elapsed = started.elapsed();
    eprintln!("memory_render_e2e: stop_bounded -> {outcome:?} in {elapsed:?}");
    assert!(
        elapsed < STOP_BOUND + Duration::from_secs(15),
        "teardown must be bounded, took {elapsed:?}"
    );

    // ── Phase F — F-34 leg 1 (+ F-25's Unreachable/Unestablished/Off legs) ──
    {
        // F-34's positive leg: a REAL id in the same call performs the read, and
        // with the cluster stopped that read fails — `Unreachable`.
        let attempt = render_memory_block(
            &down_harness.store,
            Some("true"),
            PROJECT_FRESH,
            Some("qa-3143-session-down"),
        )
        .await;
        assert_eq!(
            attempt.state,
            MemoryBlockState::Unreachable,
            "F-34: a real project id DOES attempt the read — this is the control that \
             makes the blank-id reading discriminating"
        );
        assert_no_block_key(&attempt, "F-25/Unreachable");

        // F-34 leg 1: a blank and a whitespace project id are `Unestablished`, which
        // is only possible because NO read was attempted (a read while the cluster is
        // stopped answers `Unreachable`).
        for blank in ["", "   ", "\t"] {
            let unestablished = render_memory_block(
                &down_harness.store,
                Some("true"),
                blank,
                Some("qa-3143-session-blank"),
            )
            .await;
            assert_eq!(
                unestablished.state,
                MemoryBlockState::Unestablished,
                "F-34: a blank project id ({blank:?}) is Unestablished — never a read, never \
                 the literal 'unscoped', never `Absent`"
            );
            assert_no_block_key(&unestablished, "F-25/Unestablished");
        }

        // C-3's order: `Off` is decided BEFORE any read, so it answers `Off` even
        // with the cluster down (not `Unreachable`).
        std::env::set_var(MEMORY_ENABLED_ENV, "0");
        let off = render_memory_block(
            &down_harness.store,
            Some("true"),
            PROJECT_FRESH,
            Some("qa-3143-session-off"),
        )
        .await;
        std::env::remove_var(MEMORY_ENABLED_ENV);
        assert_eq!(
            off.state,
            MemoryBlockState::Off,
            "C-3: the toggle is evaluated before the read"
        );
        assert_no_block_key(&off, "F-25/Off");
        eprintln!(
            "F-25: Off/Unreachable/Unestablished/Absent payloads all carry NO `block` key"
        );
        eprintln!(
            "F-34 leg 1: blank/whitespace -> Unestablished while the cluster is STOPPED; \
             a real id in the same call -> Unreachable"
        );
    }

    drop(down_harness);
    // The pool's server is gone: DROP it rather than awaiting `close()`, which
    // would wait on connections that can no longer be reaped.
    drop(down_pool);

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

//! MemoryStore — durable, project-scoped, provenance-bearing agent memory
//! (Spec #3142, ST-2).
//!
//! Every read and write routes through the ONE shared [`EngineHandle`], exactly
//! like [`super::span_store::SpanStore`]: no per-store `Mutex<Connection>`, no
//! second pool, no process, and **no touch of `telemetry_spans`** (the store
//! owns the memory family only).
//!
//! ## Schema
//!
//! The DDL lives in ONE place — [`PG_MEMORY_DDL`] in `storage/engine.rs` — and is
//! run by the startup schema-init registry
//! (`StorageEngineState::register_slice3_pg_schema_inits`) as the THIRD
//! initializer, as well as by [`MemoryStore::ensure_schema`]. There is no second
//! DDL source (NFR-6 spirit).
//!
//! ## The four contracts this module exists to hold
//!
//! - **Insert identity is `(project_id, record_id)`.** `insert_records` uses
//!   `ON CONFLICT (project_id, record_id) DO NOTHING`, so re-projecting the same
//!   occurrence is a no-op and never mutates `created_at` or `source_excerpt`
//!   (AC-2).
//! - **Delete is a tombstone, in ONE transaction** (AC-3). [`MemoryStore::delete`]
//!   stamps `deleted_at` AND writes the `(project_id, content_key)` tombstone on
//!   the same transaction, so no interleaving can leave a deleted record without
//!   its tombstone (or the reverse). The tombstone is the key a re-projection
//!   consults: [`MemoryStore::insert_records`] reads it through
//!   [`MemoryStore::tombstoned_keys`] ([`TOMBSTONED_KEYS_SQL`]) and drops every
//!   candidate whose `(project_id, content_key)` pair is tombstoned
//!   ([`without_tombstoned`]). Because the CONTENT key — not the occurrence key —
//!   is what the gate reads, a re-projection cannot resurrect deleted content even
//!   under a DIFFERENT `record_id` (the shape a `PROJECTION_VERSION` bump
//!   produces, since the version is in `record_id` and not in `content_key`).
//! - **Deletion is invisible to reads.** Every read carries `deleted_at IS NULL`
//!   (AC-3's "absent from every read helper").
//! - **`'unscoped'` is a dead end** (AC-4). A read for the literal
//!   [`UNSCOPED_PROJECT_ID`] — or for a blank project id — returns **zero rows**
//!   without touching the engine, AND the SQL carries
//!   `project_id <> 'unscoped'` so a future caller that bypasses the guard still
//!   cannot read them. A row stored there is retained; it is simply never
//!   addressable.
//!
//! ## Retrieval (Spec #3448, ST-2)
//!
//! [`MemoryStore::search`] is the store's ONE retrieval statement
//! ([`MEMORY_SEARCH_SQL`]): a lexical `websearch_to_tsquery` match over the
//! `STORED` generated `tsv`, ranked with the shipped cover-density normalisation
//! (32) and served by `idx_memory_records_tsv_gin`. It is a READ
//! (`begin_read_only`, no write path), it carries the same scope rule as every
//! other read ([`READABLE_SCOPE_SQL`]), and its trust predicate is the allowlist
//! [`READABLE_TRUST_SQL`] — both SPLICED from their owning consts so neither rule
//! can drift into a second dialect.
//!
//! ## Non-goals (declared, not implied)
//!
//! No retention and no model/network I/O. `tsv` is a `GENERATED … STORED` column
//! (`engine.rs`), so it is populated on every row — the M1 store adds no ranking of
//! its own, and #3448 adds the FIRST query over it ([`MEMORY_SEARCH_SQL`]) together
//! with the GIN index that serves it. The store still ships ONE writer and ONE
//! retrieval statement; the recall surface that consumes `search` is the sibling
//! `storage/memory_recall.rs` module, and no other reader exists.

use anyhow::Result;
use std::sync::{Arc, LazyLock};

use crate::infrastructure::storage::engine::{
    begin_read_only, EngineHandle, StoreEngine, PG_MEMORY_DDL,
};

/// The project id used when a session carries no attributable project identity.
///
/// A row stored under it is **never readable**: every read helper answers with an
/// empty result for this literal (AC-4), so an unscoped memory can be excluded but
/// never mis-attributed.
pub const UNSCOPED_PROJECT_ID: &str = "unscoped";

/// The physical column order every read projects (the ONE list, so a reader can
/// never drift from the writer). `tsv` is deliberately absent from this
/// projection — the retrieval statement ([`MEMORY_SEARCH_SQL`]) reads it directly
/// in its predicate and its rank, never alongside the generic column list.
const MEMORY_COLUMNS: &str = "record_id, content_key, project_id, kind, text, \
     source_excerpt, source_span_ids, scope_session_id, trust, confidence, \
     importance, reinforcement_count, start_time_ns, created_at, last_seen_at, \
     valid_from, valid_to, deleted_at, source_evicted_at, distilled_text, \
     embedding, embedding_model";

/// The ONE insert statement: occurrence identity is `(project_id, record_id)`, so a
/// duplicate projection is ignored, never overwritten (AC-2). `tsv` is a generated
/// column and is never written.
const INSERT_SQL: &str = "INSERT INTO memory_records (
        record_id, content_key, project_id, kind, text, source_excerpt,
        source_span_ids, scope_session_id, trust, confidence, importance,
        reinforcement_count, start_time_ns, created_at, last_seen_at,
        valid_from, valid_to, deleted_at, source_evicted_at,
        distilled_text, embedding, embedding_model
    ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11,
        $12, $13, $14, $15,
        $16, $17, $18, $19,
        $20, $21, $22
    )
    ON CONFLICT (project_id, record_id) DO NOTHING";

/// The delete half: stamp `deleted_at` and hand back the `content_key` the
/// tombstone is keyed on, in the SAME transaction.
const DELETE_STAMP_SQL: &str = "UPDATE memory_records
        SET deleted_at = $3
      WHERE project_id = $1
        AND record_id = $2
        AND deleted_at IS NULL
      RETURNING content_key";

/// The tombstone half of the delete: keyed by `(project_id, content_key)` so the
/// SAME content cannot be re-inserted by a re-projection (AC-3). First-stamp wins.
const TOMBSTONE_SQL: &str = "INSERT INTO memory_tombstones (project_id, content_key, deleted_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (project_id, content_key) DO NOTHING";

/// The tombstone GATE the writer consults (AC-3, Spec #3142 round 2): the subset
/// of the candidate `(project_id, content_key)` pairs that already carry a
/// tombstone.
///
/// One statement for the whole batch — the candidates arrive as two PARALLEL
/// arrays and are joined by `unnest`, so a projection that writes N records is
/// still one round-trip. This is a READ: it never writes, and it never touches
/// `telemetry_*`.
///
/// The gate is keyed on the CONTENT key deliberately. `record_id` carries
/// [`super::memory_projection::PROJECTION_VERSION`] while `content_key` does not,
/// so a version bump mints a new `record_id` for the same content — exactly the
/// resurrection the occurrence-key conflict clause cannot stop.
const TOMBSTONED_KEYS_SQL: &str = "SELECT t.project_id, t.content_key
       FROM memory_tombstones t
       JOIN unnest($1::text[], $2::text[]) AS c(project_id, content_key)
         ON t.project_id = c.project_id
        AND t.content_key = c.content_key";

/// The scope guard every read carries: an `'unscoped'` row is stored but never
/// addressable (AC-4), even if the front-end guard were bypassed.
const READABLE_SCOPE_SQL: &str = "deleted_at IS NULL AND project_id <> 'unscoped'";

/// The trust predicate the retrieval statement carries: an **allowlist** over the
/// two shipped tiers (Spec #3448, ST-2).
///
/// Both tiers are readable on purpose: the writer emits `observation` on three of
/// its four branches (`memory_projection.rs`), so an `authoritative`-only filter
/// would delete most of the corpus. It is an ALLOWLIST and not a denylist, so a
/// future third tier is UNREADABLE until it is named here — fail-closed by
/// construction. [`READABLE_TRUST_TIERS`] is the same set in code, and a unit pin
/// keeps the two identical (they are one rule in two spellings, never two rules).
pub const READABLE_TRUST_SQL: &str = "trust IN ('authoritative','observation')";

/// The readable trust tiers — the SAME set [`READABLE_TRUST_SQL`] spells, so the
/// predicate cannot be widened or narrowed without moving both. Both shipped
/// tiers are readable (see the predicate's own note); the pair is `[_; 2]` so a
/// third tier is a compile error here AND an unreadable value in SQL until named.
pub const READABLE_TRUST_TIERS: [MemoryTrust; 2] =
    [MemoryTrust::Authoritative, MemoryTrust::Observation];

/// The retrieval statement — ONE lexical query over the STORED `tsv`, and the only
/// statement on this store that ranks anything (Spec #3448, ST-2).
///
/// A `static` rather than a `const` because both predicates are SPLICED from their
/// owning consts ([`READABLE_SCOPE_SQL`], [`READABLE_TRUST_SQL`]): the scope rule
/// keeps ONE spelling, so a later change to it cannot leave the search query
/// behind, and the trust predicate is byte-identical to the string its drift pin
/// reads. Only module constants are spliced — every caller value is a bound
/// parameter (`$1` project, `$2` query text, `$3` limit), never interpolated text.
///
/// The order is TOTAL (`rank DESC, created_at DESC, record_id ASC`), which is what
/// makes "same query ⇒ same order" provable at all: `record_id` breaks the last
/// tie. `valid_to` is deliberately NOT filtered — nothing populates it yet, and
/// filtering it would be an inert second dialect of the read rule.
pub static MEMORY_SEARCH_SQL: LazyLock<String> = LazyLock::new(|| {
    format!(
        "WITH q AS (SELECT websearch_to_tsquery('english', $2) AS tsq) \
         SELECT m.record_id, m.kind, m.text, m.source_excerpt, m.source_span_ids, \
                m.trust, m.created_at, \
                ts_rank_cd(m.tsv, q.tsq, 32) AS rank \
           FROM memory_records m, q \
          WHERE m.project_id = $1 \
            AND {READABLE_SCOPE_SQL} \
            AND {READABLE_TRUST_SQL} \
            AND m.tsv @@ q.tsq \
          ORDER BY rank DESC, m.created_at DESC, m.record_id ASC \
          LIMIT $3"
    )
});

/// The freshness token + the live count, in ONE aggregate (Spec #3143 C-7, D-6).
///
/// This is the token the block cache is keyed on: it is read from the database on
/// **every** render, so a delete through ANY path — the store's own
/// [`MemoryStore::delete`], a fixture stamping `deleted_at`, or a future UI path —
/// changes `newest_deleted` (or `live`) and invalidates the very next call with no
/// restart, no flush and no process bounce. It is deliberately DB-derived rather
/// than an in-process counter bumped by the writers, because a counter would be
/// invisible to every delete path that does not go through this module.
///
/// `idx_memory_records_project` covers the `project_id` predicate, so the cost is
/// one cheap aggregate per render.
///
/// A `'unscoped'` (or blank) project id never reaches this statement: the caller
/// ([`MemoryStore::epoch`]) answers with the zero token without touching the
/// engine, exactly like every other read on this store (AC-4).
pub const MEMORY_EPOCH_SQL: &str = "SELECT count(*) AS total, \
     count(*) FILTER (WHERE deleted_at IS NULL) AS live, \
     coalesce(max(created_at), '') AS newest_created, \
     coalesce(max(deleted_at), '') AS newest_deleted, \
     coalesce(max(last_seen_at), '') AS newest_seen \
     FROM memory_records WHERE project_id = $1";

/// The bounded row window the renderer reads (Spec #3143 C-7): tags and bursts
/// come from ONE fetch, newest first.
///
/// `LIMIT $2` is bound to `memory_read::MEMORY_VIEW_ROW_LIMIT`, and the window is
/// scope-filtered exactly like every other read on this store — `deleted_at IS
/// NULL` (AC-4's delete rule) and `project_id <> 'unscoped'` (the inherited
/// refusal, never re-implemented in the renderer). The order is total, so the
/// render is deterministic for identical rows.
pub const MEMORY_VIEW_ROWS_SQL: &str = "SELECT record_id, source_excerpt, text, last_seen_at, created_at \
     FROM memory_records \
     WHERE project_id = $1 \
       AND deleted_at IS NULL \
       AND project_id <> 'unscoped' \
     ORDER BY created_at DESC, record_id ASC \
     LIMIT $2";

/// The freshness token (Spec #3143 D-6) plus the project's live count.
///
/// Equality is the cache's validity test, so the type is `Eq` and every field is
/// derived from the database — never from a clock, a counter or a caller.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct MemoryEpoch {
    /// Every row the project has ever stored, deleted ones included.
    pub total: i64,
    /// The rows a reader may see (`deleted_at IS NULL`).
    pub live: i64,
    /// `max(created_at)` — `''` when the project has no rows.
    pub newest_created: String,
    /// `max(deleted_at)` — `''` until something is deleted.
    pub newest_deleted: String,
    /// `max(last_seen_at)` — `''` when no row carries one.
    pub newest_seen: String,
}

/// One row of the renderer's bounded window (Spec #3143 C-7).
///
/// Deliberately narrower than [`MemoryRecord`]: the block needs a short verbatim
/// excerpt and words to mine tags from, not the whole provenance surface.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MemoryViewRow {
    /// The occurrence key (the window's tie-breaker, ascending).
    pub record_id: String,
    /// The identifier-bearing field — bursts are verbatim prefixes of it.
    pub source_excerpt: String,
    /// The projected episode text (the M1 template's vocabulary is stop-tokened,
    /// so this contributes no tags on its own).
    pub text: String,
    /// The recency key a tag's ranking uses, falling back to `created_at`.
    pub last_seen_at: Option<String>,
    /// When the occurrence was first projected.
    pub created_at: String,
}


/// One row of the retrieval statement (Spec #3448, ST-2) — the STORE-side type.
///
/// No serde: the wire type (`MemoryRecallRow`, camelCase) lives in the sibling
/// `storage/memory_recall.rs` module, so the SQL projection and the IPC contract
/// cannot drift into one another. `record_id` + `created_at` are carried because
/// the statement's total order is built from them (the caller shows provenance,
/// it does not re-sort).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MemorySearchRow {
    /// The occurrence key — the statement's last tie-breaker, ascending.
    pub record_id: String,
    /// The closed kind domain ([`MemoryKind::as_sql`] spelling, parsed back).
    pub kind: MemoryKind,
    /// The projected text the match was made on (`tsv` is generated from it).
    pub text: String,
    /// The identifier-bearing excerpt the writer refused to leave empty.
    pub source_excerpt: String,
    /// The provenance ids, in the stored order.
    pub source_span_ids: Vec<String>,
    /// The trust tier as stored — always inside [`READABLE_TRUST_TIERS`] here.
    pub trust: MemoryTrust,
    /// When the occurrence was first projected (the second tie-breaker).
    pub created_at: String,
}

/// The memory kind domain — 1:1 with the `CHECK (kind IN (...))` on the column.
///
/// This slice writes `Episode` only; `Fact` and `Procedure` exist so the domain is
/// closed and the read-path slice needs no schema change.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MemoryKind {
    /// A durable, de-contextualised assertion.
    Fact,
    /// A record of one session-shaped occurrence (the only kind written here).
    Episode,
    /// A reusable how-to.
    Procedure,
}

impl MemoryKind {
    /// The SQL spelling (the `CHECK` domain values).
    pub fn as_sql(self) -> &'static str {
        match self {
            MemoryKind::Fact => "fact",
            MemoryKind::Episode => "episode",
            MemoryKind::Procedure => "procedure",
        }
    }

    /// Parse the SQL spelling. `None` for anything outside the domain, so a
    /// malformed row surfaces as an error rather than a silently defaulted kind.
    pub fn from_sql(value: &str) -> Option<Self> {
        match value {
            "fact" => Some(MemoryKind::Fact),
            "episode" => Some(MemoryKind::Episode),
            "procedure" => Some(MemoryKind::Procedure),
            _ => None,
        }
    }
}

/// The trust tier assigned at write time — 1:1 with the `CHECK (trust IN (...))`.
///
/// There is no `Unknown`: a tier is decided before INSERT (AC-7), never left NULL.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MemoryTrust {
    /// User-stated or deterministically derived from the session's own facts.
    Authoritative,
    /// Derived from observed-but-untrusted material (an agent reply, raw row JSON).
    Observation,
}

impl MemoryTrust {
    /// The SQL spelling (the `CHECK` domain values).
    pub fn as_sql(self) -> &'static str {
        match self {
            MemoryTrust::Authoritative => "authoritative",
            MemoryTrust::Observation => "observation",
        }
    }

    /// Parse the SQL spelling. `None` outside the domain (never a silent default).
    pub fn from_sql(value: &str) -> Option<Self> {
        match value {
            "authoritative" => Some(MemoryTrust::Authoritative),
            "observation" => Some(MemoryTrust::Observation),
            _ => None,
        }
    }
}

/// One durable memory row (does NOT cross IPC in this slice, so no serde rename).
///
/// `created_at` / `last_seen_at` / `valid_from` / `valid_to` / `deleted_at` /
/// `source_evicted_at` are RFC 3339 TEXT stamps, matching the rest of the store.
/// `distilled_text` / `embedding` / `embedding_model` are carried now and left
/// unpopulated; nothing fills them yet. #3448 adds no row migration — its only
/// schema statement is the idempotent additive GIN index over `tsv`.
#[derive(Clone, Debug, PartialEq)]
pub struct MemoryRecord {
    pub record_id: String,
    pub content_key: String,
    pub project_id: String,
    pub kind: MemoryKind,
    pub text: String,
    pub source_excerpt: String,
    pub source_span_ids: Vec<String>,
    pub scope_session_id: Option<String>,
    pub trust: MemoryTrust,
    pub confidence: Option<f64>,
    pub importance: Option<f64>,
    pub reinforcement_count: i64,
    pub start_time_ns: Option<i64>,
    pub created_at: String,
    pub last_seen_at: Option<String>,
    pub valid_from: Option<String>,
    pub valid_to: Option<String>,
    pub deleted_at: Option<String>,
    pub source_evicted_at: Option<String>,
    pub distilled_text: Option<String>,
    pub embedding: Option<Vec<u8>>,
    pub embedding_model: Option<String>,
}

/// Whether a project id is a **dead end** for reads: the literal `'unscoped'`, or a
/// blank/whitespace-only id (which resolves to `'unscoped'` upstream). Such a row is
/// stored and retained, but no read helper will ever return it (AC-4).
pub fn is_unreadable_scope(project_id: &str) -> bool {
    let trimmed = project_id.trim();
    trimmed.is_empty() || trimmed == UNSCOPED_PROJECT_ID
}

/// The tombstone skip rule, kept PURE so the AC-3 decision is unit-testable with
/// no cluster (Spec #3142 round 2, F-1).
///
/// A record survives iff its `(project_id, content_key)` pair is NOT in
/// `tombstoned`. The pair — never the `record_id` — is what the tombstone is
/// keyed on, so a candidate with a DIFFERENT `record_id` and the same content key
/// is dropped (the `PROJECTION_VERSION`-bump resurrection), while the same
/// content key under a DIFFERENT project is kept (the key is the pair).
fn without_tombstoned<'a>(
    records: &'a [MemoryRecord],
    tombstoned: &std::collections::HashSet<(String, String)>,
) -> Vec<&'a MemoryRecord> {
    records
        .iter()
        .filter(|record| {
            !tombstoned.contains(&(record.project_id.clone(), record.content_key.clone()))
        })
        .collect()
}

/// The durable memory store, a sibling of `SpanStore` on the shared engine handle.
pub struct MemoryStore {
    engine: Arc<EngineHandle>,
}

impl MemoryStore {
    /// Wrap the shared engine handle. The store never opens its own connection.
    pub fn open(engine: Arc<EngineHandle>) -> Result<Self> {
        Ok(MemoryStore { engine })
    }

    /// Create the `memory_records` + `memory_tombstones` tables and indexes
    /// (idempotent). Runs the SAME [`PG_MEMORY_DDL`] the startup initializer runs —
    /// no second DDL source.
    pub async fn ensure_schema(&self) -> Result<()> {
        let active = self.engine.engine_or_err()?;
        let StoreEngine::Postgres(pg) = active.as_ref();
        sqlx::raw_sql(PG_MEMORY_DDL).execute(&pg.pool).await?;
        Ok(())
    }

    /// Insert records, idempotent on `(project_id, record_id)`. Returns the number
    /// of rows actually inserted — a re-projection of the same occurrence
    /// contributes 0 and mutates nothing (AC-2).
    ///
    /// ## The tombstone gate (AC-3)
    ///
    /// Before the insert loop, the batch's `(project_id, content_key)` pairs are
    /// read against `memory_tombstones` ([`Self::tombstoned_keys`]) and every
    /// candidate whose pair is tombstoned is DROPPED ([`without_tombstoned`]). A
    /// skipped batch therefore returns `Ok(0)` — the count keeps its meaning
    /// ("rows actually inserted"), so a fully-skipped projection reads exactly
    /// like a duplicate occurrence and no caller changes. A skip is never an
    /// error: it is logged ONCE per batch at `debug` with the rule name and a
    /// COUNT only (a `content_key` is a content fingerprint and is never logged).
    pub async fn insert_records(&self, records: &[MemoryRecord]) -> Result<usize> {
        if records.is_empty() {
            return Ok(0);
        }
        let active = self.engine.engine_or_err()?;
        let StoreEngine::Postgres(pg) = active.as_ref();

        // AC-3: never re-insert tombstoned content, whatever its `record_id`.
        let candidates: Vec<(String, String)> = records
            .iter()
            .map(|record| (record.project_id.clone(), record.content_key.clone()))
            .collect();
        let tombstoned = self.tombstoned_keys(&candidates).await?;
        let survivors = without_tombstoned(records, &tombstoned);
        let skipped = records.len() - survivors.len();
        if skipped > 0 {
            tracing::debug!(
                target: "fredo::storage",
                rule = "memory.tombstoned_content_key",
                skipped,
                "skipping memory records whose (project_id, content_key) is tombstoned"
            );
        }

        let mut inserted = 0usize;
        for record in survivors {
            // `reinforcement_count` is INTEGER (the DDL's own type), so the i64
            // field is clamped before the narrowing cast — never a silent wrap.
            let reinforcement_count =
                record.reinforcement_count.clamp(0, i64::from(i32::MAX)) as i32;
            inserted += sqlx::query(INSERT_SQL)
                .bind(&record.record_id)
                .bind(&record.content_key)
                .bind(&record.project_id)
                .bind(record.kind.as_sql())
                .bind(&record.text)
                .bind(&record.source_excerpt)
                .bind(record.source_span_ids.as_slice())
                .bind(&record.scope_session_id)
                .bind(record.trust.as_sql())
                .bind(record.confidence)
                .bind(record.importance)
                .bind(reinforcement_count)
                .bind(record.start_time_ns)
                .bind(&record.created_at)
                .bind(&record.last_seen_at)
                .bind(&record.valid_from)
                .bind(&record.valid_to)
                .bind(&record.deleted_at)
                .bind(&record.source_evicted_at)
                .bind(&record.distilled_text)
                .bind(record.embedding.as_deref())
                .bind(&record.embedding_model)
                .execute(&pg.pool)
                .await?
                .rows_affected() as usize;
        }
        Ok(inserted)
    }

    /// Which of `candidates` already carry a `(project_id, content_key)`
    /// tombstone — the AC-3 gate's ONE batched read.
    ///
    /// Empty input returns an empty set **without touching the engine** (the same
    /// rule `insert_records(&[])` follows), and the read runs inside
    /// [`begin_read_only`] like every other read on this store. One statement for
    /// the whole batch: the pairs travel as two parallel arrays and are joined by
    /// `unnest` ([`TOMBSTONED_KEYS_SQL`]).
    pub async fn tombstoned_keys(
        &self,
        candidates: &[(String, String)],
    ) -> Result<std::collections::HashSet<(String, String)>> {
        if candidates.is_empty() {
            return Ok(std::collections::HashSet::new());
        }
        let active = self.engine.engine_or_err()?;
        let StoreEngine::Postgres(pg) = active.as_ref();
        let projects: Vec<String> = candidates
            .iter()
            .map(|(project_id, _)| project_id.clone())
            .collect();
        let content_keys: Vec<String> = candidates
            .iter()
            .map(|(_, content_key)| content_key.clone())
            .collect();

        let mut tx = begin_read_only(&pg.pool).await?;
        let rows: Vec<(String, String)> = sqlx::query_as(TOMBSTONED_KEYS_SQL)
            .bind(&projects)
            .bind(&content_keys)
            .fetch_all(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok(rows.into_iter().collect())
    }

    /// Delete one record: stamp `deleted_at` AND write its
    /// `(project_id, content_key)` tombstone in **ONE transaction** (AC-3).
    ///
    /// Returns `true` when a live record was stamped, `false` when there was nothing
    /// live to delete (already deleted, or absent) — in which case no tombstone is
    /// written, because the first delete already wrote its own.
    pub async fn delete(&self, project_id: &str, record_id: &str) -> Result<bool> {
        let active = self.engine.engine_or_err()?;
        let StoreEngine::Postgres(pg) = active.as_ref();
        let deleted_at = chrono::Utc::now().to_rfc3339();

        let mut tx = pg.pool.begin().await?;
        let content_key: Option<String> = sqlx::query_scalar(DELETE_STAMP_SQL)
            .bind(project_id)
            .bind(record_id)
            .bind(&deleted_at)
            .fetch_optional(&mut *tx)
            .await?;
        let Some(content_key) = content_key else {
            // Nothing live: commit the (empty) transaction so the connection is
            // released cleanly, and report the no-op honestly.
            tx.commit().await?;
            return Ok(false);
        };
        sqlx::query(TOMBSTONE_SQL)
            .bind(project_id)
            .bind(&content_key)
            .bind(&deleted_at)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok(true)
    }

    /// Read every live record of one project, inside `begin_read_only`.
    ///
    /// An `'unscoped'` (or blank) project id returns **zero rows** without touching
    /// the engine (AC-4). Deleted records are absent (AC-3).
    pub async fn read_records(&self, project_id: &str) -> Result<Vec<MemoryRecord>> {
        if is_unreadable_scope(project_id) {
            tracing::debug!(
                target: "fredo::storage",
                rule = "memory.unreadable_scope",
                "refusing a memory read for an unreadable project scope"
            );
            return Ok(Vec::new());
        }
        let active = self.engine.engine_or_err()?;
        let StoreEngine::Postgres(pg) = active.as_ref();

        let mut tx = begin_read_only(&pg.pool).await?;
        let sql = format!(
            "SELECT {MEMORY_COLUMNS} FROM memory_records WHERE project_id = $1 AND {READABLE_SCOPE_SQL} \
             ORDER BY created_at ASC, record_id ASC"
        );
        let rows = sqlx::query(&sql)
            .bind(project_id)
            .fetch_all(&mut *tx)
            .await?;
        tx.commit().await?;

        rows.iter().map(memory_from_pg_row).collect()
    }

    /// Read one live record of one project, inside `begin_read_only`.
    ///
    /// Same scope rule as [`Self::read_records`]: an `'unscoped'` project id is a
    /// dead end (AC-4), and a deleted record is absent (AC-3).
    pub async fn read_record(
        &self,
        project_id: &str,
        record_id: &str,
    ) -> Result<Option<MemoryRecord>> {
        if is_unreadable_scope(project_id) {
            tracing::debug!(
                target: "fredo::storage",
                rule = "memory.unreadable_scope",
                "refusing a memory read for an unreadable project scope"
            );
            return Ok(None);
        }
        let active = self.engine.engine_or_err()?;
        let StoreEngine::Postgres(pg) = active.as_ref();

        let mut tx = begin_read_only(&pg.pool).await?;
        let sql = format!(
            "SELECT {MEMORY_COLUMNS} FROM memory_records \
             WHERE project_id = $1 AND record_id = $2 AND {READABLE_SCOPE_SQL}"
        );
        let row = sqlx::query(&sql)
            .bind(project_id)
            .bind(record_id)
            .fetch_optional(&mut *tx)
            .await?;
        tx.commit().await?;

        row.as_ref().map(memory_from_pg_row).transpose()
    }

    /// The freshness token + the live count for one project (Spec #3143 D-6).
    ///
    /// Read inside `begin_read_only` like every other read on this store, and an
    /// `'unscoped'` (or blank) project id is a dead end that answers with the
    /// zero token **without touching the engine** — the same rule as
    /// [`Self::read_records`], so the renderer never needs a second scope check.
    pub async fn epoch(&self, project_id: &str) -> Result<MemoryEpoch> {
        if is_unreadable_scope(project_id) {
            tracing::debug!(
                target: "fredo::storage",
                rule = "memory.unreadable_scope",
                "refusing a memory epoch read for an unreadable project scope"
            );
            return Ok(MemoryEpoch::default());
        }
        let active = self.engine.engine_or_err()?;
        let StoreEngine::Postgres(pg) = active.as_ref();

        let mut tx = begin_read_only(&pg.pool).await?;
        let row = sqlx::query(MEMORY_EPOCH_SQL)
            .bind(project_id)
            .fetch_one(&mut *tx)
            .await?;
        tx.commit().await?;

        use sqlx::Row as _;
        Ok(MemoryEpoch {
            total: row.try_get("total")?,
            live: row.try_get("live")?,
            newest_created: row.try_get("newest_created")?,
            newest_deleted: row.try_get("newest_deleted")?,
            newest_seen: row.try_get("newest_seen")?,
        })
    }

    /// The bounded row window the renderer reads (Spec #3143 C-7), inside
    /// `begin_read_only`.
    ///
    /// Same scope rule as every other read: an `'unscoped'` (or blank) project id
    /// returns **zero rows** without touching the engine, and deleted records are
    /// absent. `limit` is the caller's bound
    /// (`memory_read::MEMORY_VIEW_ROW_LIMIT`); the statement's `$2`.
    pub async fn view_rows(&self, project_id: &str, limit: i64) -> Result<Vec<MemoryViewRow>> {
        if is_unreadable_scope(project_id) {
            tracing::debug!(
                target: "fredo::storage",
                rule = "memory.unreadable_scope",
                "refusing a memory view read for an unreadable project scope"
            );
            return Ok(Vec::new());
        }
        let active = self.engine.engine_or_err()?;
        let StoreEngine::Postgres(pg) = active.as_ref();

        let mut tx = begin_read_only(&pg.pool).await?;
        let rows = sqlx::query(MEMORY_VIEW_ROWS_SQL)
            .bind(project_id)
            .bind(limit)
            .fetch_all(&mut *tx)
            .await?;
        tx.commit().await?;

        rows.iter().map(memory_view_row_from_pg_row).collect()
    }

    /// The retrieval read (Spec #3448, ST-2): the project's rows that MATCH
    /// `query`, best-ranked first, bounded by `limit`.
    ///
    /// Three rules, in this order, and none of them is negotiable:
    ///
    /// 1. **An unreadable scope is a dead end** — the literal `'unscoped'` (or a
    ///    blank project id) answers **zero rows without touching the engine**, the
    ///    same guard every other read on this store runs first (AC-4 / R-1.4).
    /// 2. **A blank query cannot match anything** — it carries no lexeme, so it
    ///    answers zero rows without a round trip. (A query of stop words only is
    ///    NOT blank: it reaches the statement, whose `websearch_to_tsquery` yields
    ///    an empty tsquery, and `@@` is then false for every row — an honest
    ///    empty.)
    /// 3. **The read runs inside [`begin_read_only`]**, like every other read
    ///    here. There is no write path in this function and none in this module's
    ///    retrieval surface: no `INSERT`, no `UPDATE`, no `DELETE`.
    ///
    /// `limit` is the caller's bound (the statement's `$3`) — the recall surface
    /// clamps it before the call; this helper never silently substitutes one.
    pub async fn search(
        &self,
        project_id: &str,
        query: &str,
        limit: u32,
    ) -> Result<Vec<MemorySearchRow>> {
        if is_unreadable_scope(project_id) {
            tracing::debug!(
                target: "fredo::storage",
                rule = "memory.unreadable_scope",
                "refusing a memory search for an unreadable project scope"
            );
            return Ok(Vec::new());
        }
        if query.trim().is_empty() {
            tracing::debug!(
                target: "fredo::storage",
                rule = "memory.blank_query",
                "a blank memory query carries no lexeme: answering with no rows"
            );
            return Ok(Vec::new());
        }
        let active = self.engine.engine_or_err()?;
        let StoreEngine::Postgres(pg) = active.as_ref();

        let mut tx = begin_read_only(&pg.pool).await?;
        // `limit` is u32 and the column bound is signed; the widening is lossless,
        // so it is a `From`, never an `as` cast.
        let rows = sqlx::query(MEMORY_SEARCH_SQL.as_str())
            .bind(project_id)
            .bind(query)
            .bind(i64::from(limit))
            .fetch_all(&mut *tx)
            .await?;
        tx.commit().await?;

        rows.iter().map(memory_search_row_from_pg_row).collect()
    }
}

/// Map one retrieval row (the [`MEMORY_SEARCH_SQL`] projection order, `0..=6`).
///
/// A value outside the `kind` / `trust` domain is an ERROR, never a defaulted
/// variant — the same rule [`memory_from_pg_row`] follows. The statement's
/// `rank` column (index 7) is the ORDER key and is deliberately not carried: the
/// reply exposes an order, never a score a reader could mistake for a threshold.
fn memory_search_row_from_pg_row(row: &sqlx::postgres::PgRow) -> Result<MemorySearchRow> {
    use sqlx::Row as _;

    let kind: String = row.try_get(1)?;
    let trust: String = row.try_get(5)?;
    Ok(MemorySearchRow {
        record_id: row.try_get(0)?,
        kind: MemoryKind::from_sql(&kind)
            .ok_or_else(|| anyhow::anyhow!("[memory] unknown kind {kind:?}"))?,
        text: row.try_get(2)?,
        source_excerpt: row.try_get(3)?,
        source_span_ids: row.try_get(4)?,
        trust: MemoryTrust::from_sql(&trust)
            .ok_or_else(|| anyhow::anyhow!("[memory] unknown trust tier {trust:?}"))?,
        created_at: row.try_get(6)?,
    })
}

/// Map one window row (the [`MEMORY_VIEW_ROWS_SQL`] projection order) — the
/// renderer's narrow view of a memory.
fn memory_view_row_from_pg_row(row: &sqlx::postgres::PgRow) -> Result<MemoryViewRow> {
    use sqlx::Row as _;

    Ok(MemoryViewRow {
        record_id: row.try_get(0)?,
        source_excerpt: row.try_get(1)?,
        text: row.try_get(2)?,
        last_seen_at: row.try_get(3)?,
        created_at: row.try_get(4)?,
    })
}


/// Map one `memory_records` row (the [`MEMORY_COLUMNS`] projection order).
///
/// A value outside the `kind` / `trust` domain is an ERROR, never a defaulted
/// variant: a malformed row must surface, not be quietly reclassified.
fn memory_from_pg_row(row: &sqlx::postgres::PgRow) -> Result<MemoryRecord> {
    use sqlx::Row as _;

    let kind: String = row.try_get(3)?;
    let trust: String = row.try_get(8)?;
    Ok(MemoryRecord {
        record_id: row.try_get(0)?,
        content_key: row.try_get(1)?,
        project_id: row.try_get(2)?,
        kind: MemoryKind::from_sql(&kind)
            .ok_or_else(|| anyhow::anyhow!("[memory] unknown kind {kind:?}"))?,
        text: row.try_get(4)?,
        source_excerpt: row.try_get(5)?,
        source_span_ids: row.try_get(6)?,
        scope_session_id: row.try_get(7)?,
        trust: MemoryTrust::from_sql(&trust)
            .ok_or_else(|| anyhow::anyhow!("[memory] unknown trust tier {trust:?}"))?,
        confidence: row.try_get(9)?,
        importance: row.try_get(10)?,
        reinforcement_count: i64::from(row.try_get::<i32, _>(11)?),
        start_time_ns: row.try_get(12)?,
        created_at: row.try_get(13)?,
        last_seen_at: row.try_get(14)?,
        valid_from: row.try_get(15)?,
        valid_to: row.try_get(16)?,
        deleted_at: row.try_get(17)?,
        source_evicted_at: row.try_get(18)?,
        distilled_text: row.try_get(19)?,
        embedding: row.try_get(20)?,
        embedding_model: row.try_get(21)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record(project_id: &str) -> MemoryRecord {
        MemoryRecord {
            record_id: format!("{project_id}:episode:s1"),
            content_key: format!("{project_id}:s1"),
            project_id: project_id.to_string(),
            kind: MemoryKind::Episode,
            text: "one deterministic episode".to_string(),
            source_excerpt: "the user's own words".to_string(),
            source_span_ids: vec!["span-a".to_string()],
            scope_session_id: Some("s1".to_string()),
            trust: MemoryTrust::Authoritative,
            confidence: None,
            importance: None,
            reinforcement_count: 0,
            start_time_ns: None,
            created_at: "2026-12-13T00:00:00Z".to_string(),
            last_seen_at: None,
            valid_from: None,
            valid_to: None,
            deleted_at: None,
            source_evicted_at: None,
            distilled_text: None,
            embedding: None,
            embedding_model: None,
        }
    }

    // -- The closed domains -----------------------------------------------------

    #[test]
    fn kind_and_trust_round_trip_and_reject_unknown_values() {
        for kind in [MemoryKind::Fact, MemoryKind::Episode, MemoryKind::Procedure] {
            assert_eq!(MemoryKind::from_sql(kind.as_sql()), Some(kind));
        }
        assert_eq!(MemoryKind::from_sql("unknown"), None);
        assert_eq!(MemoryKind::from_sql(""), None);

        for trust in [MemoryTrust::Authoritative, MemoryTrust::Observation] {
            assert_eq!(MemoryTrust::from_sql(trust.as_sql()), Some(trust));
        }
        // 'unknown' is NOT a declarable tier — it must never parse.
        assert_eq!(MemoryTrust::from_sql("unknown"), None);
    }

    // -- AC-4: unscoped is a dead end -------------------------------------------

    #[test]
    fn unscoped_and_blank_scopes_are_unreadable() {
        assert!(is_unreadable_scope(UNSCOPED_PROJECT_ID));
        assert!(is_unreadable_scope(""), "a blank project id resolves to unscoped");
        assert!(is_unreadable_scope("   "), "a whitespace project id is blank");
        assert!(!is_unreadable_scope("proj-a"));
        assert!(!is_unreadable_scope("Unscoped"), "the sentinel is exact, not a case-fold");
    }

    #[tokio::test]
    async fn an_unscoped_read_is_empty_even_with_no_engine_installed() {
        // AC-4's second clause: the guard runs BEFORE the engine is touched, so a
        // query for the literal 'unscoped' returns nothing even while the pool is
        // pending — it can never fall through to a real read.
        let engine = EngineHandle::new_pending();
        let store = MemoryStore::open(engine).expect("open");
        assert!(store.read_records(UNSCOPED_PROJECT_ID).await.unwrap().is_empty());
        assert!(store
            .read_record(UNSCOPED_PROJECT_ID, "any")
            .await
            .unwrap()
            .is_none());
        assert!(store.read_records("  ").await.unwrap().is_empty());
    }

    // -- AC-10: a sibling store on the shared handle, failing closed -------------

    #[tokio::test]
    async fn the_store_fails_closed_without_an_installed_pool() {
        // No private connection and no fallback data plane: every engine-backed op
        // reports the structured fail-closed error while the handle is Pending.
        let store = MemoryStore::open(EngineHandle::new_pending()).expect("open");
        assert!(store.ensure_schema().await.is_err());
        assert!(store.insert_records(&[record("proj-a")]).await.is_err());
        assert!(
            store
                .tombstoned_keys(&[("proj-a".to_string(), "proj-a:s1".to_string())])
                .await
                .is_err(),
            "the tombstone gate's read fails closed too"
        );
        assert!(store.delete("proj-a", "rec").await.is_err());
        assert!(store.read_records("proj-a").await.is_err());
        assert!(store.read_record("proj-a", "rec").await.is_err());
    }

    #[tokio::test]
    async fn inserting_nothing_is_a_no_op_without_touching_the_engine() {
        let store = MemoryStore::open(EngineHandle::new_pending()).expect("open");
        assert_eq!(store.insert_records(&[]).await.unwrap(), 0);
    }

    // -- The statements the contracts live in -----------------------------------
    //
    // These are the failable controls: delete the predicate or the conflict clause
    // and the corresponding test reddens. They pin BEHAVIOUR that a live-PG leg
    // (the QA AC-1..AC-4 rows) then proves end to end.

    #[test]
    fn insert_is_idempotent_on_the_occurrence_key() {
        assert!(
            INSERT_SQL.contains("ON CONFLICT (project_id, record_id) DO NOTHING"),
            "a re-projection must be ignored, never overwrite (AC-2)"
        );
        assert!(!INSERT_SQL.contains("DO UPDATE"), "never mutate an existing record");
        // `tsv` is generated from `text`; writing it would be a runtime error.
        assert!(!INSERT_SQL.contains("tsv"));
    }

    #[test]
    fn every_read_excludes_deleted_and_unscoped_rows() {
        assert!(MEMORY_COLUMNS.contains("record_id"));
        assert!(
            !MEMORY_COLUMNS.contains("tsv"),
            "the generated column is never read"
        );
        assert!(
            READABLE_SCOPE_SQL.contains("deleted_at IS NULL"),
            "a deleted record must be absent from every read (AC-3)"
        );
        assert!(
            READABLE_SCOPE_SQL.contains("project_id <> 'unscoped'"),
            "an unscoped row must be unreachable even when queried literally (AC-4)"
        );
    }

    // -- Spec #3143 C-7: the renderer's two reads -------------------------------

    #[test]
    fn the_freshness_token_carries_both_deletes_and_the_newest_stamps() {
        // The token MUST include `max(deleted_at)`, or a fixture's `deleted_at`
        // stamp could not invalidate the cache (D-6 / R-4.1).
        assert!(MEMORY_EPOCH_SQL.contains("count(*) AS total"));
        assert!(MEMORY_EPOCH_SQL.contains("count(*) FILTER (WHERE deleted_at IS NULL) AS live"));
        assert!(MEMORY_EPOCH_SQL.contains("max(created_at)"));
        assert!(MEMORY_EPOCH_SQL.contains("max(deleted_at)"));
        assert!(MEMORY_EPOCH_SQL.contains("max(last_seen_at)"));
        assert!(MEMORY_EPOCH_SQL.contains("WHERE project_id = $1"));
        assert!(
            !MEMORY_EPOCH_SQL.contains("memory_tombstones"),
            "the token is an aggregate over the records, not a join"
        );
    }

    #[test]
    fn the_view_window_is_bounded_scope_filtered_and_ordered() {
        // Every filter is spelled verbatim so a driven window and this text
        // cannot drift apart (F-27).
        assert!(MEMORY_VIEW_ROWS_SQL.contains("project_id = $1"));
        assert!(MEMORY_VIEW_ROWS_SQL.contains("deleted_at IS NULL"));
        assert!(MEMORY_VIEW_ROWS_SQL.contains("project_id <> 'unscoped'"));
        assert!(MEMORY_VIEW_ROWS_SQL.contains("ORDER BY created_at DESC, record_id ASC"));
        assert!(
            MEMORY_VIEW_ROWS_SQL.contains("LIMIT $2"),
            "the row bound is the caller's, never a hardcoded number"
        );
        assert!(!MEMORY_VIEW_ROWS_SQL.contains("tsv"));
    }

    #[test]
    fn both_renderer_reads_are_selects() {
        for statement in [MEMORY_EPOCH_SQL, MEMORY_VIEW_ROWS_SQL] {
            let upper = statement.to_uppercase();
            assert!(
                upper.starts_with("SELECT"),
                "a renderer read is a SELECT: {statement}"
            );
            // Word-boundary verbs: the column `deleted_at` must not read as a write.
            for verb in ["INSERT ", "UPDATE ", "DELETE FROM"] {
                assert!(
                    !upper.contains(verb),
                    "a renderer read is a SELECT, never a write: found {verb}"
                );
            }
        }
    }

    #[test]
    fn delete_stamps_and_tombstones_on_the_content_key() {
        assert!(DELETE_STAMP_SQL.contains("SET deleted_at = $3"));
        assert!(
            DELETE_STAMP_SQL.contains("AND deleted_at IS NULL"),
            "the stamp is a one-way transition, never re-applied"
        );
        assert!(
            DELETE_STAMP_SQL.contains("RETURNING content_key"),
            "the tombstone is keyed on the record's own content key"
        );
        assert!(TOMBSTONE_SQL.contains("INSERT INTO memory_tombstones"));
        assert!(TOMBSTONE_SQL.contains("(project_id, content_key, deleted_at)"));
        assert!(TOMBSTONE_SQL.contains("ON CONFLICT (project_id, content_key) DO NOTHING"));
    }

    // -- AC-3 round 2: the tombstone GATE (F-1) ---------------------------------

    /// The pure skip rule, red-then-green: a tombstoned CONTENT key drops a record
    /// whatever its `record_id` (the version-bump resurrection shape), keeps the
    /// same content key under a DIFFERENT project (the key is the pair), and keeps
    /// an untombstoned record. (Failable control: key the rule on `record_id`
    /// instead of the pair and the first assertion reddens.)
    #[test]
    fn a_tombstoned_content_key_is_skipped_under_any_record_id() {
        let original = record("proj-a");
        let mut version_bump = record("proj-a");
        version_bump.record_id = format!("{}:v2", original.record_id);
        // The resurrection shape: the SAME content key, a NEW occurrence key.
        assert_eq!(version_bump.content_key, original.content_key);
        assert_ne!(version_bump.record_id, original.record_id);

        let mut other_project = record("proj-b");
        other_project.content_key = original.content_key.clone();

        let mut untombstoned = record("proj-a");
        untombstoned.record_id = "proj-a:episode:s2".to_string();
        untombstoned.content_key = "proj-a:s2".to_string();

        let mut tombstoned = std::collections::HashSet::new();
        tombstoned.insert((original.project_id.clone(), original.content_key.clone()));

        let batch = [
            original.clone(),
            version_bump.clone(),
            other_project.clone(),
            untombstoned.clone(),
        ];
        let survivors = without_tombstoned(&batch, &tombstoned);
        let ids: Vec<&str> = survivors
            .iter()
            .map(|record| record.record_id.as_str())
            .collect();

        assert!(
            !ids.contains(&version_bump.record_id.as_str()),
            "a tombstoned content key must drop a record with a DIFFERENT record id"
        );
        assert!(
            ids.contains(&other_project.record_id.as_str()),
            "the same content key under a DIFFERENT project is a different pair — it survives"
        );
        assert!(
            ids.contains(&untombstoned.record_id.as_str()),
            "an untombstoned record is never dropped"
        );
        assert_eq!(survivors.len(), 2, "exactly the two non-tombstoned pairs survive");

        // Nothing tombstoned ⟹ nothing dropped (the control: the rule is not a
        // blanket refusal of writes).
        assert_eq!(
            without_tombstoned(&batch, &std::collections::HashSet::new()).len(),
            batch.len()
        );
    }

    /// The gate's statement is a READ keyed on the PAIR — never a write, never a
    /// `record_id` match, never a telemetry table.
    #[test]
    fn the_tombstone_read_is_a_select_keyed_on_the_pair() {
        assert!(TOMBSTONED_KEYS_SQL.contains("SELECT t.project_id, t.content_key"));
        assert!(TOMBSTONED_KEYS_SQL.contains("FROM memory_tombstones"));
        assert!(TOMBSTONED_KEYS_SQL.contains("unnest($1::text[], $2::text[])"));
        assert!(
            TOMBSTONED_KEYS_SQL.contains("t.project_id = c.project_id"),
            "the gate binds the project half of the pair"
        );
        assert!(
            TOMBSTONED_KEYS_SQL.contains("t.content_key = c.content_key"),
            "the gate binds the content half of the pair"
        );
        assert!(
            !TOMBSTONED_KEYS_SQL.contains("record_id"),
            "the gate must never key on the occurrence id — that is the resurrection path"
        );
        let upper = TOMBSTONED_KEYS_SQL.to_uppercase();
        for verb in ["INSERT", "UPDATE", "DELETE"] {
            assert!(
                !upper.contains(verb),
                "the gate is a READ, never a write: found {verb}"
            );
        }
    }

    #[tokio::test]
    async fn an_empty_tombstone_probe_touches_no_engine() {
        // The empty batch short-circuits before the engine, exactly like
        // `insert_records(&[])`; a non-empty probe fails closed while pending.
        let store = MemoryStore::open(EngineHandle::new_pending()).expect("open");
        assert!(store.tombstoned_keys(&[]).await.unwrap().is_empty());
        assert!(store
            .tombstoned_keys(&[("proj-a".to_string(), "proj-a:s1".to_string())])
            .await
            .is_err());
    }

    #[test]
    fn the_store_never_touches_the_telemetry_tables() {
        // Non-goal, pinned: MemoryStore owns the memory family only.
        for statement in [
            INSERT_SQL,
            DELETE_STAMP_SQL,
            TOMBSTONE_SQL,
            TOMBSTONED_KEYS_SQL,
            MEMORY_COLUMNS,
            READABLE_SCOPE_SQL,
            PG_MEMORY_DDL,
        ] {
            assert!(!statement.contains("telemetry_spans"), "{statement}");
            assert!(!statement.contains("telemetry_logs"), "{statement}");
            assert!(!statement.contains("telemetry_metrics"), "{statement}");
        }
    }

    // -- Spec #3448 ST-2: the retrieval statement and its trust allowlist -------

    #[test]
    fn the_search_statement_is_one_lexical_ranked_select() {
        // F-58's structural leg: the shape a driven query is judged against, read
        // from the SAME constant the store executes.
        //
        // NOTE for the F-61 census: this file therefore carries TWO occurrences of
        // the rank function's name — the statement's, and this assertion's (F-58
        // requires this pin to name the exact form). The recall PATH holds exactly
        // one rank rule; a count over the file reads 2 by construction.
        let sql = MEMORY_SEARCH_SQL.as_str();

        assert!(
            sql.contains("websearch_to_tsquery('english', $2)"),
            "the query text is a bound parameter parsed by websearch_to_tsquery: {sql}"
        );
        assert!(
            sql.contains("ts_rank_cd(m.tsv, q.tsq, 32)"),
            "the rank is ts_rank_cd over the STORED tsv with the pinned normalisation: {sql}"
        );
        assert!(
            sql.contains("m.tsv @@ q.tsq"),
            "the match is the tsvector operator, so the GIN index serves it: {sql}"
        );
        assert!(
            sql.contains("ORDER BY rank DESC, m.created_at DESC, m.record_id ASC"),
            "the order is TOTAL — record_id breaks the last tie (AC-3's determinism): {sql}"
        );
        assert!(
            sql.contains("LIMIT $3"),
            "the bound is the caller's parameter, never a hardcoded number: {sql}"
        );
        assert!(
            sql.starts_with("WITH q AS (SELECT"),
            "one statement, no second round trip: {sql}"
        );
        // The projection order IS the row mapper's index contract (0..=6), with the
        // order key carried last. Drift here silently mislabels every returned row.
        assert!(
            sql.contains(
                "m.record_id, m.kind, m.text, m.source_excerpt, m.source_span_ids, \
                 m.trust, m.created_at"
            ),
            "the projection order must match memory_search_row_from_pg_row: {sql}"
        );
    }

    #[test]
    fn the_search_statement_splices_the_shipped_scope_rule_and_the_trust_allowlist() {
        let sql = MEMORY_SEARCH_SQL.as_str();

        // AC-1/AC-4: the scope rule is the SHIPPED const, spliced — one spelling,
        // never a second dialect of "which rows are readable".
        assert_eq!(
            sql.matches(READABLE_SCOPE_SQL).count(),
            1,
            "the search query carries the shipped scope predicate exactly once: {sql}"
        );
        // AC-3: the trust predicate is the allowlist const, spliced for the same
        // reason — the drift pin below keeps the const and the tier set identical,
        // and this keeps the query and the const identical.
        assert_eq!(
            sql.matches(READABLE_TRUST_SQL).count(),
            1,
            "the search query carries READABLE_TRUST_SQL exactly once: {sql}"
        );
        // A blank or 'unscoped' caller value is a fast path, but the statement must
        // ALSO stand on its own if a future caller bypasses the guard.
        assert!(
            sql.contains("m.project_id = $1"),
            "the project is the bound scope key: {sql}"
        );
    }

    #[test]
    fn the_readable_trust_allowlist_equals_the_tier_set() {
        // The drift pin (G-512): the SQL predicate and the tier array are ONE rule
        // in two spellings. Widen or narrow either alone and this reddens.
        let joined = READABLE_TRUST_TIERS
            .iter()
            .map(|tier| tier.as_sql())
            .collect::<Vec<_>>()
            .join("','");
        assert_eq!(
            READABLE_TRUST_SQL,
            format!("trust IN ('{joined}')"),
            "the allowlist must be exactly the readable tiers"
        );
        // Both SHIPPED tiers are readable: the writer emits `observation` on three
        // of its four branches, so an authoritative-only filter would empty the
        // corpus (and break AC-2's own ">= 1 returned row").
        assert_eq!(READABLE_TRUST_TIERS.len(), 2);
        assert!(READABLE_TRUST_TIERS.contains(&MemoryTrust::Authoritative));
        assert!(READABLE_TRUST_TIERS.contains(&MemoryTrust::Observation));
        // Where the two consts point in the opposite direction: a value the DDL's
        // CHECK forbids must never parse, so it can never be admitted by the
        // allowlist through a defaulted parse.
        assert_eq!(MemoryTrust::from_sql("quarantined"), None);
        assert!(
            READABLE_TRUST_SQL.contains(" IN ("),
            "the predicate is an ALLOWLIST over the readable tiers"
        );
        assert!(
            !READABLE_TRUST_SQL.contains("NOT IN"),
            "a denylist would admit every future tier by default — fail-closed only"
        );
    }

    #[test]
    fn the_search_statement_is_a_read_with_no_second_rule() {
        let sql = MEMORY_SEARCH_SQL.as_str();
        let upper = sql.to_uppercase();

        // NFR read-only: the retrieval arm never writes.
        for verb in ["INSERT ", "UPDATE ", "DELETE FROM", "CREATE ", "ALTER "] {
            assert!(
                !upper.contains(verb),
                "the retrieval statement is a SELECT, never a write: found {verb}"
            );
        }
        // Exactly ONE arc, no rescue second rank and no trigram operator (R-3.4).
        assert_eq!(
            sql.matches("ts_rank_cd(").count(),
            1,
            "one rank rule, no rescue arc: {sql}"
        );
        assert!(
            !sql.contains('%'),
            "no trigram operator: the primary path never string-similarity ranks: {sql}"
        );
        // `valid_to` is deliberately NOT filtered (nothing populates it yet): it
        // would be an inert second dialect of the read rule.
        assert!(
            !sql.contains("valid_to"),
            "supersession is not filtered on this path: {sql}"
        );
        // The known tables only: the memory family, never telemetry.
        for table in ["telemetry_spans", "telemetry_logs", "telemetry_metrics"] {
            assert!(!sql.contains(table), "the search reads memory_records only");
        }
    }

    #[tokio::test]
    async fn an_unreadable_scope_or_blank_query_never_touches_the_engine() {
        // The two fast paths run BEFORE the engine, exactly like the other reads on
        // this store: with the pool pending, a guarded call succeeds with no rows
        // while an unguarded one fails closed. That asymmetry is the proof the
        // short-circuit is real and not a read that happened to return nothing.
        let store = MemoryStore::open(EngineHandle::new_pending()).expect("open");

        assert!(store
            .search(UNSCOPED_PROJECT_ID, "rtdb ingest classifier", 5)
            .await
            .unwrap()
            .is_empty());
        assert!(store
            .search("   ", "rtdb ingest classifier", 5)
            .await
            .unwrap()
            .is_empty());
        assert!(store.search("proj-a", "", 5).await.unwrap().is_empty());
        assert!(store.search("proj-a", "   ", 5).await.unwrap().is_empty());

        // The control: a real query on a real scope DOES reach the engine, so the
        // pending handle reports the fail-closed error (never an empty success).
        assert!(store
            .search("proj-a", "rtdb ingest classifier", 5)
            .await
            .is_err());
    }
}

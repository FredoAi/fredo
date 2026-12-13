//! Deterministic episode projection for the durable agent-memory family
//! (Spec #3142, ST-4).
//!
//! One completed agent session ⟶ one `kind='episode'` memory row. The projection
//! is a **pure function of its inputs** (the session's rollup group + facts + the
//! session row's `raw_json` + the stored span ids), with exactly one impure input
//! at write time: the `created_at` stamp (which participates in neither the
//! record key nor the episode text). No model, no network, no process, no
//! ranking, no retrieval.
//!
//! ## What each artifact is for
//!
//! - [`record_id_for`] — the **occurrence** key: derived from the project, the
//!   kind, the *session* and [`PROJECTION_VERSION`]. Because the session (not the
//!   spans) is in the material, one episode per session holds by construction and
//!   a later run cannot mint a second row. A re-projection therefore lands on the
//!   store's `ON CONFLICT (project_id, record_id) DO NOTHING` and inserts nothing
//!   (AC-2).
//! - [`content_key_for`] — the **consolidation / tombstone** key: a canonical
//!   (sorted-key, whitespace-free) JSON object over `{object, predicate,
//!   subject}`, so two encodings of the same content agree and a tombstone
//!   survives a re-projection (AC-3).
//! - [`episode_text`] — the fixed template over the rollup FACTS only. Tool-result
//!   body text is not an input, so it can never reach an episode's `text` (AC-7).
//! - [`source_excerpt_of`] — a verbatim prefix of the session's own words, with
//!   the trust tier decided by the branch that produced it (AC-7).
//! - [`secret_gate`] — the pre-INSERT credential gate over BOTH fields; a refusal
//!   is a TYPED value carrying the RULE name and never the matched value (AC-8).
//! - [`source_span_ids_for`] — the provenance array: the backfill's own
//!   `session_id` + `start_time_ns` join, then a session-level span fallback, and
//!   a REFUSAL when neither yields anything (AC-1). A `'{}'` array is never
//!   written: an untraceable memory is worse than a missing one.
//!
//! ## Interface boundary (Orchestrator decision, 2026-12-13)
//!
//! The rollup group is loaded by the caller: [`MemoryProjection::project_session`]
//! **receives** the [`RollupGroup`], its [`SessionRollupFacts`] and the session
//! row's `raw_json`. Nothing here reaches into the projection engine's private
//! group loader, and nothing here is on the ingest hot path — the caller spawns
//! the work and log-and-continues, so a projection failure can never fail a
//! session.
//!
//! Every read/write goes through the ONE shared engine handle: reads inside
//! [`begin_read_only`], the insert through [`MemoryStore`]. No private pool, no
//! second connection, no process.

use std::collections::BTreeMap;

use sha2::{Digest, Sha256};

use crate::infrastructure::application_data::session_rollup::{
    RollupChatRow, RollupGroup, SessionRollupFacts,
};
use crate::infrastructure::rtdb::project::rfc3339_now;
use crate::infrastructure::storage::engine::{begin_read_only, CanonicalReader, EngineHandle};
use crate::infrastructure::storage::memory_project::resolve_project_id;
use crate::infrastructure::storage::memory_store::{
    MemoryKind, MemoryRecord, MemoryStore, MemoryTrust,
};

/// The projection's own version. It participates in [`record_id_for`], so a
/// future change to the episode shape mints new occurrences instead of silently
/// colliding with rows written by an older shape.
pub const PROJECTION_VERSION: &str = "m1.episode.v1";

/// The deterministic bound on the provenance array — no unbounded array ever
/// reaches a row, and the bound is applied in SQL so a re-run is stable.
pub const SOURCE_SPAN_IDS_CAP: usize = 64;

/// The deterministic bound on a `source_excerpt` prefix (characters, never
/// bytes, so a multi-byte character is never split).
pub const EXCERPT_MAX_CHARS: usize = 240;

/// The deterministic bound on the episode name rendered from the rollup facts.
pub const EPISODE_NAME_MAX_CHARS: usize = 120;

/// The unit separator between the components of [`record_id_for`]'s material: a
/// character that cannot occur in a project id, a session id or a version
/// literal, so two different tuples can never hash to the same material.
const KEY_SEPARATOR: char = '\u{1f}';

/// Refusal rule: no span resolves for the session, so the row would carry `'{}'`
/// provenance (AC-1 forbids it).
pub const RULE_NO_SOURCE_SPANS: &str = "provenance.no_source_spans";

/// Refusal rule: a PEM private-key block.
pub const RULE_SECRET_PRIVATE_KEY: &str = "secret.private_key_block";
/// Refusal rule: a provider-shaped `sk-…` API token.
pub const RULE_SECRET_API_TOKEN: &str = "secret.api_token";
/// Refusal rule: an `AKIA…` cloud access-key id.
pub const RULE_SECRET_ACCESS_KEY_ID: &str = "secret.access_key_id";
/// Refusal rule: a `ghp_…` / `github_pat_…` platform token.
pub const RULE_SECRET_PLATFORM_TOKEN: &str = "secret.platform_token";
/// Refusal rule: a long, high-entropy opaque run (the rule that catches a
/// credential no prefix list knows).
pub const RULE_SECRET_HIGH_ENTROPY: &str = "secret.high_entropy_token";

// The credential gate's shape constants.
const API_TOKEN_TAIL_MIN_CHARS: usize = 20;
const ACCESS_KEY_ID_TAIL_MIN_CHARS: usize = 16;
const ENTROPY_RUN_MIN_CHARS: usize = 24;
const ENTROPY_THRESHOLD_BITS_PER_CHAR: f64 = 3.5;

/// A TYPED projection refusal: it carries the RULE that fired and nothing else.
///
/// Deliberately not an `anyhow::anyhow!` string: the caller can
/// `downcast_ref::<ProjectionRefusal>()` and assert on `rule` without matching
/// prose, and a refusal can never leak the matched value (the value is never in
/// the type).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProjectionRefusal {
    /// The rule name that fired (one of the `RULE_*` constants).
    pub rule: &'static str,
}

/// The secret gate's refusal — the same typed value under its binding name.
pub type SecretRefusal = ProjectionRefusal;

impl std::fmt::Display for ProjectionRefusal {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "memory projection refused: rule={}", self.rule)
    }
}

impl std::error::Error for ProjectionRefusal {}

/// Wrap a typed refusal as an `anyhow::Error` WITHOUT flattening it into a
/// string, so the caller can still downcast to [`ProjectionRefusal`].
fn refusal_error(refusal: ProjectionRefusal) -> anyhow::Error {
    anyhow::Error::new(refusal)
}

/// The RULE-only warn line every refusal emits: the rule name, never the content.
fn log_refusal(refusal: ProjectionRefusal, session_id: &str) {
    tracing::warn!(
        target: "fredo::memory::projection",
        rule = refusal.rule,
        session_id,
        "memory projection refused (rule only; the matched value is never logged)"
    );
}

// ── Keys ────────────────────────────────────────────────────────────────────

/// Hex-encode a SHA-256 digest (lowercase, no separator).
fn hex_sha256(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(digest.len() * 2);
    for byte in digest {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

/// The **occurrence** key of one episode: `hex(sha256(project ⟂ kind ⟂ session ⟂
/// PROJECTION_VERSION))`.
///
/// The session — not a span id and not the wall clock — is the material, so the
/// same session projected twice produces the same key on any machine, and "one
/// episode per session" is a property of the key rather than of the caller.
pub fn record_id_for(project_id: &str, kind: MemoryKind, scope_session_id: &str) -> String {
    let material = format!(
        "{project_id}{KEY_SEPARATOR}{}{KEY_SEPARATOR}{scope_session_id}{KEY_SEPARATOR}{PROJECTION_VERSION}",
        kind.as_sql()
    );
    hex_sha256(material.as_bytes())
}

/// The **consolidation** key of one episode: `hex(sha256(jcs({object, predicate,
/// subject})))`.
///
/// Canonical JSON comes from a sorted-key [`BTreeMap`] serialized compactly, so
/// the key is independent of map iteration order, of whitespace and of any
/// insertion order — the tombstone written for this key survives a re-projection
/// on any machine.
pub fn content_key_for(project_id: &str, kind: MemoryKind, scope_session_id: &str) -> String {
    let mut canonical: BTreeMap<&str, &str> = BTreeMap::new();
    canonical.insert("object", scope_session_id);
    canonical.insert("predicate", kind.as_sql());
    canonical.insert("subject", project_id);
    // A `BTreeMap<&str, &str>` serializes infallibly (string keys, string values,
    // no I/O); the empty fallback is unreachable and is only here so the function
    // stays total without an `unwrap`.
    let jcs = serde_json::to_string(&canonical).unwrap_or_default();
    hex_sha256(jcs.as_bytes())
}

// ── Text ────────────────────────────────────────────────────────────────────

/// Render the fixed episode template from the rollup FACTS only.
///
/// The inputs are exactly the documented facts — the derived name, the agent
/// name, the provider token, the visible-turn and user-dispatch counts and the
/// session's start stamp. Nothing else is read, so a tool-result body cannot
/// reach the text (AC-7) and the same facts always render the same bytes (R-6).
pub fn episode_text(facts: &SessionRollupFacts) -> String {
    let name = facts
        .derived_name
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| {
            value
                .chars()
                .take(EPISODE_NAME_MAX_CHARS)
                .collect::<String>()
        })
        .unwrap_or_else(|| "untitled".to_string());
    let agent = facts
        .agent_name
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("unknown")
        .to_string();
    let provider = {
        let token = facts.provider.trim();
        if token.is_empty() {
            "unknown".to_string()
        } else {
            token.to_string()
        }
    };
    let started = match facts.started_at_ns {
        Some(ns) => ns.to_string(),
        None => "unknown".to_string(),
    };
    format!(
        "Agent session \"{name}\" with agent {agent} on provider {provider}: {} visible turn(s), {} user dispatch(es), started_at_ns {started}.",
        facts.visible_turn_count, facts.user_dispatch_count
    )
}

/// The verbatim prefix of `value`, bounded to [`EXCERPT_MAX_CHARS`] CHARACTERS
/// (never a byte slice, so a multi-byte character is never split).
fn excerpt_prefix(value: &str) -> String {
    value.chars().take(EXCERPT_MAX_CHARS).collect()
}

/// `Some(value)` when `value` carries non-whitespace content.
fn non_blank(value: Option<&str>) -> Option<&str> {
    value.filter(|candidate| !candidate.trim().is_empty())
}

/// The group's chat rows in the documented "earliest" order: non-null
/// `startedAtNs` first (ascending), then `correlationId` — the SAME ordering the
/// rollup uses for `derivedName`, so the excerpt and the name agree about which
/// row is first.
fn chats_earliest_first(group: &RollupGroup) -> Vec<&RollupChatRow> {
    let mut chats: Vec<&RollupChatRow> = group.chats.iter().collect();
    chats.sort_by(|a, b| {
        a.started_at_ns
            .is_none()
            .cmp(&b.started_at_ns.is_none())
            .then_with(|| a.started_at_ns.cmp(&b.started_at_ns))
            .then_with(|| a.correlation_id.cmp(&b.correlation_id))
    });
    chats
}

/// The episode's `source_excerpt` and the trust tier its branch decides.
///
/// The branches, in order (R-7, binding):
///
/// 1. the earliest non-blank `user_message` — the user's own words ⟶
///    [`MemoryTrust::Authoritative`];
/// 2. else the earliest non-blank `agent_reply` — observed, not stated ⟶
///    [`MemoryTrust::Observation`];
/// 3. else the verbatim prefix of the session row's `raw_json` ⟶
///    [`MemoryTrust::Observation`];
/// 4. else (a session with no words at all) the rendered episode text ⟶
///    [`MemoryTrust::Observation`]. This last branch exists so the excerpt is
///    NEVER empty: AC-1 requires a non-empty excerpt, and a non-empty excerpt is
///    also what makes the secret gate meaningful on this field.
///
/// Tool-result body text is not in the input set at all — the rollup tool row
/// does not even carry an output column — so it cannot reach the excerpt.
pub fn source_excerpt_of(
    group: &RollupGroup,
    facts: &SessionRollupFacts,
    raw_json: &str,
) -> (String, MemoryTrust) {
    let chats = chats_earliest_first(group);
    if let Some(message) = chats
        .iter()
        .find_map(|chat| non_blank(chat.user_message.as_deref()))
    {
        return (excerpt_prefix(message), MemoryTrust::Authoritative);
    }
    if let Some(reply) = chats
        .iter()
        .find_map(|chat| non_blank(chat.agent_reply.as_deref()))
    {
        return (excerpt_prefix(reply), MemoryTrust::Observation);
    }
    if let Some(raw) = non_blank(Some(raw_json)) {
        return (excerpt_prefix(raw), MemoryTrust::Observation);
    }
    (
        excerpt_prefix(&episode_text(facts)),
        MemoryTrust::Observation,
    )
}

// ── The secret / credential gate ────────────────────────────────────────────

/// True when `candidate` carries a PEM private-key block.
fn has_private_key_block(candidate: &str) -> bool {
    candidate.contains("-----BEGIN") && candidate.contains("PRIVATE KEY-----")
}

/// True when `candidate` carries `prefix` followed by at least `min_tail`
/// consecutive characters accepted by `is_tail_char`.
///
/// A hand-rolled scan rather than a regular expression: the module holds no
/// matcher dependency, and the rule is a small, readable, deterministic
/// predicate.
fn has_prefixed_token(
    candidate: &str,
    prefix: &str,
    min_tail: usize,
    is_tail_char: fn(char) -> bool,
) -> bool {
    let mut from = 0usize;
    while let Some(found) = candidate[from..].find(prefix) {
        let tail_start = from + found + prefix.len();
        let mut tail = 0usize;
        for character in candidate[tail_start..].chars() {
            if !is_tail_char(character) {
                break;
            }
            tail += 1;
            if tail >= min_tail {
                return true;
            }
        }
        from = tail_start;
    }
    false
}

/// The character set of an opaque credential tail.
fn is_token_char(character: char) -> bool {
    character.is_ascii_alphanumeric()
}

/// The character set of a base64 / base64url / hex blob.
fn is_blob_char(character: char) -> bool {
    character.is_ascii_alphanumeric() || matches!(character, '+' | '/' | '=' | '_' | '-')
}

/// Shannon entropy of `run`, in bits per character.
fn shannon_bits_per_char(run: &str) -> f64 {
    let mut counts: BTreeMap<char, usize> = BTreeMap::new();
    let mut total = 0usize;
    for character in run.chars() {
        *counts.entry(character).or_insert(0) += 1;
        total += 1;
    }
    if total == 0 {
        return 0.0;
    }
    let total = total as f64;
    let mut entropy = 0.0f64;
    for count in counts.values() {
        let probability = *count as f64 / total;
        entropy -= probability * probability.log2();
    }
    entropy
}

/// True when `candidate` carries a long, high-entropy opaque run — the rule that
/// catches a credential no prefix list knows about.
fn has_high_entropy_run(candidate: &str) -> bool {
    let mut run = String::new();
    let mut matched = false;
    for character in candidate.chars() {
        if is_blob_char(character) {
            run.push(character);
            continue;
        }
        if qualifies_as_secret_run(&run) {
            matched = true;
            break;
        }
        run.clear();
    }
    matched || qualifies_as_secret_run(&run)
}

/// Whether one opaque run is long AND entropic enough to be treated as a secret.
fn qualifies_as_secret_run(run: &str) -> bool {
    run.chars().count() >= ENTROPY_RUN_MIN_CHARS
        && shannon_bits_per_char(run) >= ENTROPY_THRESHOLD_BITS_PER_CHAR
}

/// The **pre-INSERT** secret / credential gate over one candidate field.
///
/// Rules, in order: a PEM private-key block, an `sk-…` API token, an `AKIA…`
/// access-key id, a `ghp_…` / `github_pat_…` platform token, then the
/// high-entropy opaque-run rule. A refusal names the RULE only —
/// [`ProjectionRefusal`] cannot carry the matched value — and callers log it
/// (never silently).
///
/// Deliberately NOT a keyword filter: the word "password" in an ordinary
/// sentence is benign and must pass (the gate's negative control), while an
/// opaque blob is refused whether or not a keyword precedes it.
pub fn secret_gate(candidate: &str) -> std::result::Result<(), SecretRefusal> {
    if candidate.trim().is_empty() {
        return Ok(());
    }
    if has_private_key_block(candidate) {
        return Err(ProjectionRefusal {
            rule: RULE_SECRET_PRIVATE_KEY,
        });
    }
    if has_prefixed_token(candidate, "sk-", API_TOKEN_TAIL_MIN_CHARS, is_blob_char) {
        return Err(ProjectionRefusal {
            rule: RULE_SECRET_API_TOKEN,
        });
    }
    if has_prefixed_token(
        candidate,
        "AKIA",
        ACCESS_KEY_ID_TAIL_MIN_CHARS,
        is_token_char,
    ) {
        return Err(ProjectionRefusal {
            rule: RULE_SECRET_ACCESS_KEY_ID,
        });
    }
    if has_prefixed_token(candidate, "ghp_", API_TOKEN_TAIL_MIN_CHARS, is_blob_char)
        || has_prefixed_token(
            candidate,
            "github_pat_",
            API_TOKEN_TAIL_MIN_CHARS,
            is_blob_char,
        )
    {
        return Err(ProjectionRefusal {
            rule: RULE_SECRET_PLATFORM_TOKEN,
        });
    }
    if has_high_entropy_run(candidate) {
        return Err(ProjectionRefusal {
            rule: RULE_SECRET_HIGH_ENTROPY,
        });
    }
    Ok(())
}

// ── Span provenance ─────────────────────────────────────────────────────────

/// The provenance JOIN, byte-for-byte the canonical backfill's predicate: each
/// canonical row of the session is matched to the spans that share its
/// `session_id` AND its `start_time_ns`, with the chat arm resolving a re-keyed
/// composite copy to the CHILD's own session (`COALESCE`).
///
/// Dedup (`GROUP BY span_id`) and the order (`MIN(start_time_ns)`, `span_id`) are
/// applied in SQL so the array is byte-identical on a re-run, and the cap is on
/// the select so it is stable under a re-run. Rows with a NULL `started_at_ns`
/// take part in no join — the fallback query below is what covers them.
pub const SOURCE_SPAN_JOIN_SQL: &str = "\
WITH matched AS (
    SELECT s.span_id AS span_id, s.start_time_ns AS start_time_ns
      FROM chat_rows c
      JOIN telemetry_spans s
        ON s.session_id = COALESCE(c.composited_child_session_id, c.session_id)
       AND s.start_time_ns = c.started_at_ns
     WHERE c.session_id = $1
       AND c.started_at_ns IS NOT NULL
    UNION ALL
    SELECT s.span_id, s.start_time_ns
      FROM tool_use_rows c
      JOIN telemetry_spans s
        ON s.session_id = c.session_id
       AND s.start_time_ns = c.started_at_ns
     WHERE c.session_id = $1
       AND c.started_at_ns IS NOT NULL
    UNION ALL
    SELECT s.span_id, s.start_time_ns
      FROM agent_session_rows c
      JOIN telemetry_spans s
        ON s.session_id = c.session_id
       AND s.start_time_ns = c.started_at_ns
     WHERE c.session_id = $1
       AND c.started_at_ns IS NOT NULL
)
SELECT span_id
  FROM matched
 GROUP BY span_id
 ORDER BY MIN(start_time_ns) ASC, span_id ASC
 LIMIT $2";

/// The session-level span fallback: the session's own spans by id alone.
///
/// This leg is load-bearing, not a convenience. A row authored through the IPC
/// funnel carries `started_at_ns = NULL` (the terminal patch sets it to `None`
/// and the merge rule keeps the first value), so it joins to nothing and the
/// fallback is the only thing standing between it and a `'{}'` provenance array.
/// The query is scoped to the PARENT's own `session_id`, so it can never pull a
/// subagent child's spans.
pub const SESSION_SPAN_FALLBACK_SQL: &str = "\
SELECT span_id
  FROM telemetry_spans
 WHERE session_id = $1
 ORDER BY start_time_ns ASC, span_id ASC
 LIMIT $2";

/// Resolve the provenance array from the two read legs — the pure core of
/// [`source_span_ids_for`], so the three-leg provenance contract is unit-testable
/// without a live cluster.
///
/// - The JOINED ids, when present, are the array (they are never replaced by the
///   fallback, and never fabricated).
/// - Otherwise the SESSION-level fallback ids are the array.
/// - Otherwise — no span exists for this session at all — the REFUSAL: a row with
///   `'{}'` provenance is the untraceable memory AC-1 forbids, so the projection
///   declines to write one.
///
/// Order is preserved, `span_id` is deduped (first occurrence wins) and the array
/// is capped at [`SOURCE_SPAN_IDS_CAP`]. A blank id is never emitted.
pub fn finalize_span_ids(
    joined: Vec<String>,
    fallback: Vec<String>,
) -> std::result::Result<Vec<String>, ProjectionRefusal> {
    let source = if joined.is_empty() { fallback } else { joined };
    let mut out: Vec<String> = Vec::new();
    for span_id in source {
        if span_id.trim().is_empty() {
            continue;
        }
        if out.iter().any(|existing| existing == &span_id) {
            continue;
        }
        out.push(span_id);
        if out.len() == SOURCE_SPAN_IDS_CAP {
            break;
        }
    }
    if out.is_empty() {
        return Err(ProjectionRefusal {
            rule: RULE_NO_SOURCE_SPANS,
        });
    }
    Ok(out)
}

/// Read the provenance array for one session on the SHARED pool, inside
/// [`begin_read_only`].
///
/// Two bounded legs in ONE read-only transaction: the backfill's join
/// ([`SOURCE_SPAN_JOIN_SQL`]), then — only when it is empty — the session-level
/// fallback ([`SESSION_SPAN_FALLBACK_SQL`]). Resolution, dedup, cap and the
/// refusal are [`finalize_span_ids`]'s job.
pub async fn source_span_ids_for(
    canonical: &CanonicalReader,
    session_id: &str,
) -> anyhow::Result<Vec<String>> {
    let CanonicalReader::Postgres(pool) = canonical;
    let cap = i64::try_from(SOURCE_SPAN_IDS_CAP).unwrap_or(i64::MAX);
    let mut transaction = begin_read_only(pool).await?;
    let joined: Vec<String> = sqlx::query_scalar(SOURCE_SPAN_JOIN_SQL)
        .bind(session_id)
        .bind(cap)
        .fetch_all(&mut *transaction)
        .await?;
    let fallback: Vec<String> = if joined.is_empty() {
        sqlx::query_scalar(SESSION_SPAN_FALLBACK_SQL)
            .bind(session_id)
            .bind(cap)
            .fetch_all(&mut *transaction)
            .await?
    } else {
        Vec::new()
    };
    transaction.commit().await?;
    Ok(finalize_span_ids(joined, fallback)?)
}

// ── The projection ──────────────────────────────────────────────────────────

/// The deterministic episode writer: it composes one [`MemoryRecord`] from the
/// session's rollup inputs and hands it to [`MemoryStore::insert_records`].
///
/// It owns no connection of its own — both the provenance read and the insert go
/// through the shared [`EngineHandle`].
pub struct MemoryProjection {
    engine: std::sync::Arc<EngineHandle>,
    store: MemoryStore,
}

impl MemoryProjection {
    /// Wrap the shared engine handle (and the memory store that sits on it).
    pub fn open(engine: std::sync::Arc<EngineHandle>) -> anyhow::Result<Self> {
        let store = MemoryStore::open(engine.clone())?;
        Ok(MemoryProjection { engine, store })
    }

    /// The store this projection writes through (read/idempotency callers reuse
    /// the SAME handle rather than opening a second one).
    pub fn store(&self) -> &MemoryStore {
        &self.store
    }

    /// Project one session end into one `kind='episode'` memory row.
    ///
    /// `group` and `facts` are supplied BY THE CALLER (the rollup loader lives in
    /// the projection engine and is not this module's to reach into), and
    /// `raw_json` is the session row's flat attribute payload — the carrier of the
    /// project identity.
    ///
    /// The order is the contract:
    ///
    /// 1. resolve the project scope ([`resolve_project_id`]: id ⟶ directory ⟶
    ///    `'unscoped'`);
    /// 2. render the text and the excerpt (facts + the session's own words only);
    /// 3. run [`secret_gate`] over BOTH fields — **before** anything is written,
    ///    so a matched value is never stored and never redacted-in-place;
    /// 4. resolve the provenance array (and refuse when nothing resolves);
    /// 5. insert through the store, which ignores a duplicate occurrence AND
    ///    skips any record whose `(project_id, content_key)` pair carries a
    ///    tombstone (AC-3). The gate lives at the STORE seam
    ///    ([`MemoryStore::insert_records`]), so it also covers a caller-supplied
    ///    record with a different `record_id`; a fully skipped insert is `Ok(0)`,
    ///    never an error, and this projection adds no code for it.
    ///
    /// A refusal returns a [`ProjectionRefusal`] (downcastable) and logs its rule
    /// once. It is never propagated into a session: the caller spawns this work
    /// and log-and-continues.
    pub async fn project_session(
        &self,
        session_id: &str,
        group: &RollupGroup,
        facts: &SessionRollupFacts,
        raw_json: &str,
    ) -> anyhow::Result<usize> {
        let project_id = resolve_project_id(raw_json);
        let kind = MemoryKind::Episode;
        let text = episode_text(facts);
        let (source_excerpt, trust) = source_excerpt_of(group, facts, raw_json);

        // AC-8: the gate runs over BOTH candidate fields BEFORE the span read and
        // before any INSERT — no row is written and then redacted.
        if let Err(refusal) = secret_gate(&text) {
            log_refusal(refusal, session_id);
            return Err(refusal_error(refusal));
        }
        if let Err(refusal) = secret_gate(&source_excerpt) {
            log_refusal(refusal, session_id);
            return Err(refusal_error(refusal));
        }

        let engine = self.engine.engine_or_err()?;
        let canonical = engine.canonical_reader().ok_or_else(|| {
            anyhow::anyhow!(
                "[memory.projection] no canonical reader: the PostgreSQL pool is not installed"
            )
        })?;
        let source_span_ids = match source_span_ids_for(&canonical, session_id).await {
            Ok(span_ids) => span_ids,
            Err(error) => {
                // A provenance refusal is the projection's OWN typed decision and
                // is logged here, rule only; an engine error is not a refusal and
                // is surfaced as-is. Either way the refusal stays downcastable.
                if let Some(refusal) = error.downcast_ref::<ProjectionRefusal>() {
                    log_refusal(*refusal, session_id);
                }
                return Err(error);
            }
        };

        let record = MemoryRecord {
            record_id: record_id_for(&project_id, kind, session_id),
            content_key: content_key_for(&project_id, kind, session_id),
            project_id,
            kind,
            text,
            source_excerpt,
            source_span_ids,
            scope_session_id: Some(session_id.to_string()),
            trust,
            confidence: None,
            importance: None,
            reinforcement_count: 0,
            start_time_ns: facts.started_at_ns,
            created_at: rfc3339_now(),
            last_seen_at: None,
            valid_from: None,
            valid_to: None,
            deleted_at: None,
            source_evicted_at: None,
            distilled_text: None,
            embedding: None,
            embedding_model: None,
        };

        self.store.insert_records(&[record]).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::application_data::session_rollup::RollupToolRow;
    use crate::infrastructure::storage::memory_store::UNSCOPED_PROJECT_ID;

    // ── The committed fixtures ──────────────────────────────────────────────
    //
    // The plan's path for these is a test-suite resource
    // (`.opencode/tests/agent-memory/fixtures/`), which is NOT this stream's file
    // list. They therefore live HERE, committed in the module that owns the gate,
    // as named constants: a positive fixture per rule plus the benign negative
    // control the gate MUST let through. The verify draft quotes each literal so
    // the QA rows can drive them without importing test-only code.

    /// A provider-shaped `sk-…` API token (positive fixture, `secret.api_token`).
    const FIXTURE_API_TOKEN: &str =
        "please use sk-live4eC39xQ2mZ8pR7tV1yB6nK0aS3dF5h and report back";
    /// An `AKIA…` access-key id (positive fixture, `secret.access_key_id`).
    const FIXTURE_ACCESS_KEY_ID: &str = "the key is AKIAIOSFODNN7EXAMPLE for the bucket";
    /// A PEM private-key block (positive fixture, `secret.private_key_block`).
    const FIXTURE_PRIVATE_KEY: &str = "-----BEGIN RSA PRIVATE KEY-----MIIEowIBAAKCAQEA7";
    /// An opaque high-entropy blob no prefix list knows (positive fixture,
    /// `secret.high_entropy_token`).
    const FIXTURE_OPAQUE_BLOB: &str = "token 9f8Kq2Zx7Lm4Rt1Vb6Ny3Wc0Hj5Pd8Gs2Qa7Ef4Ui9O please";
    /// The benign negative control: it names a secret-bearing WORD and carries no
    /// value — a gate that refuses this is a gate that refuses everything.
    const FIXTURE_BENIGN_CONTROL: &str =
        "The password is stored in the team vault; ask Ana before rotating it.";

    const SESSION: &str = "session-1";
    const PROJECT: &str = "proj-a";

    fn chat_row(
        correlation_id: &str,
        started_at_ns: Option<i64>,
        user_message: Option<&str>,
        agent_reply: Option<&str>,
    ) -> RollupChatRow {
        RollupChatRow {
            correlation_id: correlation_id.to_string(),
            seq: 1,
            started_at_ns,
            updated_at: "2026-12-13T00:00:00Z".to_string(),
            state: "response".to_string(),
            user_message: user_message.map(str::to_string),
            agent_reply: agent_reply.map(str::to_string),
            parent_session_id: None,
            composited_child_session_id: None,
            provider: Some("opencode".to_string()),
        }
    }

    fn sample_facts() -> SessionRollupFacts {
        SessionRollupFacts {
            session_id: SESSION.to_string(),
            chat_row_count: 2,
            non_subagent_chat_row_count: 2,
            visible_turn_count: 2,
            user_dispatch_count: 1,
            started_at_ns: Some(1_700_000_000_000_000_000),
            latest_at: Some("2026-12-13T00:00:00Z".to_string()),
            derived_name: Some("fix the ingest classifier".to_string()),
            agent_name: Some("build".to_string()),
            provider: "opencode".to_string(),
        }
    }

    fn sample_group() -> RollupGroup {
        RollupGroup {
            session_id: SESSION.to_string(),
            chats: vec![chat_row(
                "chat-a",
                Some(1_700_000_000_000_000_000),
                Some("fix the ingest classifier"),
                Some("done"),
            )],
            tools: Vec::new(),
            agents: Vec::new(),
        }
    }

    // ── Key encoding ────────────────────────────────────────────────────────

    /// Known-answer control for the digest encoding: `sha256("abc")`, so a broken
    /// hex encoder cannot pass the key tests by agreeing with itself.
    #[test]
    fn the_digest_is_hex_encoded_lowercase_sha256() {
        assert_eq!(
            hex_sha256(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn the_record_id_material_is_the_documented_tuple() {
        // The material is project ⟂ kind ⟂ session ⟂ PROJECTION_VERSION — the
        // version is IN the key, so a shape change mints new occurrences. (Failable
        // control: drop the version component and this expectation reddens.)
        let material = format!("{PROJECT}\u{1f}episode\u{1f}{SESSION}\u{1f}{PROJECTION_VERSION}");
        assert_eq!(
            record_id_for(PROJECT, MemoryKind::Episode, SESSION),
            hex_sha256(material.as_bytes())
        );
        assert!(material.contains(PROJECTION_VERSION));
        assert_eq!(PROJECTION_VERSION, "m1.episode.v1");
    }

    #[test]
    fn the_content_key_is_the_canonical_sorted_key_object() {
        // Sorted keys, no whitespace: the JCS object over {object, predicate,
        // subject}. (Failable control: an insertion-ordered map reddens this.)
        let expected =
            hex_sha256(br#"{"object":"session-1","predicate":"episode","subject":"proj-a"}"#);
        assert_eq!(
            content_key_for(PROJECT, MemoryKind::Episode, SESSION),
            expected
        );
    }

    #[test]
    fn every_key_component_actually_participates() {
        let base = record_id_for(PROJECT, MemoryKind::Episode, SESSION);
        assert_ne!(base, record_id_for("proj-b", MemoryKind::Episode, SESSION));
        assert_ne!(base, record_id_for(PROJECT, MemoryKind::Fact, SESSION));
        assert_ne!(
            base,
            record_id_for(PROJECT, MemoryKind::Episode, "session-2")
        );

        let base_content = content_key_for(PROJECT, MemoryKind::Episode, SESSION);
        assert_ne!(
            base_content,
            content_key_for("proj-b", MemoryKind::Episode, SESSION)
        );
        assert_ne!(
            base_content,
            content_key_for(PROJECT, MemoryKind::Procedure, SESSION)
        );
        assert_ne!(
            base_content,
            content_key_for(PROJECT, MemoryKind::Episode, "session-2")
        );
        // Two distinct keys with two distinct jobs: occurrence vs consolidation.
        assert_ne!(base, base_content);
    }

    // ── Determinism (R-6 / AC-6) ────────────────────────────────────────────

    #[test]
    fn the_same_inputs_render_byte_identical_outputs_across_calls() {
        let facts = sample_facts();
        let group = sample_group();
        for _ in 0..2 {
            assert_eq!(episode_text(&facts), episode_text(&facts));
            assert_eq!(
                record_id_for(PROJECT, MemoryKind::Episode, SESSION),
                record_id_for(PROJECT, MemoryKind::Episode, SESSION)
            );
            assert_eq!(
                content_key_for(PROJECT, MemoryKind::Episode, SESSION),
                content_key_for(PROJECT, MemoryKind::Episode, SESSION)
            );
            assert_eq!(
                source_excerpt_of(&group, &facts, "{}").0,
                source_excerpt_of(&group, &facts, "{}").0
            );
        }
        // Two independently built but EQUAL inputs agree too — nothing reads an
        // identity, a clock or an iteration order.
        let twin = sample_facts();
        assert_eq!(episode_text(&facts), episode_text(&twin));
        assert_eq!(
            record_id_for(PROJECT, MemoryKind::Episode, SESSION).len(),
            64
        );
    }

    #[test]
    fn the_projection_has_exactly_one_impure_input() {
        // The only non-pure input is the write-time `created_at` stamp; it is not a
        // component of the record key nor of the text, and this pins that it is
        // called from exactly ONE place, so threading it into a key function would
        // redden here.
        let source = production_source();
        assert_eq!(source.matches("rfc3339_now(").count(), 1);
    }

    // ── Text (AC-7: facts only, never a tool body) ──────────────────────────

    #[test]
    fn the_episode_text_is_the_fixed_template_over_the_facts() {
        let text = episode_text(&sample_facts());
        assert_eq!(
            text,
            "Agent session \"fix the ingest classifier\" with agent build on provider \
             opencode: 2 visible turn(s), 1 user dispatch(es), started_at_ns \
             1700000000000000000."
        );
        assert!(!text.trim().is_empty(), "AC-1 requires a non-empty text");
    }

    #[test]
    fn absent_facts_render_deterministic_placeholders_never_a_blank_text() {
        let facts = SessionRollupFacts {
            session_id: SESSION.to_string(),
            chat_row_count: 0,
            non_subagent_chat_row_count: 0,
            visible_turn_count: 0,
            user_dispatch_count: 0,
            started_at_ns: None,
            latest_at: None,
            derived_name: None,
            agent_name: None,
            provider: String::new(),
        };
        let text = episode_text(&facts);
        assert_eq!(text, episode_text(&facts));
        assert!(text.contains("untitled"));
        assert!(text.contains("unknown"));
        assert!(text.contains("started_at_ns unknown"));
        assert!(!text.trim().is_empty());
    }

    #[test]
    fn tool_input_never_reaches_the_text_or_the_excerpt() {
        // AC-7's static half: the projection's input set is the FACTS plus the
        // session's OWN words. A tool row's payload carries a distinctive marker
        // here and must not appear in either field.
        const MARKER: &str = "AC7-TOOLOUT-marker";
        let mut group = sample_group();
        group.tools.push(RollupToolRow {
            correlation_id: "tool-a".to_string(),
            seq: 1,
            tool_name: Some("read".to_string()),
            tool_input_json: Some(format!("{{\"output\":\"{MARKER}\"}}")),
            is_subagent: None,
        });
        let facts = sample_facts();
        let (excerpt, _trust) = source_excerpt_of(&group, &facts, r#"{"project.id":"proj-a"}"#);
        assert!(!episode_text(&facts).contains(MARKER));
        assert!(!excerpt.contains(MARKER));

        // The structural half: the module has no read of the tool-output body
        // column at all. (Failable control: adding such a read reddens here.)
        let source = production_source();
        let body_column = ["tool_", "output_json"].concat();
        assert!(
            !source.contains(&body_column),
            "the projection must never read the tool-result body column"
        );
    }

    // ── Excerpt + trust (AC-7) ──────────────────────────────────────────────

    #[test]
    fn the_excerpt_prefers_the_earliest_user_message_at_authoritative() {
        let group = RollupGroup {
            session_id: SESSION.to_string(),
            chats: vec![
                chat_row("chat-late", Some(200), Some("the LATER prompt"), None),
                chat_row("chat-early", Some(100), Some("the EARLIER prompt"), None),
            ],
            tools: Vec::new(),
            agents: Vec::new(),
        };
        let (excerpt, trust) = source_excerpt_of(&group, &sample_facts(), "{}");
        assert_eq!(excerpt, "the EARLIER prompt");
        assert_eq!(trust, MemoryTrust::Authoritative);
    }

    #[test]
    fn the_excerpt_falls_back_to_the_agent_reply_at_observation() {
        let group = RollupGroup {
            session_id: SESSION.to_string(),
            chats: vec![
                chat_row("chat-a", Some(100), Some("   "), Some("the LATER reply")),
                chat_row("chat-b", Some(200), None, Some("the EARLIER reply")),
            ],
            tools: Vec::new(),
            agents: Vec::new(),
        };
        let (excerpt, trust) = source_excerpt_of(&group, &sample_facts(), "{}");
        assert_eq!(excerpt, "the LATER reply", "earliest non-blank reply wins");
        assert_eq!(trust, MemoryTrust::Observation);
    }

    #[test]
    fn the_excerpt_falls_back_to_the_raw_json_prefix_at_observation() {
        let group = RollupGroup {
            session_id: SESSION.to_string(),
            chats: vec![chat_row("chat-a", None, None, None)],
            tools: Vec::new(),
            agents: Vec::new(),
        };
        let raw = r#"{"project.id":"proj-a"}"#;
        let (excerpt, trust) = source_excerpt_of(&group, &sample_facts(), raw);
        assert_eq!(excerpt, raw);
        assert_eq!(trust, MemoryTrust::Observation);
    }

    #[test]
    fn a_session_with_no_words_still_gets_a_non_empty_excerpt() {
        // AC-1 requires a non-empty excerpt in EVERY branch, so the last resort is
        // the rendered episode text (still fact-only, still gated).
        let group = RollupGroup {
            session_id: SESSION.to_string(),
            chats: Vec::new(),
            tools: Vec::new(),
            agents: Vec::new(),
        };
        let facts = sample_facts();
        let (excerpt, trust) = source_excerpt_of(&group, &facts, "");
        assert_eq!(excerpt, episode_text(&facts));
        assert!(!excerpt.trim().is_empty());
        assert_eq!(trust, MemoryTrust::Observation);
    }

    #[test]
    fn the_excerpt_is_a_bounded_verbatim_prefix() {
        let long = "x".repeat(EXCERPT_MAX_CHARS + 60);
        let group = RollupGroup {
            session_id: SESSION.to_string(),
            chats: vec![chat_row("chat-a", Some(1), Some(&long), None)],
            tools: Vec::new(),
            agents: Vec::new(),
        };
        let (excerpt, _trust) = source_excerpt_of(&group, &sample_facts(), "{}");
        assert_eq!(excerpt.chars().count(), EXCERPT_MAX_CHARS);
        assert_eq!(excerpt, "x".repeat(EXCERPT_MAX_CHARS));
        assert_eq!(EXCERPT_MAX_CHARS, 240);
    }

    // ── The secret gate (AC-8): positive fixtures + the negative control ────

    #[test]
    fn the_secret_gate_refuses_every_committed_positive_fixture() {
        let cases = [
            (FIXTURE_API_TOKEN, RULE_SECRET_API_TOKEN),
            (FIXTURE_ACCESS_KEY_ID, RULE_SECRET_ACCESS_KEY_ID),
            (FIXTURE_PRIVATE_KEY, RULE_SECRET_PRIVATE_KEY),
            (FIXTURE_OPAQUE_BLOB, RULE_SECRET_HIGH_ENTROPY),
        ];
        for (fixture, expected_rule) in cases {
            let refusal = secret_gate(fixture).expect_err("a credential-shaped field is refused");
            assert_eq!(refusal.rule, expected_rule, "{fixture}");
            // The typed refusal names the RULE and can never carry the value.
            assert_eq!(
                refusal.to_string(),
                format!("memory projection refused: rule={expected_rule}")
            );
            assert!(!refusal.to_string().contains(fixture));
        }
    }

    #[test]
    fn the_benign_negative_control_passes_the_gate() {
        assert_eq!(secret_gate(FIXTURE_BENIGN_CONTROL), Ok(()));
        // A gate that refuses everything is not a gate: these ordinary shapes pass.
        for benign in [
            "",
            "   ",
            "rotate the vault password next sprint",
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            "the token bucket refills every minute",
        ] {
            assert_eq!(secret_gate(benign), Ok(()), "{benign}");
        }
    }

    #[tokio::test]
    async fn an_episode_whose_credentials_are_refused_is_never_written() {
        // The gate runs BEFORE the store (and before the span read), so with no
        // pool installed the failure is the REFUSAL, not an engine error.
        let facts = sample_facts();
        let group = RollupGroup {
            session_id: SESSION.to_string(),
            chats: vec![chat_row(
                "chat-a",
                Some(1),
                Some(FIXTURE_API_TOKEN),
                Some("ok"),
            )],
            tools: Vec::new(),
            agents: Vec::new(),
        };
        let projection = MemoryProjection::open(EngineHandle::new_pending()).expect("open");
        let error = projection
            .project_session(SESSION, &group, &facts, "{}")
            .await
            .expect_err("a credential must refuse the insert");
        let refusal = error
            .downcast_ref::<ProjectionRefusal>()
            .expect("the refusal is a TYPED value, not a formatted string");
        assert_eq!(refusal.rule, RULE_SECRET_API_TOKEN);
    }

    #[tokio::test]
    async fn a_secret_reaching_only_the_excerpt_is_still_refused() {
        // The text renders the (benign) derived name; the credential arrives via
        // the agent reply only. (Failable control: gate the text alone and this
        // falls through to the engine error.)
        let facts = SessionRollupFacts {
            derived_name: Some("a harmless prompt".to_string()),
            ..sample_facts()
        };
        let group = RollupGroup {
            session_id: SESSION.to_string(),
            // No user message, so the EXCERPT is the agent reply — the credential's
            // only carrier — while the text renders the (benign) derived name.
            chats: vec![chat_row(
                "chat-a",
                Some(1),
                None,
                Some(FIXTURE_ACCESS_KEY_ID),
            )],
            tools: Vec::new(),
            agents: Vec::new(),
        };
        assert!(!episode_text(&facts).contains("AKIA"), "the text is clean");
        let projection = MemoryProjection::open(EngineHandle::new_pending()).expect("open");
        let error = projection
            .project_session(SESSION, &group, &facts, "{}")
            .await
            .expect_err("a credential in the excerpt must refuse the insert");
        let refusal = error
            .downcast_ref::<ProjectionRefusal>()
            .expect("the refusal is a TYPED value");
        assert_eq!(refusal.rule, RULE_SECRET_ACCESS_KEY_ID);
    }

    #[tokio::test]
    async fn a_benign_episode_reaches_the_engine_instead_of_the_gate() {
        // The other side of the control: the benign control passes the gate, so the
        // first failure is the absent canonical reader — proving the gate did not
        // swallow it.
        let group = RollupGroup {
            session_id: SESSION.to_string(),
            chats: vec![chat_row(
                "chat-a",
                Some(1),
                Some("fix the classifier"),
                None,
            )],
            tools: Vec::new(),
            agents: Vec::new(),
        };
        let facts = sample_facts();
        let projection = MemoryProjection::open(EngineHandle::new_pending()).expect("open");
        let error = projection
            .project_session(SESSION, &group, &facts, "{}")
            .await
            .expect_err("no pool is installed here");
        assert!(
            error.downcast_ref::<ProjectionRefusal>().is_none(),
            "a benign episode must not be refused by the secret gate"
        );
    }

    // ── Provenance (AC-1): the three-leg pin ────────────────────────────────

    /// Leg (a): for a joined group the emitted array IS the joined ids — nothing
    /// is dropped, nothing is fabricated, and the fallback cannot leak in. The
    /// live resolution measurement (`SELECT count(*) … WHERE span_id = ANY($1)`)
    /// is the QA Q-1 row's; this leg pins the array's own construction.
    #[test]
    fn leg_a_a_joined_group_emits_exactly_the_joined_ids() {
        let joined = vec!["span-1".to_string(), "span-2".to_string()];
        let fallback = vec!["span-fallback".to_string()];
        let resolved = finalize_span_ids(joined.clone(), fallback).expect("joined ids resolve");
        assert_eq!(resolved, joined);
        assert!(!resolved.iter().any(|id| id == "span-fallback"));
    }

    /// Leg (b): the IPC-only shape — zero joinable rows (`started_at_ns` NULL
    /// everywhere) but spans present — still emits a NON-EMPTY array via the
    /// session-level fallback. (Failable control: delete the fallback leg and this
    /// reddens with the refusal.)
    #[test]
    fn leg_b_an_empty_join_still_resolves_via_the_session_fallback() {
        let resolved = finalize_span_ids(Vec::new(), vec!["span-s".to_string()])
            .expect("the session-level fallback resolves");
        assert_eq!(resolved, vec!["span-s".to_string()]);
        assert!(!resolved.is_empty());
    }

    /// Leg (c): a session with NO spans at all produces NO row — the projection
    /// refuses, and the refusal is typed (so the caller can log the rule and
    /// continue). (Failable control: returning `Ok(vec![])` here reddens this and
    /// would ship the `'{}'` array AC-1 forbids.)
    #[test]
    fn leg_c_a_session_with_no_spans_is_refused_never_an_empty_array() {
        let refusal = finalize_span_ids(Vec::new(), Vec::new())
            .expect_err("no provenance is a refusal, not an empty array");
        assert_eq!(refusal.rule, RULE_NO_SOURCE_SPANS);
        assert_eq!(
            refusal.to_string(),
            "memory projection refused: rule=provenance.no_source_spans"
        );
    }

    #[test]
    fn the_array_is_ordered_deduped_capped_and_never_blank() {
        let mut joined: Vec<String> = (0..SOURCE_SPAN_IDS_CAP + 6)
            .map(|index| format!("span-{index:04}"))
            .collect();
        joined.insert(3, "span-0001".to_string());
        joined.push("   ".to_string());
        let resolved = finalize_span_ids(joined, Vec::new()).expect("ids resolve");
        assert_eq!(resolved.len(), SOURCE_SPAN_IDS_CAP);
        assert_eq!(resolved[0], "span-0000");
        assert_eq!(resolved[1], "span-0001", "first occurrence wins the dedup");
        assert_eq!(resolved[2], "span-0002");
        assert!(!resolved.iter().any(|id| id.trim().is_empty()));
        assert_eq!(SOURCE_SPAN_IDS_CAP, 64);
    }

    /// The JOIN consumed here is the canonical backfill's OWN predicate, not a
    /// second invention: same session binding, same `start_time_ns` binding, same
    /// composite `COALESCE` on the chat arm, same NULL exclusion. (Failable
    /// control: drop any arm or the COALESCE and this reddens.)
    #[test]
    fn the_join_is_the_canonical_backfills_predicate() {
        for arm in ["chat_rows", "tool_use_rows", "agent_session_rows"] {
            assert!(SOURCE_SPAN_JOIN_SQL.contains(arm), "{arm}");
        }
        assert_eq!(
            SOURCE_SPAN_JOIN_SQL
                .matches("s.start_time_ns = c.started_at_ns")
                .count(),
            3,
            "every arm joins on the span's start stamp"
        );
        assert_eq!(
            SOURCE_SPAN_JOIN_SQL
                .matches("c.started_at_ns IS NOT NULL")
                .count(),
            3,
            "a NULL stamp takes part in no join"
        );
        assert!(
            SOURCE_SPAN_JOIN_SQL.contains("COALESCE(c.composited_child_session_id, c.session_id)")
        );
        assert!(SOURCE_SPAN_JOIN_SQL.contains("GROUP BY span_id"));
        assert!(SOURCE_SPAN_JOIN_SQL.contains("ORDER BY MIN(start_time_ns) ASC, span_id ASC"));
        assert!(SOURCE_SPAN_JOIN_SQL.contains("LIMIT $2"));

        assert!(SESSION_SPAN_FALLBACK_SQL.contains("FROM telemetry_spans"));
        assert!(SESSION_SPAN_FALLBACK_SQL.contains("WHERE session_id = $1"));
        assert!(SESSION_SPAN_FALLBACK_SQL.contains("ORDER BY start_time_ns ASC, span_id ASC"));
        assert!(SESSION_SPAN_FALLBACK_SQL.contains("LIMIT $2"));
        // The fallback is scoped to the session's own id, so a subagent child's
        // spans can never be pulled into the parent's array.
        assert!(!SESSION_SPAN_FALLBACK_SQL.contains("COALESCE"));
    }

    // ── The module surface (purity, AC-6's symbolic half) ───────────────────

    /// The production half of this file — everything before the test module.
    ///
    /// The marker is assembled at compile time so this helper's own text can never
    /// be mistaken for the boundary.
    fn production_source() -> &'static str {
        const SOURCE: &str = include_str!("memory_projection.rs");
        const MARKER: &str = concat!("#[cfg", "(test)]");
        match SOURCE.find(MARKER) {
            Some(index) => &SOURCE[..index],
            None => SOURCE,
        }
    }

    #[test]
    fn the_module_holds_no_network_model_or_process_surface() {
        let source = production_source();
        assert!(source.len() > 1_000, "the production half was found");
        // Assembled so the needles are not themselves raw substrings of this file.
        let banned = [
            concat!("re", "qwest::"),
            concat!("u", "req::"),
            concat!("hy", "per::"),
            concat!("std::pro", "cess"),
            concat!("Tcp", "Stream"),
            concat!("ll", "ama"),
        ];
        for needle in banned {
            assert!(!source.contains(needle), "banned surface {needle:?}");
        }
        // The ONLY data-plane surfaces are the read-only seam and the store write.
        assert_eq!(source.matches("begin_read_only(").count(), 1);
        assert_eq!(source.matches(".insert_records(").count(), 1);
    }

    #[test]
    fn the_projection_scopes_the_store_to_the_resolved_identity() {
        // A blank identity resolves to the sentinel the store refuses to read, so a
        // project-less session is stored but never silently mis-attributed (AC-4).
        assert_eq!(resolve_project_id("{}"), UNSCOPED_PROJECT_ID);
        assert_eq!(
            resolve_project_id(r#"{"project.id":"proj-a"}"#),
            PROJECT.to_string()
        );
    }

    #[tokio::test]
    async fn the_projection_opens_on_the_shared_handle_only() {
        // The projection wraps the caller's handle (it never builds a pool): its
        // store fails closed while that handle is pending, exactly like any other
        // sibling store on the same handle.
        let projection = MemoryProjection::open(EngineHandle::new_pending()).expect("open");
        assert!(projection.store().read_records(PROJECT).await.is_err());
    }
}

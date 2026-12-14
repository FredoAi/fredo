//! memory_recall — the pull tier's read surface (Spec #3448, ST-3).
//!
//! One question, four honest answers. A session asks "what did earlier work in
//! this repository learn about X?" and gets either the ranked memories ([`Present`])
//! or one of three states that say **why not** — never an error, never a
//! "nothing found" standing in for "could not look".
//!
//! ## The four states (and the state this slice deliberately does NOT add)
//!
//! | state | meaning |
//! |---|---|
//! | `Present` | the store was consulted and matched ≥1 row |
//! | `Absent` | the store was consulted and matched nothing |
//! | `Unreachable` | the store could not be consulted (`Err`, or the bound elapsed) |
//! | `Unestablished` | no read was made: memory is off (`reason = "off"`) or the scope is unresolved (`reason = "scope"`) |
//!
//! There is **no `Off` state**: memory being off is `Unestablished` with
//! `reason = "off"`. The block path's own `Off` label is a DIFFERENT contract
//! (`memory_read.rs`), and conflating the two would make "off" and "matched
//! nothing" read alike.
//!
//! ## What this module may never do
//!
//! - **No write path.** Every read goes through [`MemoryStore::search`], which
//!   already runs inside `begin_read_only`. This module opens no transaction of
//!   its own, adds no DDL, and never touches `telemetry_*`.
//! - **No error on the tool path.** An infrastructure fault answers a STATE; it
//!   never becomes a `CliResponse::err`, never throws, and never retries (the
//!   1500 ms bound is applied ONCE — a retry inside a fixed budget can only push
//!   the call past it).
//! - **Never the text.** The diagnostic at [`MEMORY_RECALL_TARGET`] records the
//!   state, the counts, the project/session identity and elapsed time. It records
//!   **no query text and no row text** — a memory is a user's own material, and a
//!   log is not the place for it. A committed pin reads this file's own source to
//!   keep that true.

use std::future::Future;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::infrastructure::storage::memory_read::{memory_enabled, MEMORY_BURST_MAX_CHARS};
use crate::infrastructure::storage::memory_store::{
    is_unreadable_scope, MemorySearchRow, MemoryStore,
};

/// The end-to-end bound, in milliseconds — connect → answered, applied **once**
/// (Spec #3448 §2). Both runtimes carry the same number (the plugin's client has
/// its own mirror), and BOTH timeout paths resolve the identical `Unreachable`
/// state, so one number has one observable.
pub const MEMORY_RECALL_TIMEOUT_MS: u64 = 1500;

/// The query length the server clamps to (chars). The caller is never trusted:
/// the tool schema declares 1..=512 and this is the server's own bound.
pub const MEMORY_RECALL_QUERY_MAX_CHARS: usize = 512;

/// The lower end of the caller's `limit` domain.
pub const MEMORY_RECALL_LIMIT_MIN: u32 = 1;

/// The upper end of the caller's `limit` domain — the reply is bounded here.
pub const MEMORY_RECALL_LIMIT_MAX: u32 = 20;

/// The effective `limit` when a caller expresses no preference (the plugin's
/// schema default is the SAME number; the Rust side clamps whatever it receives).
pub const MEMORY_RECALL_LIMIT_DEFAULT: u32 = 5;

/// The per-row cap on `text`, in chars.
pub const MEMORY_RECALL_TEXT_MAX_CHARS: usize = 400;

/// The whole-reply cap, in chars. `Present` trims LOWEST-RANKED rows to fit; it
/// never trims to zero rows (see [`MemoryRecallPayload::present`]).
pub const MEMORY_RECALL_REPLY_MAX_CHARS: usize = 6000;

/// The diagnostic target for every recall answer (the ONE target this module,
/// and the IPC handler it backs, ever write).
pub const MEMORY_RECALL_TARGET: &str = "fredo::memory::recall";

/// The `Unestablished` reason for an effective-off toggle.
pub const MEMORY_RECALL_REASON_OFF: &str = "off";

/// The `Unestablished` reason for an unresolved (blank or `'unscoped'`) scope.
pub const MEMORY_RECALL_REASON_SCOPE: &str = "scope";

// ── The wire contract ───────────────────────────────────────────────────────

/// The four answers (PascalCase on the wire — the enum rule).
///
/// `Deserialize` is implemented so the plugin's own type and this one can be
/// compared through the same bytes; nothing on the Rust side decodes a recall
/// state from a client.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub enum MemoryRecallState {
    /// The store was consulted and matched at least one row.
    Present,
    /// The store was consulted and matched nothing — an honest empty.
    Absent,
    /// The store could not be consulted: a fault, or the bound elapsed.
    Unreachable,
    /// No read was made: memory is off, or the scope is unresolved.
    Unestablished,
}

impl MemoryRecallState {
    /// The stable spelling used by the wire and by the diagnostic.
    pub fn as_str(self) -> &'static str {
        match self {
            MemoryRecallState::Present => "Present",
            MemoryRecallState::Absent => "Absent",
            MemoryRecallState::Unreachable => "Unreachable",
            MemoryRecallState::Unestablished => "Unestablished",
        }
    }
}

/// The answer that crosses the pipe (§2).
///
/// `rows` and `count` are ALWAYS present — `count` is `rows.len()`, and `0` is a
/// value rather than a missing field, so a reader never distinguishes "missing"
/// from "zero". The payload carries **no `reason`**: the two `Unestablished` arms
/// are told apart by the DIAGNOSTIC, not by the wire (the state set is the whole
/// contract, and a sixth token would be a second spelling of "off").
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryRecallPayload {
    pub state: MemoryRecallState,
    pub rows: Vec<MemoryRecallRow>,
    pub count: u32,
}

/// One row of the answer: the stored memory, bounded, with the provenance a
/// reader needs to check it.
///
/// `text` and `sourceExcerpt` are cut on a CHAR boundary with a trailing `…`;
/// `sourceSpanIds` is verbatim and in stored order; `spanLink` is
/// `span:<sourceSpanIds[0]>` and `null` when the stored array is empty (the
/// column defaults to `'{}'`, so that branch is reachable even though the writer
/// refuses it).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryRecallRow {
    pub record_id: String,
    pub kind: String,
    pub text: String,
    pub source_excerpt: String,
    pub source_span_ids: Vec<String>,
    pub span_link: Option<String>,
    pub trust: String,
}

impl MemoryRecallPayload {
    /// A payload carrying no rows — every non-`Present` state.
    fn empty(state: MemoryRecallState) -> Self {
        MemoryRecallPayload {
            state,
            rows: Vec::new(),
            count: 0,
        }
    }

    /// The `Present` answer over the store's ranked rows: bundle, then fit the
    /// reply ceiling.
    fn present(rows: &[MemorySearchRow]) -> Self {
        let rows = fit_reply(bundle_rows(rows));
        MemoryRecallPayload {
            state: MemoryRecallState::Present,
            count: u32::try_from(rows.len()).unwrap_or(u32::MAX),
            rows,
        }
    }
}

// ── The clamps (server-side, never trusted) ─────────────────────────────────

/// Clamp the caller's `limit` into the declared domain — `1..=20`.
pub fn clamp_limit(limit: u32) -> u32 {
    limit.clamp(MEMORY_RECALL_LIMIT_MIN, MEMORY_RECALL_LIMIT_MAX)
}

/// Clamp the caller's query: trim the edges, then keep at most
/// [`MEMORY_RECALL_QUERY_MAX_CHARS`] chars.
///
/// Trimming is safe because the tsquery parser ignores surrounding whitespace;
/// the cut is a plain char-boundary take (no ellipsis — the query is not echoed
/// anywhere, it is only parsed).
pub fn clamp_query(query: &str) -> String {
    let trimmed = query.trim();
    if trimmed.chars().count() <= MEMORY_RECALL_QUERY_MAX_CHARS {
        return trimmed.to_string();
    }
    trimmed.chars().take(MEMORY_RECALL_QUERY_MAX_CHARS).collect()
}

/// Cut `value` to at most `max` CHARS on a char boundary, ending in `…` when it
/// was cut.
///
/// The ellipsis counts INSIDE the bound, so the result is always `<= max` chars:
/// the plan's "≤ 400 chars" is a bound on what is returned, not on the payload
/// before the marker.
pub fn clamp_text(value: &str, max: usize) -> String {
    if value.chars().count() <= max {
        return value.to_string();
    }
    if max == 0 {
        return String::new();
    }
    let mut out: String = value.chars().take(max - 1).collect();
    out.push('…');
    out
}

// ── The bundle (store row → wire row) ───────────────────────────────────────

/// Project the store's rows onto the wire rows — the ONE bundling rule.
///
/// The excerpt cap is [`MEMORY_BURST_MAX_CHARS`] (the block path's shipped 160)
/// **re-used**, not re-declared: the two surfaces bound the same artifact, and a
/// second literal would let them drift.
fn bundle_rows(rows: &[MemorySearchRow]) -> Vec<MemoryRecallRow> {
    rows.iter()
        .map(|row| MemoryRecallRow {
            record_id: row.record_id.clone(),
            kind: row.kind.as_sql().to_string(),
            text: clamp_text(&row.text, MEMORY_RECALL_TEXT_MAX_CHARS),
            source_excerpt: clamp_text(&row.source_excerpt, MEMORY_BURST_MAX_CHARS),
            source_span_ids: row.source_span_ids.clone(),
            span_link: row
                .source_span_ids
                .first()
                .map(|span_id| format!("span:{span_id}")),
            trust: row.trust.as_sql().to_string(),
        })
        .collect()
}

/// Trim the bundled rows (lowest-ranked first) until the serialized payload fits
/// [`MEMORY_RECALL_REPLY_MAX_CHARS`].
///
/// **One row is always kept.** A `Present` with zero rows is the shape the plugin
/// maps to `Unreachable` (`Present` promises a row), so trimming to empty would
/// replace an honest answer with another state's meaning. A single pathological
/// row is therefore returned whole rather than dropped.
fn fit_reply(rows: Vec<MemoryRecallRow>) -> Vec<MemoryRecallRow> {
    let mut rows = rows;
    while rows.len() > 1 && reply_len(&rows) > MEMORY_RECALL_REPLY_MAX_CHARS {
        rows.pop();
    }
    rows
}

/// The serialized length of the candidate `Present` payload, in CHARS (the cap's
/// own unit), measured by the SAME serde pass that produces the reply — never
/// estimated, so escaping cannot make the real reply longer than the reading.
fn reply_len(rows: &[MemoryRecallRow]) -> usize {
    serde_json::to_string(&MemoryRecallPayload {
        state: MemoryRecallState::Present,
        count: u32::try_from(rows.len()).unwrap_or(u32::MAX),
        rows: rows.to_vec(),
    })
    .map(|json| json.chars().count())
    .unwrap_or(usize::MAX)
}

// ── The decision table ──────────────────────────────────────────────────────

/// The store's answer, reduced to the two shapes the decision table consumes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RecallOutcome {
    /// The store was consulted and answered with these ranked rows (0 or more).
    Rows(Vec<MemorySearchRow>),
    /// The store could not be consulted: `Err`, or the bound elapsed.
    Unreachable,
}

/// The two `Unestablished` arms in PRECEDENCE order — off before scope.
///
/// This is the ONE spelling of that precedence: [`decide_recall`] asks it which
/// state to answer and the diagnostic asks it which `reason` to record, so the log
/// and the payload cannot disagree. It is `Some` exactly when the answer is
/// `Unestablished` (pinned).
pub fn unestablished_reason(enabled: bool, project_id: &str) -> Option<&'static str> {
    if !enabled {
        return Some(MEMORY_RECALL_REASON_OFF);
    }
    if is_unreadable_scope(project_id) {
        return Some(MEMORY_RECALL_REASON_SCOPE);
    }
    None
}

/// **THE decision table** — one function, no second table, in the plan's order:
/// off → `Unestablished`; unreadable scope → `Unestablished` (**no** read);
/// fault → `Unreachable`; zero rows → `Absent`; rows → `Present`.
///
/// `read` is a future FACTORY and is consulted **only** after both gates pass,
/// which is what makes "no database read on an unresolved scope" structural
/// rather than a comment: the gate arms are provable by a closure that panics if
/// it is ever called. `enabled` is `memory_enabled(setting)` — the ONE toggle
/// function in `memory_read.rs`, resolved by [`recall_memory`] before this table
/// so every branch here is testable with no cluster and no process-global env.
pub async fn decide_recall<F, Fut>(enabled: bool, project_id: &str, read: F) -> MemoryRecallPayload
where
    F: FnOnce() -> Fut,
    Fut: Future<Output = RecallOutcome>,
{
    if unestablished_reason(enabled, project_id).is_some() {
        return MemoryRecallPayload::empty(MemoryRecallState::Unestablished);
    }
    match read().await {
        RecallOutcome::Unreachable => MemoryRecallPayload::empty(MemoryRecallState::Unreachable),
        RecallOutcome::Rows(rows) if rows.is_empty() => {
            MemoryRecallPayload::empty(MemoryRecallState::Absent)
        }
        RecallOutcome::Rows(rows) => MemoryRecallPayload::present(&rows),
    }
}

// ── The service ─────────────────────────────────────────────────────────────

/// Recall this project's memories that match `query` — the ONE service.
///
/// It resolves the toggle through the shipped [`memory_enabled`] (which folds in
/// the `FREDO_MEMORY_ENABLED` override — no second rule, no second literal),
/// clamps the caller's arguments, runs [`decide_recall`] with the read wrapped in
/// the ONE 1500 ms bound, and emits the diagnostic.
///
/// `setting` is the persisted `memory.enabled` value — pass
/// `settings.cached_get(MEMORY_ENABLED_KEY).ok().flatten().as_deref()`.
///
/// This function never returns an error: every branch answers a state, so nothing
/// propagates into the tool path.
pub async fn recall_memory(
    store: &MemoryStore,
    setting: Option<&str>,
    project_id: &str,
    query: &str,
    limit: u32,
    session_id: Option<&str>,
) -> MemoryRecallPayload {
    let started = Instant::now();
    let enabled = memory_enabled(setting);
    let searched = clamp_query(query);
    let bound = clamp_limit(limit);

    let payload = decide_recall(enabled, project_id, || async {
        match tokio::time::timeout(
            Duration::from_millis(MEMORY_RECALL_TIMEOUT_MS),
            store.search(project_id, &searched, bound),
        )
        .await
        {
            Ok(Ok(rows)) => RecallOutcome::Rows(rows),
            // Postgres down, or the bound elapsed: ONE honest state. No retry,
            // no backoff, no second attempt.
            Ok(Err(_)) | Err(_) => RecallOutcome::Unreachable,
        }
    })
    .await;

    emit_diagnostic(
        &payload,
        enabled,
        project_id,
        session_id,
        searched.chars().count(),
        u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
    );
    payload
}

/// The answer when the memory store is not installed at all.
///
/// A missing store is a WIRING DEFECT, never a user condition — the store is
/// installed by `setup` before the IPC server starts. It still answers a state
/// (`Unreachable`) and leaves a trace, because a silent skip would read exactly
/// like memory being off. The diagnostic carries the same field set as a real
/// recall (with `elapsed_ms = 0`), so the two readings stay comparable, and it
/// records no query text.
pub fn store_unavailable(
    project_id: &str,
    session_id: Option<&str>,
    query_chars: usize,
) -> MemoryRecallPayload {
    let payload = MemoryRecallPayload::empty(MemoryRecallState::Unreachable);
    tracing::warn!(
        target: MEMORY_RECALL_TARGET,
        state = payload.state.as_str(),
        rows = payload.count,
        query_chars,
        project_id,
        session_id = session_id.unwrap_or_default(),
        elapsed_ms = 0u64,
        "agent memory recall: the memory store is not installed"
    );
    payload
}

/// Emit the ONE diagnostic record for a recall answer.
///
/// `reason` is recorded **only** for `Unestablished` (its two arms are otherwise
/// indistinguishable), which is why there are two call sites rather than an
/// `Option`-shaped field: an absent field and a field carrying `none` are
/// different readings, and the fail-open metric must not have to guess.
///
/// Nothing here names the query or a row's text — the fields are exactly the
/// state, the counts, the identities and the elapsed time.
fn emit_diagnostic(
    payload: &MemoryRecallPayload,
    enabled: bool,
    project_id: &str,
    session_id: Option<&str>,
    query_chars: usize,
    elapsed_ms: u64,
) {
    let session = session_id.unwrap_or_default();
    match unestablished_reason(enabled, project_id) {
        Some(reason) => tracing::info!(
            target: MEMORY_RECALL_TARGET,
            state = payload.state.as_str(),
            rows = payload.count,
            query_chars,
            project_id,
            session_id = session,
            elapsed_ms,
            reason,
            "agent memory recall"
        ),
        None => tracing::info!(
            target: MEMORY_RECALL_TARGET,
            state = payload.state.as_str(),
            rows = payload.count,
            query_chars,
            project_id,
            session_id = session,
            elapsed_ms,
            "agent memory recall"
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::storage::engine::EngineHandle;
    use crate::infrastructure::storage::memory_read::MEMORY_ENABLED_ENV;
    use crate::infrastructure::storage::memory_store::{MemoryKind, MemoryTrust, UNSCOPED_PROJECT_ID};

    fn search_row(record_id: &str, text: &str, excerpt: &str, span_ids: &[&str]) -> MemorySearchRow {
        MemorySearchRow {
            record_id: record_id.to_string(),
            kind: MemoryKind::Episode,
            text: text.to_string(),
            source_excerpt: excerpt.to_string(),
            source_span_ids: span_ids.iter().map(|id| (*id).to_string()).collect(),
            trust: MemoryTrust::Observation,
            created_at: "2026-12-13T00:00:00Z".to_string(),
        }
    }

    /// The gate arms' read factory: if a gated answer ever consults the store, the
    /// panic IS the assertion (proving "no database read on an unresolved scope"
    /// without a cluster).
    async fn must_not_read() -> RecallOutcome {
        panic!("a gated answer must not consult the memory store")
    }

    // -- The decision table ---------------------------------------------------

    #[tokio::test]
    async fn the_decision_table_is_total_and_the_two_gates_run_before_the_store() {
        // 1 — memory off wins over everything, including an unreadable scope.
        for project_id in ["proj-a", UNSCOPED_PROJECT_ID, "", "   "] {
            let payload = decide_recall(false, project_id, must_not_read).await;
            assert_eq!(payload.state, MemoryRecallState::Unestablished);
            assert_eq!(payload.rows, Vec::new());
            assert_eq!(payload.count, 0);
        }

        // 2 — an unresolved/blank scope answers without a read, even when enabled.
        for project_id in [UNSCOPED_PROJECT_ID, "", "   "] {
            let payload = decide_recall(true, project_id, must_not_read).await;
            assert_eq!(payload.state, MemoryRecallState::Unestablished);
            assert_eq!(payload.count, 0);
        }

        // 3 — a fault is a STATE.
        let unreachable = decide_recall(true, "proj-a", || async { RecallOutcome::Unreachable }).await;
        assert_eq!(unreachable.state, MemoryRecallState::Unreachable);
        assert_eq!(unreachable.count, 0);

        // 4 — consulted and matched nothing.
        let absent = decide_recall(true, "proj-a", || async { RecallOutcome::Rows(Vec::new()) }).await;
        assert_eq!(absent.state, MemoryRecallState::Absent);
        assert_eq!(absent.rows, Vec::new());
        assert_eq!(absent.count, 0);

        // 5 — consulted and matched.
        let present = decide_recall(true, "proj-a", || async {
            RecallOutcome::Rows(vec![search_row("rec-1", "the fact", "the words", &["span-a"])])
        })
        .await;
        assert_eq!(present.state, MemoryRecallState::Present);
        assert_eq!(present.count, 1);
        assert_eq!(present.rows.len(), 1);
    }

    #[test]
    fn the_two_unestablished_arms_have_a_single_precedence() {
        // Off before scope — the ONE spelling the payload state and the diagnostic
        // reason both read.
        assert_eq!(unestablished_reason(false, "proj-a"), Some("off"));
        assert_eq!(
            unestablished_reason(false, UNSCOPED_PROJECT_ID),
            Some("off"),
            "off wins over an unreadable scope"
        );
        assert_eq!(unestablished_reason(true, UNSCOPED_PROJECT_ID), Some("scope"));
        assert_eq!(unestablished_reason(true, ""), Some("scope"));
        assert_eq!(unestablished_reason(true, "   "), Some("scope"));
        assert_eq!(unestablished_reason(true, "proj-a"), None);
        // The two arms are DISTINCT tokens, and neither is the block path's `Off`.
        assert_ne!(MEMORY_RECALL_REASON_OFF, MEMORY_RECALL_REASON_SCOPE);
        assert_ne!(MEMORY_RECALL_REASON_OFF, "Off");
    }

    #[tokio::test]
    async fn the_reason_is_present_exactly_when_the_state_is_unestablished() {
        // The invariant that lets the diagnostic ask the precedence directly: for
        // all four (enabled × scope) combinations the two readings agree. The read
        // factory answers `Absent` so the two combinations that DO reach it are not
        // gated (this pin is about the agreement, not about the gate).
        for enabled in [false, true] {
            for project_id in ["proj-a", UNSCOPED_PROJECT_ID] {
                let payload =
                    decide_recall(enabled, project_id, || async { RecallOutcome::Rows(Vec::new()) })
                        .await;
                let gated = payload.state == MemoryRecallState::Unestablished;
                assert_eq!(
                    unestablished_reason(enabled, project_id).is_some(),
                    gated,
                    "enabled={enabled} project={project_id}: the reason and the state must agree"
                );
            }
        }
    }

    // -- The wire contract ----------------------------------------------------

    #[test]
    fn the_payload_and_row_are_pinned_on_the_wire() {
        // The row's camelCase keys are part of the contract the plugin's own type
        // parses, so the exact bytes are the pin (declaration order included).
        let row = MemoryRecallRow {
            record_id: "proj-a:episode:s1:v1".to_string(),
            kind: "episode".to_string(),
            text: "one deterministic episode".to_string(),
            source_excerpt: "the user's own words".to_string(),
            source_span_ids: vec!["span-a".to_string(), "span-b".to_string()],
            span_link: Some("span:span-a".to_string()),
            trust: "authoritative".to_string(),
        };
        let present = MemoryRecallPayload {
            state: MemoryRecallState::Present,
            rows: vec![row],
            count: 1,
        };
        assert_eq!(
            serde_json::to_string(&present).expect("the payload serializes"),
            r#"{"state":"Present","rows":[{"recordId":"proj-a:episode:s1:v1","kind":"episode","text":"one deterministic episode","sourceExcerpt":"the user's own words","sourceSpanIds":["span-a","span-b"],"spanLink":"span:span-a","trust":"authoritative"}],"count":1}"#
        );

        // Every non-Present answer is the SAME frozen shape: `rows: []`, `count: 0`,
        // and no `reason` key on the wire (the reason is the diagnostic's).
        for (state, expected) in [
            (MemoryRecallState::Absent, r#"{"state":"Absent","rows":[],"count":0}"#),
            (
                MemoryRecallState::Unreachable,
                r#"{"state":"Unreachable","rows":[],"count":0}"#,
            ),
            (
                MemoryRecallState::Unestablished,
                r#"{"state":"Unestablished","rows":[],"count":0}"#,
            ),
        ] {
            let json = serde_json::to_string(&MemoryRecallPayload::empty(state))
                .expect("the payload serializes");
            assert_eq!(json, expected);
            assert!(
                !json.contains("\"reason\""),
                "the wire carries no reason: {json}"
            );
        }

        // `spanLink` is `null` (not absent) when the stored array is empty — the
        // column defaults to '{}', so this branch is reachable.
        let orphan = MemoryRecallPayload::present(&[search_row("rec-2", "t", "e", &[])]);
        let json = serde_json::to_string(&orphan).expect("the payload serializes");
        assert!(
            json.contains(r#""sourceSpanIds":[],"spanLink":null"#),
            "an empty provenance array is `[]` + a null link: {json}"
        );
        // …and it decodes back into the same payload (the plugin parses this).
        let decoded: MemoryRecallPayload = serde_json::from_str(&json).expect("it round-trips");
        assert_eq!(decoded, orphan);
    }

    #[test]
    fn span_link_is_the_first_stored_id_and_null_when_empty() {
        let rows = bundle_rows(&[
            search_row("rec-1", "t", "e", &["span-first", "span-second"]),
            search_row("rec-2", "t", "e", &[]),
        ]);
        assert_eq!(rows[0].span_link.as_deref(), Some("span:span-first"));
        assert_eq!(
            rows[0].source_span_ids,
            vec!["span-first".to_string(), "span-second".to_string()],
            "the array is verbatim and in stored order"
        );
        assert_eq!(rows[1].span_link, None);
        // The domain strings are the store's own spellings, never re-typed.
        assert_eq!(rows[0].kind, MemoryKind::Episode.as_sql());
        assert_eq!(rows[0].trust, MemoryTrust::Observation.as_sql());
    }

    // -- The clamps -----------------------------------------------------------

    #[test]
    fn the_query_and_limit_are_server_clamped() {
        assert_eq!(clamp_query("  rtdb ingest classifier  "), "rtdb ingest classifier");
        assert_eq!(clamp_query(""), "");
        let long = "q".repeat(MEMORY_RECALL_QUERY_MAX_CHARS + 200);
        assert_eq!(
            clamp_query(&long).chars().count(),
            MEMORY_RECALL_QUERY_MAX_CHARS
        );
        // Multi-byte scalars are cut on a char boundary, never mid-scalar.
        let wide = "é".repeat(MEMORY_RECALL_QUERY_MAX_CHARS + 5);
        assert_eq!(clamp_query(&wide).chars().count(), MEMORY_RECALL_QUERY_MAX_CHARS);

        assert_eq!(clamp_limit(0), MEMORY_RECALL_LIMIT_MIN);
        assert_eq!(clamp_limit(1), MEMORY_RECALL_LIMIT_MIN);
        assert_eq!(clamp_limit(MEMORY_RECALL_LIMIT_DEFAULT), MEMORY_RECALL_LIMIT_DEFAULT);
        assert_eq!(clamp_limit(MEMORY_RECALL_LIMIT_MAX), MEMORY_RECALL_LIMIT_MAX);
        assert_eq!(clamp_limit(u32::MAX), MEMORY_RECALL_LIMIT_MAX);
        assert_eq!(MEMORY_RECALL_LIMIT_DEFAULT, 5);
        assert_eq!(MEMORY_RECALL_LIMIT_MIN, 1);
        assert_eq!(MEMORY_RECALL_LIMIT_MAX, 20);
    }

    #[test]
    fn the_row_text_and_excerpt_are_cut_on_char_boundaries_with_an_ellipsis() {
        assert_eq!(clamp_text("short", MEMORY_RECALL_TEXT_MAX_CHARS), "short");
        assert_eq!(clamp_text("", MEMORY_RECALL_TEXT_MAX_CHARS), "");

        let long = "é".repeat(MEMORY_RECALL_TEXT_MAX_CHARS + 100);
        let clamped = clamp_text(&long, MEMORY_RECALL_TEXT_MAX_CHARS);
        assert_eq!(clamped.chars().count(), MEMORY_RECALL_TEXT_MAX_CHARS);
        assert!(clamped.ends_with('…'), "a cut value is marked: {clamped}");
        assert!(!clamped.contains('\u{FFFD}'), "never split a scalar");

        // The excerpt cap is the BLOCK path's shipped literal, RE-USED (no second
        // one): 160, and the payload's excerpt honours it.
        assert_eq!(MEMORY_BURST_MAX_CHARS, 160);
        assert_eq!(
            clamp_text(&"x".repeat(400), MEMORY_BURST_MAX_CHARS)
                .chars()
                .count(),
            MEMORY_BURST_MAX_CHARS
        );
        let payload = MemoryRecallPayload::present(&[search_row(
            "rec-1",
            &"t".repeat(1000),
            &"e".repeat(1000),
            &["span-a"],
        )]);
        assert_eq!(
            payload.rows[0].source_excerpt.chars().count(),
            MEMORY_BURST_MAX_CHARS
        );
        assert_eq!(
            payload.rows[0].text.chars().count(),
            MEMORY_RECALL_TEXT_MAX_CHARS
        );
    }

    // -- The reply bound ------------------------------------------------------

    #[test]
    fn the_reply_is_bounded_and_never_trims_to_zero_rows() {
        // Twenty maximal rows exceed the ceiling: the LOWEST-ranked rows go first
        // and the reply still fits.
        let rows: Vec<MemorySearchRow> = (0..MEMORY_RECALL_LIMIT_MAX)
            .map(|index| {
                search_row(
                    &format!("rec-{index}"),
                    &"t".repeat(MEMORY_RECALL_TEXT_MAX_CHARS),
                    &"e".repeat(MEMORY_BURST_MAX_CHARS),
                    &["span-a", "span-b"],
                )
            })
            .collect();
        let payload = MemoryRecallPayload::present(&rows);
        assert!(payload.count >= 1 && payload.count <= MEMORY_RECALL_LIMIT_MAX);
        assert_eq!(payload.count as usize, payload.rows.len());
        assert!(
            serde_json::to_string(&payload)
                .expect("the payload serializes")
                .chars()
                .count()
                <= MEMORY_RECALL_REPLY_MAX_CHARS
        );
        // The rank order survives the trim: the survivors are the FIRST rows.
        assert_eq!(payload.rows[0].record_id, "rec-0");

        // The control: ONE pathological row that alone exceeds the ceiling is kept
        // whole. `Present` promises at least one row, so dropping it would turn an
        // honest answer into another state's meaning.
        let pathological = search_row(
            "rec-huge",
            "t",
            "e",
            &vec!["s".repeat(200); 64]
                .iter()
                .map(String::as_str)
                .collect::<Vec<_>>(),
        );
        let single = MemoryRecallPayload::present(&[pathological]);
        assert_eq!(single.state, MemoryRecallState::Present);
        assert_eq!(single.count, 1);
        assert!(reply_len(&single.rows) > MEMORY_RECALL_REPLY_MAX_CHARS);
    }

    // -- The bound and the toggle -------------------------------------------

    #[test]
    fn the_bound_is_1500_ms_applied_once() {
        assert_eq!(MEMORY_RECALL_TIMEOUT_MS, 1500);
        // The constant is DECLARED once and READ once (the ONE timeout call site):
        // a second reader would be a second budget.
        let product = product_source();
        assert_eq!(product.matches("MEMORY_RECALL_TIMEOUT_MS").count(), 2);
        assert!(product.contains("Duration::from_millis(MEMORY_RECALL_TIMEOUT_MS)"));
        // The toggle is the shipped ONE function, never a second rule.
        assert!(product.contains("memory_enabled(setting)"));
    }

    #[tokio::test]
    async fn an_off_toggle_answers_unestablished_and_an_enabled_one_reaches_the_store() {
        // `FREDO_MEMORY_ENABLED` is process-global: sweep the marker before reading,
        // as memory_read.rs's own toggle pins do. The pending engine handle would
        // answer `Unreachable` if a read ran, so the two readings are distinguished
        // by whether the gate ran — not by a mock.
        std::env::remove_var(MEMORY_ENABLED_ENV);
        let store = MemoryStore::open(EngineHandle::new_pending()).expect("open");

        let off = recall_memory(&store, None, "proj-a", "rtdb ingest classifier", 5, None).await;
        assert_eq!(off.state, MemoryRecallState::Unestablished);
        assert_eq!(off.count, 0);
        assert_eq!(unestablished_reason(false, "proj-a"), Some("off"));

        // The shipped literal the startup registration uses ("false") is the same
        // reading.
        let off_by_setting = recall_memory(
            &store,
            Some("false"),
            "proj-a",
            "rtdb ingest classifier",
            5,
            Some("ses-1"),
        )
        .await;
        assert_eq!(off_by_setting.state, MemoryRecallState::Unestablished);

        // Enabled: the read IS attempted, and a pending store fails closed into a
        // state — never an error, never `Absent`.
        let enabled = recall_memory(
            &store,
            Some("true"),
            "proj-a",
            "rtdb ingest classifier",
            5,
            Some("ses-1"),
        )
        .await;
        assert_eq!(enabled.state, MemoryRecallState::Unreachable);
        assert_eq!(enabled.count, 0);

        // An unreadable scope is decided BEFORE the store is touched: the same
        // pending handle answers `Unestablished` (not `Unreachable`).
        let scoped = recall_memory(&store, Some("true"), UNSCOPED_PROJECT_ID, "x", 5, None).await;
        assert_eq!(scoped.state, MemoryRecallState::Unestablished);
    }

    #[test]
    fn a_missing_store_answers_unreachable_with_the_full_diagnostic_field_set() {
        let payload = store_unavailable("proj-a", Some("ses-1"), 18);
        assert_eq!(payload, MemoryRecallPayload::empty(MemoryRecallState::Unreachable));
        let payload = store_unavailable("proj-a", None, 0);
        assert_eq!(payload.state, MemoryRecallState::Unreachable);
    }

    // -- The diagnostic discipline -------------------------------------------

    /// This file's product half — everything before the test module.
    ///
    /// The scan stops at `#[cfg(test)]` deliberately: the CONTROL strings below
    /// spell the forbidden field spellings, so scanning the whole file would make
    /// the guard fire on its own control (the same reason the plan excludes a
    /// suite that spells the tokens it scans for).
    fn product_source() -> &'static str {
        include_str!("memory_recall.rs")
            .split("#[cfg(test)]")
            .next()
            .unwrap_or_default()
    }

    /// The field spellings that would put USER TEXT into a log record.
    fn logs_user_text(source: &str) -> Vec<&'static str> {
        ["query =", "text =", "source_excerpt =", "source_span_ids ="]
            .into_iter()
            .filter(|field| source.contains(field))
            .collect()
    }

    #[test]
    fn the_diagnostic_records_the_named_fields_and_never_the_query_or_a_rows_text() {
        let product = product_source();

        // The record's field set is CLOSED and named: state, rows, query_chars,
        // project_id, session_id, elapsed_ms (and `reason` for `Unestablished`).
        for field in [
            "state =",
            "rows =",
            "query_chars",
            "project_id",
            "session_id",
            "elapsed_ms",
            "reason,",
        ] {
            assert!(
                product.contains(field),
                "the diagnostic must record `{field}`"
            );
        }
        // Both call sites exist: `reason` is present for `Unestablished` and absent
        // otherwise (an absent field is not a field carrying `none`).
        assert_eq!(
            product.matches("target: MEMORY_RECALL_TARGET").count(),
            3,
            "one warn (missing store) + two info (reason / no reason)"
        );

        // The discipline: no field ever carries the query or a row's text.
        assert_eq!(
            logs_user_text(product),
            Vec::<&'static str>::new(),
            "the diagnostic must never record the query or a row's text"
        );

        // Non-vacuity controls: the SAME predicate fires on a planted leak, so the
        // empty result above is a reading about a reachable predicate.
        assert_eq!(
            logs_user_text("tracing::info!(query = %query);"),
            vec!["query ="]
        );
        assert_eq!(
            logs_user_text("tracing::info!(text = row, trust = tier);"),
            vec!["text ="]
        );
        assert_eq!(
            logs_user_text("tracing::info!(source_span_ids = ?ids);"),
            vec!["source_span_ids ="]
        );
        // …and does NOT fire on the legitimate count/identity fields.
        assert!(logs_user_text("tracing::info!(query_chars, rows = 1, project_id);").is_empty());
    }
}

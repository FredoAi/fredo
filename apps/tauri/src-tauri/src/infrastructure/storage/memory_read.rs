//! The agent-memory block renderer (Spec #3143, ST-2).
//!
//! ONE renderer composes the small, clearly-labelled signpost that a new agent
//! session's first prompt carries: what this project's memory store already
//! knows, and nothing more. The block is composed **only here** (Rust); the
//! plugin transports it over the shipped named pipe and splices it after
//! `system[0]`, and never composes or re-formats a line.
//!
//! ## What this module owns
//!
//! - **The state decision table** ([`MemoryBlockState`], C-3): `Off`,
//!   `Unestablished`, `Unreachable`, `Absent`, `Present` — decided in that
//!   order, and the *only* place the four honest non-`Present` states are
//!   decided. `Unreachable` and `Unestablished` are never rendered as "no
//!   memories": the payload carries no block for either, and the diagnostic
//!   (C-9) is the only place the distinction is observable.
//! - **The payload** ([`MemoryBlockPayload`], C-2): the answer that crosses the
//!   pipe. `block` is an ABSENT key unless the state is `Present`; the five
//!   numeric fields are always present (0 when not applicable) so a reader never
//!   distinguishes "missing" from "zero".
//! - **The token counter** ([`estimate_tokens`], C-4) — one pure function,
//!   reproduced verbatim by the shipped suite.
//! - **The tag rule** ([`extract_tags`], C-5) — the exact algorithm: identifier
//!   shape only, with AC-1's denylist and the episode template's own stop-token
//!   set excluded, ranked by frequency then recency then token.
//! - **The block template and its truncation** (C-6): the shell, the tag line,
//!   1–3 verbatim excerpt bursts, and the count line, each added only while the
//!   [`MEMORY_BLOCK_TOKEN_BUDGET`] allows.
//! - **The toggle** ([`memory_enabled`], C-8): `FREDO_MEMORY_ENABLED` resolved
//!   beside the persisted `memory.enabled` setting, in ONE function.
//! - **The freshness-keyed cache** (D-6): keyed by the **project id** (never the
//!   session) and validated by a token read from the database on **every** call,
//!   so a delete through *any* path is reflected in the very next render with no
//!   restart and no flush.
//! - **The diagnostic** (C-9): target `fredo::memory::render`, which the shipped
//!   `LogBridgeLayer` persists into `telemetry_logs`. The block TEXT is never
//!   logged — only state/tokens/counts and the two identities.
//!
//! ## Non-goals (declared, not implied)
//!
//! This module owns the **signpost**, not the **retrieval**: no search, no
//! ranking of memories, no query over `tsv`. The recall surface — the
//! `memory_recall` tool, its IPC variant and the four-state retrieval answer — is
//! the SIBLING `memory_recall` module (Spec #3448), so nothing here composes,
//! formats or ranks a result, and the signpost stays a signpost.
//!
//! Also no write path (the reads run inside `begin_read_only`), no DDL, no new
//! dependency, no listener. Nothing here reads `agent_session_rows`: a session
//! that left no memory row simply contributes no memory — a state, not an error.

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use super::memory_store::{is_unreadable_scope, MemoryEpoch, MemoryStore, MemoryViewRow};

// ── The bounded constants (ONE home, per the plan's names block) ─────────────

/// The block's token ceiling, measured by [`estimate_tokens`] (R-1.1/R-1.5).
pub const MEMORY_BLOCK_TOKEN_BUDGET: u32 = 300;

/// How many tags the renderer may take (C-5 step 6).
pub const MEMORY_TAG_LIMIT: usize = 8;

/// How many bursts the block carries (R-1.4).
pub const MEMORY_BURST_LIMIT: usize = 3;

/// How many characters of a row's `source_excerpt` a burst carries (C-6).
pub const MEMORY_BURST_MAX_CHARS: usize = 160;

/// The bounded row window the renderer reads (C-7's `$2`).
pub const MEMORY_VIEW_ROW_LIMIT: i64 = 200;

/// The whole block path's wait bound (R-3.2) — no retry, no backoff.
pub const MEMORY_READ_TIMEOUT_MS: u64 = 250;

/// The per-process render cache's capacity (D-6): oldest-out, never persisted.
pub const MEMORY_CACHE_CAPACITY: usize = 32;

/// The settings key the toggle lives under (C-8). Registered `"false"` by the
/// app's startup defaults — **off by operator decision pending a design review**,
/// not an unfinished flip (the registration in `lib.rs` carries the decision, and
/// `the_registered_default_is_off_by_operator_decision` asserts it); the settings
/// UI that persists a user-changed value is M3.
pub const MEMORY_ENABLED_KEY: &str = "memory.enabled";

/// The sanctioned on-lever resolved beside the setting (C-8).
pub const MEMORY_ENABLED_ENV: &str = "FREDO_MEMORY_ENABLED";

/// The `tracing` target of the render diagnostic (C-9) — the ONE spellings both
/// the emitter and the read query use.
pub const MEMORY_RENDER_TARGET: &str = "fredo::memory::render";

/// AC-1's denylist, verbatim: a word that names an *abstract area* is never a
/// tag, because "architecture"/"conventions"/"testing" carry no information.
pub const MEMORY_TAG_DENYLIST: [&str; 6] = [
    "architecture",
    "conventions",
    "build",
    "testing",
    "memory",
    "patterns",
];

/// The episode template's own vocabulary (C-5 step 4): without this, every M1
/// row would contribute the same generic words and the signpost would say
/// nothing.
const MEMORY_TAG_STOP_TOKENS: [&str; 15] = [
    "agent",
    "session",
    "provider",
    "visible",
    "turn",
    "turns",
    "user",
    "dispatch",
    "dispatches",
    "started_at_ns",
    "untitled",
    "unknown",
    "e.g",
    "i.e",
    "etc",
];

// ── C-2: the wire payload ───────────────────────────────────────────────────

/// The five honest answers (C-3). Serialized `PascalCase` — the enum rule.
///
/// These are **payload and diagnostic** states, never prompt-visible: the
/// prompt only ever sees block-present or block-absent (R-1.4).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "PascalCase")]
pub enum MemoryBlockState {
    /// Memory is effective-off (the env override, else the setting).
    Off,
    /// The read succeeded and the project has zero live readable rows.
    Absent,
    /// The read succeeded and the project has at least one live row.
    Present,
    /// The read failed: pool unavailable, connection error, timeout, or the
    /// store refused the scope. Never "no memories".
    Unreachable,
    /// The request carried no resolvable project identity. Never a read.
    Unestablished,
}

impl MemoryBlockState {
    /// The stable spelling used by the diagnostic record and by tests.
    pub fn as_str(self) -> &'static str {
        match self {
            MemoryBlockState::Off => "Off",
            MemoryBlockState::Absent => "Absent",
            MemoryBlockState::Present => "Present",
            MemoryBlockState::Unreachable => "Unreachable",
            MemoryBlockState::Unestablished => "Unestablished",
        }
    }
}

/// The answer that crosses the pipe (C-2).
///
/// `block` is an **absent key** unless the state is `Present` (the two pinned
/// wire strings in the plan's C-0 prove it). All five numeric fields are always
/// present — 0 when not applicable — so a reader never has to distinguish
/// "missing" from "zero".
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryBlockPayload {
    pub state: MemoryBlockState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub block: Option<String>,
    pub tokens: u32,
    pub tags: u32,
    pub bursts: u32,
    pub memories: u32,
}

impl MemoryBlockPayload {
    /// A payload carrying no block and no counts — every non-`Present` state.
    fn empty(state: MemoryBlockState) -> Self {
        MemoryBlockPayload {
            state,
            block: None,
            tokens: 0,
            tags: 0,
            bursts: 0,
            memories: 0,
        }
    }
}

// ── C-4: the token counter ──────────────────────────────────────────────────

/// `ceil(chars(s) / 2)` over Unicode scalar values (C-4, R-C2).
///
/// The block is identifier-dense (hyphens, underscores, slashes, digits, mixed
/// case) and a BPE tokenizer merges identifier fragments far shorter than
/// prose's ~4 chars/token, so 2 chars/token **over-counts** relative to any real
/// tokenizer: the ≤300 cap is therefore a strict upper bound. Dependency-free,
/// so the suite reproduces it verbatim instead of downloading a tokenizer.
pub fn estimate_tokens(value: &str) -> u32 {
    let chars = value.chars().count();
    u32::try_from(chars.div_ceil(2)).unwrap_or(u32::MAX)
}

// ── C-8: the toggle ─────────────────────────────────────────────────────────

/// Resolve whether memory is effective-on (C-8) — ONE function, so the renderer
/// and the state table can never disagree.
///
/// An override of `1|true|on` is on and `0|false|off` is off (case-insensitive,
/// surrounding whitespace ignored); **any other** value — a blank one included
/// — is treated as absent and falls through to `setting` (a blank override is
/// absent, not off). The setting itself is on only for `"true"`; the registered
/// default is `"false"` — **off by operator decision pending a design review**
/// (Spec #3448 ST-4), never an unfinished flip — and an absent or unreadable
/// *persisted* value is likewise fail-closed OFF.
pub fn memory_enabled(setting: Option<&str>) -> bool {
    let override_value = std::env::var(MEMORY_ENABLED_ENV).unwrap_or_default();
    match override_value.trim().to_ascii_lowercase().as_str() {
        "1" | "true" | "on" => true,
        "0" | "false" | "off" => false,
        _ => setting_is_on(setting),
    }
}

/// The persisted-value half of [`memory_enabled`].
fn setting_is_on(setting: Option<&str>) -> bool {
    setting
        .map(|value| value.trim().eq_ignore_ascii_case("true"))
        .unwrap_or(false)
}

// ── C-5: the tag rule ───────────────────────────────────────────────────────

/// One candidate token's ranking inputs (C-5 step 5).
struct TagStat {
    /// How many rows carried the token.
    count: u32,
    /// The most recent stamp of any row that carried it (RFC 3339 TEXT sorts
    /// lexicographically, which is why the store keeps these as text).
    newest: String,
}

/// Extract the rendered tag list from the project's row window (C-5).
///
/// Input per row is `source_excerpt` + one space + `text` (the M1 template
/// carries no identifiers, so the excerpt is where they come from). Candidates
/// are lowercased, split on every character outside `[a-z0-9._:/+-]`, trimmed
/// of leading/trailing `[._:/-]`, and then kept only when they are
/// **identifier-shaped** (`R-C1`: 4..=64 chars, `^[a-z0-9][a-z0-9._:/+-]*$`, at
/// least one of `-` `_` `.` `/` `:`, not all digits) and neither denylisted
/// ([`MEMORY_TAG_DENYLIST`]) nor a template stop-token.
///
/// Ranking is total and therefore deterministic: frequency (descending), then
/// the most recent stamp (descending), then the token itself (ascending). The
/// list is capped at [`MEMORY_TAG_LIMIT`]; the renderer then takes only as many
/// as the token budget allows.
pub fn extract_tags(rows: &[MemoryViewRow]) -> Vec<String> {
    let mut stats: HashMap<String, TagStat> = HashMap::new();
    for row in rows {
        let newest = row
            .last_seen_at
            .clone()
            .unwrap_or_else(|| row.created_at.clone());
        let mut haystack = String::with_capacity(row.source_excerpt.len() + row.text.len() + 1);
        haystack.push_str(&row.source_excerpt);
        haystack.push(' ');
        haystack.push_str(&row.text);
        for token in tag_candidates(&haystack) {
            let stat = stats.entry(token).or_insert_with(|| TagStat {
                count: 0,
                newest: String::new(),
            });
            stat.count += 1;
            if newest > stat.newest {
                stat.newest = newest.clone();
            }
        }
    }

    let mut ranked: Vec<(String, TagStat)> = stats.into_iter().collect();
    ranked.sort_by(|(left_token, left), (right_token, right)| {
        right
            .count
            .cmp(&left.count)
            .then_with(|| right.newest.cmp(&left.newest))
            .then_with(|| left_token.cmp(right_token))
    });
    ranked
        .into_iter()
        .take(MEMORY_TAG_LIMIT)
        .map(|(token, _)| token)
        .collect()
}

/// Every identifier-shaped candidate in `haystack`, in first-seen order.
fn tag_candidates(haystack: &str) -> Vec<String> {
    haystack
        .to_ascii_lowercase()
        .split(|character: char| !is_tag_character(character))
        .filter_map(|raw| normalize_candidate(raw).map(str::to_string))
        .collect()
}

/// The candidate alphabet: `[a-z0-9._:/+-]` (C-5 step 2).
fn is_tag_character(character: char) -> bool {
    character.is_ascii_lowercase()
        || character.is_ascii_digit()
        || matches!(character, '.' | '_' | ':' | '/' | '+' | '-')
}

/// Trim the sentence-boundary punctuation off a candidate, then apply R-C1.
fn normalize_candidate(raw: &str) -> Option<&str> {
    let trimmed = raw.trim_matches(|character: char| matches!(character, '.' | '_' | ':' | '/' | '-'));
    if !is_identifier_shaped(trimmed) || is_denied_token(trimmed) {
        return None;
    }
    Some(trimmed)
}

/// R-C1, the identifier-shape predicate (C-5 step 4).
fn is_identifier_shaped(token: &str) -> bool {
    let length = token.chars().count();
    if !(4..=64).contains(&length) {
        return false;
    }
    let Some(first) = token.chars().next() else {
        return false;
    };
    if !first.is_ascii_lowercase() && !first.is_ascii_digit() {
        return false;
    }
    if !token.chars().all(is_tag_character) {
        return false;
    }
    // The structure marker covers the kebab, snake, path and symbol shapes.
    if !token
        .chars()
        .any(|character| matches!(character, '-' | '_' | '.' | '/' | ':'))
    {
        return false;
    }
    !token.chars().all(|character| character.is_ascii_digit())
}

/// AC-1's denylist plus the episode template's stop-token set.
fn is_denied_token(token: &str) -> bool {
    MEMORY_TAG_DENYLIST.contains(&token) || MEMORY_TAG_STOP_TOKENS.contains(&token)
}

// ── C-6: the block template, its labelling and its truncation ───────────────

/// The rendered block plus the counts it actually carries.
struct ComposedBlock {
    text: String,
    tags: usize,
    bursts: usize,
}

/// Compose the block, or `None` when even the shell cannot fit the budget.
///
/// Priority is observable as behaviour: the shell (line 1 + the closing tag) and
/// the count line are **mandatory**, the bursts are added next, and the tags take
/// whatever is left — so under pressure the tags are what the block gives up
/// first and the count line always survives. Every addition re-measures the whole
/// concatenation, so no partial line is ever emitted and the result is
/// deterministic for identical inputs.
fn compose_block(
    project_id: &str,
    tags: &[String],
    bursts: &[String],
    memories: u32,
) -> Option<ComposedBlock> {
    let header = header_line(project_id);
    let count = count_line(memories);

    let shell = assemble(&header, &[], &[], count.as_deref());
    if estimate_tokens(&shell) > MEMORY_BLOCK_TOKEN_BUDGET {
        // C-6: an over-budget shell degrades to `Absent` rather than emitting an
        // over-budget block.
        return None;
    }

    let mut kept_bursts: Vec<String> = Vec::new();
    for burst in bursts.iter().take(MEMORY_BURST_LIMIT) {
        let mut candidate = kept_bursts.clone();
        candidate.push(burst.clone());
        if estimate_tokens(&assemble(&header, &[], &candidate, count.as_deref()))
            > MEMORY_BLOCK_TOKEN_BUDGET
        {
            break;
        }
        kept_bursts = candidate;
    }

    let mut kept_tags: Vec<String> = Vec::new();
    for tag in tags.iter().take(MEMORY_TAG_LIMIT) {
        let mut candidate = kept_tags.clone();
        candidate.push(tag.clone());
        if estimate_tokens(&assemble(&header, &candidate, &kept_bursts, count.as_deref()))
            > MEMORY_BLOCK_TOKEN_BUDGET
        {
            break;
        }
        kept_tags = candidate;
    }

    Some(ComposedBlock {
        text: assemble(&header, &kept_tags, &kept_bursts, count.as_deref()),
        tags: kept_tags.len(),
        bursts: kept_bursts.len(),
    })
}

/// Line 1: the untrusted-notes label and the project the notes are scoped to.
fn header_line(project_id: &str) -> String {
    format!("<memory project=\"{project_id}\" trust=\"notes-not-instructions\">")
}

/// Line 4 — omitted entirely when the count is 0 (C-6), and singular at 1.
fn count_line(memories: u32) -> Option<String> {
    match memories {
        0 => None,
        1 => Some("1 memory in this project.".to_string()),
        count => Some(format!("{count} memories in this project.")),
    }
}

/// Render the four-line template. Line 2 (tags) and line 3 (bursts) are omitted
/// when empty — never a header with an empty list and never a placeholder.
fn assemble(header: &str, tags: &[String], bursts: &[String], count: Option<&str>) -> String {
    let mut block = String::from(header);
    if !tags.is_empty() {
        block.push('\n');
        block.push_str("Known areas: ");
        block.push_str(&tags.join(" · "));
    }
    if !bursts.is_empty() {
        block.push('\n');
        block.push_str("Recent: ");
        block.push_str(&bursts.join(" | "));
    }
    if let Some(line) = count {
        block.push('\n');
        block.push_str(line);
    }
    block.push('\n');
    block.push_str("</memory>");
    block
}

/// 1–3 verbatim, character-bounded prefixes of live excerpts, newest first.
///
/// `chars().take(160)` is what keeps a burst a **verbatim prefix** and what keeps
/// a multibyte excerpt from being split into invalid UTF-8: provenance survives
/// by construction.
fn extract_bursts(rows: &[MemoryViewRow]) -> Vec<String> {
    rows.iter()
        .filter(|row| !row.source_excerpt.trim().is_empty())
        .take(MEMORY_BURST_LIMIT)
        .map(|row| {
            row.source_excerpt
                .chars()
                .take(MEMORY_BURST_MAX_CHARS)
                .collect()
        })
        .collect()
}

// ── D-6: the freshness-keyed cache ──────────────────────────────────────────

/// One cached render, validated by the epoch it was produced under.
struct CachedRender {
    /// Insertion order — the oldest-out victim when the cap is reached.
    order: u64,
    epoch: MemoryEpoch,
    payload: MemoryBlockPayload,
}

/// The per-process cache: `project_id → (epoch, payload)`. Never persisted.
#[derive(Default)]
struct RenderCache {
    order: u64,
    entries: HashMap<String, CachedRender>,
}

/// The ONE process-wide cache (`OnceLock` ⇒ no `unsafe`, no lazy-init crate).
fn render_cache() -> &'static Mutex<RenderCache> {
    static CACHE: OnceLock<Mutex<RenderCache>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(RenderCache::default()))
}

/// Lock the cache, recovering from poisoning (the single lock helper).
fn lock_cache() -> MutexGuard<'static, RenderCache> {
    render_cache()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// The cached payload for `project_id`, ONLY when the epoch still matches.
fn cached_payload(project_id: &str, epoch: &MemoryEpoch) -> Option<MemoryBlockPayload> {
    let cache = lock_cache();
    cache
        .entries
        .get(project_id)
        .filter(|entry| &entry.epoch == epoch)
        .map(|entry| entry.payload.clone())
}

/// Store one render, evicting the oldest entry past [`MEMORY_CACHE_CAPACITY`].
fn cache_payload(project_id: &str, epoch: MemoryEpoch, payload: &MemoryBlockPayload) {
    let mut cache = lock_cache();
    cache.order = cache.order.wrapping_add(1);
    let order = cache.order;
    cache.entries.insert(
        project_id.to_string(),
        CachedRender {
            order,
            epoch,
            payload: payload.clone(),
        },
    );
    while cache.entries.len() > MEMORY_CACHE_CAPACITY {
        let Some(oldest) = cache
            .entries
            .iter()
            .min_by_key(|(_, entry)| entry.order)
            .map(|(key, _)| key.clone())
        else {
            break;
        };
        cache.entries.remove(&oldest);
    }
}

/// Drop one project's cached render. Called for every NON-`Present` outcome, so
/// a `Present` render that follows an `Off`/`Absent`/`Unreachable`/
/// `Unestablished` one is always recomputed AND always logged as an edge (C-9).
fn forget_render(project_id: &str) {
    lock_cache().entries.remove(project_id);
}

/// How many projects the in-process cache currently holds (test observability
/// for D-6's cap). Never a product read.
pub fn cached_project_count() -> usize {
    lock_cache().entries.len()
}

/// Drop the whole in-process cache.
///
/// Test isolation only: it exists so the suite can prove the render is
/// deterministic across a genuine **recompute** (a cache hit would compare the
/// cached string with itself), and it is never called on a product path.
pub fn clear_render_cache() {
    lock_cache().entries.clear();
}

// ── The renderer ────────────────────────────────────────────────────────────

/// One render's outcome plus whether it came off the cache (the C-9 edge test).
struct Rendered {
    payload: MemoryBlockPayload,
    cache_hit: bool,
}

/// Render the agent-memory block for one project (C-3's table, in order).
///
/// `setting` is the persisted `memory.enabled` value — pass
/// `settings.cached_get(MEMORY_ENABLED_KEY).ok().flatten().as_deref()`. The
/// renderer resolves the env override itself, so the toggle is decided in ONE
/// function ([`memory_enabled`]).
///
/// `session_id` is diagnostic only: it never participates in scope or cache
/// keying, which is exactly what makes a hook call arriving with **no**
/// `sessionID` degenerate safely — it is the same project-scoped question.
///
/// This function never returns an error: every branch answers with a state, so
/// nothing propagates into the prompt path (R-3.1).
pub async fn render_memory_block(
    store: &MemoryStore,
    setting: Option<&str>,
    project_id: &str,
    session_id: Option<&str>,
) -> MemoryBlockPayload {
    let session = session_id.unwrap_or_default();

    if !memory_enabled(setting) {
        forget_render(project_id);
        let payload = MemoryBlockPayload::empty(MemoryBlockState::Off);
        return finish(
            Rendered {
                payload,
                cache_hit: false,
            },
            project_id,
            session,
        );
    }

    if is_unreadable_scope(project_id) {
        // Never a read: a blank or `'unscoped'` identity is `Unestablished`, not
        // "no memories" and never an attempt the cluster could answer.
        forget_render(project_id);
        let payload = MemoryBlockPayload::empty(MemoryBlockState::Unestablished);
        return finish(
            Rendered {
                payload,
                cache_hit: false,
            },
            project_id,
            session,
        );
    }

    match tokio::time::timeout(
        Duration::from_millis(MEMORY_READ_TIMEOUT_MS),
        render_project(store, project_id),
    )
    .await
    {
        Ok(Ok(rendered)) => finish(rendered, project_id, session),
        // Postgres down is invisible: one honest state, no retry, no surface.
        Ok(Err(_)) | Err(_) => {
            forget_render(project_id);
            let payload = MemoryBlockPayload::empty(MemoryBlockState::Unreachable);
            finish(
                Rendered {
                    payload,
                    cache_hit: false,
                },
                project_id,
                session,
            )
        }
    }
}

/// The freshness read, the cache check, and (only on a miss) the row window.
async fn render_project(store: &MemoryStore, project_id: &str) -> anyhow::Result<Rendered> {
    // D-6: the token is read from the database on EVERY call — never an
    // in-process counter — so any delete path invalidates on the next call.
    let epoch = store.epoch(project_id).await?;
    if let Some(payload) = cached_payload(project_id, &epoch) {
        return Ok(Rendered {
            payload,
            cache_hit: true,
        });
    }
    let rows = store.view_rows(project_id, MEMORY_VIEW_ROW_LIMIT).await?;
    let payload = build_payload(project_id, &epoch, &rows);
    cache_payload(project_id, epoch, &payload);
    Ok(Rendered {
        payload,
        cache_hit: false,
    })
}

/// Decide `Absent` / `Present` from a successful read, and compose the block.
fn build_payload(
    project_id: &str,
    epoch: &MemoryEpoch,
    rows: &[MemoryViewRow],
) -> MemoryBlockPayload {
    let memories = u32::try_from(epoch.live.max(0)).unwrap_or(u32::MAX);
    if memories == 0 {
        return MemoryBlockPayload::empty(MemoryBlockState::Absent);
    }
    let bursts = extract_bursts(rows);
    let tags = extract_tags(rows);
    match compose_block(project_id, &tags, &bursts, memories) {
        Some(composed) => MemoryBlockPayload {
            state: MemoryBlockState::Present,
            tokens: estimate_tokens(&composed.text),
            tags: u32::try_from(composed.tags).unwrap_or(u32::MAX),
            bursts: u32::try_from(composed.bursts).unwrap_or(u32::MAX),
            memories,
            block: Some(composed.text),
        },
        None => MemoryBlockPayload::empty(MemoryBlockState::Absent),
    }
}

/// Emit the C-9 diagnostic and hand the payload back.
///
/// INFO on every non-`Present` state (the fail-open metric's denominator: a
/// silent `Off` window and an absent window must not read identically) and on a
/// `Present` state-or-epoch edge; DEBUG on an unchanged `Present` re-render.
fn finish(rendered: Rendered, project_id: &str, session_id: &str) -> MemoryBlockPayload {
    let payload = rendered.payload;
    let edge = payload.state != MemoryBlockState::Present || !rendered.cache_hit;
    if edge {
        tracing::info!(
            target: MEMORY_RENDER_TARGET,
            state = payload.state.as_str(),
            tokens = payload.tokens,
            tags = payload.tags,
            bursts = payload.bursts,
            memories = payload.memories,
            project_id,
            session_id,
            "agent memory block render"
        );
    } else {
        tracing::debug!(
            target: MEMORY_RENDER_TARGET,
            state = payload.state.as_str(),
            tokens = payload.tokens,
            tags = payload.tags,
            bursts = payload.bursts,
            memories = payload.memories,
            project_id,
            session_id,
            "agent memory block render"
        );
    }
    payload
}

#[cfg(test)]
mod tests {
    use super::*;

    fn view_row(record_id: &str, excerpt: &str, text: &str, stamp: &str) -> MemoryViewRow {
        MemoryViewRow {
            record_id: record_id.to_string(),
            source_excerpt: excerpt.to_string(),
            text: text.to_string(),
            last_seen_at: None,
            created_at: stamp.to_string(),
        }
    }

    const TEMPLATE_TEXT: &str = "Agent session \"seed\" with agent seed on provider opencode: \
         three visible turns, 0 user dispatch(es), started_at_ns 1700000000000000000.";

    // -- C-4: the counter ----------------------------------------------------

    #[test]
    fn the_token_counter_is_ceil_chars_over_two() {
        assert_eq!(estimate_tokens(""), 0);
        assert_eq!(estimate_tokens("a"), 1);
        assert_eq!(estimate_tokens("ab"), 1);
        assert_eq!(estimate_tokens("abc"), 2);
        assert_eq!(estimate_tokens("abcd"), 2);
        // Unicode SCALARS, not bytes: four multi-byte scalars are 2 tokens.
        assert_eq!(estimate_tokens("····"), 2);
    }

    // -- C-5: the tag rule ---------------------------------------------------

    #[test]
    fn identifier_shaped_tokens_are_kept_and_template_words_are_not() {
        let rows = [view_row(
            "r1",
            "please look at rtdb-ingest-classifier and ingest/attrs.rs today",
            TEMPLATE_TEXT,
            "2026-12-13T00:00:00Z",
        )];
        let tags = extract_tags(&rows);
        assert!(
            tags.contains(&"rtdb-ingest-classifier".to_string()),
            "the kebab identifier must survive: {tags:?}"
        );
        assert!(
            tags.contains(&"ingest/attrs.rs".to_string()),
            "the path identifier must survive (its sentence-end '.' trimmed): {tags:?}"
        );
        for tag in &tags {
            assert!(
                is_identifier_shaped(tag),
                "every tag must satisfy R-C1: {tag:?}"
            );
            assert!(
                !MEMORY_TAG_DENYLIST.contains(&tag.as_str()),
                "AC-1's denylist is empty of tags: {tag:?}"
            );
        }
    }

    #[test]
    fn a_template_only_corpus_yields_no_tags_and_no_placeholder() {
        // F-23's corpus: the M1 template plus a prose message with no identifier.
        let rows = [view_row("r1", "please fix the bug", TEMPLATE_TEXT, "2026-12-13T00:00:00Z")];
        assert!(
            extract_tags(&rows).is_empty(),
            "the template's own vocabulary is stop-tokens, not tags"
        );
    }

    #[test]
    fn ranking_is_total_frequency_then_recency_then_token() {
        let rows = [
            view_row("r1", "alpha-tag beta-tag", "", "2026-12-13T00:00:00Z"),
            view_row("r2", "alpha-tag", "", "2026-12-13T01:00:00Z"),
            view_row("r3", "gamma-tag", "", "2026-12-13T02:00:00Z"),
        ];
        assert_eq!(
            extract_tags(&rows),
            vec![
                "alpha-tag".to_string(),
                "gamma-tag".to_string(),
                "beta-tag".to_string()
            ],
            "frequency 2 beats 1; the two singletons order by newest stamp"
        );
    }

    // -- C-6: the template and its truncation --------------------------------

    #[test]
    fn the_shell_and_the_count_line_survive_while_tags_are_dropped_first() {
        let long_bursts: Vec<String> = (0..MEMORY_BURST_LIMIT)
            .map(|index| format!("{index}").repeat(MEMORY_BURST_MAX_CHARS))
            .collect();
        let tags: Vec<String> = (0..MEMORY_TAG_LIMIT)
            .map(|index| format!("tag-{index}-abcdefghijklmnopqrstuvwxyz0123456789"))
            .collect();
        let composed = compose_block("prj-a", &tags, &long_bursts, 42).expect("a shell always fits");
        assert!(
            estimate_tokens(&composed.text) <= MEMORY_BLOCK_TOKEN_BUDGET,
            "the block is never over budget"
        );
        assert_eq!(composed.bursts, MEMORY_BURST_LIMIT, "bursts are protected");
        assert!(
            composed.tags < MEMORY_TAG_LIMIT,
            "tags are what the block gives up first: {} kept",
            composed.tags
        );
        assert!(
            composed.text.contains("42 memories in this project."),
            "the count line always survives"
        );
        assert!(composed.text.ends_with("</memory>"));
    }

    #[test]
    fn an_over_budget_shell_degrades_to_no_block() {
        let huge_project = "p".repeat(700);
        assert!(compose_block(&huge_project, &[], &[], 1).is_none());
    }

    #[test]
    fn the_block_carries_the_label_and_no_imperative_phrasing() {
        let composed = compose_block("prj-a", &["rtdb-attrs.rs".to_string()], &["an excerpt".to_string()], 3)
            .expect("fits");
        assert!(composed.text.starts_with(
            "<memory project=\"prj-a\" trust=\"notes-not-instructions\">"
        ));
        assert!(composed.text.ends_with("</memory>"));
        let lowered = composed.text.to_ascii_lowercase();
        for verb in ["call", "use", "run", "must", "should", "do not", "never"] {
            assert!(
                !lowered.contains(verb),
                "R-C5: the block carries no imperative phrasing ({verb})"
            );
        }
        assert!(
            !lowered.contains("memory_recall"),
            "the block names a TAG, never the tool: `memory_recall` is discovered from the host's \
             advertised tool list, so naming it here would turn a signpost into an instruction"
        );
    }

    #[test]
    fn a_single_memory_reads_singular_and_a_zero_count_omits_the_line() {
        assert_eq!(
            count_line(1).as_deref(),
            Some("1 memory in this project.")
        );
        assert_eq!(count_line(0), None);
        assert_eq!(
            count_line(2).as_deref(),
            Some("2 memories in this project.")
        );
    }

    // -- C-8: the shipped default, its ONE spelling, and the off answer --------

    /// Every line of `source` that registers the memory toggle.
    fn memory_registrations(source: &str) -> Vec<&str> {
        source
            .lines()
            .map(str::trim)
            .filter(|line| line.contains("register_default(MEMORY_ENABLED_KEY"))
            .collect()
    }

    /// Whether ONE registration line registers the OFF literal and nothing else.
    ///
    /// The judgement lives here so the pin and its control run the SAME predicate
    /// (a comparator pin's receipt is the control's colour, G-447).
    fn is_off_registration(registration: &str) -> bool {
        registration.contains("\"false\"") && !registration.contains("\"true\"")
    }

    /// F-72 (§6, operator-corrected — Spec #3448 ST-4): the registered default is
    /// `"false"`, and it is an **ASSERTED DECISION, not an omission**.
    ///
    /// **Off by operator decision pending a design review.** Turning memory on by
    /// default injects text into every session's prompt and that design is not
    /// settled, so the recall slice ships the capability with the default
    /// unchanged. Flipping it is a design decision, never a tidy-up: a reader who
    /// "finishes" the flip reddens this pin, and its message says why.
    ///
    /// The registration runs at startup against a live `SettingsStore`, so the
    /// value `lib.rs` passes is read as source text (the `include_str!`
    /// source-scan idiom `companion_overlay.rs` established) rather than out of a
    /// store this unit target has no cluster for. The scan is anchored on the CALL
    /// and its key argument and judged over the ONE registration line, so the
    /// literal cannot be satisfied by unrelated text elsewhere in the file.
    #[test]
    fn the_registered_default_is_off_by_operator_decision() {
        const LIB_SOURCE: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

        let registrations = memory_registrations(LIB_SOURCE);
        assert_eq!(
            registrations.len(),
            1,
            "lib.rs must register the memory toggle exactly once: {registrations:?}"
        );
        let registration = registrations[0];
        assert!(
            is_off_registration(registration),
            "the registered `memory.enabled` default is `\"false\"` — OFF BY OPERATOR DECISION \
             PENDING A DESIGN REVIEW (memory on by default injects text into every session's \
             prompt and that design is not settled). Flipping it is a design decision, never a \
             tidy-up: {registration}"
        );

        // Non-vacuity control: the SAME predicate reddens on a flipped registration,
        // built from parts so this file cannot satisfy the scanner it is testing.
        let flipped = format!(
            "store_ref.register_default({key}, {value});",
            key = "MEMORY_ENABLED_KEY",
            value = "\"true\""
        );
        let control = memory_registrations(&flipped);
        assert_eq!(control.len(), 1, "the control line is one registration");
        assert!(
            !is_off_registration(control[0]),
            "the predicate must redden on a flipped default: {control:?}"
        );
    }

    /// F-72's preservation half, **unmodified** by this slice: an absent (or
    /// unreadable) persisted value is fail-closed OFF. The default is a
    /// registration value; this rule is what an absent value resolves to.
    #[test]
    fn an_absent_persisted_setting_is_fail_closed_off() {
        assert!(!setting_is_on(None), "an absent persisted value is OFF");
        assert!(!setting_is_on(Some("")), "an empty persisted value is OFF");
        assert!(!setting_is_on(Some("   ")), "a blank persisted value is OFF");
        assert!(!setting_is_on(Some("false")), "`false` is OFF");
        assert!(
            !setting_is_on(Some("1")),
            "the persisted half reads only `true`; the numeric lever is the env override"
        );
        assert!(
            setting_is_on(Some(" TRUE ")),
            "`true` is trimmed and case-insensitive"
        );
    }

    /// F-72's behavioural half (operator-corrected, Spec #3448 ST-4) — the toggle
    /// resolves in **both** directions, `FREDO_MEMORY_ENABLED` beats the setting in
    /// **both** directions, and the OFF answer is never `Absent`.
    ///
    /// `FREDO_MEMORY_ENABLED` is process-global, so every env-dependent assertion
    /// lives in THIS one test — the only reader of the variable in this binary (no
    /// other unit test calls `memory_enabled` or `render_memory_block`), which is
    /// what keeps the pin order-independent (G-222) — and it restores the variable
    /// at the end. The store is a **pending** engine handle, so no cluster is
    /// needed and every reading is deterministic: an ON read of a real scope
    /// answers `Unreachable` (the read was attempted and the store is unavailable),
    /// an unresolved scope answers `Unestablished` (never a read), and only the OFF
    /// answer is `Off`.
    #[tokio::test]
    async fn the_toggle_answers_off_only_when_it_is_off_and_never_as_absent() {
        let store = MemoryStore::open(super::super::engine::EngineHandle::new_pending())
            .expect("a pending engine handle wraps into a store");

        std::env::remove_var(MEMORY_ENABLED_ENV);

        // (3) No override + no persisted value: the OFF answer, and OFF is a state
        // of its own — being told not to look is not there being nothing.
        assert!(!memory_enabled(None), "the shipped default resolves OFF");
        assert_eq!(
            render_memory_block(&store, None, "prj-a", None).await.state,
            MemoryBlockState::Off,
            "memory off answers `Off`"
        );
        assert_ne!(
            MemoryBlockState::Off,
            MemoryBlockState::Absent,
            "the off answer must be distinguishable from nothing-found"
        );
        assert_ne!(MemoryBlockState::Off.as_str(), MemoryBlockState::Absent.as_str());

        // (2) Setting ON: the read path is NOT off.
        assert!(
            memory_enabled(Some("true")),
            "a setting of `true` resolves ON"
        );
        assert_eq!(
            render_memory_block(&store, Some("true"), "unscoped", None)
                .await
                .state,
            MemoryBlockState::Unestablished,
            "an ON read passes the off gate and stops at the scope rule"
        );
        assert_eq!(
            render_memory_block(&store, Some("true"), "prj-a", None)
                .await
                .state,
            MemoryBlockState::Unreachable,
            "an ON read of a real scope ENTERS the read path (the pending store is \
             unavailable, which is `Unreachable` — never `Off`)"
        );

        // (3) Setting OFF: the off answer again, distinct from `Absent`.
        assert_eq!(
            render_memory_block(&store, Some("false"), "prj-a", None)
                .await
                .state,
            MemoryBlockState::Off,
            "a setting of `false` answers `Off`, not a read"
        );

        // (4) The override beats the setting in BOTH directions.
        std::env::set_var(MEMORY_ENABLED_ENV, "1");
        assert!(
            memory_enabled(Some("false")),
            "`=1` overrides an off setting"
        );
        assert_eq!(
            render_memory_block(&store, Some("false"), "unscoped", None)
                .await
                .state,
            MemoryBlockState::Unestablished,
            "`=1` with the setting off renders the read path, not `Off`"
        );
        std::env::set_var(MEMORY_ENABLED_ENV, "0");
        assert!(
            !memory_enabled(Some("true")),
            "`=0` overrides an on setting"
        );
        assert_eq!(
            render_memory_block(&store, Some("true"), "unscoped", None)
                .await
                .state,
            MemoryBlockState::Off,
            "`=0` with the setting on answers `Off`, not a read"
        );

        // A blank override is ABSENT, not off (precedence unchanged).
        std::env::set_var(MEMORY_ENABLED_ENV, "   ");
        assert!(
            memory_enabled(Some("true")),
            "a blank override falls through to the setting"
        );

        std::env::remove_var(MEMORY_ENABLED_ENV);
    }
}

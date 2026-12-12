//! Spec #3244 ST-7 — the installed-webview snapshot uplink ("beacon").
//!
//! # The problem this module solves
//!
//! An installed application renders in a **separate `fredoapp://` webview** the
//! host does not own and the main webview cannot read. The companion still needs
//! that app's component snapshot on every turn, and the ONE host→child script
//! channel is `Webview::eval` (fire-and-forget — `theme_push.rs`), which has **no
//! return path**. A host-owned reply *command* is forbidden: the installed tier's
//! ACL surface is pinned to exactly one command (`allow-installed-app-invoke`,
//! `runtime/capability_guard.rs`).
//!
//! The missing **child→host result channel is not a command** — it is the host's
//! **own `fredoapp` scheme handler**. The host `eval`s a reporter (built exactly
//! like [`super::theme_push::apply_theme_statement`]: data serialized into a JS
//! string position, never concatenated into source) into the target
//! `installed-<id>` window; the reporter projects the live DOM with the shared
//! projector and loads a **same-origin sub-resource**,
//! `new Image().src = "/__fredo/beacon?nonce=<n>&d=<base64(json)>"`; the handler
//! ([`super::scheme`], `Route::Beacon`) observes that request and decodes it.
//!
//! This mechanism was **approved by the human (Option A, 2026-11-26)** after a
//! four-option review — `"human selected Option A on 2026-11-26 after reviewing
//! the four-option table."` There is **no new command and no new capability**;
//! nothing under `capabilities/`, `permissions/`, or `runtime/capability_guard.rs`
//! changes.
//!
//! # The ingress is UNTRUSTED input (the human's second condition)
//!
//! A sandboxed document can push bytes at the host, so the ingress is defensive
//! at every step and **fails typed and loud**, never silently:
//!
//! | Bound | Constant | Behaviour on breach |
//! |---|---|---|
//! | Payload size | [`BEACON_MAX_BYTES`] | refused (`oversize`) — never buffered unbounded |
//! | Nonce gate | [`open_nonce`] / single-use | a missing/unknown/replayed nonce is dropped (`missing-nonce` / `unknown-nonce`) |
//! | Nonce TTL | [`BEACON_NONCE_TTL_MS`] | a stale nonce is dropped (`expired`) |
//! | Correlation timeout | [`BEACON_TIMEOUT_MS`] | [`request_agent_snapshot`] abandons the wait (`timeout`) and frees the buffer |
//! | Outstanding set | [`BEACON_NONCE_STORE_CAP`] | oldest-first eviction, so the store is bounded |
//!
//! Every attempt — accepted OR rejected — emits ONE [`BEACON_INGRESS_SPAN_NAME`]
//! span into `telemetry_spans` (the QA's ING-1 receipt; a `telemetry_logs` line
//! is NOT an accepted live receipt — M9).
//!
//! # Chunking seam (the human's first condition — the live gate)
//!
//! The two load-bearing platform assumptions (a same-origin sub-resource load is
//! delivered to the handler WITH the query intact; a ~11 KB URL is accepted) are
//! discharged **live** by the tester. If the platform needs chunking,
//! [`BEACON_CHUNK_MAX_BYTES`] is the declared per-load bound and
//! [`BeaconOutcome::ChunkIncomplete`] is the typed "a chunked beacon never
//! completed" outcome — so a length failure is a small change, not a redesign.
//!
//! # ONE payload kind: the agent snapshot (Spec #3345 ST-4; #3350 ST-6)
//!
//! The uplink carries exactly ONE body: an installed document's **agent snapshot**
//! (`{ appId, components: [{ref, component, label, value, actions}] }`), the
//! reach half of the #3289 contract for a webview that runs no Fredo bundle.
//!
//! * [`ingest`] classifies a decoded body as an agent snapshot — the ONLY kind.
//!   Any other shape (including the retired `{ nodes, truncated }` outline body)
//!   is `malformed`.
//! * [`BeaconIngressSpan`] carries the `kind` discriminator (`"agent-snapshot"`)
//!   on an accepted read, so a receipt names the body it accepted.
//! * [`report_agent_statement`] / [`request_agent_snapshot`] are the reporter
//!   statement and the correlation seam; the injected reporter is
//!   [`AGENT_SEAM_SOURCE`] and it REUSES the shared projector
//!   ([`OUTLINE_PROJECTOR_SOURCE`]) shipped in the same statement.
//!
//! **Spec #3350 ST-6 RETIRED the parallel outline read** — its frontend
//! request/reply event pair, its `{ nodes, truncated }` ingress body and its
//! outline payload kind are gone: two read transports for one question is the
//! accumulation the programme exists to remove. The shared DOM projector, its
//! caps and the lockstep pin are **RETAINED** (the agent seam consumes
//! [`PROJECTOR_GLOBAL`]), so the uplink's bounds, nonce store and route are
//! byte-identical to their pre-retirement shape.
//!
//! No new command and no new capability: the transport is still the host's own
//! `fredoapp` scheme handler, entered through the same `/__fredo/beacon` path.

use std::collections::VecDeque;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Listener, Manager};

use crate::infrastructure::storage::span_store::SpanStore;
use crate::infrastructure::telemetry::TelemetrySpan;

use super::manifest::order_actions::{read_installed_order_actions, InstalledOrderAction};
use super::scheme::{self, ServedResponse};
use super::window;
use super::InstalledAppError;

/// The reserved host path the beacon is delivered to (a same-origin sub-resource
/// load; never an app file — `__fredo/` is host-owned).
pub const BEACON_PATH: &str = "/__fredo/beacon";

/// The reserved path SEGMENT the beacon lives under (mirrors
/// [`super::RESERVED_PATH_SEGMENT`]).
pub const BEACON_SEGMENT: &str = "__fredo";

/// The final path segment of the beacon route (`beacon`, as `bootstrap.js` is
/// `bootstrap.js`).
pub const BEACON_RELATIVE: &str = "beacon";

/// The decoded-payload size bound, in bytes. A payload over the bound is refused
/// (`oversize`) — the host never buffers an unbounded body (human condition 2).
pub const BEACON_MAX_BYTES: usize = 16 * 1024;

/// The per-turn correlation timeout (eval → beacon), in milliseconds. Also the
/// nonce's time-to-live: a nonce is valid ONLY inside its correlation window.
pub const BEACON_TIMEOUT_MS: u64 = 2_000;

/// The nonce's time-to-live — the same window as the correlation timeout, so a
/// nonce that arrives after [`request_agent_snapshot`] has abandoned the wait is
/// `expired`, not silently accepted.
pub const BEACON_NONCE_TTL_MS: u64 = BEACON_TIMEOUT_MS;

/// The cap on outstanding (issued, unconsumed) nonces. Oldest-first eviction keeps
/// the store bounded.
pub const BEACON_NONCE_STORE_CAP: usize = 64;

/// The per-load bound a CHUNKED beacon would use (the chunking seam — declared so
/// a live length failure is a small change, not a redesign).
pub const BEACON_CHUNK_MAX_BYTES: usize = 4 * 1024;

/// The node cap the reporter is told to enforce — the installed-tier mirror of
/// ST-4's `SCREEN_OUTLINE_MAX_NODES` (`screenOutline.ts`). Bound by the carrier
/// contract pin so the two projectors cannot drift.
pub const BEACON_MAX_NODES: usize = 120;

/// The `telemetry_spans` name the QA reads the ingress receipt back by (ING-1).
pub const BEACON_INGRESS_SPAN_NAME: &str = "installed.beacon.ingress";

/// The provider/transport labels on the ingress span (host-local, in-process).
const BEACON_PROVIDER: &str = "fredo";
const BEACON_TRANSPORT: &str = "in_process";

/// The frontend→host request event for an installed app's AGENT SNAPSHOT
/// (Spec #3345 ST-4). The ONLY installed-tier read channel: Spec #3350 ST-6
/// retired the parallel outline event pair, so this event carries the whole
/// installed read. It rides the already-granted event channel, so it adds no
/// command and no capability.
pub const AGENT_REQUEST_EVENT: &str = "fredo:installed-agent:request";
/// The host→frontend correlated reply event for an agent-snapshot request.
pub const AGENT_REPLY_EVENT: &str = "fredo:installed-agent:reply";

/// The agent-snapshot reporter function the agent statement calls (defined in
/// [`AGENT_SEAM_SOURCE`], Spec #3345 ST-4).
pub const REPORT_AGENT_FUNCTION: &str = "__FREDO_REPORT_AGENT__";

/// The projector global the eval statement defines (the installed-tier carrier).
pub const PROJECTOR_GLOBAL: &str = "__FREDO_SIMPLIFY_DOM__";

/// The installed-tier projector source, embedded at compile time and shipped
/// INSIDE the eval statement. Host-authored, so its bytes are trusted by
/// construction (like [`super::scheme::BOOTSTRAP_SCRIPT`]).
pub const OUTLINE_PROJECTOR_SOURCE: &str = include_str!("outline_projector.js");

/// The installed-tier AGENT-SNAPSHOT reporter source (Spec #3345 ST-4),
/// embedded at compile time and shipped INSIDE the agent eval statement beside
/// the shared projector — exactly like [`OUTLINE_PROJECTOR_SOURCE`].
/// Host-authored, so its bytes are trusted by construction.
pub const AGENT_SEAM_SOURCE: &str = include_str!("agent_seam.js");

/// A 1×1 transparent GIF — the tiny image the ingress answers a beacon with, so
/// the child's `new Image()` load completes instead of erroring.
const BEACON_GIF: &[u8] = &[
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00,
    0xFF, 0xFF, 0xFF, 0x21, 0xF9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2C, 0x00, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3B,
];

/// The kind of body a beacon carried (Spec #3345 ST-4). There is exactly ONE
/// kind since Spec #3350 ST-6 retired the parallel outline read; the enum is
/// retained so the wire string and the ingress span's `kind` discriminator stay a
/// named, typed value rather than a bare literal.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BeaconPayloadKind {
    /// `{ appId, components }` — the agent snapshot (Spec #3345 ST-4).
    AgentSnapshot,
}

impl BeaconPayloadKind {
    /// The wire string this kind is named by.
    pub fn as_str(self) -> &'static str {
        match self {
            BeaconPayloadKind::AgentSnapshot => "agent-snapshot",
        }
    }

    /// The `kind` discriminator the ingress span carries. An accepted read names
    /// its body, so a receipt is attributable without reading the payload.
    fn span_kind(self) -> Option<&'static str> {
        match self {
            BeaconPayloadKind::AgentSnapshot => Some(self.as_str()),
        }
    }
}

/// The ingestion outcome of one beacon request — the typed, non-silent result the
/// ingress span carries. `reason()` is the exact string the QA reads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BeaconOutcome {
    /// A valid, unexpired, single-use nonce carried a bounded, well-formed body.
    /// `nodes` is the agent snapshot's component count.
    Accepted {
        bytes: usize,
        nodes: usize,
        kind: BeaconPayloadKind,
    },
    /// The payload exceeded [`BEACON_MAX_BYTES`].
    Oversize { bytes: usize },
    /// No `nonce` query parameter was present.
    MissingNonce,
    /// The nonce was never issued, or has already been consumed (single-use).
    UnknownNonce,
    /// The nonce was past its TTL ([`BEACON_NONCE_TTL_MS`]).
    Expired,
    /// The payload was absent, undecodable, or not a recognised shape.
    Malformed,
    /// A chunked beacon was seen but never completed (the chunking seam).
    ChunkIncomplete,
}

impl BeaconOutcome {
    /// The named reason the QA reads off the ingress span. `"accepted"` on success.
    pub fn reason(&self) -> &'static str {
        match self {
            BeaconOutcome::Accepted { .. } => "accepted",
            BeaconOutcome::Oversize { .. } => "oversize",
            BeaconOutcome::MissingNonce => "missing-nonce",
            BeaconOutcome::UnknownNonce => "unknown-nonce",
            BeaconOutcome::Expired => "expired",
            BeaconOutcome::Malformed => "malformed",
            BeaconOutcome::ChunkIncomplete => "chunk-incomplete",
        }
    }

    /// Was the payload accepted?
    pub fn accepted(&self) -> bool {
        matches!(self, BeaconOutcome::Accepted { .. })
    }
}

/// Why a turn's installed-app snapshot could not be correlated. Typed so the
/// caller surfaces a non-silent failure (R-2c/R-2d), never a blind turn.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BeaconFailure {
    /// The application is not open — there is no document to ask.
    NotOpen,
    /// The reporter was `eval`ed but no beacon arrived inside the timeout.
    Timeout,
    /// The `eval` into the window failed (the document is closing/gone).
    EvalFailed(String),
    /// The application id was malformed or named a built-in.
    InvalidApp(String),
}

impl BeaconFailure {
    /// The named reason the caller surfaces (and the ingress span records).
    pub fn reason(&self) -> &'static str {
        match self {
            BeaconFailure::NotOpen => "not-open",
            BeaconFailure::Timeout => "timeout",
            BeaconFailure::EvalFailed(_) => "eval-failed",
            BeaconFailure::InvalidApp(_) => "invalid-app",
        }
    }
}

// ---------------------------------------------------------------------------
// The nonce store (bounded, single-use, oldest-first)
// ---------------------------------------------------------------------------

struct NonceEntry {
    nonce: String,
    created: Instant,
    /// The validated payload JSON, once a beacon delivered it.
    delivered: Option<String>,
    /// A nonce is single-use: once it has carried a beacon it can never again.
    consumed: bool,
}

fn store() -> &'static Mutex<VecDeque<NonceEntry>> {
    static STORE: OnceLock<Mutex<VecDeque<NonceEntry>>> = OnceLock::new();
    STORE.get_or_init(|| Mutex::new(VecDeque::new()))
}

/// Mint and register a fresh single-use nonce for one correlation window.
///
/// Expired entries are purged first, then the oldest entry is evicted while the
/// store is at its cap — so the outstanding set stays bounded
/// ([`BEACON_NONCE_STORE_CAP`], oldest-first).
pub fn open_nonce() -> String {
    open_nonce_at(Instant::now())
}

/// [`open_nonce`] with an explicit clock, so bounding/eviction is unit-pinned.
pub fn open_nonce_at(now: Instant) -> String {
    let nonce = uuid::Uuid::new_v4().to_string();
    let mut guard = store().lock().expect("the beacon nonce store is never poisoned");
    let ttl = Duration::from_millis(BEACON_NONCE_TTL_MS);
    guard.retain(|entry| now.saturating_duration_since(entry.created) <= ttl);
    while guard.len() >= BEACON_NONCE_STORE_CAP {
        guard.pop_front();
    }
    guard.push_back(NonceEntry {
        nonce: nonce.clone(),
        created: now,
        delivered: None,
        consumed: false,
    });
    nonce
}

/// The current number of outstanding nonces (test/observability helper).
pub fn outstanding_nonces() -> usize {
    store().lock().expect("not poisoned").len()
}

/// Drop a nonce once the correlation window closes ([`request_agent_snapshot`] on
/// timeout), so an abandoned wait leaves no residue.
fn close_nonce(nonce: &str) {
    let mut guard = store().lock().expect("not poisoned");
    guard.retain(|entry| entry.nonce != nonce);
}

/// Take the delivered payload a beacon stored for `nonce`, once.
fn take_delivered(nonce: &str) -> Option<String> {
    let mut guard = store().lock().expect("not poisoned");
    let entry = guard.iter_mut().find(|entry| entry.nonce == nonce)?;
    entry.delivered.take()
}

// ---------------------------------------------------------------------------
// Query parsing + ingestion (pure apart from the nonce store, so unit-testable)
// ---------------------------------------------------------------------------

/// Split a raw query string into decoded `(key, value)` pairs.
///
/// A pair without `=` is a key with an empty value; a malformed percent escape
/// yields `None` for that value (the caller treats it as malformed). Deliberately
/// minimal: the beacon's query has exactly two keys and no `+`-as-space rule
/// (the reporter uses `encodeURIComponent`, which encodes `+` as `%2B`).
fn parse_query(query: &str) -> Vec<(String, Option<String>)> {
    let mut pairs = Vec::new();
    for part in query.split('&') {
        if part.is_empty() {
            continue;
        }
        let (raw_key, raw_value) = match part.split_once('=') {
            Some((key, value)) => (key, Some(value)),
            None => (part, None),
        };
        let key = scheme::percent_decode(raw_key);
        let value = raw_value.and_then(scheme::percent_decode);
        if let Some(key) = key {
            pairs.push((key, value));
        }
    }
    pairs
}

/// The `nonce`/`d` pair a beacon query carries.
fn extract_beacon_params(query: &str) -> (Option<String>, Option<Option<String>>) {
    let mut nonce = None;
    let mut data = None;
    for (key, value) in parse_query(query) {
        match key.as_str() {
            "nonce" => nonce = value,
            "d" => data = Some(value),
            _ => {}
        }
    }
    (nonce, data)
}

/// Validate that a decoded payload is an agent snapshot (`{ appId, components }`).
///
/// `appId` must be a NON-EMPTY string (the snapshot is attributable to exactly one
/// installed application) and `components` an array (an empty array is a legal
/// "exposes none" answer, exactly as `AppSnapshot` allows). The component entries
/// themselves are not re-validated here: the payload is stored as opaque JSON and
/// re-parsed by the caller through its own typed read.
fn agent_snapshot_component_count(value: &serde_json::Value) -> Option<usize> {
    let object = value.as_object()?;
    let app_id = object.get("appId")?.as_str()?;
    if app_id.is_empty() {
        return None;
    }
    let components = object.get("components")?.as_array()?;
    Some(components.len())
}

/// Classify a decoded beacon payload. There is exactly ONE recognised shape — the
/// agent snapshot — since Spec #3350 ST-6 retired the outline body; any other
/// body (including a `{ nodes, truncated }` outline) is not a payload.
fn classify_payload(value: &serde_json::Value) -> Option<(BeaconPayloadKind, usize)> {
    let components = agent_snapshot_component_count(value)?;
    Some((BeaconPayloadKind::AgentSnapshot, components))
}

/// Ingest one beacon request: parse, size-bound, nonce-gate, decode, store.
///
/// Pure apart from the process-wide nonce store, so every outcome is unit-pinned.
/// The returned [`BeaconOutcome`] is exactly what the ingress span records.
pub fn ingest(query: Option<&str>, now: Instant) -> BeaconOutcome {
    let Some(query) = query else {
        return BeaconOutcome::MissingNonce;
    };
    let (nonce, data) = extract_beacon_params(query);
    let Some(nonce) = nonce else {
        return BeaconOutcome::MissingNonce;
    };
    // Base64 expands 3→4, so a payload within the cap is at most ~1.34×; a cap of
    // 2× bounds the raw query string BEFORE any decoding (no unbounded buffering).
    let Some(Some(raw)) = data else {
        return BeaconOutcome::Malformed;
    };
    if raw.len() > BEACON_MAX_BYTES * 2 {
        return BeaconOutcome::Oversize { bytes: raw.len() };
    }

    // Decode the base64 payload the reporter put in the query.
    let decoded = match base64_decode(&raw) {
        Some(decoded) => decoded,
        None => return BeaconOutcome::Malformed,
    };
    if decoded.len() > BEACON_MAX_BYTES {
        return BeaconOutcome::Oversize { bytes: decoded.len() };
    }
    let text = match String::from_utf8(decoded) {
        Ok(text) => text,
        Err(_) => return BeaconOutcome::Malformed,
    };
    let value: serde_json::Value = match serde_json::from_str(&text) {
        Ok(value) => value,
        Err(_) => return BeaconOutcome::Malformed,
    };
    let Some((kind, count)) = classify_payload(&value) else {
        return BeaconOutcome::Malformed;
    };

    ingest_nonce(&nonce, text, count, kind, now)
}

/// The nonce half of ingestion: accept exactly once, inside the TTL.
fn ingest_nonce(
    nonce: &str,
    payload: String,
    count: usize,
    kind: BeaconPayloadKind,
    now: Instant,
) -> BeaconOutcome {
    let ttl = Duration::from_millis(BEACON_NONCE_TTL_MS);
    let mut guard = store().lock().expect("not poisoned");
    let Some(entry) = guard.iter_mut().find(|entry| entry.nonce == nonce) else {
        return BeaconOutcome::UnknownNonce;
    };
    if entry.consumed {
        // Single-use: a replay is not a serve.
        return BeaconOutcome::UnknownNonce;
    }
    if now.saturating_duration_since(entry.created) > ttl {
        return BeaconOutcome::Expired;
    }
    let bytes = payload.len();
    entry.delivered = Some(payload);
    entry.consumed = true;
    BeaconOutcome::Accepted {
        bytes,
        nodes: count,
        kind,
    }
}

/// Standard-alphabet base64 decode (`+`, `/`, `=`), tolerating absent padding.
fn base64_decode(value: &str) -> Option<Vec<u8>> {
    use base64::engine::general_purpose::{STANDARD, STANDARD_NO_PAD};
    use base64::Engine as _;
    STANDARD
        .decode(value)
        .or_else(|_| STANDARD_NO_PAD.decode(value.trim_end_matches('=')))
        .ok()
}

// ---------------------------------------------------------------------------
// The eval statement (built exactly like `theme_push`'s: data at a string position)
// ---------------------------------------------------------------------------

/// Build the AGENT-SNAPSHOT reporter statement (Spec #3345 ST-4) — the ONE
/// reporter statement the host `eval`s into one `installed-*` window.
///
/// The SHARED projector source is shipped FIRST (so the agent seam's call to
/// `window.__FREDO_SIMPLIFY_DOM__` resolves), then [`AGENT_SEAM_SOURCE`], then the
/// reporter call. The nonce is **serialized into a JS string position** — never
/// concatenated raw into source — exactly as
/// [`super::theme_push::apply_theme_statement`] does; the hostile-nonce guarantee
/// lives in [`js_string_literal`], not re-implemented per statement.
pub fn report_agent_statement(nonce: &str) -> Result<String, InstalledAppError> {
    let literal = js_string_literal(nonce)?;
    Ok(format!(
        "{OUTLINE_PROJECTOR_SOURCE}\n{AGENT_SEAM_SOURCE}\n;window.{REPORT_AGENT_FUNCTION}({literal}, {BEACON_MAX_NODES});"
    ))
}

/// Render `value` as the BODY of a single-quoted JS string literal (quotes NOT
/// included) — the ONE escaping rule the reporter statement uses.
///
/// The value is first JSON-serialized (so the child's `JSON.parse` decodes it back
/// byte-exactly), then every `\` and `'` is escaped so the literal can never close
/// early and land the value in a SOURCE position. Data is placed at a string
/// position, never concatenated raw into source.
fn js_string_literal(value: &str) -> Result<String, InstalledAppError> {
    let json = serde_json::to_string(value).map_err(|error| {
        InstalledAppError::new(
            super::InstalledAppRefusalCode::IoError,
            format!("the beacon nonce could not be serialized: {error}"),
        )
    })?;
    let mut literal = String::with_capacity(json.len() + 2);
    literal.push('\'');
    for character in json.chars() {
        match character {
            '\\' => literal.push_str("\\\\"),
            '\'' => literal.push_str("\\'"),
            other => literal.push(other),
        }
    }
    literal.push('\'');
    Ok(literal)
}

// ---------------------------------------------------------------------------
// The ingress receipt (the QA's ING-1 span)
// ---------------------------------------------------------------------------

/// The facts one ingress attempt records. Derived from the attempt itself — never
/// hand-authored.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeaconIngressSpan {
    /// The typed outcome reason (`accepted` / `oversize` / `unknown-nonce` /
    /// `expired` / `timeout` / `missing-nonce` / `malformed` / `chunk-incomplete`).
    pub reason: String,
    /// Was the beacon accepted?
    pub accepted: bool,
    /// The payload byte size seen at the ingress (`0` when no payload arrived).
    pub payload_bytes: i64,
    /// The nonce's age in milliseconds at ingestion (`-1` when unknown).
    pub nonce_age_ms: i64,
    /// The target application id, when the attempt knows it (the timeout/eval leg
    /// does; a raw ingress request does not).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app_id: Option<String>,
    /// The payload-kind discriminator (Spec #3345 ST-4). `Some("agent-snapshot")`
    /// on an accepted read; `None` when no body was accepted (a refused attempt
    /// has no kind to name).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
}

fn now_ns() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos() as i64
}

/// Build the `telemetry_spans` row for one ingress attempt. Pure, so the row shape
/// is pinnable without a store.
pub fn ingress_span_record(facts: &BeaconIngressSpan) -> TelemetrySpan {
    let start = now_ns();
    TelemetrySpan {
        trace_id: uuid::Uuid::new_v4().to_string(),
        span_id: uuid::Uuid::new_v4().to_string(),
        parent_span_id: None,
        span_name: BEACON_INGRESS_SPAN_NAME.to_string(),
        span_kind: "INTERNAL".to_string(),
        start_time_ns: start,
        end_time_ns: Some(start),
        status_code: if facts.accepted { "OK" } else { "ERROR" }.to_string(),
        status_message: if facts.accepted {
            None
        } else {
            Some(facts.reason.clone())
        },
        session_id: facts.app_id.clone().unwrap_or_default(),
        attributes_json: serde_json::to_string(facts).ok(),
        events_json: None,
        provider: Some(BEACON_PROVIDER.to_string()),
        transport: Some(BEACON_TRANSPORT.to_string()),
        event_type: Some(BEACON_INGRESS_SPAN_NAME.to_string()),
        ingested_at: chrono::Utc::now().to_rfc3339(),
    }
}

/// Record an ingress receipt into `telemetry_spans` (best-effort, off the IPC
/// thread). A missing store or a failed insert is logged, never fatal.
pub fn record_ingress(app: &AppHandle, facts: BeaconIngressSpan) {
    let Some(store) = app.try_state::<std::sync::Arc<SpanStore>>() else {
        tracing::warn!(
            target: scheme::TRACE_TARGET,
            reason = %facts.reason,
            "beacon ingress span not recorded: the span store is not managed"
        );
        return;
    };
    let record = ingress_span_record(&facts);
    let store = std::sync::Arc::clone(store.inner());
    tauri::async_runtime::spawn(async move {
        if let Err(error) = store.insert_spans(&[record]).await {
            tracing::warn!(
                target: scheme::TRACE_TARGET,
                error = %error,
                "the beacon ingress span could not be inserted"
            );
        }
    });
}

/// Map an outcome onto the ingress facts (the span shape).
pub fn outcome_facts(outcome: &BeaconOutcome, nonce_age_ms: i64) -> BeaconIngressSpan {
    let payload_bytes = match outcome {
        BeaconOutcome::Accepted { bytes, .. } => *bytes as i64,
        BeaconOutcome::Oversize { bytes } => *bytes as i64,
        _ => 0,
    };
    let kind = match outcome {
        BeaconOutcome::Accepted { kind, .. } => kind.span_kind().map(str::to_string),
        _ => None,
    };
    BeaconIngressSpan {
        reason: outcome.reason().to_string(),
        accepted: outcome.accepted(),
        payload_bytes,
        nonce_age_ms,
        app_id: None,
        kind,
    }
}

// ---------------------------------------------------------------------------
// The serve arm (called by the scheme handler)
// ---------------------------------------------------------------------------

/// Handle one `/__fredo/beacon` request: ingest, record the receipt, answer.
///
/// The response is a tiny opaque image so the child's `new Image()` load
/// completes; the interesting output is the stored snapshot + the ingress span.
pub fn serve_beacon(app: &AppHandle, query: Option<&str>) -> ServedResponse {
    let now = Instant::now();
    let nonce_age_ms = nonce_age(query, now);
    let outcome = ingest(query, now);
    record_ingress(app, outcome_facts(&outcome, nonce_age_ms));

    ServedResponse {
        status: 200,
        content_type: "image/gif",
        body: BEACON_GIF.to_vec(),
        reason: None,
    }
}

/// The age (ms) of the query's nonce, or `-1` when it was never issued.
fn nonce_age(query: Option<&str>, now: Instant) -> i64 {
    let Some(query) = query else {
        return -1;
    };
    let (nonce, _) = extract_beacon_params(query);
    let Some(nonce) = nonce else {
        return -1;
    };
    let guard = store().lock().expect("not poisoned");
    match guard.iter().find(|entry| entry.nonce == nonce) {
        Some(entry) => now.saturating_duration_since(entry.created).as_millis() as i64,
        None => -1,
    }
}

// ---------------------------------------------------------------------------
// The correlation seam (host → child eval, then wait for the beacon)
// ---------------------------------------------------------------------------

/// Ask one open installed application for its current AGENT SNAPSHOT via the
/// beacon (Spec #3345 ST-4; the ONLY installed read since Spec #3350 ST-6).
///
/// Mints a single-use nonce, `eval`s [`report_agent_statement`] into the
/// `installed-<id>` window, and waits up to the timeout for the same-origin
/// sub-resource load to reach the handler. On timeout it abandons the wait, frees
/// the buffer and records a `timeout` ingress receipt carrying
/// `kind = "agent-snapshot"`. Every failure is [`BeaconFailure`] — a typed,
/// non-silent result the caller surfaces (never a blind turn).
pub fn request_agent_snapshot(
    app: &AppHandle,
    app_id: &str,
    timeout: Duration,
) -> Result<serde_json::Value, BeaconFailure> {
    request_via_seam(app, app_id, timeout, report_agent_statement)
}

/// The ONE host→child/child→host correlation: resolve the window, mint a
/// single-use nonce, `eval` the caller's reporter statement, then wait for the
/// same-origin sub-resource load to deliver the stored payload. A timeout
/// abandons the wait, frees the nonce, and records a typed receipt naming the
/// one payload kind this seam carries.
fn request_via_seam(
    app: &AppHandle,
    app_id: &str,
    timeout: Duration,
    build_statement: impl FnOnce(&str) -> Result<String, InstalledAppError>,
) -> Result<serde_json::Value, BeaconFailure> {
    let id = window::normalize_app_id(app_id)
        .map_err(|error| BeaconFailure::InvalidApp(error.detail))?;
    let label = window::installed_app_window_label(&id);
    let Some(webview) = app.get_webview_window(&label) else {
        return Err(BeaconFailure::NotOpen);
    };

    let nonce = open_nonce();
    let statement =
        build_statement(&nonce).map_err(|error| BeaconFailure::EvalFailed(error.detail))?;
    if let Err(error) = webview.eval(&statement) {
        close_nonce(&nonce);
        return Err(BeaconFailure::EvalFailed(error.to_string()));
    }

    let deadline = Instant::now() + timeout;
    loop {
        if let Some(payload) = take_delivered(&nonce) {
            close_nonce(&nonce);
            return serde_json::from_str(&payload).map_err(|_| BeaconFailure::Timeout);
        }
        if Instant::now() >= deadline {
            close_nonce(&nonce);
            record_ingress(
                app,
                BeaconIngressSpan {
                    reason: "timeout".to_string(),
                    accepted: false,
                    payload_bytes: 0,
                    nonce_age_ms: timeout.as_millis() as i64,
                    app_id: Some(id.clone()),
                    kind: Some(BeaconPayloadKind::AgentSnapshot.as_str().to_string()),
                },
            );
            return Err(BeaconFailure::Timeout);
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}

// ---------------------------------------------------------------------------
// The frontend event round-trip (no command: the event channel is already granted)
// ---------------------------------------------------------------------------

/// The request payload the frontend emits for an installed app's agent snapshot
/// (Spec #3345 ST-4).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AgentRequest {
    request_id: String,
    app_id: String,
}

/// The correlated reply the host emits back for an agent-snapshot request.
///
/// `snapshot` is the `AppSnapshot`-shaped JSON (`{ appId, components }`) the
/// seam delivered — the SAME value [`request_agent_snapshot`] parsed off the
/// beacon, passed through unwrapped.
///
/// `orders` is the application's DECLARED order surface (Spec #3291), read by the
/// **host** from the package manifest — never from the document — so it is
/// present even on a reply whose snapshot leg failed (a closed window can still
/// declare). It is an ABSENT key when nothing is declared: an empty declared set,
/// whether the manifest omitted `capabilities.orderActions` or declared
/// `"orderActions": []`, serializes as no key at all — never `null`, never `[]`
/// (G-413).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AgentReply {
    request_id: String,
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    snapshot: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    orders: Option<Vec<InstalledOrderAction>>,
}

/// Build the correlated reply from the snapshot leg's outcome and the
/// HOST-read declaration set.
///
/// The absent-key rule lives here, at the ONE place the reply is assembled: the
/// declaration list is resolved FIRST and an empty list — both producer shapes
/// (`None` and `Some(vec![])`) — becomes `None`, so the field is skipped rather
/// than serialized as `null` or `[]`.
fn agent_reply(
    request_id: &str,
    snapshot: Result<serde_json::Value, BeaconFailure>,
    orders: Vec<InstalledOrderAction>,
) -> AgentReply {
    let (ok, snapshot, reason) = match snapshot {
        Ok(value) => (true, Some(value), None),
        Err(failure) => (false, None, Some(failure.reason().to_string())),
    };
    AgentReply {
        request_id: request_id.to_string(),
        ok,
        snapshot,
        reason,
        orders: if orders.is_empty() { None } else { Some(orders) },
    }
}

/// Install the frontend's installed-tier request listener.
///
/// A companion turn that targets an installed application needs that app's agent
/// snapshot (Spec #3345 ST-4), and there is **no command** for it (the host's own
/// scheme handler is the transport). The frontend therefore emits a request event
/// — already granted to the built-in windows (`core:event:allow-emit`) — and this
/// listener answers with the correlated reply. Registering a listener performs no
/// installed-app work (no window is built, no install directory is read).
///
/// Spec #3350 ST-6 retired the parallel outline listener, so this installs the
/// agent listener ONLY: one read transport, one reply shape.
pub fn install_beacon_listener(app: &AppHandle) {
    install_agent_request_listener(app);
}

/// The agent-snapshot-request listener (Spec #3345 ST-4).
fn install_agent_request_listener(app: &AppHandle) {
    let handle = app.clone();
    app.listen(AGENT_REQUEST_EVENT, move |event| {
        let Ok(request) = serde_json::from_str::<AgentRequest>(event.payload()) else {
            return;
        };
        let handle = handle.clone();
        tauri::async_runtime::spawn_blocking(move || {
            // The declaration is HOST-read from the canonical manifest, PER CALL,
            // before and independently of the snapshot leg (Spec #3291 D-12): a
            // closed window still declares, and no cached set survives the call.
            let orders = super::commands_install::app_data_dir(&handle)
                .map(|data_dir| read_installed_order_actions(&data_dir, &request.app_id))
                .unwrap_or_default();
            let snapshot = request_agent_snapshot(
                &handle,
                &request.app_id,
                Duration::from_millis(BEACON_TIMEOUT_MS),
            );
            let reply = agent_reply(&request.request_id, snapshot, orders);
            let _ = handle.emit(AGENT_REPLY_EVENT, reply);
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The nonce store is PROCESS-GLOBAL (one store per app — the scheme handler
    /// has no other place to keep it), so the tests that exercise it must not
    /// interleave, and each must start from a known-empty store.
    fn locked_store() -> std::sync::MutexGuard<'static, ()> {
        static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let guard = LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        store().lock().expect("not poisoned").clear();
        guard
    }

    fn encode(payload: &str) -> String {
        use base64::engine::general_purpose::STANDARD;
        use base64::Engine as _;
        STANDARD.encode(payload.as_bytes())
    }

    /// An `AppSnapshot`-shaped agent payload, as `agent_seam.js` emits it — the
    /// ONLY payload kind the ingress accepts since Spec #3350 ST-6 retired the
    /// outline body.
    fn agent_snapshot_json(app_id: &str, components: usize) -> String {
        let components: Vec<serde_json::Value> = (0..components)
            .map(|index| {
                serde_json::json!({
                    "ref": format!("component-{index}"),
                    "component": "button",
                    "label": format!("component {index}"),
                    "value": "",
                    "actions": []
                })
            })
            .collect();
        serde_json::to_string(&serde_json::json!({ "appId": app_id, "components": components }))
            .expect("serialize")
    }

    // ── 1. The route ────────────────────────────────────────────────────────

    #[test]
    fn the_beacon_path_is_the_reserved_host_path() {
        assert_eq!(BEACON_PATH, "/__fredo/beacon");
        assert_eq!(BEACON_SEGMENT, "__fredo");
        assert_eq!(BEACON_RELATIVE, "beacon");
        assert!(BEACON_PATH.starts_with('/'));
        assert!(BEACON_PATH.ends_with(BEACON_RELATIVE));
    }

    // ── 2. Nonce acceptance / rejection (single-use, bounded, TTL) ───────────

    #[test]
    fn a_valid_unexpired_nonce_accepts_exactly_once() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let body = agent_snapshot_json("qa3350-installed", 3);
        let query = format!("nonce={nonce}&d={}", encode(&body));

        let first = ingest(Some(&query), now);
        assert_eq!(
            first,
            BeaconOutcome::Accepted {
                bytes: body.len(),
                nodes: 3,
                kind: BeaconPayloadKind::AgentSnapshot,
            }
        );

        // Single-use: the SAME nonce never serves twice.
        let second = ingest(Some(&query), now);
        assert_eq!(second, BeaconOutcome::UnknownNonce);
        close_nonce(&nonce);
    }

    #[test]
    fn an_unknown_nonce_is_dropped() {
        let _guard = locked_store();
        let now = Instant::now();
        let query = format!(
            "nonce=nope-not-issued&d={}",
            encode(&agent_snapshot_json("qa3350-installed", 1))
        );
        assert_eq!(ingest(Some(&query), now), BeaconOutcome::UnknownNonce);
    }

    #[test]
    fn an_expired_nonce_is_dropped() {
        let _guard = locked_store();
        let issued = Instant::now();
        let nonce = open_nonce_at(issued);
        let later = issued + Duration::from_millis(BEACON_NONCE_TTL_MS + 1);
        let query = format!(
            "nonce={nonce}&d={}",
            encode(&agent_snapshot_json("qa3350-installed", 1))
        );
        assert_eq!(ingest(Some(&query), later), BeaconOutcome::Expired);
        close_nonce(&nonce);
    }

    #[test]
    fn a_beacon_with_no_nonce_is_dropped() {
        let _guard = locked_store();
        let now = Instant::now();
        assert_eq!(ingest(None, now), BeaconOutcome::MissingNonce);
        let query = format!("d={}", encode(&agent_snapshot_json("qa3350-installed", 1)));
        assert_eq!(ingest(Some(&query), now), BeaconOutcome::MissingNonce);
    }

    #[test]
    fn an_oversize_payload_is_refused_never_buffered() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let huge = "A".repeat(BEACON_MAX_BYTES * 2 + 1);
        let query = format!("nonce={nonce}&d={huge}");
        match ingest(Some(&query), now) {
            BeaconOutcome::Oversize { bytes } => assert!(bytes > BEACON_MAX_BYTES),
            other => panic!("an oversize payload must be refused, got {other:?}"),
        }
        // The nonce was NOT consumed by the refused payload.
        let good = format!(
            "nonce={nonce}&d={}",
            encode(&agent_snapshot_json("qa3350-installed", 1))
        );
        assert!(ingest(Some(&good), now).accepted());
        close_nonce(&nonce);
    }

    #[test]
    fn the_store_evicts_oldest_first_and_stays_bounded() {
        let _guard = locked_store();
        let now = Instant::now();
        let mut all = Vec::new();
        for _ in 0..(BEACON_NONCE_STORE_CAP + 5) {
            all.push(open_nonce_at(now));
        }
        assert_eq!(outstanding_nonces(), BEACON_NONCE_STORE_CAP);
        // The five oldest are gone; the newest survive.
        for evicted in &all[..5] {
            let query = format!(
                "nonce={evicted}&d={}",
                encode(&agent_snapshot_json("qa3350-installed", 1))
            );
            assert_eq!(ingest(Some(&query), now), BeaconOutcome::UnknownNonce);
        }
        for survivor in &all[5..] {
            let query = format!(
                "nonce={survivor}&d={}",
                encode(&agent_snapshot_json("qa3350-installed", 1))
            );
            assert!(ingest(Some(&query), now).accepted(), "{survivor} must survive");
        }
    }

    // ── 3. Shape validation + query decoding ─────────────────────────────────

    #[test]
    fn a_malformed_payload_is_refused() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        // The last two entries are well-formed JSON that is NOT an agent snapshot:
        // `[1,2,3]` is no object, and `{"nodes":[]}` is the RETIRED outline body
        // (Spec #3350 ST-6) — neither is a payload the ingress classifies.
        for bad in ["not-base64!!", &encode("not json"), &encode("[1,2,3]"), &encode("{\"nodes\":[]}")] {
            let query = format!("nonce={nonce}&d={}", bad.replace('+', "%2B").replace('/', "%2F"));
            let outcome = ingest(Some(&query), now);
            assert!(
                matches!(outcome, BeaconOutcome::Malformed | BeaconOutcome::Oversize { .. }),
                "{bad:?} must be refused, got {outcome:?}"
            );
        }
        close_nonce(&nonce);
    }

    #[test]
    fn a_percent_encoded_payload_round_trips() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let json = agent_snapshot_json("qa3350-installed", 2);
        // The reporter's `encodeURIComponent(base64)` form.
        let b64 = encode(&json);
        let encoded: String = b64
            .chars()
            .map(|c| match c {
                '+' => "%2B".to_string(),
                '/' => "%2F".to_string(),
                '=' => "%3D".to_string(),
                other => other.to_string(),
            })
            .collect();
        let query = format!("nonce={nonce}&d={encoded}");
        assert!(ingest(Some(&query), now).accepted(), "a url-encoded payload must arrive intact");
        close_nonce(&nonce);
    }

    // ── 4. The statement + the projector carrier ─────────────────────────────

    /// The RAW body of `report_agent_statement`'s nonce argument — the text
    /// BETWEEN the single quotes, exactly as the child's JS engine receives it (JS
    /// escapes still in it).
    ///
    /// This is the reader half the round-2 pin lacked: the contract is what the
    /// literal EVALUATES to, not how it is spelled.
    fn nonce_literal_raw_body(statement: &str) -> String {
        let call = ["window.", REPORT_AGENT_FUNCTION, "("].concat();
        let open = statement.find(&call).expect("the reporter call") + call.len();
        assert_eq!(
            statement.as_bytes()[open],
            b'\'',
            "the nonce must sit in a single-quoted JS string literal"
        );
        let suffix = format!("', {BEACON_MAX_NODES});");
        assert!(
            statement.ends_with(&suffix),
            "the call must end exactly `{suffix}`: {statement}"
        );
        statement[open + 1..statement.len() - suffix.len()].to_string()
    }

    /// The JSON text the literal evaluates FROM: the raw body with the JS escapes
    /// removed (`\\` → `\`, `\'` → `'`) — the sibling's technique
    /// (`theme_push.rs`'s statement pins). Feeding this to `serde_json::from_str`
    /// is exactly what the child's `JSON.parse` does at runtime.
    fn nonce_literal_json_text(raw_body: &str) -> String {
        raw_body.replace("\\\\", "\\").replace("\\'", "'")
    }

    /// The nonce carrier's CONTRACT: the statement's literal, evaluated, is the
    /// nonce that was minted — and the child decodes it back to exactly that.
    ///
    /// **Mutations that must turn this red:**
    /// - deleting the child-side decode from `agent_seam.js`'s `decodeNonce`
    ///   reddens [`the_agent_seam_decodes_its_nonce_argument`] (the JS half);
    /// - making `report_agent_statement` emit the nonce bare (dropping the JSON
    ///   serialization) reddens the `json_text` assertion below (the Rust half).
    /// The round-2 pin asserted only that the literal *opened with* `'` — a shape a
    /// broken serialization also has — which is why the defect shipped green.
    #[test]
    fn the_report_agent_statement_literal_evaluates_back_to_the_minted_nonce() {
        let nonce = "abc-123";
        let statement = report_agent_statement(nonce).expect("statement");

        // The projector is shipped INSIDE the statement (one algorithm, two carriers).
        assert!(statement.contains(PROJECTOR_GLOBAL));
        assert!(statement.contains("simplifyDom"));
        // ...and the reporter is called once, with the node cap, in the shipped shape.
        let call = ["window.", REPORT_AGENT_FUNCTION, "("].concat();
        assert_eq!(
            statement.matches(&call).count(),
            1,
            "exactly ONE reporter call, never a second uplink path"
        );

        // THE CONTRACT: the literal's body IS the JSON-quoted nonce, so a reader
        // that JSON-decodes it (the seam's `JSON.parse`) gets the minted nonce
        // back. Shape alone (`starts with a quote`) is what blessed the defect.
        let raw = nonce_literal_raw_body(&statement);
        let json_text = nonce_literal_json_text(&raw);
        assert_eq!(
            serde_json::to_string(nonce).expect("json"),
            json_text,
            "the literal body must be the JSON text of the nonce"
        );
        let decoded: String = serde_json::from_str(&json_text).expect("the literal body is JSON");
        assert_eq!(decoded, nonce, "the literal must evaluate back to the minted nonce");
        // Non-vacuity: the JSON text really is QUOTED, so a carrier that forgot the
        // decode would present `"abc-123"` (with the quotes) — the shipped defect.
        assert!(json_text.starts_with('"') && json_text.ends_with('"'));
        assert_ne!(json_text, nonce, "a quoted carrier must differ from the bare nonce");
    }

    /// The CHILD-SIDE half of the carrier: the shipped `agent_seam.js` must DEFINE
    /// the reporter the statement calls **and decode its argument** in
    /// `decodeNonce`, before the nonce reaches the wire.
    ///
    /// This is a guard against SILENT RE-REMOVAL of the decode — **not** the truth
    /// proof. The truth proof is the round-trip pin above plus the live accepted
    /// uplink (an `installed.beacon.ingress` row with `reason=accepted`): cargo has
    /// no JS runtime, so no Rust assertion can evaluate the child's source.
    ///
    /// Spec #3350 ST-6 moved this pin off the retired `bootstrap.js` reporter and
    /// onto `AGENT_SEAM_SOURCE`'s `decodeNonce` — the surviving child-side decode.
    #[test]
    fn the_agent_seam_decodes_its_nonce_argument() {
        let source = AGENT_SEAM_SOURCE;
        let definition = format!("window.{REPORT_AGENT_FUNCTION} = function");
        assert!(
            source.contains(&definition),
            "agent_seam.js must define {definition}"
        );
        // `decodeNonce` is the ONE place the seam turns the host's JSON-text
        // argument back into the minted nonce.
        let decode_at = source
            .find("function decodeNonce(")
            .unwrap_or_else(|| panic!("agent_seam.js must define decodeNonce"));
        let parse_at = source[decode_at..]
            .find("JSON.parse(nonce)")
            .map(|offset| offset + decode_at)
            .unwrap_or_else(|| {
                panic!(
                    "decodeNonce must JSON.parse its argument (the host `eval`s JSON text, so a \
                     raw carrier presents a nonce the host never minted and every beacon is \
                     rejected `unknown-nonce`)"
                )
            });
        // ...and the reporter CALLS it (a definition nobody calls would satisfy a
        // presence check vacuously), before it puts the nonce on the wire.
        let call_at = source[decode_at..]
            .find("= decodeNonce(nonce)")
            .map(|offset| offset + decode_at)
            .unwrap_or_else(|| panic!("the reporter must call decodeNonce(nonce)"));
        let wire = "image.src";
        let wire_at = source
            .find(wire)
            .unwrap_or_else(|| panic!("the seam must issue the beacon load ({wire})"));
        assert!(
            decode_at < parse_at,
            "the JSON decode must live inside decodeNonce"
        );
        assert!(
            parse_at < call_at && call_at < wire_at,
            "the decode must precede the reporter's wire use (decode {parse_at}, call {call_at}, wire {wire_at})"
        );
        // ...and the bootstrap keeps its own theme entry point (the sibling
        // precedent this carrier shape was copied from) — a drift there would be a
        // second, silent carrier bug in a file this retirement does not touch.
        assert!(
            scheme::BOOTSTRAP_SCRIPT.contains("window.__FREDO_APPLY_THEME__"),
            "bootstrap.js must keep the theme push entry point"
        );
    }

    /// The installed-tier carrier and the main-webview projector are the SAME
    /// algorithm: a drift in the caps, the name precedence, or the tag sets
    /// reddens this pin. Both sources are read at compile time.
    #[test]
    fn the_installed_carrier_and_the_main_webview_projector_agree() {
        let main_webview =
            include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/shared/app-intelligibility/screenOutline.ts"));

        // The caps.
        assert!(main_webview.contains("SCREEN_OUTLINE_MAX_NODES = 120"));
        assert_eq!(BEACON_MAX_NODES, 120, "the installed carrier's node cap must match");
        assert!(main_webview.contains("SCREEN_OUTLINE_MAX_NAME_CHARS = 120"));
        assert!(OUTLINE_PROJECTOR_SOURCE.contains("MAX_NAME_CHARS = 120"));

        // The name precedence, in order.
        let precedence = ["aria-label", "alt", "title", "placeholder"];
        let main_positions: Vec<usize> = precedence
            .iter()
            .map(|key| main_webview.find(&format!("attribute('{key}')")).expect("main precedence"))
            .collect();
        assert!(main_positions.windows(2).all(|pair| pair[0] < pair[1]));
        let source_positions: Vec<usize> = precedence
            .iter()
            .map(|key| OUTLINE_PROJECTOR_SOURCE.find(key).unwrap_or_else(|| panic!("{key} in carrier")))
            .collect();
        assert!(source_positions.windows(2).all(|pair| pair[0] < pair[1]));

        // Both skip hidden subtrees and project interactive/named nodes only.
        for token in ["aria-hidden", "simplifyDom", "truncated"] {
            assert!(main_webview.contains(token), "main carrier lost {token}");
            assert!(OUTLINE_PROJECTOR_SOURCE.contains(token), "installed carrier lost {token}");
        }
    }

    // ── 5. The ingesr receipt ────────────────────────────────────────────────

    #[test]
    fn the_ingress_span_names_itself_and_carries_the_typed_reason() {
        let record = ingress_span_record(&BeaconIngressSpan {
            reason: "oversize".to_string(),
            accepted: false,
            payload_bytes: 40_000,
            nonce_age_ms: 5,
            app_id: Some("qa3244-untaught".to_string()),
            kind: None,
        });
        assert_eq!(record.span_name, BEACON_INGRESS_SPAN_NAME);
        assert_eq!(record.span_name, "installed.beacon.ingress");
        assert_eq!(record.status_code, "ERROR");
        assert_eq!(record.status_message.as_deref(), Some("oversize"));
        assert_eq!(record.session_id, "qa3244-untaught");
        let stored: serde_json::Value =
            serde_json::from_str(record.attributes_json.as_deref().expect("attrs")).expect("json");
        assert_eq!(stored["reason"], serde_json::json!("oversize"));
        assert_eq!(stored["accepted"], serde_json::json!(false));
        assert_eq!(stored["payloadBytes"], serde_json::json!(40_000));
    }

    #[test]
    fn an_accepted_ingress_records_ok_and_the_payload_size() {
        let facts = outcome_facts(
            &BeaconOutcome::Accepted {
                bytes: 8192,
                nodes: 42,
                kind: BeaconPayloadKind::AgentSnapshot,
            },
            3,
        );
        assert_eq!(facts.reason, "accepted");
        assert!(facts.accepted);
        assert_eq!(facts.payload_bytes, 8192);
        let record = ingress_span_record(&facts);
        assert_eq!(record.status_code, "OK");
        assert!(record.status_message.is_none());
    }

    #[test]
    fn every_outcome_maps_to_the_plans_reason_string() {
        assert_eq!(
            BeaconOutcome::Accepted {
                bytes: 0,
                nodes: 0,
                kind: BeaconPayloadKind::AgentSnapshot,
            }
            .reason(),
            "accepted"
        );
        assert_eq!(BeaconOutcome::Oversize { bytes: 1 }.reason(), "oversize");
        assert_eq!(BeaconOutcome::MissingNonce.reason(), "missing-nonce");
        assert_eq!(BeaconOutcome::UnknownNonce.reason(), "unknown-nonce");
        assert_eq!(BeaconOutcome::Expired.reason(), "expired");
        assert_eq!(BeaconOutcome::Malformed.reason(), "malformed");
        assert_eq!(BeaconOutcome::ChunkIncomplete.reason(), "chunk-incomplete");
        assert_eq!(BeaconFailure::Timeout.reason(), "timeout");
        assert_eq!(BeaconFailure::NotOpen.reason(), "not-open");
    }

    // ── 6. The agent-snapshot read (Spec #3345 ST-4) ─────────────────────────

    /// The QA's installed-leg predicate: an accepted agent-snapshot ingress
    /// carries `kind = "agent-snapshot"` and `status_code = "OK"`.
    #[test]
    fn an_agent_snapshot_payload_is_accepted_and_names_its_kind() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let body = agent_snapshot_json("qa3345-installed", 2);
        let query = format!("nonce={nonce}&d={}", encode(&body));

        let outcome = ingest(Some(&query), now);
        assert_eq!(
            outcome,
            BeaconOutcome::Accepted {
                bytes: body.len(),
                nodes: 2,
                kind: BeaconPayloadKind::AgentSnapshot,
            }
        );

        let facts = outcome_facts(&outcome, 4);
        assert_eq!(facts.kind.as_deref(), Some("agent-snapshot"));
        let record = ingress_span_record(&facts);
        assert_eq!(record.span_name, BEACON_INGRESS_SPAN_NAME);
        assert_eq!(record.status_code, "OK");
        let stored: serde_json::Value =
            serde_json::from_str(record.attributes_json.as_deref().expect("attrs")).expect("json");
        assert_eq!(stored["kind"], serde_json::json!("agent-snapshot"));
        assert_eq!(stored["reason"], serde_json::json!("accepted"));
        assert_eq!(stored["accepted"], serde_json::json!(true));
        close_nonce(&nonce);
    }

    /// There is exactly ONE recognised payload shape (Spec #3350 ST-6 retired the
    /// outline body), and a body that is not an agent snapshot is refused.
    #[test]
    fn a_foreign_body_is_malformed() {
        let snapshot = serde_json::json!({ "appId": "x", "components": [] });
        assert!(agent_snapshot_component_count(&snapshot).is_some());
        assert_eq!(
            classify_payload(&snapshot),
            Some((BeaconPayloadKind::AgentSnapshot, 0))
        );

        // The RETIRED outline body is no longer a payload (the ingress classifies
        // one kind), and a body with neither shape is refused.
        let retired_outline = serde_json::json!({ "nodes": [], "truncated": false });
        assert!(agent_snapshot_component_count(&retired_outline).is_none());
        assert_eq!(classify_payload(&retired_outline), None);
        assert_eq!(classify_payload(&serde_json::json!([1, 2, 3])), None);
        assert_eq!(
            classify_payload(&serde_json::json!({ "components": [] })),
            None,
            "an agent snapshot with no appId must not classify"
        );
        assert_eq!(
            classify_payload(&serde_json::json!({ "appId": "", "components": [] })),
            None,
            "an agent snapshot with an EMPTY appId must not classify"
        );
        assert_eq!(
            classify_payload(&serde_json::json!({ "appId": "x", "components": {} })),
            None,
            "components must be an array"
        );
    }

    /// The agent statement ships the SHARED projector (so the seam's reuse
    /// resolves), the agent seam, and exactly ONE reporter call; the nonce still
    /// round-trips through the shared literal rule.
    #[test]
    fn the_report_agent_statement_ships_the_projector_the_seam_and_one_call() {
        let nonce = "abc-123";
        let statement = report_agent_statement(nonce).expect("statement");

        // The shared projector is shipped FIRST, then the agent seam.
        assert!(statement.contains(PROJECTOR_GLOBAL), "the shared projector must ship");
        let projector_at = statement.find(PROJECTOR_GLOBAL).expect("projector");
        let seam_at = statement
            .find("window.__FREDO_REPORT_AGENT__ = function")
            .expect("the agent seam must be shipped");
        assert!(projector_at < seam_at, "the projector must precede the seam");

        // Exactly ONE reporter call, with the node cap. The token includes the
        // opening quote of the nonce literal, so a doc-comment mention of the
        // function name can never be mistaken for the call.
        let call = ["window.", REPORT_AGENT_FUNCTION, "('"].concat();
        assert_eq!(
            statement.matches(&call).count(),
            1,
            "exactly ONE agent reporter call, never a second uplink path"
        );

        // The nonce carrier's contract, through the SHARED literal rule.
        let call_at = statement.find(&call).expect("call") + call.len();
        let suffix = format!("', {BEACON_MAX_NODES});");
        assert!(statement.ends_with(&suffix), "the call must end `{suffix}`: {statement}");
        let raw = &statement[call_at..statement.len() - suffix.len()];
        let json_text = nonce_literal_json_text(raw);
        let decoded: String = serde_json::from_str(&json_text).expect("literal body is JSON");
        assert_eq!(decoded, nonce, "the agent literal must evaluate back to the nonce");
    }

    /// The seam is host-authored, carries no framework/API transport, and takes
    /// the SAME `/__fredo/beacon` uplink the shared projector serves.
    #[test]
    fn the_agent_seam_reuses_the_projector_and_takes_the_beacon_uplink() {
        assert!(AGENT_SEAM_SOURCE.contains(PROJECTOR_GLOBAL));
        assert!(AGENT_SEAM_SOURCE.contains("/__fredo/beacon"));
        assert!(AGENT_SEAM_SOURCE.contains("new Image()"));
        assert!(AGENT_SEAM_SOURCE.contains("__fredo-config"), "the seam reads appId from the config block");
        // No alternate transports and no framework.
        assert!(!AGENT_SEAM_SOURCE.contains("@tauri-apps/api"));
        assert!(!AGENT_SEAM_SOURCE.contains("fetch("));
        assert!(!AGENT_SEAM_SOURCE.contains("XMLHttpRequest"));
        assert!(!AGENT_SEAM_SOURCE.contains("import("));
    }

    /// The argument-vector/escape contract is now SHARED: `js_string_literal`
    /// escapes a hostile value for BOTH statements (a drift here would silently
    /// break the agent carrier too).
    #[test]
    fn a_hostile_nonce_cannot_escape_the_agent_string_literal() {
        let nonce = "a'\\\u{2028}</script>\"b";
        let statement = report_agent_statement(nonce).expect("statement");
        let call = ["window.", REPORT_AGENT_FUNCTION, "('"].concat();
        let open = statement.find(&call).expect("call") + call.len();
        let suffix = format!("', {BEACON_MAX_NODES});");
        let raw = &statement[open..statement.len() - suffix.len()];
        let characters: Vec<char> = raw.chars().collect();
        for (index, character) in characters.iter().enumerate() {
            if *character != '\'' {
                continue;
            }
            assert!(
                index > 0 && characters[index - 1] == '\\',
                "an unescaped quote at char {index} could close the agent literal: {statement}"
            );
        }
        let decoded: String =
            serde_json::from_str(&nonce_literal_json_text(raw)).expect("still valid JSON");
        assert_eq!(decoded, nonce, "the hostile value round-trips byte-exactly");
    }

    // ── 7. The declared order surface on the reply (Spec #3291, ST-2) ───────

    const ORDER_APP_ID: &str = "qa3291-installed";

    /// One valid declaration row, in the manifest's own wire shape.
    fn order_row() -> serde_json::Value {
        serde_json::json!({
            "id": "notes.create",
            "label": "Create note",
            "description": "Create a note with the given text.",
            "risk": "changing",
            "undoable": true,
            "args": [{ "name": "text", "type": "string", "required": true }]
        })
    }

    /// A canonical `manifestVersion: 2` manifest; `order_actions` omits the key
    /// when `None` and writes the DECLARED ARRAY when `Some` (so the two
    /// producer shapes — absent and `[]` — are both expressible).
    fn v2_manifest(order_actions: Option<serde_json::Value>) -> serde_json::Value {
        let mut capabilities = serde_json::json!({ "version": 1 });
        if let Some(rows) = order_actions {
            capabilities["orderActions"] = rows;
        }
        serde_json::json!({
            "manifestVersion": 2,
            "id": ORDER_APP_ID,
            "displayName": "QA 3291",
            "version": "1.0.0",
            "engines": { "fredo": ">=0.1.0" },
            "entry": { "document": "index.html", "module": "main.js" },
            "capabilities": capabilities
        })
    }

    /// An install root holding `<id>/manifest.json` — the canonical copy the host
    /// re-reads per call. Returns the app-data dir (the tempdir keeps it alive).
    fn install_root_with(manifest: &serde_json::Value) -> tempfile::TempDir {
        let data_dir = tempfile::tempdir().expect("tempdir");
        let app_dir = data_dir.path().join("installed-apps").join(ORDER_APP_ID);
        std::fs::create_dir_all(&app_dir).expect("mkdir");
        std::fs::write(
            app_dir.join("manifest.json"),
            serde_json::to_vec_pretty(manifest).expect("serialize manifest"),
        )
        .expect("write manifest");
        data_dir
    }

    /// Rewrite the canonical manifest of an existing install root.
    fn rewrite_manifest(data_dir: &std::path::Path, manifest: &serde_json::Value) {
        let app_dir = data_dir.join("installed-apps").join(ORDER_APP_ID);
        std::fs::write(
            app_dir.join("manifest.json"),
            serde_json::to_vec_pretty(manifest).expect("serialize manifest"),
        )
        .expect("rewrite manifest");
    }

    /// A snapshot the seam would have delivered, for the success leg.
    fn delivered_snapshot() -> serde_json::Value {
        serde_json::json!({ "appId": ORDER_APP_ID, "components": [] })
    }

    /// F-4 (a)/(b)/(c): the absent-key rule, proven on the SERIALIZED payload —
    /// an absent declared list and a declared-empty list both serialize as NO
    /// `orders` key, and a present list serializes its exact record shape.
    #[test]
    fn the_orders_key_is_absent_when_nothing_is_declared() {
        // (a) the manifest omits `capabilities.orderActions`.
        let absent = install_root_with(&v2_manifest(None));
        let orders = read_installed_order_actions(absent.path(), ORDER_APP_ID);
        assert!(orders.is_empty(), "an absent key declares nothing");
        let wire = serde_json::to_string(&agent_reply("req-a", Ok(delivered_snapshot()), orders))
            .expect("serialize");
        assert!(
            !wire.contains("\"orders\""),
            "an absent declaration set must serialize as NO orders key: {wire}"
        );

        // (b) the manifest DECLARES the empty list — `Some(vec![])` on the
        // producer side — and the wire shape is IDENTICAL.
        let declared_empty = install_root_with(&v2_manifest(Some(serde_json::json!([]))));
        let orders = read_installed_order_actions(declared_empty.path(), ORDER_APP_ID);
        assert!(orders.is_empty(), "a declared-empty list is zero actions");
        let wire = serde_json::to_string(&agent_reply("req-b", Ok(delivered_snapshot()), orders))
            .expect("serialize");
        assert!(
            !wire.contains("\"orders\""),
            "a DECLARED EMPTY set must also serialize as NO orders key: {wire}"
        );
    }

    /// F-4 (c): a present declaration serializes exactly one record with the record
    /// key set (no routing field), camelCase, `consequence` omitted when unset.
    #[test]
    fn a_declared_order_surface_serializes_its_records() {
        let data_dir = install_root_with(&v2_manifest(Some(serde_json::json!([order_row()]))));
        let orders = read_installed_order_actions(data_dir.path(), ORDER_APP_ID);
        assert_eq!(orders.len(), 1, "one declared row is read");
        let wire = serde_json::to_string(&agent_reply("req-c", Ok(delivered_snapshot()), orders))
            .expect("serialize");
        let reply: serde_json::Value = serde_json::from_str(&wire).expect("the reply parses");
        let records = reply["orders"].as_array().expect("orders is an array");
        assert_eq!(records.len(), 1);
        let record = records[0].as_object().expect("a record object");
        let mut keys: Vec<&str> = record.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(keys, ["args", "description", "id", "label", "risk", "undoable"]);
        assert_eq!(
            record.get("capability"),
            None,
            "a declaration carries no routing field (D-10)"
        );
        assert_eq!(record["risk"], serde_json::json!("changing"));
    }

    /// F-4 (d): a reply whose snapshot leg FAILED still carries the declaration —
    /// the declaration is host-read from the manifest, not from the document.
    #[test]
    fn a_failed_snapshot_leg_still_carries_the_declaration() {
        let data_dir = install_root_with(&v2_manifest(Some(serde_json::json!([order_row()]))));
        let orders = read_installed_order_actions(data_dir.path(), ORDER_APP_ID);
        let reply = agent_reply("req-d", Err(BeaconFailure::NotOpen), orders);
        assert!(!reply.ok);
        assert!(reply.snapshot.is_none(), "a failed leg carries no snapshot");
        assert_eq!(reply.reason.as_deref(), Some("not-open"));
        assert_eq!(
            reply.orders.as_ref().map(Vec::len),
            Some(1),
            "a closed window can still declare"
        );
    }

    /// F-4 edge: the read has NO cache — a manifest rewritten on disk is observed
    /// on the next call.
    #[test]
    fn the_declaration_read_is_per_call() {
        let data_dir = install_root_with(&v2_manifest(None));
        assert!(
            read_installed_order_actions(data_dir.path(), ORDER_APP_ID).is_empty(),
            "nothing is declared yet"
        );

        rewrite_manifest(
            data_dir.path(),
            &v2_manifest(Some(serde_json::json!([order_row()]))),
        );
        assert_eq!(
            read_installed_order_actions(data_dir.path(), ORDER_APP_ID).len(),
            1,
            "the NEW declaration is read on the next call — no cached set survives"
        );
    }

    /// An unreadable install declares nothing: the reply falls back to the absent
    /// key rather than an optimistic or partial set.
    #[test]
    fn an_unreadable_manifest_declares_nothing_on_the_reply() {
        let data_dir = tempfile::tempdir().expect("tempdir");
        let orders = read_installed_order_actions(data_dir.path(), ORDER_APP_ID);
        assert!(orders.is_empty());
        let wire = serde_json::to_string(&agent_reply("req-e", Ok(delivered_snapshot()), orders))
            .expect("serialize");
        assert!(!wire.contains("\"orders\""));
    }
}

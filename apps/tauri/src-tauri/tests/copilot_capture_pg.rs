//! Spec #2933 ST-4 — GitHub Copilot CLI capture: the deterministic mocked path
//! and the regression/coexistence harness (EARS R-4.1, R-4.2, R-1.1–R-1.3,
//! R-2.1–R-2.6, R-3.1, R-3.2, R-5.1, R-5.2).
//!
//! ## What this module proves (test-only — NO product code, NO `AppHandle`,
//! ## NO network, NO `copilot` binary, NO paid tier)
//!
//! 1. **The full attribute → row mapping** (the plan's §3 table): the committed
//!    `fixtures/copilot_cli/*.json` fixtures are loaded with `include_str!` and
//!    fed through the REAL [`IngestClassifier`] composed exactly like the live
//!    path (`RtdbStore` → `RtdbCache` → `SubscriptionRegistry` → `FlushLoop` →
//!    `Rtdb` → `IngestClassifier`). Every field is asserted against the fixture
//!    values: provider token exactly `copilot_cli`, `sessionId` from
//!    `gen_ai.conversation.id`, `model`, the PER-CALL absolute
//!    `promptTokens`/`completionTokens` (the cumulative-delta derivation is
//!    bypassed for `copilot_cli`), `cacheReadTokens` absent, tool
//!    name/args/result/success/error/duration, and the session `totalTokens`
//!    fallback over `gen_ai.usage.input_tokens + output_tokens`.
//! 2. **The content-off degradation discriminator** (R-3.2): with content
//!    disabled the structural rows still exist while the content keys are
//!    ABSENT from `rawJson` and the canonical content fields are null; the
//!    content-on control populates both — so the degradation is distinguishishable
//!    from a broken extractor.
//! 3. **Provider coexistence/isolation** (R-5.1/R-5.2): an OpenCode-shaped
//!    envelope AND the Copilot fixture are fed into ONE classifier — the
//!    `open_code` rows keep their exact field set/shape, the `copilot_cli` rows
//!    are disjoint in session/correlation identity, and no row's provider flips.
//! 4. **Replay idempotency** (R-4.1/R-4.2): a replayed identical export is a
//!    content no-op — no duplicate composite key, no seq inflation.
//!
//! The fixtures were overwritten (Spec #2933 Phase-0 probe) from the REAL
//! Copilot CLI 1.0.88 capture — resource `service.name = copilot-cli` /
//! `service.version = 1.0.88`, scope `github.copilot`, span names
//! `invoke_agent` / `chat auto` / `execute_tool <tool>`, and the real
//! attribute key set (`gen_ai.request.model`, `gen_ai.usage.cache_read.input_tokens`,
//! `gen_ai.tool.call.id`/`type`, `gen_ai.provider.name`). The suite itself
//! never depends on the real `copilot` binary (the recorded capture is the
//! input, not a test dependency).
//!
//! ## Session-root replay guard (the limitation this harness surfaced — FIXED)
//!
//! The across-classifier replay (the restart shape — F-11) is FULLY idempotent.
//! Within ONE classifier instance, a replayed export originally RE-MINTED the
//! ROOT session span's correlation id: `resolve_span_correlation_id`
//! special-cased `OP_SESSION` to `resolve_correlation_id`, which allocates a
//! fresh per-turn id for an Init-state span whenever a turn counter exists.
//! The chat/tool spans ARE span-keyed (the ST9 guard) and replayed as content
//! no-ops; only the session root landed at a NEW `(sessionId, correlationId)`
//! key — a second `agent_session_rows` row at the same `startedAtNs` (R-4.2).
//!
//! **Fixed (provider-scoped, R-4.2 / QA R-4):** the classifier now routes the
//! promoted `copilot_cli` session root through the SAME span-keyed guard as
//! every other span, so a replay reuses the id the span already resolved to
//! for this classifier instance (`ingest.rs::resolve_span_correlation_id`).
//! The guard is byte-identical to the session-keyed route on the FIRST sight
//! of the root, and it is scoped to the `copilot_cli` token so the OpenCode
//! `run_agent` root keeps its historical session-keyed resolution unchanged
//! (R-5.1/AC5). Pinned by
//! [`replayed_copilot_session_root_stays_one_row_within_one_classifier`] and
//! [`opencode_shaped_replay_output_stays_unchanged`].


use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};

use fredo_lib::infrastructure::storage::{EngineHandle, PgEngine, StoreEngine};
use fredo_lib::PgRuntime;

use telemetry_domain::event::Transport;
use fredo_lib::infrastructure::rtdb::cache::RtdbCache;
use fredo_lib::infrastructure::rtdb::commands::Rtdb;
use fredo_lib::infrastructure::rtdb::flush::{FlushLoop, RowEmitter};
use telemetry_domain::classifier::IngestClassifier;
use fredo_lib::infrastructure::rtdb::project::RowDelivery;
use telemetry_domain::rows::{
    AgentSessionRow, ChatRow, ToolUseRow, AGENT_SESSION_FIELDS, CHAT_FIELDS, TOOL_USE_FIELDS,
};
use fredo_lib::infrastructure::rtdb::store::RtdbStore;
use fredo_lib::infrastructure::rtdb::subscriptions::SubscriptionRegistry;

// ── Committed fixtures (ST-1) — the deterministic mocked-path input ──────────

const CONTENT_ON: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/infrastructure/rtdb/fixtures/copilot_cli/content-on.json"));
const CONTENT_OFF: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/infrastructure/rtdb/fixtures/copilot_cli/content-off.json"));
const TOOL_FAILURE: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/infrastructure/rtdb/fixtures/copilot_cli/tool-failure.json"));
const SESSION_ONLY: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/infrastructure/rtdb/fixtures/copilot_cli/session-only.json"));
/// Spec #2933 ST-4R: the REAL split-turn shape — one user turn across TWO
/// `chat` spans (dispatch: user text + `tool_call` output; continuation:
/// `tool`-role input + assistant text) with an `execute_tool` span inside the
/// dispatch span's window. Ids/timing recorded from the real Copilot CLI turn.
const TURN_SPLIT: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/infrastructure/rtdb/fixtures/copilot_cli/turn-split.json"));

/// Fixture session ids (from `gen_ai.conversation.id`).
const SESSION_CONTENT_ON: &str = "ses_copilot_fixture_1";
const SESSION_CONTENT_OFF: &str = "ses_copilot_fixture_2";
const SESSION_TOOL_FAILURE: &str = "ses_copilot_fixture_3";
const SESSION_SESSION_ONLY: &str = "ses_copilot_fixture_4";
/// Split-turn fixture session id.
const SESSION_TURN_SPLIT: &str = "e2e-copilotsplit2933";
/// The exchange's user prompt — carried on BOTH chat rows of the split turn.
const TURN_SPLIT_PROMPT: &str = "Read hello.txt and reply with its exact contents.";
/// The continuation row's assistant text.
const TURN_SPLIT_REPLY: &str = "fredo-copilot-2933-sentinel";
/// Correlation ids for the split-turn fixture spans (root → chat#1 → tool → chat#2).
const TURN_SPLIT_ROOT_CORR: &str = "e2e-copilotsplit2933_1";
const TURN_SPLIT_DISPATCH_CORR: &str = "e2e-copilotsplit2933_2";
const TURN_SPLIT_TOOL_CORR: &str = "e2e-copilotsplit2933_3";
const TURN_SPLIT_CONTINUATION_CORR: &str = "e2e-copilotsplit2933_4";

// ── Harness — the SAME composition the live classifier is built with ────────

type Sink = Arc<Mutex<Vec<RowDelivery>>>;

/// Compose the REAL classifier over a throwaway store — mirrors the live
/// `RtdbStore → RtdbCache → SubscriptionRegistry → FlushLoop → Rtdb →
/// IngestClassifier` wiring (the `make_classifier()` composition used by the
/// classifier's own unit tests). Test-only: the emitter captures deliveries
/// into a `Vec` (no IPC, no `AppHandle`).
async fn make_classifier(pool: &sqlx::PgPool) -> (Arc<IngestClassifier>, Arc<Rtdb>, Sink) {
    let handle = EngineHandle::new_pending();
    let store = Arc::new(RtdbStore::open(handle.clone()).expect("open store"));
    handle.install(StoreEngine::Postgres(Arc::new(PgEngine {
        pool: pool.clone(),
        url: String::new(),
    })));
    store.ensure_schema().await.expect("schema");
    let (cache, _rx) = RtdbCache::new(store);
    let registry = Arc::new(SubscriptionRegistry::new());
    let sink: Sink = Arc::new(Mutex::new(Vec::new()));
    let capture = Arc::clone(&sink);
    let emitter: RowEmitter = Arc::new(move |deliveries: &[RowDelivery], _marker: Option<&str>| {
        capture
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .extend_from_slice(deliveries);
    });
    let flush = Arc::new(FlushLoop::new(emitter));
    let rtdb = Arc::new(Rtdb::new(cache, registry, flush));
    // Spec #3201 ST-7g: the classifier takes the `Arc<dyn RowSink>` port; the typed
    // binding is the unsizing coercion site (no box, no adapter).
    let sink_view: Arc<dyn telemetry_domain::RowSink> = rtdb.clone();
    let classifier = Arc::new(IngestClassifier::new(sink_view));
    (classifier, rtdb, sink)
}

/// Feed one committed fixture (an OTLP/JSON envelope) through the real
/// classifier. Returns the classifier's row-mutation count.
async fn ingest_fixture(classifier: &IngestClassifier, fixture: &str) -> usize {
    let raw: Value = serde_json::from_str(fixture).expect("committed fixture is valid JSON");
    classifier.ingest_otlp(Transport::OtlpHttp, &raw).await
}

async fn feed(classifier: &IngestClassifier, raw: &Value) -> usize {
    classifier.ingest_otlp(Transport::OtlpHttp, raw).await
}

async fn chat(rtdb: &Rtdb, session: &str, corr: &str) -> ChatRow {
    rtdb
        .cache()
        .get_chat(session, corr).await
        .expect("read chat row")
        .expect("chat row exists")
}

async fn tool(rtdb: &Rtdb, session: &str, corr: &str) -> ToolUseRow {
    rtdb
        .cache()
        .get_tool_use(session, corr).await
        .expect("read tool row")
        .expect("tool row exists")
}

async fn session_row(rtdb: &Rtdb, session: &str, corr: &str) -> AgentSessionRow {
    rtdb
        .cache()
        .get_agent_session(session, corr).await
        .expect("read session row")
        .expect("session row exists")
}

async fn chat_keys(rtdb: &Rtdb, session: &str) -> Vec<(String, String)> {
    rtdb
        .cache()
        .chat_keys_for_session(session).await
        .expect("chat keys")
}

async fn tool_keys(rtdb: &Rtdb, session: &str) -> Vec<(String, String)> {
    rtdb
        .cache()
        .tool_keys_for_session(session).await
        .expect("tool keys")
}

async fn session_keys(rtdb: &Rtdb, session: &str) -> Vec<(String, String)> {
    rtdb
        .cache()
        .agent_session_keys_for_session(session).await
        .expect("session keys")
}

/// Assert a row's serialized shape is EXACTLY the canonical field set (R-5.1:
/// the OpenCode row shape is unchanged — no added/removed fields).
fn assert_field_set<T: serde::Serialize>(row: &T, expected: &[&str], label: &str) {
    let value = serde_json::to_value(row).expect("serialize row");
    let actual: BTreeSet<String> = value
        .as_object()
        .expect("row serializes to an object")
        .keys()
        .cloned()
        .collect();
    let expected: BTreeSet<String> = expected.iter().map(|f| (*f).to_string()).collect();
    assert_eq!(actual, expected, "{label} must carry exactly the canonical field set");
}

/// OTLP attribute builder (stringValue) — fixture-shaped.
fn attr(key: &str, value: &str) -> Value {
    json!({ "key": key, "value": { "stringValue": value } })
}

/// OTLP attribute builder (intValue) — fixture-shaped.
fn attr_num(key: &str, value: i64) -> Value {
    json!({ "key": key, "value": { "intValue": value } })
}

/// An OpenCode-shaped OTLP export (`service.name = "fredo-opencode-plugin"` →
/// provider token `open_code`) under a DISTINCT session id — the R-5 isolation
/// control. Mirrors the plugin's real attribute shapes.
fn opencode_envelope() -> Value {
    let session = "ses_opencode_baseline";
    opencode_envelope_spans(vec![
        json!({
            "name": "run_agent",
            "traceId": "aaf7651916cd43dd8448eb211c803100",
            "spanId": "aaad6b7169203001",
            "startTimeUnixNano": "1000000000",
            "endTimeUnixNano": "9000000000",
            "attributes": [
                attr("gen_ai.operation.name", "run_agent"),
                attr("session.id", session),
                attr("gen_ai.agent.name", "opencode"),
                attr_num("total_tokens", 59_200),
                attr_num("total_messages", 12),
                json!({ "key": "total_cost_usd", "value": { "doubleValue": 0.42 } })
            ]
        }),
        json!({
            "name": "llm",
            "traceId": "aaf7651916cd43dd8448eb211c803100",
            "spanId": "aaad6b7169203002",
            "startTimeUnixNano": "1100000000",
            "endTimeUnixNano": "4000000000",
            "attributes": [
                attr("gen_ai.operation.name", "chat"),
                attr("session.id", session),
                attr("gen_ai.input.messages",
                     "[{\"role\":\"user\",\"parts\":[{\"type\":\"text\",\"content\":\"What is the weather?\"}]}]"),
                attr("gen_ai.output.messages",
                     "[{\"role\":\"assistant\",\"parts\":[{\"type\":\"text\",\"content\":\"The weather is sunny.\"}]}]"),
                attr("gen_ai.response.model", "claude-sonnet-4"),
                attr_num("gen_ai.usage.input_tokens", 100),
                attr_num("gen_ai.usage.output_tokens", 50),
                attr_num("gen_ai.usage.cache_read.input_tokens", 512_000)
            ]
        }),
        json!({
            "name": "execute_tool bash",
            "traceId": "aaf7651916cd43dd8448eb211c803100",
            "spanId": "aaad6b7169203003",
            "startTimeUnixNano": "4100000000",
            "endTimeUnixNano": "4220000000",
            "attributes": [
                attr("gen_ai.operation.name", "execute_tool"),
                attr("session.id", session),
                attr("gen_ai.tool.name", "bash"),
                attr("gen_ai.tool.call.arguments", "{\"command\":\"ls\"}"),
                attr("gen_ai.tool.call.result", "file1 file2"),
                json!({ "key": "tool.success", "value": { "boolValue": true } }),
                attr_num("duration_ms", 120)
            ]
        }),
    ])
}

/// Build an OpenCode-resource (`fredo-opencode-plugin` → `open_code`) OTLP
/// envelope around spans — the provider-isolation control's envelope builder.
fn opencode_envelope_spans(spans: Vec<Value>) -> Value {
    json!({
        "resourceSpans": [{
            "resource": { "attributes": [ attr("service.name", "fredo-opencode-plugin") ] },
            "scopeSpans": [{ "spans": spans }]
        }]
    })
}

/// The four spans of the committed split-turn fixture (root, chat#1, tool,
/// chat#2), in fixture order — for the two-POST ordering leg.
fn turn_split_spans() -> Vec<Value> {
    let raw: Value = serde_json::from_str(TURN_SPLIT).expect("turn-split fixture is valid JSON");
    raw["resourceSpans"][0]["scopeSpans"][0]["spans"]
        .as_array()
        .expect("turn-split fixture carries a span array")
        .clone()
}

/// Build a Copilot-resource envelope around spans (fixture resource identity).
fn copilot_envelope(spans: Vec<Value>) -> Value {
    json!({
        "resourceSpans": [{
            "resource": { "attributes": [ attr("service.name", "copilot-cli") ] },
            "scopeSpans": [{ "spans": spans }]
        }]
    })
}

// ── R-1.1–R-1.3 / R-2.1–R-2.6: the full content-on attribute → row mapping ──

async fn content_on_fixture_maps_the_full_copilot_field_set(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    let ingested = ingest_fixture(&classifier, CONTENT_ON).await;
    assert!(ingested >= 3, "session + chat + tool rows must classify");

    // ── session root (`invoke_agent` → AgentSessionRow, provider-scoped) ────
    let session = session_row(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_1").await;
    assert_eq!(session.provider.as_deref(), Some("copilot_cli"));
    assert_eq!(
        session.total_tokens,
        Some(1_350),
        "session total falls back to gen_ai.usage.input_tokens + output_tokens (1200 + 150); \
         the live-verified `invoke_agent` root carries the SESSION TOTAL (the sum of the per-call chat inputs)"
    );
    assert_eq!(session.total_messages, None, "Copilot emits no message count");
    assert_eq!(session.total_cost_usd, None, "Copilot emits no cost");
    assert_eq!(
        session.agent_name.as_deref(),
        None,
        "the live capture emits no `gen_ai.agent.name` for the builtin agent → agentName absent \
         (real-shape correction: the pre-capture fixture assumed `copilot`)"
    );
    // Spec #3142 HD-2 / ST-7: RE-CUT deliberately. This assertion used to pin
    // `RowState::Init`, which copied REQ-609's DELIVERY exception (a session span
    // is delivered as `EventState::Init` so `SpanCollector` keeps it in
    // `active_spans`) onto the ROW. REQ-11 governs the row: the fixture's
    // `run_agent` root is a COMPLETED span (`endTimeUnixNano: "9000000000"`,
    // fixture `:241`), so its agent-session row is now terminal. The delivery
    // path is unchanged — see `row_event_state_from_op`'s doc and the
    // `opencode_shaped_replay_output_stays_unchanged` correlation control, which
    // stays green precisely because the ROW state is derived separately from the
    // correlation-minting input.
    assert_eq!(
        session.state,
        telemetry_domain::rows::RowState::Response,
        "a completed session span derives a terminal (Response) ROW (REQ-11 on the \
         row); REQ-609 keeps its subject on the delivery path"
    );
    assert_eq!(session.started_at_ns, Some(1_000_000_000));
    assert_eq!(session.ended_at_ns, Some(9_000_000_000));
    assert_field_set(&session, AGENT_SESSION_FIELDS, "agent_session row");

    // ── chat turn (`chat` → ChatRow; PER-CALL absolute tokens) ──────────────
    let chat_row = chat(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_2").await;
    assert_eq!(chat_row.provider.as_deref(), Some("copilot_cli"));
    assert_eq!(
        chat_row.user_message.as_deref(),
        Some("Add a doc comment to src/main.rs"),
        "userMessage from gen_ai.input.messages"
    );
    assert_eq!(
        chat_row.agent_reply.as_deref(),
        Some("I will add the doc comment."),
        "agentReply from gen_ai.output.messages"
    );
    assert_eq!(
        chat_row.prompt_tokens,
        Some(1_200),
        "Copilot chat input is the PER-CALL absolute value, never a delta"
    );
    assert_eq!(chat_row.completion_tokens, Some(150));
    assert_eq!(
        chat_row.cache_read_tokens, None,
        "the cumulative-delta path is bypassed for copilot_cli → cacheReadTokens absent"
    );
    assert_eq!(chat_row.cost_usd, None, "Copilot emits no per-turn cost");
    assert_eq!(chat_row.model.as_deref(), Some("gpt-4o"));
    assert_eq!(chat_row.state, telemetry_domain::rows::RowState::Response);
    assert_field_set(&chat_row, CHAT_FIELDS, "chat row");

    // content-on ⇒ the content keys are PRESENT in rawJson (the R-3.2 control).
    assert!(
        chat_row.raw_json.contains("gen_ai.input.messages"),
        "content-on chat rawJson must carry the content keys"
    );
    assert!(chat_row.raw_json.contains("gen_ai.output.messages"));

    // ── tool call (`execute_tool` → ToolUseRow) ─────────────────────────────
    let tool_row = tool(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_3").await;
    assert_eq!(tool_row.provider.as_deref(), Some("copilot_cli"));
    assert_eq!(tool_row.tool_name.as_deref(), Some("readFile"));
    assert_eq!(tool_row.tool_success, Some(true), "completed without error.type → success");
    assert_eq!(tool_row.tool_error, None);
    assert_eq!(tool_row.duration_ms, Some(500), "duration derived from span timing");
    assert_eq!(
        tool_row.tool_input_json.as_deref(),
        Some("{\"path\":\"src/main.rs\"}"),
        "tool arguments from gen_ai.tool.call.arguments"
    );
    assert_eq!(
        tool_row.tool_output_json.as_deref(),
        Some("\"fn main() {}\""),
        "tool result from gen_ai.tool.call.result"
    );
    assert_field_set(&tool_row, TOOL_USE_FIELDS, "tool-use row");
    assert!(tool_row.raw_json.contains("gen_ai.tool.call.arguments"));
}

// ── R-3.1 / R-3.2: content-off degradation (structural rows, no content) ─────

async fn content_off_fixture_degrades_structurally_and_leaves_content_keys_absent(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    ingest_fixture(&classifier, CONTENT_OFF).await;

    // Structural rows still exist in ALL three classes.
    let session = session_row(&rtdb, SESSION_CONTENT_OFF, "ses_copilot_fixture_2_1").await;
    assert_eq!(session.provider.as_deref(), Some("copilot_cli"));
    assert_eq!(session.total_tokens, Some(790), "700 + 90 session total fallback");
    assert_eq!(
        session.agent_name.as_deref(),
        None,
        "no `gen_ai.agent.name` in the live capture → agentName absent (documented degradation)"
    );

    let chat_row = chat(&rtdb, SESSION_CONTENT_OFF, "ses_copilot_fixture_2_2").await;
    assert_eq!(chat_row.provider.as_deref(), Some("copilot_cli"));
    assert_eq!(chat_row.prompt_tokens, Some(700));
    assert_eq!(chat_row.completion_tokens, Some(90));
    assert_eq!(chat_row.model.as_deref(), Some("gpt-4o"));
    assert_eq!(chat_row.user_message, None, "content-off → userMessage absent");
    assert_eq!(chat_row.agent_reply, None, "content-off → agentReply absent");

    let tool_row = tool(&rtdb, SESSION_CONTENT_OFF, "ses_copilot_fixture_2_3").await;
    assert_eq!(tool_row.provider.as_deref(), Some("copilot_cli"));
    assert_eq!(tool_row.tool_name.as_deref(), Some("readFile"));
    assert_eq!(tool_row.tool_success, Some(true), "structural outcome survives content-off");
    assert_eq!(tool_row.duration_ms, Some(500));
    assert_eq!(tool_row.tool_input_json, None, "content-off → tool arguments absent");
    assert_eq!(tool_row.tool_output_json, None, "content-off → tool result absent");

    // R-3.2 binding discriminator: the content keys are ABSENT from rawJson —
    // the documented degradation, NOT a broken extractor (which would leave the
    // keys present with a null canonical field).
    for row_raw in [&chat_row.raw_json, &tool_row.raw_json, &session.raw_json] {
        for key in [
            "gen_ai.input.messages",
            "gen_ai.output.messages",
            "gen_ai.tool.call.arguments",
            "gen_ai.tool.call.result",
        ] {
            assert!(
                !row_raw.contains(key),
                "content-off rawJson must be free of the content key `{key}`"
            );
        }
    }
}

// ── R-2.5: tool-failure outcome derived from `error.type` + span timing ──────

async fn tool_failure_fixture_maps_failure_outcome_error_and_duration(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    ingest_fixture(&classifier, TOOL_FAILURE).await;

    let session = session_row(&rtdb, SESSION_TOOL_FAILURE, "ses_copilot_fixture_3_1").await;
    assert_eq!(session.total_tokens, Some(680), "600 + 80 session total fallback");

    let chat_row = chat(&rtdb, SESSION_TOOL_FAILURE, "ses_copilot_fixture_3_2").await;
    assert_eq!(chat_row.prompt_tokens, Some(600));
    assert_eq!(chat_row.completion_tokens, Some(80));

    let tool_row = tool(&rtdb, SESSION_TOOL_FAILURE, "ses_copilot_fixture_3_3").await;
    assert_eq!(tool_row.tool_name.as_deref(), Some("applyPatch"));
    assert_eq!(
        tool_row.tool_success,
        Some(false),
        "error.type present → failure (Copilot-native outcome signal)"
    );
    assert_eq!(tool_row.tool_error.as_deref(), Some("ToolExecutionError"));
    assert_eq!(tool_row.duration_ms, Some(500), "duration from span timing");
}

// ── R-4.2 / partial exchange: chat-only never leaves an orphan or partial row ─

async fn session_only_fixture_produces_no_tool_row(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    ingest_fixture(&classifier, SESSION_ONLY).await;

    let session = session_row(&rtdb, SESSION_SESSION_ONLY, "ses_copilot_fixture_4_1").await;
    assert_eq!(session.total_tokens, Some(400), "350 + 50 session total fallback");

    let chat_row = chat(&rtdb, SESSION_SESSION_ONLY, "ses_copilot_fixture_4_2").await;
    assert_eq!(chat_row.user_message.as_deref(), Some("What does src/main.rs do?"));
    assert_eq!(chat_row.agent_reply.as_deref(), Some("It is the entry point."));
    assert_eq!(chat_row.prompt_tokens, Some(350));
    assert_eq!(chat_row.completion_tokens, Some(50));

    assert!(
        tool_keys(&rtdb, SESSION_SESSION_ONLY).await.is_empty(),
        "a chat-only exchange must not fabricate a tool row"
    );
}

/// A partial exchange delivered out of order (chat before the session root)
/// still yields a coherent row, and the later session root neither orphans nor
/// duplicates the chat row (R-4.2 "no partial row that later double-writes").
async fn out_of_order_partial_exchange_stays_coherent_without_duplicates(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    let session = "ses_copilot_partial";
    let chat_span = json!({
        "name": "chat auto",
        "traceId": "baf7651916cd43dd8448eb211c803200",
        "spanId": "bbad6b7169204001",
        "startTimeUnixNano": "1000000000",
        "endTimeUnixNano": "4000000000",
        "attributes": [
            attr("gen_ai.operation.name", "chat"),
            attr("gen_ai.conversation.id", session),
            attr("gen_ai.response.model", "gpt-4o"),
            attr_num("gen_ai.usage.input_tokens", 200),
            attr_num("gen_ai.usage.output_tokens", 30)
        ]
    });
    let session_span = json!({
        "name": "invoke_agent",
        "traceId": "baf7651916cd43dd8448eb211c803200",
        "spanId": "bbad6b7169204002",
        "startTimeUnixNano": "500000000",
        "endTimeUnixNano": "9000000000",
        "attributes": [
            attr("gen_ai.operation.name", "invoke_agent"),
            attr("gen_ai.conversation.id", session),
            attr_num("gen_ai.usage.input_tokens", 200),
            attr_num("gen_ai.usage.output_tokens", 30)
        ]
    });

    // Response before init: the chat row lands first, alone.
    feed(&classifier, &copilot_envelope(vec![chat_span.clone()])).await;
    let chat_keys_before = chat_keys(&rtdb, session).await;
    assert_eq!(chat_keys_before.len(), 1, "one chat row, no orphan");
    let chat_before = chat(&rtdb, session, &chat_keys_before[0].1).await;
    assert!(session_keys(&rtdb, session).await.is_empty(), "no session row yet");

    // The session root arrives later — the chat row is untouched.
    feed(&classifier, &copilot_envelope(vec![session_span])).await;
    assert_eq!(chat_keys(&rtdb, session).await.len(), 1, "no duplicate chat row");
    assert_eq!(
        chat(&rtdb, session, &chat_keys_before[0].1).await,
        chat_before,
        "the earlier chat row is byte-identical after the late session root"
    );
    assert_eq!(session_keys(&rtdb, session).await.len(), 1, "exactly one session row");
}

// ── R-5.1 / R-5.2: OpenCode unchanged + no cross-provider contamination ──────

async fn opencode_and_copilot_rows_coexist_without_cross_contamination(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    feed(&classifier, &opencode_envelope()).await;
    ingest_fixture(&classifier, CONTENT_ON).await;

    // ── OpenCode baseline: exact field shape, provider `open_code` ──────────
    let oc_session = session_row(&rtdb, "ses_opencode_baseline", "ses_opencode_baseline_1").await;
    assert_eq!(oc_session.provider.as_deref(), Some("open_code"));
    assert_eq!(oc_session.total_tokens, Some(59_200), "OpenCode flat total_tokens stays primary");
    assert_eq!(oc_session.total_messages, Some(12));
    assert_eq!(oc_session.total_cost_usd, Some(0.42));
    assert_field_set(&oc_session, AGENT_SESSION_FIELDS, "OpenCode agent_session row");

    let oc_chat = chat(&rtdb, "ses_opencode_baseline", "ses_opencode_baseline_2").await;
    assert_eq!(oc_chat.provider.as_deref(), Some("open_code"));
    assert_eq!(oc_chat.user_message.as_deref(), Some("What is the weather?"));
    assert_eq!(oc_chat.agent_reply.as_deref(), Some("The weather is sunny."));
    assert_eq!(oc_chat.prompt_tokens, Some(100), "OpenCode cumulative-delta path unchanged");
    assert_eq!(oc_chat.completion_tokens, Some(50));
    assert_eq!(oc_chat.model.as_deref(), Some("claude-sonnet-4"));
    assert_eq!(
        oc_chat.cache_read_tokens,
        Some(512_000),
        "OpenCode cache-read delta path unchanged"
    );
    assert_field_set(&oc_chat, CHAT_FIELDS, "OpenCode chat row");

    let oc_tool = tool(&rtdb, "ses_opencode_baseline", "ses_opencode_baseline_3").await;
    assert_eq!(oc_tool.provider.as_deref(), Some("open_code"));
    assert_eq!(oc_tool.tool_name.as_deref(), Some("bash"));
    assert_eq!(oc_tool.tool_success, Some(true));
    assert_eq!(oc_tool.duration_ms, Some(120), "OpenCode flat duration_ms stays primary");
    assert_eq!(oc_tool.tool_input_json.as_deref(), Some("{\"command\":\"ls\"}"));
    assert_eq!(oc_tool.tool_output_json.as_deref(), Some("file1 file2"));
    assert_field_set(&oc_tool, TOOL_USE_FIELDS, "OpenCode tool-use row");

    // ── Identity disjointness: no shared session/correlation keys ───────────
    let copilot_sessions: BTreeSet<String> = [
        SESSION_CONTENT_ON,
    ]
    .iter()
    .map(|s| (*s).to_string())
    .collect();
    let opencode_sessions: BTreeSet<String> = ["ses_opencode_baseline"]
        .iter()
        .map(|s| (*s).to_string())
        .collect();
    assert!(
        copilot_sessions.is_disjoint(&opencode_sessions),
        "provider session namespaces must not collide"
    );

    for (session, corr) in chat_keys(&rtdb, SESSION_CONTENT_ON).await {
        assert!(session.starts_with("ses_copilot_fixture_"), "copilot chat key session");
        assert_ne!(session, "ses_opencode_baseline");
        assert_eq!(chat(&rtdb, &session, &corr).await.provider.as_deref(), Some("copilot_cli"));
    }
    for (session, corr) in chat_keys(&rtdb, "ses_opencode_baseline").await {
        assert_eq!(chat(&rtdb, &session, &corr).await.provider.as_deref(), Some("open_code"));
    }

    // ── No provider flips on a replayed export ──────────────────────────────
    feed(&classifier, &opencode_envelope()).await;
    assert_eq!(
        session_row(&rtdb, "ses_opencode_baseline", "ses_opencode_baseline_1").await
            .provider
            .as_deref(),
        Some("open_code")
    );
    assert_eq!(
        chat(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_2").await.provider.as_deref(),
        Some("copilot_cli"),
        "a replayed OpenCode export must never restamp Copilot rows"
    );
}

// ── R-4.1 / R-4.2: replayed identical export is idempotent ──────────────────

/// The restart shape (the canonical deterministic duplicate-export replay, and
/// exactly the F-11 "restart Fredo and re-ingest" expectation): a FRESH
/// classifier over the SAME store re-derives byte-identical keys/content, so
/// every write is a content no-op — no duplicate composite key, no seq bump.
async fn replayed_identical_copilot_export_is_idempotent_across_classifiers(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    ingest_fixture(&classifier, CONTENT_ON).await;

    let chat_before = chat(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_2").await;
    let tool_before = tool(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_3").await;
    let session_before = session_row(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_1").await;
    let counts_before = rtdb.cache().store().row_counts().await.expect("counts");

    // A fresh classifier (the process-restart shape) replaying the same export.
    let restart_sink: Arc<dyn telemetry_domain::RowSink> = rtdb.clone();
    let restarted = Arc::new(IngestClassifier::new(restart_sink));
    ingest_fixture(&restarted, CONTENT_ON).await;

    assert_eq!(
        rtdb.cache().store().row_counts().await.expect("counts"),
        counts_before,
        "an identical replay must not add a row in any table"
    );
    assert_eq!(chat_keys(&rtdb, SESSION_CONTENT_ON).await.len(), 1, "one chat row per composite key");
    assert_eq!(tool_keys(&rtdb, SESSION_CONTENT_ON).await.len(), 1, "one tool row per composite key");
    assert_eq!(session_keys(&rtdb, SESSION_CONTENT_ON).await.len(), 1, "one session row");

    let chat_after = chat(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_2").await;
    let tool_after = tool(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_3").await;
    let session_after = session_row(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_1").await;
    assert_eq!(chat_after, chat_before, "chat row unchanged (incl. seq)");
    assert_eq!(tool_after, tool_before, "tool row unchanged (incl. seq)");
    assert_eq!(session_after, session_before, "session row unchanged (incl. seq)");
    assert_eq!(chat_after.seq, chat_before.seq, "no seq inflation on an unchanged row");
}

/// Span-keyed idempotency within ONE classifier (the duplicate-export retry
/// case): the ST9 one-correlation-per-span guard makes the CHAT and TOOL rows
/// replay as content no-ops — same composite key, same seq.
async fn duplicate_span_keyed_rows_dedup_within_one_classifier(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    ingest_fixture(&classifier, CONTENT_ON).await;

    let chat_before = chat(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_2").await;
    let tool_before = tool(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_3").await;

    // The identical export again, through the SAME classifier.
    ingest_fixture(&classifier, CONTENT_ON).await;

    let chat_after = chat(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_2").await;
    let tool_after = tool(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_3").await;
    assert_eq!(chat_after.correlation_id, chat_before.correlation_id);
    assert_eq!(tool_after.correlation_id, tool_before.correlation_id);
    assert_eq!(chat_after.seq, chat_before.seq, "chat seq unchanged on replay");
    assert_eq!(tool_after.seq, tool_before.seq, "tool seq unchanged on replay");
    assert_eq!(chat_after, chat_before);
    assert_eq!(tool_after, tool_before);
    assert_eq!(chat_keys(&rtdb, SESSION_CONTENT_ON).await.len(), 1);
    assert_eq!(tool_keys(&rtdb, SESSION_CONTENT_ON).await.len(), 1);
}

/// R-4.2 / QA R-4 (the gap this spec closes): within ONE classifier instance a
/// replayed Copilot export must NOT re-mint the promoted session ROOT's
/// correlation id. The `copilot_cli` root is span-keyed (ST-2 promotion + the
/// ST9 guard), so the replay reuses the id the span already resolved to and
/// the session lands at exactly ONE `(sessionId, correlationId)` key — no
/// second `agent_session_rows` row at the same `startedAtNs`, and re-running is
/// a content no-op.
async fn replayed_copilot_session_root_stays_one_row_within_one_classifier(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    ingest_fixture(&classifier, CONTENT_ON).await;

    let baseline = session_row(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_1").await;
    let keys_before = session_keys(&rtdb, SESSION_CONTENT_ON).await;
    assert_eq!(keys_before.len(), 1, "the first capture is a single session row");
    let counts_before = rtdb.cache().store().row_counts().await.expect("counts");

    // The identical export replayed through the SAME classifier (duplicate
    // export / late re-export).
    ingest_fixture(&classifier, CONTENT_ON).await;

    assert_eq!(
        session_keys(&rtdb, SESSION_CONTENT_ON).await,
        keys_before,
        "the replay reuses the root's correlation id — no parallel (sessionId, correlationId) key"
    );
    assert_eq!(
        rtdb.cache().store().row_counts().await.expect("counts"),
        counts_before,
        "the replay adds no row in any table"
    );
    let after = session_row(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_1").await;
    assert_eq!(after, baseline, "the session row is a content no-op (incl. seq)");
    assert_eq!(after.seq, baseline.seq, "no seq inflation on replay");
    assert_eq!(after.started_at_ns, Some(1_000_000_000));

    // A THIRD replay is still a no-op — the guard is stable, not one-shot.
    ingest_fixture(&classifier, CONTENT_ON).await;
    assert_eq!(session_keys(&rtdb, SESSION_CONTENT_ON).await, keys_before);
    assert_eq!(
        session_row(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_1").await,
        baseline
    );
}

/// AC5 / R-5.1 pin: the provider-scoped Copilot root guard must NOT touch the
/// OpenCode path. The OpenCode-shaped envelope replayed through the SAME
/// classifier reproduces the historical output: the chat/tool spans stay
/// span-keyed (same `(sessionId, correlationId)` key set — no new keys), and
/// the OpenCode `run_agent` root keeps its historical session-keyed resolution
/// (a fresh per-turn id for the re-sighted root, NOT a span-keyed reuse). A
/// general (unscoped) span-keying of `OP_SESSION` was deliberately rejected
/// precisely so this output is unchanged.
async fn opencode_shaped_replay_output_stays_unchanged(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    let base = "ses_opencode_baseline";
    feed(&classifier, &opencode_envelope()).await;

    // The v1-faithful first capture (`run_agent` root → `_1`).
    let session_before = session_row(&rtdb, base, "ses_opencode_baseline_1").await;
    assert_eq!(session_before.provider.as_deref(), Some("open_code"));
    assert_eq!(
        session_keys(&rtdb, base).await,
        vec![(base.to_string(), "ses_opencode_baseline_1".to_string())]
    );
    assert_eq!(
        chat_keys(&rtdb, base).await,
        vec![(base.to_string(), "ses_opencode_baseline_2".to_string())]
    );
    assert_eq!(
        tool_keys(&rtdb, base).await,
        vec![(base.to_string(), "ses_opencode_baseline_3".to_string())]
    );

    // Replay the identical OpenCode-shaped export through the SAME classifier.
    feed(&classifier, &opencode_envelope()).await;

    // Span-keyed chat/tool rows: the key SET is unchanged (no new key minted).
    assert_eq!(
        chat_keys(&rtdb, base).await,
        vec![(base.to_string(), "ses_opencode_baseline_2".to_string())],
        "OpenCode chat row key set unchanged"
    );
    assert_eq!(
        tool_keys(&rtdb, base).await,
        vec![(base.to_string(), "ses_opencode_baseline_3".to_string())],
        "OpenCode tool row key set unchanged"
    );

    // The OpenCode root is free of the Copilot-scoped span-keying: the original
    // `_1` row is byte-identical (session rows carry no per-turn delta) and the
    // re-sighted root takes the historical session-keyed path — a fresh per-turn
    // id `_4`, exactly the pre-spec behavior (NOT a span-keyed reuse of `_1`).
    assert_eq!(session_row(&rtdb, base, "ses_opencode_baseline_1").await, session_before);
    assert_eq!(
        session_keys(&rtdb, base).await,
        vec![
            (base.to_string(), "ses_opencode_baseline_1".to_string()),
            (base.to_string(), "ses_opencode_baseline_4".to_string()),
        ],
        "OpenCode `run_agent` keeps its historical session-keyed re-mint (unchanged)"
    );
    assert_eq!(
        session_row(&rtdb, base, "ses_opencode_baseline_4").await.provider.as_deref(),
        Some("open_code"),
        "the OpenCode re-minted root stays `open_code` (no provider flip)"
    );
    for (session, corr) in session_keys(&rtdb, base).await {
        assert_eq!(
            session_row(&rtdb, &session, &corr).await.provider.as_deref(),
            Some("open_code")
        );
    }
}

// ── R-4.2: a degraded/unclassifiable export never corrupts or duplicates ─────

async fn degraded_export_writes_no_rows_and_preserves_existing_rows(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    ingest_fixture(&classifier, CONTENT_ON).await;
    let counts_before = rtdb.cache().store().row_counts().await.expect("counts");
    let chat_before = chat(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_2").await;

    // An empty envelope (a truncated/denied export) classifies to nothing.
    assert_eq!(feed(&classifier, &json!({ "resourceSpans": [] })).await, 0);

    // A span that resolves to no canonical op is dropped, never half-written.
    let unclassifiable = json!({
        "resourceSpans": [{
            "resource": { "attributes": [ attr("service.name", "copilot-cli") ] },
            "scopeSpans": [{ "spans": [ {
                "name": "zzz-unclassified",
                "spanId": "ccad6b7169205001",
                "attributes": [ attr("gen_ai.conversation.id", SESSION_CONTENT_ON) ]
            } ] }]
        }]
    });
    assert_eq!(feed(&classifier, &unclassifiable).await, 0);

    assert_eq!(
        rtdb.cache().store().row_counts().await.expect("counts"),
        counts_before,
        "a degraded export must not add or corrupt rows"
    );
    assert_eq!(
        chat(&rtdb, SESSION_CONTENT_ON, "ses_copilot_fixture_1_2").await,
        chat_before,
        "existing rows are byte-identical after a degraded export"
    );
}

// ── R-2.1 / R-4.1 (ST-4R): the REAL split-turn shape ─────────────────────────
//
// The round-1 failure class was invisible to this harness because no committed
// fixture contained the real two-span turn (one user turn across a dispatch
// `chat` + a continuation `chat`). These pins encode it durably.

/// R-2.1 the split-continuation invariant (the ST-3R fix): the exchange's user
/// prompt is re-carried onto the Copilot continuation chat row, while per-call
/// tokens, the tool row, and the canonical field sets stay exactly as captured.
async fn turn_split_fixture_carries_exchange_prompt_onto_continuation_row(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    let ingested = ingest_fixture(&classifier, TURN_SPLIT).await;
    assert!(ingested >= 4, "session + two chat + tool rows must classify");

    // ── session root (`invoke_agent` → AgentSessionRow, provider-scoped) ────
    let session = session_row(&rtdb, SESSION_TURN_SPLIT, TURN_SPLIT_ROOT_CORR).await;
    assert_eq!(session.provider.as_deref(), Some("copilot_cli"));
    assert_field_set(&session, AGENT_SESSION_FIELDS, "turn-split agent_session row");

    // ── dispatch row (`chat` #1: user text + tool_call output) ──────────────
    let dispatch = chat(&rtdb, SESSION_TURN_SPLIT, TURN_SPLIT_DISPATCH_CORR).await;
    assert_eq!(dispatch.provider.as_deref(), Some("copilot_cli"));
    assert_eq!(
        dispatch.user_message.as_deref(),
        Some(TURN_SPLIT_PROMPT),
        "the dispatch row carries the exchange's user prompt"
    );
    assert_eq!(
        dispatch.agent_reply, None,
        "a tool_call output is not assistant text → agentReply absent"
    );
    assert_eq!(
        dispatch.prompt_tokens,
        Some(10_184),
        "Copilot chat input stays the PER-CALL absolute value, never a delta"
    );
    assert_eq!(dispatch.completion_tokens, Some(39));
    assert_eq!(
        dispatch.cache_read_tokens, None,
        "the cumulative-delta path stays bypassed for copilot_cli"
    );
    assert_field_set(&dispatch, CHAT_FIELDS, "turn-split dispatch chat row");

    // ── continuation row (`chat` #2: tool-role input + assistant text) ──────
    let continuation = chat(&rtdb, SESSION_TURN_SPLIT, TURN_SPLIT_CONTINUATION_CORR).await;
    assert_eq!(continuation.provider.as_deref(), Some("copilot_cli"));
    assert_eq!(
        continuation.user_message.as_deref(),
        Some(TURN_SPLIT_PROMPT),
        "ST-3R: the continuation row re-carries the exchange's user prompt"
    );
    assert_eq!(
        continuation.agent_reply.as_deref(),
        Some(TURN_SPLIT_REPLY),
        "the continuation row keeps its own assistant text"
    );
    assert_eq!(
        continuation.prompt_tokens,
        Some(10_241),
        "the continuation row keeps its PER-CALL prompt tokens"
    );
    assert_eq!(continuation.completion_tokens, Some(14));
    assert_eq!(continuation.cache_read_tokens, None);
    assert_field_set(&continuation, CHAT_FIELDS, "turn-split continuation chat row");

    // The carry lands in `rawJson` too — the payload, the typed column and the
    // delivered row all agree (one projection path).
    assert!(continuation.raw_json.contains("userMessage"));
    assert!(continuation.raw_json.contains(TURN_SPLIT_PROMPT));

    // ── the tool row sits between the two chat rows, outcome intact ─────────
    let tool_row = tool(&rtdb, SESSION_TURN_SPLIT, TURN_SPLIT_TOOL_CORR).await;
    assert_eq!(tool_row.provider.as_deref(), Some("copilot_cli"));
    assert_eq!(tool_row.tool_name.as_deref(), Some("view"));
    assert_eq!(tool_row.tool_success, Some(true));
    assert_eq!(
        tool_row.tool_input_json.as_deref(),
        Some("{\"path\":\"hello.txt\"}")
    );
    assert_field_set(&tool_row, TOOL_USE_FIELDS, "turn-split tool-use row");
}

/// R-4.1 two-POST ordering: the dispatch export (root + `chat` #1 + tool) and
/// the reply export (`chat` #2) delivered as SEPARATE POSTs still carry — the
/// prompt is already cached for the session when the continuation lands.
async fn turn_split_two_post_ordering_still_carries(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    let spans = turn_split_spans();
    assert_eq!(spans.len(), 4, "fixture shape: root + chat#1 + tool + chat#2");

    // POST 1 — the dispatch export (the tool executes inside chat#1's window).
    let dispatch_post = copilot_envelope(spans[..3].to_vec());
    assert!(feed(&classifier, &dispatch_post).await >= 3);
    assert_eq!(
        chat_keys(&rtdb, SESSION_TURN_SPLIT).await.len(),
        1,
        "only the dispatch chat row exists after POST 1"
    );
    assert_eq!(
        chat(&rtdb, SESSION_TURN_SPLIT, TURN_SPLIT_DISPATCH_CORR).await
            .user_message
            .as_deref(),
        Some(TURN_SPLIT_PROMPT)
    );

    // POST 2 — the reply export (chat#2), delivered on its own.
    let reply_post = copilot_envelope(spans[3..].to_vec());
    assert!(feed(&classifier, &reply_post).await >= 1);

    let continuation = chat(&rtdb, SESSION_TURN_SPLIT, TURN_SPLIT_CONTINUATION_CORR).await;
    assert_eq!(
        continuation.user_message.as_deref(),
        Some(TURN_SPLIT_PROMPT),
        "the prompt cached by POST 1 is carried onto the POST-2 continuation row"
    );
    assert_eq!(continuation.agent_reply.as_deref(), Some(TURN_SPLIT_REPLY));
    assert_eq!(chat_keys(&rtdb, SESSION_TURN_SPLIT).await.len(), 2, "two distinct chat rows");
}

/// R-3.1/R-3.2 degradation boundary: the carry requires a captured
/// `gen_ai.input.messages`. A content-off continuation row in a session whose
/// prompt IS cached must stay absent — no fabricated content.
async fn turn_split_content_off_continuation_stays_absent(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    let session = "ses_copilot_degraded_split";

    // A content-captured dispatch (root + chat#1) caches the exchange prompt.
    let dispatch = copilot_envelope(vec![
        json!({
            "name": "invoke_agent",
            "spanId": "ddad6b7169206001",
            "startTimeUnixNano": "2000000000",
            "endTimeUnixNano": "9000000000",
            "attributes": [
                attr("gen_ai.operation.name", "invoke_agent"),
                attr("gen_ai.conversation.id", session),
                attr_num("gen_ai.usage.input_tokens", 500),
                attr_num("gen_ai.usage.output_tokens", 20)
            ]
        }),
        json!({
            "name": "chat auto",
            "spanId": "ddad6b7169206002",
            "startTimeUnixNano": "2100000000",
            "endTimeUnixNano": "3000000000",
            "attributes": [
                attr("gen_ai.operation.name", "chat"),
                attr("gen_ai.conversation.id", session),
                attr("gen_ai.response.model", "gpt-4o"),
                attr_num("gen_ai.usage.input_tokens", 500),
                attr_num("gen_ai.usage.output_tokens", 20),
                attr("gen_ai.input.messages",
                     "[{\"role\":\"user\",\"parts\":[{\"type\":\"text\",\"content\":\"Carry me\"}]}]"),
                attr("gen_ai.output.messages",
                     "[{\"role\":\"assistant\",\"parts\":[{\"type\":\"tool_call\",\"id\":\"c1\",\"name\":\"view\"}]}]")
            ]
        }),
    ]);
    feed(&classifier, &dispatch).await;
    assert_eq!(
        chat(&rtdb, session, "ses_copilot_degraded_split_2").await
            .user_message
            .as_deref(),
        Some("Carry me"),
        "the dispatch row caches the exchange's prompt for the session"
    );

    // A content-off continuation (NO `gen_ai.input.messages`) must NOT be carried.
    let content_off = copilot_envelope(vec![json!({
        "name": "chat auto",
        "spanId": "ddad6b7169206003",
        "startTimeUnixNano": "3100000000",
        "endTimeUnixNano": "4000000000",
        "attributes": [
            attr("gen_ai.operation.name", "chat"),
            attr("gen_ai.conversation.id", session),
            attr("gen_ai.response.model", "gpt-4o"),
            attr_num("gen_ai.usage.input_tokens", 520),
            attr_num("gen_ai.usage.output_tokens", 10)
        ]
    })]);
    feed(&classifier, &content_off).await;

    let continuation = chat(&rtdb, session, "ses_copilot_degraded_split_3").await;
    assert_eq!(continuation.prompt_tokens, Some(520), "the structural row still lands");
    assert_eq!(
        continuation.user_message, None,
        "content-off continuation stays absent — the carry requires captured input.messages (R-3 degradation)"
    );
    assert_eq!(continuation.agent_reply, None);
}

/// R-5.1 isolation: the carry branch is `copilot_cli`-scoped. An OpenCode-shaped
/// continuation span (tool-role input, cached session prompt) must stay absent —
/// the fallback can never fire on an `open_code` row.
async fn turn_split_branch_never_fires_on_opencode_shaped_rows(pool: &sqlx::PgPool) {
    let (classifier, rtdb, _sink) = make_classifier(pool).await;
    feed(&classifier, &opencode_envelope()).await;
    ingest_fixture(&classifier, TURN_SPLIT).await;

    // The OpenCode baseline keeps its exact content and field set.
    let oc_chat = chat(&rtdb, "ses_opencode_baseline", "ses_opencode_baseline_2").await;
    assert_eq!(oc_chat.provider.as_deref(), Some("open_code"));
    assert_eq!(
        oc_chat.user_message.as_deref(),
        Some("What is the weather?"),
        "the OpenCode chat row's userMessage is unchanged"
    );
    assert_eq!(oc_chat.agent_reply.as_deref(), Some("The weather is sunny."));
    assert_field_set(&oc_chat, CHAT_FIELDS, "OpenCode chat row unchanged");

    // An OpenCode continuation (tool-role input, no user text) in the SAME
    // session — whose prompt IS cached — must still stay absent: the carry is
    // provider-scoped, not span-shape-scoped.
    let oc_continuation = json!({
        "name": "llm",
        "traceId": "aaf7651916cd43dd8448eb211c803100",
        "spanId": "aaad6b7169203099",
        "startTimeUnixNano": "4300000000",
        "endTimeUnixNano": "4400000000",
        "attributes": [
            attr("gen_ai.operation.name", "chat"),
            attr("session.id", "ses_opencode_baseline"),
            attr("gen_ai.response.model", "claude-sonnet-4"),
            attr_num("gen_ai.usage.input_tokens", 130),
            attr_num("gen_ai.usage.output_tokens", 10),
            attr("gen_ai.input.messages",
                 "[{\"role\":\"tool\",\"parts\":[{\"type\":\"tool_call_response\",\"id\":\"c1\",\"response\":\"file1 file2\"}]}]")
        ]
    });
    feed(&classifier, &opencode_envelope_spans(vec![oc_continuation])).await;

    let oc_continuation_row = chat(&rtdb, "ses_opencode_baseline", "ses_opencode_baseline_4").await;
    assert_eq!(oc_continuation_row.provider.as_deref(), Some("open_code"));
    assert_eq!(
        oc_continuation_row.user_message, None,
        "an open_code continuation must never be carried (R-5.1 byte-identity)"
    );
    assert_eq!(oc_continuation_row.agent_reply, None);
}


// ── Gated PG harness (Spec #2979 CU-2) ───────────────────────────────────────

const GATE_ENV: &str = "FREDO_TEST_PG";
const PG_DATA_DIR_ENV: &str = "FREDO_PG_DATA_DIR";
const STOP_BOUND: Duration = Duration::from_secs(30);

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
        .join("2979")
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

/// The whole Copilot-capture suite runs inside ONE owning scope so the single
/// embedded `PgRuntime` has a guaranteed teardown on every exit path (G-263).
#[tokio::test(flavor = "multi_thread")]
async fn copilot_capture_suite() {
    if !pg_enabled() {
        eprintln!("copilot_capture_pg: skipping — set {GATE_ENV}=1 to run the gated PG suite");
        return;
    }

    let tmp = repo_tmp();
    std::fs::create_dir_all(&tmp).expect("create .opencode/tmp/2979");
    let data_dir = tmp.join("pgdata-copilot");
    let app_dir = tmp.join("pgtest-app-copilot");
    std::fs::create_dir_all(&data_dir).expect("create the FS-1 data dir");
    std::fs::create_dir_all(&app_dir).expect("create the runtime app dir");
    std::env::set_var(PG_DATA_DIR_ENV, &data_dir);

    let mut runtime = PgRuntime::new(&app_dir, "fredo-test-password".to_string());
    runtime.setup().await.expect("embedded PostgreSQL setup (bounded)");
    runtime.apply_server_knobs().expect("server-memory knob overlay");
    runtime.start().await.expect("embedded PostgreSQL start (bounded)");
    // Spec #3036 renamed the bootstrap database `postgres` → `fredo`. Every real
    // owner path runs this migration between `start` and `probe_ready`, so the
    // harness must too — without it a FRESH cluster probes a database that does
    // not exist yet and the whole suite dies at readiness (the same fix
    // `tests/storage_engine_pg.rs` carries). Idempotent on an already-migrated
    // cluster: a pure read.
    runtime
        .migrate_database_identity()
        .await
        .expect("database-identity migration (bounded): bootstrap postgres → fredo");
    runtime.probe_ready().await.expect("embedded PostgreSQL readiness (bounded)");
    let url = runtime.connection_url();
    let port = runtime.port();

    // One isolated schema + pool per scenario.
    macro_rules! scenario {
        ($tag:literal, $f:ident) => {{
            let pool = build_pool(&url, &unique_schema($tag)).await;
            $f(&pool).await;
            pool.close().await;
        }};
    }

    scenario!("content_on", content_on_fixture_maps_the_full_copilot_field_set);
    scenario!(
        "content_off",
        content_off_fixture_degrades_structurally_and_leaves_content_keys_absent
    );
    scenario!(
        "tool_failure",
        tool_failure_fixture_maps_failure_outcome_error_and_duration
    );
    scenario!("session_only", session_only_fixture_produces_no_tool_row);
    scenario!(
        "out_of_order",
        out_of_order_partial_exchange_stays_coherent_without_duplicates
    );
    scenario!(
        "coexist",
        opencode_and_copilot_rows_coexist_without_cross_contamination
    );
    scenario!(
        "replay_across",
        replayed_identical_copilot_export_is_idempotent_across_classifiers
    );
    scenario!("dedup", duplicate_span_keyed_rows_dedup_within_one_classifier);
    scenario!(
        "replay_root",
        replayed_copilot_session_root_stays_one_row_within_one_classifier
    );
    scenario!(
        "opencode_replay",
        opencode_shaped_replay_output_stays_unchanged
    );
    scenario!(
        "degraded",
        degraded_export_writes_no_rows_and_preserves_existing_rows
    );
    scenario!(
        "turn_split",
        turn_split_fixture_carries_exchange_prompt_onto_continuation_row
    );
    scenario!("turn_split_order", turn_split_two_post_ordering_still_carries);
    scenario!(
        "turn_split_off",
        turn_split_content_off_continuation_stays_absent
    );
    scenario!(
        "turn_split_opencode",
        turn_split_branch_never_fires_on_opencode_shaped_rows
    );

    let started = Instant::now();
    let outcome = runtime.stop_bounded(STOP_BOUND).await;
    let elapsed = started.elapsed();
    eprintln!("copilot_capture_pg: stop_bounded -> {outcome:?} in {elapsed:?}");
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

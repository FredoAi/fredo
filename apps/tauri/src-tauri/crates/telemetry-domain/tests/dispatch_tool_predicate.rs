//! Spec #3464 R-3.3 / R-1.3 (QA rows F-64, F-58(b)) — the Rust layer's
//! dispatch-tool predicate truth table and the classifier instruction-capture
//! pin.
//!
//! Two families:
//!   1. `is_subagent_dispatch_tool` / `SUBAGENT_DISPATCH_TOOL_NAMES`: exact
//!      membership in the ordered pair ["subagent", "task"] — case-sensitive,
//!      no prefix/substring/trim.
//!   2. Classifier instruction capture: a `fredo.tool.subagent` dispatch span
//!      carrying the live args shape `{agent, description, prompt}` followed by
//!      the child's subagent span, asserting the child row's projected payload
//!      carries `instruction == "P"` (the ordered non-empty chain
//!      prompt → description → task → instruction). Legacy `tool.task`
//!      `{"task":"T"}` still captures `T`; an `instruction`-only args object
//!      still captures it; malformed/empty args JSON captures no instruction
//!      without crashing.
//!
//! The async classifier entry is driven by the same tiny safe single-threaded
//! executor idiom as `derivation_equivalence.rs` — this crate has no tokio
//! dev-dependency and the sink resolves from in-memory state only.

use std::collections::HashMap;
use std::future::Future;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Wake, Waker};

use serde_json::{json, Value};

use telemetry_domain::attrs::{is_subagent_dispatch_tool, SUBAGENT_DISPATCH_TOOL_NAMES};
use telemetry_domain::classifier::IngestClassifier;
use telemetry_domain::event::Transport;
use telemetry_domain::rows::{RowKey, RowKind, RowUpsert, ToolUseRow};
use telemetry_domain::RowSink;

// ── Predicate truth table (F-64) ──────────────────────────────────────────────

#[test]
fn predicate_accepts_exactly_subagent_and_task() {
    assert!(is_subagent_dispatch_tool("subagent"));
    assert!(is_subagent_dispatch_tool("task"));
}

#[test]
fn predicate_rejects_every_non_member_exact_membership_only() {
    for name in [
        "bash",
        "subagents",
        "my_subagent",
        "Task",
        "task.foo",
        "",
        " subagent ",
        "task ",
        "SUBAGENT",
    ] {
        assert!(
            !is_subagent_dispatch_tool(name),
            "expected {name:?} to be rejected (exact membership, case-sensitive, no trim)"
        );
    }
}

#[test]
fn dispatch_tool_names_constant_is_the_ordered_pair() {
    assert_eq!(SUBAGENT_DISPATCH_TOOL_NAMES, ["subagent", "task"]);
    assert_eq!(SUBAGENT_DISPATCH_TOOL_NAMES.len(), 2);
}

// ── Minimal in-memory RowSink + block_on harness ──────────────────────────────

type Key = (RowKind, String, String);

struct FlagWaker(Mutex<bool>);

impl Wake for FlagWaker {
    fn wake(self: Arc<Self>) {
        *self.0.lock().unwrap() = true;
    }
    fn wake_by_ref(self: &Arc<Self>) {
        *self.0.lock().unwrap() = true;
    }
}

fn block_on<F: Future>(fut: F) -> F::Output {
    let flag = Arc::new(FlagWaker(Mutex::new(false)));
    let waker = Waker::from(flag.clone());
    let mut cx = Context::from_waker(&waker);
    let mut fut = Box::pin(fut);
    let mut polls = 0u32;
    loop {
        match fut.as_mut().poll(&mut cx) {
            Poll::Ready(out) => return out,
            Poll::Pending => {
                polls += 1;
                assert!(
                    polls < 1_000_000,
                    "block_on: the future never resolved against an in-memory sink"
                );
            }
        }
    }
}

#[derive(Default)]
struct SinkState {
    rows: Mutex<HashMap<Key, RowUpsert>>,
    /// Every key written through `ingest_row_upsert` (re-export idempotency
    /// evidence: a content no-op must record NO new write).
    writes: Mutex<Vec<Key>>,
}

#[derive(Default)]
struct RecordingSink(SinkState);

fn key_of(upsert: &RowUpsert) -> Key {
    match upsert {
        RowUpsert::Chat(r) => (RowKind::Chat, r.session_id.clone(), r.correlation_id.clone()),
        RowUpsert::ToolUse(r) => (RowKind::ToolUse, r.session_id.clone(), r.correlation_id.clone()),
        RowUpsert::AgentSession(r) => (
            RowKind::AgentSession,
            r.session_id.clone(),
            r.correlation_id.clone(),
        ),
    }
}

#[async_trait::async_trait]
impl RowSink for RecordingSink {
    async fn ingest_row_upsert(
        &self,
        upsert: RowUpsert,
        _changed_fields: &[String],
    ) -> anyhow::Result<usize> {
        let key = key_of(&upsert);
        self.0.rows.lock().unwrap().insert(key.clone(), upsert);
        self.0.writes.lock().unwrap().push(key);
        Ok(0)
    }

    async fn get_row(
        &self,
        kind: RowKind,
        session_id: &str,
        correlation_id: &str,
    ) -> anyhow::Result<Option<RowUpsert>> {
        Ok(self
            .0
            .rows
            .lock()
            .unwrap()
            .get(&(kind, session_id.to_string(), correlation_id.to_string()))
            .cloned())
    }

    async fn keys_for_session(
        &self,
        kind: RowKind,
        session_id: &str,
    ) -> anyhow::Result<Vec<RowKey>> {
        Ok(self
            .0
            .rows
            .lock()
            .unwrap()
            .keys()
            .filter(|(k, s, _)| *k == kind && s.as_str() == session_id)
            .map(|(_, s, c)| RowKey {
                session_id: s.clone(),
                correlation_id: c.clone(),
            })
            .collect())
    }
}

// ── OTLP envelope builders ────────────────────────────────────────────────────

const PARENT_SESSION: &str = "ses_parent_3464";
const CHILD_SESSION: &str = "ses_child_3464";

fn sv(key: &str, value: &str) -> Value {
    json!({"key": key, "value": {"stringValue": value}})
}

fn bv(key: &str, value: bool) -> Value {
    json!({"key": key, "value": {"boolValue": value}})
}

fn dispatch_span(tool_name: &str, args_json: &str) -> Value {
    json!({
        "name": format!("fredo.tool.{tool_name}"),
        "kind": 2,
        "traceId": "0af7651916cd43dd8448eb211c80319c",
        "spanId": "b7ad6b7169203331",
        "startTimeUnixNano": "1000000000",
        "endTimeUnixNano": "2000000000",
        "attributes": [
            sv("gen_ai.operation.name", "execute_tool"),
            sv("gen_ai.conversation.id", PARENT_SESSION),
            sv("gen_ai.tool.name", tool_name),
            sv("gen_ai.tool.call.id", "call_dispatch_3464"),
            sv("gen_ai.tool.type", "function"),
            sv("gen_ai.tool.call.arguments", args_json),
        ],
        "status": {"code": 0}
    })
}

fn child_subagent_chat_span() -> Value {
    json!({
        "name": "chat",
        "kind": 2,
        "traceId": "0af7651916cd43dd8448eb211c80319c",
        "spanId": "b7ad6b7169203332",
        "parentSpanId": "b7ad6b7169203331",
        "startTimeUnixNano": "3000000000",
        "endTimeUnixNano": "4000000000",
        "attributes": [
            sv("gen_ai.operation.name", "chat"),
            sv("gen_ai.conversation.id", CHILD_SESSION),
            sv("session.parent_id", PARENT_SESSION),
            bv("is_subagent", true),
            sv("gen_ai.request.model", "auto"),
            sv("gen_ai.response.model", "gpt-4o"),
            sv("gen_ai.output.messages", "[{\"role\":\"assistant\",\"parts\":[{\"type\":\"text\",\"content\":\"child reply\"}]}]"),
        ],
        "status": {"code": 0}
    })
}

fn envelope(spans: Vec<Value>) -> Value {
    json!({
        "resourceSpans": [{
            "resource": {
                "attributes": [
                    sv("service.name", "fredo-opencode-plugin"),
                    sv("service.version", "0.2.5"),
                ]
            },
            "scopeSpans": [{
                "scope": {"name": "fredo", "version": "0.2.5"},
                "spans": spans,
            }]
        }]
    })
}

/// Drive the REAL classifier with a dispatch span followed by the child's
/// subagent chat span, then return the child row's projected `instruction`
/// string (if any). Asserts the child row was actually emitted (non-vacuity:
/// an absent row is an instrument failure, never "no instruction").
fn child_instruction(tool_name: &str, args_json: &str) -> Option<String> {
    let sink = Arc::new(RecordingSink::default());
    let classifier = IngestClassifier::new(sink.clone() as Arc<dyn RowSink>);
    let env = envelope(vec![
        dispatch_span(tool_name, args_json),
        child_subagent_chat_span(),
    ]);

    let ingested = block_on(classifier.ingest_otlp(Transport::OtlpHttp, &env));
    assert!(
        ingested > 0,
        "classifier emitted no rows for the dispatch+child envelope"
    );

    let rows = sink.0.rows.lock().unwrap();
    let child = rows
        .values()
        .find_map(|upsert| match upsert {
            RowUpsert::Chat(r) if r.session_id == CHILD_SESSION => Some(r.clone()),
            _ => None,
        })
        .expect("child chat row must be emitted (child subagent span was classified)");
    let raw: Value = serde_json::from_str(&child.raw_json).expect("child rawJson is valid JSON");
    raw.get("instruction")
        .and_then(Value::as_str)
        .map(str::to_string)
}

// ── F-58(b): classifier instruction-capture pin ──────────────────────────────

#[test]
fn live_subagent_dispatch_captures_the_prompt_key_as_instruction() {
    let args = r#"{"agent":"developer","description":"d","prompt":"P"}"#;
    assert_eq!(child_instruction("subagent", args).as_deref(), Some("P"));
}

#[test]
fn legacy_task_dispatch_still_captures_the_task_key() {
    let args = r#"{"task":"T"}"#;
    assert_eq!(child_instruction("task", args).as_deref(), Some("T"));
}

#[test]
fn instruction_only_args_still_captures_the_instruction_key() {
    let args = r#"{"instruction":"I"}"#;
    assert_eq!(child_instruction("subagent", args).as_deref(), Some("I"));
}

#[test]
fn description_chain_member_is_used_when_prompt_is_absent() {
    let args = r#"{"agent":"developer","description":"d"}"#;
    assert_eq!(child_instruction("subagent", args).as_deref(), Some("d"));
}

#[test]
fn empty_string_chain_member_falls_through_to_the_next_key() {
    // prompt is present but EMPTY: the ordered non-empty chain must fall
    // through to description (the classifier's ordered non-empty filter).
    let args = r#"{"prompt":"","description":"d"}"#;
    assert_eq!(child_instruction("subagent", args).as_deref(), Some("d"));
}

#[test]
fn malformed_or_empty_args_json_captures_no_instruction_without_crashing() {
    for args in ["not-json{{{", "[]", "", "{}"] {
        let instruction = child_instruction("subagent", args);
        assert_eq!(
            instruction, None,
            "args {args:?} must capture no instruction (and the child row must still be emitted)"
        );
    }
}

#[test]
fn non_dispatch_tool_span_captures_no_instruction() {
    // The capture gate is the shared predicate: a `tool.bash` span carrying a
    // prompt-looking args object must not populate the pending instruction.
    let args = r#"{"prompt":"P"}"#;
    assert_eq!(child_instruction("bash", args), None);
}

// ═══════════════════════════════════════════════════════════════════════════
// Spec #3464 round-2 Fix 2 / Fix 4 — two-export classifier late child
// completion patch (the async `subagent` contract).
//
// The dispatch tool span ENDS before the child closes, carrying only the
// dispatch-time `child_session_id`. The child's own closing `fredo.session`
// span carries the full `child_*` completion set plus the dispatch link
// (`dispatch_tool_call_id` / `dispatch_parent_session_id`). The classifier
// patches the parent's EXISTING dispatch `tool_use_rows` row's raw_json with
// the projected camelCase child fields (every other key preserved).
// ═══════════════════════════════════════════════════════════════════════════

const CHILD_SESSION_2: &str = "ses_child_3464_2";
const CALL_1: &str = "call_dispatch_3464_1";
const CALL_2: &str = "call_dispatch_3464_2";

fn iv(key: &str, value: i64) -> Value {
    json!({"key": key, "value": {"intValue": value.to_string()}})
}

fn dv(key: &str, value: f64) -> Value {
    json!({"key": key, "value": {"doubleValue": value}})
}

/// One child's completion totals (the values both the child session span's
/// `child_*` attrs and the legacy synchronous dispatch span carry).
struct ChildTotals {
    tokens: i64,
    cost: f64,
    messages: i64,
    input: i64,
    cache_read: i64,
    reasoning: i64,
    output: i64,
}

const TOTALS_1: ChildTotals = ChildTotals {
    tokens: 21_887,
    cost: 0.0123,
    messages: 3,
    input: 20_000,
    cache_read: 1_500,
    reasoning: 300,
    output: 87,
};

const TOTALS_2: ChildTotals = ChildTotals {
    tokens: 222,
    cost: 0.0022,
    messages: 4,
    input: 200,
    cache_read: 10,
    reasoning: 2,
    output: 10,
};

/// The nine camelCase child keys the late patch copies (`CHILD_COMPLETION_PAYLOAD_KEYS`).
const CHILD_PAYLOAD_KEYS: [&str; 9] = [
    "childSessionId",
    "childAgent",
    "childTokens",
    "childCost",
    "childMessages",
    "childInputTokens",
    "childCacheReadTokens",
    "childReasoningTokens",
    "childOutputTokens",
];

/// Flat dispatch-tool span as the plugin exports it. Carries the dispatch-time
/// `child_session_id` (parsed from the result text) and — only for the legacy
/// synchronous `task` control — the completion attrs (`with_completion: Some`).
fn dispatch_tool_span(
    span_id: &str,
    tool_name: &str,
    call_id: &str,
    child_session_id: &str,
    completion: Option<(&str, &ChildTotals)>,
) -> Value {
    let mut attrs = vec![
        sv("gen_ai.operation.name", "execute_tool"),
        sv("session.id", PARENT_SESSION),
        sv("gen_ai.conversation.id", PARENT_SESSION),
        sv("gen_ai.agent.name", "build"),
        sv("agent", "build"),
        sv("agent.type", "primary"),
        sv("gen_ai.tool.name", tool_name),
        sv("gen_ai.tool.call.id", call_id),
        sv("tool_call_id", call_id),
        sv("gen_ai.tool.call.arguments", r#"{"agent":"developer","prompt":"P"}"#),
        sv(
            "gen_ai.tool.call.result",
            &format!("The subagent is working in the background (sessionID: {child_session_id})"),
        ),
        sv("tool_name", tool_name),
        bv("tool.success", true),
        sv("duration_ms", "100"),
        sv("child_session_id", child_session_id),
    ];
    if let Some((agent, totals)) = completion {
        attrs.extend([
            sv("child_agent", agent),
            iv("child_total_tokens", totals.tokens),
            dv("child_total_cost_usd", totals.cost),
            iv("child_total_messages", totals.messages),
            iv("child_input_tokens", totals.input),
            iv("child_cache_read_tokens", totals.cache_read),
            iv("child_reasoning_tokens", totals.reasoning),
            iv("child_output_tokens", totals.output),
        ]);
    }
    json!({
        "name": format!("fredo.tool.{tool_name}"),
        "kind": 2,
        "traceId": "0af7651916cd43dd8448eb211c80319c",
        "spanId": span_id,
        "startTimeUnixNano": "1000000000",
        "endTimeUnixNano": "2000000000",
        "attributes": attrs,
        "status": {"code": 0}
    })
}

/// The completed child's closing `fredo.session` span: the full `child_*`
/// completion set (already on the span by the plugin's Fix 1) plus the
/// dispatch link so the classifier can patch the ended dispatch row.
fn child_session_span(
    span_id: &str,
    child_session: &str,
    agent: &str,
    call_id: &str,
    totals: &ChildTotals,
) -> Value {
    json!({
        "name": "fredo.session",
        "kind": 2,
        "traceId": "0af7651916cd43dd8448eb211c80319c",
        "spanId": span_id,
        "startTimeUnixNano": "3000000000",
        "endTimeUnixNano": "4000000000",
        "attributes": [
            sv("gen_ai.operation.name", "run_agent"),
            sv("session.id", child_session),
            sv("gen_ai.conversation.id", child_session),
            sv("gen_ai.agent.name", agent),
            sv("agent", agent),
            sv("agent.type", "subagent"),
            bv("is_subagent", true),
            sv("session.parent_id", PARENT_SESSION),
            iv("total_tokens", totals.tokens),
            dv("total_cost_usd", totals.cost),
            iv("total_messages", totals.messages),
            sv("output", "child reply"),
            sv("response_text", "child reply"),
            sv("child_session_id", child_session),
            sv("child_agent", agent),
            iv("child_total_tokens", totals.tokens),
            dv("child_total_cost_usd", totals.cost),
            iv("child_total_messages", totals.messages),
            iv("child_input_tokens", totals.input),
            iv("child_cache_read_tokens", totals.cache_read),
            iv("child_reasoning_tokens", totals.reasoning),
            iv("child_output_tokens", totals.output),
            sv("dispatch_tool_call_id", call_id),
            sv("dispatch_parent_session_id", PARENT_SESSION),
        ],
        "status": {"code": 0}
    })
}

fn ingest(classifier: &IngestClassifier, spans: Vec<Value>) -> usize {
    let env = envelope(spans);
    block_on(classifier.ingest_otlp(Transport::OtlpHttp, &env))
}

fn tool_rows_for(sink: &RecordingSink, session: &str) -> Vec<ToolUseRow> {
    let rows = sink.0.rows.lock().unwrap();
    let mut out: Vec<ToolUseRow> = rows
        .iter()
        .filter_map(|((kind, sid, _), upsert)| match (kind, upsert) {
            (RowKind::ToolUse, RowUpsert::ToolUse(row)) if sid == session => Some(row.clone()),
            _ => None,
        })
        .collect();
    out.sort_by(|a, b| a.correlation_id.cmp(&b.correlation_id));
    out
}

fn raw_of(row: &ToolUseRow) -> Value {
    serde_json::from_str(&row.raw_json).expect("ToolUse row raw_json is valid JSON")
}

fn row_for_call(sink: &RecordingSink, session: &str, call_id: &str) -> (ToolUseRow, Value) {
    tool_rows_for(sink, session)
        .into_iter()
        .filter_map(|row| {
            let raw = raw_of(&row);
            let id = raw
                .get("gen_ai.tool.call.id")
                .and_then(Value::as_str)
                .or_else(|| raw.get("tool_call_id").and_then(Value::as_str));
            (id == Some(call_id)).then_some((row, raw))
        })
        .next()
        .unwrap_or_else(|| panic!("no dispatch ToolUse row for call id {call_id}"))
}

/// The nine camelCase child keys of a row's raw_json (absent keys omitted).
fn child_keys(raw: &Value) -> Vec<(String, Value)> {
    CHILD_PAYLOAD_KEYS
        .iter()
        .filter_map(|key| raw.get(*key).map(|v| ((*key).to_string(), v.clone())))
        .collect()
}

fn writes_for(sink: &RecordingSink, kind: RowKind, session: &str, correlation: &str) -> usize {
    sink.0
        .writes
        .lock()
        .unwrap()
        .iter()
        .filter(|(k, s, c)| *k == kind && s == session && c == correlation)
        .count()
}

// ── Single async dispatch: row patched in place after the child closes ──────

#[test]
fn async_dispatch_then_child_session_patches_the_parent_dispatch_row_in_place() {
    let sink = Arc::new(RecordingSink::default());
    let classifier = IngestClassifier::new(sink.clone() as Arc<dyn RowSink>);

    // Export 1 — the dispatch tool span ends (async: child still running).
    ingest(
        &classifier,
        vec![dispatch_tool_span(
            "b7ad6b7169203331",
            "subagent",
            CALL_1,
            CHILD_SESSION,
            None,
        )],
    );

    let rows_before = tool_rows_for(&sink, PARENT_SESSION);
    assert_eq!(rows_before.len(), 1, "one dispatch ToolUse row for the parent");
    let dispatch = rows_before[0].clone();
    let raw_before = raw_of(&dispatch);
    // Dispatch-time identity is already projected (from child_session_id).
    assert_eq!(
        raw_before.get("childSessionId").and_then(Value::as_str),
        Some(CHILD_SESSION)
    );
    // No completion attrs yet — the child has not closed.
    for key in [
        "childAgent",
        "childTokens",
        "childCost",
        "childMessages",
        "childInputTokens",
        "childCacheReadTokens",
        "childReasoningTokens",
        "childOutputTokens",
    ] {
        assert!(
            raw_before.get(key).is_none(),
            "{key} must be absent before the child closes"
        );
    }
    assert_eq!(dispatch.tool_name.as_deref(), Some("subagent"));
    assert_eq!(dispatch.tool_success, Some(true));

    // Export 2 — the child's closing session span carries the completion + link.
    ingest(
        &classifier,
        vec![child_session_span(
            "b7ad6b7169203401",
            CHILD_SESSION,
            "developer",
            CALL_1,
            &TOTALS_1,
        )],
    );

    // The SAME parent dispatch row (no new ToolUse row created).
    let rows_after = tool_rows_for(&sink, PARENT_SESSION);
    assert_eq!(rows_after.len(), 1, "the late patch must not create a second row");
    let patched = rows_after[0].clone();
    assert_eq!(patched.correlation_id, dispatch.correlation_id);
    let raw_after = raw_of(&patched);

    assert_eq!(
        raw_after.get("childSessionId").and_then(Value::as_str),
        Some(CHILD_SESSION)
    );
    assert_eq!(
        raw_after.get("childAgent").and_then(Value::as_str),
        Some("developer")
    );
    assert_eq!(
        raw_after.get("childTokens").and_then(Value::as_i64),
        Some(TOTALS_1.tokens)
    );
    assert_eq!(
        raw_after.get("childCost").and_then(Value::as_f64),
        Some(TOTALS_1.cost)
    );
    assert_eq!(
        raw_after.get("childMessages").and_then(Value::as_i64),
        Some(TOTALS_1.messages)
    );
    assert_eq!(
        raw_after.get("childInputTokens").and_then(Value::as_i64),
        Some(TOTALS_1.input)
    );
    assert_eq!(
        raw_after.get("childCacheReadTokens").and_then(Value::as_i64),
        Some(TOTALS_1.cache_read)
    );
    assert_eq!(
        raw_after.get("childReasoningTokens").and_then(Value::as_i64),
        Some(TOTALS_1.reasoning)
    );
    assert_eq!(
        raw_after.get("childOutputTokens").and_then(Value::as_i64),
        Some(TOTALS_1.output)
    );

    // EVERY other raw_json key is preserved unchanged.
    for (key, value) in raw_before.as_object().expect("raw_json is an object") {
        assert_eq!(
            raw_after.get(key),
            Some(value),
            "key {key} must be preserved across the late child-completion patch"
        );
    }
    // Row-level fields untouched by the patch (only raw_json/updated_at change).
    assert_eq!(patched.tool_name, dispatch.tool_name);
    assert_eq!(patched.tool_success, dispatch.tool_success);
    assert_eq!(patched.duration_ms, dispatch.duration_ms);
}

// ── Two dispatches: each row patched with its own child ONLY ─────────────────

#[test]
fn two_dispatches_each_row_is_patched_with_its_own_child_only() {
    let sink = Arc::new(RecordingSink::default());
    let classifier = IngestClassifier::new(sink.clone() as Arc<dyn RowSink>);

    ingest(
        &classifier,
        vec![
            dispatch_tool_span("b7ad6b7169203331", "subagent", CALL_1, CHILD_SESSION, None),
            dispatch_tool_span("b7ad6b7169203333", "subagent", CALL_2, CHILD_SESSION_2, None),
        ],
    );
    ingest(
        &classifier,
        vec![child_session_span(
            "b7ad6b7169203401",
            CHILD_SESSION,
            "developer",
            CALL_1,
            &TOTALS_1,
        )],
    );
    ingest(
        &classifier,
        vec![child_session_span(
            "b7ad6b7169203402",
            CHILD_SESSION_2,
            "explorer",
            CALL_2,
            &TOTALS_2,
        )],
    );

    let (row1, raw1) = row_for_call(&sink, PARENT_SESSION, CALL_1);
    let (row2, raw2) = row_for_call(&sink, PARENT_SESSION, CALL_2);
    assert_ne!(
        row1.correlation_id, row2.correlation_id,
        "the two dispatches are two distinct ToolUse rows"
    );
    assert_eq!(tool_rows_for(&sink, PARENT_SESSION).len(), 2);

    // Row 1 carries child 1 only.
    assert_eq!(raw1.get("childSessionId").and_then(Value::as_str), Some(CHILD_SESSION));
    assert_eq!(raw1.get("childAgent").and_then(Value::as_str), Some("developer"));
    assert_eq!(raw1.get("childTokens").and_then(Value::as_i64), Some(TOTALS_1.tokens));
    assert_eq!(raw1.get("childCost").and_then(Value::as_f64), Some(TOTALS_1.cost));
    assert_eq!(raw1.get("childMessages").and_then(Value::as_i64), Some(TOTALS_1.messages));

    // Row 2 carries child 2 only — no child 1 value leaks.
    assert_eq!(raw2.get("childSessionId").and_then(Value::as_str), Some(CHILD_SESSION_2));
    assert_eq!(raw2.get("childAgent").and_then(Value::as_str), Some("explorer"));
    assert_eq!(raw2.get("childTokens").and_then(Value::as_i64), Some(TOTALS_2.tokens));
    assert_eq!(raw2.get("childCost").and_then(Value::as_f64), Some(TOTALS_2.cost));
    assert_eq!(raw2.get("childMessages").and_then(Value::as_i64), Some(TOTALS_2.messages));
    assert_eq!(raw2.get("childInputTokens").and_then(Value::as_i64), Some(TOTALS_2.input));
    assert_eq!(raw2.get("childOutputTokens").and_then(Value::as_i64), Some(TOTALS_2.output));
}

// ── Map miss → keys_for_session fallback scan ───────────────────────────────

#[test]
fn map_miss_falls_back_to_the_parents_persisted_tool_rows() {
    let sink = Arc::new(RecordingSink::default());
    // Classifier A records the dispatch span in its in-memory map.
    let classifier_a = IngestClassifier::new(sink.clone() as Arc<dyn RowSink>);
    ingest(
        &classifier_a,
        vec![dispatch_tool_span(
            "b7ad6b7169203331",
            "subagent",
            CALL_1,
            CHILD_SESSION,
            None,
        )],
    );

    // A FRESH classifier (empty dispatch map — e.g. a process restart or a
    // replayed export in the out-of-order window) classifies the child session
    // span: the in-memory lookup misses, so the parent's persisted ToolUse rows
    // are enumerated via `keys_for_session` and matched by call id.
    let classifier_b = IngestClassifier::new(sink.clone() as Arc<dyn RowSink>);
    ingest(
        &classifier_b,
        vec![child_session_span(
            "b7ad6b7169203401",
            CHILD_SESSION,
            "developer",
            CALL_1,
            &TOTALS_1,
        )],
    );

    let rows = tool_rows_for(&sink, PARENT_SESSION);
    assert_eq!(rows.len(), 1);
    let raw = raw_of(&rows[0]);
    assert_eq!(raw.get("childSessionId").and_then(Value::as_str), Some(CHILD_SESSION));
    assert_eq!(raw.get("childAgent").and_then(Value::as_str), Some("developer"));
    assert_eq!(raw.get("childTokens").and_then(Value::as_i64), Some(TOTALS_1.tokens));
    assert_eq!(raw.get("childCost").and_then(Value::as_f64), Some(TOTALS_1.cost));
    assert_eq!(raw.get("childMessages").and_then(Value::as_i64), Some(TOTALS_1.messages));
}

// ── Legacy synchronous `task` control: identical projected result ───────────

#[test]
fn legacy_sync_task_control_projects_the_identical_child_completion_fields() {
    // Async control: dispatch span + child session span → late patch.
    let async_sink = Arc::new(RecordingSink::default());
    let async_classifier = IngestClassifier::new(async_sink.clone() as Arc<dyn RowSink>);
    ingest(
        &async_classifier,
        vec![dispatch_tool_span(
            "b7ad6b7169203331",
            "subagent",
            CALL_1,
            CHILD_SESSION,
            None,
        )],
    );
    ingest(
        &async_classifier,
        vec![child_session_span(
            "b7ad6b7169203401",
            CHILD_SESSION,
            "developer",
            CALL_1,
            &TOTALS_1,
        )],
    );
    let (_, async_raw) = row_for_call(&async_sink, PARENT_SESSION, CALL_1);

    // Legacy sync `task`: the plugin attaches the completion attrs to the
    // dispatch tool span BEFORE it ends, so no child session span is needed.
    let task_sink = Arc::new(RecordingSink::default());
    let task_classifier = IngestClassifier::new(task_sink.clone() as Arc<dyn RowSink>);
    ingest(
        &task_classifier,
        vec![dispatch_tool_span(
            "b7ad6b7169203331",
            "task",
            CALL_1,
            CHILD_SESSION,
            Some(("developer", &TOTALS_1)),
        )],
    );
    let (task_row, task_raw) = row_for_call(&task_sink, PARENT_SESSION, CALL_1);
    assert_eq!(task_row.tool_name.as_deref(), Some("task"));

    assert_eq!(task_raw.get("childSessionId").and_then(Value::as_str), Some(CHILD_SESSION));
    assert_eq!(task_raw.get("childAgent").and_then(Value::as_str), Some("developer"));
    assert_eq!(task_raw.get("childTokens").and_then(Value::as_i64), Some(TOTALS_1.tokens));
    assert_eq!(task_raw.get("childCost").and_then(Value::as_f64), Some(TOTALS_1.cost));
    assert_eq!(task_raw.get("childMessages").and_then(Value::as_i64), Some(TOTALS_1.messages));
    assert_eq!(task_raw.get("childInputTokens").and_then(Value::as_i64), Some(TOTALS_1.input));
    assert_eq!(task_raw.get("childCacheReadTokens").and_then(Value::as_i64), Some(TOTALS_1.cache_read));
    assert_eq!(task_raw.get("childReasoningTokens").and_then(Value::as_i64), Some(TOTALS_1.reasoning));
    assert_eq!(task_raw.get("childOutputTokens").and_then(Value::as_i64), Some(TOTALS_1.output));

    // The nine projected child fields are identical between the two paths.
    assert_eq!(child_keys(&task_raw), child_keys(&async_raw));
}

// ── Idempotent re-export of the child session span ──────────────────────────

#[test]
fn re_exporting_the_child_session_span_writes_no_second_dispatch_row_patch() {
    let sink = Arc::new(RecordingSink::default());
    let classifier = IngestClassifier::new(sink.clone() as Arc<dyn RowSink>);

    ingest(
        &classifier,
        vec![dispatch_tool_span(
            "b7ad6b7169203331",
            "subagent",
            CALL_1,
            CHILD_SESSION,
            None,
        )],
    );
    let child_span = child_session_span(
        "b7ad6b7169203401",
        CHILD_SESSION,
        "developer",
        CALL_1,
        &TOTALS_1,
    );
    ingest(&classifier, vec![child_span.clone()]);

    let (patched, raw_before) = row_for_call(&sink, PARENT_SESSION, CALL_1);
    assert_eq!(raw_before.get("childTokens").and_then(Value::as_i64), Some(TOTALS_1.tokens));
    let writes_before = writes_for(&sink, RowKind::ToolUse, PARENT_SESSION, &patched.correlation_id);

    // Duplicate export of the identical child session span (at-least-once collector).
    ingest(&classifier, vec![child_span]);

    let rows_after = tool_rows_for(&sink, PARENT_SESSION);
    assert_eq!(rows_after.len(), 1);
    let (after, raw_after) = row_for_call(&sink, PARENT_SESSION, CALL_1);
    assert_eq!(after.correlation_id, patched.correlation_id);
    assert_eq!(raw_after, raw_before, "re-export must leave the row content unchanged");
    assert_eq!(
        writes_for(&sink, RowKind::ToolUse, PARENT_SESSION, &patched.correlation_id),
        writes_before,
        "a re-exported child session span must not write the dispatch row a second time"
    );
}

// ── Negative: unmatched call id leaves every row untouched, creates none ────

#[test]
fn unmatched_dispatch_call_id_leaves_rows_untouched_and_creates_none() {
    let sink = Arc::new(RecordingSink::default());
    let classifier = IngestClassifier::new(sink.clone() as Arc<dyn RowSink>);

    ingest(
        &classifier,
        vec![dispatch_tool_span(
            "b7ad6b7169203331",
            "subagent",
            CALL_1,
            CHILD_SESSION,
            None,
        )],
    );
    let before = tool_rows_for(&sink, PARENT_SESSION);
    assert_eq!(before.len(), 1);
    let raw_before = before[0].raw_json.clone();

    // The child session span names a call id no dispatch row carries.
    ingest(
        &classifier,
        vec![child_session_span(
            "b7ad6b7169203401",
            CHILD_SESSION_2,
            "developer",
            "call_does_not_exist",
            &TOTALS_1,
        )],
    );

    // The existing dispatch row is byte-identical and NO new ToolUse row exists
    // anywhere (the patch never creates a row).
    let after = tool_rows_for(&sink, PARENT_SESSION);
    assert_eq!(after.len(), 1);
    assert_eq!(after[0].raw_json, raw_before);
    let all_tool_rows: usize = sink
        .0
        .rows
        .lock()
        .unwrap()
        .keys()
        .filter(|(kind, _, _)| *kind == RowKind::ToolUse)
        .count();
    assert_eq!(all_tool_rows, 1, "an unmatched call id must not create a ToolUse row");
}

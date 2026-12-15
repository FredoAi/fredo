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
use telemetry_domain::rows::{RowKey, RowKind, RowUpsert};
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
        self.0.rows.lock().unwrap().insert(key, upsert);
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

//! Spec #3464 R-2.4 / R-3.1 / R-5.2 (QA rows F-61/F-68) — session-rollup
//! integration pins for the shared dispatch-tool predicate.
//!
//! Drives the public rollup surface
//! (`fredo_lib::infrastructure::application_data::session_rollup`) over
//! in-memory `RollupGroup`s:
//!   - a group whose ONLY non-subagent dispatch row is `tool_name="subagent"`
//!     with a non-excluded dispatch name ⇒ `user_dispatch_count >= 1` and
//!     `qualifies() == true`;
//!   - the identical legacy `task` control;
//!   - internal `build`/`plan` dispatch names are NOT counted (both tool names,
//!     via `subagent_type` AND the live `agent` key);
//!   - an `is_subagent = true` row is NOT counted;
//!   - similar-sounding non-dispatch tool names (`bash`, `subagents`,
//!     `my_subagent`, `Task`, `task.foo`) are NOT counted.
//!
//! The transitional chat row is deliberate: it makes `visible_turn_count == 0`,
//! so qualification rests ONLY on the dispatch count — the exact defect world
//! (`!= Some("task")`) yields `user_dispatch_count == 0` and
//! `qualifies() == false` here.

use fredo_lib::infrastructure::application_data::declaration::{
    SessionRollupKind, SessionRollupProjection,
};
use fredo_lib::infrastructure::application_data::session_rollup::{
    compute_facts, qualifies, RollupChatRow, RollupGroup, RollupToolRow,
};
use telemetry_domain::rows::RowState;

fn config() -> SessionRollupProjection {
    SessionRollupProjection {
        kind: SessionRollupKind::SessionRollup,
        exclude_dispatch_names: vec!["build".to_string(), "plan".to_string()],
        terminal_states: vec![RowState::Response, RowState::Timeout],
    }
}

/// A non-subagent transitional chat row (terminal + blank reply): counts in
/// `non_subagent_chat_row_count` but NOT in `visible_turn_count`.
fn transitional_chat(correlation_id: &str) -> RollupChatRow {
    RollupChatRow {
        correlation_id: correlation_id.to_string(),
        seq: 1,
        started_at_ns: Some(1_000),
        updated_at: "2026-12-15T00:00:00+00:00".to_string(),
        state: RowState::Response.as_str().to_string(),
        user_message: Some("delegate work".to_string()),
        agent_reply: None,
        parent_session_id: None,
        composited_child_session_id: None,
        provider: Some("open_code".to_string()),
    }
}

/// A non-subagent chat row with a real reply (a visible turn).
fn visible_chat(correlation_id: &str) -> RollupChatRow {
    let mut row = transitional_chat(correlation_id);
    row.agent_reply = Some("done".to_string());
    row
}

fn tool_row(
    correlation_id: &str,
    tool_name: Option<&str>,
    tool_input_json: Option<&str>,
    is_subagent: Option<bool>,
) -> RollupToolRow {
    RollupToolRow {
        correlation_id: correlation_id.to_string(),
        seq: 1,
        tool_name: tool_name.map(str::to_string),
        tool_input_json: tool_input_json.map(str::to_string),
        is_subagent,
    }
}

fn group(chats: Vec<RollupChatRow>, tools: Vec<RollupToolRow>) -> RollupGroup {
    RollupGroup {
        session_id: "ses_3464".to_string(),
        chats,
        tools,
        agents: vec![],
    }
}

#[test]
fn subagent_only_dispatch_row_counts_and_qualifies() {
    // The live args shape: `agent` (not `subagent_type`) + description + prompt.
    let live_args = r#"{"agent":"developer","description":"d","prompt":"P"}"#;
    let facts = compute_facts(
        &group(
            vec![transitional_chat("chat-1")],
            vec![tool_row("call-1", Some("subagent"), Some(live_args), Some(false))],
        ),
        &config(),
    );

    assert!(
        facts.user_dispatch_count >= 1,
        "a non-excluded `subagent` dispatch row must count; got {}",
        facts.user_dispatch_count
    );
    assert_eq!(facts.visible_turn_count, 0, "the chat row is transitional");
    assert_eq!(facts.non_subagent_chat_row_count, 1);
    assert!(
        qualifies(&facts),
        "a group whose only dispatch is a user-requested `subagent` call must qualify"
    );
}

#[test]
fn legacy_task_control_counts_and_qualifies_identically() {
    let legacy_args = r#"{"subagent_type":"developer","prompt":"p"}"#;
    let facts = compute_facts(
        &group(
            vec![transitional_chat("chat-1")],
            vec![tool_row("call-1", Some("task"), Some(legacy_args), Some(false))],
        ),
        &config(),
    );

    assert_eq!(facts.user_dispatch_count, 1);
    assert!(qualifies(&facts));
}

#[test]
fn internal_build_and_plan_dispatch_names_are_not_counted_for_either_tool_name() {
    let tools = vec![
        tool_row(
            "call-1",
            Some("subagent"),
            Some(r#"{"agent":"build","prompt":"execute tool"}"#),
            Some(false),
        ),
        tool_row(
            "call-2",
            Some("subagent"),
            Some(r#"{"agent":"plan","prompt":"plan"}"#),
            Some(false),
        ),
        tool_row(
            "call-3",
            Some("task"),
            Some(r#"{"subagent_type":"build","prompt":"execute tool"}"#),
            Some(false),
        ),
        tool_row(
            "call-4",
            Some("task"),
            Some(r#"{"subagent_type":"plan","prompt":"plan"}"#),
            Some(false),
        ),
    ];
    let facts = compute_facts(&group(vec![transitional_chat("chat-1")], tools), &config());

    assert_eq!(
        facts.user_dispatch_count, 0,
        "internal build/plan dispatch names must not count for subagent or task"
    );
    assert!(
        !qualifies(&facts),
        "a group whose only dispatches are internal build/plan must not qualify"
    );
}

#[test]
fn is_subagent_true_rows_are_not_counted() {
    let live_args = r#"{"agent":"developer","prompt":"P"}"#;
    let facts = compute_facts(
        &group(
            vec![transitional_chat("chat-1")],
            vec![tool_row("call-1", Some("subagent"), Some(live_args), Some(true))],
        ),
        &config(),
    );
    assert_eq!(
        facts.user_dispatch_count, 0,
        "a child-session row (is_subagent=true) is never a user dispatch"
    );
    assert!(!qualifies(&facts));
}

#[test]
fn similar_sounding_non_dispatch_tool_names_are_not_counted() {
    let args = r#"{"agent":"developer","prompt":"P"}"#;
    let tools = ["bash", "subagents", "my_subagent", "Task", "task.foo"]
        .iter()
        .enumerate()
        .map(|(i, name)| {
            tool_row(
                &format!("call-{i}"),
                Some(name),
                Some(args),
                Some(false),
            )
        })
        .collect();
    let facts = compute_facts(&group(vec![transitional_chat("chat-1")], tools), &config());

    assert_eq!(
        facts.user_dispatch_count, 0,
        "exact membership only — similar-sounding names are ordinary tools"
    );
}

#[test]
fn a_visible_turn_still_qualifies_without_any_dispatch() {
    let facts = compute_facts(
        &group(vec![visible_chat("chat-1")], vec![]),
        &config(),
    );
    assert_eq!(facts.visible_turn_count, 1);
    assert_eq!(facts.user_dispatch_count, 0);
    assert!(qualifies(&facts));
}

#[test]
fn multiple_subagent_dispatches_aggregate_their_count() {
    let args = r#"{"agent":"developer","prompt":"P"}"#;
    let facts = compute_facts(
        &group(
            vec![transitional_chat("chat-1")],
            vec![
                tool_row("call-1", Some("subagent"), Some(args), Some(false)),
                tool_row("call-2", Some("subagent"), Some(args), Some(false)),
                tool_row("call-3", Some("task"), Some(args), Some(false)),
            ],
        ),
        &config(),
    );
    assert_eq!(facts.user_dispatch_count, 3);
    assert!(qualifies(&facts));
}

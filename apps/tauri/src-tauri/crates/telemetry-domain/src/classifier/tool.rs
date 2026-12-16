//! The tool-use row family — `execute_tool` spans, the merge-then-ingest write
//! path for [`ToolUseRow`], and the parent-keyed copy.
//!
//! Moved verbatim from `infrastructure/rtdb/ingest.rs` by Spec #3201 ST-5; the
//! logic is unchanged, only its location and its two boundary types
//! (`RowUpsert` / [`RowSink`] instead of `IngestRow` / `Rtdb`).

use std::collections::HashSet;

use serde_json::Value;

use super::{
    changed_fields, content_no_op, i64_field, nested_str, rfc3339_now, str_field,
};
use crate::attrs::{
    ATTR_TOOL_CALL_ID, ATTR_TOOL_CALL_ID_FLAT, CHILD_COMPLETION_PAYLOAD_KEYS, MAP_CAPACITY,
};
use crate::event::FredoEvent;
use crate::merge::{apply_tool_use_patch, ToolUsePatch};
use crate::rows::{RowKind, RowState, RowUpsert, ToolUseRow, TOOL_USE_FIELDS};

impl super::IngestClassifier {
    /// Merge-then-ingest one tool-use patch. Returns `true` when written.
    pub(crate) async fn apply_tool_use(&self, patch: ToolUsePatch) -> bool {
        let Some(session) = patch.session_id.clone() else {
            return false;
        };
        let Some(corr) = patch.correlation_id.clone() else {
            return false;
        };
        let existing = self
            .sink
            .get_row(RowKind::ToolUse, &session, &corr)
            .await
            .unwrap_or(None)
            .and_then(|row| match row {
                RowUpsert::ToolUse(row) => Some(row),
                _ => None,
            });
        let existed = existing.is_some();
        let mut row = existing.unwrap_or_else(|| empty_tool_row(&session, &corr));
        let old = serde_json::to_value(&row).unwrap_or(Value::Null);
        apply_tool_use_patch(&mut row, &patch);
        let new = serde_json::to_value(&row).unwrap_or(Value::Null);
        let changed = changed_fields(&old, &new, TOOL_USE_FIELDS);
        if content_no_op(existed, &changed) {
            return false;
        }
        if let Err(e) = self
            .sink
            .ingest_row_upsert(RowUpsert::ToolUse(row), &changed)
            .await
        {
            tracing::warn!(target: "fredo::rtdb::ingest", session_id = %session, correlation_id = %corr, error = %e, "tool-use row ingest failed");
            return false;
        }
        true
    }

    pub(crate) async fn ingest_tool_with_copy(&self, patch: ToolUsePatch, child: &str) -> usize {
        self.apply_tool_use(patch.clone()).await;
        let mut copied = 0usize;
        if let Some(parent) = self.parent_of(child) {
            let mut copy = patch;
            copy.session_id = Some(parent.clone());
            self.apply_tool_use(copy).await;
            copied += 1;
        }
        copied
    }

    /// The session keys whose ToolUse rows can carry the dispatch row for a
    /// correlated dispatch: the dispatching `parent_session` itself followed by
    /// its ancestor chain via [`Self::parent_of`] (Spec #3464 round-3 Fix 1).
    ///
    /// A correlation id embeds its owner session prefix (`<sessionId>_<n>`), so
    /// a row at `(ancestor, correlation)` with the same id can only be the
    /// composited copy of the same dispatch row — no cross-dispatch collision.
    /// Bounded by [`MAP_CAPACITY`] with a visited-set cycle guard; stops on a
    /// missing/empty/self parent.
    fn completion_patch_targets(&self, parent_session: &str) -> Vec<String> {
        let mut targets = Vec::new();
        let mut visited = HashSet::new();
        let mut cursor = parent_session.to_string();
        while !cursor.is_empty()
            && visited.len() < MAP_CAPACITY
            && visited.insert(cursor.clone())
        {
            targets.push(cursor.clone());
            match self.parent_of(&cursor) {
                Some(parent) if !parent.is_empty() && parent != cursor => cursor = parent,
                _ => break,
            }
        }
        targets
    }

    /// Late child-completion patch of EXISTING dispatch tool-use rows
    /// (Spec #3464 round-2 Fix 2; round-3 Fix 1 extends it to the
    /// ancestor-keyed composited copies).
    ///
    /// The live `subagent` tool is asynchronous: its dispatch span ends before
    /// the child session closes, so the child's own closing `fredo.session`
    /// span is the carrier for the completion (`child_*`) attrs plus the
    /// dispatch link. Resolve the parent's dispatch `correlation_id` — from the
    /// classifier's `(parent session, tool call id)` map, else by scanning the
    /// parent's persisted ToolUse rows for the matching call id — then merge
    /// the projected camelCase child keys present in the child session span's
    /// payload into the `raw_json` of every existing row carrying that
    /// correlation across the ancestor chain (`parent_session` plus each
    /// ancestor via [`Self::parent_of`]), preserving every other key of each
    /// row. The selected-session view reads the ancestor-keyed composited copy
    /// of a nested dispatch, so the merge must land there too.
    ///
    /// NEVER creates a row: absent targets are skipped. `apply_tool_use`'s
    /// content-no-op gate makes a re-exported child session span a no-op on
    /// every target row. Returns `true` iff at least one row was written.
    pub(crate) async fn apply_child_completion_to_dispatch(
        &self,
        parent_session: &str,
        tool_call_id: &str,
        payload: &serde_json::Map<String, Value>,
    ) -> bool {
        if parent_session.is_empty() || tool_call_id.is_empty() {
            return false;
        }
        let mut correlation = self
            .dispatch_tool_call_to_correlation
            .lock()
            .ok()
            .and_then(|m| {
                m.get(&(parent_session.to_string(), tool_call_id.to_string()))
                    .cloned()
            });
        if correlation.is_none() {
            correlation = self
                .find_dispatch_correlation_by_call_id(parent_session, tool_call_id)
                .await;
        }
        let Some(correlation) = correlation else {
            tracing::debug!(
                target: "fredo::rtdb::ingest",
                parent_session_id = %parent_session,
                tool_call_id = %tool_call_id,
                "child-completion late patch skipped — no dispatch row matches the call id"
            );
            return false;
        };
        let present: Vec<(&str, &Value)> = CHILD_COMPLETION_PAYLOAD_KEYS
            .iter()
            .filter_map(|key| payload.get(*key).map(|value| (*key, value)))
            .collect();
        if present.is_empty() {
            return false;
        }
        let mut patched = 0usize;
        for target_session in self.completion_patch_targets(parent_session) {
            let existing = match self
                .sink
                .get_row(RowKind::ToolUse, &target_session, &correlation)
                .await
            {
                Ok(Some(RowUpsert::ToolUse(row))) => row,
                Ok(_) => {
                    tracing::debug!(
                        target: "fredo::rtdb::ingest",
                        target_session_id = %target_session,
                        correlation_id = %correlation,
                        "child-completion late patch skipped — dispatch row absent for target session"
                    );
                    continue;
                }
                Err(e) => {
                    tracing::warn!(
                        target: "fredo::rtdb::ingest",
                        target_session_id = %target_session,
                        correlation_id = %correlation,
                        error = %e,
                        "child-completion late patch skipped — dispatch row read failed"
                    );
                    continue;
                }
            };
            let Some(mut raw) = serde_json::from_str::<Value>(&existing.raw_json)
                .ok()
                .and_then(|v| v.as_object().cloned())
            else {
                tracing::debug!(
                    target: "fredo::rtdb::ingest",
                    target_session_id = %target_session,
                    correlation_id = %correlation,
                    "child-completion late patch skipped — dispatch row raw_json is not a JSON object"
                );
                continue;
            };
            for (key, value) in &present {
                raw.insert((*key).to_string(), (*value).clone());
            }
            let wrote = self
                .apply_tool_use(ToolUsePatch {
                    session_id: Some(target_session),
                    correlation_id: Some(correlation.clone()),
                    updated_at: Some(rfc3339_now()),
                    raw_json: Some(Value::Object(raw).to_string()),
                    ..ToolUsePatch::default()
                })
                .await;
            if wrote {
                patched += 1;
            }
        }
        patched > 0
    }

    /// Fallback dispatch-row lookup for [`Self::apply_child_completion_to_dispatch`]:
    /// enumerate the parent's ToolUse rows and match each row's `raw_json` call
    /// id (flat `tool_call_id` or the `gen_ai.tool.call.id` registry key)
    /// against `tool_call_id`.
    async fn find_dispatch_correlation_by_call_id(
        &self,
        parent_session: &str,
        tool_call_id: &str,
    ) -> Option<String> {
        let keys = self
            .sink
            .keys_for_session(RowKind::ToolUse, parent_session)
            .await
            .ok()?;
        for key in keys {
            let Ok(Some(RowUpsert::ToolUse(row))) = self
                .sink
                .get_row(RowKind::ToolUse, parent_session, &key.correlation_id)
                .await
            else {
                continue;
            };
            let Ok(raw) = serde_json::from_str::<Value>(&row.raw_json) else {
                continue;
            };
            let matches = raw
                .get(ATTR_TOOL_CALL_ID)
                .and_then(|v| v.as_str())
                .or_else(|| raw.get(ATTR_TOOL_CALL_ID_FLAT).and_then(|v| v.as_str()))
                .is_some_and(|id| id == tool_call_id);
            if matches {
                return Some(key.correlation_id);
            }
        }
        None
    }
}

pub(crate) fn empty_tool_row(session: &str, corr: &str) -> ToolUseRow {
    ToolUseRow {
        session_id: session.to_string(),
        correlation_id: corr.to_string(),
        seq: 0,
        started_at_ns: None,
        ended_at_ns: None,
        updated_at: rfc3339_now(),
        state: RowState::Init,
        provider: None,
        tool_name: None,
        tool_success: None,
        tool_error: None,
        duration_ms: None,
        tool_input_json: None,
        tool_output_json: None,
        is_subagent: None,
        raw_json: "{}".to_string(),
    }
}

pub(crate) fn tool_patch_from_row(existing: &ToolUseRow, parent: &str) -> ToolUsePatch {
    ToolUsePatch {
        session_id: Some(parent.to_string()),
        correlation_id: Some(existing.correlation_id.clone()),
        seq: None,
        started_at_ns: existing.started_at_ns,
        ended_at_ns: existing.ended_at_ns,
        updated_at: Some(rfc3339_now()),
        state: Some(existing.state),
        provider: existing.provider.clone(),
        tool_name: existing.tool_name.clone(),
        tool_success: existing.tool_success,
        tool_error: existing.tool_error.clone(),
        duration_ms: existing.duration_ms,
        tool_input_json: existing.tool_input_json.clone(),
        tool_output_json: existing.tool_output_json.clone(),
        is_subagent: existing.is_subagent,
        raw_json: Some(existing.raw_json.clone()),
    }
}

pub(crate) fn tool_patch_from_event(
    event: &FredoEvent,
    payload: &Value,
    correlation: &str,
    state: RowState,
    updated_at: &str,
) -> ToolUsePatch {
    ToolUsePatch {
        session_id: Some(event.session_id.clone()),
        correlation_id: Some(correlation.to_string()),
        seq: None,
        started_at_ns: None,
        ended_at_ns: None,
        updated_at: Some(updated_at.to_string()),
        state: Some(state),
        provider: Some(event.provider.as_str().to_string()),
        tool_name: event
            .tool_name
            .clone()
            .or_else(|| str_field(payload, &["toolName"])),
        tool_success: payload.get("toolSuccess").and_then(|v| v.as_bool()),
        tool_error: nested_str(payload, &["error", "message"]).or_else(|| {
            str_field(payload, &["toolError"])
        }),
        duration_ms: i64_field(payload, &["durationMs"]),
        tool_input_json: str_field(payload, &["input", "toolInputJson"]),
        tool_output_json: str_field(payload, &["output", "toolOutputJson"]),
        is_subagent: Some(
            payload
                .get("is_subagent")
                .and_then(|v| v.as_bool())
                .unwrap_or(false)
                || payload
                    .get("agent.type")
                    .and_then(|v| v.as_str())
                    .map(|s| s == "subagent")
                    .unwrap_or(false),
        ),
        raw_json: Some(payload.to_string()),
    }
}

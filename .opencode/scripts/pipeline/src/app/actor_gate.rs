//! The actor gate — the THREE refusal shapes a verb uses, extracted ONCE per shape
//! it has today (ST-2 / AC2). Unifying them would change recorded evidence for at
//! least four actions, so each shape is preserved EXACTLY:
//!
//! - `require_actor_recording` (G1a): appends a `blocked` event with `?` then prints.
//!   A failed append propagates (exit 1), as the inline blocks did.
//! - `require_actor_best_effort` (G1b): appends the `blocked` event BEST-EFFORT
//!   (`let _ = ...`) so a failed append cannot abort the refusal (the machinist verbs).
//! - `require_actor_silent` (G2): prints only, records NOTHING (set-permission,
//!   human.review).
//!
//! The other two shapes stay where they are and are NOT routed through here:
//! - G3 — `prune` keeps its own `a.actor != "orchestrator"` compare inside its flow.
//! - G4 — `post-comments` applies NO gate at all (though `ACTION_SPECS` advertises
//!   `orchestrator | tester`); that drift is its own spec and is preserved.
//!
//! A `false` / `Ok(false)` return maps to `return Ok(())` at the call site — exit 0,
//! exactly as the inline blocks did.

use crate::prelude::*;


/// Action-specific refusal detail. `None` = today's generic sentence, byte-identical.
/// The match is on the EXACT action name, never a prefix: `create-worktree` shares
/// G1a and must keep the generic sentence.
fn refusal_detail(action: &str) -> Option<&'static str> {
    match action {
        "create-issue" => Some("issue creation belongs to the Product Owner - the one role that shapes and sizes a backlog at intake"),
        _ => None,
    }
}


/// The ONE denial message: `BLOCKED: ` is print-only, the rest is also the event
/// message. Every refusal shape binds this builder so print and record cannot drift.
pub(crate) fn denial_message(action: &str, actor: &str) -> String {
    match refusal_detail(action) {
        Some(detail) => format!("actor {} not allowed to {}: {}", actor, action, detail),
        None => format!("actor {} not allowed to {}", actor, action),
    }
}


/// G1a — event-propagating refusal. Returns `Ok(true)` when the actor is allowed;
/// otherwise records a `blocked` event and returns `Ok(false)`.
pub(crate) fn require_actor_recording(a: &ActionArgs) -> anyhow::Result<bool> {
    if actor_allowed(a.action.as_str(), &a.actor) {
        return Ok(true);
    }
    let msg = denial_message(a.action.as_str(), &a.actor);
    append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &msg)?;
    println!("BLOCKED: {}", msg);
    Ok(false)
}


/// G1b — event-swallowed refusal. Returns `Ok(true)` when allowed; otherwise records
/// the `blocked` event best-effort and returns `Ok(false)`.
pub(crate) fn require_actor_best_effort(a: &ActionArgs) -> anyhow::Result<bool> {
    if actor_allowed(a.action.as_str(), &a.actor) {
        return Ok(true);
    }
    let msg = denial_message(a.action.as_str(), &a.actor);
    let _ = append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &msg);
    println!("BLOCKED: {}", msg);
    Ok(false)
}


/// G2 — print-only refusal. Returns `true` when allowed; otherwise prints and records
/// NOTHING.
pub(crate) fn require_actor_silent(a: &ActionArgs) -> bool {
    if actor_allowed(a.action.as_str(), &a.actor) {
        return true;
    }
    println!("BLOCKED: {}", denial_message(a.action.as_str(), &a.actor));
    false
}


// ── Tests — the builder's two arms, and the gate's admission, without a harness ──

#[cfg(test)]
mod tests {
    use super::*;

    const PO_REASON: &str = "issue creation belongs to the Product Owner - the one role that shapes and sizes a backlog at intake";

    #[test]
    fn create_issue_carries_the_named_reason() {
        assert_eq!(
            denial_message("create-issue", "orchestrator"),
            format!("actor orchestrator not allowed to create-issue: {}", PO_REASON)
        );
    }

    #[test]
    fn other_verbs_keep_the_generic_sentence_with_no_colon() {
        for action in ["close-issue", "transition", "block", "upload-evidence", "create-worktree"] {
            let msg = denial_message(action, "developer");
            assert_eq!(msg, format!("actor developer not allowed to {}", action));
            assert!(!msg.contains(':'), "{} must not carry a reason suffix: {}", action, msg);
        }
    }

    #[test]
    fn the_match_is_on_the_exact_action_name_not_a_prefix() {
        assert_eq!(refusal_detail("create-issue"), Some(PO_REASON));
        assert_eq!(refusal_detail("create-worktree"), None);
        assert_eq!(refusal_detail("create"), None);
        assert_eq!(refusal_detail("edit-issue"), None);
    }

    #[test]
    fn the_gate_admits_only_the_product_owner() {
        assert!(actor_allowed("create-issue", "product-owner"));
        assert!(!actor_allowed("create-issue", "orchestrator"));
        // The named control: edit-issue stays dual.
        assert!(actor_allowed("edit-issue", "product-owner"));
        assert!(actor_allowed("edit-issue", "orchestrator"));
    }
}

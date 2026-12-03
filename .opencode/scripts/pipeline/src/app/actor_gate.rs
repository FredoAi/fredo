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


/// G1a — event-propagating refusal. Returns `Ok(true)` when the actor is allowed;
/// otherwise records a `blocked` event and returns `Ok(false)`.
pub(crate) fn require_actor_recording(a: &ActionArgs) -> anyhow::Result<bool> {
    if actor_allowed(a.action.as_str(), &a.actor) {
        return Ok(true);
    }
    append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action))?;
    println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
    Ok(false)
}


/// G1b — event-swallowed refusal. Returns `Ok(true)` when allowed; otherwise records
/// the `blocked` event best-effort and returns `Ok(false)`.
pub(crate) fn require_actor_best_effort(a: &ActionArgs) -> anyhow::Result<bool> {
    if actor_allowed(a.action.as_str(), &a.actor) {
        return Ok(true);
    }
    let _ = append_event(req_issue(a).unwrap_or(0), a.action.as_str(), &a.actor, "unknown", "blocked", &format!("actor {} not allowed to {}", a.actor, a.action));
    println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
    Ok(false)
}


/// G2 — print-only refusal. Returns `true` when allowed; otherwise prints and records
/// NOTHING.
pub(crate) fn require_actor_silent(a: &ActionArgs) -> bool {
    if actor_allowed(a.action.as_str(), &a.actor) {
        return true;
    }
    println!("BLOCKED: actor {} not allowed to {}", a.actor, a.action);
    false
}

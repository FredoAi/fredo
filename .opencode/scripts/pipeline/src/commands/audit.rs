//! The `audit` read verb's root-cause reader. The evidence bundle it feeds is
//! built in `app/audit.rs`; the `audit-record` arm itself stays inline in
//! `commands/run_action.rs` until SPEC-2b dissolves it.

use crate::prelude::*;


/// Root cause of the most recent failed audit verdict (`--root-cause` on
/// audit-record restart; SI-decision data). None for legacy restarts.
pub(crate) fn last_root_cause(issue: u32) -> Option<String> {
    read_issue_events(issue)
        .into_iter()
        .filter(|e| e.event_name == "audit.verdict" && e.outcome == "failed")
        .filter_map(|e| e.attributes.get("rootCause").cloned())
        .next_back()
}

//! The verb helpers shared by the command modules (`req_issue`).

pub(crate) mod run_action;
pub(crate) mod transition;
pub(crate) mod create_worktree;
pub(crate) mod prune;
pub(crate) mod create_issue;
pub(crate) mod edit_issue;
pub(crate) mod comment;
pub(crate) mod reconcile_verdict;
pub(crate) mod record_improvement;
pub(crate) mod audit_record;
pub(crate) mod close_issue;
pub(crate) mod upload_evidence;
pub(crate) mod link_revision;
pub(crate) mod post_comments;
pub(crate) mod block;
pub(crate) mod unblock;
pub(crate) mod update_plan;
pub(crate) mod human_review;
pub(crate) mod interaction_limit;
pub(crate) mod hardening_lock_open_issues;
pub(crate) mod close_dependabot_prs;
pub(crate) mod remove_worktree;
pub(crate) mod help;
pub(crate) mod context;
pub(crate) mod set_permission;
pub(crate) mod sync_spec_branch;
pub(crate) mod align_root;
pub(crate) mod maint_pr;
pub(crate) mod land_machine_pr;
pub(crate) mod dispatch;
pub(crate) mod tokens;
pub(crate) mod families;
pub(crate) mod tests_commit;
pub(crate) mod triage_init;
pub(crate) mod metrics;
pub(crate) mod build_identity;
pub(crate) mod audit;
pub(crate) mod health;
pub(crate) mod kpi;
pub(crate) mod improvement;
pub(crate) mod verify;
pub(crate) mod trunk_bypass;
pub(crate) mod spike_decide;

use crate::prelude::*;


pub(crate) fn req_issue(a: &ActionArgs) -> anyhow::Result<u32> {
    a.issue.ok_or_else(|| anyhow::anyhow!("--issue <N> is required for action {}", a.action))
}

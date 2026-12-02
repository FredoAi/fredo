//! The verb helpers shared by the command modules (`req_issue`).

pub(crate) mod run_action;
pub(crate) mod help;
pub(crate) mod context;
pub(crate) mod set_permission;
pub(crate) mod sync_spec_branch;
pub(crate) mod align_root;
pub(crate) mod maint_pr;
pub(crate) mod land_machine_pr;
pub(crate) mod dispatch;
pub(crate) mod tests_commit;
pub(crate) mod triage_init;
pub(crate) mod metrics;
pub(crate) mod audit;
pub(crate) mod health;
pub(crate) mod improvement;
pub(crate) mod verify;
pub(crate) mod trunk_bypass;

use crate::prelude::*;


pub(crate) fn req_issue(a: &ActionArgs) -> anyhow::Result<u32> {
    a.issue.ok_or_else(|| anyhow::anyhow!("--issue <N> is required for action {}", a.action))
}

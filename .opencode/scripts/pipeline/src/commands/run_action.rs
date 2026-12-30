//! `run_action` — the verb dispatcher. DISSOLVED (#3203 / SPEC-2b): every arm is a
//! one-line call to its command module (`commands/<verb>.rs::run`), which parses args
//! and calls an `app::`/`domain::` flow. NO logic lives here — pin A2-a asserts the arm
//! set is set-equal to the actions `ACTION_SPECS` defines and that every arm is a call.
//!
//! `context` is dispatched in `main.rs` (not here); `help` and the `mock-*` verbs are
//! also handled in `main.rs`. The actor gate each verb enforces is `ACTION_SPECS` in
//! `commands/help.rs` — the same table `--action help` enumerates, so enforcement and
//! enumeration cannot drift.

use crate::prelude::*;


pub(crate) fn run_action(a: &ActionArgs) -> anyhow::Result<()> {
    match a.action.as_str() {
        "create-issue" => create_issue::run(a)?,
        "edit-issue" => edit_issue::run(a)?,
        "link-revision" => link_revision::run(a)?,
        "comment" => comment::run(a)?,
        "post-comments" => post_comments::run(a)?,
        "reconcile-verdict" => reconcile_verdict::run(a)?,
        "record-improvement" => record_improvement::run(a)?,
        "transition" => transition::run(a)?,
        "block" => block::run(a)?,
        "unblock" => unblock::run(a)?,
        "close-issue" => close_issue::run(a)?,
        "create-worktree" => create_worktree::run(a)?,
        "remove-worktree" => remove_worktree::run(a)?,
        "update-plan" => update_plan::run(a)?,
        "triage-init" => triage_init::run(a)?,
        "tests-commit" => tests_commit::run(a)?,
        "prune" => prune::run(a)?,
        "metrics" => metrics::run(a)?,
        "build-identity" => build_identity::run(a)?,
        "audit" => audit::run(a)?,
        "audit-record" => audit_record::run(a)?,
        "upload-evidence" => upload_evidence::run(a)?,
        "health" => health::run(a)?,
        "trunk-bypass" => trunk_bypass::run(a)?,
        "improvement" => improvement::run(a)?,
        "verify" => verify::run(a)?,
        "hardening-lock-open-issues" => hardening_lock_open_issues::run(a)?,
        "interaction-limit" => interaction_limit::run(a)?,
        "close-dependabot-prs" => close_dependabot_prs::run(a)?,
        "set-permission" => set_permission::run(a)?,
        "human.review" => human_review::run(a)?,
        "dispatch" => dispatch::run(a)?,
        "dispatch-superseded" => dispatch::run_superseded(a)?,
        "dispatch-session" => dispatch::run_session(a)?,
        "tokens" => tokens::run(a)?,
        "families" => families::run(a)?,
        "maint-pr-waive" => maint_pr::run_waive(a)?,
        "maint-pr" => maint_pr::run(a)?,
        "land-machine-pr" => land_machine_pr::run(a)?,
        "sync-spec-branch" => sync_spec_branch::run(a)?,
        "align-root" => align_root::run(a)?,
        "spike-decide" => spike_decide::run(a)?,
        other => anyhow::bail!("unknown action: {}", other),
    }
    Ok(())
}

//! `sync-spec-branch` — merge `origin/main` into `spec/<N>`.

use crate::prelude::*;


/// `sync-spec-branch` — thin command module (ST-6 / AC2): actor gate (G1a), then the app fn.
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_recording(a)? {
        return Ok(());
    }
    let issue = req_issue(a)?;
    sync_spec_branch(issue)
}


/// `sync-spec-branch` (#3198): merge `origin/main` into `spec/<issue>` in a
/// throwaway detached worktree so the open spec PR becomes mergeable again.
///
/// **Why the machine runs git:** the resolution path was closed to every agent. The
/// developer is explicitly denied `git merge main*`/`git merge master*` (and
/// `git merge origin/main` falls to the catch-all deny); the Orchestrator holds no
/// `git checkout`/`git merge` at all; and permission grants are restart-inert, so a
/// sandbox edit cannot unblock the run that needs it. `playbooks/orchestrator.md`
/// step 6 still instructs the `fetch && merge && push` sync — this action is its
/// executable form, and it works in the run that found the problem.
///
/// **Contract:**
/// - orchestrator-gated by `actor_allowed`; legal only in `implementation`/`testing`
///   and in the gate phases `post-audit`/`cleanup` — the descent guard (G-421) now
///   also refuses at the `post-audit → cleanup` gate (M5), so the remedy must be
///   callable there;
/// - `spec/<N>` must exist on `origin` (a merged+deleted branch is the post-merge
///   recreate path, not a sync);
/// - the merge is a MERGE (`--no-ff -m …`, published history preserved — never a
///   rebase, never a force-push), performed in a DETACHED throwaway worktree so the
///   repo root's HEAD/index/working tree are never moved (the served tree keeps
///   serving);
/// - nothing is auto-resolved: on conflict the merge is ABORTED, the published ref is
///   asserted unchanged, and the action fails loudly naming the conflicted paths;
/// - on a clean merge it pushes `HEAD:spec/<N>`, verifies PR `mergeable` is no longer
///   `CONFLICTING`, records `spec-branch.synced` (`branch`/`main`/`tip`), and tells
///   the caller to re-serve the root (G-032) before the tester runs.
pub(crate) fn sync_spec_branch(issue: u32) -> anyhow::Result<()> {
    let branch = format!("spec/{}", issue);
    let phase = current_phase(issue)?;
    // M5: the branch-motion remedy must be reachable in EXACTLY the phases where
    // the descent guard can refuse. The G-421 guard now also fires at the
    // `post-audit → cleanup` gate (a PASS round skips the `→ testing` leg the
    // deferral assumed), so a refusal there must name a remedy the addressed actor
    // can actually run — i.e. this action must not be phase-gated out of the gate.
    if !matches!(phase, Phase::Implementation | Phase::Testing | Phase::PostAudit | Phase::Cleanup) {
        anyhow::bail!(
            "sync-spec-branch is only valid while the issue is in implementation, testing, post-audit or cleanup (it is in {})",
            phase.as_str()
        );
    }
    // MEASURED (#3241): "absent" here refuses with "nothing to sync". A read
    // failure reported as absent would tell the operator the branch is gone while
    // it is present — name the unknown instead of asserting an absence.
    let present = remote_branch_state(&branch)
        .or_fail(&format!("cannot decide whether `{}` exists on origin", branch))?;
    if !present {
        anyhow::bail!(
            "`{}` does not exist on origin — nothing to sync (a post-merge restart recreates it from origin/main)",
            branch
        );
    }
    run_cmd("git", &["fetch", "origin", "main"])?;
    run_cmd("git", &["fetch", "origin", &branch])?;
    let main_sha = run_cmd("git", &["rev-parse", "origin/main"])?.trim().to_string();
    let pre_tip = run_cmd("git", &["rev-parse", &format!("origin/{}", branch)])?.trim().to_string();
    if run_cmd("git", &["merge-base", "--is-ancestor", "origin/main", &format!("origin/{}", branch)]).is_ok() {
        println!(
            "SPEC BRANCH IN SYNC: `{}` already contains origin/main ({}) — nothing to merge",
            branch, short_sha(&main_sha)
        );
        return Ok(());
    }
    let root = project_root()?;
    let wt = root.join(".worktrees").join(format!("sync-{}-{}", issue, uuid::Uuid::new_v4()));
    let wt_str = wt.to_string_lossy().to_string();
    run_cmd("git", &["worktree", "add", "--detach", &wt_str, &format!("origin/{}", branch)])
        .map_err(|e| anyhow::anyhow!("cannot create the sync worktree at {}: {}", wt_str, e))?;

    let merge_msg = format!("merge origin/main into {}", branch);
    let merge = run_git_in(&wt, &["merge", "--no-ff", "-m", &merge_msg, "origin/main"]);
    if let Err(e) = merge {
        // A machine must never invent a resolution: collect the unmerged paths,
        // abort, prove the published ref never moved, clean the worktree, and fail.
        let conflicted = run_git_in(&wt, &["diff", "--name-only", "--diff-filter=U"]).unwrap_or_default();
        let _ = run_git_in(&wt, &["merge", "--abort"]);
        let post_tip = run_cmd("git", &["rev-parse", &format!("origin/{}", branch)]).unwrap_or_default();
        let _ = remove_worktree_robust(&wt_str);
        if post_tip.trim() != pre_tip.trim() {
            anyhow::bail!(
                "sync ABORTED: the merge failed AND `origin/{}` moved ({} -> {}) — a human must inspect the branch before anything else runs",
                branch, short_sha(&pre_tip), short_sha(post_tip.trim())
            );
        }
        let paths: Vec<String> = conflicted.lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect();
        anyhow::bail!(
            "sync ABORTED — `{}` conflicts with origin/main ({}); the published branch is unchanged at {}. Conflicted path(s): {}. \
The machine never invents a conflict resolution: resolve these by hand on the spec branch, then re-run `--action sync-spec-branch` ({})",
            branch, short_sha(&main_sha), short_sha(&pre_tip),
            if paths.is_empty() {
                "(git reported a failed merge with no unmerged path list)".to_string()
            } else {
                paths.join(", ")
            },
            e
        );
    }

    let tip = run_git_in(&wt, &["rev-parse", "HEAD"]).map(|s| s.trim().to_string()).unwrap_or_default();
    run_git_in(&wt, &["push", "origin", &format!("HEAD:{}", branch)]).map_err(|e| {
        let _ = remove_worktree_robust(&wt_str);
        anyhow::anyhow!(
            "merged origin/main cleanly but pushing HEAD:{} failed: {} (the published branch is unchanged — nothing half-landed)",
            branch, e
        )
    })?;
    let _ = remove_worktree_robust(&wt_str);

    // Verify the PR actually became mergeable. A read failure or `UNKNOWN` (GitHub
    // computes mergeability asynchronously) is inconclusive, never fatal.
    if let Some(pr) = open_spec_pr_number(issue) {
        if let Some(state) = pr_mergeable(&pr) {
            if state.eq_ignore_ascii_case("CONFLICTING") {
                anyhow::bail!(
                    "merged origin/main into `{}` and pushed the new tip, but PR #{} still reports CONFLICTING — inspect it before the test round",
                    branch, pr
                );
            }
        }
    }
    append_event_attrs(
        issue,
        "spec-branch.synced",
        "orchestrator",
        phase.as_str(),
        "success",
        &format!("merged origin/main ({}) into {} -> tip {}", short_sha(&main_sha), branch, short_sha(&tip)),
        &[("branch", branch.as_str()), ("main", main_sha.as_str()), ("tip", tip.as_str())],
    )?;
    println!(
        "SPEC BRANCH SYNCED: merged origin/main ({}) into `{}` — new tip {}. Re-serve the root at this tip (G-032) before the tester runs: dev-env.ps1 -Action Up -Spec {}",
        short_sha(&main_sha), branch, short_sha(&tip), issue
    );
    Ok(())
}

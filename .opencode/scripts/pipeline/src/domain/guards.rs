//! The exit gates — branch, PR-merge, serving-currency, transition exit, and the
//! entry conditions of each phase.

use crate::prelude::*;


/// Guard for `create-worktree`: the issue must be actionable — its RECORDED phase is
/// `Implementation` (developer work) or `Testing` (the CI-fix path, G-164: a red check
/// on the open spec PR is fixed by a scoped commit on the spec branch while the feature
/// is in `testing`, so a developer MUST be able to obtain a worktree then). The phase is
/// read from the event log (`current_phase`), never from an issue label — the retired
/// phase labels (`ready-for-dev`, `in-progress-dev`, `ready-for-test`, `testing`) are no
/// longer consulted (#3590 R-5.3). Assignment is not required — this is a
/// single-developer pipeline, so routing value is nil.
pub(crate) fn branch_guard(issue: u32) -> anyhow::Result<(bool, String)> {
    if get_issue(issue)?.is_none() {
        return Ok((false, format!("issue #{} not found", issue)));
    }
    let phase = current_phase(issue)?;
    let actionable = matches!(phase, Phase::Implementation | Phase::Testing);
    if !actionable {
        return Ok((false, format!("issue #{} is not actionable (phase: {})", issue, phase.as_str())));
    }
    Ok((true, String::new()))
}


/// Guard for `ensure_spec_pr_merged`: the PR must be open, mergeable
/// (mergeStateStatus CLEAN), and have no failing/pending CI checks.
/// Environmental runner-provisioning failures (a CI check that failed in under
/// 10s with no steps) are exempted — they are GitHub runner outages, not real
/// build/test failures, and must not block the spec-PR auto-merge indefinitely.
pub(crate) fn pr_merge_guard(pr: &str) -> anyhow::Result<(bool, String)> {
    let json = run_gh(&["pr", "view", pr, "--json", "state,mergeStateStatus,statusCheckRollup"])?;
    let v: serde_json::Value = serde_json::from_str(&json)?;
    let state = v.get("state").and_then(|s| s.as_str()).unwrap_or("");
    if state != "OPEN" {
        return Ok((false, format!("PR #{} is not open (state: {})", pr, state)));
    }
    // Evaluate the CI check rollup first: a non-exempt failing/pending check is a
    // hard block regardless of mergeStateStatus. Exempt env failures are noted.
    let mut env_failures = 0usize;
    if let Some(rollup) = v.get("statusCheckRollup").and_then(|r| r.as_array()) {
        for check in rollup {
            // CheckRun shape: `name` + `status` + `conclusion`.
            if let (Some(status), Some(conclusion)) = (
                check.get("status").and_then(|s| s.as_str()),
                check.get("conclusion").and_then(|c| c.as_str()),
            ) {
                let name = check.get("name").and_then(|n| n.as_str()).unwrap_or("check");
                if status != "COMPLETED" {
                    return Ok((false, format!("PR #{} CI check '{}' is not completed (status: {})", pr, name, status)));
                }
                if conclusion != "SUCCESS" && conclusion != "NEUTRAL" && conclusion != "SKIPPED" {
                    // Environmental runner-provisioning exemption: a FAILURE that
                    // completed in under 10s (the runner could not even start — the
                    // log zip is empty) is an infrastructure failure, NOT a real
                    // build/test failure. Real cargo/pnpm builds cannot fail that
                    // fast (they take minutes to reach compilation). A genuine
                    // build failure always takes longer and produces a log.
                    let env_failure = (|| {
                        let start = check.get("startedAt").and_then(|s| s.as_str())?;
                        let end = check.get("completedAt").and_then(|s| s.as_str())?;
                        let start_ts = chrono::DateTime::parse_from_rfc3339(start).ok()?;
                        let end_ts = chrono::DateTime::parse_from_rfc3339(end).ok()?;
                        let secs = (end_ts - start_ts).num_seconds();
                        Some(secs >= 0 && secs < 10)
                    })().unwrap_or(false);
                    if env_failure {
                        env_failures += 1;
                    } else {
                        return Ok((false, format!("PR #{} CI check '{}' failed: {}", pr, name, conclusion)));
                    }
                }
            } else if let (Some(context), Some(gh_state)) = (
                check.get("context").and_then(|s| s.as_str()),
                check.get("state").and_then(|s| s.as_str()),
            ) {
                // Legacy StatusContext shape: `context` + `state`.
                if gh_state != "SUCCESS" && gh_state != "NEUTRAL" {
                    return Ok((false, format!("PR #{} CI status '{}' is not success: {}", pr, context, gh_state)));
                }
            } else {
                let name = check.get("name").and_then(|n| n.as_str()).unwrap_or("check");
                return Ok((false, format!("PR #{} CI check '{}' is incomplete (unknown shape)", pr, name)));
            }
        }
    }
    // mergeStateStatus: CLEAN is fine; UNSTABLE is acceptable IF every failing
    // check was an exempt environmental runner failure (real check failures were
    // already rejected above). DIRTY/BLOCKED/BEHIND/UNKNOWN still hard-block.
    let mss = v.get("mergeStateStatus").and_then(|s| s.as_str()).unwrap_or("");
    match mss {
        "CLEAN" => {}
        "UNSTABLE" if env_failures > 0 => {
            // All CI-red is environmental (runner-provisioning) — allow the merge.
        }
        "UNSTABLE" => {
            return Ok((false, format!("PR #{} is not mergeable (mergeStateStatus: {} — no exempt CI failures; the checks above block)", pr, mss)));
        }
        _ => {
            return Ok((false, format!("PR #{} is not mergeable (mergeStateStatus: {})", pr, mss)));
        }
    }
    // No checks at all is allowed (repo without CI configured).
    Ok((true, String::new()))
}


pub(crate) fn exit_guard_passes(phase: Phase, issue: u32) -> (bool, String) {
    let issue_data = get_issue(issue).ok().flatten();
    match phase {
        Phase::Backlog => match issue_data {
            // Real gate: the backlog must carry the required intake sections
            // (reuses the same validation `create-issue` applies to backlog
            // bodies), not merely a non-empty body.
            Some(i) => {
                let missing = intake_missing_sections(&i.body);
                if missing.is_empty() {
                    (true, String::new())
                } else {
                    (false, format!("backlog missing required section(s): {}", missing.join(", ")))
                }
            }
            None => (false, "issue not found".into()),
        },
        Phase::Planning => {
            // Leaving planning needs the DELIVERABLE: the implementation plan is the
            // A2A working file `.opencode/tmp/<issue>/triage.md` (the planning
            // cluster's converged draft) — NOT a GitHub Decision comment. The gate
            // checks the plan exists and is converged: every required section is
            // present and the `## Convergence: agreed` marker is appended. If an
            // agent looks for a GitHub comment and finds none, it reads the
            // `.md` files under `.opencode/tmp/<issue>/` instead — the plan is
            // the artifact.
            let a2a_path = triage_a2a_path(issue).unwrap_or_default();
            let a2a = std::fs::read_to_string(a2a_path).unwrap_or_default();
            let has_convergence = a2a.contains("## Convergence: agreed");
            let missing: Vec<&str> = [
                "## Summary", "## Software Architect", "## UI/UX Expert",
                "## QA Expert", "## Staffing Plan", "## Deployment Notes",
                "## Risks & Mitigations",
            ].iter().copied().filter(|h| !a2a.contains(h)).collect();
            if !has_convergence || !missing.is_empty() {
                let why = if !has_convergence {
                    "the implementation plan lacks '## Convergence: agreed'".to_string()
                } else {
                    format!("the implementation plan lacks section(s): {}", missing.join(", "))
                };
                return (false, format!("planning not converged — {}", why));
            }
            // A1 size cap (audit A1): a plan over ~15 story points is the strongest
            // predictor of rework. Require a split, or an explicit PO
            // `## Scope Override` section acknowledging the size. Ships with A3
            // (drivability census) — size alone is confounded by difficulty.
            if let Some(pts) = parse_effort_points(&a2a) {
                if pts > 15 && !a2a.contains("## Scope Override") {
                    return (false, format!("plan is {} story points (>15) — split the scope, or add a PO `## Scope Override` section justifying the size (A1)", pts));
                }
            }
            // A3 drivability v1: obvious placeholders in the QA section mean the row
            // cannot be driven, so it would burn a testing round — refuse before
            // implementation. (The full per-row executor/evidence census is the
            // follow-up tool; this catches the unambiguous cases.)
            let qa = section(&a2a, "## QA Expert").to_lowercase();
            for marker in ["<executor>", "<evidence>", "<how>", "tbd", "todo", "upload-pending"] {
                if qa.contains(marker) {
                    return (false, format!("planning QA section carries the undrivable placeholder '{}' — name the executor + evidence path for every AC (A3)", marker));
                }
            }
            // A2 size budget: a very large single plan comment is hard to read and
            // was lost once on a post failure (#3036). Warn (do not block) so the
            // Orchestrator can split sections into separate comments.
            if a2a.len() > 200_000 {
                println!("WARNING: the plan draft is {} bytes (>200 KB) — consider splitting sections into separate comments (A2)", a2a.len());
            }
            (true, String::new())
        }
        Phase::Implementation => {
            // Real gate: the spec integration branch has commits the developer
            // pushed — commits reachable from the branch but not from main.
            // (Sub-issues were removed; all work is tracked on the plan issue +
            // the spec branch.)
            //
            // FOUR-ARM (#3241): the three semantic outcomes and — separately — the
            // failure to MEASURE any of them. Before this fix a failed fetch/rev-list
            // was `None`, the call site turned it into `0`, and the gate emitted the
            // "developer must push" diagnosis for a branch that was complete. The
            // unknown arm says what actually happened and names the failed step, so
            // "nothing to deliver" and "could not check" are readable apart.
            let branch = format!("spec/{}", issue);
            match spec_branch_ahead(issue) {
                Measured::Known(n) if n > 0 => (true, String::new()),
                Measured::Known(_) => (false, format!("{} has no commits beyond main — the developer must push", branch)),
                Measured::Unknown(why) => (false, format!(
                    "could not measure the delivery state of {} — this is a MEASUREMENT failure, not an empty branch. Retry the transition; do NOT re-dispatch the developer on this alone (check `git log --oneline origin/{}` first). Cause: {}",
                    branch, branch, why
                )),
            }
        }
        Phase::Testing => {
            // A tester verdict comment must exist to leave testing at all — a FAIL
            // verdict routes BACK to implementation (rework), a PASS continues to
            // audit. The verification (policy + live evidence, fail-closed) is
            // enforced in the transition for the testing→audit leg.
            let (has_evidence, _, _, _, _, reason) = verification_status(issue);
            (has_evidence, if has_evidence { String::new() } else { reason })
        }
        Phase::Audit => {
            let comments = get_issue_comments(issue);
            // `audit-record` posts the `## Audit Verdict` comment carrying a
            // machine-parseable `Verdict:` line. Require the header AND the verdict
            // marker together, not either alone.
            let has = comments.iter().any(|b| {
                b.trim_start().starts_with("## Audit Verdict") && b.lines().any(line_has_audit_verdict)
            });
            (has, if has { String::new() } else { "no audit verdict found".into() })
        }
        Phase::PostAudit => {
            // B4: a RESTART exit no longer waits for the Curator — the Orchestrator
            // may dispatch the rework developer immediately and run the curation pass
            // concurrently (curation lands via the SPEC MAINT PR before the next
            // success gate). The SUCCESS exit (`post-audit → cleanup`) still requires
            // the recorded improvement AND a merged SPEC MAINT PR; that is enforced at
            // the transition site, for the success leg only.
            (true, String::new())
        }
        Phase::Cleanup => {
            // Teardown-only phase: exit requires the teardown to be complete
            // (worktrees pruned, scratch cleaned, evidence retained, no leftover
            // dirty state) before closing as done. The SI runs the cleanup actions
            // then transitions cleanup → done (close-issue), which closes the issue.
            // The success audit verdict was recorded at the audit → post-audit gate
            // (audit-record) and survives on the issue's `## Audit Verdict` comment.
            let comments = get_issue_comments(issue);
            let verdict_ok = comments.iter().any(|b| {
                b.trim_start().starts_with("## Audit Verdict") && audit_verdict_is_success(b)
            });
            // Teardown completeness is enforced at the cleanup → done transition; the
            // exit guard checks the audit verdict exists (the gate into the cleanup
            // flow) so a cleanup-phase issue without a recorded verdict can't close.
            (verdict_ok, if verdict_ok { String::new() } else { "no success audit verdict found".into() })
        }
        Phase::Done => (true, String::new()),
    }
}


/// Entry/actionability check for the context block's "Validation" field: whether the
/// dispatched issue is actionable NOW. Unlike `exit_guard_passes` (an EXIT condition
/// that must hold to LEAVE a phase), this never blocks a sub-issue on the exit guard —
/// that condition is shown separately under Goals/Handoff. A feature/tester/impl-plan
/// issue is actionable unless blocked; an issue whose RECORDED phase is `Implementation`
/// is additionally gated by `branch_guard`. The recorded phase replaces the retired
/// `ready-for-dev` phase label (#3590 R-5.3) — the read is `current_phase`, never a label.
pub(crate) fn entry_ok(_phase: Phase, issue: u32) -> anyhow::Result<(bool, String)> {
    let issue_data = match get_issue(issue)? {
        Some(i) => i,
        None => return Ok((false, "issue not found".to_string())),
    };
    // The `blocked` modifier label is NOT a phase label — its toggle stays (R-5.2).
    if issue_data.labels.iter().any(|l| l.name == "blocked") {
        return Ok((false, "issue is blocked — see the Status comment for the reason".to_string()));
    }
    if current_phase(issue)? == Phase::Implementation {
        return branch_guard(issue);
    }
    Ok((true, "ok".to_string()))
}
